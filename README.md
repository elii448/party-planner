# Party Planner

One shared workspace for a small party: invite the group, settle the date and place
by poll, keep the confirmed details in one place, see every party date on a
calendar, and run the exchange-gift draw — without a chat thread full of lost polls.

The MVP implements all five delivery milestones from
[the PRD](.claude/prds/party-planner.prd.md), is mobile-first, and runs as a single
Next.js app.

New here (or a fresh agent session)? Start with [AGENTS.md](AGENTS.md) for the working
rules and [docs/](docs/README.md) for the architecture, codemap, feature recipe, testing
levels, and debugging setup.

## What works today

- **Accounts** — sign up with a full name, username, and password; log in; edit your
  name, username, and email from the account page; change your password while
  signed in (which signs out your other devices).
- **Parties** — create a party, choose private or public, and for public parties
  choose open join or approval required. Private parties are reachable only through
  the invite link. Organizers promote members to co-organizer.
- **Polls** — exactly one date poll per party, plus any number of place polls and
  free-topic polls. The polls page lists only active polls. Members vote (and can
  change their vote until the poll closes); organizers start a date or place poll
  from the party's date/place row and close it to confirm the winner. Ties wait for
  the organizer to pick.
- **Confirmed details** — the winning date and place appear on the party for every
  member. Organizers get a pencil beside a confirmed value: it opens the date poll
  to revote, or opens/starts a place poll to repoll.
- **Calendar** — confirmed party dates in "coming up / past" lists and marked on a
  month grid.
- **Date revoting** — the pencil beside a confirmed date opens its poll; reopening
  unpins the confirmed date, clears the votes, and starts a new round. The new
  winner is confirmed when the poll closes.
- **Roulette** — the gift draw covers all active members and each member sees only the
  name they are buying for. The roulette starts **locked**: a manager unlocks it once
  everyone has joined, and running the draw locks it again. Unlocking keeps the current
  assignment until a new draw replaces it.
- **Themes** — switch the app between light, medium (a warm, dimmer paper tone), and
  dark; the choice is remembered in this browser.
- **First-run tour** — a new account gets a short, resumable walkthrough of every
  signed-in feature. Closing it keeps the place, and "Take the tour" on the party list or
  account page resumes it. Login, sign-up, and password reset are deliberately not
  toured, and the tour never marks steps the user did on their own.

## Stack

Next.js 15 (App Router, server actions) · React 19 · TypeScript (strict) ·
Tailwind CSS 4 · Prisma 6 · PostgreSQL (Neon on Vercel) · Vitest · Playwright.

## Requirements

- Node.js 20.11 or newer (developed on Node 24)
- pnpm 10

## Run it locally

```bash
# Postgres on :5432, or point DATABASE_URL at a Neon branch (see .env.example)
pnpm install
cp .env.example .env
pnpm db:deploy      # apply the checked-in migrations
pnpm db:seed        # optional: demo accounts and a party
pnpm dev            # http://localhost:3000
```

The seed creates `ada`, `grace`, and `alan`, all with the password `party1234`, and a
private party called "Ada's 30th" with a confirmed date, two open polls, and a gift
draw. Its invite path is `/join/ada-30th-demo-invite`.

Useful scripts:

