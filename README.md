# Scent Match

Scent Match helps people discover perfumes that match their taste without
blind-buying: notes they love or avoid, occasions, seasons, performance, and
budget.

The catalog now lives in Postgres. A curated seed of 25 fragrances powers the
finder and detail pages through a server-only data access layer. One recommender
sits on top of it: a four-step preference flow at `/match`. Optional email
accounts can save one brief, keep personal fragrance feedback (wishlist, tried,
owned, and love/like/dislike), suggest missing fragrances, export their data, or
delete their account; matching itself stays anonymous and stateless unless a
verified session with feedback is present. A database-authorized admin
dashboard at `/admin` manages users, the catalog, and fragrance suggestions.
See `DEVLOG.md` for the project's working memory and handoff notes.

## Stack

- Next.js 16 (App Router, Cache Components)
- React 19, TypeScript (strict)
- Tailwind CSS 4
- Neon Postgres (production) or embedded PGlite (local) via `postgres-js` +
  Drizzle ORM
- Better Auth 1.7 (email/password, Drizzle adapter, email verification)
- Resend REST API for auth email (development logs links to the server console)
- Zod for environment, seed, and input validation
- Archivo variable font (self-hosted, SIL OFL)
- Vitest for unit and database tests

## Scripts

```bash
npm run dev         # start the dev server
npm run build       # production build
npm start           # serve the production build
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm run test        # Vitest
npm run db:generate # generate a Drizzle migration from lib/db/schema.ts
npm run db:migrate  # apply migrations to DIRECT_DATABASE_URL (or DATABASE_URL)
npm run db:seed     # migrate + seed the same database
npm run db:studio   # open Drizzle Studio against the configured database
npm run grant-admin -- <email> # promote a verified account to admin
```

## Environment

Copy `.env.example` to `.env.local`.

- With no `DATABASE_URL`, the app runs an **in-memory PGlite** database, applies
  the same migrations, and seeds the catalog on first use. No setup is needed
  for local development or tests.
- With `DATABASE_URL`, the app connects to that Postgres (Neon pooler) using
  `postgres-js`.
- `DIRECT_DATABASE_URL` is the non-pooled Neon URL used by `db:migrate` and
  `db:seed`; when absent they fall back to `DATABASE_URL_UNPOOLED` (the name the
  Neon CLI writes), then `DATABASE_URL`.

Production requires `DATABASE_URL`. `lib/env.ts` validates values at startup and
fails fast on invalid input.

Auth settings (`lib/auth-config.ts`) are also validated at runtime:

- `BETTER_AUTH_URL` — public origin of the app (for example
  `https://scent-match.example`); also used as the only trusted auth origin.
- `BETTER_AUTH_SECRET` — at least 32 characters; generate with
  `openssl rand -base64 32`.
- `RESEND_API_KEY` and `AUTH_EMAIL_FROM` — Resend key and sender address for
  verification and password-reset email.

Production runtime requires all four values. The production build phase is
exempt from the email requirement so CI can prerender without secrets. Local
development falls back to `http://localhost:3000` and a development-only secret,
and logs verification and reset links to the server console instead of sending
email. Never reuse the development secret or share real values.

Admin access is not controlled by an environment allowlist or a seeded
password. It lives in Postgres on `users.role`. After an account verifies its
email, promote it once from the command line with
`npm run grant-admin -- person@example.com`; later promotions, demotions, bans,
and deletions happen in `/admin/users`.

### Neon CLI setup

The repo is linked to Neon project `young-mud-65196222`; `.neon` holds the local
project/branch context and is git-ignored. Local development uses the `dev`
branch, whose pooled and unpooled URLs the Neon CLI writes to `.env.local` as
`DATABASE_URL` and `DATABASE_URL_UNPOOLED`.

```bash
neon login                  # once per machine
neon checkout dev           # pin the dev branch
neon env pull               # refresh .env.local after branch changes
npm run db:migrate          # apply migrations to the dev branch
npm run db:seed             # migrate + upsert the curated catalog
```

`db:migrate` and `db:seed` load `.env.local` through `@next/env`. The default
`production` branch is intentionally left unmigrated until deploy time.

## Recommender

One front end, one engine:

| Route | UI | API | Engine |
| --- | --- | --- | --- |
| `/match` | Four steps: love, avoid, occasion/season, budget/audience | `POST /api/recommendations` | `lib/recommendations/*` |

