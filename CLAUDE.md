# ReFashion Lab — project rules for Claude Code

Read this file fully at the start of every session. Then read `design/tech-design.md` before planning any milestone.

## What we are building
A web app for the ITEE SPOT innovation challenge (theme: Reuse, Repurpose, Recycle). People give old garments and pick one of 3 routes:
A) make it yourself with AI-guided steps, B) hand it to the Lab, C) post it as a challenge for a maker.
Finished pieces pass the Lab's quality check and are sold in a shared marketplace; makers and donors earn a share.
Judges click through it live at a booth, so it must feel like a real product: no dead buttons, clear feedback, stable.

## Source of truth (in this order)
1. `design/tech-design.md` — architecture, data model, API per screen, AI pipeline, build plan (milestones M0–M7).
2. `design/mockups-v2/*.dc.html` — the UI reference for every screen. They are design-canvas files, not runnable pages:
   read them for layout, copy, colours, states and seed data. `design/mockups-v2/README.md` explains the screens.
3. This file — working rules.
If they disagree, stop and ask the user. Do not guess.

## Stack (decided — do not swap without asking)
- Frontend: React 18 + TypeScript + Vite, React Router, TanStack Query, Zustand, hand-rolled CSS (`src/styles/tokens.css` + CSS modules). No UI kit.
- Backend: Python 3.11+, FastAPI, SQLModel, Pydantic v2, bcrypt + JWT auth.
- Database: Postgres on Supabase (photos in Supabase Storage). SQLite for local/offline. Same models for both (generic JSON columns).
- AI (Route A guide, text-only): one model call along `GUIDE_MODELS` (Gemini Flash Lite → Gemma → Groq) → cache → rulebook-only fallback. The photo is never sent to a model. The rulebook decides; the LLM only writes the words; the backend validates the answer and adds pictures and safety lines.
- Hosting: Render free (`render.yaml`: static site + Docker web service from `backend/Dockerfile`), sharing the Supabase project with local dev. Booth/offline: `docker-compose.yml` (SQLite, rulebook-only guide).

## Roles and security (must hold everywhere)
- Two roles: `member` (sign-up allowed) and `lab` (one seeded admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`; no staff sign-up).
- Sign-in page has a Member / Lab staff toggle; the server rejects non-lab accounts on the staff tab.
- Every `/api/lab/*` route depends on `require_role("lab")`. Members only see and change their own data.
- Secrets only in `.env` (never committed). The browser never receives Supabase or AI keys.

## Coding rules
- Money is integer cents, EUR. Material fee €1.00 is taken before the split. Split logic lives in one pure function with tests.
- Status values are enums exactly as in the tech design (items, challenges, listings, drop-offs, payouts).
- Only the Lab sets prices (QC approve and listing edits); member endpoints reject any price field with 422.
- Every button either calls the API or is not rendered. Every mutation shows a toast. Loading = skeleton, error = toast with retry.
- Match the mockup for each page: same copy, structure and tokens. Colours only via `tokens.css` variables.
- Accessibility floor: real buttons/links/labels, visible focus ring, ≥44px touch targets, `prefers-reduced-motion` respected.
- Seed data is synthetic but consistent: every listing, challenge and sale points to real seeded users and garments.
- Keep dependencies minimal; ask before adding a new package not listed above.

## How we work
- One milestone at a time (see the build plan in the tech design). Start each in plan mode, wait for approval, then build.
- After each milestone: run tests and the app, report what works and what doesn't, then commit with a clear message.
- Small, reviewable changes. Explain anything non-obvious in 1–2 lines in the PR/commit message, not long comments.
- Never commit `.env`, never print secrets, never run destructive commands (dropping the cloud DB, force-push) without asking.

## Commands
Run from the repo root in PowerShell. Backend uses Poetry; its venv lives in `backend/.venv` (set by `backend/poetry.toml`). No Makefile or wrapper scripts.
- Backend setup: `cd backend; poetry env use 3.12; poetry install`
- Backend dev: `cd backend; poetry run uvicorn app.main:app --reload --port 8000` (API docs at http://localhost:8000/docs)
- Frontend setup: `cd frontend; npm install`
- Frontend dev: `cd frontend; npm run dev` (http://localhost:5173)
- Tests: `cd backend; poetry run pytest` — frontend: `cd frontend; npm test` (Vitest) and `npm run build` (type-check + build)
- API types: `cd frontend; npm run api:types` — rerun after any backend schema change and commit `openapi.json` + `src/api/schema.d.ts`. It runs openapi-typescript through a pinned `npx` (needs TypeScript 5; the app uses TypeScript 7), so it is not in package.json.
- Add a backend package: `cd backend; poetry add <pkg>` (dev-only: `poetry add --group dev <pkg>`); never pip.
- Seed / reset: `cd backend; poetry run python -m app.seed` (creates tables, wipes and reseeds; refuses a remote DB while JWT_SECRET / ADMIN_PASSWORD / SEED_MEMBER_PASSWORD are missing or default). In the app: `POST /api/lab/reset` (Lab only).
- Tests always run on a temporary SQLite file (`tests/conftest.py`), never on Supabase.
- Config: both apps read the repo-root `.env` (copy from `.env.example`).
- Booth (Docker, offline, http://localhost:8080): `docker compose build`, `docker compose run --rm api python -m app.seed`, `docker compose up -d`, `docker compose down` (add `-v` to wipe its data).
- Deploy: push `main`; Render builds from `render.yaml`. Secrets are entered in the Render dashboard (`sync: false`), never in Git. `VITE_API_URL` is baked in at build time.
- Rulebook: `backend/app/rulebook/*.json` + `prompt.md` (owned with the designer). It is validated and loaded at startup, so a bad edit stops the backend and `pytest` with the file and key; restart the backend after editing (uvicorn `--reload` does this for you). Bump `version` in every file together.
