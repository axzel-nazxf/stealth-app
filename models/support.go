package models

import "time"

type SupportTicket struct {
	ID        int64     `json:"id"`
	Key       string    `json:"key"`
	UserID    int64     `json:"-"`
	Subject   string    `json:"subject"`
	Topic     string    `json:"topic"`
	Workspace string    `json:"workspace"`
	Status    string    `json:"status"`
	Version   int       `json:"version"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func (SupportTicket) TableName() string { return "support_tickets" }

type SupportMessage struct {
	ID              int64     `json:"id"`
	SupportTicketID int64     `json:"-"`
	Role            string    `json:"role"`
	Text            string    `json:"text"`
	Action          string    `json:"action"`
	CreatedAt       time.Time `json:"at"`
}

func (SupportMessage) TableName() string { return "support_messages" }
