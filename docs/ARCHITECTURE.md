# Architecture

A single Next.js 15 App Router process, one Postgres database, server-rendered pages, and
Server Actions for every write. No API routes, no client-side data fetching, no
external services, no background jobs. If you remember one thing: **reads happen in
Server Components, writes happen in Server Actions, and rules live in `src/server/`.**

- Product scope and rules: [`README.md`](../README.md)
- File-by-file map: [`CODEMAP.md`](./CODEMAP.md)
- How to add something: [`ADDING-A-FEATURE.md`](./ADDING-A-FEATURE.md)
- How to run/verify/debug: [`TESTING.md`](./TESTING.md), [`DEBUGGING.md`](./DEBUGGING.md)

## Runtime shape

```
Browser ──HTML form POST──▶ Next.js server action ──▶ service ──▶ Prisma ──▶ Postgres
   ▲                                                                    │
   └────── revalidated RSC payload / redirect ◀── Server Components ◀───┘
```

| Concern | Choice | Consequence |
| --- | --- | --- |
| Rendering | React Server Components (App Router) | Pages are `async` and query Prisma directly |
| Mutations | Server Actions (`"use server"`) | No fetch calls, no REST layer, no client caches to invalidate by hand |
| Database | PostgreSQL (Neon) via Prisma 6 | One server; tests, E2E and smoke each reset their own database |
| Auth | Opaque session cookie (`pp_session`), DB-backed | Every request does one indexed session lookup |
| Styling | Tailwind CSS 4; colours are semantic tokens defined once in `src/app/globals.css` | No CSS modules, no component library; raw palette utilities are a bug |
| Deployment | One Node process (`next start`) | In-memory rate limiting is per-process |

There is **no `middleware.ts`**. Route protection is per-page (`requireUser`) and
per-action (`requireActiveParty` / `requirePartyManager` / `requirePartyLead`). A new
page or action that forgets its guard is unprotected — see the invariant list below.

## Layers

```
src/app/**            Server Components (route entry points) + a few "use client" forms
      │  imports (allowed, one direction only)
      ▼
src/server/actions/** Server Actions: auth → access → parse → call service → revalidate/redirect
      │
      ▼
src/server/*.ts       Services: business rules, Prisma queries, transactions
      │
      ▼
src/server/db.ts      Single PrismaClient (hot-reload safe)

src/lib/*             Pure functions used by every layer (no React, no Prisma, no next/*)
src/components/*      Presentational components; ui.tsx is the design system
```

**Dependency rules**

- `app/` may import `server/`, `lib/`, `components/`.
- `server/actions/` may import `server/` and `lib/`. It must not import from `app/`.
- `server/*.ts` may import `lib/` and `db.ts`. It must not import `actions/` or `app/`.
  Two exceptions exist and are deliberate: `access.ts` throws Next's `notFound()` and
  `auth.ts` reads/writes cookies and calls `redirect()`.
- `lib/` imports only other `lib/` files (plus `zod`, `date-fns`). This is why it is
  cheap to unit test.
- `components/ui.tsx` is the only place styling primitives are defined. If you need a
  new visual primitive, add it there instead of repeating class strings. The colour
  vocabulary lives in `src/app/globals.css` as `--pp-*` tokens; primitives and pages
  use it only through the generated utilities.

## Data flow

### 1. A page read (GET)

`/parties/[id]` → `src/app/(app)/parties/[id]/page.tsx`

1. `(app)/layout.tsx` runs `requireUser()` (no `next`) → reads the cookie, resolves
   the session, or `redirect('/login')`. A page's own `requireUser(path)` can add
   `?next=`, but the layout guard answers first for signed-out visitors.
2. On a soft navigation the `(app)` loading boundary, `src/app/(app)/loading.tsx`,
   streams `PageSkeleton` while the page segment resolves; the shell (header, bottom nav,
   tour) is not unmounted.
3. The page awaits `params` (Next 15: they are Promises), then calls
   `requireUser('/parties/<id>')`.
4. `getPartyMembership(id, user.id)` loads the membership **and** the party with its
   organizer name.
5. `membership.status === "PENDING"` → render the "waiting for approval" card and stop.
   `null` → `notFound()` (404, never 403 — this is what keeps private names private).
6. `listPartyMembers` / `listPendingRequests` (managers only) run in parallel.
7. JSX renders. No client data fetching; a refresh is a new RSC render.