`/quiz` and `/quiz/*` now redirect to `/match` (307). `/finder` remains the
catalog browser.

The flow is anonymous and stateless: preferences live under one versioned
`localStorage` key, are validated again on the server, and are never logged.
Loved notes and families shape the ranking. Avoided notes and families are hard
exclusions; must-include notes and families, budget, and (opt-in) strict
audience are hard requirements. The scorer is `rules-v2`. Every result explains
itself, and shortlists are capped at ten results with a 20% relevance floor.
Filters use the curated note and family tags on this site, not a manufacturer
ingredient list, so a match is never a guarantee of safety.

## Accounts and saved briefs

Accounts are optional and used only to keep one saved brief across browsers.

- `/account` handles sign-up, email verification, sign-in, sign-out, password
  reset, saved-brief view/load/delete, a "Your feedback" summary, a link to
  suggest fragrances, JSON account export, and permanent account deletion.
  Sign-up returns a generic "check your inbox" response; verification and reset
  links are emailed through Resend in production.
- Signed-in users save explicitly from `/match` ("Save to account"). If the
  account already has a different brief, the UI asks before overwriting and
  offers to load the account brief instead. Loading a brief mirrors it to
  `localStorage`, and deleting it requires confirmation.
- `GET`/`PUT`/`DELETE /api/preferences` read, replace, and delete the signed-in
  user's brief. Every request resolves the user from the Better Auth session
  cookie; a browser-supplied user id is never trusted. Signed-out requests get
  `401`, and sessions without a verified email get `403`
  `{ "error": "email_not_verified" }`. `PUT` reuses the canonical
  `RecommendationPreferences` schema, rejects unknown catalog
  notes/families/occasions with `422`, caps bodies at 8 KB, and checks
  same-origin on writes.
- `GET /api/account/export` is a verified-user, session-scoped download with
  `Content-Disposition: attachment`, `Cache-Control: no-store`, and `nosniff`.
  It returns `{ exportedAt, account, savedBrief, feedback, submissions }` and
  never includes password hashes, sessions, linked accounts, verification
  tokens, or admin review notes.
- Account deletion on `/account` requires typing the account email and entering
  the current password via Better Auth's `deleteUser`. Sessions, linked
  credentials, the saved brief, fragrance feedback, and the user's suggestions
  cascade from the user row; the last active admin cannot be deleted.
- Saved briefs are stored relationally in `user_preferences`,
  `user_note_preferences`, `user_family_preferences`, and `user_tag_preferences`
  (migration `drizzle/0002_lush_red_hulk.sql`) and reconstructed in the same
  canonical shape used by `/match` and `/api/recommendations`.
- Auth secrets are server-only; the browser talks to `/api/auth/*` through
  `lib/auth-client.ts`. Anonymous matching remains stateless and never touches
  the account or saved-brief tables.

## Feedback and fragrance suggestions

Feedback and suggestions require a signed-in account with a verified email.
Signed-out visitors get a sign-in prompt; unverified sessions get a verification
prompt. Ownership always comes from the Better Auth session, never from a
request body or query parameter.

- Fragrance feedback is one row per `(user, fragrance)` in
  `user_fragrance_feedback` with `wishlist`, `tried`, `owned`, and an optional
  `love | like | dislike` sentiment. A database check requires at least one
  signal; clearing every signal deletes the row. Rows cascade when the account
  or fragrance is deleted.
