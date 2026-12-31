package feature_test

import (
	"app/database/factories"
	"app/models"
	"app/tests"
	"testing"
)

func TestMySQLWorkspaceAccess(t *testing.T) {
	t.Setenv("STEALTH_MYSQL_DIR", "")
	c := tests.New(t)
	user := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	const path = "/dashboard/databases/catalog"
	const query = "/dashboard/databases/query"
	c.Get(path).AssertRedirect("/login")
	c.ActingAs(&admin).Get(path).AssertForbidden()
	c.ActingAs(&admin).PostJSON(path, map[string]string{}).AssertForbidden()
	c.ActingAs(&admin).PostJSON(query, map[string]string{}).AssertForbidden()
	c.ActingAs(&user).GetJSON(path).AssertStatus(503)
	c.ActingAs(&user).PostJSON(path, map[string]string{"catalog": "{"}).AssertStatus(422)
	c.ActingAs(&user).PostJSON(path, map[string]string{"catalog": `{"owner":"someone-else","databases":[]}`}).AssertStatus(409)
	c.ActingAs(&user).PostJSON(query, map[string]string{"sql": "SELECT 1", "id": "sample", "owner": "another"}).AssertStatus(409)
}
