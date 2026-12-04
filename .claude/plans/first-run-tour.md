# Plan — resumable first-run tour

Status: implemented (2026-12-04)
Date: 2026-12-04
Slug: `first-run-tour`

## Requirement

First-time users do not know how the app works. Give them a quick guided tour of every
in-app feature. The tour may be interrupted at any moment and must be resumable later.
Do **not** flag or derive "what they already did on their own" — this is one linear
first-time walkthrough, not an achievement checklist.

Explicitly out of scope: login, sign-up, auth, forgot-password, reset-password.

## Decisions taken (user)

| Decision | Choice |
| --- | --- |
| Progress storage | Per account in Postgres (new model + migration) |
| Presentation | Overlay on the real screens — a step card that navigates real routes |
| Brand-new user with no party | Skip the live screen and explain it; the step becomes live the next time the tour is opened with a party |
| Entry | Auto-open once + a permanent "Take the tour" / "Resume the tour" entry |

## Current behaviour (grounded)

1. Every signed-in route lives under `src/app/(app)` behind `requireUser()`; the layout is a
   Server Component that renders the header, `main`, and `AppNav`, and is the only app-wide
   mount point that excludes the `(auth)` routes.
2. A new account is created by `signUpAction` and redirected straight to `/parties`
   (`src/server/actions/auth.ts:149`). Nothing onboarding-related exists anywhere: no
   localStorage/sessionStorage, no tour library, and the only remembered UI preference is
   the non-HttpOnly `pp_theme` cookie.
3. Party-scoped screens are gated (`requireActiveParty` / `requirePartyManager` /
   `requirePartyLead`), so a genuinely new user can only reach `/parties`,
   `/parties/new`, `/calendar`, `/roulettes`, `/account`.

## Definition of done (observable)

A new account sees the tour on `/parties`; the tour can be closed at any step; after a full
reload, and after signing in from a second browser context with the same account, clicking
"Take the tour" resumes at the saved step; finishing it stops auto-open; a no-party user
gets explainer cards instead of 404s. Proved by `e2e/tour.spec.ts` (interrupt → resume,
second context resume, finish) plus `test/tour.test.ts` (pure plan + conditional
transitions) and a green full `pnpm test:e2e` / `pnpm smoke`.

## Facts from the fan-out that shape the plan

- **No dialog primitive exists.** No `<dialog>`, `role="dialog"`, `aria-modal`, portal, or
  focus trap; no overlay/backdrop token; no reduced-motion handling. The overlay must be
  built from scratch and, to stay simple and non-blocking, is a **non-modal** fixed sheet
  (`role="region"`, `aria-label="Guided tour"`), not a modal dialog.
- **Colour rules are enforced mechanically.** `test/theme.test.ts` fails on raw palette
  utilities and on `ring-focus/NN`; every new `--pp-*` token must be declared in all three
  theme blocks and mapped in `@theme inline`. Prefer reusing `bg-surface`, `border-line`,
  `text-ink`, `shadow`, etc., and add no new tokens.
- **Everything is contrast/mobile constrained.** E2E runs at 390×844; the header is
  `z-10`, nav `z-20`, skip link `focus:z-50`; `main` has `pb-28` to clear the nav. A tour
  trigger must not go in the header (theme E2E asserts exact header bounding boxes).
- **Test interception is real.** `e2e/helpers.ts:28` signUp → `/parties`, then every spec
  clicks page/nav links. `smoke.mjs` signs in as seeded `ada`. An auto-opening overlay
  would fail those with "element intercepts pointer events".
- **Schema/test coupling.** `test/database.test.ts` asserts `_prisma_migrations` names equal
  `["0_init"]`; `test/db.ts` deletes tables in a fixed FK-safe order; production applies
  migrations with `prisma migrate deploy`, so `0_init` must not be edited.
- **Role gating contradicts "all features" for a plain member.** `/members` is
  manager-only and `/settings` is lead-only (404 otherwise). Those steps must be
  explainers for anyone without the role, never navigations.

## Tour content (9 steps, fixed ids)

| # | id | Screen | Live route | Gate |
| --- | --- | --- | --- | --- |
| 1 | `parties` | Parties list, public parties, badges, New party | `/parties` | always |
| 2 | `new-party` | Name, details, private/public, join policy | `/parties/new` | always |
| 3 | `party-overview` | Confirmed date/place, poll links, invite link, members | `/parties/<id>` | active party |
| 4 | `polls` | Waiting for your vote, one date poll, closing/tie/reopen; vote + results | `/parties/<id>/polls` | active party |
| 5 | `calendar` | Month grid, prev/next, coming up, past | `/calendar` | always |
| 6 | `roulette` | Draw, own assignment, redraw, roulettes index | `/parties/<id>/roulette` | active party |
| 7 | `members` | Approvals, co-organizers, roles | `/parties/<id>/members` | manager |
| 8 | `settings` | Visibility, join policy, details | `/parties/<id>/settings` | lead |
| 9 | `account` | Profile, password, theme switch | `/account` | always |

