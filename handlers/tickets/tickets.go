package tickets

import (
	"context"
	"errors"
	"regexp"
	"strconv"
	"time"

	"github.com/google/uuid"
	"go.laravel.com/auth"
	"go.laravel.com/date"
	"go.laravel.com/db"
	"go.laravel.com/model"
	"go.laravel.com/rate"
	"go.laravel.com/validation"
	"go.laravel.com/validation/rule"
	"go.laravel.com/web"

	"app/models"
)

type Desk struct{ Role string }

type ticket struct {
	Key       string    `json:"key"`
	ID        int64     `json:"id"`
	Customer  string    `json:"customer"`
	Subject   string    `json:"subject"`
	Topic     string    `json:"topic"`
	Workspace string    `json:"workspace"`
	Status    string    `json:"status"`
	Version   int       `json:"version"`
	UpdatedAt time.Time `json:"updatedAt"`
	History   []event   `json:"history"`
}

type event struct {
	Role   string    `json:"role"`
	Text   string    `json:"text"`
	Action string    `json:"action"`
	At     time.Time `json:"at"`
}

type CreateTicket struct {
	Subject string `json:"subject"`
	Topic   string `json:"topic"`
	Message string `json:"message"`
}

func (f *CreateTicket) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Subject, rule.Required, rule.Max(100)),
		rule.Field(&f.Topic, rule.Required, rule.In("Deployments", "Networking", "Databases", "Storage", "Billing", "Account", "Other")),
		rule.Field(&f.Message, rule.Required, rule.Max(2000)))
}

type Change struct {
	Key     string `json:"key"`
	Version int    `json:"version"`
	Action  string `json:"action"`
	Message string `json:"message"`
}

func (f *Change) Rules() validation.Rules {
	return validation.For(f,
		rule.Field(&f.Key, rule.Required),
		rule.Field(&f.Version, rule.Min(1)),
		rule.Field(&f.Action, rule.Required, rule.In("Reply", "Resolve", "Reopen")),
		rule.Field(&f.Message, rule.Max(2000)))
}

var sensitive = regexp.MustCompile(`(?i)(password|passwd|api[_ -]?key|secret|token)\s*[:=]|bearer\s+\S+|-----BEGIN .*PRIVATE KEY|://[^/\s]+:[^/\s]+@|gh[pousr]_[a-z0-9]{15,}`)
var errChanged = errors.New("This ticket changed. Refresh the conversation and try again.")
var errNotOwned = errors.New("ticket is unavailable")

func (d Desk) Index(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(d.Role)); err != nil {
		return web.Fail(err)
	}

	query := model.Query[models.SupportTicket]()
	if d.Role == models.RoleCustomer {
		query = query.WhereEq("user_id", models.CurrentUser(r).ID)
	}
	tickets, err := query.OrderByDesc("updated_at").OrderByDesc("id").Limit(100).Get(r)
	if err != nil {
		return web.Fail(err)
	}

	result, err := readTickets(r, tickets)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(result).WithHeader("Cache-Control", "private, no-store")
}

func (Desk) Store(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(models.RoleCustomer)); err != nil {
		return web.Fail(err)
	}
	input, err := r.Validate[CreateTicket]()
	if err != nil {
		return web.Fail(err)
	}
	if sensitive.MatchString(input.Subject + "\n" + input.Message) {
		return web.Abort(422)
	}

	user := models.CurrentUser(r)
	_, err = rate.Attempt(r, "support-ticket:"+strconv.FormatInt(user.ID, 10), rate.PerMinute(5))
	if limited, ok := errors.AsType[*rate.TooManyAttemptsError](err); ok {
		return web.Fail(limited.On("subject", "Too many support requests. Try again in a minute."))
	}
	if err != nil {
		return web.Fail(err)
	}
	item := models.SupportTicket{
		Key: uuid.NewString(), UserID: user.ID, Subject: input.Subject,
		Topic: input.Topic, Workspace: "Personal workspace", Status: "Open", Version: 1,
	}
	err = db.Transaction(r, func(ctx context.Context) error {
		if err := model.Create(ctx, &item); err != nil {
			return err
		}
		return model.Create(ctx, &models.SupportMessage{
			SupportTicketID: item.ID, Role: models.RoleCustomer, Text: input.Message, Action: "Opened", CreatedAt: date.Now(ctx),
		})
	})
	if err != nil {
		return web.Fail(err)
	}

	view, err := readTicket(r, item)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(view).WithHeader("Cache-Control", "private, no-store")
}

