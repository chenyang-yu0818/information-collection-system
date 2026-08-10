# Deployment Guide

## Target architecture

Use one application container, one PostgreSQL database, one persistent upload volume, and an HTTPS reverse proxy. The app serves both the staff workspace and client portal from the same domain.

```text
Internet
  -> HTTPS reverse proxy / managed load balancer
  -> Information Collection System (Node.js, one instance)
      -> PostgreSQL (accounts and shared workspace)
      -> persistent upload volume (protected files)
```

Client uploads are never exposed as static paths. Downloads pass through application authorization using either an HttpOnly staff session or the matching portal token.

## First deployment

1. Install Docker and Docker Compose on the server.
2. Copy the project to the server.
3. Copy `.env.example` to `.env`.
4. Replace all database and bootstrap passwords with long unique values.
5. Run `docker compose up -d --build`.
6. Confirm `http://127.0.0.1:4173/api/health` returns `ok: true` and `backend: postgresql`.
7. Configure an HTTPS reverse proxy for the final domain and forward traffic to port 4173.
8. Sign in as Admin, change the temporary password, create the real staff accounts, and deactivate sample accounts that are not needed.
9. Review the sample configuration, then import the approved production content backup.

Bootstrap password variables are used only when the staff account store is created for the first time. Changing them later does not reset existing accounts.

## Persistent data

Docker Compose creates two named volumes:

- `postgres_data`: staff accounts and the shared workspace.
- `app_data`: uploaded client files and local operational data.

Do not deploy without persistent volumes. Container replacement must not remove either volume.

## Backups

Run both of these on a schedule:

1. PostgreSQL backup using `pg_dump`.
2. Encrypted backup of the upload volume.

Admin can also download a JSON workspace backup from System & Backup. That JSON does not replace the binary upload-volume backup.

Test restoration on a separate environment before accepting real clients.

## Security checklist

- HTTPS is mandatory for staff passwords and portal links.
- Use a private database network; do not publish PostgreSQL port 5432.
- Store `.env` outside source control and restrict file permissions.
- Limit server and backup access to authorized operations staff.
- Add malware scanning for uploaded files before broad production use.
- Configure off-server encrypted backups and retention.
- Monitor `/api/health`, disk space, database health, failed logins, and HTTP 5xx responses.
- Rotate portal links if they are disclosed to the wrong recipient.

## Scaling note

Phase 1 should run as one application instance. Staff sessions are held in application memory, so an application restart signs staff out. Before running multiple app replicas, move sessions to a shared store such as Redis or PostgreSQL.

## Google Drive migration

File metadata already includes `storage_provider`, `storage_path`, `google_drive_file_id`, and `google_drive_folder_id`. A later storage adapter can upload to Google Drive or object storage while preserving the portal and review workflow.
