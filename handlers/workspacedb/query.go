package workspacedb

import (
	"context"
	"database/sql"
	"errors"
	"regexp"
	"strconv"
	"strings"
)

var tooLarge = errors.New("Result exceeds 1 MiB. Choose fewer columns or a smaller LIMIT.")
var badQuery = errors.New("Use SELECT with columns or an aggregate, one table, optional WHERE, ORDER BY and LIMIT.")
var simple = regexp.MustCompile(`(?i)^select\s+(1|version\(\)|database\(\))(?:\s+as\s+([a-z_][a-z_0-9]*))?$`)

const field = "([\x60]?[a-z_][a-z_0-9]*[\x60]?)"

var selectQuery = regexp.MustCompile(`(?is)^select\s+(.+?)\s+from\s+` + field +
	`(?:\s+where\s+` + field + `\s*(=|<>|!=|<=|>=|<|>|like)\s*(-?[0-9]+|'(?:[^']|'')*'))?` +
	`(?:\s+order\s+by\s+` + field + `(?:\s+(asc|desc))?)?(?:\s+limit\s+([0-9]{1,6}))?$`)
var projection = regexp.MustCompile(`(?i)^(?:` + field + `|(count|sum|min|max|avg)\(\s*(\*|[\x60]?[a-z_][a-z_0-9]*[\x60]?)\s*\))(?:\s+as\s+([a-z_][a-z_0-9]*))?$`)

type result struct {
	Columns []string   `json:"columns"`
	Rows    [][]string `json:"rows"`
}

func (t table) field(name string) string {
	for _, c := range t.Columns {
		if strings.EqualFold(name, c.Name) || strings.EqualFold(name, quoted(c.Name)) {
			return quoted(c.Name)
		}
	}
	return ""
}

// Compile the supported grammar from known fields and bound values. No user SQL is executed verbatim.
func compile(d database, schema, statement string) (string, []any, error) {
	query := strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(statement), ";"))
	if s := simple.FindStringSubmatch(query); s != nil {
		expr := strings.ToUpper(s[1])
		var args []any
		if expr == "DATABASE()" {
			expr = "?"
			args = []any{d.Name}
			if s[2] == "" {
				s[2] = "database"
			}
		}
		if s[2] != "" {
			if !identifier.MatchString(s[2]) {
				return "", nil, badQuery
			}
			expr += " AS " + quoted(s[2])
		}
		return "SELECT " + expr, args, nil
	}
	parts := selectQuery.FindStringSubmatch(query)
	if parts == nil || !schemaName.MatchString(schema) {
		return "", nil, badQuery
	}
	var t table
	for _, candidate := range d.Tables {
		if parts[2] == candidate.Name || parts[2] == quoted(candidate.Name) {
			t = candidate
		}
	}
	if t.Name == "" {
		return "", nil, badQuery
	}
	fields := []string{}
	for _, expr := range strings.Split(parts[1], ",") {
		if len(fields) >= 21 {
			return "", nil, badQuery
		}
		if expr == "*" {
			fields = append(fields, "*")
			continue
		}
		p := projection.FindStringSubmatch(strings.TrimSpace(expr))
		if p == nil {
			return "", nil, badQuery
		}
		value := t.field(p[1])
		if p[2] != "" {
			arg := t.field(p[3])
			if p[3] == "*" && strings.EqualFold(p[2], "count") {
				arg = "*"
			}
			if arg == "" {
				return "", nil, badQuery
			}
			value = strings.ToUpper(p[2]) + "(" + arg + ")"
		}
		if value == "" {
			return "", nil, badQuery
		}
		if p[4] != "" {
			if !identifier.MatchString(p[4]) {
				return "", nil, badQuery
			}
			value += " AS " + quoted(p[4])
		}
		fields = append(fields, value)
	}
	text := "SELECT " + strings.Join(fields, ",") + " FROM " + quoted(schema) + "." + quoted(t.Name)
	var args []any
	if parts[3] != "" {
		col := t.field(parts[3])
		if col == "" {
			return "", nil, badQuery
		}
		text += " WHERE " + col + " " + strings.ToUpper(parts[4]) + " ?"
		value := parts[5]
		if value[0] == '\'' {
			value = strings.ReplaceAll(value[1:len(value)-1], "''", "'")
		}
		args = append(args, value)
	}
	if parts[6] != "" {
		col := t.field(parts[6])
		if col == "" {
			return "", nil, badQuery
		}
		text += " ORDER BY " + col + " " + strings.ToUpper(parts[7])
	}
	limit := 101
	if parts[8] != "" {
		n, _ := strconv.Atoi(parts[8])
		limit = min(limit, n)
	}
	return text + " LIMIT " + strconv.Itoa(limit), args, nil
}

func (w *workspace) query(ctx context.Context, id, statement string) (result, error) {
	var output = result{Rows: [][]string{}}
	var d database
	for _, candidate := range w.data.Databases {
		if candidate.ID == id {
			d = candidate
		}
	}
	if d.ID == "" {
		return output, badQuery
	}
	text, args, err := compile(d, w.schemas[id], statement)
	if err != nil {
		return output, err
	}
	rows, err := w.conn.QueryContext(ctx, text, args...)
	if err != nil {
		return output, badQuery
	}
	defer rows.Close()
	if output.Columns, err = rows.Columns(); err != nil {
		return output, err
	}
	size := 0
	for rows.Next() {
		cells := make([]sql.NullString, len(output.Columns))
		targets := make([]any, len(cells))
		for i := range cells {
			targets[i] = &cells[i]
		}
		if err = rows.Scan(targets...); err != nil {
			return output, err
		}
		row := make([]string, len(cells))
		for i, v := range cells {
			row[i] = v.String
			if !v.Valid {
				row[i] = "NULL"
			}
			size += len(row[i])
		}
		if size > 1<<20 {
			return output, tooLarge
		}
		output.Rows = append(output.Rows, row)
	}
	return output, rows.Err()
}
