# Documentation

Orientation for anyone (human or agent) touching this repo. Read in this order, or jump
straight to the task at hand.

| Doc | Read it when |
| --- | --- |
| [`../AGENTS.md`](../AGENTS.md) | First — commands, environment, invariants (under 100 lines) |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | You need to know how a request flows, or why the app is shaped this way |
| [`CODEMAP.md`](./CODEMAP.md) | You know *what* to change and need the exact file |
| [`ADDING-A-FEATURE.md`](./ADDING-A-FEATURE.md) | You are adding or changing behaviour, with a checklist and anti-patterns |
| [`TESTING.md`](./TESTING.md) | You need to prove a change works: functional, E2E, smoke, visual |
| [`DEBUGGING.md`](./DEBUGGING.md) | Something is broken: WSL toolchain, VS Code attach, DB, common errors |
| [`DEPLOYMENT.md`](./DEPLOYMENT.md) | You are shipping it: the Postgres/Neon setup and the Vercel runbook |
| [`../README.md`](../README.md) | You need the product rules and the user-facing promise |

## The two-minute tour

```
src/app/          Server Components per route: (auth) login/signup, (app) signed-in shell
src/server/       Services: auth, access, parties, polls, draw, calendar, db, errors, rate-limit
src/server/actions/  Every mutation, one Server Action per operation
src/lib/          Pure logic: enums, zod schemas, dates, calendar grid, ActionState
src/components/   UI primitives (ui.tsx) + nav + a few client forms
prisma/           schema, Postgres migrations, seed
test/             Vitest: services, database spec and pure logic against throwaway Postgres databases
e2e/              Playwright: full user flows at a 390×844 mobile viewport
scripts/          smoke.mjs (boot a seeded server, walk the screens) + debug.mjs (CLI breakpoints)
docs/             this folder
.dev/             gitignored local tooling (WSL wrapper, screenshots) — not product source
```

A request reads through `app/ → server/ → Prisma`; a form submit writes through
`app/ → server/actions/ → server/ → Prisma`, then revalidates and redirects. There are no
API routes, no middleware, and no client-side data fetching. That single shape is why the
codebase stays small — keep it.

## Glossary

| Term | Meaning here |
| --- | --- |
| Party | The event being organised; invite-only or public |
| Membership | The `(party, user)` link, with a role and an ACTIVE/PENDING status |
| Lead organizer | The party's creator (`ORGANIZER`); only they change visibility, join policy, and roles |
| Manager | Lead or co-organizer; may create/close polls, approve joins, run the draw |
| Round | The number of times a date poll has been reopened |
| Draw / roulette | The exchange-gift assignment, one per active member |
| Confirmed date/place | The winning poll option, copied onto `Party` when a poll closes |

## Keeping these docs honest

These files are part of the codebase's contract with future sessions. When you change the
shape of the app (a new layer rule, a new route family, a new test level), update the
matching doc in the same commit. If something here is wrong, fix it — a stale guide is worse
than none.
