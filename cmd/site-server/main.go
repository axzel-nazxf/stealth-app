package main

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"

	"app/hosting"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	origin, err := hosting.ParsePrefixedOrigin(os.Getenv("STEALTH_SITES_URL"), os.Getenv("APP_URL"), os.Getenv("STEALTH_SITES_HOST_PREFIX"))
	if err != nil {
		return err
	}
	dsn := os.Getenv("STEALTH_SITE_DATABASE_URL")
	if dsn == "" {
		return errors.New("set STEALTH_SITE_DATABASE_URL to the published-site reader connection")
	}
	database, err := sql.Open("pgx", dsn)
	if err != nil {
		return errors.New("the published-site reader connection is invalid")
	}
	defer database.Close()
	database.SetMaxOpenConns(8)
	database.SetMaxIdleConns(4)
	database.SetConnMaxLifetime(10 * time.Minute)
	if err = checkReader(database); err != nil {
		return err
	}
	address := os.Getenv("STEALTH_SITE_LISTEN")
	if address == "" {
		address = "127.0.0.1:8143"
	}
	var apps hosting.Origin
	if os.Getenv("STEALTH_APPLICATIONS_URL") != "" {
		apps, err = hosting.ParsePrefixedOrigin(os.Getenv("STEALTH_APPLICATIONS_URL"), os.Getenv("APP_URL"), os.Getenv("STEALTH_APPLICATIONS_HOST_PREFIX"))
		if err != nil {
			return err
		}
	}
	srv := &http.Server{
		Addr: address, Handler: hosting.DomainRoutes(origin, apps, database, hosting.Reader(origin, database)),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 20 * time.Second,
		IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10,
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutdown)
	}()
	log.Printf("Site server listening on %s", address)
	if err = srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func checkReader(database *sql.DB) error {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	var canRead, canAccessPrivate bool
	err := database.QueryRowContext(ctx, `SELECT
has_table_privilege('public.published_site_assets', 'SELECT') AND has_table_privilege('public.published_domain_routes', 'SELECT')
AND has_table_privilege('public.published_managed_subdomains', 'SELECT'),
has_table_privilege('public.published_site_assets', 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR
has_table_privilege('public.published_domain_routes', 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR
has_table_privilege('public.published_managed_subdomains', 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER') OR
EXISTS (
    SELECT 1 FROM pg_class AS objects
    JOIN pg_namespace AS schemas ON schemas.oid = objects.relnamespace
    WHERE schemas.nspname = 'public'
      AND objects.relkind IN ('r', 'p', 'v', 'm', 'f')
      AND objects.relname NOT IN ('published_site_assets','published_domain_routes','published_managed_subdomains')
      AND has_table_privilege(objects.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
)`).Scan(&canRead, &canAccessPrivate)
	if err != nil || !canRead || canAccessPrivate {
		return errors.New("the site server requires a database role with SELECT on the three public hosting views and no access to private tables")
	}
	return nil
}
