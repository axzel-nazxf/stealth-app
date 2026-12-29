package localdata

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestSchema(t *testing.T) {
	var s schema
	if err := json.Unmarshal([]byte(`{"name":"example","tables":[{"name":"notes","columns":[{"name":"id","type":"INT"},{"name":"body","type":"TEXT"}],"rows":[[1,"it's a test"]]}]}`), &s); err != nil {
		t.Fatal(err)
	}
	if sql := s.script(); !strings.Contains(sql, "INSERT INTO") || strings.Contains(sql, "it's") {
		t.Fatal(sql)
	}
	s.Tables[0].Columns[1].Type = "INVALID"
	if s.script() != "" {
		t.Fatal("unknown type")
	}
	s.Tables[0].Columns[1].Type = "TEXT"
	s.Tables[0].Name = "test;"
	if s.script() != "" {
		t.Fatal("invalid table")
	}
	s.Tables[0].Name = "valid"
	s.Name = "mysql"
	if s.script() != "" {
		t.Fatal("system schema")
	}
}
