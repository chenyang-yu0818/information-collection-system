# Information Collection System: Agent Guide

## 1. Project Goal

Build a lightweight, production-oriented information and document collection system for immigration consultants.

Phase 1 is not an autonomous immigration decision system. Consultants make every final case and document decision. The system reduces repetitive collection, follow-up, file organization, and configuration work.

The current pilot supports **CAQ only**. Do not restore older LMIA, study-permit, visitor-record, or visa case types unless the product owner explicitly asks for them.

## 2. Product Language

- The default and primary UI language is Simplified Chinese.
- Set HTML language to `zh-CN` and Django language to `zh-hans`.
- Staff-entered configuration content is Chinese-first.
- English remains an optional future translation; do not make English fields mandatory.
- Do not hard-code translated copies into a second schema. Future translations belong in a translation table or JSON translation field.

## 3. Technology Direction

### Frontend

- Keep the current vanilla JavaScript single-page application during the Django migration.
- Use the existing product styles in `src/styles.css`.
- Do not introduce a global CSS framework that changes all forms, buttons, or tables without visual approval.
- Do not rewrite the frontend in React, Vue, or Tailwind without an explicit architecture decision.
- Client Portal pages must remain simple, mobile-friendly, and task-focused.

### Backend

- All new backend work uses **Django 6.x** and Python 3.12 or newer.
- The target backend lives in `backend/`.
- PostgreSQL is the production database. SQLite is allowed only for local development and tests.
- Use Django ORM, migrations, authentication, permissions, storage APIs, and admin.
- `server.mjs` and `storage.mjs` are legacy compatibility code. Fix critical defects there when needed, but do not add new domain features to the Node backend.
- Do not switch Docker production traffic to Django until the parity checklist in section 11 is complete.

## 4. Repository Map

- `index.html`: frontend entry point.
- `src/app.js`: current SPA rendering, routing, forms, and compatibility API client.
- `src/styles.css`: product-specific styles for the staff workspace and client Portal.
- `src/information-sections.js`: current information form catalog.
- `src/caq-intake.js`: legacy CAQ decision flow used by the current SPA.
- `seed/initial-workspace.json`: current compatibility seed.
- `server.mjs`: legacy Node HTTP API and static server.
- `storage.mjs`: legacy JSON/PostgreSQL workspace storage adapter.
- `backend/config/`: Django project configuration.
- `backend/cases/`: Django business models, admin, APIs, services, and tests.
- `docs/`: architecture, schema, API, deployment, and acceptance documentation.

## 5. Non-Negotiable Business Rules

1. Only staff can create a client or Case.
2. Clients do not create accounts in Phase 1. They enter through a unique Case Portal link.
3. A Portal token can access only its own Case.
4. Consultants see assigned Cases; managers and admins can see all Cases in their company.
5. Every tenant query must be scoped to the signed-in user's `tenant_id`.
6. Information sections, fields, documents, guides, samples, reminder rules, and CAQ decision questions must be configurable.
7. The client never sees technical keys, rule JSON, tenant data, internal notes, or another client's data.
8. A client upload logically replaces the current file for that material. The client UI must not show V1/V2/V3.
9. Replacement must still produce an audit event. If an old object is retained for compliance or backup, it is archival and is not a client-visible version.
10. AI may flag format, size, clarity, dates, expiry, or suspected missing pages. A consultant makes the final decision.

## 6. CAQ Decision Flow

CAQ intake is a question-by-question wizard:

1. Show one consultant question.
2. Save the answer.
3. Evaluate visibility and document effects.
4. Show the next applicable question.
5. Present the generated information and document checklist.
6. Let the consultant add or remove items before creating the Case.
7. Require a reason when disabling a generated required item.

Do not encode new decision questions in frontend `if/else` blocks.

### Editing the mind map

Use `DecisionRuleSet` and `DecisionQuestion`:

- Edit a draft rule set in Django Admin.
- Add, edit, delete, enable, disable, and drag/reorder questions.
- Store question visibility in `visibility_rule`.
- Store checklist changes in `document_effects`.
- Validate missing keys, circular dependencies, invalid option values, and missing document references before publication.
- Publishing creates an immutable numbered version.
- New Cases use the latest published version.
- Existing Cases remain linked to the version used when they were created.
- Never mutate a published version in place.
- Write an `AuditLog` entry for draft creation, publication, rollback, and deletion.