func (d Desk) Update(r *web.Request) *web.Response {
	if err := auth.Authorize(r, models.ViewDashboard(d.Role)); err != nil {
		return web.Fail(err)
	}
	input, err := r.Validate[Change]()
	if err != nil {
		return web.Fail(err)
	}
	if sensitive.MatchString(input.Message) {
		return web.Abort(422)
	}
	if input.Action == "Reply" && input.Message == "" {
		return web.Invalid("message", "Enter a message.")
	}
	id, err := strconv.ParseInt(r.PathValue("ticket"), 10, 64)
	if err != nil || id < 1 {
		return web.Abort(404)
	}
	var updated models.SupportTicket
	err = db.Transaction(r, func(ctx context.Context) error {
		query := model.Query[models.SupportTicket]().WhereEq("id", id)
		if d.Role == models.RoleCustomer {
			query = query.WhereEq("user_id", models.CurrentUser(r).ID)
		}
		item, err := query.LockForUpdate().First(ctx)
		if err != nil {
			return err
		}
		if item.Key != input.Key {
			return errNotOwned
		}
		if item.Version != input.Version || (item.Status == "Resolved") != (input.Action == "Reopen") {
			return errChanged
		}
		item.Version++
		item.UpdatedAt = date.Now(ctx)
		switch input.Action {
		case "Reply":
			item.Status = "Open"
			if d.Role == models.RoleAdmin {
				item.Status = "Awaiting customer"
			}
		case "Resolve":
			item.Status = "Resolved"
		case "Reopen":
			item.Status = "Open"
		}
		if err := model.Save(ctx, &item); err != nil {
			return err
		}
		if err := model.Create(ctx, &models.SupportMessage{
			SupportTicketID: item.ID, Role: d.Role, Text: input.Message, Action: input.Action, CreatedAt: item.UpdatedAt,
		}); err != nil {
			return err
		}
		updated = item
		return nil
	})
	if errors.Is(err, errNotOwned) {
		return web.Abort(404)
	}
	if errors.Is(err, errChanged) {
		return web.Abort(409)
	}
	if err != nil {
		return web.Fail(err)
	}

	view, err := readTicket(r, updated)
	if err != nil {
		return web.Fail(err)
	}
	return web.JSON(view).WithHeader("Cache-Control", "private, no-store")
}

func readTicket(ctx context.Context, item models.SupportTicket) (ticket, error) {
	views, err := readTickets(ctx, []models.SupportTicket{item})
	if err != nil {
		return ticket{}, err
	}
	return views[0], nil
}

func readTickets(ctx context.Context, items []models.SupportTicket) ([]ticket, error) {
	views := make([]ticket, len(items))
	if len(items) == 0 {
		return views, nil
	}
	userIDs := make([]int64, len(items))
	for i, item := range items {
		userIDs[i] = item.UserID
	}
	users, err := db.Table("users").Select("id", "name").WhereIn("id", userIDs).Get[struct {
		ID   int64
		Name string
	}](ctx)
	if err != nil {
		return nil, err
	}
	names := make(map[int64]string, len(users))
	for _, user := range users {
		names[user.ID] = user.Name
	}
	messages, err := model.Query[models.SupportMessage]().WhereIn("support_ticket_id", model.Keys(items)).OrderBy("id").Get(ctx)
	if err != nil {
		return nil, err
	}
	history := make(map[int64][]event, len(items))
	for _, m := range messages {
		history[m.SupportTicketID] = append(history[m.SupportTicketID], event{Role: m.Role, Text: m.Text, Action: m.Action, At: m.CreatedAt})
	}
	for i, item := range items {
		views[i] = ticket{
			Key: item.Key, ID: item.ID, Customer: names[item.UserID], Subject: item.Subject,
			Topic: item.Topic, Workspace: item.Workspace, Status: item.Status,
			Version: item.Version, UpdatedAt: item.UpdatedAt, History: history[item.ID],
		}
	}
	return views, nil
}
