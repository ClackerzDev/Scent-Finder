# Scent Match

Scent Match helps people discover perfumes that match their taste without
blind-buying: notes they love or avoid, occasions, seasons, performance, and
budget.

This repository is currently a **prototype**. The landing page, client-side
finder, and scent detail route work against hardcoded data. The database,
recommendation engine, and accounts are planned in `DEVLOG.md`, which is the
project's working memory and handoff document.

## Stack

- Next.js 16 (App Router, Cache Components)
- React 19, TypeScript (strict)
- Tailwind CSS 4
- Zod for environment/input validation
- Archivo variable font (self-hosted, SIL OFL)
- Vitest for unit tests

## Scripts

```bash
npm run dev        # start the dev server
npm run build      # production build
npm start          # serve the production build
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run test       # Vitest
```

## Environment

Copy `.env.example` to `.env.local`. No variables are required until Phase 1;
`lib/env.ts` validates them at startup and fails fast on invalid values.

## Docs

- `DEVLOG.md` — architecture, decisions, roadmap, change log, and handoff
- `AGENTS.md` — Next.js 16 agent rules; read bundled docs before coding
