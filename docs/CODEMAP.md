# Codemap

Every file that matters, what it owns, and where to start for a given change.
Line numbers are accurate as of the last commit; if they drift, the symbol names are
stable enough to grep.

Legend: **RSC** = React Server Component, **CC** = client component (`"use client"`),
**SA** = Server Action (`"use server"`), **SVC** = server service, **LIB** = pure module.

## Routes

| URL | File | Guard | Purpose |
| --- | --- | --- | --- |
| `/` | `src/app/page.tsx` | none | Redirect to `/parties` or `/login` |
| `/login` | `src/app/(auth)/login/page.tsx` | signed-out only | Sign in; honours `?next=` |
| `/signup` | `src/app/(auth)/signup/page.tsx` | signed-out only | Create account |
| `/forgot-password` | `src/app/(auth)/forgot-password/page.tsx` | none | Request a reset link; same answer for unknown addresses |
| `/reset-password/[token]` | `src/app/(auth)/reset-password/[token]/page.tsx` | none | Choose a new password, or the invalid-link state |
| `/parties` | `src/app/(app)/parties/page.tsx` | `requireUser` | My parties + public parties to join |
| `/parties/new` | `src/app/(app)/parties/new/page.tsx` | `requireUser` | Create party form |
| `/parties/[id]` | `src/app/(app)/parties/[id]/page.tsx` | membership, PENDING branch | Overview: confirmed details with row poll actions, members, invite link |
| `/parties/[id]/polls` | `.../polls/page.tsx` | `requireActiveParty` | Active poll list, create link (managers) |
| `/parties/[id]/polls/new` | `.../polls/new/page.tsx` | `requirePartyManager` | Create date/place/other poll (`?type=` preselects) |
| `/parties/[id]/polls/[pollId]` | `.../polls/[pollId]/page.tsx` | `requireActiveParty` | Vote, live results, close/tie/reopen |
| `/parties/[id]/roulette` | `.../roulette/page.tsx` | `requireActiveParty` | Starts locked; unlock + run draw (managers), see own assignment |
| `/parties/[id]/members` | `.../members/page.tsx` | `requirePartyManager` | Approve/decline/roles |
| `/parties/[id]/settings` | `.../settings/page.tsx` | `requirePartyLead` | Name, details, visibility, join policy |
| `/join/[token]` | `src/app/(app)/join/[token]/page.tsx` | `requireUser` | Invite landing; join button |
| `/calendar` | `src/app/(app)/calendar/page.tsx` | `requireUser` | Month grid + coming up/past (`?month=YYYY-MM`) |
| `/roulettes` | `src/app/(app)/roulettes/page.tsx` | `requireUser` | Every party's draw, own assignment only |
| `/account` | `src/app/(app)/account/page.tsx` | `requireUser` | Profile, sign-in details, password, tour |
| `*` | `src/app/not-found.tsx` | — | 404 page (also what non-members get) |

Route groups: `(auth)` adds no chrome, `(app)` adds `requireUser` + header + bottom nav
(`src/app/(app)/layout.tsx`). Root layout: `src/app/layout.tsx` (sets `data-theme` from
the `pp_theme` cookie); global styles: `src/app/globals.css` (Tailwind import, the three
`--pp-*` token blocks, and the `@theme inline` colour mapping).

The `(app)` segment has a loading boundary: `src/app/(app)/loading.tsx` streams
`PageSkeleton` from `src/components/skeleton.tsx` while a soft navigation's page segment
resolves. The `(app)` layout — header, bottom nav, tour — stays mounted.

## Server Actions — every write in the app