- `GET /api/feedback` lists the signed-in user's feedback. `PUT
  /api/feedback/[slug]` upserts feedback for a published fragrance and `DELETE
  /api/feedback/[slug]` removes it. Routes enforce same-origin on writes, the
  shared 60 requests/minute client rate limit, a 2 KB body cap, JSON content
  type, and a strict Zod shape; malformed or unknown slugs return `404
  fragrance_not_found`.
- UI: `/scent/[slug]` has the full feedback panel, `/match` result cards have
  compact controls that refetch recommendations immediately after a change, and
  `/account` shows a "Your feedback" summary.
- Feedback-aware ranking (`feedback-v1`) applies only to verified signed-in
  users whose feedback map is non-empty: wishlist `+4` (and exempt from the
  tried/owned penalty), tried or owned `−8` once when not wishlisted, dislike
  `−10`; love and like are recorded but do not change the score in v1.
  Adjustments happen before the 99% cap, 20% relevance floor, sort, and
  10-result slice. `algorithmVersion` stays `rules-v2`; responses add
  `feedbackApplied: true` and `feedbackAdjustmentVersion: "feedback-v1"` only
  when feedback was applied. Anonymous, unverified, or feedback-lookup-failure
  requests fall back to the unchanged anonymous response.
- `/submit` lets verified members suggest a missing fragrance (name, brand,
  optional notes/context, up to 1,000 characters) and shows their own
  suggestions with status. `GET /api/submissions` lists their own rows; `POST
  /api/submissions` creates a pending row after the same origin/rate-limit/8 KB
  body-cap/JSON guards and a confirmation checkbox. Duplicate pending
  suggestions for the same name and brand (case-insensitive, per user) and more
  than five pending suggestions per account return `409`
  (`duplicate_pending` / `pending_limit`). Suggestions are never published
  automatically; an admin curates structured catalog fields separately.
- The account export includes the user's own feedback and suggestions without
  admin review notes; deleting the account removes them.

## Admin dashboard

`/admin` is a `noindex` admin area for verified, unbanned users whose database
`role` is `admin`. Every admin page and API request re-reads the session user
and `users.role` from Postgres; a session cookie or client-supplied role is never
trusted.

- `/admin` — overview counts, newest accounts, and recent audit entries.
- `/admin/users` — searchable, paginated account list with promote, demote, ban,
  unban, and delete actions. Saved-brief answers are never selected or shown.
- `/admin/fragrances` — paginated read-only catalog list with search, status
  (`published`, `draft`, `archived`), and source (`seed`, `admin`) filters.
- `/admin/fragrances/new` and `/admin/fragrances/[id]` — create/edit form for
  identity, pricing, status, season, performance presets, pyramid notes,
  families, occasions, and brand selection. Notes, families, and occasions use
  existing catalog vocabularies; brands can be selected or created inline.
  `/admin/fragrances/new?submission=<id>` prefills name, brand, and slug from a
  suggestion and shows its notes/context as a reference without auto-filling
  the description.
- `/admin/submissions` — suggestion queue with pending/approved/rejected/all
  tabs and counts, search, and pagination. Each item shows the submitter's email
  and name (or "Deleted account" for legacy rows), optional notes/context, and
  any review note. `PATCH /api/admin/submissions/[id]` approves or rejects a
  pending suggestion with an optional 500-character review note, locks the row
  in a transaction, writes a `submission.approve` or `submission.reject` audit
  row, and returns `409 already_reviewed` if another admin already decided it.
  The "Create fragrance" link opens the prefilled admin form; approval alone
  never publishes a catalog row.
- Admin mutations enforce same-origin checks, rate limits, body caps, and Zod
  validation, write an `admin_audit_log` row in the same transaction, and never
  log credentials or saved-brief contents. An active admin is verified,
  unbanned, and `role = 'admin'`. The last active admin cannot be banned,
  demoted, or deleted; admins cannot ban or delete themselves through the admin
  API, and self-serve deletion enforces the same last-admin rule.
- Banning ends the target's existing sessions immediately, and the Better Auth
  session hook blocks new sessions for banned accounts. Admins are bootstrapped
  only from the CLI (`npm run grant-admin -- person@example.com`).

## Catalog data

- `data/seed/catalog.ts` — 25 curated fragrances, brands, notes, layered
  pyramids, occasions, and note-family profiles.
- `lib/seed/schema.ts` — Zod schemas and referential checks; the seeder refuses
  to write an inconsistent catalog.
- `lib/db/schema.ts` — Drizzle schema and the source of truth for migrations.
- `drizzle/` — checked-in SQL migrations.
- Seeding is source-aware: `lib/seed/seed-database.ts` only updates and deletes
  fragrances whose `catalog_source` is `seed`. Admin-created or admin-edited
  rows are `admin`-owned and are skipped even when they share a seed slug.

Prices are indicative Philippine retail estimates for the listed bottle, dated
`2026-12-12`. They are **not quotes** and will drift; check the retailer before
buying. Note pyramids are summaries of public fragrance information and may not
match every batch or concentration. Fragrance data may be incomplete; allergies
can be triggered by ingredients not listed. Always check the manufacturer's
ingredient list and patch-test before wearing.

## Docs

- `DEVLOG.md` — architecture, decisions, roadmap, change log, and handoff
- `AGENTS.md` — Next.js 16 agent rules; read bundled docs before coding