### 2. A mutation (POST, Server Action)

Voting, end to end:

```
PollPage form action={castVoteAction}            src/app/(app)/parties/[id]/polls/[pollId]/page.tsx:113
  └─ castVoteAction(formData)                    src/server/actions/polls.ts:91
       1. getCurrentUser()  → redirect('/login') if signed out
       2. requireActiveParty(partyId, userId) → 404 unless ACTIVE membership
       3. read hidden inputs: partyId, pollId, optionId
       4. await castVote(...)                   src/server/polls.ts:117
             - poll must belong to party and be OPEN      (DomainError POLL_CLOSED)
             - option must belong to that poll            (DomainError BAD_OPTION)
             - prisma.vote.upsert on (pollId,userId)      → one vote per member, changeable
       5. DomainError is swallowed here (vote silently does nothing)
       6. refreshPoll() → revalidatePath x3 (party, polls list, poll page)
       7. redirect(pollPath) → the browser follows with a fresh RSC render
```

Every action follows that skeleton. The difference between actions is which guard it
calls and how it surfaces failure:

| Failure kind | How it is expressed | User sees |
| --- | --- | --- |
| Not signed in | `redirect('/login')` (actions may add `?next=`) | Login page; actions return you to `next` after sign-in |
| Not a member / wrong role | `notFound()` → 404 | "Not found" page |
| Validation | `ActionState { status: "error", fieldErrors }` | Inline field errors |
| Business rule | `DomainError` caught in the action → `errorState(message)` | Form-level message |
| Business rule with no form (plain `<form action>`) | `redirect('…?error=code')` | Notice banner read from `searchParams` |

Forms either use `useActionState(action, idleState)` (needs per-field errors) or
`<form action={voidAction}>` (fire-and-forget plus redirect). Both patterns exist;
match the surrounding file.

### 3. Where truth is written

| Write | Service | Also updates |
| --- | --- | --- |
| Sign up / sign in | `actions/auth.ts` + `auth.createSession` | `Session` row, cookie |
| Create / update party | `parties.createParty` / `updateParty` | `Party`, org `Membership` |
| Join | `parties.joinByInviteToken` / `requestToJoinPublicParty` | `Membership` (ACTIVE or PENDING) |
| Approve / decline / role | `parties.approveMembership` … | `Membership` |
| Create / vote / add option | `polls.createPoll`, `castVote`, `addOption` | `Poll`, `PollOption`, `Vote` |
| Close poll | `polls.closePoll` → `confirmWinner` | **transaction**: `Poll` + `Party.confirmedDate/Place` |
| Reopen date poll | `polls.reopenDatePoll` | **transaction**: delete `Vote`s, `Poll` round/status, clear `Party.confirmedDate` |
| Draw | `draw.runDraw` | **transaction**: claim `Party.rouletteUnlocked`, delete old `Draw`+`DrawAssignment`, create new (re-locks) |
| Unlock roulette | `draw.unlockRoulette` | `Party.rouletteUnlocked = true`; draws are untouched |
| Password change | `actions/auth.ts` | `User.passwordHash` + revoke other `Session`s |
| Name / username / email | `account.ts` (`updateFullName`, `updateIdentity`) | `User` row; an email change also retires outstanding reset links and notices the previous address; a uniqueness race is re-read per field |
| Password reset | `password-reset.ts` | **transaction**: `User.passwordHash`, delete every `Session`, delete the used token |
| Tour progress | `tour.ts` (`beginTour`, `setTourStep`, `dismissTour`, `completeTour`) | `TourProgress` row only |

## Domain model

`prisma/schema.prisma` is the source of truth. Eleven models:

```
User 1─┬─* Session                (opaque token hash, 30-day TTL)
       ├─* PasswordResetToken     (sha256 of an emailed link token, 60-minute TTL)
       ├─* Membership *─1 Party   (role: ORGANIZER|CO_ORGANIZER|MEMBER, status: ACTIVE|PENDING)
       ├─* Vote *─1 PollOption    (one row per (poll,user) — the vote is changeable)
       ├─* DrawAssignment         (giver/receiver of one gift exchange)
       └─1 TourProgress           (first-run tour step + status, one row per user)

Party 1─┬─* Membership
        ├─* Poll 1─* PollOption 1─* Vote
        └─1 Draw 1─* DrawAssignment
```

