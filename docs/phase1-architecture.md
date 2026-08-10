# AI Case Management System - Phase 1 Architecture

## 1. Phase 1 Product Scope

Phase 1 is a lightweight customer information and document collection system for study abroad and immigration cases. It is not an autonomous AI decision system. Consultants remain responsible for final document review and case judgment.

Core modules:

1. Client Information
2. Document Portal
3. Timeline and Reminder

Deferred modules:

- WeCom / WeChat group bot
- Complex AI legal assessment
- Deep Google Drive automation
- Fully automated document eligibility decisions

## 2. Architecture Overview

Recommended production architecture:

- Frontend: React / Next.js or equivalent SPA framework
- Backend: REST API or tRPC-style API
- Database: PostgreSQL
- File storage: protected persistent server volume in Phase 1, Google Drive or S3-compatible storage later
- Auth:
  - Staff: normal staff login with role-based access
  - Client: case-bound portal token link, no password in Phase 1
- Background jobs: scheduled reminder evaluator
- AI layer: optional service interface only, used for lightweight checks and future guide-based Q&A

The implemented Phase 1 application uses a Node server for individual staff accounts, salted password hashes, HttpOnly sessions, first-login password replacement, and role access. Business configuration, case records, answers, and file metadata use a revision-controlled shared workspace backed by PostgreSQL in deployment or server JSON files in local development. Binary uploads use protected server storage and permission-checked download routes. Browser `localStorage` is only a recovery cache.

## 3. Core Design Principles

### Simple Client Portal

The client portal should only show what the client needs to do:

1. Information: confirm reused answers or fill missing information.
2. Required Documents: reuse an approved valid file or upload the requested current file.
3. Additional Documents: optionally send supplementary material not already in the main checklist.
4. Review & Finish: check missing tasks and send the completed collection to the consultant.

### Configurable Back Office

Business users must be able to edit without code changes:

- Information sections
- Fields
- Document requirements
- Guides
- Samples
- Simple reminder templates
- Case type configuration

### Modular Case Type Configuration

Case types select reusable information sections and document templates. Creating a case instantiates case-specific requirements from the configured templates.

## 4. Main Entities

### Customer

Long-lived client identity. Stores stable profile data and links all cases, information snapshots, and document library files.

### Case

One service matter for one customer and one case type. It owns a portal token, status, assigned consultant, information requirements, document requirements, timeline events, and reminders.

### Case Type

Configurable business template referencing information sections, document templates, and a published decision-rule version. The current pilot contains CAQ, Post-secondary study permit, and Canadian K-12 study permit.

### Information Section

Configurable group of fields such as Personal Information, Education, or Address History.

### Information Field

Configurable field under a section. Supports type, required flag, repeatability, sort order, active flag, and translations.

### Information Snapshot

Versioned client answer set for one section. A new case may reuse the latest active snapshot. If the client says the old data is still valid, the case references it. If not, a new snapshot is created.

### Document Template

Configurable document type such as Passport, Police Certificate, or Employment Letter. Stores guide, sample, validity, source options, and translations.

### Case Document Requirement

Document requirement instantiated for a case. It may be client-provided, company-prepared, disabled with reason, or approved.

### Document File Record

Current uploaded file metadata and storage pointers. In Phase 1, a client re-upload replaces the current file for that document requirement instead of exposing version labels to the client.

### Guide / Sample

Editable content attached to document templates. Samples may be image, PDF, video, or external link. Uploaded sample media is stored as a protected content asset with metadata in the workspace and bytes in the server upload directory.

### CAQ Decision Question

Configurable consultant intake question with a stable key, Chinese title/help text, type, ordered options, optional previous-answer display condition, sort order, and answer-to-document recommendation rules. A newly created case stores a question snapshot and answers so later template edits do not rewrite historical case logic.

### Timeline / Completion Reminder

Completion-focused reminder feed. It tells the client and consultant what is still missing and when follow-up should happen, rather than acting as an upload activity log.

### Reminder Template

Lightweight internal template evaluated against case and document completion state. Phase 1 does not expose a separate reminder rule editor in the main workflow; external messaging is deferred.

## 5. Case Statuses

- Created
- Waiting for Client Information
- Waiting for Documents
- Client Submitted
- Consultant Reviewing
- Need Revision
- Ready for Submission
- Submitted
- Completed

## 6. Document Statuses

- Not Completed
- Uploaded
- Need Revision
- Approved
- Expired
- Disabled
- Company Preparing

## 7. Company Prepared Document Flow

If a document source is `Company prepares`, the client portal should not ask for the final document directly. Instead it should request the supporting information form.

Flow:

1. Waiting for client information
2. Company preparing
3. Waiting for client signature
4. Uploaded signed version
5. Approved

Phase 1 stores this workflow as document requirement status and notes. Dedicated workflow automation can be added later.

## 8. Reuse Logic

### Information Reuse

When creating a new case:

1. Load latest active customer information snapshots by section.
2. If a required section has prior data, show `Use previous answers` directly in Information.
3. Client chooses `Still valid` or `Update`.
4. `Still valid` links the case to the old snapshot.
5. `Update` creates a new version and preserves the old snapshot.

