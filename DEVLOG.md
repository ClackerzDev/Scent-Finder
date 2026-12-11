# Scent-Finder — Development Log & AI Handoff

**Last updated:** 2026-12-11  
**Status:** Planning complete. Handoff log added. Implementation not started.  
**Repository:** `/home/skurgee/codeProjects/Scent-Finder`

This file is the project's working memory. It records what the app does, why decisions were made, what changed, and what should happen next. A new developer or AI agent should read this file plus `AGENTS.md` before touching code.

---

## 0. How to use this log

After every meaningful change:

1. Add a new dated entry to **Change Log**.
2. Update **Current Project Snapshot** if the stack, routes, or capabilities changed.
3. Record commands run and verification results.
4. Note any decision that would be expensive to reverse.
5. Keep open questions current.

Do not rewrite history in the change log. Append corrections as new entries.

---

## 1. Product goal

Scent-Finder helps people discover perfumes that match their taste without blind-buying.

Users describe what they want:

- Notes they love, like, must have, avoid, or are allergic to
- Preferred note families
- Occasions and seasons
- Longevity and projection/sillage preferences
- Budget and audience

The app ranks perfumes against those preferences, explains why each match was chosen, and lets signed-in users save preferences, wishlists, and feedback.

---

## 2. Current project snapshot

### Stack

| Layer | Current |
|---|---|
| Framework | Next.js 16.4.6 (App Router) |
| React | 19.3.0 |
| Language | TypeScript 5.9, strict mode |
| Styling | Tailwind CSS 4.3.3 via `@tailwindcss/turbopack` |
| Lint | ESLint 9 + `eslint-config-next` |
| Database | None yet |
| Auth | None yet |
| Tests | None yet |
| Package manager | npm (`package-lock.json`) |

### Routes

| Route | State |
|---|---|
| `/` | Landing page with hero and "how it works" |
| `/finder` | Client-side search/filter over hardcoded data |
| `/scent/[id]` | Dynamic detail page; 404s on unknown numeric ID |

### Data

`data/fragrance.ts` contains:

- `Occasion`: `Daily | Office | Night Out | Formal`
- `NoteFamily`: `Fresh | Warm/Sweet | Floral | Woody/Musky | Oud`
- Five hardcoded fragrances with `notes` (families) and `allNotes` (specific notes)

The two note arrays are **not mapped to each other**. This is the main data-model gap.

### Known gaps

- No database, ORM, migrations, or seed script
- No auth, sessions, or accounts
- No API routes or Server Actions
- No tests
- No `loading.tsx`, `error.tsx`, or custom `not-found.tsx`
- No security headers or CSP
- Finder filters the whole catalog in the browser; does not scale
- Numeric IDs in URLs are not stable/SEO-friendly
- `package-lock.json` has uncommitted minor dependency bumps (`minimatch`, `cross-spawn`)

### Verified during planning

- `npm run lint` passes.
- `npm run build` was **not** run because Plan mode avoids writing generated files.
- No project source files were modified during planning.

### Next.js 16 notes that matter

- `params` is a Promise in page props; the existing detail page handles this correctly.
- Middleware is now **`proxy.ts`**. Do not use it as the authorization boundary.
- `cacheComponents: true` is enabled in `next.config.ts`.
  - Session/cookie reads must sit behind `<Suspense>`.
  - Session-derived data can use `use cache: private`.
  - Public catalog data can use `use cache`.
- Read the bundled docs before coding: `node_modules/next/dist/docs/`.
- `next.config.ts` also enables `partialPrefetching` and `experimental.agentFeedback`.

---

## 3. Planning decisions (2026-12-11)

| Decision | Choice | Reason |
|---|---|---|
| Accounts | Anonymous quiz first; accounts optional to save data | Fastest path to value; no signup wall |
| Catalog source | Curated seed now; moderated user submissions later | Legal safety and data quality |
| Recommendation engine | Rules-based and explainable | Deterministic, cheap, testable, guarantees exclusions |
| User-submitted data | Preferences only in v1 | Avoid moderation and data-quality risk early |
| Stack | Neon Postgres + Drizzle ORM + Better Auth | Serverless Postgres, typed migrations, mature auth |
| Hosting assumption | Next.js app + Neon | Portable; can deploy on Vercel or similar |
| AI/LLM recommendations | Deferred | Needs data and feedback first; rules are safer |

