# Changelog

## 0.2.0 (2026-12-25)

- Staff login with 2FA, recovery codes, invitations, password reset and session limits.
- Permission engine with roles, modules and record scope. Admin screens for employees and the permission matrix.
- Customer registration, login, profile, phone verification, addresses, sessions and optional 2FA.
- Business applications with documents, review, suspension and team members.
- Consent records and customer data requests.
- Audit log that is saved with each change and cannot be edited. Database rights are set table by table.
- CSRF protection and a strict content security policy on both websites.
- Run `node scripts/setup-local.mjs` and `node scripts/upgrade-local-database.mjs` once on computers set up during Phase 1.

## 0.1.0 (2026-12-25)

- Phase 0 documents approved.
- API foundation: configuration checks, safe logging, shared error format, health checks, route access declarations and generated OpenAPI file.
- Design system: dark and light themes, glass and solid surfaces, core components, automated contrast check.
- Storefront and admin shells. The admin overview shows live system status.
- Local MySQL 8.4 and Redis with separate migration and application accounts. First migration adds `settings`.
