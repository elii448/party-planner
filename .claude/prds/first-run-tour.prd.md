# First-Run Tour

## Problem
A new account lands on an empty `/parties` page with no instruction. Party Planner's
value lives in five surfaces — parties, polls, calendar, roulettes, and account/theme —
but a first-time user has no party, so the poll, member, and draw screens are invisible
until they have already learned how to create one. The cost is a stalled first party:
the user does not know that one date poll exists per party, that closing a poll confirms
the date, or that the gift draw is hidden inside a party. They either stop, or they ask
the organizer to explain the app.

## Evidence
- Direct request (2026-12-04): "we cannot assume that first time users know how to use
  the app", with an explicit ask that a walkthrough survive interruption and be
  resumable later.
- Codebase observation: sign-up redirects straight to `/parties` with no onboarding of
  any kind; the empty state is the only guidance in the product, and it explains one
  action, not the feature set.
- First-hand experience: the requester has watched first-time users stall on the empty
  party list.
- No quantitative baseline (tour completion, time to first party, drop-off step).
- Assumption — needs validation with real first-time users: a short guided tour raises
  the rate at which a new account creates or joins a party and runs a poll.

## Users
- **Primary**: a first-time signed-in user who has just created an account and has no
  party yet. Trigger: they reach the party list for the first time and do not know what
  to do next.
- **Secondary**: a signed-in user who closed the tour earlier, or who wants a refresher
  later; they re-enter through a permanent entry point rather than a prompt.
- **Not for**: login, sign-up, and password-reset pages — those are explicitly excluded
  from this walkthrough. Also not for returning experts: the tour opens by itself at
  most once per account.

## Hypothesis
We believe **a short, resumable tour over the real screens** will **teach a first-time
user what every part of the app does and how the pieces connect**, for **new accounts
with no party and no context**.
We'll know we're right when **a first-time user finishes the tour and then creates or
joins a party and runs a poll without asking how** — and when the tour can be closed at
any step and resumed later without losing the place.

## Success Metrics
| Metric | Target | How measured |
|---|---|---|
| First-time users who finish the tour | ≥ 50% of accounts that start it | Manual observation during the trial; no analytics backend in the MVP |
| Tour progress lost after an interruption | 0 | Restart the app mid-tour, reload, sign out and back in, and resume from a second browser; the step is unchanged |
| Time to first party for a first-time user | ≤ 2 minutes from finishing the tour | Observed in a moderated first-run session |
| "How do I…" questions during the trial party | 0 | Host notes any question the tour should have answered |
| Existing flows disturbed by the tour | 0 | The existing end-to-end and smoke suites stay green |

## Scope
**MVP**
- **First-run entry.** The tour opens by itself once for a first-time user arriving after
  account creation. It never reopens by itself; a permanent "Take the tour" entry on the
  party list and on the account page reopens or resumes it.
- **Nine-step walkthrough over the real app**, not a separate help site:
  1. Parties — your parties, public parties, badges, and the new-party action.
  2. New party — name, details, private/public visibility, and join policy.
  3. Party overview — confirmed date and place, poll links, the invite link, and the
     member list.
  4. Polls — voting, changing a vote, live results for organizers, closing and
     confirming a winner, ties, and reopening a date poll.
  5. Calendar — the month grid, previous/next month, coming up, and past.
  6. Roulette — running the gift draw, seeing only your own assignment, and redrawing.
  7. Members — approving and declining requests and promoting co-organizers.
  8. Party settings — name, details, visibility, and join policy for the organizer.
  9. Account — profile, password change, and the light/medium/dark theme switch.
- **Resumable progress.** The current step is stored per account, so it survives a
  reload, a sign-out, and a different device. Closing the tour keeps the place; finishing
  it stops future auto-open; reopening after finishing starts again from step one.
- **Graceful gating.** A user with no party, or a plain member viewing organizer-only
  screens, sees the same step as an explanation of what appears once they have the right
  party or role — never a not-found page.
