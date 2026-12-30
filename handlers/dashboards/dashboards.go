package dashboards

import (
	"net/http"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/db"
	"go.laravel.com/inertia"
	"go.laravel.com/model"
	"go.laravel.com/web"

	"app/handlers/domains"
	"app/handlers/workspacedb"
	"app/handlers/workspacefiles"
	"app/hosting"
	"app/models"
)

type publishedSite struct {
	ProjectID   int64     `json:"projectId"`
	ProjectName string    `json:"projectName"`
	SiteKey     string    `json:"-"`
	Revision    int64     `json:"revision"`
	PublishedAt time.Time `json:"publishedAt"`
	URL         string    `json:"url"`
}

type adminMetrics struct {
	MySQL               *workspacedb.Metrics `json:"mysql"`
	Customers           int                  `json:"customers"`
	Projects            int                  `json:"projects"`
	PublishedSites      int                  `json:"publishedSites"`
	BackendApplications int                  `json:"backendApplications"`
	StorageBytes        int64                `json:"storageBytes"`
	StorageLimit        int64                `json:"storageLimit"`
}

type adminCustomer struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Email     string    `json:"email"`
	Projects  int64     `json:"projects"`
	CreatedAt time.Time `json:"createdAt"`
}

type adminProject struct {
	ID                int64      `json:"id"`
	Name              string     `json:"name"`
	CustomerName      string     `json:"customerName"`
	CustomerEmail     string     `json:"customerEmail"`
	StaticRevision    *int64     `json:"staticRevision"`
	StaticPublishedAt *time.Time `json:"staticPublishedAt"`
	BackendProjectID  *int64     `json:"backendProjectId"`
}

func Admin(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleAdmin)); err != nil {
		return web.Fail(err)
	}
	key := r.PathValue("section")
	if key == "" {
		key = "overview"
	}
	page, ok := findSection(adminNavigation, key)
	if !ok {
		return web.Abort(http.StatusNotFound)
	}
	if key == "overview" {
		page.Title = "Administration"
	}
	props := inertia.Props{}
	switch key {
	case "overview", "infrastructure", "build-queue", "incidents":
		if err := adminOverview(r, props); err != nil {
			return web.Fail(err)
		}
		if key == "incidents" {
			break
		}
		metrics, err := readAdminMetrics(r)
		if err != nil {
			return web.Fail(err)
		}
		if key == "infrastructure" {
			metrics.StorageBytes, err = db.SelectOne[int64](r, "SELECT COALESCE(SUM(size_bytes),0)::bigint FROM workspace_storage")
			if err != nil {
				return web.Fail(err)
			}
			metrics.StorageLimit = workspacefiles.ServerQuota
			metrics.MySQL = workspacedb.Summary(r)
		}
		props["adminMetrics"] = metrics
		if key == "overview" {
			week, err := platformWeek(r)
			if err != nil {
				return web.Fail(err)
			}
			props["platformWeek"] = week
			pending, err := db.Table("support_tickets").WhereEq("status", "Open").Count(r)
			if err != nil {
				return web.Fail(err)
			}
			props["openTickets"] = pending
		}
	case "admin-activity":
		actions, err := db.Table("support_messages").Select("support_ticket_id", "action", "created_at").
			WhereEq("role", models.RoleAdmin).OrderByDesc("created_at").OrderByDesc("id").Limit(20).Get[supportAction](r)
		if err != nil {
			return web.Fail(err)
		}
		props["supportActions"] = actions
	case "customers":
		customers, err := db.Table("users as users").
			LeftJoin("workspace_projects as projects", "projects.user_id", "=", "users.id").
			Select("users.id", "users.name", "users.email", "users.created_at", "count(projects.id) as projects").
			WhereEq("users.role", models.RoleCustomer).
			GroupBy("users.id", "users.name", "users.email", "users.created_at").
			OrderByDesc("users.id").Paginate[adminCustomer](r, r.Page(20))
		if err != nil {
			return web.Fail(err)
		}
		props["adminCustomers"] = customers.Items()
		props["adminPages"] = inertia.Props{"previous": customers.PreviousPageURL(), "next": customers.NextPageURL(), "total": customers.Total()}
	case "services":
		projects, err := db.Table("workspace_projects as projects").
			Join("users as users", "users.id", "=", "projects.user_id").
			LeftJoin("workspace_sites as sites", "sites.workspace_project_id", "=", "projects.id").
			LeftJoin("workspace_applications as applications", "applications.workspace_project_id", "=", "projects.id").
			Select("projects.id", "projects.name", "users.name as customer_name", "users.email as customer_email", "sites.revision as static_revision", "sites.published_at as static_published_at", "applications.workspace_project_id as backend_project_id").
			OrderByDesc("projects.updated_at").OrderByDesc("projects.id").SimplePaginate[adminProject](r, r.Page(20))
		if err != nil {
			return web.Fail(err)
		}
		props["adminProjects"] = projects.Items()
		props["adminPages"] = inertia.Props{"previous": projects.PreviousPageURL(), "next": projects.NextPageURL()}
	}
	return render(r, adminNavigation, page, props)
}