Field semantics that are easy to get wrong:

| Field | Type | Meaning |
| --- | --- | --- |
| `User.email` | `String?` | Lowercased at the schema boundary; `NULL` for accounts created before email existed. Unique, and Postgres allows many `NULL`s |
| `PasswordResetToken.tokenHash` | `String @unique` | SHA-256 of the token in the emailed link. The row is deleted when the link is used |
| `Party.visibility` | `String` | `PRIVATE` (invite link only) or `PUBLIC` (listed) |
| `Party.joinPolicy` | `String` | `OPEN` or `APPROVAL`; forced to `OPEN` for private parties by `effectiveJoinPolicy` |
| `Party.confirmedDate` | `String?` | `YYYY-MM-DD`, **not** a timestamp. Never apply a time zone |
| `Party.confirmedPlace` | `String?` | Copied from the winning place-poll option label |
| `Party.inviteToken` | `String @unique` | 16 random bytes, base64url (`newInviteToken`) |
| `Membership.role` | `String` | The creator is `ORGANIZER`; it cannot be changed or transferred |
| `Poll.round` | `Int` | Bumped by `reopenDatePoll`; drives the "round 2" title |
| `Poll.confirmedOptionId` | `String?` | The winner; set only when a poll closes |
| `PollOption.position` | `Int` | 0-based, unique per poll; new options append at max+1 |
| `DrawAssignment` | — | `@@unique([drawId, giverId])` guarantees one gift per giver |

"Enums" are plain text columns, kept that way on purpose. Their allowed values live in
`src/lib/enums.ts` **only** — never inline a string union in a service or a page.

## Invariants the system depends on

These are enforced in code and, where possible, in the database. Breaking one is a bug
even if the UI looks fine.

1. **One date poll per party.** Partial unique index `poll_one_date_per_party`
   (`prisma/migrations/0_init/migration.sql`, appended by hand) plus a
   pre-check in `createPoll` for a friendly message. Place/other polls are unlimited.
2. **Non-members see 404, not 403.** `requireActiveParty` uses `notFound()`. Pending
   members may see the party shell but not its polls, members, or details.
3. **Closing a poll needs votes.** Zero votes → refuse (`no_votes`). A unique top count
   closes immediately. A tie keeps the poll open and offers the organizer the tied
   options (`confirmOption`).
4. **Confirming a date or place is transactional** with closing the poll.
5. **Reopening a date poll unpins the confirmed date** and deletes its votes; the
   confirmed *place* is untouched.
6. **A roulette starts locked; one unlock permits exactly one draw.** `runDraw` claims
   the unlock with a conditional update, covers every ACTIVE member, nobody draws
   themselves, it needs at least two members, and the old draw is deleted in the same
   transaction — so a successful draw re-locks. Unlocking only flips the flag: the
   current assignment stays readable until a new draw replaces it.
7. **A member can read only their own assignment.** `getDrawSummary` deliberately
   returns counts, not receivers.
8. **`(partyId, userId)` is unique**; the P2002 race on join is caught and re-read
   instead of surfacing an error.
9. **Dates are strings.** Compare with `>=` on `YYYY-MM-DD`; sort with `localeCompare`.
10. **Passwords never round-trip.** bcrypt cost 12; the session cookie stores a random
    token and the DB stores only its SHA-256.
11. **Colours come only from the `--pp-*` tokens** in `src/app/globals.css`. A raw
    palette utility (`bg-white`, `text-slate-700`) is a bug; `test/theme.test.ts` fails
    on it.
12. **A reset link is single-use and hashed at rest.** Only the SHA-256 of the token is
    stored. The row is deleted inside the same transaction that changes the password,
    so a replayed link finds nothing, and every session is revoked.
13. **Tour progress changes only through the tour.** Advancing, closing, and finishing
    write `TourProgress`; nothing derives completion from parties, votes, or draws, so the
    walkthrough never flags what a user did on their own.

## Cross-cutting concerns

**Auth.** `src/server/auth.ts`. Cookie `pp_session` (`HttpOnly`, `SameSite=Lax`,
`Secure` in production) holds 32 random bytes; `Session.tokenHash` holds SHA-256 of it.
`getCurrentSession()` is read-only and safe in Server Components; `createSession` /
`destroySession` write cookies and are Server-Action-only. Expired sessions are deleted
lazily on read. Password changes call `revokeOtherSessions`. Account details
(name, username, email) are normalised and uniqueness-checked in `account.ts` and
need only the session, not the password again.