| Command | What it does |
| --- | --- |
| `pnpm dev` | Dev server with Turbopack |
| `pnpm build` / `pnpm start` | Production build / serve |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm lint` | ESLint (Next.js config) |
| `pnpm test` | Vitest: services and validation against a throwaway Postgres database |
| `pnpm test:e2e` | Playwright: the full flows at a 390×844 phone viewport |
| `pnpm test:e2e:ui` | Playwright UI mode: pick tests, replay traces |
| `pnpm smoke` | Boots a throwaway seeded server and walks the main screens |
| `pnpm debug` | Sets a breakpoint from the terminal (see `docs/DEBUGGING.md`) |
| `pnpm dev:debug` | Dev server with a Node inspector, for breakpoints |
| `pnpm db:migrate --name <name>` | Create and apply a migration |
| `pnpm db:deploy` | Apply committed migrations |
| `pnpm db:seed` | Reload demo data |
| `pnpm db:generate` | Regenerate the Prisma client |
| `pnpm db:studio` | Browse the database at http://localhost:5555 |

Run the browser suite once with `pnpm exec playwright install chromium`. On a bare
Linux image where Chromium will not start, `pnpm exec playwright install-deps
chromium` installs the system libraries it needs.

## Rules the app enforces

| Rule | Behaviour |
| --- | --- |
| One date poll per party | Enforced by a Postgres partial unique index plus a service check; create a *place* poll to ask about venues again. |
| Joining | Private parties: the invite link admits immediately. Public parties: the link honors the join policy (open join, or approval required). |
| Visibility before joining | Public listings and pending-request pages show the listing fields only — name, host, join policy, confirmed date/place, member count. Details, polls, and members stay members-only. |
| Roles | The creator can change visibility, join policy, and roles, and can promote co-organizers. Co-organizers create/close polls, review join requests, and run draws. Members vote and view. |
| Poll completion | Organizers close polls. A unique top count confirms immediately; a tie keeps the poll open until the organizer picks a winner. Closing with zero votes is refused. |
| Poll list | The polls page lists only OPEN polls. Settled polls and the controls to create or change them live on the party page. |
| Date revoting | Reopening clears the date poll's votes, unpins `confirmedDate`, and increments the round. A confirmed place is untouched. |
| Gift draw | A party's roulette starts locked, so nobody draws before everyone has joined. Organizers and co-organizers unlock it; a run covers every active member, never assigns anybody themselves, needs at least two members, and re-locks. Each member can read only their own assignment; a new draw replaces the previous one atomically, and unlocking keeps the old assignment readable until then. |
| Password reset | An account email receives a single-use link that expires after 60 minutes, sets a new password, and signs every device out. An address with no account gets exactly the same answer as one with an account. |
| Account details | A full name can be changed freely. A username or email another account already uses is refused per field. The email may be blank (no recovery address); password reset links go to whatever address is stored, and changing or removing the address retires any pending link, and the previous address is told. |
| Access control | Non-members and pending requesters get a **404**, not a 403, so private party names never leak. |

## Data notes

- **Dates are strings, not timestamps.** A confirmed date is stored as `YYYY-MM-DD`
  and rendered as written; there are no times and no time-zone conversion in the MVP.
- **Postgres in every environment.** `DATABASE_URL` is the pooled endpoint the app
  queries; `DATABASE_URL_UNPOOLED` is the direct one `prisma migrate` and Studio use.
  `prisma/migrations/0_init` is the Postgres baseline, and the partial unique index
  (`poll_one_date_per_party`) is appended to it by hand because Prisma cannot express
  one. A local cluster and Neon run exactly the same SQL.
- **No database on disk.** A Vercel function has no persistent filesystem, so data
  lives in the provisioned Postgres (Neon). See `docs/DEPLOYMENT.md`.

## Security notes

- Passwords are hashed with bcrypt (cost 12); plaintext is never stored or returned.
  Login compares the entered password against the stored hash and gives one generic
  failure message.
- Sessions are opaque 32-byte tokens in an `HttpOnly`, `SameSite=Lax` cookie, `Secure`
  in production. The database stores only the SHA-256 of the token, and sessions
  expire after 30 days.
- Changing a password revokes every other session.
- Changing a username or email needs only the signed-in session, not the password
  again. Sessions are keyed by user id, so other devices stay signed in.
- Changing or clearing the sign-in email sends a notice to the address that was
  dropped, so a silent takeover is detectable by the person who owned it.
- Reset links carry a random token; only its SHA-256 is stored. Using a link deletes
  the row and revokes every session, so it cannot be replayed. Links are built from
  `APP_ORIGIN` — the deployment's absolute origin, required in production, with the
  scheme and https (a bare host is read as `https://`).
- Login attempts are rate limited in memory (10 failures per username+IP per five
  minutes). That is best-effort on a single server, not a distributed limiter.

## Deliberately out of scope (per the PRD)

Email verification and SSO, notifications or reminders, maps, party
chat, photos, payments, calendar sync, native apps, professional planner features,
and any roulette feature beyond the gift draw. There is also no way to leave or
delete a party yet — an explicit MVP boundary.

Known trade-offs: sessions do not roll forward on activity, approval requests have no
notification (organizers see a waiting-request badge), and the app is pull-only by
design.

## Project layout

```
src/app/                 routes (auth pages, signed-in pages, API-less server actions)
src/server/              services: db, auth, access, parties, polls, draw, calendar
src/server/actions/      server actions, one thin layer per domain
src/components/          UI primitives, navigation, invite link, theme switch
src/lib/                 enums, validation, formatting, calendar grid, theme
prisma/                  schema, migrations, seed
test/                    Vitest suites against throwaway Postgres databases
e2e/                     Playwright specs (mobile viewport)
scripts/                 smoke test: boots a seeded server and walks the app
docs/                    architecture, codemap, feature recipe, testing, debugging
.vscode/                 launch and task configs for debugging (WSL-aware)
```
