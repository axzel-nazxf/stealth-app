package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	_ "github.com/go-sql-driver/mysql"
	"io"
	"os"
	"strings"
	"time"
)

type result struct {
	Columns []string   `json:"columns"`
	Rows    [][]string `json:"rows"`
	Error   string     `json:"error,omitempty"`
}

func database(mode string) error {
	user := "mysql"
	if os.Getuid() == 2 {
		user = "daemon"
	}
	db, err := sql.Open("mysql", user+"@unix(/run/mysqld/mysql.sock)/"+os.Getenv("MYSQL_DATABASE")+"?timeout=2s&readTimeout=6s&writeTimeout=2s&maxAllowedPacket=1048576")
	if err != nil {
		return err
	}
	defer db.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if mode == "report" {
		rows, err := db.QueryContext(ctx, "SHOW TABLES")
		if err != nil {
			return err
		}
		defer rows.Close()
		var tables []string
		for rows.Next() {
			var name string
			if err = rows.Scan(&name); err != nil {
				return err
			}
			tables = append(tables, name)
		}
		if rows.Err() != nil {
			return rows.Err()
		}
		var lines []string
		for _, table := range tables {
			var count int
			if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM \x60"+strings.ReplaceAll(table, "\x60", "\x60\x60")+"\x60").Scan(&count); err != nil {
				return err
			}
			lines = append(lines, fmt.Sprintf("%s: %d", table, count))
		}
		fmt.Printf("MySQL %s · %d tables · %s", os.Getenv("MYSQL_DATABASE"), len(tables), strings.Join(lines, ", "))
		return nil
	}
	data, err := io.ReadAll(io.LimitReader(os.Stdin, 16385))
	if err != nil || len(data) > 16384 {
		return os.ErrInvalid
	}
	statement := string(data)
	output := result{Rows: [][]string{}}
	if mode == "write" {
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()
		res, err := tx.ExecContext(ctx, statement)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil || n > 5000 {
			return os.ErrInvalid
		}
		if err = tx.Commit(); err != nil {
			return err
		}
		output.Columns = []string{"Affected rows"}
		output.Rows = [][]string{{fmt.Sprint(n)}}
	} else {
		rows, err := db.QueryContext(ctx, statement)
		if err != nil {
			return err
		}
		defer rows.Close()
		if output.Columns, err = rows.Columns(); err != nil || len(output.Columns) > 100 {
			return os.ErrInvalid
		}
		size := 0
		for len(output.Rows) < 101 && rows.Next() {
			row := make([]string, len(output.Columns))
			values := make([]sql.NullString, len(row))
			targets := make([]any, len(row))
			for i := range targets {
				targets[i] = &values[i]
			}
			if err = rows.Scan(targets...); err != nil {
				return err
			}
			for i, v := range values {
				row[i] = v.String
				if !v.Valid {
					row[i] = "NULL"
				}
				size += len(row[i])
			}
			if size > 1<<20 {
				return os.ErrInvalid
			}
			output.Rows = append(output.Rows, row)
		}
		if rows.Err() != nil {
			return rows.Err()
		}
	}
	return json.NewEncoder(os.Stdout).Encode(output)
}
