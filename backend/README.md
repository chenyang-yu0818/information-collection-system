# Django 6 Backend

This directory is the target backend for the Information Collection System.

## Current migration boundary

- The existing `server.mjs` service remains the active compatibility API while Django endpoints are implemented.
- New backend domain logic belongs in this Django project.
- Docker must not switch from `server.mjs` to Django until the API parity checklist in `AGENTS.md` is complete.
- The Django admin is the future configuration interface for CAQ questions, information sections, documents, guides, samples, staff accounts, and reminders.

## Local verification

```bash
cd backend
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

The health endpoint is `http://127.0.0.1:8000/api/health`.

## Docker migration service

From the repository root:

```bash
docker compose --profile django up --build django
```

This starts the Django migration backend on port `8000`. The current compatibility application remains on port `4173` until API parity is complete.
