package hosting

import (
	"context"
	"errors"
	"slices"

	"github.com/google/uuid"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"

	"app/models"
)

const maxWorkspaceBytes = 64 << 20

var (
	ErrSiteChanged  = errors.New("the site changed. Review the current deployment and try again")
	ErrSiteQuota    = errors.New("your workspace has reached its 64 MiB hosting limit. Unpublish a site to free space")
	ErrSiteCapacity = errors.New("All provisioned static site addresses are in use.")
)

func Site(ctx context.Context, projectID int64) (models.WorkspaceSite, error) {
	site, err := model.Query[models.WorkspaceSite]().WhereEq("workspace_project_id", projectID).First(ctx)
	if _, missing := errors.AsType[*db.NotFoundError](err); missing {
		return models.WorkspaceSite{WorkspaceProjectID: projectID}, nil
	}
	return site, err
}

func Publish(ctx context.Context, project models.WorkspaceProject, revision int64, bundle Bundle, spa bool, siteKeys []string) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		// The customer lock lets simultaneous uploads to different projects share one quota.
		if _, err := model.Query[models.User]().LockForUpdate().Find(ctx, project.UserID); err != nil {
			return err
		}
		site, err := lockSite(ctx, project, revision)
		if err != nil {
			return err
		}
		usage, err := db.SelectOne[int64](ctx, `SELECT COALESCE(SUM(sites.size_bytes), 0)::bigint
FROM workspace_sites AS sites JOIN workspace_projects AS projects ON projects.id = sites.workspace_project_id
WHERE projects.user_id = ? AND sites.workspace_project_id <> ?`, project.UserID, project.ID)
		if err != nil {
			return err
		}
		if usage+bundle.size > maxWorkspaceBytes {
			return ErrSiteQuota
		}
		if site.ID == 0 {
			site.SiteKey, err = reserveSiteKey(ctx, siteKeys)
			if err != nil {
				return err
			}
			if err = model.Create(ctx, &site); err != nil {
				return err
			}
		}
		if err = deleteAssets(ctx, site.ID); err != nil {
			return err
		}
		for files := range slices.Chunk(bundle.assets, 32) {
			rows := make([]db.Values, 0, len(files))
			for _, file := range files {
				rows = append(rows, db.Values{
					"workspace_site_id": site.ID, "path": file.path, "media_type": file.mediaType, "content": file.content,
				})
			}
			if err = db.Table("workspace_site_assets").Insert(ctx, rows...); err != nil {
				return err
			}
		}
		site.Revision++
		site.SPA = spa
		site.FileCount = len(bundle.assets)
		site.SizeBytes = bundle.size
		site.PublishedAt = new(date.Now(ctx))
		if err := model.Save(ctx, &site); err != nil {
			return err
		}
		return project.RecordChange(ctx)
	})
}

func reserveSiteKey(ctx context.Context, keys []string) (string, error) {
	if len(keys) == 0 {
		return uuid.NewString(), nil
	}
	for _, key := range keys {
		// Keep the reservation after project deletion so an old origin can never serve another customer.
		result, err := db.Exec(ctx, "INSERT INTO reserved_site_addresses (site_key) VALUES (?) ON CONFLICT DO NOTHING", key)
		if err != nil {
			return "", err
		}
		added, err := result.RowsAffected()
		if err != nil || added == 1 {
			return key, err
		}
	}
	return "", ErrSiteCapacity
}

func Unpublish(ctx context.Context, project models.WorkspaceProject, revision int64) error {
	return db.Transaction(ctx, func(ctx context.Context) error {
		site, err := lockSite(ctx, project, revision)
		if err != nil || site.PublishedAt == nil {
			return err
		}
		if err = deleteAssets(ctx, site.ID); err != nil {
			return err
		}
		site.Revision++
		site.PublishedAt = nil
		site.FileCount = 0
		site.SizeBytes = 0
		if err := model.Save(ctx, &site); err != nil {
			return err
		}
		return project.RecordChange(ctx)
	})
}

func lockSite(ctx context.Context, project models.WorkspaceProject, revision int64) (models.WorkspaceSite, error) {
	if _, err := model.Query[models.WorkspaceProject]().WhereEq("user_id", project.UserID).LockForUpdate().Find(ctx, project.ID); err != nil {
		return models.WorkspaceSite{}, err
	}
	site, err := Site(ctx, project.ID)
	if err == nil && site.Revision != revision {
		return models.WorkspaceSite{}, ErrSiteChanged
	}
	return site, err
}

func deleteAssets(ctx context.Context, siteID int64) error {
	_, err := db.Table("workspace_site_assets").WhereEq("workspace_site_id", siteID).Delete(ctx)
	return err
}
