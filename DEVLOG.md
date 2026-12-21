# Scent Match — Development Log & AI Handoff

**Last updated:** 2026-12-18  
**Status:** Phase 3 accounts plus Phase 3.1 lifecycle/privacy and Phase 4A admin foundation are complete on `main` and Neon `dev` (schema `0003`): `/match` remains anonymous and stateless, optional accounts hold one explicit saved brief with export/deletion, and `/admin` covers overview, user management, catalog list, and create/edit forms. Feedback and moderation submission workflows remain planned. Neon `production` is unmigrated and unseeded; production deploy and auth/email configuration are pending.  
**Repository:** `C:\Users\jmvic\scent-finder` (brand: Scent Match)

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

Scent Match helps people discover perfumes that match their taste without blind-buying.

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
| Typography | Archivo variable (self-hosted via `next/font/local`, SIL OFL) |
| Lint | ESLint 9 + `eslint-config-next` |
| Validation | Zod 4 (`lib/env.ts`, seed and input schemas) |
| Database | Drizzle ORM 0.45 + `postgres-js`; Neon project `young-mud-65196222` (`dev` branch linked) |
| Auth | Better Auth 1.7.30 (email/password, Drizzle adapter, email verification, ban/delete hooks) on the same Neon DB; Resend REST for email |
| Tests | Vitest 4 — 273 tests across 31 files: currency, seed integrity, source-aware seeding, PGlite migration/seed, runtime guard, featured cards, preference migration/sanitizing, storage, input validation, scorer (including feedback adjustments), auth config, Better Auth hooks, origin/rate-limit, preference equality, next-path, saved-brief parsers, PGlite saved-brief DAL, `/api/preferences` route, account export DAL/route, admin schemas/DAL/routes, feedback DAL/routes, submissions DAL/routes, admin submissions DAL/routes, `/api/recommendations` personalization route |
| CI | GitHub Actions: lint, typecheck, test, build on pushes to `main` and every PR |
| Package manager | npm (`package-lock.json`) |

### Routes

| Route | State |
|---|---|
| `/` | Editorial landing: full-viewport hero with faceted visual, note marquee, process, closing CTA |
| `/finder` | Server page loads the cached catalog; client component filters and sorts it |
| `/match` | One four-step preference flow; restores versioned `localStorage` answers and renders ranked, explained matches in-page; signed-in users can explicitly save/load/overwrite their account brief; verified users get compact feedback controls on result cards that refetch and re-rank immediately |
| `/account` | Sign up, email verification, sign in/out, forgot/reset password, saved-brief view/load/delete, "Your feedback" summary, JSON data export, permanent account deletion, suggestion link, and admin dashboard link when the session role is admin; static page with a client island behind `<Suspense>` |
| `/submit` | Verified-member fragrance suggestion form with confirmation checkbox and the user's own suggestion list with statuses; sign-in/verification prompts when signed out or unverified |
| `/quiz`, `/quiz/*` | 307 redirect to `/match` (`next.config.ts`), preserving bookmarks and old links |
| `/api/recommendations` | `POST` only; origin check, rate limit, 8 KB cap, Zod-validated, `no-store`; optional verified-session feedback adjustments (`feedback-v1`) with anonymous fallback; returns ranked matches, exclusion counts, and feedback metadata only when applied |
| `/api/preferences` | `GET`/`PUT`/`DELETE` for the signed-in, verified user's saved brief; session-derived ownership, same-origin writes, rate limit, 8 KB cap, canonical schema, `no-store`; `401` when signed out, `403 email_not_verified` when unverified |
| `/api/feedback` | `GET` verified-user list of the session user's fragrance feedback; rate limited, `no-store`, `nosniff` |
| `/api/feedback/[slug]` | `PUT` upsert or `DELETE` the session user's feedback for one published fragrance; same-origin writes, rate limit, 2 KB cap, strict Zod shape, `404 fragrance_not_found` for unknown/unpublished/malformed slugs |
| `/api/submissions` | `GET` the session user's own suggestions; `POST` a pending suggestion with confirmation checkbox, same-origin, rate limit, 8 KB cap, strict Zod shape, duplicate-pending and five-pending-per-user `409` guards |
| `/api/account/export` | `GET` verified-user JSON export with `Content-Disposition: attachment`, `no-store`, `nosniff`, and `{ exportedAt, account, savedBrief, feedback, submissions }`; session-scoped only, no review notes |
| `/api/auth/[...all]` | Better Auth handler (sign-up, sign-in, verification, password reset, session, sign-out, verified self-serve delete); ban hook blocks new sessions for banned accounts |
| `/api/admin/users/[id]` | `PATCH` promote/demote/ban/unban, `DELETE` user; same-origin, rate limit, DB role re-check, last-active-admin guard, audit row in transaction |
| `/api/admin/fragrances` | `POST` create admin-owned fragrance; same-origin, rate limit, 32 KB cap, Zod, audit row, catalog revalidation |
| `/api/admin/fragrances/[id]` | `PATCH` update fragrance and mark it admin-owned; same-origin, rate limit, 32 KB cap, Zod, audit row, catalog revalidation |
| `/api/admin/submissions/[id]` | `PATCH` approve/reject a pending suggestion with optional review note; same-origin, rate limit, 4 KB cap, Zod, DB role re-check, transactional row lock + `submission.approve`/`submission.reject` audit row; `409 already_reviewed` |
| `/admin` | `noindex` admin overview: counts (including pending submissions), newest accounts, recent audit entries; DB-verified admin gate behind `<Suspense>` |
| `/admin/users` | `noindex` searchable/paginated account list with promote, demote, ban, unban, and delete actions; never selects saved-brief answers |
| `/admin/fragrances` | `noindex` read-only catalog list with search, status, and source filters and pagination |
| `/admin/fragrances/new`, `/admin/fragrances/[id]` | `noindex` create/edit fragrance form with existing or new brand, notes, families, occasions, and performance presets; `?submission=<id>` prefills name/brand/slug and shows suggestion notes/context as a reference |
| `/admin/submissions` | `noindex` suggestion queue with status tabs/counts, search, pagination, submitter email/name, notes/context, optional review note, Approve/Reject actions, and "Create fragrance" prefill link |
| `/scent/[id]` | Detail page resolved by slug (or legacy numeric id) from the DAL; includes the full "Your feedback" panel (sign-in/verification prompts when unavailable); unknown ids render `app/not-found.tsx` (see known issues for HTTP status) |
| unmatched | Custom `app/not-found.tsx`; true 404 status |
| errors | `app/error.tsx` boundary |
| loading | `app/loading.tsx` skeleton shell |

### Data

`data/seed/catalog.ts` is the curated source of truth for the launch catalog:

- 25 fragrances from 21 brands, each with slug, concentration, audience, season,
  longevity, sillage, indicative PHP price, and an original description.
- Each fragrance also carries machine-scoreable fields: `season_code`
  (`all | warm | cool`), `longevity_level` (1–5), and `sillage_level` (1–5).
  The human-readable season/longevity/sillage strings remain for the UI.
- 77 notes with slugs, names, families, and aliases for search.
- Layered pyramids: top/heart/base notes with strength 1–5 and dominant flags.
- Occasions (`Daily | Office | Night Out | Formal`) and a curated family profile
  (`Fresh | Warm/Sweet | Floral | Woody/Musky | Oud`).

`lib/seed/schema.ts` validates the file with Zod and checks cross-references
(duplicate slugs/names, unknown brands/notes, duplicate note links, missing
dominant note or layer, unused notes/brands). `lib/seed/seed-database.ts` refuses
to write an inconsistent catalog.

The seeder is idempotent and source-aware: it upserts brands, notes, aliases,
families, and tags by slug; upserts only `catalog_source = 'seed'` fragrances
(skipping admin-owned rows even when they share a slug), replaces each writable
fragrance's note/tag/family links, deletes only `seed`-owned fragrances dropped
from the seed, and returns the actual seeded count. Unused notes and brands are
left in place because saved preferences may reference them later.

`lib/dal/catalog.ts` serves the finder and detail pages. It maps rows to narrow
DTOs (`CatalogFragrance`, `FragranceDetail`) and caches reads with `'use cache'`,
`cacheLife("max")`, and the `catalog` tag. Admin catalog writes call
`revalidateTag(CATALOG_TAG, "max")` after their transaction commits.

`lib/dal/recommendations.ts` serves the quiz: it loads published candidates with
note slugs, strengths, dominance, and family weights, plus the note options used
by the picker. It shares the `catalog` cache tag.

`lib/recommendations/` contains the client-safe types (`types.ts`), the Zod input
schemas (`input.ts`), and the pure scorer (`score.ts`). The scorer has no DB or
framework imports, which keeps it unit-testable and versioned independently.

`lib/db/runtime.ts` chooses the database driver. Production without
`DATABASE_URL` throws instead of silently starting with in-memory PGlite; the
only exception is the `next build` prerender phase, so CI can build without
secrets.

`lib/config.ts` holds the currency decision: **PHP (Philippine pesos)**, stored as
whole pesos and formatted by `formatPrice` (e.g. `₱1,499`).

`lib/auth.ts` creates the server-only Better Auth instance with a Drizzle adapter
on the same Postgres database. Better Auth table names are plural (`users`,
`sessions`, `accounts`, `verifications`) while model names stay singular through
an explicit adapter map; cookies use the `scent-match` prefix. Saved briefs live
in `user_preferences` plus child tables keyed by catalog note/family/tag ids.
`lib/dal/preferences.ts` is the only code that reads or writes them, always
scoped by the session user id, and reconstructs the canonical
`RecommendationPreferences` shape. `lib/preferences/account.ts` holds the shared
client/server types and browser fetch helpers, and
`lib/recommendations/compare.ts` compares briefs order-insensitively.

Admin authorization and data access live in `lib/admin/`. `resolveAdminAccess`
re-reads the session user and `users.role` from Postgres on every page and API
request; an admin must be verified, unbanned, and `role = 'admin'`. User
mutations lock active-admin rows in id order inside one transaction, enforce
last-active-admin protection, and write `admin_audit_log` in that same
transaction. Admin catalog writes validate references against existing notes,
families, and occasion tags, optionally create a new brand in the transaction,
set `catalog_source = 'admin'`, and audit create/update. `lib/admin/submissions-dal.ts`
lists/searches/paginates suggestions, loads one suggestion for the prefill form,
and approves/rejects pending rows with a row lock and audit row in one
transaction; `lib/dal/account-export.ts` builds the verified-user export from
the user row, canonical saved brief, the user's own feedback, and their own
suggestions (never admin review notes). `scripts/grant-admin.ts` is the
CLI-only bootstrap for the first admin; there is no env allowlist or seeded
admin password.

Phase 4B feedback and suggestions live in `lib/dal/feedback.ts`,
`lib/dal/submissions.ts`, and the shared guard/JSON helpers in
`lib/security/account-api.ts` (verified-session `401`/`403 email_not_verified`,
same-origin writes, 60/min client rate limit, JSON content type, body cap,
`no-store`, `nosniff`). `user_fragrance_feedback` stores one row per
`(user_id, fragrance_id)` with `wishlist`, `tried`, `owned`, optional
`love | like | dislike` sentiment, timestamps, and a check requiring at least
one signal; rows cascade on user or fragrance delete. `fragrance_submissions`
gains `user_id` (cascade), `reviewed_by_user_id` (`SET NULL`), `reviewed_at`,
`review_note`, and `updated_at` (migration `0004_third_radioactive_man.sql`);
legacy `contact_email` rows still render with a "Deleted account" submitter.
`lib/recommendations/score.ts` accepts an optional feedback map and applies
`feedback-v1` adjustments before the cap/floor/sort/slice; the recommendations
route resolves verified-session feedback and falls back to anonymous on
signed-out, unverified, invalid, or failed lookups.

### Known gaps

- Neon `dev` is migrated and seeded (schema `0004`, including Better Auth,
  saved-brief, admin-role, catalog-source, audit, feedback, and extended
  submission tables/columns); `production` is linked but intentionally
  unmigrated and unseeded. Migrate and seed production (through `0004`) and set
  the production auth variables at deploy time before enabling sign-in.
- Neon `dev` currently retains **two intentional manual-test accounts** (one
  verified owner admin and one verified normal user) created on 2026-12-21 for
  interactive `/admin` testing. They are not production data; remove them from
  Neon `dev` or `/admin/users` when testing is finished. Emails and passwords
  are never recorded in this repo.
- Embedded PGlite is still the dev/test/build fallback when `DATABASE_URL` is
  absent. Production throws instead of falling back.
- Auth email is not yet wired to a verified production domain; production
  requires `RESEND_API_KEY` and `AUTH_EMAIL_FROM` and will fail fast without
  them.
- No Server Actions yet; mutations go through `POST /api/recommendations`,
  `GET`/`PUT`/`DELETE /api/preferences`, `GET`/`PUT`/`DELETE /api/feedback*`,
  `GET`/`POST /api/submissions`, `GET /api/account/export`, `/api/auth/*`, and
  the admin API routes.
