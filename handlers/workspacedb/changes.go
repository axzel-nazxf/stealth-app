package workspacedb

import (
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// Parse only single-row operations. Values go through the same type and quota
// checks as dashboard edits. The incoming SQL never reaches the service account.
var (
	insertRow    = regexp.MustCompile(`(?is)^INSERT\s+INTO\s+([a-z_][a-z0-9_]*)\s*\(([^()]+)\)\s*VALUES\s*\((.+)\)$`)
	updateRow    = regexp.MustCompile(`(?is)^UPDATE\s+([a-z_][a-z0-9_]*)\s+SET\s+([a-z_][a-z0-9_]*)\s*=\s*(.+?)\s+WHERE\s+id\s*=\s*([0-9]{1,10})$`)
	deleteRow    = regexp.MustCompile(`(?i)^DELETE\s+FROM\s+([a-z_][a-z0-9_]*)\s+WHERE\s+id\s*=\s*([0-9]{1,10})$`)
	literalValue = regexp.MustCompile(`^('(?:[^'\\]|'')*'|-?[0-9]{1,10})\s*(,|$)`)
)

func literals(text string) ([]any, error) {
	var out []any
	for {
		text = strings.TrimSpace(text)
		parts := literalValue.FindStringSubmatch(text)
		if parts == nil || len(out) >= 20 {
			return nil, unsupported
		}
		raw := parts[1]
		if raw[0] == '\'' {
			out = append(out, strings.ReplaceAll(raw[1:len(raw)-1], "''", "'"))
		} else {
			number, err := strconv.ParseInt(raw, 10, 32)
			if err != nil {
				return nil, unsupported
			}
			out = append(out, float64(number))
		}
		if parts[2] == "" {
			return out, nil
		}
		text = text[len(parts[0]):]
	}
}

func mutate(current catalog, id, query string) (catalog, uint64, uint64, error) {
	rejected := func() (catalog, uint64, uint64, error) { return catalog{}, 0, 0, unsupported }
	var name string
	var fields []string
	var values []any
	var key string
	var err error
	if m := insertRow.FindStringSubmatch(query); m != nil {
		name = m[1]
		fields = strings.Split(m[2], ",")
		values, err = literals(m[3])
	} else if m := updateRow.FindStringSubmatch(query); m != nil {
		name = m[1]
		fields = []string{m[2]}
		values, err = literals(m[3])
		key = m[4]
	} else if m := deleteRow.FindStringSubmatch(query); m != nil {
		name = m[1]
		key = m[2]
	} else {
		return rejected()
	}
	if err != nil || len(fields) != len(values) {
		return rejected()
	}
	i := slices.IndexFunc(current.Databases, func(d database) bool { return d.ID == id })
	if i < 0 {
		return rejected()
	}
	current.Databases = slices.Clone(current.Databases)
	d := &current.Databases[i]
	j := slices.IndexFunc(d.Tables, func(t table) bool { return name == t.Name })
	if j < 0 {
		return rejected()
	}
	d.Tables = slices.Clone(d.Tables)
	t := &d.Tables[j]
	t.Rows = slices.Clone(t.Rows)
	indexes := map[int]any{}
	for n, field := range fields {
		index := slices.IndexFunc(t.Columns, func(c column) bool { return c.Name == strings.TrimSpace(field) })
		if index < 1 || indexes[index] != nil {
			return rejected()
		}
		indexes[index] = values[n]
	}
	var insertID uint64
	if key == "" {
		if len(indexes) != len(t.Columns)-1 {
			return rejected()
		}
		row := make([]any, len(t.Columns))
		row[0] = float64(t.Next)
		insertID = uint64(t.Next)
		t.Next++
		for index, value := range indexes {
			row[index] = value
		}
		t.Rows = append(t.Rows, row)
	} else {
		number, _ := strconv.ParseInt(key, 10, 64)
		n := slices.IndexFunc(t.Rows, func(row []any) bool { return row[0] == float64(number) })
		if n < 0 {
			return current, 0, 0, nil
		}
		if len(indexes) == 0 {
			t.Rows = slices.Delete(t.Rows, n, n+1)
		} else {
			row := slices.Clone(t.Rows[n])
			for index, value := range indexes {
				row[index] = value
			}
			t.Rows[n] = row
		}
	}
	if err := current.validate(); err != nil {
		return catalog{}, 0, 0, err
	}
	return current, 1, insertID, nil
}
