# Production Readiness Boundary

The current build is a deployable shared Phase 1 web application. It includes individual staff accounts, role-based case scope, shared server data, PostgreSQL support, protected upload/download routes, Docker deployment, health checks, and JSON backup/restore.

It still requires environment-specific security and operations work before collecting real client identity documents.

## Implemented application controls

1. Salted `scrypt` staff password hashes, forced first-login password changes, HttpOnly cookies, session expiry, and login throttling.
2. Admin, Manager, and Consultant permissions with Consultant case filtering enforced by the API.
3. Portal-token case scoping enforced by the API; clients do not receive staff accounts.
4. Revision-controlled shared workspace persistence with PostgreSQL or a local server-file fallback.
5. Protected binary upload storage; files are not served from public static paths.
6. Server-side file type and size validation plus current-file replacement in application state.
7. Docker Compose deployment with PostgreSQL, persistent upload volume, and `/api/health`.

## Required before real client use

1. Deploy behind HTTPS and confirm secure-cookie behavior through the selected reverse proxy.
2. Replace plain portal tokens at rest with hashed, revocable credentials; add optional one-time verification codes and portal access logs.
3. Add malware scanning, encrypted off-server file backups, retention/deletion rules, and restore testing.
4. Add production monitoring, centralized error reporting, disk-space alerts, and audit-log retention.
5. Keep one app instance for Phase 1, or move staff sessions to Redis/PostgreSQL before horizontal scaling.
6. Complete privacy policy, consent language, data residency, and Canadian privacy/legal review.
7. Configure transactional email/SMS or approved WeChat/WeCom integration only after message templates and consent are approved.
8. Connect an approved translation service if automatic translation is required. Preserve English as the source text and record translation status.
9. Perform penetration testing, accessibility testing, browser compatibility testing, and a pilot with non-production data.

## AI boundary

Any future AI service must return advisory findings only. Store provider, model, prompt version, confidence, and output; require consultant confirmation before changing a document or case status.