All nine ids stay in the plan even when a screen is unavailable; unavailable steps render
as explainers (no navigation) rather than disappearing, so a persisted step id always
resolves. Inviting/joining is covered inside step 3, not as a visit to `/join/<token>`
(an active member is redirected away from that page).

Progress semantics: row absent = `PENDING` at step `parties`. `beginTour` marks the
auto-open as seen (idempotent, conditional on `PENDING`), `advance` saves the next id,
`dismiss` keeps the step for resume, `complete` marks it done, `restart` returns to step 1.
No completion is ever derived from parties, votes, or draws.

---

## Work items

### 1. Persist tour progress per account
```
files: prisma/schema.prisma, prisma/migrations/<ts>_add_tour_progress/migration.sql,
       test/db.ts, test/database.test.ts
change: add a TourProgress model (id cuid, userId unique FK -> User onDelete Cascade,
        step text default 'parties', status text default 'PENDING', timestamps) and the
        User.tourProgress relation; generate a new migration; wipe the table first in
        resetDatabase(); update the migration-name assertion.
check: wsl.exe -e bash /home/popoy/projects/party-planner/.dev/wsl-run.sh bash -lc
       'pnpm db:migrate --name add_tour_progress && pnpm db:generate &&
        pnpm exec vitest run test/database.test.ts'
       -> _prisma_migrations = ['0_init', '<ts>_add_tour_progress']; TourProgress has
       UNIQUE(userId) and ON DELETE CASCADE.
depends: none
risk: touching 0_init breaks every deployed DB (checksum); a missing deleteMany leaks rows
      across suites and causes unique-constraint flakes.
```

### 2. Define the step catalogue and the pure plan resolver
```
files: src/lib/enums.ts, src/lib/tour.ts (new), test/tour.test.ts (new)
change: add TOUR_STATUSES/isTourStatus (PENDING, IN_PROGRESS, COMPLETED, DISMISSED); add the
        ordered TOUR_STEPS list with id, title, body, optional href template and gate
        (always|party|manager|lead); add resolveTourPlan(facts) -> steps as
        live|explainer plus the index of the persisted step; add next/prev/clamp helpers.
check: wsl.exe ... 'pnpm exec vitest run test/tour.test.ts'
       -> ids unique and ordered; unknown persisted id falls back to step 1; no-party plan
       emits no /parties/<id> href and marks steps 3,4,6,7,8 explainers; a MEMBER plan
       marks members/settings explainers while an ORGANIZER plan makes them live.
depends: none (parallel with 1)
risk: a stored id that no longer resolves silently restarts the tour; a wrong href 404s.
```

### 3. Add the service and Server Actions
```
files: src/server/tour.ts (new), src/server/actions/tour.ts (new),
       test/tour.test.ts (extend)
change: getTourProgress, beginTour, setTourStep, dismissTour, completeTour, restartTour.
        Conditional transitions (begin only from PENDING; upsert with P2002 read-back on
        the unique userId). Actions: requireUser guard, validate the step id against the
        allow-list, revalidatePath("/", "layout"), no redirect (the overlay is client state;
        the DB row is the resume record).
check: wsl.exe ... 'pnpm exec vitest run test/tour.test.ts'
       -> begin twice stays IN_PROGRESS; advance persists across a fresh read; dismiss
       keeps the step; complete; restart returns to step 1; a concurrent create race
       resolves by read-back, not a thrown P2002.
depends: 1, 2
risk: an unvalidated id writes garbage that later restarts the tour; a double-click racing
      the unique constraint surfaces a 500.
```

### 4. Build the overlay and mount it once in the app layout
```
files: src/components/tour.tsx (new), src/app/(app)/layout.tsx, e2e/tour.spec.ts (new)
change: one "use client" TourLauncher that, given the resolved plan and initial status,
        renders a non-modal fixed sheet above the bottom nav (safe-area aware, existing
        tokens only, role="region" aria-label="Guided tour", step count, Back/Next/Close/
        Finish, aria-live step changes). Live steps navigate with useRouter(); explainer
        steps show the same card without moving. beginTour fires once on auto-open. Layout
        resolves progress + first ACTIVE membership/party/role/open poll in two queries
        and mounts the component.
check: wsl.exe ... 'pnpm exec playwright test e2e/tour.spec.ts --grep "opens|advances|closes"'
       -> on /parties the region is visible at 390px, Next moves to the next step, a live
       step changes the URL, Close hides it, and no raw palette/console errors occur.
depends: 2, 3
risk: the sheet covers the bottom nav or page buttons and intercepts clicks in every other
      E2E flow; a 390px overflow or a new colour token fails theme tests.
```