| Action | File:line | Guard | Service calls |
| --- | --- | --- | --- |
| `signUpAction` | `src/server/actions/auth.ts:33` | — | `hashPassword`, `prisma.user.create`, `createSession` |
| `signInAction` | `.../auth.ts:76` | rate limit | `verifyPassword`, `createSession` |
| `signOutAction` | `.../auth.ts:112` | — | `destroySession` |
| `changePasswordAction` | `.../auth.ts:117` | `getCurrentSession` | `hashPassword`, `revokeOtherSessions` |
| `requestPasswordResetAction` | `.../auth.ts:199` | rate limit | `requestPasswordReset` → `sendPasswordResetEmail` |
| `resetPasswordAction` | `.../auth.ts:230` | emailed token | `resetPasswordWithToken` |
| `createPartyAction` | `.../parties.ts:25` | `getCurrentUser` | `createParty` |
| `updatePartyAction` | `.../parties.ts:50` | `requirePartyLead` | `updateParty` |
| `joinByInviteAction` | `.../parties.ts:80` | `getCurrentUser` | `joinByInviteToken` |
| `requestToJoinAction` | `.../parties.ts:93` | `getCurrentUser` | `requestToJoinPublicParty` |
| `approveMemberAction` | `.../parties.ts:106` | `requirePartyManager` | `approveMembership` |
| `declineMemberAction` | `.../parties.ts:120` | `requirePartyManager` | `declineMembership` |
| `setMemberRoleAction` | `.../parties.ts:134` | `requirePartyLead` | `setMemberRole` |
| `createPollAction` | `.../polls.ts:30` | `requirePartyManager` | `parsePollInput`, `createPoll` |
| `addOptionAction` | `.../polls.ts:63` | `requirePartyManager` | `addOption` |
| `castVoteAction` | `.../polls.ts:91` | `requireActiveParty` | `castVote` |
| `closePollAction` | `.../polls.ts:110` | `requirePartyManager` | `closePoll` |
| `reopenDatePollAction` | `.../polls.ts:127` | `requirePartyManager` | `reopenDatePoll` |
| `confirmOptionAction` | `.../polls.ts:146` | `requirePartyManager` | `confirmOption` |
| `runDrawAction` | `.../draw.ts:11` | `requirePartyManager` | `runDraw`; `ROULETTE_LOCKED` → `?error=roulette_locked` |
| `unlockRouletteAction` | `.../draw.ts:43` | `requirePartyManager` | `unlockRoulette` |
| `beginTourAction` | `.../tour.ts:23` | `getCurrentUser` | `beginTour` |
| `setTourStepAction` | `.../tour.ts:31` | `getCurrentUser` | `setTourStep` |
| `dismissTourAction` | `.../tour.ts:39` | `getCurrentUser` | `dismissTour` |
| `completeTourAction` | `.../tour.ts:47` | `getCurrentUser` | `completeTour` |
| `updateFullNameAction` | `.../account.ts:50` | `getCurrentUser` | `updateFullName` |
| `updateIdentityAction` | `.../account.ts:77` | `getCurrentUser` | `updateIdentity` |

Every action either redirects or returns an `ActionState`; the ones that do not
redirect (the auth actions that return `ActionState` after a password change, the two
account actions, and the four tour actions, which are fire-and-forget writes from the
overlay) revalidate only on a successful write. No action returns data to the client
beyond its `ActionState`.

## Services

