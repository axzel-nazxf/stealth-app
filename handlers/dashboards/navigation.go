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
		{Key: "deployments", Title: "Deployments", URL: "/dashboard/deployments", Status: "Static sites", Detail: "Review published static releases. Open a project to publish an update or check its backend hosting availability."},
	}},
	{Label: "Resources", Sections: []section{
		{Key: "storage", Title: "Storage", URL: "/dashboard/storage", Status: "Browser preview", Detail: "Manage private files in this browser. Files stay on this device and are not uploaded to Stealth."},
		{Key: "databases", Title: "Databases", URL: "/dashboard/databases", Status: "Browser preview", Detail: "Explore sample databases in this browser. No hosted MySQL service is provisioned."},
		{Key: "domains", Title: "Domains", URL: "/dashboard/domains", Status: "Hosted domains", Detail: "Find the managed hostnames for your published static sites. Custom domain verification is unavailable."},
	}},
	{Label: "Observe", Sections: []section{
		{Key: "monitoring", Title: "Monitoring", URL: "/dashboard/monitoring", Status: "Browser preview", Detail: "Explore simulated service metrics and alerts in this browser."},
		{Key: "notifications", Title: "Notifications", URL: "/dashboard/notifications", Status: "Browser preview", Detail: "Review local preview events. No email or device notifications are sent."},
		{Key: "activity-logs", Title: "Activity Logs", URL: "/dashboard/activity-logs", Status: "Browser preview", Detail: "Review and export activity recorded by this browser preview."},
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
		{Key: "incidents", Title: "Incidents", URL: "/admin/incidents", Detail: "Incident triage requires a production incident feed."},
		{Key: "services", Title: "Services", URL: "/admin/services", Detail: "Customer projects and their current static and backend hosting records."},
		{Key: "build-queue", Title: "Build queue", URL: "/admin/build-queue", Detail: "Queue inspection requires a connected production build runner."},
	}},
	{Label: "Manage", Sections: []section{
		{Key: "customers", Title: "Customers", URL: "/admin/customers", Detail: "Registered customer accounts and their current project totals."},
		{Key: "infrastructure", Title: "Infrastructure", URL: "/admin/infrastructure", Detail: "Infrastructure inventory requires production capacity reporting."},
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