### 5. Add the permanent entry point and the resume/restart rules
```
files: src/components/tour.tsx, src/app/(app)/parties/page.tsx,
       src/app/(app)/account/page.tsx, e2e/tour.spec.ts (extend)
change: "Take the tour" button on /parties (near the header, not in the header) and a
        "Tour" section on /account, both opening the overlay at the persisted step;
        DISMISSED resumes at that step, COMPLETED restarts at step 1; auto-open stays off
        once begun. A no-party user's party steps stay explainers until a party exists.
check: wsl.exe ... 'pnpm exec playwright test e2e/tour.spec.ts --grep "resume|launcher"'
       -> launcher visible on both pages; interrupt after step 3, reload, reopen -> step 3;
       a second browser context signed in as the same user resumes at step 3; Finish then
       reopen starts at step 1.
depends: 4
risk: a second launcher creates duplicate-text strict-mode failures; placing the button in
      the header breaks theme E2E bounding-box assertions.
```

### 6. Keep the auto-open from intercepting existing suites
```
files: prisma/seed.ts, e2e/helpers.ts, (scripts/smoke.mjs only if the seed fix is not enough)
change: demo accounts (ada/grace/alan) are created with a COMPLETED tour row so smoke and
        manual demo flows do not auto-open; signUp() dismisses the tour when the region is
        present, so every spec continues from a clean /parties.
check: wsl.exe ... 'pnpm test:e2e'  and  'pnpm smoke'
       -> all existing specs and all smoke steps pass with the tour code in the tree.
depends: 1, 4, 5
risk: a spec that creates a user outside signUp() still gets intercepted; a seed edit that
      forgets the cascade leaves orphan rows on re-seed.
```

### 7. Update the docs that state the shape of the system
```
files: README.md, docs/ARCHITECTURE.md, docs/CODEMAP.md, docs/TESTING.md
change: product bullet for the tour; eleven models and the tour persistence/transitions in
        ARCHITECTURE; routes/components/services/tests entries in CODEMAP; the new spec in
        TESTING. State the update order: migration -> generate -> deploy.
check: grep -c "TourProgress" docs/CODEMAP.md docs/ARCHITECTURE.md (>=1 each) and
       grep -n "eleven models" docs/ARCHITECTURE.md; then pnpm lint.
depends: 1-6
risk: docs drift from the model count and the CODEMAP "I want to..." table.
```

### 8. Definition-of-done gate
```
files: none expected (fix-ups only)
change: run the repo's five checks in order and fix whatever they surface.
check: wsl.exe -e bash /home/popoy/projects/party-planner/.dev/wsl-run.sh bash -lc
       'pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e && pnpm smoke'
depends: 1-7
risk: the tour spec passing in isolation but the suite failing on shared selectors.
```

## Sequencing

1 -> 2 (parallel) -> 3 -> 4 -> 5 -> 6 -> 7 -> 8. Items 1 and 2 touch disjoint files and
can be built at the same time; everything after 3 is sequential because it touches the
layout, the tour component, and the same E2E spec.

## Windows / WSL execution note

The repo lives in WSL. All `check` commands above are Linux/WSL commands; run them from a
VS Code zsh terminal, or from DSH through the `.dev/wsl-run.sh` wrapper. Do not run them
from Windows `cmd`/PowerShell. On this 9p UNC mount the DSH Windows shell fails at sandbox
provisioning (`windows-acl workspace grant failed`) before the command runs — that is an
environment permission-mode issue, not a failing check; ask the user to change the session
mode or run in the WSL terminal.

## Open assumptions (change before item 2 if wrong)

- Nine steps is "quick"; the invite landing is explained inside `party-overview` rather
  than visited.
- Demo seed accounts are treated as returning users (COMPLETED); the permanent launcher is
  how a demo user sees the tour.
- The overlay is non-modal by design (no scrim, no focus trap) so it never blocks the page;
  it closes with Esc and a visible Close/Finish.

## Riskiest assumption and cheapest refutation

**Riskiest assumption:** a non-modal, auto-opening sheet can coexist with the existing
20-test E2E suite and the smoke walk without masking real failures or needing every test
rewritten.

**Cheapest experiment (before writing content or persistence):** add only the layout mount
plus a static sheet with one step and a Close button, then run
`pnpm exec playwright test e2e/auth.spec.ts` (sign up -> sign out -> sign in) and
`pnpm smoke`. If any selector is intercepted or the seeded login breaks, the mount strategy
is wrong — switch the auto-open to the signup redirect (`/parties?tour=1`) and keep the
tour component unchanged. That experiment costs minutes and invalidates the biggest risk
before any migration is written.