- Phase 4B feedback and suggestion moderation are implemented, but the audit
  log still shows only the latest ten entries on `/admin` without a dedicated
  viewer, and approved suggestions do not automatically create or publish
  catalog rows (an admin curates the prefilled form). Production launch
  blockers remain: production migrate/seed through `0004`, production
  auth/Resend env and domain verification, production proxy Host verification,
  distributed rate limiter, CSP/nonce, and privacy/terms pages including a
  submission contribution license.
- Rate limiting is in-memory per process (60 requests/minute per client key), so it is a basic abuse guard, not a distributed quota (Phase 5)
- No CSP yet — baseline response headers are in place; the nonce-based CSP is Phase 5
- Finder still filters the whole catalog in the browser (25 rows); planned to move
  to server-side search/filter when the catalog grows
- Under Cache Components/PPR, `/scent/[unknown]` responds HTTP 200 with `noindex`
  and renders the 404 UI after streaming
- `app/error.tsx` only logs to the console; wire an error reporter in Phase 5
- No `global-error.tsx` yet
- Landing page was visually verified at desktop widths; the mobile layout still
  needs a device pass
- The hero prism is an inline SVG placeholder for a future licensed render or photograph
- Prices are estimates dated `2026-12-12`; review before launch

### Verified during Phase 1 (2026-12-12)

- `npm run test` — 15/15 pass across three files, including a PGlite migration +
  seed suite (catalog write, idempotent re-run, occasion order, family order,
  layered note links).
- `npx tsx scripts/db-seed.ts` with no URL — migrates and seeds in-memory PGlite:
  25 fragrances, 77 notes, 21 brands.
- `npm run build` — pass; `/finder` and every `/scent/[slug]` sample prerender,
  with partial prerender for the dynamic segment.
- Finder checks in the in-app browser: 25 cards; search `oud` → 2; Formal → 10;
  include Oud → 2; include Oud + Woody/Musky → 1; include Oud and avoid
  Woody/Musky → 0 with the empty state; Reset → 25; name and brand sorts correct.
- Card → `/scent/tom-ford-oud-wood` renders brand, ₱19,000, layered notes, and a
  canonical slug; no console warnings.
- Legacy `/scent/3` resolves Oud Wood, canonicalises to the slug, and sends
  `noindex`.
- Unknown slug renders the custom 404 UI with `noindex`; status remains 200
  because the shell streams before the lookup.
- Lighthouse (desktop, `/finder`): 100 accessibility, 100 best practices, 100 SEO.

### Verified against Neon (2026-12-12)

- `npm run db:seed` against the `dev` branch: 25 fragrances, 77 notes, 21 brands.
- Row counts after seed: 194 note links, 41 occasion links, 49 family links,
  11 aliases.
- Re-running `db:seed` left counts unchanged (idempotent).
- `npm run db:migrate` exits 0 and is idempotent after aligning both runners on
  Drizzle's default `drizzle.__drizzle_migrations` journal.
- `npm run lint`, `typecheck`, `test` (15/15), and `build` pass with `.env.local`
  loaded (build reports `Environments: .env.local`).
- Browser QA against Neon: `/finder` shows 25 cards and prices; Oud Wood detail
  renders notes, price, and canonical slug; no console warnings.

### Verified during Phase 2 (2026-12-12)

- `npm run lint`, `npm run typecheck`, `npm run test` (40/40 across six files),
  and `npm run build` pass.
- `POST /api/recommendations` smoke-tested against a local dev server:
  - valid quiz payload → 200 with ranked matches, reasons, and exclusion counts;
  - empty taste preferences → 400 with a usable message;
  - unknown note slug → 422 and no scoring;
  - non-JSON content type → 415.
- Sanity-checked ranking: “vanilla + Warm/Sweet + Night Out + cool weather +
  ₱20,000” returns Layton, Side Effect, and Le Male Le Parfum at 94% before the
  cheaper tie-break, with reasons naming vanilla, the family, occasion, season,
  and budget.
- Production guard: `npm start` without `DATABASE_URL` serves prerendered pages
  but any dynamic recommendation request fails with the server-side
  `DATABASE_URL is required in production` error; details are not leaked to the
  client.
- Migration `0001` was first applied to a personal branch (`dev-skurgee-phase2`,
  created from `dev`); backfill distribution matched the seed exactly: seasons
  14 all / 3 warm / 8 cool, longevity 4 / 12 / 9, sillage 4 / 11 / 10 across 25
  fragrances.
- Migration `0001` was then applied to the shared Neon `dev` branch in one
  transaction with its journal record: 3 NOT NULL columns, 2 range checks,
  catalog and link counts unchanged, and 2 rows in
  `drizzle.__drizzle_migrations`.

### Next.js 16 notes that matter

- `params` is a Promise in page props; the existing detail page handles this correctly.
- Under Cache Components, awaiting `params` at the top of a page logs
  `instant-shell-url-data`; keep the URL-dependent component inside `<Suspense>`
  (the detail page does) or opt out with `instant = false`.
- Middleware is now **`proxy.ts`**. Do not use it as the authorization boundary.
- `cacheComponents: true` is enabled in `next.config.ts`.
  - Session/cookie reads must sit behind `<Suspense>`.
  - `searchParams` reads must also sit behind `<Suspense>`; reading outside one raises `blocking-prerender-runtime`.
  - Session-derived data can use `use cache: private`.
  - Public catalog data can use `use cache`.
- Read the bundled docs before coding: `node_modules/next/dist/docs/`.
- Under Cache Components, a client component reading `usePathname()` in the
  root layout fails production prerender with
  `blocking-prerender-client-hook`; wrap the path-reading component in
  `<Suspense>` with a static fallback (see `components/site-nav.tsx`).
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
| Brand | Scent Match | Owner decision; the repo folder stays `scent-finder` to avoid churn |
| Currency | PHP, whole pesos | Initial market is the Philippines; `formatPrice` centralizes formatting |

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
fragrance_families         curated per-fragrance family profile + weight
tags                       occasion / season / vibe
fragrance_tags
users                      Better Auth tables
user_preferences           budget, audience, performance targets
user_note_preferences      loved / liked / avoided / required
user_family_preferences    loved / avoided / required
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
  sentiment,      -- love / like / avoid / required
  weight,         -- 1..5
  primary key (user_id, note_id)
)
```

Rules:

- `fragrance_notes` is the source of truth for perfume-to-note links.
- `fragrance_families` is a **curated profile**, not derived from notes. Broad
  note→family overlap (a note can belong to several families) would overstate how
  many families a fragrance belongs to, so the seed states the profile directly,
  ordered by weight. This supersedes the earlier "derive it" rule; revisit if the
  catalog grows large enough to need a scoring model.
- Avoided notes and families are hard exclusions; required notes and families
  are hard requirements. They are taste filters, not an allergy-safety check.
- There is no soft dislike penalty in `rules-v2`: an explicit avoid is a hard
  exclusion. Loved and liked entries shape the ranking.
- Do not store preference arrays in JSONB. Normalize them for querying and analytics.
- Add `pg_trgm` GIN indexes for perfume, brand, and note search.
- Add B-tree indexes on every join-table foreign key.
- Paginate catalog and result queries.

User submissions:

- `fragrance_submissions` exists from the first migration and was extended in
  `0004` for signed-in, verified member suggestions (`user_id`, reviewer
  fields, review note, timestamps).
- Members submit from `/submit`; admins approve or reject from
  `/admin/submissions` and may prefill the admin fragrance form from a
  suggestion. Approval alone never publishes or creates a catalog row.
- Only curated rows are `published` at launch; `db:seed` skips admin-owned rows.
- Never let a user rewrite canonical perfume notes directly.
- Legacy rows with only `contact_email` remain readable in admin as "Deleted
  account" submitters.

Data sourcing:

- Do not scrape Fragrantica/Parfumo wholesale; descriptions and images are copyrighted.
- Use curated data, a licensed dataset, or moderated contributions with attribution.
- Include a contribution license in the Terms before accepting user submissions.

---

## 7. Recommendation engine

Hard filters:

```text
avoided note or family present -> exclude
required note or family missing -> exclude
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

Implemented as `rules-v2` (Phase 2.1, `lib/recommendations/score.ts`):

```text
Hard filters: avoided note or family present, required note or family missing,
              price > budget, strict audience mismatch (unisex is always kept)
Note score:   love ×3, required ×2.6, like ×1.6, multiplied by strength/5
              and ×1.25 when the note is dominant; divided by the total
              requested-note weight, capped at 1
Family:       0.65 × matched family weight share + 0.35 × matched/requested
Occasion:     primary 1.0, secondary 0.85, absent 0; averaged over selections
Season:       exact 1.0, all-season 0.65, opposite 0
Performance:  1 − |level − target| / 2.5
Weights:      notes 0.42, families 0.16, occasions 0.12,
              season 0.07, longevity 0.05, sillage 0.06
```

Unanswered dimensions are omitted and the remaining weights are renormalized,
so a shorter quiz is not penalized for questions it never asked. Avoided notes
and families never score: they remove a candidate before ranking. Results below
20% are hidden, the displayed maximum is 99%, and at most 10 matches are
returned. Notes are matched by slug, never database id.

Implemented as `feedback-v1` (Phase 4B, optional feedback layer in
`lib/recommendations/score.ts`):

```text
Applied only when a verified session has at least one feedback row.
wishlist (+4)              exempt from tried/owned penalty
tried or owned (−8)        once, only when not wishlisted
dislike (−10)              stacks with wishlist or tried/owned
love / like                recorded, no score change in v1
```

Adjustments run before the 99% cap, 20% relevance floor, sort, and 10-result
slice. `algorithmVersion` remains `rules-v2`; responses add
`feedbackApplied: true` and `feedbackAdjustmentVersion: "feedback-v1"` only when
feedback was applied. Anonymous responses are unchanged, and unverified or
failed-session/lookup requests fall back to anonymous results.

Explainability examples:

- "You love vanilla; this has vanilla in the base at 4/5."
- "Includes your required family: Warm/Sweet."
- "At ₱9,000, inside your ₱10,000 budget."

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
| 0. Baseline | Complete (2026-12-11) | Env validation, headers, error/loading pages, test setup, lockfile decision |
| 1. Catalog DB | Complete on Neon `dev` (2026-12-12); `production` pending | Neon project, schema, migrations, 25 curated scents, DAL, server-sourced catalog |
| 2. Anonymous recommender | Complete on `main` (2026-12-12); shared Neon `dev` migrated | Quiz UI, scoring + tests, `/api/recommendations`, explanations, localStorage |
| 3. Accounts + saved prefs | Complete on Neon `dev` (2026-12-16; 3.1 lifecycle/privacy 2026-12-18); `production` pending | Better Auth, account page, explicit saved briefs, local-vs-account merge UX, verified export/delete |
| 4. Feedback + moderation | Complete on Neon `dev` (4A 2026-12-18; 4B 2026-12-20); `production` pending | Wishlist/tried/owned and sentiment feedback, feedback-aware ranking (`feedback-v1`), member suggestions, admin submission queue with approve/reject and fragrance prefill, admin users/catalog |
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

### 2026-12-11 — Phase 0 baseline

**Goal:** Make the prototype a trustworthy base: verified build, env validation, route-level states, security headers, test setup, dependency audit, and brand/currency decisions.

**Changed:**

- `package.json` — package renamed to `scent-match`; added `typecheck` and `test` scripts.
- `next.config.ts` — `poweredByHeader: false`; baseline security headers (HSTS production-only; CSP deferred).
- `app/layout.tsx` — brand is "Scent Match"; title template and product description; footer copy.
- `app/globals.css` — removed unused color tokens and never-defined Geist font variables.
- `app/loading.tsx`, `app/error.tsx`, `app/not-found.tsx` — route-level loading, error, and 404 states.
- `lib/env.ts` — Zod-validated server environment; variables stay optional until the phase that needs them.
- `lib/config.ts`, `lib/config.test.ts` — PHP currency constant and `formatPrice`, with unit tests.
- `vitest.config.mts` — Vitest config, `.mts` to avoid the CommonJS/ESM warning.
- `.env.example`, `.gitignore` — documented variable names; only `.env.example` is allowed past the `.env*` ignore.
- `README.md` — replaced create-next-app boilerplate with project-specific docs.
- `package-lock.json` — `npm audit fix` updated `cross-spawn` and `minimatch`.

**Decisions:**

- Brand: **Scent Match** (owner). The repo folder and git history keep `scent-finder` to avoid churn.
- Currency: **PHP**, whole pesos, formatting centralized in `formatPrice`.
- CSP deferred to Phase 5 because a nonce requires `proxy.ts`, not static headers.
- HSTS omits `preload` until the production domain is final.

**Corrections to earlier entries:**

- The "Handoff log added" entry says `DEVLOG.md` is untracked and should be committed; it was committed in `15a4bb7`.
- Earlier snapshot text claimed `package-lock.json` had uncommitted bumps; the tree was clean. The audit findings were real and are now fixed.
- Repository path corrected from the Linux path to this Windows path.