---

## 4. Target v1 scope

1. Anonymous preference quiz.
2. Ranked perfume matches with match percentage and explanations.
3. Hard exclusions for allergies and required notes.
4. Optional account to save preferences.
5. Wishlist / tried / owned feedback for signed-in users.
6. Curated catalog of 25–50 perfumes at launch.
7. Moderated perfume submissions after launch.
8. Security, privacy, and allergy disclaimers in place.

Out of scope for v1:

- Community note voting
- LLM-generated recommendations
- Collaborative filtering
- Price scraping or live availability
- Affiliate monetization

---

## 5. Architecture

```text
Browser
  └─ Quiz / results UI
       ├─ anonymous: preferences in localStorage
       └─ signed in: preferences loaded from DB
            │
            ▼
Next.js server (Route Handler / Server Action)
  ├─ Zod validation + rate limiting
  ├─ session check (when authenticated)
  └─ Data Access Layer (server-only)
       └─ Drizzle ORM
            └─ Neon Postgres
```

Rules:

- Client Components never import database or auth modules.
- All database access goes through `lib/dal/*` with `import "server-only"`.
- Public catalog pages may be cached; personalized results must be `no-store`.
- Anonymous preferences never touch the database.
- Signed-in preferences are stored relationally, not as JSON blobs.

---

## 6. Database design

Core tables:

```text
brands
fragrances
notes
note_families
note_family_members        notes → families mapping
note_aliases               search/normalization
fragrance_notes            fragrance ↔ note + layer + strength
fragrance_families         derived/cached family scores
tags                       occasion / season / vibe
fragrance_tags
users                      Better Auth tables
user_preferences           budget, audience, performance targets
user_note_preferences      love/like/neutral/dislike/allergy, required flag
user_family_preferences
user_tag_preferences
user_fragrance_feedback    wishlist / tried / owned + sentiment
fragrance_submissions      phase 4 moderation queue
```

Key fields:

```sql
fragrance_notes(
  fragrance_id, note_id,
  layer,          -- top / heart / base
  strength,       -- 1..5
  is_dominant,
  primary key (fragrance_id, note_id, layer)
)

user_note_preferences(
  user_id, note_id,
  sentiment,      -- love / like / neutral / dislike / allergy
  weight,         -- 1..5
  is_required,    -- hard "must include"
  primary key (user_id, note_id)
)
```

Rules:

- `fragrance_notes` is the source of truth for perfume-to-note links.
- `fragrance_families` is derived; never hand-maintain it.
- Allergies are hard exclusions.
- Required notes are hard requirements.
- `dislike` can be a penalty or a hard exclusion; expose a user toggle. Default to a strong penalty.
- Do not store preference arrays in JSONB. Normalize them for querying and analytics.
- Add `pg_trgm` GIN indexes for perfume, brand, and note search.
- Add B-tree indexes on every join-table foreign key.
- Paginate catalog and result queries.

User submissions:

- `fragrance_submissions` can exist from the first migration.
- No submission UI in v1.
- Only curated rows are `published` at launch.
- Never let a user rewrite canonical perfume notes directly.

Data sourcing:

- Do not scrape Fragrantica/Parfumo wholesale; descriptions and images are copyrighted.
- Use curated data, a licensed dataset, or moderated contributions with attribution.
- Include a contribution license in the Terms before accepting user submissions.

---

## 7. Recommendation engine

Hard filters:

```text
allergy note present          -> exclude
required note missing         -> exclude
price > budget max            -> exclude
audience mismatch             -> exclude (if configured as strict)
longevity/sillage below target-> exclude (if strict)
```

Soft scoring:

