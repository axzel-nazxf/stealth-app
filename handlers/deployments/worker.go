package deployments

import (
	"app/models"
	"context"
	"sync"
	"time"

	"go.laravel.com/config"
	"go.laravel.com/model"
)

var worker sync.Mutex

func Tick(ctx context.Context) error {
	if config.From(ctx).App.Env != config.Local || !enabled() || !worker.TryLock() {
		return nil
	}
	defer worker.Unlock()
	rows, err := model.Query[models.LocalDeployment]().WhereLe("next_check", time.Now().Unix()).WhereIn("state", []string{"Ready", "Failed", "Queued", "Rollback", "Removing"}).OrderBy("next_check").OrderBy("id").Limit(1).Get(ctx)
	if err != nil || len(rows) == 0 {
		return err
	}
	d := rows[0]
	if d.State == "Removing" {
		if err = remove(d.Container); err != nil {
			d.Message = "Docker cleanup failed. Retrying in 30 seconds."
			record(&d)
			d.NextCheck = time.Now().Unix() + 30
			return model.Save(ctx, &d)
		}
		_, err = model.Query[models.LocalDeployment]().WhereEq("id", d.ID).Delete(ctx)
		return err
	}
	limited, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()
	next, runErr := deploy(limited, d)
	changes.Lock()
	defer changes.Unlock()
	valid, err := model.Query[models.LocalDeployment]().WhereEq("id", d.ID).WhereEq("revision", d.Revision).Exists(ctx)
	if err != nil || !valid {
		if next.Container != d.Container {
			_ = remove(next.Container)
		}
		return err
	}
	if runErr != nil {
		next = d
		next.State = "Failed"
		next.Message = runErr.Error()
	}
	next.Due = 1 << 60
	next.NextCheck = time.Now().Add(5 * time.Minute).Unix()
	if !next.Automatic {
		next.NextCheck = 1 << 60
	}
	next.Revision++
	record(&next)
	if err = model.Save(ctx, &next); err != nil {
		if next.Container != d.Container {
			_ = remove(next.Container)
		}
		return err
	}
	if next.Container != d.Container {
		return remove(d.Container)
	}
	return nil
}

func deploy(ctx context.Context, d models.LocalDeployment) (models.LocalDeployment, error) {
	if !permitted(d) {
		return d, errDenied
	}
	commit := d.Previous
	if d.Source == "Example" {
		commit = "local-example"
	} else if d.Source == "Laptop" {
		commit = "local-zip"
	} else if d.State != "Rollback" {
		head, err := latest(ctx, d)
		if err != nil {
			return d, err
		}
		commit = head
	}
	if commit == d.CommitID && d.State != "Queued" {
		if _, err := read(ctx, d.Container); err == nil {
			d.State = "Ready"
			d.Message = "Branch unchanged. Container healthy."
			return d, nil
		}
	}
	id, err := startRevision(ctx, d, commit)
	if err != nil {
		return d, err
	}
	if d.CommitID != commit {
		d.Previous = d.CommitID
	}
	d.CommitID = commit
	d.Container = id
	d.State = "Ready"
	d.Message = "Container passed the HTTP check."
	return d, nil
}
