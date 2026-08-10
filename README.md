# Information Collection System

Phase 1 acceptance build for immigration and study-abroad client information collection, document intake, consultant review, and completion follow-up.

## Local start

Requirements: Node.js 18 or later.

```bash
npm start
```

Open `http://127.0.0.1:4173`.

The local server now provides a shared workspace for all browsers on that server. Staff accounts, clients, cases, portal answers, document status, configuration, and uploaded files are stored under the ignored `data/` directory. Browser `localStorage` is only a recovery cache.

## Initial staff accounts

Each staff member signs in with an individual account. Initial local acceptance accounts are:

- Admin: `admin@example.com` / `Admin@2026`
- Manager: `manager@example.com` / `Manager@2026`
- Consultant: `emily@example.com` / `Consultant@2026`

Every initial password is temporary. The system requires a private replacement password on first sign in.

Admin can create, edit, deactivate, and reset staff accounts under Staff Accounts. Manager can see all cases and manage business content. Consultant can see only clients and cases assigned to that consultant.

## Shared web application

Staff authentication is server-backed: passwords use salted `scrypt` hashes, sessions use HttpOnly cookies and expire after 8 hours, and account records are stored in the ignored `data/` directory. Login attempts are rate-limited and temporary passwords require replacement.

Business data is loaded and saved through the server API. Local development uses revisioned server JSON files. Set `DATABASE_URL` to use PostgreSQL without changing application code. Client uploads are written to a protected server directory and can only be downloaded through an authorized staff session or the correct case portal link.

Use Admin > System & Backup to download or restore a complete JSON backup of the shared workspace.

## Deploy with Docker

1. Copy `.env.example` to `.env` and replace every example password.
2. Run `docker compose up -d --build`.
3. Open `http://SERVER_IP:4173` for initial verification.
4. Put the app behind an HTTPS reverse proxy and connect the final domain.

Docker Compose runs one application instance, PostgreSQL, and persistent volumes for both database records and uploaded files. Check deployment health at `/api/health`.

A fresh Docker deployment automatically loads the sanitized template in `seed/initial-workspace.json`. It contains the configured information sections, three pilot Case Types, document catalog, guides, and samples, but no customers, cases, answers, or uploads.

The current seed contains CAQ, Post-secondary study permit, and Canadian K-12 study permit, together with 12 categorized information sections, 236 field templates, 55 document types, and one versioned consultant intake flow per Case Type. Staff maintain customer-facing content in Chinese. The client portal is Chinese-only in this delivery; stable internal keys remain available for future translation and form mapping.

Admin and Manager can maintain each decision flow in Content Management: add/edit/delete/reorder questions in a draft, set previous-answer display conditions, map answers to information questions and documents, validate the draft, and publish a numbered version. New cases use the latest published version while existing cases keep their question snapshot and generated checklist. Image, PDF, and video guide samples can be uploaded directly to protected server storage.

The Django migration target can import the same catalog without duplicating configuration:

```bash
cd backend
python manage.py seed_case_types --tenant COMPANY_SLUG
```

For the Chinese client handoff procedure, see `DELIVERY_README_CN.md`.

The detailed production checklist and backup procedure are in `docs/deployment.md`. HTTPS, off-server backups, malware scanning, and operational monitoring remain deployment responsibilities before live client use.

## Handoff documents

- `docs/owner-acceptance-guide.md`
- `docs/acceptance-three-case-types.md`
- `docs/consultant-user-guide.md`
- `docs/production-readiness.md`
- `docs/deployment.md`
- `docs/material-task-matrix.md`
- `docs/information-section-matrix.md`
- `docs/workbook-configuration-cn.md`
- `docs/phase1-architecture.md`
- `docs/schema.sql`
- `docs/api-design.md`