| File | Exports | Notes |
| --- | --- | --- |
| `src/server/db.ts` | `prisma` | Singleton; reused across hot reloads |
| `src/server/auth.ts` | `hashPassword`, `verifyPassword`, `hashSessionToken`, `issueSession`, `resolveSessionByToken`, `createSession`, `getCurrentSession`, `getCurrentUser`, `requireUser`, `destroySession`, `revokeOtherSessions`, `SESSION_COOKIE`, `SESSION_TTL_MS` | One of only three files that touch Next request APIs — with `access.ts` and the deliberate `theme.ts` |
| `src/server/access.ts` | `getPartyMembership`, `requireActiveParty`, `requirePartyManager`, `requirePartyLead`, `listPartyMembers`, `listPendingRequests`, `listMyParties`, `listPublicParties`, `findPartyByInviteToken` | The 404-not-403 boundary |
| `src/server/account.ts` | `updateFullName`, `updateIdentity` | Account details: trimming, the unique username/email rule, `null` email, and the P2002 re-read |
| `src/server/theme.ts` | `getTheme` | `cache()`d `pp_theme` cookie read, shared by the root layout and `generateViewport`; deliberate request-API exception |
| `src/server/parties.ts` | `newInviteToken`, `createParty`, `updateParty`, `joinByInviteToken`, `requestToJoinPublicParty`, `approveMembership`, `declineMembership`, `setMemberRole`, `countPendingRequests` | Membership lifecycle |
| `src/server/polls.ts` | `listPolls`, `getPoll`, `findDatePoll`, `findOpenPlacePoll`, `createPoll`, `addOption`, `castVote`, `summarizePoll`, `findUserVote`, `closePoll`, `reopenDatePoll`, `confirmOption` | Active-poll queries, tallies, and the two transactions |
| `src/server/draw.ts` | `derangeIds`, `runDraw`, `unlockRoulette`, `getDrawSummary`, `getMyAssignment`, `listMyDraws` | `derangeIds` is pure and unit-tested; `runDraw` claims the one unlock in its transaction |
| `src/server/calendar.ts` | `listConfirmedDates` | Confirmed dates across active memberships |
| `src/server/errors.ts` | `DomainError` | Rule violation, safe to show the user |
| `src/server/rate-limit.ts` | `rateLimit`, `resetRateLimit`, `resetAllRateLimits`, `rateLimitEntryCount` | In-memory, single process, bounded map |
| `src/server/mail.ts` | `sendPasswordResetEmail`, `sendEmailChangedNotice`, `resolveTransport`, `DEFAULT_OUTBOX_PATH` | SMTP, Resend, or outbox, chosen per call; the outbox is refused in production |
| `src/server/password-reset.ts` | `requestPasswordReset`, `isResetTokenUsable`, `resetPasswordWithToken`, `RESET_TOKEN_TTL_MINUTES` | Hashed single-use tokens; revocation transaction |
| `src/server/tour.ts` | `getTourProgress`, `getTourFacts`, `beginTour`, `setTourStep`, `dismissTour`, `completeTour` | Per-account resume row; conditional PENDING -> IN_PROGRESS |

## Pure modules (the cheap place to test logic)

| File | Exports | Used by |
| --- | --- | --- |
| `src/lib/enums.ts` | `VISIBILITIES`, `JOIN_POLICIES`, `PARTY_ROLES`, `MEMBER_STATUSES`, `POLL_TYPES`, `POLL_STATUSES`, `is*` guards, `canManageParty`, `isLeadOrganizer` | Everything |
| `src/lib/validation.ts` | `signUpSchema`, `signInSchema`, `changePasswordSchema`, `forgotPasswordSchema`, `resetPasswordSchema` | Auth actions |
| `src/lib/party-validation.ts` | `createPartySchema`, `updatePartySchema`, `effectiveJoinPolicy` | Party actions/services |
| `src/lib/poll-validation.ts` | `parsePollInput`, `parseOptionLabel` | Poll creation/option actions |
| `src/lib/app-origin.ts` | `resolveAppOrigin`, `OriginResolution` | Forgot-password action; resolves `APP_ORIGIN`, treats a bare host as https, and names a refused value |
| `src/lib/action-state.ts` | `ActionState`, `idleState`, `errorState`, `successState`, `fieldErrorsFrom`, `readForm`, `safeRedirectPath` | Every action + form |
| `src/lib/format.ts` | `parsePartyDate`, `formatPartyDate`, `formatShortDate`, `formatMonth`, `todayIsoDate`, `isIsoDate`, `currentMonthKey`, `shiftMonthKey` | Pages, poll parsing |
| `src/lib/calendar.ts` | `WEEKDAY_LABELS`, `buildMonthGrid`, `chunkIntoWeeks`, `isMonthKey` | Calendar page/tests |
| `src/lib/labels.ts` | `roleLabel`, `pollTitle`, `optionLabel` | Pages |
| `src/lib/theme.ts` | `THEMES`, `Theme`, `DEFAULT_THEME`, `THEME_COOKIE`, `THEME_COOKIE_MAX_AGE`, `THEME_META`, `isTheme`, `parseThemeCookie`, `serializeThemeCookie` | Root layout, theme switch, tests |
| `src/lib/tour.ts` | `TOUR_STEP_IDS`, `TOUR_STEPS`, `resolveTourPlan`, `normalizeTourStepId`, `tourStepIndex`, `nextTourIndex`, `previousTourIndex` | Tour overlay, layout, tests |