```text
note affinity   = sentiment weight × layer weight × strength/5
                  sentiment: love +3, like +2, neutral 0, dislike -3
                  layer: top 0.6, heart 0.8, base 1.0
family affinity = family weight × derived family score
occasion        = exact match 1.0, adjacent 0.5
season          = match 1.0
performance     = 1 - |target - actual| / 4

total = 0.45*note + 0.20*family + 0.15*occasion + 0.10*season + 0.10*performance
        - tried/owned penalty (unless wishlist)
        - dislike penalty
        + small popularity prior
```

Implementation:

- Select eligible candidates in SQL with hard filters.
- Eager-load notes, families, and tags to avoid N+1 queries.
- Score in TypeScript with a pure function.
- Return top 20 with match percentage and explanations.
- Version the scoring algorithm so results are reproducible.

Explainability examples:

- "You love vanilla; this has vanilla in the base at 4/5."
- "Matches your Office and Fall preferences."
- "Excluded: contains oud, which you marked as an allergy."

Cold start:

- No preferences: show editorial/trending picks by audience or occasion.
- Prompt the quiz after showing a few picks.

Later:

- `pgvector` embeddings for free-text requests.
- Item-item collaborative filtering after real feedback volume exists.

---

## 8. Security and safety requirements

| Area | Requirement |
|---|---|
| Auth | Better Auth with Drizzle adapter; no hand-rolled auth |
| Passwords | Library hashing; never plaintext; email verification |
| Sessions | `httpOnly`, `Secure` in production, `SameSite=Lax`; server-side revocation |
| Authorization | Re-check session in every Server Action and Route Handler |
| Ownership | Users can only read/write their own preferences and feedback |
| Admin | Role checked in the database, not by hidden UI |
| Data access | `server-only` DAL; return narrow DTOs, never raw rows |
| Validation | Zod on every input, including `searchParams` |
| SQL injection | Drizzle parameterized queries; no raw SQL with user input |
| XSS | No `dangerouslySetInnerHTML`; sanitize user content; CSP |
| CSRF | Server Action origin checks + Better Auth protections |
| Rate limiting | Upstash Redis or DB limiter on auth, recommendations, submissions |
| Abuse | Email verification, Turnstile/honeypot if needed, moderation queue |
| Uploads | Object storage only; validate MIME/size; re-encode; no SVG; no SSRF |
| Headers | HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, frame protection |
| Secrets | `.env.local`; never `NEXT_PUBLIC_` for DB/auth secrets; validate at startup |
| Privacy | Minimal PII; account deletion/export; no preference data in logs/analytics |
| Legal | Privacy policy, terms, contribution license, allergy disclaimer |
| Ops | Separate prod/staging Neon branches; tested backups; dependency audits |

Safety wording for the UI:

> Fragrance note data may be incomplete. Allergies can be triggered by ingredients not listed here. Always check the manufacturer's ingredient list and patch-test before wearing.

Do not claim a perfume is allergen-free.

---

## 9. Phase roadmap

| Phase | Status | Deliverable |
|---|---|---|
| 0. Baseline | Planned | Env validation, headers, error/loading pages, test setup, lockfile decision |
| 1. Catalog DB | Planned | Neon branch, schema, migrations, 25–50 curated scents, DAL, server-side finder |
| 2. Anonymous recommender | Planned | Quiz UI, scoring + tests, `/api/recommendations`, explanations, localStorage |
| 3. Accounts + saved prefs | Planned | Better Auth, merge quiz on signup, account preferences page |
| 4. Feedback + moderation | Planned | Wishlist/tried/owned, feedback-aware ranking, submission queue, admin |
| 5. Hardening + launch | Planned | CSP/headers, E2E tests, accessibility, monitoring, privacy/terms, backup drill |
| 6. Optional | Deferred | Embeddings, collaborative filtering, price/availability |

Sequencing note: anonymous recommendations come before auth so the product is usable without accounts.

Estimated effort: 2–3 weeks for a secure v1 for a solo developer.

---

## 10. Change log

### 2026-12-11 — Planning and repository audit

**Goal:** Understand the current app and agree on architecture before implementation.

**Work done:**

