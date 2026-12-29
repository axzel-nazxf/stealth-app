package feature_test

import (
	"app/tests"
	"testing"
)

func TestStatusPage(t *testing.T) {
	c := tests.New(t)
	c.Get("/status").AssertOK().AssertInertia("Information")
}