## UI

| File | Kind | Purpose |
| --- | --- | --- |
| `src/components/ui.tsx` | RSC primitives | `cn`, `inputClass` (base + exactly one border variant: normal or error), `labelClass`, `primaryButtonClass`, `secondaryButtonClass`, `dangerButtonClass`, `smallButtonClass`, `iconButtonClass`, `cardClass`, `Field`, `TextareaField`, `RadioGroup`, `FormMessage`, `Card` (`tone`: `surface`, `brand`, `success`), `PageHeader`, `Badge`, `EmptyState`, `Notice`, `DefinitionRow` |
| `src/components/skeleton.tsx` | RSC | `Skeleton` placeholder block + `PageSkeleton`: one `role="status"` announcing "Loading page", every visual block inside an `aria-hidden` wrapper; token utilities, no client code |
| `src/components/link-pending.tsx` | CC | `PendingBar` (decorative, `data-pending` contract) + `LinkPending` (`useLinkStatus`); rendered inside a `relative` `<Link>` in the bottom nav and the poll card |
| `src/components/theme-switch.tsx` | CC | Three-way colour-theme radio group (light / medium / dark); sets `data-theme` and the `pp_theme` cookie, no server round trip |
| `src/components/submit-button.tsx` | CC | `SubmitButton` — `useFormStatus` pending state; `inline` variant for card forms |
| `src/components/app-nav.tsx` | CC | Fixed bottom nav: Parties / Calendar / Roulettes / Account; each link hosts `LinkPending` |
| `src/components/link-button.tsx` | RSC | `PrimaryLink`, `SecondaryLink` (link styled as a button) |
| `src/components/invite-link.tsx` | CC | Read-only invite URL + copy button (`#invite-link` id is used by E2E) |
| `src/app/(app)/**/*-form.tsx` | CC | `CreatePartyForm`, `PollForm`, `AddOptionForm`, `SettingsForm`, `LoginForm`, `SignUpForm`, `PasswordForm` — each wraps a SA in `useActionState` |
| `src/components/tour.tsx` | CC | `Tour` (non-modal step card) + `TourTrigger`; the trigger announces `pp:tour-open` |

## Database

| Path | Contents |
| --- | --- |
| `prisma/schema.prisma` | 10 models, relations, indexes (source of truth) |
| `prisma/migrations/0_init/migration.sql` | Postgres baseline: every table and index, generated by `migrate diff`, plus the hand-written partial unique index |
| `prisma/migrations/migration_lock.toml` | Pins the migration dialect to `postgresql` |
| `prisma/seed.ts` | Demo data: `ada`/`grace`/`alan`, password `party1234`, party "Ada's 30th", invite `ada-30th-demo-invite` |
| `scripts/db-reset.ts` + `db-reset-guard.ts` | Empties a `*_test`/`*_e2e`/`*_smoke` database before migrations run; the destructive guard is unit-tested |

## "I want to…" → start here

