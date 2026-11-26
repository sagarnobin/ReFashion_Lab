# ReFashion Lab — Technical Design (2-day demo build)

Nov 25, 2026 · @Nobin · Draft for review

## Goal and scope

In 48 hours we ship one working web app that turns the 15 v2 mockup screens ([App Mockups v2](https://claude.ai/artifact/H6e8FF445UAYLf35x9Wb8p)) into a single connected product with two roles, member and Lab staff, and one real AI step: answers in, guided upcycle plan out. The software has to win rubric criteria 3 (community utility) and 4 (visual appeal and interactivity), and support 5 (engineering quality and safety), so judges must be able to click through it without hitting a dead button.

**The demo must prove:**

1. A real garment's answers get a real AI guide: up to 3 options built from the rulebook, with a picture for every step.
2. One action ripples across roles: approving an item in Quality check makes it appear in the Marketplace; a sale updates the maker's Earnings with the correct split.
3. It runs reliably at the booth: works offline from cache, resets to a clean seed in one click.

**In scope:** the 15 v2 screens (member app and Lab console), sign-up and sign-in with two roles enforced on the server, shared state across screens, the AI guide with fallbacks, cart and checkout with simulated payment, split logic, staff-only reset, synthetic seed data that is consistent across every screen.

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

The browser talks only to FastAPI. FastAPI owns the database, the curated library, the matching and the money splits. Model calls happen only inside the AI guide (text only), and each step in the chain is tried only when the one before it fails, so a scan always returns.

## Guidance module (Route A: make it yourself)

**Decision (26 Nov): text-only. The user's answers and a slice of the rulebook go into one prompt; one model call returns a fully structured guide; the backend validates it and attaches the pictures.** The photo is stored and shown on the item, but not sent to the model. This keeps answers predictable, uses the large free text quotas, and needs no vision model. No fine-tuning: the rulebook carries the knowledge.

**Core principle: transformation.** Every guide must end in something new, designed and sellable in our marketplace. A plain repair is never an outcome: nobody buys a fixed T-shirt online. If something is fixed, the fix itself becomes the design. Three approaches, in priority order:

| Approach | Priority | When | Example |
| --- | --- | --- | --- |
| Repurpose | 1 (main) | Enough good fabric: make a new product from it | Jeans legs into a tote |
| Re-style | 2 | The member wants to wear it again: the garment itself becomes a designed piece | Sashiko-mended jeans, appliqué over a stain, a cropped boxy shirt |
| Reuse scraps | 3 (last resort) | Only small clean pieces are left | Scrunchies, T-shirt yarn mat, patchwork |

The source of truth for content is the rulebook folder (`claude/rulebook/` in the project, `backend/app/rulebook/` in the repo): `approaches.json`, `fabrics.json`, `tags.json`, `projects.json`, `sample_cases.json` and `prompt.md`. This section describes the method; those files hold the data and the exact prompt.

&#91;embedded content: Guide request pipeline · 1 model call, 4-step fallback\]

### How one guide request works

1. **Collect:** the shared intake from Home plus the Route A questions (see Intake below).
2. **Prepare (code, no AI):** normalise the answers into a garment profile; look up the fabric notes; pick the approach by rule; shortlist up to 5 rulebook projects that fit (type, fabric, size, tools, skill); pick the 1–2 closest sample cases; list the allowed step tags.
3. **Cache:** the same profile and rulebook version return the saved result with no model call.
4. **One model call:** the fixed system prompt plus this garment's profile and the rulebook slice from step 2. The model returns JSON in the fixed output format.
5. **Validate (code):** schema, tags and variants exist, 3–10 steps per option, tools from the allowed list, text lengths. The backend adds each step's picture and safety line. Invalid output goes to the next model.
6. **Respond:** up to 3 options, each labelled. The member picks one and it is saved (frozen) as their guide.

### Models and fallbacks (all text-to-text, free tier)

| Order | Model | Free limits seen 26 Nov | Notes |
| --- | --- | --- | --- |
| 1 | Gemini 3.5 Flash Lite (`gemini-3.5-flash-lite`) | 15 per min, 500 per day | Strict JSON schema mode. Main model |
| 2 | Gemma 4 31B (same Google key) | 30 per min, 14,400 per day, but 16K tokens per min | JSON by prompt plus our validator; a \~4K-token request allows about 4 per minute |
| 3 | A Groq text model (confirm on the Groq limits page) | Groq free plan | A different provider, so one outage doesn't stop us |
| 4 | Rulebook only | Unlimited, offline | The best shortlisted project's template steps, no tailoring |

Model names live in `.env` (`GUIDE_MODELS`), so they change without code changes. Timeout 10 s per model. The response records which source answered, and the screen shows it in DM Mono (`source: gemini-3.5-flash-lite · 1.2 s`).

### Labels the member sees

| Label | When |
| --- | --- |
| Lab-verified | Rulebook template steps (rulebook-only fallback) |
| Lab method, tailored | The model followed a rulebook project and adapted the text to this garment |
| AI suggestion | The model proposed a custom idea (`project_id: custom`); still only catalogue tags; shown with "Ask the Lab if unsure" |

### When nothing fits

If no project fits and every model fails, the screen says: "No guide for this one yet. Hand it to the Lab, post it as a challenge, or be the first to work it out and help grow our upcycling library." For now the last part leads to Route C.

### Later: community method library (not in this build)

Members share their own methods: photos, description, steps using the same tags, and the finished piece. The Lab reviews them; approved ones appear in a browsable catalogue and become new rulebook sample cases. Planned after the guidance module is deployed and tested.

### Intake: what we ask and what we keep

The shared questions on Home serve all three routes: Route B uses them so the Lab knows what is arriving, Route C pre-fills the challenge card. Route A adds four questions. Only the basics get their own columns; everything else is kept as JSON with the request, with no new columns.

| Question | Asked | Options | Stored in |
| --- | --- | --- | --- |
| Photo | Home | 1 required (whole garment laid flat), 1 optional close-up | Supabase Storage, `garments.photo_path` |
| What is it? | Home | Jeans · Trousers · T-shirt · Shirt · Sweater / knit · Jacket · Dress / skirt · Towel, bedding or curtain · Other | `garments.type` |
| Main fabric | Home | Denim · Cotton jersey · Woven cotton · Flannel · Wool / knit · Corduroy · Linen · Synthetic · Not sure | `garments.fabric` |
| Size | Home | Kids · Adult S–M · Adult L–XL · Large flat piece | `garments.size` |
| Condition | Home | Like new · Worn · Damaged | `garments.profile` |
| What's wrong? | Home | Hole or tear · Stain · Faded · Doesn't fit · Out of style · Broken zip or button · Pilled or stretched · Nothing, just unused | `garments.issues` |
| Where, and how big? (after hole, tear or stain) | Home | Where: knees / lower legs · seat · sleeves / elbows · collar · body · hem. How big: small (coin) · medium (palm) · large or torn apart | `garments.profile` |
| Anything else? | Home | Free text, 200 characters | `garments.description` |
| What would you like to make? | Route A | Something for home · A bag or accessory · Wear it again (re-styled) · Surprise me | Guide request only |
| Tools at hand | Route A | Scissors · Needle and thread · Sewing machine · Iron · Fabric glue · Safety pins | Guide request only |
| Skill | Route A | First time · Some sewing · Confident | Guide request only |
| Time | Route A | Under 1 h · An afternoon · A weekend | Guide request only |

### Rulebook: what it contains

The rulebook is versioned JSON files in the repo (`backend/app/rulebook/`, with a `version` field), loaded at startup and edited with the designer. No database tables: simpler than the earlier spreadsheet plan, and every change is reviewable in Git.

| Part | Each entry has | Example |
| --- | --- | --- |
| Fabrics | weight, frays, stretch, handling tips, good uses | Denim: heavy, frays, no stretch; heavy needle; good for bags and aprons |
| Approaches and rules | approach, conditions when it applies, goal | Repurpose: damaged or out of style, size medium or larger → make something new from the good parts |
| Projects | name, approach, fits (types, fabrics, minimum size), level, minutes, tools, template steps (tags + text), result | Jeans-leg tote: repurpose, jeans or trousers, beginner, 90 min |
| Step tags | tag, variants, picture, tools, safety line | See the step tags table |
| Sample cases | a garment profile and the ideal guide for it, written by us | "Jeans, torn knee, adult L" → tote, 7 steps; used as worked examples in the prompt |

Approach rules (first match wins): only small clean pieces left → **Reuse scraps**; the member wants to wear it again → **Re-style**; otherwise → **Repurpose**. Usable area comes from the size, one level smaller when the damage is large. The shortlist takes up to 5 projects, primary approach first plus at most one from another approach. **Rulebook v1 (drafted 26 Nov, to review with the designer):** 9 fabrics, 3 approaches, 17 projects with template steps and price ranges, 18 step tags, 9 sample cases.

### Step tags and pictures

Every step the model writes carries one `tag` and an optional `variant` from this list; the model cannot use anything else. The frontend shows the matching picture with the step text on top. Pictures are simple SVG illustrations with one small CSS motion (for example scissors moving along a dashed line), still when reduced motion is on. The safety line for each tag comes from the rulebook and is added by the backend, never written by the model.

| Tag | Variants | The picture shows |
| --- | --- | --- |
| prepare | wash, flatten | the garment laid flat |
| measure | — | a tape measure along an edge |
| mark | line, around\_damage, pattern | a chalk line; a dashed circle around a hole; a traced template |
| cut | straight, curve, circle, around\_damage, strips | scissors following a dashed line of that shape |
| unpick | — | a seam ripper opening a seam |
| pin | — | pins along an edge |
| stitch\_hand | running, back, whip, blanket | needle, thread and that stitch pattern |
| stitch\_machine | straight, zigzag | a presser foot over a seam |
| hem | fold, double\_fold | an edge folded over and pressed |
| join | sides, base, panels | pieces joined with a seam line |
| patch | outside, inside | a patch over or behind a hole |
| decorate | sashiko, embroidery, applique, fabric\_paint | the decorative finish that makes a re-style |
| knot | fringe, tie | strips tied in knots (no sewing) |
| braid | yarn, plait | strips twisted into yarn or a braid |
| attach | strap, button, elastic, zip | the part joined to the edge |
| fill | — | stuffing going into a shape |
| press | — | an iron over fabric |
| finish | trim, turn\_out, photo | threads snipped; turned right side out; the finished piece framed |

### The prompt

The system prompt is fixed in code (`backend/app/guide/prompt.py`). In short:

- Your job is transformation: every guide ends in something new, designed and sellable.
- Prefer the shortlisted rulebook projects and adapt them to this garment; repurpose first, then re-style, then reuse scraps.
- Never output a plain repair; if something is fixed, the fix becomes the design.
- A custom idea only when nothing fits, still a real transformation, only with the allowed tags and the member's tools.
- Work around the damage; beginner-friendly steps with one tag each; relative measures; safe methods; no safety lines (the system adds them); JSON only.

The user message carries the garment profile and the rulebook slice: fabric notes, approach, shortlisted projects with their template steps, 1–2 sample cases, the allowed tags and tools.

### Output format (validated by the backend)

```json
{
  "approach": "repurpose",
  "summary": "Large tear at the knee; plenty of good fabric above it.",
  "options": [
    {
      "project_id": "jeans_leg_tote",
      "title": "Jeans-leg tote",
      "why": "Uses both upper legs above the tear.",
      "level": "beginner", "minutes": 90,
      "tools": ["scissors", "needle_thread", "pins"],
      "steps": [
        {"tag": "mark", "variant": "line", "title": "Mark the cut line",
         "text": "Draw a chalk line across both legs just above the tear.",
         "done_when": "Both legs are marked at the same height"},
        {"tag": "cut", "variant": "straight", "title": "Cut the leg tubes",
         "text": "Cut along the chalk lines and keep the upper parts.",
         "done_when": "You have two tubes of equal length"}
      ]
    }
  ]
}
```

The backend adds each step's picture and safety line and each option's label. `project_id: "custom"` makes an option an AI suggestion.

### Storage, API and screen

- `scans` becomes the guide-request log: inputs, source, model, latency, result. It doubles as the cache.
- `guides` stores the chosen option, frozen, with `rulebook_version`; `step_progress` as before.
- `POST /api/garments/{id}/guide-options` {Route A answers} → approach, summary, up to 3 labelled options, source.
- `POST /api/items` {garment\_id, route: diy, option} → the item with its frozen guide. `GET /api/items/{id}/guide`, step done and submit as before.
- Guided-step screen as in the mockup: step list and progress, the tag's picture with the step text on top, tools, safety line, a "Done when…" checkbox that unlocks Mark done, progress saved on the server, finish with Send to the Lab or Keep it.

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
| (rulebook) | see Rulebook | No tables: JSON files in `backend/app/rulebook/`, loaded at startup; `rulebook_version` on each guide |
| garments | id (RF-0157), owner\_id, type, issues, description, photo\_path (Supabase Storage), profile (JSON) | One per upload; profile = answers + scan merged |
| scans | id, garment\_id, inputs (JSON), input\_hash, source, model, result (JSON), latency\_ms | Guide-request log and cache (same input\_hash + rulebook version = no model call). `inputs` and `input_hash` are added to an existing database by `ensure_columns()` at startup (non-destructive `ADD COLUMN`); the old `image_hash` column stays unused |
| items | id, garment\_id, project\_id, route (diy / lab / challenge), maker\_id, donor\_id, status | Status: making → qc\_waiting → returned or listed → sold; Lab can set refine |
| guides, step\_progress | item\_id, steps (JSON, frozen), label (lab\_verified / lab\_tailored / ai\_suggestion); step\_no, done\_at | A guide is saved once and never silently regenerated; a Route A item can only go to QC when every step is done |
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
| Route A: questions + options | `GET /api/me/route-a-answers` (the member's last setup, remembered) · `POST /api/garments/{id}/guide-options` {goal, tools, skill, time} → profile, approach, up to 3 options, source, `scan_id` (throttled to one request per garment every 5 s) · `POST /api/items` {garment\_id, route: diy, scan\_id, option\_index} (the server takes the option from its own log, never from the client) |
| Route A: guided steps | `GET /api/items/{id}/guide` · `POST` / `DELETE /api/items/{id}/steps/{n}/done` (done / undo) · `POST /api/items/{id}/result-photo` (optional; QC and the listing prefer it) · `POST /api/items/{id}/finish` {choice: sell / keep} (sell needs every step done, else 409) |
| Route B: hand it to the Lab | `POST /api/items` {route: lab} → drop-off code |
| Route C: post a challenge | `POST /api/items` {route: challenge, title, level, tools, notes} → draft challenge + drop-off code |
| Challenge board | `GET /api/challenges?level=&no_machine=` (open only) · `POST /api/challenges/{id}/claim` · `POST /api/challenges/{id}/submit` |
| Marketplace | `GET /api/listings?made_by=&category=` (live only) |
| Cart and checkout | `POST /api/orders` {listing\_ids, delivery} → order marked paid (simulated), listings set to sold, ledger rows written |
| My profile | `GET /api/me/items` (with status trail and QC feedback) · `GET /api/me/earnings` · `POST /api/me/payouts` |
| Lab: overview | `GET /api/lab/overview?period=` · `GET /api/lab/drop-offs` · `POST /api/lab/drop-offs/{code}/receive` {decision: make / challenge} · `POST /api/lab/reset` |
| Lab: quality check | `GET /api/lab/qc` (with the project's suggested price from `projects.json`) · `GET /api/lab/qc/stats` (pending, approved today, returned today) · `POST /api/lab/qc/{item_id}` {checklist, decision: approve / return / refine, feedback, price\_cents} → approve requires `price_cents` (the QC screen pre-fills the suggestion) and creates the listing |
| Lab: challenges | `GET /api/lab/challenges?status=` · `GET /api/lab/garments/available?for=challenge|listing` (garments the Lab can use) · `POST /api/lab/challenges` (new) · `POST /api/lab/challenges/{id}/take` · `/withdraw` · `/reopen` · `/extend` |
| Lab: marketplace | `GET /api/lab/listings` (all statuses) · `PATCH /api/lab/listings/{id}` {status: live / hidden and/or price\_cents} · `DELETE /api/lab/listings/{id}` · `POST /api/lab/listings` (Lab-made product) |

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

**Decision: everything on Render's free plan plus Supabase, defined in one `render.yaml`; the API ships as a Docker image (`backend/Dockerfile`), so it can move to any container host unchanged; the booth laptop runs the same images with `docker compose` as the primary demo.** Cost: €0. The cloud and the laptop share one Supabase project.

| Part | Where | Free-tier catch | Our mitigation |
| --- | --- | --- | --- |
| Frontend (built SPA) | Render Static Site | None that matters: static sites stay on | Set `VITE_API_URL` at build time |
| API (FastAPI) | Render free web service (Docker, 512 MB, 0.1 CPU) | Sleeps after 15 min without traffic; waking takes up to a minute ([Render free](https://render.com/docs/free)) | Open `/api/health` 2 min before each booth slot; "Waking the station…" screen; optional pinger only during event hours |
| Files on the API | Render disk | Disk is wiped on redeploy, restart or spin-down | Photos go to Supabase Storage, nothing on disk |
| Database | Supabase free (Postgres + Storage) | IPv6-only direct string; pauses after a week of low activity | Session pooler string; open the dashboard the day before the demo |
| AI | Gemini free key, Groq free key | Low per-minute limits | Cache + fallback chain (AI section) |

**At the booth:** run `docker compose up -d` on the laptop (API on SQLite with a local photo folder, web on nginx at http://localhost:8080; Supabase and AI keys are blanked, so the guide uses the rulebook-only fallback), so the demo works with no Wi-Fi. The cloud URL goes on a QR code at the station for judges and visitors to try on their phones. Secrets live in Render env vars and a local `.env` that is never committed.

## Repo layout and Claude Code setup

One Git monorepo so Claude Code sees front, back and design reference together.

```text
refashion-lab/
  CLAUDE.md               # project rules Claude Code reads every session
  README.md               # run, seed, reset, deploy
  render.yaml             # Render blueprint: static site + Docker API
  docker-compose.yml      # booth / offline: api + web (nginx), SQLite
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
        guide/            # prompt, providers (gemini, gemma, groq), cache, validator
      rulebook/           # versioned JSON: fabrics, approaches, projects, tags, sample cases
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
4. **M3 — Frontend shell (2 h).** Tokens, sign-in with the Member / Lab staff toggle, sign-up, route guards, member and Lab app bars, API client, toast.

**Day 2 (Thu–Fri)**

5. **M4 — Member screens (3 h).** Home with upload and the 3 routes, drop-off code, post a challenge, challenge board, marketplace, cart and simulated checkout, My profile. Route A shows "Guided steps coming soon" until M2. Cards without a photo show a fabric swatch the API derives from the garment (`swatch`). Mockup-only buttons with no server action are left out: "Mark as dropped off (demo)" (only the Lab desk receives), "Edit the post" and "Replay checkout".
6. **M5 — Lab console (3 h).** Overview with drop-off intake and reset, quality check with locked Approve, challenge management, marketplace management. Filled-in gaps from the mockups: an inline receive decision (Route C publishes the member's draft; Route B: make in the Lab or post with title, level, tools), a payout-requests panel, real QC counters, source-garment lists from the API, the Lab-only price field in QC and an inline price edit in the Lab marketplace. Dropped: the mockup's unwired "Add photo" on Lab-made products (the garment's own photo or swatch is used).
7. **M2 — Route A: AI and guided steps (3 h, moved after the rulebook is agreed with the designer).** Route A questions, rulebook JSON files, prepare and shortlist, one-call prompt, Flash Lite → Gemma 4 → Groq → rulebook fallback, validator, cache, 18 step-tag SVGs, options and guided-steps screens.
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
- [x] AI: text-only guide from answers + rulebook, one model call, validated, step pictures by tag (26 Nov)
- [ ] Rulebook v1 drafted 26 Nov (claude/rulebook/) — review contents and step pictures with the designer
- [ ] Which 4–5 real garments we bring to the booth (pre-scanned into the cache)
- [x] Real logo file (`design/brand/refashion-lab-logo.jpg`, cropped to `frontend/public/logo.png`) replaces the stand-in mark
