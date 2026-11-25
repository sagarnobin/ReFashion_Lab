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

   Empty `DATABASE_URL` means local SQLite. Change `JWT_SECRET` and `ADMIN_PASSWORD`.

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

Frontend type-check and production build:

```powershell
cd frontend; npm run build
```

## Seed and reset

Added in milestone M1.
