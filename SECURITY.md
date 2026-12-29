# Security policy

The current `main` branch receives security fixes. There are no supported historical releases yet.

## Report privately

Use **Security → Report a vulnerability** on the repository if available. Otherwise contact the repository owner through an existing private channel. If neither is available, open a general issue asking for a private contact channel without describing the vulnerability. Do not include sensitive details in a public issue or pull request.

Provide the affected commit, prerequisites, observed impact and a minimal reproduction using disposable accounts. Remove credentials, session cookies, application keys, personal data and customer content. Test only installations you control.

## Operating an instance

- Generate a separate application key per installation and keep all secrets outside Git. Revoke exposed credentials promptly and review access logs.
- Keep debug mode off on public deployments. Protect logs because development mail can include reset links.
- Use authenticated PostgreSQL connections in shared environments. Restrict the static reader to published assets.
- Review trusted proxy ranges in `bootstrap/app.go` before deployment. Keep the optional runner isolated and its management endpoint private. Never run untrusted code on the dashboard host.
- Review [hosting requirements](docs/hosting.md) and dependency notices before distributing builds.