**Access.** `src/server/access.ts`. Three levels — `requireActiveParty` (any ACTIVE
member), `requirePartyManager` (ORGANIZER or CO_ORGANIZER), `requirePartyLead`
(ORGANIZER only). Role predicates live in `lib/enums.ts` (`canManageParty`,
`isLeadOrganizer`). Pages *and* actions both call these: pages for rendering, actions
because a page guard is not a security boundary for a POST.

**Theming.** Colours are semantic tokens, never palette utilities. `src/app/globals.css`
declares 25 `--pp-*` variables three times — `:root` (light, the default),
`[data-theme="medium"]`, and `[data-theme="dark"]` — plus one `@theme inline` block that
maps them to Tailwind utilities (`--color-surface: var(--pp-surface)` → `bg-surface`,
`text-ink-muted`, `border-line`). Because `@theme inline` emits `var(--pp-*)` instead of
a literal colour, swapping `data-theme` repaints immediately. The chain is: `pp_theme`
cookie → `getTheme()` in `src/server/theme.ts` (a `cache()`d `cookies()` read shared
with `generateViewport`) → `data-theme` on `<html>` in `src/app/layout.tsx` → CSS
variables → utilities. The cookie goes through `parseThemeCookie`, an allow-list that
falls back to `light`, because a cookie is user input. It is deliberately **not**
`HttpOnly`: the switch writes it and the preference is not a secret. The root layout is
not re-rendered on client-side navigation, so `ThemeSwitch` sets
`document.documentElement.dataset.theme` and the cookie itself — no `router.refresh()`,
no round trip. `getTheme()` is the documented exception to the rule that only `auth.ts`
and `access.ts` touch Next request APIs.

**First-run tour.** `src/lib/tour.ts` is the single ordered list of steps; a step id
is persisted, never an index, so reordering cannot move a user. `TourProgress` (one row
per user, cascade on delete) holds the step and a status from `TOUR_STATUSES` in
`src/lib/enums.ts`: a missing row means never started, `PENDING` auto-opens, and
`IN_PROGRESS` / `DISMISSED` / `COMPLETED` never auto-open again. `(app)/layout.tsx`
reads the row plus the user's first ACTIVE membership and resolves the plan; a step whose
gate (party, manager, lead) is unmet becomes an explainer instead of a 404. The overlay is
deliberately non-modal — no scrim, no focus trap — and its four actions only write the
resume row. Demo seed users start `COMPLETED`; `e2e/helpers.ts` closes the tour after
sign-up unless the spec opts in.

**Validation.** `zod` schemas in `src/lib/validation.ts` (auth) and
`src/lib/party-validation.ts` (parties); a hand-written parser in
`src/lib/poll-validation.ts` (it normalises poll options: sorting/deduping dates,
trimming labels, enforcing 2–8 options, 100-char labels, 120-char topics).
Validation never lives in a page. Actions translate a `ZodError` with
`fieldErrorsFrom()` from `src/lib/action-state.ts`.

**Mail.** `src/server/mail.ts` is the only outbound path: `sendPasswordResetEmail`
goes through a transport resolved per call. An explicit `MAIL_TRANSPORT` wins;
otherwise development and tests use the `outbox`, and every other environment picks
`resend` when `RESEND_API_KEY` is set, `smtp` when only `SMTP_URL` is set, and
refuses with a `MailConfigError` when neither is — so a missing key is never
reported as a missing `SMTP_URL`. `EMAIL_FROM` (or the
older `MAIL_FROM`) is the verified sender for either real transport. `smtp` needs
`SMTP_URL` and forces STARTTLS; `resend` posts to the Resend HTTP API, which is the
one to use on a serverless host — there is no SMTP handshake to survive a function
that returns; `outbox` appends JSON lines to `MAIL_OUTBOX_PATH` and is refused when
`NODE_ENV=production`. The E2E suite uses the outbox as its inbox
(`e2e/outbox.ts`). Nothing is queued — a send is awaited with a 5–10 s timeout, and a
transport fault is logged without changing the response, so the *answer* never reveals
which addresses have accounts. The work still differs — a known address writes a row
and waits on the mail server — so a stopwatch can tell the two apart; that is an
accepted residual for a single-server MVP. A misconfiguration is different from a send
fault: `MailConfigError` is rethrown so a broken deployment fails loudly instead of
claiming it sent a link. Links are built from `APP_ORIGIN`, required in production so a
forged `Host` header cannot redirect them.

