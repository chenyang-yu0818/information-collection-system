# Phase 1 API Design

The current Node server implements authentication, a shared revision-controlled workspace API, portal-scoped state, protected file upload/download, and health checks. The fine-grained resource endpoints later in this document remain the recommended contract for a future service split; Phase 1 intentionally uses the simpler workspace API.

## Implemented Phase 1 APIs

- `GET /api/health`
- `GET /api/workspace` (authenticated; Consultant response is case-scoped)
- `POST /api/workspace/bootstrap` (Admin only, first initialization)
- `PUT /api/workspace` (authenticated; optimistic revision check for Admin/Manager and permission-aware merge for Consultant)
- `GET /api/portal/:token/state`
- `PUT /api/portal/:token/state` (portal-safe field merge)
- `POST /api/portal/:token/files` (raw protected binary upload with metadata headers)
- `GET /api/portal/:token/files/:file_id` (portal-scoped download)
- `GET /api/files/:file_id` (staff-authenticated and role-scoped download)

PostgreSQL stores the workspace as versioned JSONB in `ics_state`. This keeps the configurable Phase 1 model flexible while the UI and workflows stabilize. The same storage adapter falls back to revisioned server JSON files for local development.

## Auth

### Staff

`POST /api/auth/login`

Staff login is only for Admin, Manager, and Consultant roles.

- `GET /api/auth/session`
- `POST /api/auth/change-password`
- `POST /api/auth/logout`
- `GET /api/staff-users` (authenticated staff directory)
- `POST /api/staff-users` (Admin)
- `PATCH /api/staff-users/:id` (Admin)
- `POST /api/staff-users/:id/reset-password` (Admin)

Passwords are never returned to the browser. The current implementation uses salted `scrypt` hashes, an 8-hour HttpOnly SameSite session cookie, first-login password replacement, account deactivation, and login-attempt limiting.

### Client Portal

`GET /api/portal/:token/state`

Resolves the customer from the case-bound portal token and returns that customer's visible cases. Opening a case still uses its own portal token. No client password is required in Phase 1.

## Future fine-grained resource APIs

The endpoints below are reserved for a later normalized service layer. They are not required by the current Phase 1 client.

### Config APIs

### Case Types

- `GET /api/case-types`
- `POST /api/case-types`
- `PATCH /api/case-types/:id`
- `POST /api/case-types/:id/sections`
- `POST /api/case-types/:id/documents`

### Information Sections

- `GET /api/information-sections`
- `POST /api/information-sections`
- `PATCH /api/information-sections/:id`
- `POST /api/information-sections/:id/fields`
- `PATCH /api/information-fields/:id`

### Document Templates

- `GET /api/document-templates`
- `POST /api/document-templates`
- `PATCH /api/document-templates/:id`

### Guides and Samples

- `GET /api/document-templates/:id/guides`
- `POST /api/document-templates/:id/guides`
- `PATCH /api/guides/:id`
- `DELETE /api/guides/:id`
- `GET /api/document-templates/:id/samples`
- `POST /api/document-templates/:id/samples`
- `PATCH /api/samples/:id`
- `DELETE /api/samples/:id`
- `POST /api/content-assets` - upload an image, PDF, or video sample (Admin/Manager)
- `GET /api/content-assets/:id` - protected inline sample access for staff or a valid Portal Link

### CAQ Decision Questions

- Stored in the shared workspace `caqQuestions` collection.
- Admin/Manager workspace patches can add, edit, delete, and reorder questions and answer-to-document mappings.
- New cases store `intake_question_snapshot`, `intake_answers`, and the consultant-confirmed material requirements.

### Reminder Templates

- `GET /api/reminder-rules`
- `POST /api/reminder-rules`
- `PATCH /api/reminder-rules/:id`

### Staff Case APIs

### Customers

- `GET /api/customers`
- `POST /api/customers`
- `GET /api/customers/:id`
- `PATCH /api/customers/:id`
- `GET /api/customers/:id/cases`
- `GET /api/customers/:id/document-library`

### Cases

`POST /api/cases`

Creates a case, instantiates required information sections and document requirements, and generates a portal token.

Request:

```json
{
  "customer_id": "uuid",
  "case_type_id": "uuid",
  "assigned_consultant_id": "uuid",
  "due_date": "2026-08-30",
  "document_overrides": [
    {
      "document_template_id": "uuid",
      "source": "client",
      "is_required": true,
      "status": "Not Completed",
      "disabled_reason": null
    }
  ]
}
```

Response:

```json
{
  "case_id": "uuid",
  "case_number": "CASE-2026-0001",
  "portal_link": "https://app.example.com/portal/secure-token"
}
```

Other endpoints:

- `GET /api/cases`
- `GET /api/cases/:id`
- `PATCH /api/cases/:id`
- `POST /api/cases/:id/timeline-events`
- `POST /api/cases/:id/reminders/evaluate`

### Upload Review

- `GET /api/reviews/uploads`
- `POST /api/document-requirements/:id/approve`
- `POST /api/document-requirements/:id/request-revision`
- `POST /api/document-requirements/:id/disable`
- `POST /api/document-requirements/:id/manager-override`

### Client Portal APIs

### Portal Summary

`GET /api/portal/:token`

Returns:

- Case summary
- Required information sections
- Reuse candidates
- Document requirements
- Guides and samples
- Timeline events visible to client

### Information

`POST /api/portal/:token/information/:section_id/reuse`

```json
{
  "reuse_decision": "accepted",
  "snapshot_id": "uuid"
}
```

`POST /api/portal/:token/information/:section_id`

Creates a new information snapshot.

```json
{
  "values": {
    "first_name": "Alex",
    "date_of_birth": "2001-01-20"
  }
}
```

### Documents

`POST /api/portal/:token/documents/:requirement_id/reuse`

`POST /api/portal/:token/documents/:requirement_id/upload`

Multipart upload. Backend replaces the current file record for this document requirement and generates a normalized filename.

Response:

```json
{
  "file_id": "uuid",
  "normalized_filename": "C-001_Alex-Chen_Study-Permit_Passport.pdf",
  "status": "Uploaded"
}
```

### Timeline

- `GET /api/portal/:token/timeline`
- `GET /api/portal/:token/reminders`

## AI Reserved APIs

### Document Precheck

`POST /api/ai/document-precheck`

```json
{
  "case_id": "uuid",
  "requirement_id": "uuid",
  "file_id": "uuid"
}
```

Response:

```json
{
  "severity": "warning",
  "message": "The file is a JPG. Please confirm all pages are included.",
  "needs_human_review": true,
  "suggested_action": "consultant_review"
}
```

### Guide Answer

`POST /api/ai/guide-answer`

Answers client questions using only approved guide and sample content.

### Reminder Draft

`POST /api/ai/reminder-draft`

Drafts reminder copy for staff approval.
