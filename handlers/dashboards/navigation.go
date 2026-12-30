package dashboards

type section struct {
	Key    string `json:"key"`
	Title  string `json:"title"`
	URL    string `json:"url"`
	Status string `json:"status,omitempty"`
	Detail string `json:"-"`
}

type group struct {
	Label    string    `json:"label"`
	Sections []section `json:"sections"`
}

var projectsPage = section{Key: "projects", Title: "Projects", URL: "/dashboard"}

var customerNavigation = []group{
	{Label: "Build", Sections: []section{
		{Key: "overview", Title: "Overview", URL: "/dashboard/overview"},
		projectsPage,
		{Key: "deployments", Title: "Deployments", URL: "/dashboard/deployments", Detail: "Review static releases and backend deployments. Open a project to publish an update."},
	}},
	{Label: "Resources", Sections: []section{
		{Key: "storage", Title: "Storage", URL: "/dashboard/storage", Detail: "Manage private workspace files or open the separate browser preview."},
		{Key: "databases", Title: "Databases", URL: "/dashboard/databases", Detail: "Manage private MySQL databases or switch to the separate browser preview."},
		{Key: "domains", Title: "Domains", URL: "/dashboard/domains", Status: "Hosted domains", Detail: "Find the managed hostnames for published sites and running backends."},
	}},
	{Label: "Observe", Sections: []section{
		{Key: "monitoring", Title: "Monitoring", URL: "/dashboard/monitoring", Detail: "Check backend status and request traffic."},
		{Key: "notifications", Title: "Notifications", URL: "/dashboard/notifications", Detail: "Review backend alerts and support updates."},
		{Key: "activity-logs", Title: "Activity Logs", URL: "/dashboard/activity-logs", Detail: "Review recent changes in your workspace."},
	}},
	{Label: "Workspace", Sections: []section{
		{Key: "billing", Title: "Billing", URL: "/dashboard/billing", Status: "Unavailable", Detail: "Subscriptions, payments and invoices are awaiting production billing integration."},
		{Key: "settings", Title: "Settings", URL: "/dashboard/settings", Detail: "Review the account and workspace associated with your current session."},
		{Key: "support", Title: "Support", URL: "/dashboard/support", Detail: "Open a private support conversation with the Stealth team."},
	}},
}

var adminNavigation = []group{
	{Label: "Operate", Sections: []section{
		{Key: "overview", Title: "Overview", URL: "/admin", Detail: "Live account, project and hosting totals from this platform."},
		{Key: "incidents", Title: "Incidents", URL: "/admin/incidents", Detail: "Review stopped backends and failed releases."},
		{Key: "services", Title: "Services", URL: "/admin/services", Detail: "Customer projects and their current static and backend hosting records."},
		{Key: "build-queue", Title: "Build queue", URL: "/admin/build-queue", Detail: "Check the current runner operation."},
	}},
	{Label: "Manage", Sections: []section{
		{Key: "customers", Title: "Customers", URL: "/admin/customers", Detail: "Registered customer accounts and their current project totals."},
		{Key: "infrastructure", Title: "Infrastructure", URL: "/admin/infrastructure", Detail: "Check available backend slots."},
		{Key: "finance", Title: "Finance", URL: "/admin/finance", Detail: "Finance requires verified billing data."},
		{Key: "support", Title: "Support", URL: "/admin/support", Detail: "Review and respond to customer support conversations."},
	}},
	{Label: "Govern", Sections: []section{
		{Key: "system-settings", Title: "System settings", URL: "/admin/system-settings", Detail: "Platform settings require audited change controls."},
		{Key: "admin-activity", Title: "Admin activity", URL: "/admin/admin-activity", Detail: "Admin activity requires a durable audit log."},
	}},
}

func findSection(groups []group, key string) (section, bool) {
	for _, group := range groups {
		for _, page := range group.Sections {
			if page.Key == key {
				return page, true
			}
		}
	}
	return section{}, false
}
