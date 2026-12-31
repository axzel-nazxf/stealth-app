package migrations

import "go.laravel.com/db"

var All = []db.Migration{
	{Name: "0001_01_01_000000_create_users_table", Run: createUsersTable},
	{Name: "0001_01_01_000001_create_cache_table", Run: createCacheTable},
	{Name: "0001_01_01_000002_create_jobs_table", Run: createJobsTable},
	{Name: "0001_01_01_000003_add_role_to_users_table", Run: addRoleToUsersTable},
	{Name: "2026_12_28_000001_create_workspace_snapshots", Run: createWorkspaceSnapshots},
	{Name: "2026_12_28_000002_create_local_deployments", Run: createLocalDeployments},
	{Name: "2026_12_28_000003_add_application_runtimes", Run: addApplicationRuntimes},
	{Name: "2026_12_29_000001_add_deployment_history", Run: addDeploymentHistory},
	{Name: "2026_12_30_000001_link_deployment_database", Run: linkDeploymentDatabase},
	{Name: "2026_12_30_000002_application_access", Run: applicationAccess},
	{Name: "2026_12_30_000003_create_workspace_projects", Run: createWorkspaceProjects},
	{Name: "2026_12_30_000004_create_workspace_services", Run: createWorkspaceServices},
	{Name: "2026_12_30_000005_create_workspace_sites", Run: createWorkspaceSites},
	{Name: "2026_12_30_000006_create_workspace_site_assets", Run: createWorkspaceSiteAssets},
	{Name: "2026_12_30_000007_create_workspace_applications", Run: createWorkspaceApplications},
	{Name: "2026_12_30_000008_create_reserved_site_addresses", Run: createReservedSiteAddresses},
	{Name: "2026_12_30_000009_create_support_tickets", Run: createSupportTickets},
	{Name: "2026_12_30_000010_create_support_messages", Run: createSupportMessages},
	{Name: "2026_12_30_000011_create_workspace_storage", Run: createWorkspaceStorage},
	{Name: "2026_12_30_000012_create_domain_checks", Run: createDomainChecks},
	{Name: "2026_12_30_000013_create_customer_connections", Run: createCustomerConnections},
	{Name: "2026_12_30_000014_create_managed_subdomains", Run: createManagedSubdomains},
	{Name: "2026_12_30_000015_create_workspace_architectures", Run: createWorkspaceArchitectures},
}