**Accepted security residuals.** Sign-up answers "That email is already registered",
which is a direct account-existence oracle, chosen for usability the same way the
username message already is — the reset endpoint keeps a constant answer. A reset
request for a known address is also slower than for an unknown one, so a stopwatch can
separate them. And a sign-in racing a reset can insert its own `Session` after the
revoke, so "signed out everywhere" is not absolute against someone who already holds
the password. All three are known costs of this MVP, not oversights.

**Errors.** `DomainError(code, message)` in `src/server/errors.ts` means "the user did
something the rules forbid". Actions catch it and turn it into an `ActionState` message
(forms) or a `?error=` redirect (plain forms). Anything else throws and becomes a 500 —
which is correct, because it is a bug.

**Caching and freshness.** All pages are dynamic (they read cookies). After a write,
the action calls `revalidatePath` for every route that shows the changed data, then
redirects. When adding a write, ask: *which pages show this?* and invalidate each one.
`revalidatePath("/parties")` plus the specific party is the usual pair.

The `(app)` loading boundary only helps a soft navigation. A cold first hop into `(app)`
has no shell yet: the layout's own `requireUser`, theme and tour awaits happen before
anything can paint, so that first paint is still whatever the server sends.

Because the shell is already streaming when a page throws `notFound()`, the response is
**HTTP 200 with the not-found page** rather than a 404. The guarantee that matters is that
it stays indistinguishable from a party that does not exist — same status, same page —
and never 403; `e2e/parties.spec.ts` asserts exactly that.

**Rate limiting.** `src/server/rate-limit.ts`, in-memory: 10 sign-in failures per
`username+IP` per 5 minutes, and 5 reset requests per `email+IP` per 15 minutes.
Resets on restart, and `signUpAction` is not throttled at all. Because reset keys
carry caller-supplied text, the map is capped at 10 000 keys: it drops expired
buckets, then the oldest bucket that is not currently blocking, and once every
bucket is blocking it fails closed rather than growing. Both reset paths also have a
per-IP ceiling (50 requests, 30 submissions per 15 minutes). The test helpers
`resetAllRateLimits()` and `rateLimitEntryCount()` exist because the map is module
state.

**Time.** `todayIsoDate()` formats in the server's local zone. The MVP treats a party
date as a plain calendar day; no UTC conversion anywhere.

## Request lifecycle: a full example

Creating a party and confirming a date:

```
1. GET /parties/new           → requireUser → <CreatePartyForm/> (client)
2. submit                     → createPartyAction (actions/parties.ts:25)
                                zod parse → createParty (server/parties.ts:21)
                                Party + ORGANIZER Membership in one nested create
                                revalidatePath('/parties') → redirect('/parties/<id>')
3. GET /parties/<id>          → requireUser, getPartyMembership, members list
4. GET /parties/<id>/polls/new → requirePartyManager → <PollForm/> (client)
5. submit                     → createPollAction (actions/polls.ts:30)
                                requirePartyManager → parsePollInput → createPoll
                                (DATE: pre-check + partial unique index)
                                revalidatePath x2 → redirect('/parties/<id>/polls/<pollId>')
6. vote (member)              → castVoteAction → requireActiveParty → castVote
7. close (manager)            → closePollAction → requirePartyManager → closePoll
                                → confirmWinner transaction writes Party.confirmedDate
                                → revalidatePath(party, polls, poll) → redirect(poll)
8. GET /calendar              → requireUser → listConfirmedDates → month grid
```

## Where the architecture will push back

These are deliberate MVP boundaries, not oversights. Confirm with the product owner
before crossing them:

- No `middleware.ts`; there is no global auth gate to extend.
- No API routes; anything that needs a public HTTP endpoint is a new design decision.
- No notifications or real-time updates: the password-reset link is the only outbound
  mail, and everything else is pull-only. There is no queue, so a slow SMTP server
  slows that one request.
- No way to leave or delete a party (`README.md` states this explicitly).
- One Postgres database for every function; a long transaction holds a connection and a pooler slot.
- In-memory rate limiting does not survive a restart or scale past one process.
