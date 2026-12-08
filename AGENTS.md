# AGENTS.md

Party Planner — one shared workspace for a small party: invite the group, settle the date
and place by poll, keep the confirmed details, see every party date on a calendar, and run
the exchange-gift draw.

**Stack:** Next.js 15 (App Router, Server Actions, Turbopack) · React 19 · TypeScript
strict · Tailwind CSS 4 · Prisma 6 + PostgreSQL (Neon) · Vitest · Playwright.
**Start here:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) → [`docs/CODEMAP.md`](docs/CODEMAP.md)
→ [`docs/ADDING-A-FEATURE.md`](docs/ADDING-A-FEATURE.md). Verification and debugging:
[`docs/TESTING.md`](docs/TESTING.md), [`docs/DEBUGGING.md`](docs/DEBUGGING.md).

## Environment: the repo lives in WSL

The project is at `/home/popoy/projects/party-planner` inside WSL. Node is **not** on the
bash PATH, so run every command through the local wrapper (gitignored, `.dev/`):

```bash
wsl.exe -e bash /home/popoy/projects/party-planner/.dev/wsl-run.sh bash -lc 'pnpm test'
```

In a VS Code terminal (zsh) plain `pnpm …` already works. Use **pnpm only** (never npm or
yarn). Ports: 5432 Postgres · 3000 dev · 3100 E2E · 3200 smoke · 5555 Studio ·
9229/9230 inspector.

## Commands

| Task | Command |
| --- | --- |
| Dev server | `pnpm dev` (http://localhost:3000) |
| Debug server | `pnpm dev:debug`, then attach to **:9230** (app code); :9229 is the CLI process |
| Types / lint | `pnpm typecheck` · `pnpm lint` |
| Functional + unit tests | `pnpm test` (212 tests, ~13 s, throwaway Postgres) |
| End-to-end | `pnpm test:e2e` (32 tests in 10 specs, ~2 min, port 3100, mobile 390×844) |
| Smoke (fresh seeded server) | `pnpm smoke` (15 checks, ~45 s, port 3200) |
| Breakpoint, no editor | `pnpm debug --break src/server/auth.ts:109 --url /login` (starts the inspector itself) |
| One E2E spec | `pnpm exec playwright test e2e/polls.spec.ts --headed` |
| Migrations | `pnpm db:migrate --name <snake_case>` · `pnpm db:deploy` · `pnpm db:generate` |
| Demo data | `pnpm db:seed` → `ada` / `grace` / `alan`, password `party1234`, party "Ada's 30th" |
| Browse the DB | `pnpm db:studio` |

## How the code fits together

- **Reads:** `src/app/**` Server Components `await` `src/server/*` services and render.
  Pages are dynamic (session cookie) and do no client-side fetching.
- **Writes:** all mutations are Server Actions in `src/server/actions/*.ts`. Skeleton:
  `getCurrentUser` → `require*` guard → parse `FormData` with a `src/lib` validator →
  service → `revalidatePath` for every affected page → `redirect`.
- **Rules:** business logic and Prisma transactions live in `src/server/*.ts`
  (`parties`, `polls`, `draw`, `access`, `auth`, `account`). Pages and actions stay thin.
- **Pure logic:** `src/lib/` — enums, zod schemas, date formatting, calendar math,
  ActionState helpers. Cheap to unit test; keep it free of React/Prisma/next imports.
- **UI:** primitives in `src/components/ui.tsx`; `"use client"` only for
  `useActionState`/`useFormStatus`/`usePathname`/`useLinkStatus` and, deliberately,
  `theme-switch.tsx` (`useState` + a cookie the browser must write). `useLinkStatus` puts a
  pending bar inside each bottom-nav and poll-card `<Link>` (`components/link-pending.tsx`).
- **No middleware and no API routes.** Each page and each action guards itself.

## Invariants — break one and it is a bug

1. Non-members get the **not-found page, never 403** (`requireActiveParty`); pending members
   see only the waiting-for-approval card. The `(app)` loading boundary streams before the
   page resolves, so the answer may carry HTTP 200; it must stay identical to the answer
   for a party that does not exist.
2. One **date** poll per party (partial unique index + service pre-check); place/other
   polls are unlimited.
3. Closing a poll: zero votes is refused, a unique top wins and is confirmed on the party
   **in one transaction**, a tie stays open until the organizer picks.
4. Reopening a date poll deletes its votes, clears `confirmedDate`, bumps `round`; the
   confirmed place is untouched.
5. The roulette is **locked by default**: one manager unlock permits exactly one draw,
   which re-locks. The draw covers every ACTIVE member, never self-assigns, needs ≥2
   members, replaces the previous draw atomically; a member can read **only their own**
   assignment.
6. `(partyId, userId)` is unique; join races on P2002 are read back, not surfaced.
7. **Dates are `YYYY-MM-DD` strings**, never timestamps; no time-zone conversion anywhere.
8. Passwords: bcrypt cost 12, never stored or returned in plaintext. Sessions are opaque
   32-byte tokens; the DB stores their SHA-256.
9. Enum values live only in `src/lib/enums.ts`; Postgres stores them as text columns.
10. Roles: ORGANIZER (lead: visibility, join policy, roles) ⊃ CO_ORGANIZER (polls, join
    requests, draw) ⊃ MEMBER (vote, view).
11. Colours use only the `--pp-*` tokens in `src/app/globals.css`; a raw palette utility
    (`bg-white`, `text-slate-700`) is a bug, and `test/theme.test.ts` fails on it. The
    palette lives in `globals.css`; the theme names, the cookie and the browser
    `theme-color` metadata live in `src/lib/theme.ts`.

## Definition of done

`pnpm typecheck` && `pnpm lint` && `pnpm test` pass; the touched E2E spec passes; `pnpm smoke`
passes for UI changes; new rule has a functional test and a visible flow has an E2E test;
mobile 390 px layout intact; `README.md`/`docs/` updated if behaviour or architecture moved.

## Gotchas

- `NotFound` is expected for private parties — check `Membership.status` before debugging.
- Revalidate every page that shows the change (`/parties`, `/parties/<id>`, `/calendar`,
  `/roulettes`), not just one.
- Server Actions are POST endpoints: a page guard does not protect them.
- `.dev/` is gitignored local tooling (WSL wrapper, screenshots, patch scripts). Do not
  treat it as product source or commit it.
- Out of scope by design: email verification and SSO, notifications beyond the
  password-reset and sign-in-email-changed emails, maps, chat, payments, calendar
  sync, leaving/deleting a party. Ask before crossing these.
- If a Windows-side file tool fails with `GetFileSecurityW EIO` on this UNC path, apply
  the edit from inside WSL (small Node script or `rm` + rewrite).