### Document Reuse

When creating a new case:

1. Load the latest approved current document file by document template.
2. Check each template validity rule.
3. If valid and reusable, portal asks whether to reuse.
4. If expired, requirement remains Not Completed or Expired.
5. Manager override can approve expired reuse with reason and audit log.

The current acceptance build implements steps 1-4 for approved, unexpired files. Expired-file manager override remains a production API requirement.

## 9. File Naming

Phase 1 naming rule:

`CUSTOMER-CODE_Customer-Name_Case-Type_Document-Name.{ext}`

Rules:

- Preserve original filename.
- Generate normalized filename.
- A new upload replaces the current file record for the same case document requirement.
- Preserve the original filename and the normalized filename of the current upload.
- Keep `storage_provider`, `storage_path`, `google_drive_file_id`, and `google_drive_folder_id`.

## 10. Permissions

### Admin

- Manage all configuration
- See all cases
- Manage staff

### Manager

- See all cases
- Override expired document reuse with reason
- Review consultant work

### Consultant

- See assigned cases only
- Create cases for assigned clients
- Review document uploads
- Request revisions

### Client

- Access only via case portal token
- See only that case
- No staff backend access

## 11. Multilingual Strategy

English is the base language. Translations are stored as text objects or rows, not separate schemas.

Recommended production approach:

- `translation_key`
- `locale`
- `value`

Phase 1 MVP stores `title_en`, `title_zh`, `description_en`, `description_zh` on configurable content for speed, while keeping the schema compatible with a translation table.

## 12. AI Interface Reservation

AI should be exposed as an advisory service, never as final approval.

Reserved interface:

- `POST /api/ai/document-precheck`
- `POST /api/ai/guide-answer`
- `POST /api/ai/reminder-draft`

Phase 1 allowed checks:

- File exists
- File type
- File size
- Expiry date
- Possible missing page flag, later
- Possible image clarity flag, later

AI output must include:

- `severity`
- `message`
- `needs_human_review`
- `suggested_action`

## 13. Core Flows

### Create Case

```mermaid
flowchart TD
  A["Consultant selects customer"] --> B["System fixes case type to CAQ"]
  B --> C["Consultant answers one intake question at a time"]
  C --> D["System generates categorized recommendations"]
  D --> E["Consultant confirms selected documents and source"]
  E --> F["Instantiate case"]
  F --> G["Generate portal token link"]
  G --> H["Consultant sends link to client"]
```

### Client Information

```mermaid
flowchart TD
  A["Client opens portal link"] --> B["System loads required sections"]
  B --> C{"Prior snapshot exists?"}
  C -->|"Yes"| D["Show reuse confirmation"]
  C -->|"No"| E["Show empty form"]
  D --> F{"Still valid?"}
  F -->|"Yes"| G["Link case to previous snapshot"]
  F -->|"No"| H["Client edits and saves new snapshot"]
  E --> H
  G --> I["Section complete"]
  H --> I
```

### Document Upload

```mermaid
flowchart TD
  A["Case created"] --> B["System creates document requirements"]
  B --> C{"Reusable previous document?"}
  C -->|"Valid"| D["Ask client to reuse or upload new"]
  C -->|"Expired or none"| E["Require upload"]
  D --> F{"Reuse?"}
  F -->|"Yes"| G["Attach prior current file"]
  F -->|"No"| E
  E --> H["Client uploads file"]
  H --> I["Replace current file record"]
  I --> J["Set status Uploaded"]
  J --> K["Create consultant review reminder"]
  K --> L["Consultant Approves or Requests Revision"]
```

### Reminder Evaluation

```mermaid
flowchart TD
  A["Scheduler runs"] --> B["Load internal reminder templates"]
  B --> C["Evaluate completion condition"]
  C --> D{"Condition matched?"}
  D -->|"No"| E["Skip"]
  D -->|"Yes"| F["Create reminder record"]
  F --> G["Show in case reminder/timeline"]
  G --> H["Future: send external message"]
```

## 14. Page Map

### Consultant / Admin Back Office

- Client List
- Client Detail
- Create Case
- Case Detail
- Content Management
  - Information sections
  - Documents
  - Guides and samples
- Upload Status Review

### Client Portal

- Welcome Page
- Reuse Confirmation Page
- Client Information Form
- Document Upload Page
- Not Completed / Completed Document View
- Guide / Sample Modal
- Revision Request Page
- Timeline / Progress Page

## 15. MVP Delivery Phases

### Phase 1A

- Configurable sections, fields, documents, guides, samples
- Case creation
- Portal token access
- Information forms
- Current document upload metadata and replacement behavior
- Upload review
- Timeline events
- Reminder records

### Phase 1B (implemented deployment foundation)

- Real backend API
- PostgreSQL migration
- Staff authentication
- Protected persistent upload storage
- Docker deployment and health checks

### Phase 1B Operations (required before live launch)

- HTTPS domain and reverse proxy
- Malware scanning and off-server encrypted backups
- Monitoring and restore testing
- Scheduled reminder worker

### Phase 1C

- Google Drive sync
- AI precheck adapter
- Guide-based AI Q&A
- Export and reporting