func readAdminMetrics(r *web.Request) (adminMetrics, error) {
	customers, err := model.Query[models.User]().WhereEq("role", models.RoleCustomer).Count(r)
	if err != nil {
		return adminMetrics{}, err
	}
	projects, err := model.Query[models.WorkspaceProject]().Count(r)
	if err != nil {
		return adminMetrics{}, err
	}
	sites, err := model.Query[models.WorkspaceSite]().WhereNotNull("published_at").Count(r)
	if err != nil {
		return adminMetrics{}, err
	}
	applications, err := db.Table("workspace_applications").Count(r)
	if err != nil {
		return adminMetrics{}, err
	}
	return adminMetrics{Customers: customers, Projects: projects, PublishedSites: sites, BackendApplications: applications}, nil
}

func Customer(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	page, ok := findSection(customerNavigation, r.PathValue("section"))
	if !ok {
		return web.Abort(http.StatusNotFound)
	}
	user := models.CurrentUser(r)
	props := inertia.Props{}
	if page.Key == "overview" || page.Key == "billing" || page.Key == "monitoring" {
		usage, err := workspaceTotals(r, user.ID)
		if err != nil {
			return web.Fail(err)
		}
		props["usage"] = usage
	}
	switch page.Key {
	case "overview":
		if err := workspaceActivity(r, user.ID, false, props); err != nil {
			return web.Fail(err)
		}
		recent, err := ProjectSummaries(user.ID).OrderByDesc("projects.updated_at").OrderByDesc("projects.id").Limit(5).Get[ProjectSummary](r)
		if err != nil {
			return web.Fail(err)
		}
		props["recentProjects"] = recent
		if len(recent) > 0 {
			services, err := model.Query[models.WorkspaceService]().WhereEq("workspace_project_id", recent[0].ID).OrderBy("name").Limit(3).Get(r)
			if err != nil {
				return web.Fail(err)
			}
			props["featuredServices"] = services
		}
	case "notifications", "activity-logs":
		if err := workspaceActivity(r, user.ID, page.Key == "notifications", props); err != nil {
			return web.Fail(err)
		}
	case "deployments", "domains":
		if page.Key == "domains" {
			checks, err := db.Select[domains.Claim](r, `SELECT c.hostname,c.challenge,c.verified,COALESCE(r.workspace_project_id,0) AS project_id,COALESCE(r.target,'') AS target FROM domain_checks c LEFT JOIN domain_routes r ON r.domain_check_id=c.id WHERE c.user_id=? ORDER BY c.id DESC LIMIT 5`, user.ID)
			if origin, e := hosting.ConfiguredOrigin(r); e == nil {
				for i := range checks {
					checks[i].URL = origin.RouteURL(checks[i].Challenge)
				}
			}
			if err != nil {
				return web.Fail(err)
			}
			props["domainChecks"] = checks
			targets, err := ProjectSummaries(user.ID).WhereRaw("(sites.published_at IS NOT NULL OR applications.workspace_project_id IS NOT NULL)").OrderBy("projects.name").Get[ProjectSummary](r)
			if err != nil {
				return web.Fail(err)
			}
			props["domainTargets"] = targets
		}
		if err := publishedSites(r, user.ID, props); err != nil {
			return web.Fail(err)
		}
	}
	switch page.Key {
	case "deployments", "domains", "monitoring", "notifications":
		if err := customerBackends(r, user.ID, props); err != nil {
			return web.Fail(err)
		}
	}
	return render(r, customerNavigation, page, props)
}

// Projects renders the dashboard shell for the existing customer project actions.
func Projects(r *web.Request, workspace inertia.Props) *web.Response {
	props := inertia.Props{"workspace": workspace}
	if workspace["project"] == nil {
		usage, err := workspaceTotals(r, models.CurrentUser(r).ID)
		if err != nil {
			return web.Fail(err)
		}
		workspace["usage"] = usage
	}
	return render(r, customerNavigation, projectsPage, props)
}

func publishedSites(r *web.Request, userID int64, props inertia.Props) error {
	sites, err := db.Table("workspace_sites as sites").
		Join("workspace_projects as projects", "projects.id", "=", "sites.workspace_project_id").
		Select("projects.id as project_id", "projects.name as project_name", "sites.site_key", "sites.revision", "sites.published_at").
		WhereEq("projects.user_id", userID).WhereNotNull("sites.published_at").
		OrderByDesc("sites.published_at").OrderByDesc("sites.id").SimplePaginate[publishedSite](r, r.Page(20))
	if err != nil {
		return err
	}
	items := sites.Items()
	if origin, err := hosting.ConfiguredOrigin(r); err == nil {
		for i := range items {
			items[i].URL = origin.SiteURL(items[i].SiteKey)
		}
	}
	props["publishedSites"] = items
	props["sitePages"] = inertia.Props{"previous": sites.PreviousPageURL(), "next": sites.NextPageURL()}
	return nil
}

func render(r *web.Request, groups []group, page section, props inertia.Props) *web.Response {
	props["navigation"] = groups
	props["section"] = page
	props["sectionDetail"] = page.Detail
	inertia.EncryptHistory(r)
	return inertia.Render("dashboard/Overview", props).WithHeader("Cache-Control", "private, no-store")
}