| Goal | Files to touch |
| --- | --- |
| Add a page | new `src/app/(app)/<route>/page.tsx` (+ `metadata`, `requireUser`/access guard) and a nav entry in `components/app-nav.tsx` if it is top-level |
| Add a write | new action in `src/server/actions/<domain>.ts` → service in `src/server/<domain>.ts` → form (CC with `useActionState`) or plain `<form action>` in the page |
| Change a rule (e.g. poll options limit) | `src/lib/poll-validation.ts` **and** the matching service check in `src/server/polls.ts`; add a case to `test/polls.test.ts` |
| Change permissions | `src/lib/enums.ts` predicates + the guard call in the page/action (`requirePartyManager` vs `requirePartyLead`) + `test/access.test.ts` |
| Add a field to a party | `prisma/schema.prisma` → `pnpm db:migrate --name <change>` → `createPartySchema` → `createParty`/`updateParty` → settings form + party page → tests |
| Change what a date looks like | `src/lib/format.ts` `formatPartyDate` (never change the stored `YYYY-MM-DD` format) |
| Add a poll type | `POLL_TYPES` in `src/lib/enums.ts` → `pollTitle`/`optionLabel` in `src/lib/labels.ts` → option rendering/validation → poll form UI → tests |
| Touch the draw algorithm | `derangeIds` in `src/server/draw.ts` + `test/draw.test.ts` |
| Change the draw lifecycle (lock, unlock, redraw) | `runDraw`/`unlockRoulette` in `src/server/draw.ts` + `src/server/actions/draw.ts` (both `requirePartyManager`) + `test/draw.test.ts` + `e2e/draw.spec.ts` |
| Change auth/session behaviour | `src/server/auth.ts` + `src/server/actions/auth.ts` + `test/auth.test.ts`; cookie flags are security-sensitive |
| Change account details (name, username, email) | `src/server/account.ts` + `src/server/actions/account.ts` + `test/account.test.ts`; username and email are unique columns |
| Change the styling of a primitive | `src/components/ui.tsx` for the primitive; colours come from the `--pp-*` tokens in `src/app/globals.css` |
| Add a test | functional: `test/<domain>.test.ts`; E2E: `e2e/<flow>.spec.ts` |
| Change CI/runtime config | `next.config.ts`, `playwright.config.ts`, `vitest.config.mts`, `package.json` |
| Change the first-run tour | `src/lib/tour.ts` (order + copy) -> `src/components/tour.tsx` (control) -> `test/tour.test.ts` + `e2e/tour.spec.ts` |

## Tests