**Verification:**

- `npm run lint` — pass
- `npm run typecheck` — pass
- `npm run test` — 3/3 pass
- `npm run build` — pass (Next 16.4.6, Turbopack)
- `npm audit` — 0 vulnerabilities
- `next start` header check — baseline headers present; `X-Powered-By` absent
- `/scent/1` renders; unmatched routes return 404; unknown scent streams the 404 UI with 200 + `noindex`

**Known issues / follow-ups:**

- A true 404 status for unknown `/scent/[id]` is lost to streaming under Cache Components; decide in Phase 1 whether to accept `noindex` or restructure the route.
- CSP, rate limiting, and error reporting remain Phase 5 work.
- Add `global-error.tsx` together with monitoring.

**Next:** Phase 1 — Neon branch, Drizzle schema with note→family mapping, first migration, 25–50 scent seed, DAL, server-side finder.

### 2026-12-11 — Landing page redesign

**Goal:** Replace the generic hero with an editorial, premium landing page inspired by the supplied reference, and align the rest of the app to the new brand accent.

**Changed:**

- `app/page.tsx` — full rewrite: full-viewport hero with a faceted SVG prism, "Scent + Memory." headline, finder CTA, scroll cue, stacked vertical wordmark, note marquee, process section, and closing CTA.
- `app/layout.tsx` — self-hosted Archivo variable font, editorial nav and footer, allergy disclaimer in the footer, dark `viewport` theme color.
- `app/globals.css` — ink/bone/champagne theme tokens, SVG grain overlay, reveal / drift / marquee animations with reduced-motion fallbacks, selection styling.
- `app/fonts/Archivo-Variable.ttf`, `app/fonts/OFL.txt` — self-hosted variable font and its SIL OFL license.
- `app/finder/page.tsx`, `app/scent/[id]/page.tsx`, `app/error.tsx`, `app/not-found.tsx` — amber accents replaced with champagne for a single brand accent.
- `README.md` — font note added to the stack list.

**Decisions:**

- Self-host Archivo instead of `next/font/google`, so builds and runtime do not depend on Google Fonts.
- Keep `X-Frame-Options: DENY` (it correctly blocked the same-origin iframe preview used for device testing).
- Remove the duplicate "Start" nav link; Lighthouse flagged it as non-descriptive, and "Finder" is now the underlined nav CTA.
- Raised muted text tokens to meet WCAG AA at small sizes (nav, eyebrows, step copy, footer).

**Verification:**

- `npm run lint`, `npm run typecheck`, `npm run build` — pass.
- Lighthouse (desktop, production build): **100 accessibility, 100 best practices, 100 SEO**, no failures.
- Manual checks at 1000px viewport: landing, finder, scent detail, and 404 render with no unexpected console errors (the 404 route logs the expected network 404).
- Font served from `/_next/static/media` with no external request.

**Known issues / follow-ups:**

- Mobile layout uses responsive classes but was not visually captured; run a device pass before launch.
- Finder and detail pages keep the earlier rounded-card layout; an editorial pass is queued.
- The prism is an inline SVG placeholder for a future licensed render or photograph.

**Next:** Phase 1 — Neon branch, Drizzle schema with note→family mapping, first migration, 25–50 scent seed, DAL, server-side finder.

### 2026-12-11 — Dev server recovery and instant detail navigation

**Goal:** Stop the runaway compile loop that made the dev site unusable, and remove the instant-navigation error on `/scent/[id]`.

**Changed:**

- Dev process tree and `.next` dev cache cleared; dev server restarted on port 3000.
- `app/scent/[id]/page.tsx` — page shell is now synchronous; the component that awaits `params` sits inside `<Suspense>` with a skeleton fallback, so client navigations do not block or log `instant-shell-url-data`.
- `app/layout.tsx` — added `data-scroll-behavior="smooth"` to `<html>` so smooth scrolling survives route transitions.
- `AGENTS.md` — regenerated `nextjs-agent-feedback` block written by `next dev`.

**Decisions:**

- Stream the detail page behind `<Suspense>` instead of opting out with `instant = false`.
- Do not run `next build` against `.next` while a dev server is running; rewriting the build output can send the dev client into a reload/recompile loop.

**Verification:**

- Landing → finder → scent detail navigated by real clicks in the in-app browser: 0 console warnings/errors, tab generation stayed at 2.
- Dev server returned to idle (~0% CPU, ~370 MB).
- `npm run lint`, `npm run typecheck`, `npm run test` (3/3), `npm run build` — all pass.

**Known issues / follow-ups:**

- The pre-existing `/scent/999` streaming 404 (200 status) is unchanged and still deferred to Phase 1.
- `app/finder/page.tsx` has uncommitted accent changes that were not part of this fix.

**Next:** Phase 1 — Neon branch, Drizzle schema with note→family mapping, first migration, 25–50 scent seed, DAL, server-side finder.

### 2026-12-11 — Finder redesign

**Goal:** Rebuild `/finder` around the supplied job-board reference — top filter bar, left promo and filter rail, counted results header with sort, and a card grid — while keeping the landing page's ink/bone/champagne palette.

**Changed:**

- `app/finder/page.tsx` — full rewrite of the layout. Added an editorial page header, a rounded search/occasion/reset bar, a "The method" promo card, a filter rail with grouped occasion/include/avoid controls, a Matches count with a sort select, and a 1/2/3-column card grid with family pills, monograms, and details pills.
- Added a real `sortMode` state: best match (catalog order), name A–Z, and brand A–Z.
- Mobile: filters collapse into a `<details>` panel; the rail is hidden below `lg`. The promo card is desktop-only.
- Replaced the old emerald/rose filter states with champagne (include) and bone (avoid) so there is one accent.
- Card rails are not sticky: the rail can be taller than a short viewport, and pinning it would hide the last filters.

**Decisions:**

- No prices on cards: the catalog has no price field yet, and inventing one would mislead. The card footer shows occasion and note count instead.
- Kept the filter semantics: "Must include" requires every selected family, "Avoid" is disqualifying.
- Hairline borders and dark cards carry the reference's structure without pastel fills, which would not match the landing page.

**Verification:**