## 7. Information and Document Configuration

### Information

- Organize fields as `InformationCategory -> InformationSection -> InformationField`.
- Admin editing works at one selected Section at a time.
- Fields support order, enable/disable, required status, type, options, conditions, and repeat groups.
- Customer forms show one Section at a time.
- Conditional repeat groups start with one row and use an add button for additional rows.

### Documents

- Organize templates as `DocumentCategory -> DocumentTemplate`.
- Search and selection interfaces must filter by category first.
- A Case has one `CaseDocumentRequirement` per document template.
- Source is configurable per Case: `client` or `company`.
- Company-prepared documents follow a company workflow and do not present a normal client upload until a signed copy is requested.
- `StoredFile` is the single current file for a requirement.

### Guides and samples

- Guide text is stored in `Guide`.
- Images, PDFs, videos, and links are stored in `GuideAsset`.
- Image/PDF/video types must provide a real file upload control, not only a URL field.
- External links remain supported.
- Validate MIME type, extension, size, and tenant ownership on upload.

## 8. File Storage

- Development default: Django `FileSystemStorage` under `MEDIA_ROOT`.
- Production target: a private Google Drive integration or another approved private object store.
- Persist `storage_provider`, `storage_path`, `google_drive_file_id`, `google_drive_folder_id`, original filename, normalized filename, MIME type, size, and SHA-256 checksum.
- Files are private. Never expose `MEDIA_ROOT` as an unrestricted public directory.
- Staff downloads require authentication, tenant authorization, and Case authorization.
- Portal downloads require the matching Portal token and Case ownership.
- Use streaming responses or short-lived signed links.
- A chat attachment copied directly to Google Drive does not complete a Portal requirement unless a consultant explicitly attaches it to that requirement in the system.

## 9. Reminders and Timeline

The Timeline is a completion and follow-up tool, not an upload activity feed.

- Generate reminders for incomplete information and documents.
- Example: seven days after Case creation, remind the assigned consultant what remains incomplete.
- A reminder must identify the Case, audience, due time, and unresolved tasks.
- Mark reminders complete when their completion condition becomes true.
- Keep detailed upload actions in `AuditLog`, not in the client Timeline.

## 10. Security

- Use Django session authentication for staff.
- Hash all passwords through Django auth; never store plain-text credentials.
- Require password change for temporary passwords.
- Use CSRF protection on mutating staff APIs.
- Portal tokens must be unguessable and revocable. Do not log raw tokens.
- Enforce role and tenant permissions in views/services, not only in the UI.
- Validate upload MIME type and size server-side.
- Record staff changes, approvals, overrides, disabled items, file replacements, and rule publications in `AuditLog`.
- Never commit production secrets, database dumps, uploads, or real client information.

## 11. Django API Parity Checklist

The Django service can replace `server.mjs` only after all items below pass integration tests:

- `GET /api/health`
- staff login, logout, session, password change
- staff account create/edit/deactivate/reset password
- current user's tenant-scoped client list and client detail
- CAQ wizard configuration and evaluation
- Case creation with generated information and document requirements
- Portal token validation and Case-state retrieval
- information answer save/resume
- file upload, replacement, authorized download, review, and revision request
- content asset upload/delete
- Guide/Sample CRUD
- reminder evaluation and completion
- audit logging
- migration of existing compatibility workspace data
- frontend end-to-end smoke test
- backup and restore test

Until parity is complete, keep `server.mjs` operational and describe Django as the migration target, not the active production API.

## 12. Development Commands

### Current compatibility app

```bash
npm install
npm test
npm start
```

### Django backend

```bash
cd backend
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python manage.py makemigrations --check
python manage.py migrate
python manage.py check
python manage.py test
```

## 13. Change Discipline

- Read the surrounding implementation before editing.
- Keep customer data and configuration separate from presentation code.
- Add a Django migration for every model change.
- Add focused tests for rules, tenant isolation, permissions, uploads, and replacements.
- Do not silently rewrite existing user data.
- Do not delete working compatibility code before Django parity and data migration are verified.
- Keep cards at 8px radius or less and avoid oversized dashboard typography.
- Before delivery, verify desktop and mobile layouts and exercise every visible button.
