# Testing

Five checks, cheapest first. A change is done when all five pass.

| # | Check | Command | Time | What it proves |
| --- | --- | --- | --- | --- |
| 1 | Types | `pnpm typecheck` | ~4 s | No type regressions |
| 2 | Lint | `pnpm lint` | ~5 s | Next.js + TS rules, hooks, a11y |
| 3 | Functional + unit | `pnpm test` | ~10 s | Rules hold against a real Postgres DB |
| 4 | End-to-end | `pnpm test:e2e` | ~1.5 min | A person can complete each flow on a phone |
| 5 | Smoke | `pnpm smoke` | ~45 s | The app boots, seeds, and the main screens render |

`pnpm test` / `test:e2e` / `smoke` need the WSL toolchain — see
[`DEBUGGING.md`](./DEBUGGING.md#environment-wsl). From Windows/DSH that means:

```bash
wsl.exe -e bash /home/popoy/projects/party-planner/.dev/wsl-run.sh bash -lc 'pnpm test'
```

## 1–2. Static checks

```bash
pnpm typecheck     # tsc --noEmit, strict
pnpm lint          # eslint, next/core-web-vitals + next/typescript, ignores .next
```

There is no Prettier config; formatting is by hand, matching surrounding code.

## 3. Functional and unit tests (Vitest)

```bash
pnpm test                       # whole suite: 21 files, 212 tests
pnpm test:watch                 # watch mode
pnpm exec vitest run test/polls.test.ts          # one file
pnpm exec vitest run -t "reopen"                 # by test name
pnpm exec vitest run test/polls.test.ts -t "tie" # one test
```

**How it is wired** (`vitest.config.mts`, `test/`):

- `environment: "node"` — no jsdom and no DOM. Most suites are service and pure-logic
  tests; the component suites (`test/loading.test.ts`, `test/link-pending.test.ts`) render
  server components to a string with `renderToStaticMarkup` from `react-dom/server` and
  assert on the markup, which needs no document. `@vitejs/plugin-react` is wired into
  `vitest.config.mts` because `tsconfig.json` keeps `jsx: "preserve"` for Next — without
  it Vitest cannot import a `.tsx` module at all.
- `test/theme.test.ts` is the pattern for a pure test that needs no database: it imports
  `src/lib/theme.ts` and reads `src/app/globals.css`. One of its cases statically scans
  `src` for raw palette utilities, so a missed colour token fails `pnpm test`.
- `DATABASE_URL` is forced to the `party_planner_test` Postgres database by
  `test/setup.ts` (runs in every worker); `test/global-setup.ts` empties its schema with
  `scripts/db-reset.mjs` and then runs `prisma migrate deploy` once per suite. Nothing
  touches the dev database. Override the host with `TEST_DATABASE_URL` — the harness
  **empties** that database's `public` schema on every run, so never point it at data you
  want to keep.
- `fileParallelism: false` — the suite shares one database, so files must not interleave.
- Suites that touch tables call `resetDatabase()` (`test/db.ts`) in `beforeEach`. It
  deletes in FK-safe order.
- `createTestUser()` (`test/factories.ts`) hashes with bcrypt cost 4 — verification reads
  the cost from the stored hash, so production cost 12 is unaffected.
- `resetAllRateLimits()` exists because the limiter is module-level state: call it in
  `beforeEach` when a test signs in more than ten times.

**Shape of a service test** (`test/polls.test.ts` is the reference):

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { closePoll, createPoll, castVote } from "@/server/polls";
import { createParty } from "@/server/parties";
import { createTestUser } from "./factories";
import { resetDatabase } from "./db";

beforeEach(resetDatabase);

it("refuses to close a poll with no votes", async () => {
  const user = await createTestUser();
  const party = await createParty({ name: "P", details: "", visibility: "PRIVATE", joinPolicy: "OPEN" }, user.id);
  const poll = await createPoll(party.id, user.id, { type: "DATE", topic: null, options: ["2027-05-10", "2027-05-17"] });

  await expect(closePoll(party.id, poll.id)).resolves.toEqual({ status: "no_votes" });
});
```

Rules of thumb:

- Assert behaviour through the service's public API; read the DB only to prove a
  side-effect (e.g. `prisma.vote.count()`).
- `DomainError` cases are asserted with `await expect(...).rejects.toThrow(/message/)`.
- No mocks. The only injected dependency in the codebase is `Math.random` in
  `derangeIds(ids, random)`, which exists so a derangement can be tested deterministically.
- Dates in fixtures are fixed ISO strings (`"2027-05-10"`), never `new Date()` offsets.
- Because `Party.confirmedDate` is a string, boundary tests compare strings, not Dates.

## 4. End-to-end tests (Playwright)

```bash
pnpm test:e2e                        # all 10 specs (32 tests), serial, ~2 min
pnpm exec playwright test e2e/polls.spec.ts        # one file
pnpm exec playwright test -g "tie"                 # by title
pnpm exec playwright test --headed                 # watch it happen
pnpm test:e2e:ui                     # Playwright UI mode (pick tests, time travel)
PWDEBUG=1 pnpm exec playwright test -g "date poll" # inspector + pauses
```

**How it is wired** (`playwright.config.ts`):

- Own dev server on **port 3100** (`webServer.command`): empties the
  `party_planner_e2e` database with `scripts/db-reset.mjs`, runs `prisma migrate
  deploy` against it, then `pnpm dev --port 3100`. `reuseExistingServer` is true outside CI — a leftover server
  from a previous run is reused, which is usually desirable but can surprise you if you
  changed `next.config.ts`.
- One project `mobile-chromium` at **390×844** — every spec runs at phone size. If a
  change only works on desktop, the suite will not catch it; check both.
- `workers: 1`, `fullyParallel: false` — the specs share one database, so they run in
  sequence. Do not assume parallelism.
- Failures keep a trace and a screenshot (`test-results/`); `pnpm exec playwright
  show-trace test-results/<dir>/trace.zip` is the fastest way to see what happened.
- `CI=true` switches to the `github` reporter, adds one retry, and sets `forbidOnly`.
- The dev server runs with `MAIL_TRANSPORT=outbox` and
  `MAIL_OUTBOX_PATH=/tmp/party-planner-e2e-outbox.jsonl`, so the reset-email spec can
  read the link a reader would have received (`e2e/outbox.ts`). A server left over from
  an earlier run has no outbox; the helper says so when it cannot find the link.

**Helpers** (`e2e/helpers.ts`):

- `signUp(page, { prefix, fullName, keepTour })` — unique username from time + counter,
  returns `{ username, password, email }`. It closes the tour a new account auto-opens;
  `keepTour: true` is how `e2e/tour.spec.ts` drives the overlay. Always sign up fresh
  data; never reuse a fixed account (the DB is reused between local runs).
- `createParty(page, { name, details, visibility, joinPolicy })` — drives the real form
  and waits for the party heading.
- Two-user flows: `const guestContext = await browser.newContext({ baseURL: E2E_BASE_URL })`
  then a second page. This is how every membership/draw spec works; close the context at
  the end.
- Selectors are role/label based (`getByRole("button", { name: "Join party" })`,
  `getByLabel("Date 1")`). Prefer these; use `.first()` when a label legitimately appears
  twice, and `#invite-link` is the one id contract.

**The pending bar spec** (`e2e/loading.spec.ts`). The streamed skeleton cannot be caught
from Playwright: in dev Next disables prefetch, so the loading boundary is a one-frame
flash. The optimistic pending bar is deterministic instead — `page.route(/[?&]_rsc=/)`
holds the RSC payload, the click on "Calendar" leaves the navigation pending, and
`[data-pending="true"]` must be visible before the route is released. The skeleton markup
itself is proven in `test/loading.test.ts`.

**Writing a spec**: one test = one user-visible story, with comments as beats ("a guest
joins", "the organizer closes the poll"). Assert on what the user sees, not on the DB.
Fix the product or the test — never loosen an assertion to `toBeVisible({ timeout })`
without understanding why it was slow.

## 5. Smoke test

```bash
pnpm smoke                                   # isolated: fresh smoke database + seed + server on :3200
BASE_URL=http://127.0.0.1:3000 pnpm smoke    # against a server you already run
SMOKE_PORT=3210 pnpm smoke                   # different port
pnpm smoke --keep-db                         # keep the rows already in the smoke database
```

`scripts/smoke.mjs` boots a throwaway server (schema reset + migrations + `prisma/seed.ts`
against `party_planner_smoke`), signs in as `ada`/`party1234`, and visits: login,
`/parties`, the party, polls, the closed poll, roulette, members, calendar, account,
roulettes. The theme switch renders on the header and auth screens it visits, so the
header must fit at 390 px. The seeded demo accounts are tour-complete, so the
auto-opened tour never covers these steps. It fails on a missing element, a console/page error, or any
horizontal overflow at 390 px. It does **not** mutate data, so it is safe to run against a
long-lived local server (it will, however, hit that server's database read-only).

Use it when: you changed a page, a form, or global styling; after `pnpm build`; before
handing work over; or as the first thing to try when the app "feels broken".

## Visual pass (optional, local only)

`.dev/screens.mjs` is the previous sessions' screenshot walk: it signs in as the seeded
`ada`, visits 13 screens at 390×844 at 2× scale, writes PNGs to `.dev/shots/`, and prints
console errors plus per-page overflow. It needs a seeded dev server on port 3000:

```bash
wsl.exe -e bash /home/popoy/projects/party-planner/.dev/wsl-run.sh bash -lc \
  'BASE_URL=http://127.0.0.1:3000 node .dev/screens.mjs'
```

`.dev/` is gitignored: treat it as local tooling, not project source. Read the PNGs with
the `read_image` tool when a visual change is claimed.

## When a test fails

| Symptom | Likely cause | Do this |
| --- | --- | --- |
| `test:e2e` fails only on the first run | Stale server on 3100 with old code | `pkill -f "next dev"` in WSL, rerun |
| Everything fails with `P1001`/missing table | No Postgres on 5432, or `DATABASE_URL` not set to the test DB | Start the cluster, then run through `pnpm test`/`pnpm test:e2e`, not `vitest` directly with a dev `.env` |
| Prisma error `P2021`/unknown field after a migration | Client not regenerated | `pnpm db:generate` |
| Vitest: `Cannot find module '@/...'` | Imported outside the alias/`test` include | Check the alias in `vitest.config.mts`, keep tests under `test/` |
| E2E: `getByRole(...).first()` timeout with strict-mode violation | Duplicate matching element (mobile + desktop markup) | Tighten the locator or use `.first()` deliberately |
| E2E: login assertion passes but next page is empty | Seed not applied to the E2E DB | The webServer re-migrates but never seeds; specs must create their own data |
| Smoke: "server did not answer" | Port in use, or dev server crashed on boot | Read the printed server log tail; try `SMOKE_PORT` |
| Smoke: sign-in failed | External `BASE_URL` server is not seeded | `pnpm db:deploy && pnpm db:seed` on that server |
| Rate-limit test fails after other tests | Shared module state | `resetAllRateLimits()` in `beforeEach` |

## CI

There is no CI workflow in the repo yet. If you add one, the whole contract is:

```yaml
- pnpm install --frozen-lockfile
- pnpm exec playwright install --with-deps chromium
- pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e
```

`test` and `test:e2e` need a Postgres and read `TEST_DATABASE_URL` / `E2E_DATABASE_URL`
(defaults: `127.0.0.1:5432`, databases `party_planner_test` / `party_planner_e2e`) — add a
`postgres:16` service container on 5432 to the workflow. Both harnesses drop and recreate
`public` in the database they name, so never point those variables at production.

Set `CI=true` so Playwright uses the GitHub reporter, retries once, and refuses
`test.only`. `pnpm smoke` is a good post-deploy check (`BASE_URL=https://…`), which is why
it is a separate script rather than part of the suite.