- Search `oud` → 1 result (Oud Wood); occasion Office → 1 result (L'Homme); include Floral → 1; add Avoid Fresh → still 1; add Avoid Woody/Musky → 0 with the empty state; Reset → 5.
- Sort by name → Blue Talisman, L'Homme, Oud Wood, Side Effect, Y Eau de Parfum.
- Search → card → detail navigated correctly with 0 console errors.
- Desktop inspected at 1296 px (rail + 3 columns); the stacked header/collapsed-filter layout was inspected at 1000 px. No horizontal overflow.
- Lighthouse (desktop, production build): **100 accessibility, 100 best practices, 100 SEO**, no failures.
- `npm run lint`, `npm run typecheck`, `npm run test` (3/3) — pass.

**Known issues / follow-ups:**

- Phone widths (375 px) were not visually captured; the base layout stacks to one column, but run a device pass before launch.
- The fifth card leaves one empty cell in the third column until the Phase 1 catalog grows.
- The old rounded detail-page card is untouched; it still fits the palette but not the new card language.

**Next:** Phase 1 — Neon branch, Drizzle schema with note→family mapping, first migration, 25–50 scent seed, DAL, server-side finder.

### 2026-12-12 — Phase 1: Postgres catalog, Drizzle, and 25 curated scents

**Goal:** Move the catalog out of TypeScript and into Postgres without changing the
finder's filter semantics or redesigning the UI.

**Changed:**

- `lib/db/schema.ts` — 11 tables: `brands`, `fragrances`, `notes`, `note_aliases`,
  `note_families`, `note_family_members`, `fragrance_notes`, `tags`,
  `fragrance_tags`, `fragrance_families`, `fragrance_submissions`; enums, FKs,
  checks, and join-table indexes. `fragrance_tags.sort_order` keeps the primary
  occasion on cards.
- `drizzle/0000_sudden_scream.sql` — first migration, generated by drizzle-kit.
- `data/seed/catalog.ts` — 25 curated fragrances, 21 brands, 77 notes, layered
  pyramids, occasions, family profiles, and indicative PHP prices. Unreferenced
  notes (blackberry, peach, pink pepper, plum) were removed.
- `lib/seed/schema.ts` — Zod seed schema plus `validateCatalog` referential checks.
- `lib/seed/seed-database.ts` — idempotent seeder; validates before writing,
  upserts by slug, replaces per-fragrance links, removes dropped fragrances.
- `lib/db/client.ts` — one `Database` type; `postgres-js` when `DATABASE_URL` is
  set, otherwise in-memory PGlite that migrates and seeds itself.
- `lib/dal/catalog.ts` — `listCatalog` / `getFragrance` with `server-only`,
  `'use cache'`, `cacheLife("max")`, `cacheTag("catalog")`, DTO mapping, and
  slug-or-numeric lookup.
- `lib/catalog/types.ts` — shared DTO types and constant lists.
- `app/finder/page.tsx` + `app/finder/finder-client.tsx` — split into a server
  page that loads the catalog and a client component that keeps search, occasion,
  include, avoid, sort, reset, and the empty state. Cards now show the indicative
  price and link by slug.
- `app/scent/[id]/page.tsx` — reads the DAL, renders the layered pyramid and
  profile facts, canonicalises to the slug, `noindex` for legacy numeric URLs,
  and keeps `params` inside `<Suspense>`.
- `scripts/db-seed.ts` + `db:generate`/`db:migrate`/`db:seed`/`db:studio` scripts.
- `lib/env.ts`, `.env.example` — documented optional `DATABASE_URL` and
  `DIRECT_DATABASE_URL`; production requires `DATABASE_URL`.
- `next.config.ts` — `serverExternalPackages` for PGlite and `postgres`.
- `lib/seed/catalog.test.ts`, `lib/seed/seed-database.test.ts` — seed integrity and
  PGlite integration tests.
- Removed `data/fragrance.ts`.
- `README.md` — DB setup, scripts, catalog data, and price/data caveats.

**Decisions:**

- **PGlite for local development and builds** when `DATABASE_URL` is absent. It
  runs the same migrations and seed as Neon, so no credentials are needed to
  develop, test, or build. Production and any environment with a URL use Neon via
  `postgres-js` with `prepare: false` for PgBouncer.
- **Catalog reads are cached** under the `catalog` tag with the maximum lifetime.
  The catalog changes only through an out-of-band seed, so this is safe; call
  `revalidateTag("catalog")` if reseeding a live process.
- **Family profiles are curated per fragrance**, not summed from note families;
  see the corrected rule in Database design.
- **Filtering stays client-side** for 25 rows. It preserves the current instant
  feel and avoids URL-state churn; move it into SQL when the catalog grows.
- **Finder filters by any occasion** (`occasions.includes`), not only the primary
  one, while cards display the primary occasion.
- **Search includes note aliases** from the database, so "vanille" can match
  vanilla, without a separate search index.
- `pg_trgm` GIN indexes remain deferred to the server-side search phase. PGlite
  bundles `pg_trgm`, but nothing queries it yet.
- Kept the redesign intact; only the card footer (price) and links changed.

**Verification:**

- `npm run lint`, `npm run typecheck` — pass.
- `npm run test` — 15/15 pass (config, seed integrity, PGlite seed suite).
- `npx tsx scripts/db-seed.ts` — 25 fragrances, 77 notes, 21 brands in PGlite.
- `npm run build` — pass; 31 pages generated, catalog routes prerendered.
- Browser QA on the dev server: 25 cards; search, occasion, include/avoid conflict,
  reset, empty state, name and brand sorts all correct; card → detail; legacy
  `/scent/3`; unknown slug; no horizontal overflow; no console warnings.
- Lighthouse `/finder` (desktop): 100 accessibility, 100 best practices, 100 SEO.

**Known issues / follow-ups:**

- Neon `production` is linked but intentionally unmigrated; run `db:migrate` and
  `db:seed` against it at deploy time. The `dev` branch is seeded.
- Unknown slugs still return HTTP 200 with a streamed 404 and `noindex`.
- Prices and note pyramids need an owner review before launch; add bottle size
  (`sizeMl`) before quoting prices.
- Client-side filtering is intentional at this size; revisit with pagination.

**Next:** Phase 2 — anonymous quiz, scoring function and tests, `/api/recommendations`,
explanations, and localStorage preferences.

### 2026-12-12 — Neon `dev` branch connected

**Goal:** Replace in-memory PGlite for local development with a real Neon Postgres
`dev` branch, using the existing project and without printing credentials.

**Changed:**

- Installed Neon CLI `9.15.5` globally; authenticated with `neon login`.
- `neon init -y --agent opencode --no-config --org-id org-curly-pine-05664639
  --project-id young-mud-65196222` — linked `scent-match`, installed Neon skills
  and the MCP server for OpenCode, and pulled env vars. Config-as-code was
  skipped (`--no-config`).
- `neon checkout dev --create` — created `br-restless-hall-bifnnml5` from
  `production`, pinned `.neon`, and replaced `.env.local` with the dev branch's
  credentials.
- `.env.local` now holds `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED`
  (direct), plus `NEON_BRANCH*`; values are never printed.
- `.gitignore` — `.neon` ignored (local context, no secrets).
- `drizzle.config.ts` — loads `.env.local` via `@next/env`; accepts
  `DATABASE_URL_UNPOOLED`; removed the custom `public.__drizzle_migrations`
  setting so drizzle-kit and `drizzle-orm` share the default
  `drizzle.__drizzle_migrations` journal.
- `lib/env.ts`, `scripts/db-seed.ts`, `.env.example`, `README.md` — accept and
  document `DATABASE_URL_UNPOOLED`.

**Decisions:**

- Skip `neon.ts` and `@neon/config`/`@neon/env`: the app already uses plain
  `postgres-js` + Drizzle, and `--no-config` also avoids the 7-day branch TTL.
- Local work targets `dev`; `production` stays empty until deploy.
- Keep Drizzle's default migration journal. A custom `public` table made
  drizzle-kit re-apply migrations the seeder had already recorded.

**Verification:**

- `npm run db:seed` on Neon: 25 fragrances, 77 notes, 21 brands; 194 note links,
  41 occasion links, 49 family links, 11 aliases. Re-run unchanged.
- `npm run db:migrate` exits 0 and is idempotent.
- `npm run lint`, `typecheck`, `test` (15/15), `build` pass with `.env.local`.
- Browser QA against Neon: 25 cards with prices; Oud Wood detail; no console
  warnings.
- `neon branches list`: `production` default, `dev` current, both `ready`; no
  expiration shown.

**Known issues / follow-ups:**

- `neon init` minted an account-wide MCP API key and added it to
  `~/.config/opencode/opencode.jsonc`; review the scope or revoke key id
  `3636759` if the MCP server is not used.
- `.neon` is ignored, so a fresh clone must run `neon login` and
  `neon checkout dev` to use the dev branch.
- Production migration/seed and host env vars are still pending.

**Next:** Phase 2 or production deploy.

---

### 2026-12-12 — Phase 2: anonymous recommender, scoring, and `/match`

**Goal:** Ship an anonymous, rules-based recommender: normalized scoring
attributes, a tested pure scorer, a validated API, a usable quiz, and CI.

**Changed:**

- `lib/db/schema.ts`, `drizzle/0001_colorful_sheva_callister.sql` — added
  `season_code` (`all | warm | cool`), `longevity_level` (1–5), and
  `sillage_level` (1–5) with range checks. The migration backfills values from
  the existing display strings, then the seed supplies explicit values.
- `data/seed/catalog.ts`, `lib/seed/schema.ts`, `lib/seed/seed-database.ts` —
  explicit normalized values for all 25 fragrances; Zod validates ranges.
- `lib/catalog/types.ts`, `lib/dal/catalog.ts` — detail DTOs expose the new
  fields without changing display strings.
- `lib/recommendations/types.ts` — client-safe recommendation DTOs and the
  request/response contract.
- `lib/recommendations/input.ts` — Zod schemas: slug-only notes, per-bucket
  limits, duplicate rejection, cross-bucket overlap rejection, budget bounds,
  and “at least one taste preference”.
- `lib/recommendations/score.ts` — pure `rules-v1` scorer with hard exclusions,
  weighted soft scoring, renormalization, explanations, 20% relevance floor,
  99% display cap, and 12-result limit.
- `lib/dal/recommendations.ts` — cached candidate and quiz-option reads (note
  slugs, strength, dominance, family weights).
- `app/api/recommendations/route.ts` — `POST` only; JSON/content-type/size
  checks, Zod validation, unknown-slug rejection, `no-store`, no writes.
- `app/match/page.tsx`, `app/match/match-client.tsx` — three-step quiz (notes,
  taste, context), searchable note picker with Love/Like/Avoid/Allergy/Must
  buckets, versioned `localStorage` restore/sanitize, results with reasons,
  matched/avoided notes, exclusion counts, and allergy safety copy.
- `app/layout.tsx`, `app/page.tsx` — `/match` is now the primary CTA; `/finder`
  remains the catalog browser.
- `lib/db/runtime.ts`, `lib/db/client.ts` — production refuses to fall back to
  PGlite when `DATABASE_URL` is missing; build-phase prerender is exempt.
- `.github/workflows/ci.yml` — lint, typecheck, test, and build on `main` pushes
  and pull requests, with no production secrets.
- Tests: `lib/recommendations/input.test.ts` (schema rules),
  `lib/recommendations/score.test.ts` (ranking, exclusions, penalties, season
  credit, explanations, relevance floor, exclusion counting), and
  `lib/db/runtime.test.ts` (production guard and build-phase exemption).

**Decisions:**

- Notes are identified by slug in the quiz and API; database ids never cross the
  wire.
- Allergy notes, missing required notes, over-budget fragrances, and strict
  audience mismatches are hard filters. Avoid notes are penalties only.
- Unisex is always kept under strict audience; strict means “remove the opposite
  marketed audience”.
- Unanswered dimensions are omitted and weights renormalized; a short quiz is
  not punished.
- Display match percentages are capped at 99% and results below 20% are hidden.
- Quiz state stays in versioned `localStorage` (`scent-match.match-preferences.v1`);
  anonymous preferences never touch the database.
- No rate limiting yet; the endpoint is stateless and bounded by payload size.

**Verification:**

- `npm run lint`, `npm run typecheck`, `npm run test` (40/40), `npm run build`.
- API smoke tests: valid request 200; empty taste 400; unknown slug 422;
  non-JSON 415; allergy exclusion count and zero-bergamot result verified.
- Production guard verified with `npm start` and no `DATABASE_URL`.
- Migration applied to personal branch `dev-skurgee-phase2`
  (`br-steep-fog-biyvotxb`) from `dev`; backfill matched seed distribution and
  the `drizzle.__drizzle_migrations` record was inserted.

**Known issues / follow-ups:**

- Shared Neon `dev` still needs migration `0001` after this branch merges:
  run `npm run db:migrate` with the direct URL. The backfill makes the columns
  correct without a reseed; run `npm run db:seed` only to pick up seed changes.
  Do not run `db:seed` casually on shared data.
- `/match` has HTML/API smoke coverage but not a visual browser pass at mobile
  and desktop widths yet.
- Personal Neon branch `dev-skurgee-phase2` can be deleted after the shared
  branch is migrated.
- Rate limiting, CSP, and E2E tests remain Phase 5.

**Next:** Merge `feat/phase-2-recommender`, migrate and verify the shared Neon
`dev` branch, then start Phase 3 (Better Auth + saved preferences).

---

### 2026-12-12 — Phase 2 merged to `main`; shared Neon `dev` migrated

**Goal:** Publish the recommender and bring the shared `dev` database to schema
`0001` without reseeding it.

**Changed:**

- Git — merged `feat/phase-2-recommender` into `main` as merge commit `fd35cfe`;
  pushed `27ddb15..fd35cfe` to `origin/main`.
- Shared Neon `dev` (`br-restless-hall-bifnnml5`) — applied migration `0001` in a
  single transaction: enum, three NOT NULL columns, two range checks, backfill
  from the existing display strings, and the `drizzle.__drizzle_migrations`
  journal row (hash `58a644d4…`, journal time `1797080273700`).
- Existing rows were updated in place; no reseed and no deletes.

**Verification:**

- Shared `dev` now reports 3 new columns, 2 new checks, and 25 fragrances.
- Backfill distribution matched the seed: seasons 14 all / 3 warm / 8 cool,
  longevity 4 / 12 / 9, sillage 4 / 11 / 10.
- Catalog counts unchanged: 77 notes, 21 brands, 194 note links, 41 occasion
  links, 49 family links, 11 aliases.
- `drizzle.__drizzle_migrations` holds both entries (0000 and 0001).
- Sample rows return the expected values (e.g. Blue Talisman all/3/3, Side
  Effect cool/4/4, L’Homme all/2/2).
- Push to `origin/main` accepted.

**Known issues / follow-ups:**

- Neon `production` remains unmigrated and unseeded; do that at deploy time.
- Confirm the GitHub Actions run for the merge commit.
- `/match` still needs a visual mobile/desktop pass.
- Personal branch `dev-skurgee-phase2` can now be deleted.

**Next:** Phase 3 — Better Auth, accounts, and saved preferences.

### 2026-12-12 — CI verification and Node 24 action bump

**Goal:** Confirm the merged work passes on GitHub Actions and clear the Node 20
deprecation warning.

**Changed:**

- `.github/workflows/ci.yml` — bumped `actions/checkout` and
  `actions/setup-node` to `v7`, which run on Node 24.

**Verification:**

- Merge commit CI run `48979362159` — success in 54s.
- Docs commit CI run `48979564718` — success in 42s.
- Action bump CI run `48979696998` — success in 37s; no Node 20 deprecation
  annotation.

**Next:** Phase 3.

---

### 2026-12-12 — `/match` reset fix and desktop/mobile visual pass

**Goal:** Close the remaining UX gap found in the browser pass: clearing saved
quiz answers should remove the localStorage entry, not immediately recreate it
with an empty preference payload.

**Changed:**

- `app/match/match-client.tsx` — `resetPreferences()` now suppresses the next
  persistence effect and removes `scent-match.match-preferences.v1` entirely.
  The regular restoration/persistence effects are unchanged.

**Verification:**

- `npm run lint`, `npm run typecheck`, `npm run test` (40/40), and
  `npm run build` pass.
- Playwright Chromium pass at 1440×900 and 390×844:
  - no horizontal overflow at desktop or mobile;
  - vanilla can be selected and restored after reload;
  - clearing saved answers removes the localStorage key and the restore banner;
  - desktop and mobile result views render with 12 matches where applicable;
  - allergy filtering reports exclusions and no card claims allergen-free;
  - the allergy disclaimer is present;
  - a ₱1 budget produces a readable no-match explanation.
- Screenshots were saved to `/tmp/opencode/scent-visual` for the implementation
  audit; they are not part of the repository.

**Remaining deployment work:**

- Neon `production` still needs migration `0001` and a catalog seed before deploy.
- The temporary personal branch `dev-skurgee-phase2` is no longer needed.

**Next:** Phase 3 — Better Auth, accounts, and saved preferences.

### 2026-12-13 — Recovered from a merge of two divergent Phase 2 branches

**What happened:**

Two independent Phase 2 implementations existed:

| Local `main` (`4110079 Test`) | `origin/main` (`66c7b5c`, tips at `ea9cc10`) |
| --- | --- |
| `/quiz` + `/quiz/results` | `/match` |
| `lib/matching/*` | `lib/recommendations/*` |
| `preferencesSchema`, 8 KB body cap, in-memory rate limit | `recommendationRequestSchema`, 32 KB body cap |
| Allergy option removed | Allergy option present in input and scoring |
| Seed schema stays on display enums | Migration `0001` adds `season_code`, `longevity_level`, `sillage_level` |

Both sides edited the same central files (`app/api/recommendations/route.ts`,
`app/layout.tsx`, `app/page.tsx`, `lib/catalog/types.ts`,
`lib/seed/schema.ts`, `DEVLOG.md`), so the merge produced real semantic
conflicts, not formatting conflicts.

The merge was aborted halfway: the conflicted files were staged with
`git add` while still containing `<<<<<<<` / `=======` / `>>>>>>>` markers, so
Git reported "All conflicts fixed but you are still merging". `next dev`,
`next build`, and `tsc` then failed to parse the files:

```text
app/api/recommendations/route.ts(1,1): error TS1185: Merge conflict marker encountered.
app/layout.tsx(69,15): error TS1382: Unexpected token. Did you mean `{'>'}` or `&gt;`?
lib/catalog/types.ts(13,1): error TS1185: Merge conflict marker encountered.
```

**Recovery:**

1. Preserved the local quiz work on branch `backup-local-quiz` (`4110079`).
2. `git merge --abort` to discard the broken index and staged markers.
3. `git reset --hard origin/main` (`ea9cc10`) so `main` matches GitHub. The
   `/match` implementation is now the single source of truth.
4. `npm run db:migrate` and `npm run db:seed` against the Neon `dev` branch;
   migration `0001` and 25 fragrances / 77 notes / 21 brands applied.
5. Removed stale `.next` output, then verified.

**Verification after recovery:**

- No conflict markers: `git grep -n -E "^(<<<<<<<|=======|>>>>>>>)"` returns nothing.
- `npm run lint` passes.
- `npm run typecheck` passes (fails only against stale `.next/types`; clearing
  `.next` resolves it).
- `npm test` passes: 6 files, 40 tests.
- `npm run build` passes: 33 static pages, `/api/recommendations` dynamic.
- `/` and `/match` return 200; `POST /api/recommendations` returns 200 with
  `cache-control: no-store` and ranked results.

**Open questions for the collaborator:**

1. **Allergy conflict:** the previous plan removed the allergy option; the
   merged `/match` implementation includes `allergyNotes` and an allergy
   warning. Confirm whether allergy filtering is intentional before shipping,
   and make sure no copy claims a fragrance is allergen-free.
2. **Quiz branch:** `backup-local-quiz` still holds the `/quiz` variant
   (`lib/matching/*`, rate limiting, 8 KB cap). Decide whether to delete it or
   port specific ideas (notably rate limiting and the smaller body cap) into
   `/match`.
3. **Rate limiting:** `/api/recommendations` currently has no rate limit;
   `lib/security/rate-limit.ts` exists only on `backup-local-quiz`.
4. **Production:** Neon `production` still needs migration `0001` and a seed.

### 2026-12-13 — Quiz restored alongside `/match`

**Goal:** Bring back the four-step `/quiz` from `backup-local-quiz` so the
project can continue, without repeating the merge that broke `main`.

**Approach:** The quiz is restored as an isolated vertical slice rather than by
merging the branches. `/match` keeps its working `lib/recommendations/*` engine
and contract; `/quiz` keeps its tested `lib/matching/*` engine. This avoids
reintroducing the branch-wide conflicts in the seed schema, catalog types, and
API route.

**Changed:**

- Restored `app/quiz/page.tsx`, `app/quiz/quiz-client.tsx`,
  `app/quiz/results/page.tsx`, `app/quiz/results/results-client.tsx`,
  `lib/matching/*` (including both test files), and
  `lib/security/rate-limit.ts`.
- Added `listMatchCatalog()` to `lib/dal/catalog.ts`. It reads note strength,
  per-note families, aliases, and dominant flags that the finder DTO omits, and
  is cached under the same `catalog` tag.
- Added `AUDIENCE_VALUES`, `OCCASION_VALUES`, `NOTE_FAMILY_VALUES`,
  `SEASON_VALUES`, and `Season` to `lib/catalog/types.ts`. These are additive;
  the existing finder types and `SeasonCode` are unchanged.
- Added `POST /api/quiz/recommendations`, carrying over the quiz's 8 KB body
  cap, same-origin check, hashed-key rate limit (60/min), and generic errors.
- Pointed the quiz results page at `/api/quiz/recommendations`.
- Added Quiz links to the nav, footer, hero, and closing CTA while keeping
  Match.

**Semantics preserved:**

- Avoided families and notes are hard exclusions.
- Must-have families and notes are hard requirements.
- Budget is a hard maximum against the current bottle price.
- No allergy field and no allergy-free claim.
- Top 10 results, 20% floor, match percentage computed on the server.

**Verification:**

- `npm run lint` passes.
- `npm run typecheck` passes.
- `npm test` passes: 8 files, 69 tests (40 existing + 29 restored).
- `npm run build` passes: 36 pages; `/quiz` and `/match` are static,
  `/api/quiz/recommendations` and `/api/recommendations` are dynamic.
- Dev and production servers both return 200 for `/quiz` and
  `POST /api/quiz/recommendations`.
- Browser pass: selected Fresh + Bergamot, avoided Oud, chose Daily and
  All season, set a ₱20,000 budget, submitted, and reached `/quiz/results`
  with 20 of 25 eligible, 5 exclusions, top 10 shown, and no console errors.

**Notes:**

- Running `npm run build` while `next dev` is running replaces `.next` under the
  dev server and makes its API routes return empty 500s. Restart `next dev`
  after a build; the code is fine.
- `backup-local-quiz` can now be deleted once the restored slice is confirmed in
  CI: `git branch -D backup-local-quiz`.

**Open questions:**

1. **Two engines:** `/quiz` and `/match` score differently today. Decide
   whether to keep both long term or unify on one contract, then migrate the
   losing UI and delete its engine.
2. **Rate limiting:** only the quiz endpoint has it. Add equivalent protection
   to `/api/recommendations` before public traffic.
3. **Allergy:** `/match` still exposes allergy filtering while `/quiz` does not.
   Confirm the intended product position and keep safety copy consistent.
4. **Production:** migrate and seed Neon `production` before deploy.

---

### 2026-12-13 — Beginner note cards on the quiz

**Goal:** The first quiz step opened with all 77 catalog notes in a search
picker, which is overwhelming for someone new to fragrance. Give beginners five
recognizable directions while keeping the full list available.

**Changed:**

- Added `lib/matching/featured-notes.ts`: pure, client-safe card definitions and
  selection helpers. No schema, storage, API, or scorer changes.
- Added `lib/matching/featured-notes.test.ts`: verifies every card member exists
  in the curated seed and covers none/partial/complete selection, limits,
  removal, and label collapsing.
- Reworked step 1 (`What you love`) and step 2 (`What to avoid`) in
  `app/quiz/quiz-client.tsx`:
  - five large toggle cards at the top;
  - one collapsed `Browse all 77 notes` disclosure containing the existing
    search picker, auto-opened if a saved selection contains a note outside the
    five cards;
  - families kept as a secondary row with a plain-language hint;
  - must-have stars moved into a collapsed `Advanced · must-have filters`
    disclosure, auto-opened when must-haves are already saved.
- `app/quiz/results/results-client.tsx` collapses featured members in the
  results brief, so a Citrus pick shows one `Citrus` pill instead of five notes.

**Card-to-slug mapping (Citrus is a UI group, not a new schema concept):**

| Card | Stored note slugs | Copy |
| --- | --- | --- |
| Vanilla | `vanilla` | Warm, sweet, and creamy. |
| Citrus | `bergamot`, `lemon`, `grapefruit`, `orange`, `mandarin` | Bright and tart. |
| Rose | `rose` | Soft, velvety floral. |
| Sandalwood | `sandalwood` | Creamy, dry wood. |
| Oud | `oud` | Smoky, resinous, and bold. |

**Decisions:**

- Citrus expands to real note slugs instead of adding a note-group field. The
  preferences contract stays v1, existing saved answers stay valid, and each
  citrus note still scores individually.
- Selecting a card toggles the whole group. A partially selected group (picked
  through Browse all) shows an `n/5` state; clicking the card adds the rest, and
  the single chip removes the whole group.
- Selecting a featured group in love clears those notes from avoid, and the
  reverse, matching the existing per-note mutual exclusion.
- Must-haves stay per note and per family. A must-have on a UI group would need
  new semantics, so it is deliberately not invented.
- Coverage caveat: Rose appears in 3 of 25 scents and Oud in 2, so those cards
  alone return short lists. The Floral and Oud family chips remain the way to
  broaden. This is intentional and visible, not hidden coupling.

**Verification:**

- `npm run lint` passes with no warnings.
- `npm run typecheck` passes.
- `npm test` passes: 9 files, 78 tests (69 existing + 9 new).
- `npm run build` passes: 36 pages, `/quiz` static.
- Browser pass at desktop width with a fresh storage state:
  - exactly five cards render, and the 77-note picker is collapsed by default;
  - Citrus adds five slugs and shows one `Citrus` chip; clicking the chip clears
    all five; removing Lemon through Browse all shows `4/5`, and clicking the
    card adds it back;
  - an out-of-set saved note (Iris) still renders as a chip and auto-opens both
    Browse all and the must-have picker;
  - avoiding the Oud card shows one `Remove Oud` chip and results report
    `0 families + 1 note avoided`;
  - completing the quiz with Citrus loved and Oud avoided returns 20 of 25
    eligible, top 10, and a brief with one `CITRUS` pill;
  - no console errors.
- Restarted `next dev` after the production build.

**Known issues / follow-ups:**

- The avoid step's signals are hard filters, so avoiding the Citrus card removes
  any scent that lists any citrus note. That is the intended avoid semantic.
- `/quiz` and `/match` still use separate scoring engines; unchanged by this
  entry.

---

### 2026-12-13 — One recommender: `/match` on `rules-v1`

**Goal:** Remove the divergence flagged in the previous entry. Keep the
beginner-friendly four-step UI, but run it on the canonical
`lib/recommendations/*` engine, with one preference contract, one endpoint, and
one saved-answer shape.

**Changed:**

- Rewrote `app/match/match-client.tsx` as the four-step flow, with results
  rendered in-page:
  - step 1: five everyday note cards plus families, a searchable full note list,
    and an optional must-include picker;
  - step 2: a dislike/allergy toggle with separate copy and an allergy warning;
  - step 3: occasions, season, and an advanced longevity/sillage disclosure;
  - step 4: catalog-derived budget slider, audience, opt-in strict audience, and
    a live summary of the brief.
- `app/match/page.tsx` now loads the same options as before plus note aliases and
  `priceMin`/`priceMax`, so search matches aliases such as `Vanille` and the
  budget control reflects real prices.
- Added client persistence under one key,
  `scent-match.match-preferences.v2`:
  - `lib/recommendations/storage.ts` — envelope read/write/clear, corrupt values
    removed;
  - `lib/recommendations/use-preferences.ts` — `useSyncExternalStore` hook with
    a server snapshot, a cached client snapshot, and cross-tab `storage` sync;
  - `lib/recommendations/migrate.ts` — best-effort migration from
    `scent-match.match-preferences.v1` and the old quiz key
    `scent-match.preferences.v1`; legacy quiz dislikes become soft
    `avoidNotes`, must-haves become `requiredNotes`, and old family-level
    exclusions are dropped;
  - `lib/recommendations/sanitize.ts` — reconciles a saved brief with the live
    catalog before it reaches the form.
- Hardened `POST /api/recommendations`:
  - same-origin check → 403 (requests without `Origin`, such as curl, still work);
  - 60 requests/minute per client key with `Retry-After` → 429;
  - streaming body read capped at 8 KB → 413, plus `Content-Length` pre-check;
  - `Content-Type` must be JSON → 415;
  - malformed JSON / schema failures → 400; unknown note slugs → 422.
- Removed the duplicate stack: `app/quiz/results/*`,
  `app/api/quiz/recommendations/route.ts`, `app/quiz/quiz-client.tsx`, and
  `lib/matching/*` (including `listMatchCatalog`). `lib/matching/featured-notes*`
  moved to `lib/recommendations/`.
- `/quiz` and `/quiz/*` now 307-redirect to `/match` from `next.config.ts`,
  which is more reliable than a statically rendered `redirect()` page under
  Cache Components.
- Removed Quiz links from the header, footer, and landing page.

**Decisions:**

- `requiredNotes` is its own bucket in the canonical schema, disjoint from loved,
  liked, avoided, and allergy notes. Un-starring a must-include returns it to
  the loved set when there is room; the old quiz treated must-haves as a subset
  of loved notes.
- Budget remains a hard maximum. Restored saves are only clamped down to the
  catalog ceiling, never raised to the catalog minimum.
- Allergies are hard exclusions everywhere; dislikes are a soft penalty. The
  results footer and step 2 both state that note lists can be incomplete and a
  match is never a guarantee of safety.
- Results stay on `/match`; the canonical 12-result, 20% relevance floor, and
  99% display cap are unchanged.
- Saving to `localStorage` is best-effort; if the browser blocks it, matching
  still works for the current visit.

**Verification:**

- `npm run lint`, `npm run typecheck`, `npm run test` (70/70 across ten files),
  and `npm run build` pass. The route table no longer contains `/quiz`.
- Dev-server matrix: `/quiz` and `/quiz/results` → 307 `/match`; valid POST → 200;
  allergy-only request → 200 with exclusion counts; GET → 405; `text/plain` → 415;
  malformed JSON and schema errors → 400; unknown slug → 422; cross-origin → 403;
  9 KB body → 413 (even without `Content-Length`); repeated requests → 429 with
  `Retry-After`.
- Ranking sanity check: vanilla + Warm/Sweet + warm season + ₱20,000 returns
  ranked matches with reasons and exclusion counts.
- `npm start` still refuses to serve the dynamic API without `DATABASE_URL`, by
  design; runtime checks used `next dev` with in-memory PGlite.
- Pushed as `f860dd3` to `main`; GitHub Actions run `49119047427` passed (lint,
  typecheck, test, build).

**Known issues / follow-ups:**

- A full desktop/mobile interaction pass is still recommended. The automated
  pass exercised the API and rendered HTML, not real pointer/touch interaction.
- The in-memory rate limiter is per process; a multi-instance deploy needs a
  shared store (Phase 5).
- Production Neon branch is still unmigrated/unseeded until deploy.
- The `backup-local-quiz` branch and its `lib/matching/*` engine are now
  obsolete; delete the branch once this merge is pushed and verified.

---

### 2026-12-16 — Phase 2.1 closeout: hard avoids, loss-aware migration, security

**Goal:** Close the semantic and migration gaps in the consolidated `/match`
flow before starting accounts: make avoids hard exclusions everywhere, fold
the allergy bucket into ordinary avoids, preserve legacy saves until a new save
is verified, and harden the public endpoint helpers.

**Changed:**

- `lib/recommendations/types.ts`, `input.ts`:
  - added `avoidFamilies` and `requiredFamilies`; `families` stays a soft
    loved-family signal;
  - removed `allergyNotes` from the canonical contract and removed
    `avoidedNotes` from match results;
  - raised limits to accept valid legacy saves: love 10, like 8, avoid 16
    (8 avoid + 8 allergy), required notes 5, and 5 each for loved, avoided,
    and required families;
  - notes and families are disjoint across all buckets, with duplicate
    checks per bucket.
- `lib/recommendations/score.ts`:
  - scorer is now `rules-v2`; `MAX_MATCHES` is 10;
  - hard excludes avoided notes and avoided families; requires all required
    notes and families; budget and opt-in strict audience stay hard filters;
  - removed the soft avoid dimension and penalty; a match can no longer
    contain an avoided note or family;
  - explanations include required families and budget; up to six reasons are
    shown per card.
- `lib/recommendations/migrate.ts`, `storage.ts`:
  - rewritten migration covers quiz v1, match v1, and the previous
    consolidated v2 envelope;
  - old quiz family exclusions become `avoidFamilies`, must-have families and
    notes become `requiredFamilies`/`requiredNotes`, and hard avoids win over
    contradictory loved entries;
  - `allergyNotes` from match v1/v2 are folded into `avoidNotes` without
    truncating valid selections; a one-time notice flag is set only when
    allergy notes actually moved;
  - `savePreferences` reads the written envelope back before returning true
    and removes superseded legacy keys only after that confirmation; an
    in-place v2 upgrade also keeps the old value if the write fails.
- `lib/recommendations/sanitize.ts`: reconciles the new family buckets against
  the live catalog and drops the removed allergy field.
- `app/api/recommendations/route.ts`, `lib/security/origin.ts`:
  - extracted `isSameOrigin` and `clientKey` into a pure, tested helper;
  - `X-Forwarded-Host` is no longer trusted for the origin check; a TLS proxy
    must preserve the public `Host` header;
  - unknown family slugs now return 422 alongside unknown note slugs;
    existing 8 KB streaming cap, origin check, rate limit, `no-store`, and
    `nosniff` remain.
- `app/match/match-client.tsx`:
  - removed the allergy bucket, tone, toggle, and warning;
  - step 2 is now "What to avoid" with hard-exclusion note and family
    controls;
  - step 1 adds must-include family controls and keeps required families out
    of the soft chip row;
  - summary pills, exclusion labels, empty states, and the results disclaimer
    use avoid/must-include wording and keep the manufacturer ingredient-list
    and patch-test notice;
  - a one-time notice explains that saved allergy selections moved to Avoid.
- `vitest.config.mts`, `test/stubs/server-only.ts`: alias `server-only` for
  unit tests so server helpers can be imported in Node.
- Added `lib/security/origin.test.ts`, `lib/security/rate-limit.test.ts`, and
  expanded recommendation tests for the new schema, migration shapes, failed
  writes, read-back verification, hard avoids, required families, and the
  10-result cap.
- Updated `README.md` recommender section to `rules-v2` and the new filter
  semantics.

**Decisions:**

- Avoid selections are ordinary hard taste exclusions, not an allergy or
  safety guarantee. Indexed note/family tags are curated catalog data; users
  are still told to check the manufacturer ingredient list and patch-test.
- Legacy keys are never deleted before a canonical save is confirmed by
  read-back. If storage refuses the write, the current visit still uses the
  migrated selections and the old key remains for the next attempt.
- Required families and notes are their own buckets, disjoint from loved and
  avoided entries. Un-starring returns a family or note to the soft loved set
  when there is room.
- Host-header sanitization by the deployment proxy and a shared rate limiter
  remain pre-public gates. CSP is still deferred.

**Verification:**

- `npm run lint`, `npm run typecheck`, `npm run test` (106 tests across 12
  files), and `npm run build` (33 pages) pass.
- Desktop `/match` pass: v2 save with `allergyNotes` upgraded in place, the
  notice shown once and gone after reload, and the stored shape stripped the
  old field. A clean four-step flow (Vanilla; must-include Warm/Sweet; avoid
  Oud note and Oud family; Night Out / Cool weather; ₱20,000; Unisex) returned
  10 results with `rules-v2`, excluded 14 scents with no Oud mentions, and
  showed required-family and budget reasons. The saved object used the new
  family buckets.
- Mobile 390 px pass through headless Chrome CDP: `scrollWidth` equals 390,
  the results grid is one 342 px column, 10 cards render, and the header
  reports the same exclusion counts.
- In-app browser pointer clicks repeatedly failed with
  `DOM.getNodeForLocation`; the flow was driven with real keyboard
  focus/Enter instead. The mobile pass used a headless Chrome CDP session at a
  true 390 px viewport.
- `npm audit` still reports the four moderate dev-only `drizzle-kit`
  advisories; no forced upgrade was applied.

**Known issues / follow-ups:**

- Deployment proxy must preserve `Host` (not `X-Forwarded-Host`) for the
  origin check to work behind TLS termination; verify in staging.
- The 60/min limiter is per process and the client key trusts `X-Real-IP` /
  `X-Forwarded-For`; add a shared limiter keyed by a trusted edge identity
  before public traffic.
- CSP remains deferred.
- Final copy, catalog review of the 25 scents, and scoring weight review are
  still owner decisions.

**Next:** Phase 3 accounts and saved preferences on the canonical contract.

---

### 2026-12-16 — Phase 3: Better Auth accounts and explicit saved briefs

**Goal:** Optional email accounts on the same Neon database, with one saved
brief per user stored relationally and shared from the canonical preference
contract. Anonymous matching stays stateless; nothing is written to an account
unless the user explicitly saves it.

**Changed:**

- `lib/db/schema.ts`, `drizzle/0002_lush_red_hulk.sql`: added Better Auth
  `users`, `sessions`, `accounts`, and `verifications` tables plus
  `user_preferences`, `user_note_preferences`, `user_family_preferences`, and
  `user_tag_preferences`. Child rows cascade from `user_preferences` and
  reference catalog ids; preferences are never stored as JSON blobs.
- `lib/auth-config.ts`, `lib/auth.ts`, `lib/auth-email.ts`,
  `lib/auth-client.ts`, `app/api/auth/[...all]/route.ts`:
  - Better Auth email/password with the Drizzle adapter, explicit plural
    table mapping, `scent-match` cookie prefix, `nextCookies()` last, and an
    in-memory rate limit;
  - email verification is required before sign-in
    (`requireEmailVerification`, `sendOnSignUp`, `sendOnSignIn`,
    `autoSignInAfterVerification: false`); password reset revokes all sessions;
  - duplicate sign-ups receive the same generic response and trigger an
    `onExistingUserSignUp` email instead of revealing account existence;
  - Resend REST sends auth email when configured; development logs messages
    and links to the server console and never does so in production;
  - production runtime fails fast unless `BETTER_AUTH_SECRET` (32+ chars),
    `BETTER_AUTH_URL`, `RESEND_API_KEY`, and `AUTH_EMAIL_FROM` are present;
    the production build phase is exempt from the email requirement.
- `lib/security/body.ts`: extracted the shared streaming 8 KB body reader used
  by both `/api/recommendations` and `/api/preferences`.
- `lib/preferences/account.ts`, `lib/dal/preferences.ts`,
  `app/api/preferences/route.ts`:
  - `GET` returns `401` when signed out or `{ saved, user: { email } }`;
  - `PUT` accepts the canonical `RecommendationPreferences`, validates catalog
    membership for notes/families/occasions (`422` when stale), replaces the
    whole brief transactionally, and returns `{ saved }`;
  - `DELETE` is idempotent (`{ ok: true }`);
  - every query is scoped by the session user id, never a client-supplied id;
    writes check same-origin, all responses are `no-store` and rate limited;
  - reads rebuild arrays in canonical catalog order; `preferencesEqual` compares
    briefs order-insensitively.
- `components/preference-summary.tsx`: shared `SummaryPills` used by `/match`
  and `/account`.
- `app/match/match-client.tsx`:
  - signed-out visitors see "Sign in to save" (links to `/account?next=/match`
    after best-effort local save) and matching remains unchanged;
  - signed-in users see their account status and an explicit "Save to account"
    action; a different saved brief prompts to overwrite or load the account
    brief, never auto-overwrites, and identical briefs show "Saved to account";
  - loading an account brief sanitizes against live options, recomputes
    expanded panels, mirrors to `localStorage`, returns to the quiz view, and
    reports success (including when local storage is blocked).
- `app/account/page.tsx`, `app/account/account-client.tsx`: sign-up, generic
  check-email notice, resend verification, sign-in, unverified-email handling,
  forgot/reset password with token handling and `router.replace` cleanup,
  verified notice, sign-out, and saved-brief view/load/delete with confirmation.
  `lib/account/next-path.ts` rejects off-site `next` targets and control
  characters; the page keeps `useSearchParams` behind `<Suspense>`.
- `app/layout.tsx`: added Account to the header (hidden "How it works" link on
  narrow screens so all links fit at 390 px) and footer, with wrapping footer
  links.
- `.env.example`, `lib/env.ts`: documented and accepted `AUTH_EMAIL_FROM` and
  the Better Auth variables; no values committed.
- Added tests for auth settings, `preferencesEqual`, `safeNextPath`, saved-brief
  payload parsing/fetch helpers, the PGlite DAL (canonical round-trip, two-user
  isolation, cascade delete, replacement, unknown catalog entries, empty
  brief), and the `/api/preferences` route (401/403/415/413/400/422/429/503/500,
  session-derived ownership, DELETE idempotency). `vitest.config.mts` now
  aliases `@/` to the repo root.

**Decisions:**

- Accounts are optional and never required to match. The local brief stays in
  `localStorage`; the account holds a separate explicit copy, and signing out
  does not clear local answers.
- The saved brief uses the exact canonical `RecommendationPreferences` shape;
  relational storage is an implementation detail of the DAL.
- Merge is user-driven in all cases: save from `/match` is explicit, conflicts
  prompt before overwriting, and loading from the account or `/account` is an
  explicit action that mirrors the account brief into local storage.
- Verification and reset links navigate through Better Auth routes with
  `callbackURL` / `redirectTo`; after reset the app clears the token from the
  URL and asks the user to sign in with the new password.
- Production sign-in remains disabled-by-configuration until the production DB
  is migrated and the auth environment variables are set.

**Verification:**

- `npm run lint`, `npm run typecheck`, `npm run test` (162 tests across 18
  files), and `npm run build` (35 static/dynamic entries; `/account` static,
  `/api/auth/[...all]` and `/api/preferences` dynamic) pass.
- Migration `0002` applied cleanly to the Neon `dev` branch; all Better Auth and
  saved-brief tables exist and the drizzle journal shows all three migrations.
- End-to-end dev-server pass in the in-app browser against Neon `dev`:
  sign-up returned the generic check-email notice; the logged verification
  link verified the email and redirected to `/account?verified=1&next=%2Fmatch`;
  unverified sign-in was blocked with a fresh link; sign-in redirected to
  `/match`; "Save to account" persisted, survived a reload, and showed "Saved to
  account"; an edit produced the different-brief prompt; "Load account brief
  instead" restored the saved answers; overwrite saved the edited brief and
  survived reload; `/account` showed the saved summary and "Load in Match"
  loaded it; delete confirmed and returned the empty state; sign-out kept local
  answers; forgot/reset password rejected a mismatched confirmation, accepted a
  new password, cleared the token, rejected the old password, accepted the new
  one; invalid reset tokens showed the usable error and returned to request a
  new link.
- Mobile 390 px pass through headless Chrome CDP: `/`, `/match`, and `/account`
  report `scrollWidth === 390` with no horizontal overflow; the header shows
  brand, Finder, Match, and Account; footer links wrap.
- Test accounts created during verification were deleted from the Neon `dev`
  branch; `users`, `sessions`, `accounts`, `verifications`, and
  `user_preferences` were confirmed empty afterward. No test credentials or
  secrets were written to the repo.

**Known issues / follow-ups:**

- Deploy-time work remains: migrate and seed the Neon `production` branch, set
  `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `RESEND_API_KEY`, and
  `AUTH_EMAIL_FROM`, verify the Resend sending domain, and smoke-test
  verification/reset email on the production URL before enabling sign-in.
- Better Auth's built-in rate limit is in-memory per process like the app
  limiter; move both to a shared store before public traffic (Phase 5).
- The `GET /api/preferences` read is rate limited and scoped by session but
  does not independently require `emailVerified`; normal sign-in already blocks
  unverified accounts, and the account UI treats unverified sessions as having
  no saved brief.
- No account deletion flow yet (only saved-brief deletion); decide before
  launch whether to add self-serve account deletion or document a contact path.
- The 4 moderate dev-only `drizzle-kit` advisories remain; no forced upgrade.

**Next:** Phase 4 feedback and moderation, after deploy-time migration/seed and
production auth configuration.

---

### 2026-12-18 — Phase 3.1 + 4A: account lifecycle/privacy and admin foundation

**Goal:** Close the Phase 3 account-lifecycle and privacy gaps, and build the
Phase 4A admin foundation: database-authorized overview, user management,
read-only catalog list, and fragrance create/edit form, while preserving the
anonymous `/match` contract and seed-owned catalog behavior.

**Changed:**

- `lib/db/schema.ts`, `drizzle/0003_dusty_black_queen.sql` (plus snapshot and
  journal): added `user_role` and `catalog_source` enums,
  `fragrances.catalog_source` (default `seed`), `users.role` (default `user`),
  `users.banned`, `ban_reason`, `banned_at`, and `admin_audit_log` (actor id
  with `SET NULL`, snapshotted actor email, action, entity, summary, metadata,
  timestamp, and indexes). Applied to Neon `dev`.
- `lib/auth.ts`: exposed `role` as a non-input additional user field for the
  account-page admin link only; added `databaseHooks.session.create.before` to
  reject banned accounts with `403 BANNED_USER`; enabled Better Auth
  `deleteUser` and added a transactional `beforeDelete` hook that locks active
  admins in id order, refuses to delete the last active admin (`LAST_ADMIN`),
  and deletes the user row inside the same transaction.
- `scripts/grant-admin.ts`, `package.json`: added
  `npm run grant-admin -- <email>` to promote an existing verified, unbanned
  account from the CLI, with idempotent already-admin and invalid-input
  handling; no secrets are printed or stored.
- `app/api/preferences/route.ts` and tests: every method now returns `403
  { error: "email_not_verified" }` for signed-in, unverified sessions before
  touching the DAL.
- `lib/dal/account-export.ts`, `app/api/account/export/route.ts` and tests:
  added verified-only, session-scoped JSON export with `no-store`, `nosniff`,
  attachment filename, and the `{ exportedAt, account, savedBrief }` shape;
  excludes password hashes, sessions, linked accounts, and verification data.
- `app/account/account-client.tsx`: added fetch-based Export data download with
  401/403/429/500 handling and filename parsing; added a Delete account danger
  zone requiring typed email and current password, calling
  `authClient.deleteUser`, and handling `LAST_ADMIN`, invalid password, 401, and
  429; added the Admin dashboard link when the session role is admin (display
  hint only).
- `lib/admin/` (`auth.ts`, `audit.ts`, `schema.ts`, `types.ts`, `catalog.ts`,
  `users-dal.ts`, `fragrances-dal.ts`, `http.ts`, `query.ts`, `ui.ts`,
  `format.ts`, `client.ts`): DB role re-check per request; overview and user
  queries; transactional admin user actions; catalog validation and
  transactional create/update; audit writer; shared same-origin, rate-limit,
  body-cap, Zod, and JSON helpers; pagination/filter helpers and UI/client
  utilities.
- `app/api/admin/users/[id]/route.ts`, `app/api/admin/fragrances/route.ts`,
  `app/api/admin/fragrances/[id]/route.ts`: PATCH/DELETE users and POST/PATCH
  fragrances; mutations enforce same-origin, rate limiting, JSON content type,
  32 KB body cap, Zod validation, audit rows in the same transaction, and
  catalog `revalidateTag(CATALOG_TAG, "max")`; errors use stable codes.
- `app/admin/` (`layout.tsx`, `loading.tsx`, `page.tsx`, `users/page.tsx`,
  `fragrances/page.tsx`, `fragrances/new/page.tsx`, `fragrances/[id]/page.tsx`),
  `components/admin/` (`admin-access.tsx`, `users-table.tsx`,
  `fragrance-form.tsx`), `components/admin-nav.tsx`: `noindex` admin dashboard
  with a `<Suspense>` + `connection()` request-time auth gate, overview counts
  and recent audit entries, user search/pagination/actions with confirmations,
  read-only catalog list with search/status/source filters, and a create/edit
  fragrance form (existing or new brand, note pyramid, families, occasions,
  performance presets preserving legacy labels, whole-peso price); saved-brief
  answers and secrets are never displayed.
- `lib/seed/seed-database.ts`, `lib/seed/seed-database.test.ts`: source-aware
  seeding skips non-`seed` slugs on upsert/delete, tags inserts `seed`, deletes
  only `seed` rows missing from the seed file, and returns the actual seeded
  count; tests cover admin-created rows and admin-taken slugs.
- `components/site-nav.tsx`, `app/layout.tsx`: extracted shared nav with
  `aria-current` active underline for Finder/Match/Account (including
  `/scent/*` Finder and `/admin` Account), and wrapped `usePathname()` in
  `<Suspense>` to satisfy Cache Components prerender.
- `app/match/match-client.tsx`: mobile-only account panel moved below the quiz
  form and below results actions (before the disclaimer), while desktop keeps
  the original position above the content.
- `README.md`, `.env.example`, `DEVLOG.md`: documented admin bootstrap, account
  export/deletion, admin dashboard, source-aware seeding, and updated tests,
  routes, and commands.

**Decisions:**

- Admin auth uses explicit `users.role` checked in Postgres on every page/API
  request; there is no env allowlist or seeded password. The first admin is
  bootstrapped via CLI only, after email verification. An active admin is
  `role = 'admin'` AND `banned = false` AND `emailVerified = true`.
- Last-active-admin invariants lock active-admin rows in id order before the
  target row (`FOR UPDATE`) so concurrent demote/ban/delete/self-delete cannot
  remove the final active admin. The admin API forbids self-ban and
  self-delete; self-demote requires another active admin. Self-serve deletion
  runs inside Better Auth's `beforeDelete` transaction and owns the row delete.
- Banned accounts lose existing sessions when banned and are blocked from
  creating new sessions by the Better Auth hook; the full Better Auth admin
  plugin is not used.
- Seed rows default to `catalog_source = 'seed'`. Any admin create or edit
  writes `catalog_source = 'admin'`, so `db:seed` never overwrites or deletes
  admin-owned rows. Note/family/tag references are limited to existing catalog
  vocabularies; brand creation is inline and transactional.
- Account export is verified-user-only, session-scoped, no-store, and minimal;
  saved-brief content is returned only to its owner. Export and deletion never
  expose password hashes, sessions, tokens, or admin audit data.
- Under Cache Components, a root-layout client component reading `usePathname()`
  needs its own `<Suspense>` boundary; the fallback renders inactive nav links
  and hydrates the active underline.
- Mobile `/match` keeps the account panel out of the initial quiz viewport by
  placing it after the quiz form/results actions; desktop order is unchanged.

**Verification:**

- `npm run lint` — pass (0 errors, 0 warnings).
- `npm run typecheck` — pass.
- `npm run test` — 217 tests across 24 files pass, including new Better Auth
  hook tests (ban sign-in block/restore, wrong password, self-delete cascade,
  last-active-admin guard, inactive-admin counting), admin DAL/schema/route
  tests, account export DAL/route tests, verified-email preference tests, and
  source-aware seeding tests.
- `npm run build` — pass; `/admin` routes build as partial dynamic shells and
  all API routes are dynamic.
- Manual dev-server pass in the in-app browser against Neon `dev`:
  `npm run grant-admin` promoted a verified account and reported idempotency;
  `/admin` overview, users, catalog list/search/filter/pagination, fragrance
  create with inline brand, edit to archived, and user ban/unban/promote/demote/
  delete all worked; last-active-admin self-delete was blocked with the friendly
  `LAST_ADMIN` message; a normal verified user saw the admin-denied page and
  could export `{ exportedAt, account, savedBrief }` with `no-store`, attachment,
  and no sensitive keys; self-serve deletion rejected a wrong password, then
  deleted the account and its saved brief, cleared the session, and returned to
  the sign-in form.
- Mobile 390 px headless Chrome CDP pass on `/match`: one visible account panel
  (`scrollWidth === 390`, no horizontal overflow); quiz panel measured at y=1751
  below the submit button/form ending at 1702/1727; results panel at y=5001
  above the disclaimer at y=5168; desktop panel stayed above the form
  (y=398 vs form y=677).
- Smoke-test accounts, saved brief, admin fragrance (id 76), brand, and audit
  rows were deleted from Neon `dev`; final counts restored to 0
  users/sessions/accounts/preferences/audit, 25 seed fragrances (0 admin),
  21 brands, and 4 migrations.

**Known issues / follow-ups:**

- Production migration/seed (`0003`), production auth env/domain verification,
  Resend smoke test, proxy Host verification, distributed rate limiter, CSP,
  privacy/terms pages, and other launch blockers remain before public traffic.
- Phase 4 feedback/submission moderation queue and feedback-aware ranking are not
  implemented yet; admin currently covers overview, users, and catalog
  create/edit.
- Better Auth and app rate limiters remain in-memory per process.
- Future deletion policy for feedback/submission foreign keys should be decided
  with Phase 4; current user/preferences rows cascade.

**Next:** Phase 4B feedback and moderation, plus deploy-time production
migration/seed and auth configuration, when ready to launch.

---

### 2026-12-20 — Phase 4B: feedback, feedback-aware ranking, and fragrance suggestions

**Goal:** Let verified signed-in members keep personal fragrance feedback and
suggest missing fragrances, apply that feedback to their own `/match` results
without changing anonymous matching, and give admins a moderation queue that
feeds a prefilled catalog form.

**Changed:**

- `lib/db/schema.ts`, `drizzle/0004_third_radioactive_man.sql` (plus snapshot
  and journal): added `fragrance_feedback_sentiment` enum (`love`/`like`/
  `dislike`) and `user_fragrance_feedback` (composite PK `(user_id,
  fragrance_id)`, booleans `wishlist`/`tried`/`owned`, nullable sentiment,
  timestamps, check requiring at least one signal, `fragrance_id` index,
  cascades on user/fragrance delete). Extended `fragrance_submissions` with
  nullable `user_id` (cascade), `reviewed_by_user_id` (`SET NULL`),
  `reviewed_at`, `review_note`, `updated_at`, and a `user_id` index; retained
  legacy `contact_email`. Applied to Neon `dev`.
- `lib/feedback/types.ts`, `lib/feedback/client.ts`, `lib/submissions/types.ts`,
  `lib/submissions/client.ts`: shared Zod contracts/limits and browser fetch
  helpers for feedback and suggestions.
- `lib/security/account-api.ts`: shared verified-session guard (`401
  unauthorized`, `403 email_not_verified`, `503 auth_unavailable`), same-origin
  write check (`403 forbidden_origin`), 60/min client rate limit, JSON content
  type (`415`), body cap (`413`), JSON parse (`400 invalid_json`), and
  `no-store`/`nosniff` JSON responses.
- `lib/dal/feedback.ts`, `app/api/feedback/route.ts`,
  `app/api/feedback/[slug]/route.ts`: session-scoped feedback read/upsert/delete
  for published fragrances only; malformed/unknown/unpublished slugs return
  `404 fragrance_not_found`; strict 2 KB body cap and Zod input; clearing every
  signal deletes the row.
- `lib/recommendations/score.ts`, `lib/recommendations/types.ts`,
  `app/api/recommendations/route.ts`: optional `feedback-v1` ranking layer
  (wishlist `+4` exempt from tried/owned penalty, tried/owned `−8` once when not
  wishlisted, dislike `−10`, love/like recorded only) applied before cap, 20%
  floor, sort, and 10-result slice. Base `algorithmVersion` stays `rules-v2`;
  responses add `feedbackApplied`/`feedbackAdjustmentVersion` only when feedback
  was applied. The route resolves verified-session feedback and falls back to
  unchanged anonymous results for signed-out, unverified, or failed lookups.
- `components/feedback-controls.tsx`, `components/feedback-panel.tsx`,
  `app/scent/[id]/page.tsx`, `app/match/match-client.tsx`,
  `app/account/account-client.tsx`: full detail-page controls, compact `/match`
  result-card controls that refetch/re-rank immediately with "feedback applied"
  and error notices, and an account "Your feedback" summary; signed-out and
  unverified users see sign-in or verification prompts.
- `lib/dal/submissions.ts`, `app/api/submissions/route.ts`, `app/submit/page.tsx`,
  `app/submit/submit-client.tsx`, entry links in `app/finder/finder-client.tsx`
  and `app/account/account-client.tsx`: verified-member suggestion intake
  (name, brand, optional notes/context up to 1,000 chars, confirmation
  checkbox), own-suggestions list with statuses, case-insensitive duplicate
  pending protection, and a five-pending-per-account cap (`409
  duplicate_pending`/`pending_limit`).
- `lib/admin/submissions-dal.ts`, `lib/admin/schema.ts`, `lib/admin/types.ts`,
  `app/api/admin/submissions/[id]/route.ts`, `app/admin/submissions/page.tsx`,
  `components/admin/submissions-table.tsx`, `components/admin-nav.tsx`,
  `app/admin/page.tsx`: admin suggestion queue with pending/approved/rejected/
  all tabs and counts, search, pagination, submitter email/name (legacy rows
  show "Deleted account"), approve/reject with optional 500-character review
  note, transactional row lock and `submission.approve`/`submission.reject`
  audit rows, `409 already_reviewed`, overview pending count, and nav link.
- `app/admin/fragrances/new/page.tsx`, `components/admin/fragrance-form.tsx`:
  `?submission=<id>` prefill for name/brand/slug with suggestion notes/context
  shown as reference; description is not auto-filled.
- `lib/dal/account-export.ts`: export now includes `feedback` and the user's own
  `submissions` (no admin review notes); deletion copy updated for feedback and
  suggestions.
- Tests: new `lib/dal/feedback.test.ts`, `lib/dal/submissions.test.ts`,
  `lib/admin/submissions-dal.test.ts`, `app/api/feedback/routes.test.ts`,
  `app/api/submissions/routes.test.ts`, `app/api/admin/submissions-routes.test.ts`,
  `app/api/recommendations/route.test.ts`; updated
  `lib/recommendations/score.test.ts`, `lib/dal/account-export.test.ts`, and
  `app/api/account/export/route.test.ts`.
- `README.md`, `DEVLOG.md`: documented feedback/suggestion APIs, ranking
  adjustments, admin moderation, prefill flow, and launch blockers.

**Decisions:**

- Feedback and suggestions require a verified signed-in account; ownership is
  derived only from the session, and anonymous matching stays stateless and
  unchanged.
- `feedback-v1` is an optional layer over `rules-v2`: love/like are stored and
  exported but do not change scores in v1; wishlist exempts tried/owned;
  dislike stacks; adjustments occur before the 99% cap and 20% floor. Response
  metadata appears only when a non-empty feedback map was applied; invalid,
  unverified, or failed lookups silently fall back to anonymous results.
- Suggestions are never published automatically. Admin approval only changes
  moderation status and audits it; catalog creation remains a separate curated
  action via the prefilled admin form, preserving Postgres-first admin-owned
  catalog rows and seed safety.
- Deleting a submitter cascades their suggestions; deleting a reviewer sets
  `reviewed_by_user_id` null while the audit row's actor email snapshot stays
  readable. Deleting a user or fragrance cascades feedback.
- Feedback write bodies cap at 2 KB and submission bodies at 8 KB; both routes
  share the existing 60/min in-memory client rate limiter.

**Verification:**

- `npm run lint` — pass (0 errors, 0 warnings after removing an unused test
  import).
- `npm run typecheck` — pass.
- `npm run test` — 273 tests across 31 files pass, including feedback ranking,
  feedback/submissions DAL and routes, admin submissions DAL/routes,
  recommendations personalization/fallback, and updated account export tests.
- `npm run db:migrate` — applied `0004` to Neon `dev`; verified tables/columns
  and 5 migrations, 0 users, 25 fragrances.
- `npm run build` — pass; `/submit`, `/admin/submissions`, `/api/feedback*`,
  `/api/submissions`, `/api/admin/submissions/[id]` build as expected.
- Manual dev-server pass in the in-app browser against Neon `dev`: verified
  account saved wishlist/love on Oud Wood from `/scent/tom-ford-oud-wood`,
  appeared in `/account` "Your feedback"; `/submit` created a pending
  suggestion, rejected a case-insensitive duplicate with the friendly 409
  message, and listed it; `/match` compact dislike on Shalimar refetched,
  showed "FEEDBACK APPLIED", and moved it out of the top results; admin
  submissions listed the pending suggestion, "Create fragrance" opened
  `/admin/fragrances/new?submission=1` prefilled with name/brand/slug and
  notes/context reference; approve with note updated counts/status and wrote a
  `submission.approve` audit row; reject on a second suggestion updated counts
  and wrote `submission.reject`; `/admin` overview showed the pending count and
  recent audit entries.
- Mobile 390 px headless Chrome pass: `/scent/tom-ford-oud-wood` feedback panel
  visible with sign-in prompt and no horizontal overflow; `/submit` sign-in gate
  renders with no overflow; `/match` results render 10 cards with no overflow
  and signed-out users see the sign-in prompt instead of feedback controls.
- Smoke-test account, feedback, suggestions, and audit rows were removed from
  Neon `dev`; final counts restored to 0 users/sessions/accounts/feedback/
  submissions/audit, 25 seed fragrances, 21 brands, 5 migrations.

**Known issues / follow-ups:**

- Production migrate/seed through `0004`, production auth/Resend env and domain
  verification, production proxy Host verification, distributed rate limiter,
  CSP/nonce, privacy/terms pages (including a submission contribution license),
  and a real Resend delivery smoke test remain launch blockers.
- The admin audit log still has no dedicated viewer beyond the overview's latest
  ten entries.
- Approval does not create or publish a catalog fragrance; admins must curate
  and save the prefilled form.
- Better Auth and app rate limiters remain in-memory per process.

**Next:** Phase 5 hardening and production launch prep: production migrate/seed
through `0004`, auth/Resend/domain setup, Host verification, shared rate
limiter, CSP, privacy/terms pages, and end-to-end smoke tests.

---

### 2026-12-21 — Manual admin-dashboard test accounts on Neon `dev`

**Goal:** Let the project owner personally test the admin dashboard before
launch hardening continues.

**Changed:**

- No source-code changes in this entry. The dev server was run against Neon
  `dev` so the owner could create their own accounts through `/account`.
- Two accounts were created by the owner and email-verified through the local
  dev verification flow:
  - one owner account promoted to `role = 'admin'` with
    `npm run grant-admin -- <email>`, kept for testing `/admin`;
  - one normal test account kept at `role = 'user'` to confirm admin routes
    remain blocked for non-admins.
- Account emails and passwords are intentionally omitted from the repo.
- Both accounts are intentionally left in Neon `dev` for continued interactive
  testing; remove them from Neon `dev` or `/admin/users` when testing ends.

**Decisions:**

- Keep manual test accounts on the `dev` branch only; production remains
  unmigrated and unseeded.
- Do not commit credentials or personal emails to documentation.

**Verification:**

- Owner admin account: `email_verified = true`, `role = 'admin'`,
  `banned = false`; appears able to reach `/admin`.
- Normal test account: `email_verified = true`, `role = 'user'`,
  `banned = false`; stays non-admin.
- `git status` clean before this documentation update; Phase 4B commit
  `1d332d9` already pushed to `origin/main`.

**Known issues / follow-ups:**

- Remove the two manual-test accounts from Neon `dev` once owner testing is
  done, before migrating/seeding `production`.
- Production launch blockers from Phase 4B/Phase 5 remain unchanged.

**Next:** Owner continues manual dashboard testing; then clean up dev test
accounts and proceed with Phase 5 production hardening.

---

## 11. Immediate next tasks

Phase 1 is complete on the Neon `dev` branch. Remaining follow-through:

1. Review the 25 scents, note pyramids, and indicative prices; decide whether to
   add `sizeMl` to the schema and seed.
2. Seed the `production` branch at deploy time (pooled URL in the host's env,
   direct URL for `db:migrate`) and verify the live catalog.
3. Run `npm audit` and triage the four moderate dev-only advisories.
4. Decide whether to keep the Neon MCP server / account-wide key installed by
   `neon init`, or revoke it if MCP is not used.
5. Run the mobile pass (phone via the LAN URL or a Playwright 375 px test).

Definition of done for Phase 1 (met locally):

- Catalog data comes from Postgres.
- Finder filters and detail pages read narrow DTOs, never raw rows.
- No database secret reaches the client bundle.
- Lint, typecheck, tests, and build pass.

Phase 2 follow-through:

1. Review the `/match` copy, scoring weights, and the 20%/99% display choices
   with the owner before recommending anything publicly.
2. Browser pass on `/match` is done at desktop and 390 px (Phase 2.1 entry);
   repeat after major copy or layout changes.
3. Delete the obsolete `backup-local-quiz` branch and the personal
   `dev-skurgee-phase2` branch once the shared `dev` branch is confirmed healthy.
4. At deploy time, migrate and seed the Neon `production` branch, then verify
   the live catalog and `/api/recommendations`.
5. Before public traffic: confirm the deployment proxy preserves `Host`, add a
   shared rate-limit store keyed by a trusted edge identity, and add a
   nonce-based CSP (Phase 5).

Phase 3 (accounts and saved preferences) is complete on Neon `dev`:

1. Better Auth tables and saved-brief tables are in migration `0002` and applied
   to `dev`; anonymous matching remains stateless.
2. Saved briefs use the canonical contract, are written only behind an explicit
   "Save to account" action, and every query is scoped by the session user id.
3. `/account` and the `/match` account panel are verified end-to-end at desktop
   and 390 px.

Phase 3 deploy follow-through:

1. Migrate and seed the Neon `production` branch (schema `0004`), then set
   `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (the production origin),
   `RESEND_API_KEY`, and `AUTH_EMAIL_FROM` in the host's environment.
2. Verify the Resend sending domain and smoke-test verification and
   password-reset delivery on the production URL before enabling sign-in.
3. Confirm the production proxy preserves `Host` for the same-origin checks.
4. After a production account verifies its email, bootstrap the first admin with
   `npm run grant-admin -- person@example.com` and smoke-test `/admin`, account
   export, and account deletion.
5. Move the app and Better Auth rate limiters to a shared store in Phase 5;
   keep CSP and the security headers work on the Phase 5 list.

Phase 3.1 + 4A (account lifecycle and admin foundation) is complete on Neon
`dev`:

1. `/api/preferences` requires a verified session email on every method;
   `/account` supports verified JSON export and password-confirmed self-serve
   deletion; ban and delete hooks are covered by runtime tests.
2. `/admin` provides DB-authorized overview, user management, read-only catalog
   list, and create/edit forms; admin mutations are same-origin, rate limited,
   audited, and catalog writes revalidate the `catalog` tag.
3. `db:seed` skips admin-owned rows (`catalog_source = 'admin'`), and `/match`
   mobile places the account panel below the form/results while desktop order
   is unchanged.
4. At deploy time, migrate `0003`, bootstrap the first admin via `grant-admin`,
   and smoke-test admin/export/delete flows on the production URL.

Phase 4B (feedback and fragrance suggestions) is complete on Neon `dev`:

1. Migration `0004` adds `user_fragrance_feedback` and extends
   `fragrance_submissions`; Neon `dev` is migrated through `0004` and cleaned
   back to the 25 seed fragrances.
2. Verified members can set wishlist/tried/owned/love/like/dislike from
   `/scent/[slug]`, compact `/match` cards, and see a summary on `/account`;
   `/match` refetches recommendations immediately and shows `feedback-v1`
   applied only when signed in with feedback.
3. Verified members can suggest fragrances at `/submit`; admins review them at
   `/admin/submissions` with approve/reject plus optional review note, audit
   rows, and a prefilled `Create fragrance` link.
4. Before launch: migrate/seed production through `0004`, add a submission
   contribution license to Terms/privacy pages, and smoke-test Resend plus the
   production proxy Host check.

---

## 12. Environment variables (names only)

```text
DATABASE_URL                # pooled Neon URL used by the app
DATABASE_URL_UNPOOLED       # direct Neon URL written by the CLI; used by migrations
DIRECT_DATABASE_URL         # alternative direct URL name
BETTER_AUTH_SECRET          # 32+ chars; server-only
BETTER_AUTH_URL             # public production origin
RESEND_API_KEY              # server-only email sender (Resend REST)
AUTH_EMAIL_FROM             # verified Resend sender, e.g. "Scent Match <auth@domain>"
UPSTASH_REDIS_REST_URL      # rate limiting, later
UPSTASH_REDIS_REST_TOKEN
TURNSTILE_SECRET_KEY        # optional, later
NEXT_PUBLIC_TURNSTILE_SITE_KEY
```

Never commit values. `.env*` is git-ignored; only `.env.example` (names, no secrets) is tracked. Admin role is not an environment variable: it is stored on `users.role` and bootstrapped with `npm run grant-admin -- <email>`.

---

## 13. Commands

```bash
npm run dev
npm run lint
npm run typecheck
npm run test
npm run build
npm start

npm run db:generate   # new migration from lib/db/schema.ts
npm run db:migrate    # apply migrations (DIRECT_DATABASE_URL, else DATABASE_URL)
npm run db:seed       # migrate + seed; uses PGlite when no URL is set
npm run db:studio     # Drizzle Studio
npm run grant-admin -- person@example.com  # promote a verified account to admin
```

Before any implementation, read `AGENTS.md` and the relevant files under `node_modules/next/dist/docs/`.

---

## 14. Open questions

- Which email provider for Better Auth verification?
- Which Neon region should production use? (Resolved: Singapore.)
- Do we want a separate staging branch per pull request?
- Should unknown `/scent/[id]` return a true 404 status, or is a `noindex` 200 acceptable?
- Phase 3: when a signed-in user has both local quiz answers and saved
  preferences, which wins, and do we merge or prompt?
- Revisit the 20% relevance floor and 99% cap once real feedback data exists.
- Audience is resolved for now: soft by default, with an explicit strict toggle
  that keeps unisex.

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