| Path | Level | Covers |
| --- | --- | --- |
| `test/access.test.ts` | functional | 404 semantics, member lists, pending counts |
| `test/auth.test.ts` | functional | bcrypt hashing, session issue/resolve/expire/revoke |
| `test/account.test.ts` | functional | full-name rule, username/email uniqueness, `null` email, unchanged, P2002 race |
| `test/calendar.test.ts` | unit + functional | month grid math, `listConfirmedDates` |
| `test/draw.test.ts` | unit + functional | derangement properties, lock lifecycle (starts locked, one draw per unlock, re-lock), replace-on-rerun, assignment privacy |
| `test/parties.test.ts` | functional | create, join policies, approval, roles, lists |
| `test/polls.test.ts` | unit + functional | option parsing, one-date-poll rule, voting, closing, ties, adding options |
| `test/rate-limit.test.ts` | unit | window, reset, entry cap |
| `test/reopen.test.ts` | functional | reopen clears votes/unpins date, place untouched |
| `test/theme.test.ts` | unit | cookie allow-list/serialisation, token parity and contrast, source scan for raw palette utilities |
| `test/loading.test.ts` | unit | `PageSkeleton` markup (one status region, one `sr-only` announcement, token classes, reduced motion, generic copy) + source scans for the route file and the pending wiring |
| `test/link-pending.test.ts` | unit | `PendingBar` both states: decorative, `data-pending`, pulse while pending, `opacity-0` when idle |
| `test/password-reset.test.ts` | functional | email column: stored, many nulls, unique |
| `test/reset-flow.test.ts` | functional | hashed at rest, single use, expiry, revoke-all, unknown-address no-op |
| `test/mail.test.ts` | unit | outbox line shape, production refusal, SMTP config guard, email-changed notice |
| `test/validation.test.ts` | unit | email required, trimmed, lowercased |
| `test/app-origin.test.ts` | unit | `APP_ORIGIN` resolution: bare host, quotes, https in production, loopback refusal, dev-only header fallback |
| `e2e/auth.spec.ts` | E2E | sign up → sign out → sign in → change password; validation |
| `e2e/account.spec.ts` | E2E | full name, username (then sign-in with it), email change/clear, taken username, validation |
| `e2e/parties.spec.ts` | E2E | private invite-only join; public approval flow |
| `e2e/polls.spec.ts` | E2E | row-created date/place polls, active-only list, revote/repoll, tie pick |
| `e2e/draw.spec.ts` | E2E | locked start, unlock → draw → re-lock, stale run refused, late joiner notice, member sees only own assignment |
| `e2e/calendar.spec.ts` | E2E | confirmed date on calendar; reopen unpins it |
| `e2e/theme.spec.ts` | E2E | server-rendered `data-theme`, JS-disabled first paint, switch + cookie persistence, three palettes, 390 px header |
| `e2e/password-reset.spec.ts` | E2E | enumeration-safe request, emailed link round trip, sign-out everywhere, single use |
| `e2e/loading.spec.ts` | E2E | soft navigation with the RSC payload held: `[data-pending="true"]` visible, then Calendar |
| `e2e/outbox.ts` | support | reads the dev server's mail outbox; the E2E inbox |
| `e2e/helpers.ts` | support | `signUp` (closes the auto-opened tour unless `keepTour`), `createParty`, `uniqueUsername`, `E2E_BASE_URL` |
| `test/tour.test.ts` | unit | Step ids, gating, explainer fallback, start index, clamping |
| `test/tour-progress.test.ts` | functional | Conditional transitions, stale-state normalisation, first active party facts |
| `e2e/tour.spec.ts` | E2E | Auto-open, advance/navigate, close and resume, second-context resume, finish and replay |
| `test/factories.ts` | support | `createTestUser` (bcrypt cost 4 for speed) |
| `test/db.ts` | support | `resetDatabase` (FK-safe truncation) |
| `test/database-urls.ts` | support | the three throwaway Postgres URLs (overridable by env) |
| `test/setup.ts` / `test/global-setup.ts` | support | point `DATABASE_URL` at `party_planner_test`, empty its schema, migrate once |
| `test/database.test.ts` | functional | the Postgres spec: provider, baseline SQL, partial index, enum columns |
| `test/db-reset.test.ts` | functional | the destructive-reset guard: hosts, schemas, database names |

## Conventions (match these when editing)

- **Files**: kebab-case for components/forms, camelCase for modules exporting functions,
  route folders are Next conventions (`[id]`, `(app)`). One component per file unless it
  is a variant of a `ui.tsx` primitive.
- **Imports**: always the `@/` alias, grouped Node → external → `@/lib|components|server`,
  blank line between groups (see any file).
- **Server vs client**: default is server. Add `"use client"` only for hooks
  (`useActionState`, `useFormStatus`, `usePathname`, `useLinkStatus`) or browser APIs. Never fetch data in
  a client component.
- **Typing**: `strict` is on. Prisma "enums" are `string`; cast with the `PartyRole` /
  `PollType` types from `lib/enums.ts` at the boundary. Prefer `satisfies Prisma.XInclude`
  for reusable includes (`polls.ts:12`, `draw.ts:42`).
- **Errors**: throw `DomainError` for rule violations; anything else is a 500 on purpose.
- **Dates**: `YYYY-MM-DD` strings in, `formatPartyDate` out. `date-fns` for math.
- **Comments**: explain *why*, not *what*; the codebase uses them sparingly and they are
  accurate — keep them that way when you edit nearby code.
- **Commits**: Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`), subject
  in imperative mood, body explains the rule being enforced. Branch from `main`.

## Generated / do not edit

- `.next/`, `test-results/`, `playwright-report/`, `tsconfig.tsbuildinfo`, `next-env.d.ts`
- `node_modules/.prisma` and `@prisma/client` (run `pnpm db:generate`)
- `.dev/` — local WSL helper scripts and screenshots, gitignored, not part of the product
