# ReFashion Lab

Old fabric. New function. Less waste.

Web app for the ITEE SPOT innovation challenge: give an old garment, choose who remakes it, sell it in a shared marketplace.

- `design/` — technical design and the v2 screen mockups (reference only)
- `backend/` — FastAPI API (Python 3.12, Poetry)
- `frontend/` — React 18 + TypeScript + Vite app

## Prerequisites

- Python 3.12
- [Poetry](https://python-poetry.org/) 2.x
- Node.js 20+ and npm

## First-time setup

All commands run from the repo root in PowerShell.

1. Create your local config (never commit `.env`):

   ```powershell
   Copy-Item .env.example .env
   ```

   Empty `DATABASE_URL` means local SQLite; for Supabase use the **Session pooler** connection string. Set `JWT_SECRET` (32+ random characters), `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `SEED_MEMBER_PASSWORD` (8+ characters each).

2. Backend dependencies (Poetry creates the venv in `backend/.venv`):

   ```powershell
   cd backend; poetry env use 3.12; poetry install
   ```

3. Frontend dependencies:

   ```powershell
   cd frontend; npm install
   ```

## Run

Use two terminals.

Backend on http://localhost:8000 (interactive API docs at http://localhost:8000/docs):

```powershell
cd backend; poetry run uvicorn app.main:app --reload --port 8000
```

Frontend on http://localhost:5173:

```powershell
cd frontend; npm run dev
```

Open http://localhost:5173. It shows **Station online** when the API answers `GET /api/health`.

## Test

Backend tests:

```powershell
cd backend; poetry run pytest
```

Frontend tests (Vitest):

```powershell
cd frontend; npm test
```

Frontend type-check and production build:

```powershell
cd frontend; npm run build
```

After changing the backend API, regenerate the frontend types and commit the result:

```powershell
cd frontend; npm run api:types
```

Tests always use a temporary SQLite database and a temporary photo folder, never Supabase.

## Photos

Garment photos go to a private Supabase Storage bucket (`garment-photos`, created on startup) when `SUPABASE_SERVICE_KEY` is set and the project URL is known: `SUPABASE_URL`, or derived from the Supabase pooler username in `DATABASE_URL`. Otherwise they're saved in `backend/uploads/` (gitignored), which is the offline booth mode. Reset deletes every uploaded photo. Either way the browser only ever gets short-lived signed links (1 hour), never a key.

## Seed and reset

Create the tables and load the synthetic demo data (this wipes the app's tables first):

```powershell
cd backend; poetry run python -m app.seed
```

It prints only the database host, never credentials. Against Supabase it refuses to run while `JWT_SECRET`, `ADMIN_PASSWORD` or `SEED_MEMBER_PASSWORD` is missing or still the default. On Postgres every table gets Row Level Security with no policies, so Supabase's Data API can't read them.

Seeded accounts: the Lab admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`, and five members (`noora@example.com`, `elias@example.com`, `aino@example.com`, `ville@example.com`, `mari@example.com`) with `SEED_MEMBER_PASSWORD`.

In the app, Lab staff can reset the demo with `POST /api/lab/reset`. It restores the same data and ends every open session.