- Read all project source files, config, docs, and git state.
- Audited the five hardcoded fragrances, finder filtering, and detail route.
- Verified `npm run lint` passes.
- Reviewed bundled Next.js 16 docs for data fetching, mutations, data security, auth, proxy, and cache components.
- Defined product scope, database schema, recommendation scoring, security controls, and phased roadmap.
- Asked and received decisions on anonymous-first accounts, curated catalog, rules-based recommendations, preferences-only submissions, and Neon + Drizzle + Better Auth.

**Files changed:** None.

**Verification:** Lint passed. Build not run in Plan mode.

**Next:** Begin Phase 0 and Phase 1 when implementation starts.

### 2026-12-11 — Handoff log added

**Goal:** Give the next developer or AI a complete project handoff before implementation begins.

**Changed:**

- `DEVLOG.md` — added the project audit, planning decisions, architecture, database design, recommendation rules, security requirements, phase roadmap, open questions, and handoff checklist.

**Files changed:** `DEVLOG.md` only.

**Verification:** Log created at the repository root. `git status` shows it as untracked. No application code was changed.

**Next:** Commit `DEVLOG.md`, then begin Sprint 1 when implementation starts.

---

## 11. Immediate next tasks (Sprint 1)

1. Provision Neon Postgres; create `dev` and `production` branches.
2. Put the pooled `DATABASE_URL` in `.env.local`.
3. Install: `drizzle-orm`, `drizzle-kit`, `postgres`, `zod`, `server-only`, `tsx`, `vitest`.
4. Add `lib/env.ts` and `drizzle.config.ts`.
5. Write `lib/db/schema.ts`.
6. Generate and run the first migration.
7. Create `data/seed/fragrances.json` from the current five scents, then expand to 25–50 with explicit note-to-family mappings.
8. Write an idempotent `scripts/seed.ts`.
9. Build `lib/dal/fragrances.ts` and move `/finder` to DB-backed server rendering.
10. Add security headers and custom `not-found`/`error` pages.
11. Write the first scoring-function unit tests.

Definition of done for Sprint 1:

- Catalog data comes from Postgres.
- Search and filters work server-side.
- No database or auth secret reaches the client bundle.
- Lint, typecheck, and tests pass.

---

## 12. Environment variables (names only)

```text
DATABASE_URL
BETTER_AUTH_SECRET
BETTER_AUTH_URL
RESEND_API_KEY              # or another email provider
UPSTASH_REDIS_REST_URL      # rate limiting, later
UPSTASH_REDIS_REST_TOKEN
TURNSTILE_SECRET_KEY        # optional, later
NEXT_PUBLIC_TURNSTILE_SITE_KEY
```

Never commit values. `.env*` is already git-ignored.

---

## 13. Commands

```bash
npm run dev
npm run lint
npm run build
npm start

# once added:
npm run typecheck
npm run test
npm run db:generate
npm run db:migrate
npm run db:seed
```

Before any implementation, read `AGENTS.md` and the relevant files under `node_modules/next/dist/docs/`.

---

## 14. Open questions

- Currency for budgets (USD, PHP, EUR)?
- Should audience (masculine/feminine/unisex) be a hard filter or a soft preference?
- Which email provider for Better Auth verification?
- Which Neon region should production use?
- Do we want a separate staging branch per pull request?

---

## 15. Change log entry template

Copy this for each future entry:

```md
### YYYY-MM-DD — <phase / short title>

**Goal:**

**Changed:**

- `path/to/file` — what changed and why

**Decisions:**

- Decision and rationale

**Verification:**

- Commands run and results
- Tests added/updated

**Known issues / follow-ups:**

- Anything the next developer must know

**Next:**
```

---

## 16. Handoff checklist for the next AI

1. Read `AGENTS.md` and this log fully.
2. Inspect `git status` before editing; do not overwrite uncommitted work.
3. Read the bundled Next.js 16 docs for any API you plan to use.
4. Follow the existing structure and naming.
5. Keep database/auth code server-only.
6. Add tests for scoring and validation.
7. Update this log when done.
