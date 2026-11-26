# ReFashion Lab — Technical Design (2-day demo build)

Nov 25, 2026 · @Nobin · Draft for review

## Goal and scope

In 48 hours we ship one working web app that turns the 15 v2 mockup screens ([App Mockups v2](https://claude.ai/artifact/H6e8FF445UAYLf35x9Wb8p)) into a single connected product with two roles, member and Lab staff, and one real AI step: photo in, guided upcycle plan out. The software has to win rubric criteria 3 (community utility) and 4 (visual appeal and interactivity), and support 5 (engineering quality and safety), so judges must be able to click through it without hitting a dead button.

**The demo must prove:**

1. A photo of a real garment gets a real AI analysis and 3 matching projects from the curated library.
2. One action ripples across roles: approving an item in Quality check makes it appear in the Marketplace; a sale updates the maker's Earnings with the correct split.
3. It runs reliably at the booth: works offline from cache, resets to a clean seed in one click.

**In scope:** the 15 v2 screens (member app and Lab console), sign-up and sign-in with two roles enforced on the server, shared state across screens, the AI scan with fallbacks, cart and checkout with simulated payment, split logic, staff-only reset, synthetic seed data that is consistent across every screen.

**Out of scope for the demo:** real payment gateway, real payouts to banks, password reset and email verification, multiple staff accounts or staff sign-up, model fine-tuning, notifications, shipping integration.

## Roles, sign-in and the demo flow

**Decision: minimal real auth with two roles, enforced on the server. Anyone can create a member account; the one Lab admin account is created by the seed script. No demo-account shortcuts on screen.** A judge who watches you sign out and sign back in as staff, and sees different screens and permissions, sees a real system rather than a mockup.

| Role | How the account exists | Lands on | Can use |
| --- | --- | --- | --- |
| Member | Sign-up form, or seeded personas (Noora P., Elias R., Aino L., Ville H., Mari S.) | Home: Give a garment | Give a garment (3 routes), guided steps, challenge board and claims, marketplace, cart and checkout, My profile (items, status, earnings, payouts) |
| Lab (admin) | Created by the seed script from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env`; no staff sign-up | Lab console: Overview | Overview, drop-off intake, quality check, challenge management, marketplace management, payouts, reset demo |

### Authentication

**Decision: email + password, one access token, no refresh token.** Simple enough to build in an hour, real enough to defend in jury Q&A. Built in FastAPI rather than Supabase Auth, so all rules live in one place and the app still works offline with SQLite.

| Part | How |
| --- | --- |
| Users table | `users`: id, name, email (unique, lower-cased), password\_hash, role (`member` / `lab`), created\_at |
| Passwords | bcrypt hash only; plain passwords are never stored or logged. Minimum 8 characters |
| Sign-up | `POST /api/auth/register` {name, email, password} → always creates `member`; returns the token. Duplicate email → `409` |
| Sign-in | `POST /api/auth/login` {email, password, as\_role} → wrong email or password → `401` "Email or password is wrong"; `as_role: lab` with a member account → `403` "This account isn't a Lab staff account" |
| Token | JWT signed with `JWT_SECRET` (HS256). Payload: `sub` (user id), `role`, `exp`. Lifetime 12 hours; no refresh token: when it expires the user signs in again |
| Sending it | `Authorization: Bearer <token>`; frontend keeps it in memory and `sessionStorage` (cleared when the tab closes or on Sign out) |
| Who am I | `GET /api/auth/me` → id, name, role; the frontend calls it on load to restore the session |
| Admin account | Created by the seed script from `ADMIN_EMAIL` / `ADMIN_PASSWORD`; there is no way to create a Lab account through the API |

### Role-based access

1. **Every protected route** uses a `current_user` dependency: missing, invalid or expired token → `401`.
2. **Staff routes** (`/api/lab/*`) add `require_role("lab")`: a member token → `403`. Applied once on the Lab router, so no Lab route can forget it.
3. **Ownership:** member routes filter every query by the token's user id. Another member's item, claim, order or payout → `404` (we don't reveal that it exists).
4. **Frontend:** route guards send a member who opens `/lab/*` back to Home, and a signed-out user to `/signin`. Any `401` from the API clears the token and opens sign-in. This is convenience only; the server is what enforces access.
5. **Tests:** sign-up never creates a Lab user; a member gets `403` on every Lab route; a member gets `404` on another member's item; an expired token gets `401`.

**Data:** all marketplace, challenge, sales and member data is synthetic but consistent. Every listing points to a real garment, maker and donor in the seed, and every sale has its split rows. **Reset** (staff only) restores that seed.

**Demo script (about 3 minutes):**

1. Sign in as Noora. Give a pair of jeans, pick Route A, see the scan and options, open the guided steps.
2. Open the marketplace, add two pieces to the cart, check out, pay (simulated).
3. Sign out. Sign in as the Lab admin. Receive a drop-off, approve Noora's tote in quality check, show it live in the marketplace and the sale in Overview.
4. Sign back in as Noora: the tote shows "Listed" in My profile.

## Architecture overview

&#91;embedded content: System architecture · 3 tiers + AI fallback chain\]

The browser talks only to FastAPI. FastAPI owns the database, the curated library, the matching and the money splits. Model calls happen only inside the AI scan, and each step in the chain is tried only when the one before it fails, so a scan always returns.

## AI suggestion engine

**Decision: no fine-tuning. Use a free-tier vision LLM to read the photo, then match against our curated library in plain Python, then let the LLM add notes to the library steps without changing them.** This is what the brief already promised ("picks from known, real projects and does not invent steps"). It is also the only option that fits 48 hours with no GPU and no labelled dataset.

### Why not fine-tune a vision model

- We have no labelled garment photos, and labelling a few hundred would take the whole 2 days.
- Training needs a GPU and serving a custom model needs a paid host. Free hosts sleep or run out of memory.
- The hard part of the demo is not recognising "denim jeans, torn knee". Current vision LLMs already do that zero-shot. The hard part is giving steps that are safe and real, which the library solves.
- **Jury answer:** every scan and every Lab QC decision is stored. That becomes a labelled dataset, and a small fine-tuned classifier can replace step A later with the same interface.

### The pipeline: 3 steps, at most 2 model calls

1. **Prepare (browser).** Resize the photo to 768 px long side, JPEG \~100 KB. Send it with the garment type, description and "what's wrong" chips the user picked.
2. **A — Read the garment (vision LLM call).** The model returns strict JSON validated by Pydantic: `garment_type` (enum), `material` (enum), `colour`, `condition` (good / worn / damaged), `defects[]`, `usable_parts[]` (e.g. legs, back pockets, waistband), `confidence`. Enums come from the library vocabulary, so the output always maps to something we can match.
3. **B — Match (plain Python, no AI).** Score every library project: garment type and material fit, required parts present, no blocking defect, skill level. Return the top 3. Deterministic, testable, instant. This is what the "3 projects match" line on the scan screen shows.
4. **C — Personalise (text LLM call, only when a project is picked).** Optional. Rule-based notes come first (see Intake and guided steps); then the model gets the steps plus the garment profile JSON. The model may only return a short `note` per existing step id ("cut 5 cm above the torn knee") and a one-line intro. Code checks the step ids match; anything else is dropped and the library steps show unchanged.

### Providers and fallbacks (the scan must never fail at the booth)

| Order | Source | When it is used |
| --- | --- | --- |
| 1 | Gemini Flash family (Google AI Studio free key), JSON response schema | Default for steps A and C |
| 2 | Groq free plan, `qwen/qwen3.8-27b` (vision + JSON mode) | Gemini returns 429, error or takes > 8 s |
| 3 | Response cache keyed by image hash | Same photo scanned before; pre-warmed for the 4–5 garments we bring to the booth |
| 4 | Rules on the user's own form input | No network at all: garment type + chips map straight to step B |

The response says which source answered, and the scan readout prints it in DM Mono (`model: gemini-flash · 1.4 s` or `source: cache`). That is honest and it doubles as a talking point.

Free-tier limits are per project and change often, so check the current numbers on the AI Studio and Groq limits pages when creating the keys ([Gemini rate limits](https://aistudio.google.com/docs/rate-limits), [Groq rate limits](https://console.groq.com/docs/rate-limits)). At one or two calls per scan we need only a few dozen requests on demo day.

### Prompt rules (system prompt for step A, summarised)

- You are the scanner of a textile upcycling station. Describe only what is visible.
- Answer with JSON matching the schema. Use only the listed enum values; if unsure use `other` and lower `confidence`.
- Never suggest projects, steps or measurements in this step.
- If the image is not a textile, return `garment_type: "not_textile"`. The UI then asks for another photo.

Step C's prompt adds: do not add, remove or reorder steps; no new tools; notes under 25 words; safety tips only from the step's own text.

### Rulebook (hybrid model, fixed pipeline)

**Decision (25 Nov): the rulebook decides, code matches, the LLM only writes the words for this garment.** The pipeline is fixed; the rulebook's exact contents are finalised with the designer before that module is built.

The rulebook is a spreadsheet with 4 tabs, loaded into the database by the seed script:

| Tab | One row | Used for |
| --- | --- | --- |
| Fabrics | denim: heavy, frays, no stretch | Fabric properties the user never has to enter |
| Approach rules | damage = major AND area = large → Repurpose | Picks the approach (Refresh, Repair, Rework, Repurpose, Reuse scraps); first match wins |
| Techniques | cut\_panel: template text, tools, safety line, picture | Reusable step blocks, one still illustration each |
| Projects | Tote: approach Repurpose, large area, steps cut\_panel → pin → stitch → strap, variants | The options shown to the user |

**Who does what:** Python code filters the rows with the garment profile and builds the step skeleton. The LLM gets only those rows plus the profile and rewrites each step for the real garment. A validator checks it kept the same steps and tools; otherwise the template text is shown. With no matching row, the LLM composes a plan from catalogue techniques only, labelled "AI draft".

## Intake and guided steps

**Decision: before the scan the user answers 5 quick tap questions, so matching runs on facts they confirmed. The AI fills gaps and checks the photo. Guided steps come from the library, with notes picked by rules from the user's answers.** About 20 seconds of tapping makes the whole flow predictable and the demo repeatable.

&#91;embedded content: Intake to guided steps · 8 stages\]

The AI touches only the scan, and optionally one note per step. Everything else is rules on the garment profile, so the same garment always gives the same guide.

### Intake questions

| # | Question | Input | Options | Used for |
| --- | --- | --- | --- | --- |
| 1 | What is it? | One choice, required | Jeans · Trousers · T-shirt · Shirt · Flannel shirt · Sweater / knit · Jacket · Dress / skirt · Bedding, curtain or fabric piece · Other | Which projects apply |
| 2 | Main fabric | One choice | Denim · Cotton jersey · Woven cotton · Flannel · Wool / knit · Corduroy · Linen · Synthetic · Not sure | Fabric fit; "Not sure" lets the scan decide |
| 3 | What's wrong with it? | Several | Hole or tear · Stain · Faded · Doesn't fit · Out of style · Broken zip or button · Pilled or stretched · Nothing, just unused | Defects |
| 4 | Where? (only after hole, tear or stain) | Several | Knees / lower legs · Seat · Sleeves / elbows · Collar / neck · Front / body · Hem / cuffs | Which parts are still usable |
| 5 | Your setup (asked only after choosing Route A; remembered per user) | 3 small choices | Sewing machine: yes / no · Skill: first time / some sewing / confident · Time: under 1 h / an afternoon / a weekend | Filters projects, swaps in hand-sewing steps |
| — | Anything else? | Optional text, 200 characters | Free text | Shown to the Lab; passed to the AI as context |

Photos: one required, the whole garment laid flat; one optional close-up of the damage. On a phone the button opens the camera.

**One upload for all three routes (decided 25 Nov).** Home asks the photo, garment type, fabric, what's wrong and where, size and a short note before the route is chosen. Route B uses them so the Lab knows what is arriving and can decide to make it or post a challenge. Route C pre-fills the challenge card from them. Route A adds the setup questions and the AI scan. The AI scan runs only in Route A for now, to save free-tier quota.

### Who decides what

- The user's answers win. The AI never silently overrides them.
- "Not sure" or a skipped question takes the scan's value, labelled "from scan".
- If the scan disagrees on type or fabric with confidence of at least 0.8, the user sees one question: "The scan sees corduroy. Keep denim or switch?"
- The scan adds what users can't easily say: colour, pattern, condition, usable parts, and damage it can see (added to theirs, never removed).
- Not a textile, or too blurry: ask for another photo.

The result is one **garment profile** (type, fabric, colour, condition, defects with location, usable parts, setup, source of each field). Everything after this reads only the profile.

### Matching rules

**Hard filters, project removed:** garment type not accepted · a required part is damaged (back-pocket organiser needs an undamaged seat) · needs a machine and the user has none, unless the project has a hand-sewing version · level more than one step above the user's skill.

**Score out of 100:** garment type 30 · fabric fit 25 · uses the undamaged parts 20 · fits the time available 15 · Lab demand 10 (categories the marketplace is short of). Top 3 are shown with reason chips ("uses both legs", "no machine", "about 45 min"). With no match, the screen goes straight to the route choice: hand it to the Lab or post a challenge.

### Library step format

Every step in the library has the same fields, written by us, so measurements and safety advice are never generated.

| Field | Example (jeans-leg tote, step 3) |
| --- | --- |
| title | Cut the legs |
| do | Lay one leg flat and cut straight across 35 cm up from the hem. Repeat on the other leg. |
| diagram | `cut-legs` (SVG from the mockup pattern sheet) |
| tools | Fabric scissors, chalk, tape measure |
| minutes | 10 |
| done\_when | Two tubes of the same length |
| safety | Cut away from the hand holding the fabric |
| notes\_if | `damage: knees` → "Stop 3 cm below the hole; a shorter bag is fine." · `fabric: stretch` → "Pin before cutting; stretch denim shifts." |
| by\_hand | No machine: back-stitch by hand, 5 mm stitches (used when setup says no machine) |

### How a guide is put together

1. Load the project's steps from the library.
2. Add every `notes_if` note whose condition matches the profile. This is plain code, so the same garment always gives the same guide.
3. If the user has no machine, swap in the `by_hand` text.
4. Optional AI touch: a one-line intro and at most one extra note for steps that got no rule note. Off with `AI_NOTES=off` for a fully fixed booth demo.

### Guided-step screen

- Step list with done and current states, 7-segment progress, as in the mockup.
- Main panel: title, diagram, instruction, tools, minutes, safety tip.
- Notes for this garment appear in an orange tag: "Because your jeans have a hole at the knee…".
- "Done when…" is a checkbox. **Mark done** unlocks when it is ticked, the same pattern as the QC checklist.
- Progress is saved on the server, so the user can leave and continue on another device.
- Finish: optional photo of the result, then Send to the Lab to sell, or Keep it.

**Authoring scope for 48 hours:** the 3 projects on the scan screen (jeans-leg tote, back-pocket organiser, patch cushion) get full steps, notes and diagrams. The other library projects get short step lists without diagrams.

## Data model and database

**Decision: SQL, Postgres on Supabase free, with SQLite as the local and offline fallback. Garment photos go to Supabase Storage.** Our data is relational and money moves through it: an order line splits into 3–4 ledger rows, an item moves through fixed states, a challenge belongs to one maker. Transactions and joins make that easy to get right. AI output and library steps are stored as JSON columns, so we keep flexibility where we need it.

**Supabase gotchas to handle on day 1:**

- Render can't reach the direct connection string, which is IPv6 only. Use the **Session pooler** connection string from the dashboard's Connect button ([Supabase connection strings](https://supabase.com/docs/reference/postgres/connection-strings)).
- A free project pauses after a week of low activity and stays off until resumed from the dashboard ([Supabase pausing](https://supabase.com/docs/guides/platform/free-plan-pausing)). Daily use in build week keeps it awake; open the dashboard the day before the demo.
- The backend talks to Postgres through SQLAlchemy and to Storage through the Python `supabase` client with the service key. The browser never gets a Supabase key: all access goes through FastAPI.

**ORM:** SQLModel (SQLAlchemy + Pydantic), generic `JSON` column type so the same models run on Postgres and SQLite. No migrations tool for the demo: `create_all` + a seed script. **Money:** integer cents, EUR.

| Table | Key fields | Notes |
| --- | --- | --- |
| users | id, name, email, password\_hash, role (member / lab), created\_at | 1 seeded Lab admin + 5 seeded member personas; sign-up creates members only |
| fabrics, approach\_rules, techniques, projects | see Rulebook | Loaded from the rulebook spreadsheet; `rulebook_version` on each guide |
| garments | id (RF-0157), owner\_id, type, issues, description, photo\_path (Supabase Storage), profile (JSON) | One per upload; profile = answers + scan merged |
| scans | id, garment\_id, source, model, image\_hash, result (JSON), latency\_ms | Also the AI cache and the future training set |
| items | id, garment\_id, project\_id, route (diy / lab / challenge), maker\_id, donor\_id, status | Status: making → qc\_waiting → returned or listed → sold; Lab can set refine |
| guides, step\_progress | item\_id, steps (JSON, frozen), label (lab\_verified / ai\_draft); step\_no, done\_at | A guide is saved once and never silently regenerated |
| drop\_offs | code (4K7Q), garment\_id, route (lab / challenge), status (waiting / received), received\_by | Routes B and C; the Lab receives them in Overview |
| challenges | id (CH-031), item\_id, level, tools, est\_earning\_cents, status, claimed\_by, claimed\_at, expires\_at | Status: open / claimed / submitted / lab / withdrawn / expired; only open and claimed show on the public board |
| qc\_reviews | id, item\_id, reviewer\_id, checklist (JSON), decision, feedback | Approve only when all 4 checks are true (enforced in the API) |
| listings | id, item\_id, title, category, price\_cents, made\_by\_label, status | Status: live / hidden / removed / sold; Lab-made products are created here directly |
| orders, order\_lines | buyer\_id, delivery (pickup / post), total\_cents, paid\_at; listing\_id, price\_cents | Cart lives in the browser; the order is written at Pay now (simulated) |
| ledger\_entries | order\_line\_id, user\_id, share (fee / maker / lab / donor), amount\_cents, status (waiting / ready / paid) | Drives My profile earnings and Lab Overview |
| payouts | user\_id, amount\_cents, status (requested / paid), created\_at | Simulated payout |

**Split rule (one pure function, unit-tested):** take the €1.00 material fee off the sale price, then split the rest by route: DIY maker 70 / Lab 30; Lab-made donor 10 / Lab 90; challenge maker 70 / Lab 20 / donor 10. Rounding remainder goes to the Lab so the rows always add up to the sale price.

## API endpoints by screen

REST under `/api`, JSON in and out, `Authorization: Bearer <JWT>` on every route except sign-up, sign-in, health and public listings. Routes under `/api/lab/*` require the Lab role. FastAPI's generated docs at `/docs` double as evidence for the jury.

| Screen | Endpoints |
| --- | --- |
| Sign in / create account | `POST /api/auth/register` (member only) · `POST /api/auth/login` · `GET /api/auth/me` · `GET /api/health` |
| Home: give a garment | `POST /api/garments` (photo + answers) · `GET /api/me/items?limit=3` |
| Route A: scan + options | `POST /api/garments/{id}/scan` → profile, approach, up to 3 options, source · `POST /api/items` {garment\_id, project\_id, route: diy} |
| Route A: guided steps | `GET /api/items/{id}/guide` · `POST /api/items/{id}/steps/{n}/done` · `POST /api/items/{id}/submit` (to QC) |
| Route B: hand it to the Lab | `POST /api/items` {route: lab} → drop-off code |
| Route C: post a challenge | `POST /api/items` {route: challenge, title, level, tools, notes} → draft challenge + drop-off code |
| Challenge board | `GET /api/challenges?level=&no_machine=` (open only) · `POST /api/challenges/{id}/claim` · `POST /api/challenges/{id}/submit` |
| Marketplace | `GET /api/listings?made_by=&category=` (live only) |
| Cart and checkout | `POST /api/orders` {listing\_ids, delivery} → order marked paid (simulated), listings set to sold, ledger rows written |
| My profile | `GET /api/me/items` (with status trail and QC feedback) · `GET /api/me/earnings` · `POST /api/me/payouts` |
| Lab: overview | `GET /api/lab/overview?period=` · `GET /api/lab/drop-offs` · `POST /api/lab/drop-offs/{code}/receive` {decision: make / challenge} · `GET /api/lab/payouts?status=requested` · `POST /api/lab/payouts/{id}/pay` · `POST /api/lab/reset` |
| Lab: quality check | `GET /api/lab/qc` (with the project's suggested price) · `GET /api/lab/qc/stats` (pending, approved today, returned today) · `POST /api/lab/qc/{item_id}` {checklist, decision: approve / return / refine, feedback, price_cents} → approve requires `price_cents` (the QC screen pre-fills the suggestion) and creates the listing |
| Lab: challenges | `GET /api/lab/challenges?status=` · `GET /api/lab/garments/available?for=challenge|listing` (garments the Lab can use) · `POST /api/lab/challenges` (new) · `POST /api/lab/challenges/{id}/take` · `/withdraw` · `/reopen` · `/extend` |
| Lab: marketplace | `GET /api/lab/listings` (all statuses) · `PATCH /api/lab/listings/{id}` {status: live / hidden and/or price_cents} · `DELETE /api/lab/listings/{id}` · `POST /api/lab/listings` (Lab-made product) |

**Only the Lab sets prices.** Prices are set when the Lab approves a piece in QC and can only be changed by the Lab afterwards. Every member endpoint rejects a price-like field (`price`, `price_cents`, …) with `422` instead of ignoring it.

**Cross-role effects the demo shows live:** member submits → item appears in Lab QC; Lab approves → listing goes live and the member sees "Listed"; Lab returns → member sees the feedback; buyer pays → ledger rows appear in the maker's and donor's earnings and in Lab Overview; Lab takes a challenge → it disappears from the public board.

## Frontend (TypeScript + Vite)

**Decision: React 18 + TypeScript on Vite, no UI kit.** The mockups are already component-shaped (app bar, tags, cards, action bar), so React lets us port them almost 1:1. Hand-rolled CSS keeps the locked palette and DM Sans / DM Mono look.

- **Routing:** React Router with two route groups behind guards. Public: `/signin`, `/signup`. Member: `/` (Home), `/scan/:garmentId`, `/guide/:itemId`, `/drop-off/:itemId`, `/challenge/new`, `/challenges`, `/market`, `/checkout`, `/profile`. Lab: `/lab`, `/lab/qc`, `/lab/challenges`, `/lab/market`. A wrong-role URL redirects to that role's home.
- **Server state:** TanStack Query (caching, refetch on focus, loading and error states). Types generated from FastAPI's OpenAPI with `openapi-typescript`, so front and back cannot drift.
- **Client state:** a small Zustand store for the signed-in user (token, role) and the cart.
- **Styling:** `tokens.css` with the brief's colours and type as CSS variables, plus one CSS module per component. Fabric swatches stay CSS, as in the mockups.
- **Signature moments to keep:** scan readout in DM Mono, still step pictures with text on top, provenance tag, route cards on a stitch line, QC Approve locked until 4 checks, split bar in My profile, LAB CONSOLE badge and teal bar for staff, toast feedback on every action.
- **Robustness:** every button calls the API or is removed; skeletons while loading; friendly error toast with retry; a "Waking the station…" screen if the API is cold; `prefers-reduced-motion` respected.

The v2 mockup files in `design/mockups-v2/` are the visual reference: Claude Code reads the matching file while building each page.

## Free-tier deployment

**Decision: everything on Render's free plan plus Supabase, defined in one `render.yaml`; the booth laptop runs the same app locally as the primary demo.** Cost: €0.

| Part | Where | Free-tier catch | Our mitigation |
| --- | --- | --- | --- |
| Frontend (built SPA) | Render Static Site | None that matters: static sites stay on | Set `VITE_API_URL` at build time |
| API (FastAPI) | Render free web service | Sleeps after 15 min without traffic; waking takes up to a minute ([Render free](https://render.com/docs/free)) | Open `/api/health` 2 min before each booth slot; "Waking the station…" screen; optional pinger only during event hours |
| Files on the API | Render disk | Disk is wiped on redeploy, restart or spin-down | Photos go to Supabase Storage, nothing on disk |
| Database | Supabase free (Postgres + Storage) | IPv6-only direct string; pauses after a week of low activity | Session pooler string; open the dashboard the day before the demo |
| AI | Gemini free key, Groq free key | Low per-minute limits | Cache + fallback chain (AI section) |

**At the booth:** run `docker compose up` (or `make dev`) on the laptop with SQLite and the pre-warmed AI cache, so the demo works with no Wi-Fi. The cloud URL goes on a QR code at the station for judges and visitors to try on their phones. Secrets live in Render env vars and a local `.env` that is never committed.

## Repo layout and Claude Code setup

One Git monorepo so Claude Code sees front, back and design reference together.

```text
refashion-lab/
  CLAUDE.md               # project rules Claude Code reads every session
  README.md               # run, seed, reset, deploy
  render.yaml             # Render blueprint: static site + API
  docker-compose.yml      # local / booth: api + web, SQLite
  Makefile                # make dev | seed | test | build
  .env.example            # GEMINI_API_KEY, GROQ_API_KEY, DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_KEY, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
  .claude/
    settings.json         # allowed commands (pytest, npm, uvicorn)
    commands/             # /milestone, /check-screen slash commands
  design/
    mockups-v2/           # the 15 .dc.html files + canvas.json
    brief.md              # master brief copy
    tech-design.md        # export of this doc
  backend/
    pyproject.toml
    app/
      main.py             # FastAPI app, CORS, routers
      db.py  models.py  schemas.py
      routers/            # auth, me, garments, items, challenges, listings, orders, lab/*
      auth.py             # bcrypt, JWT, require_role("lab")
      services/
        ai/               # providers (gemini, groq), cache, prompts, schema
        matching.py       # step B, deterministic
        splits.py         # money split, pure function
      seed/               # users (+ admin from .env), rulebook, garments, listings, challenges, orders
    tests/                # splits, matching, QC rules, role guards, reset
  frontend/
    package.json  vite.config.ts  tsconfig.json
    src/
      api/                # generated types + query hooks
      components/         # AppBar, HangTag, ScanReadout, SplitBar, Toast
      pages/              # SignIn, Home, Scan, Guide, DropOff, PostChallenge, Challenges, Market, Checkout, Profile
      pages/lab/          # Overview, QC, Challenges, Market
      styles/tokens.css
```

**Claude Code setup (terminal):**

1. Install Claude Code, sign in, run it from the repo root.
2. Write `CLAUDE.md` first: stack, commands, coding rules (cents for money, no dead buttons, use tokens.css, match the mockup file for each page), and "read design/ before UI work".
3. Work milestone by milestone: start each in plan mode, approve the plan, let it build, run tests, commit. One milestone = one commit you can roll back.
4. Keep secrets in `.env` only; add `.env` to `.gitignore` before the first commit.

We set this up together in the next step, after this doc is approved.

## 48-hour build plan

The AI scan and the cross-screen state go in early, so whatever slips is polish rather than the core story. Each milestone ends with a commit and something clickable.

**Day 1 (Wed–Thu)**

1. **M0 — Setup (done 25 Nov, commit d4bb963).** Repo, Poetry FastAPI backend with health check, Vite React 18 frontend showing "Station online", tests passing.
2. **M1a — Backend foundation (2 h).** Tables created on Supabase from the SQLModel models (tests on SQLite), authentication and role-based access as above, split function with tests, consistent synthetic seed incl. the admin account, staff-only reset.
3. **M1b — Upload and routes B and C (2 h).** Photo to Supabase Storage + intake details, Route B drop-off code, Route C challenge, challenge board and claims, marketplace, checkout, My profile, Lab QC, challenge and marketplace management endpoints, cross-role tests.
4. **M3 — Frontend shell (2 h).** Tokens, sign-in with the Member / Lab staff toggle, sign-up, route guards, member and Lab app bars, API client, toast. After login, route by the account's role from the server (`user.role` / `/api/auth/me`), not by the tab used. A reset response with `session_cleared: true` signs the user out.

**Day 2 (Thu–Fri)**

5. **M4 — Member screens (3 h).** Home with upload and the 3 routes, drop-off code, post a challenge, challenge board, marketplace, cart and simulated checkout, My profile. Route A shows "Guided steps coming soon" until M2. Cards without a photo show a fabric swatch the API derives from the garment (`swatch`). Mockup-only buttons with no server action are left out: "Mark as dropped off (demo)" (only the Lab desk receives), "Edit the post" and "Replay checkout".
6. **M5 — Lab console (3 h).** Overview with drop-off intake and reset, quality check with locked Approve, challenge management, marketplace management. Filled-in gaps from the mockups: an inline receive decision (Route C publishes the member's draft; Route B: make in the Lab or post with title, level, tools), a payout-requests panel, real QC counters, source-garment lists from the API, the Lab-only price field in QC and an inline price edit in the Lab marketplace. Dropped: the mockup's unwired "Add photo" on Lab-made products (the garment's own photo or swatch is used).
7. **M2 — Route A: AI and guided steps (3 h, moved after the rulebook is agreed with the designer).** Setup questions, rulebook tables and matching, Gemini with JSON schema, Groq fallback, cache, rule-only fallback, writer step with validator, guided-steps screen.
8. **M6 — Deploy and harden (2 h)** and **M7 — Rehearse (1 h).** Render blueprint, env vars, cold-start screen, phone layout, offline booth run; then the demo script end to end 3 times and code freeze.

| Risk | Fallback |
| --- | --- |
| Free AI quota hit or no Wi-Fi at the booth | Cache for the garments we bring + rule-based matching; readout shows the source |
| Render API asleep when a judge scans the QR | Warm it before the slot; laptop demo is primary |
| Running out of time | Cut order: Earnings payout button, challenge filters, personalise step C. Never cut: scan, QC → Marketplace, reset |
| A bad model answer | Pydantic validation rejects it; library steps shown as-is |

## Open decisions to confirm

- [x] Framework: React on TS + Vite
- [x] Database: Postgres on Supabase (with Supabase Storage for photos)
- [x] Currency EUR, €1.00 material fee, split percentages as in the mockups
- [x] Auth: member sign-up, one seeded Lab admin, server-enforced roles, no demo shortcuts on screen
- [x] Screens: the 15 v2 mockups, Lab console separate from member screens, simulated checkout
- [x] AI: hybrid model (rulebook decides, LLM writes the words); pipeline fixed
- [ ] Rulebook contents and intake options — to finalise with the designer
- [ ] Which 4–5 real garments we bring to the booth (pre-scanned into the cache)
- [ ] Real logo file (`assets/logo.png`) to replace the stand-in mark
