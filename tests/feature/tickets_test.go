package feature_test

import (
	"fmt"
	"testing"

	"go.laravel.com/model"

	"app/database/factories"
	"app/models"
	"app/tests"
)

func TestSupportTicketsPersistAndStayScoped(t *testing.T) {
	c := tests.New(t)
	owner := c.Create(factories.User)
	other := c.Create(factories.User)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	created := c.ActingAs(&owner).PostJSON("/dashboard/tickets", map[string]string{
		"subject": "Deployment status", "topic": "Deployments", "message": "The published site is not responding.",
	}).AssertOK().AssertHeaderContains("Cache-Control", "no-store").AssertJSONPath("status", "Open")

	ticket, err := model.Query[models.SupportTicket]().WhereEq("user_id", owner.ID).First(c.Context())
	if err != nil {
		t.Fatal(err)
	}
	path := fmt.Sprintf("/dashboard/tickets/%d", ticket.ID)
	input := map[string]any{"key": ticket.Key, "version": 1, "action": "Reply", "message": "We are checking the route."}

	c.ActingAs(&other).GetJSON("/dashboard/tickets").AssertOK().AssertJSON([]any{})
	c.ActingAs(&other).PatchJSON(path, input).AssertNotFound()
	c.ActingAs(&owner).Get("/admin/tickets").AssertForbidden()
	c.ActingAs(&admin).GetJSON("/admin/tickets").AssertOK().AssertJSONPath("0.customer", owner.Name)
	c.ActingAs(&admin).PatchJSON("/admin/tickets/"+fmt.Sprint(ticket.ID), input).
		AssertOK().AssertJSONPath("status", "Awaiting customer").AssertJSONPath("version", float64(2))
	c.ActingAs(&admin).PatchJSON("/admin/tickets/"+fmt.Sprint(ticket.ID), input).AssertStatus(409)
	c.ActingAs(&owner).GetJSON("/dashboard/tickets").AssertOK().
		AssertJSONPath("0.history.1.text", "We are checking the route.")
	c.ActingAs(&owner).PatchJSON(path, map[string]any{
		"key": ticket.Key, "version": 2, "action": "Resolve", "message": "",
	}).AssertOK().AssertJSONPath("status", "Resolved")
	c.ActingAs(&owner).PatchJSON(path, map[string]any{
		"key": ticket.Key, "version": 3, "action": "Reopen", "message": "",
	}).AssertOK().AssertJSONPath("status", "Open")
	c.ActingAs(&owner).PostJSON("/dashboard/tickets", map[string]string{
		"subject": "Access", "topic": "Account", "message": "token=example",
	}).AssertStatus(422)

	_ = created
}

func TestAdminInboxKeepsEachCustomersHistorySeparate(t *testing.T) {
	c := tests.New(t)
	admin := c.Create(factories.User, func(u *models.User) { u.Role = models.RoleAdmin })
	for _, name := range []string{"Alex", "Taylor"} {
		customer := c.Create(factories.User, func(u *models.User) { u.Name = name })
		c.ActingAs(&customer).PostJSON("/dashboard/tickets", map[string]string{
			"subject": "Deployment", "topic": "Deployments", "message": "Question from " + name,
		}).AssertOK()
	}
	c.ActingAs(&admin).GetJSON("/admin/tickets").AssertOK().
		AssertJSONPath("0.customer", "Taylor").AssertJSONPath("0.history.0.text", "Question from Taylor").
		AssertJSONPath("1.customer", "Alex").AssertJSONPath("1.history.0.text", "Question from Alex")
}