- **Dismissible and non-blocking.** The tour can be closed at any step, including the
  first, and never traps the user inside it.
- **No achievement tracking.** The tour does not mark steps done because the user has
  already created a party, voted, or run a draw. It is one linear first-time
  walkthrough, exactly as requested.

**Out of scope**
- Login, sign-up, forgot-password, and reset-password guidance — explicitly excluded.
- Per-action tooltips, hotspots, checklists, or "what's new" tours.
- Video, illustrations, or screenshots — the walkthrough points at the real screens.
- Demo-data creation to make every screen reachable; empty states are explained instead.
- Analytics, event tracking, or a completion dashboard.
- Per-party tours, role-specific tour variants, or a tour editor.
- Localization and right-to-left support.
- Email or push reminders to finish the tour.

## Delivery Milestones
<!-- Business outcomes, not engineering tasks. The engineering plan is plans/first-run-tour.md. -->
<!-- Status: pending | in-progress | complete -->

| # | Milestone | Outcome | Status | Plan |
|---|---|---|---|---|
| 1 | Persistent, resumable tour state | A first-time user's step survives a reload, a sign-out, and a second device. | complete | `plans/first-run-tour.md` |
| 2 | Guided walkthrough on the real screens | A first-time user sees all nine features explained in place, can close at any step, and can reopen from a permanent entry. | complete | `plans/first-run-tour.md` |
| 3 | Empty and role-gated screens explained | A new account with no party, and a member without organizer rights, are never shown a broken or missing screen by the tour. | complete | `plans/first-run-tour.md` |
| 4 | Existing flows unaffected | The tour does not disrupt demo data, the existing end-to-end suite, or the smoke walk. | complete | `plans/first-run-tour.md` |

## Resolved Questions
- [x] Pre-existing accounts do not auto-open. Only a missing row or `PENDING` auto-opens;
      seeded demo accounts start `COMPLETED` and use the permanent entry.
- [x] Nine steps stays. Members and settings remain separate; roulette + roulettes are
      already one step.
- [x] The invite/join landing is explained inside the party-overview step; it is not a
      separate stop.
- [x] "Take the tour" after finishing replays from the first step.
- [x] The last step is the completion state; there is no extra "you're all set" screen.
- [x] Moderated observation is the metric for the MVP; there is no analytics pipeline.

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| The tour interrupts users who already understand the app | Medium | Medium | Open by itself at most once; dismissible at every step; permanent entry is opt-in afterwards |
| The overlay covers the bottom navigation or page actions on a phone, especially at 390 px | Medium | High | Non-modal step card positioned above the navigation, verified at the mobile width and against the existing end-to-end suite before content is written |
| A new user without a party is walked into screens that do not exist | High | High | Every unavailable step degrades to an explanation of when it appears, never a not-found page |
| A plain member is shown organizer-only screens they cannot open | Medium | Medium | Steps carry a role gate; members see an explanation instead of a 404 |
| Progress is lost when the app is interrupted, which is the exact case the requester called out | Medium | High | Progress is stored per account, not per browser; verified across reload, sign-out, and a second device |
| The tour creeps into analytics, checklists, or per-action tooltips | High | Medium | The MVP is one linear walkthrough; new ideas go to the backlog |
| The tour drifts from the real app as screens change | Medium | Medium | Steps point at real routes and copy lives with the product code; no duplicated screenshots or separate help pages |
| Demo data or the existing test suites start failing because the tour opens during them | Medium | High | Treat seeded demo users as returning users and make the test sign-up path close the tour; the full suites are the gate |
| Users finish the tour but still cannot start a party | Low | Medium | The first two steps end on the new-party action; validate with a real first-time session before calling the milestone done |

---
*Status: APPROVED — implemented. Engineering plan: `plans/first-run-tour.md`.
Verification: `pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e && pnpm smoke`
(140 Vitest tests, 25 E2E tests, 15 smoke steps).*
