# Party Planner

## Problem
Casual hosts coordinate a party's date, place, guest list, confirmed details, and gift exchange across group chats, chat polls, and separate draw sites. Decisions get buried in the thread, confirmed details are re-asked, and the host becomes the single point of repetition. The cost is the host's time and attention, plus guests missing or misremembering the plan.

## Evidence
- First-hand experience: the requester organizes these parties and carries the coordination load (PRD framing conversation, 2026-12-04).
- Observed behavior: lost polls, repeated questions about confirmed details, and manual guest tracking in the requester's group chats.
- No quantitative baseline (thread length, polls per party, time to confirm).
- Assumption — needs validation via a real party run: a group will accept a new app in place of the chat thread rather than treating it as extra work.

## Users
- **Primary**: the volunteer party organizer — a friend, family member, or coworker planning a party (birthday, reunion, holiday, gift exchange) for a known group, whether private or open to a wider audience. Trigger: they decide to host and must settle a date and place with the group, then hold the plan and the gift draw together.
- **Not for**: professional event planners, ticketed or large public events, and large-scale event operations — the product assumes casual, small-group parties, private or public.

## Hypothesis
We believe **one party workspace — invite by link or public discovery, date/place/other polls, confirmed details, calendar, and a gift draw** will **replace the scattered chat-poll, guest-list, and separate-draw workflow** for **casual hosts and their groups**.
We'll know we're right when **the organizer's group runs the next 3 parties end-to-end in the app — invite, polls, confirmed date/place, gift draw — with no fallback to chat polls or a separate draw site**.

## Success Metrics
| Metric | Target | How measured |
|---|---|---|
| Parties run end-to-end in-app | 3 | Manual log after each party: invite, poll, confirmation, and gift draw all completed in-app |
| Fallbacks to chat polls or a separate draw site | 0 | Host records any fallback used per party |

## Scope
**MVP** — thin coverage of all four tabs, plus mobile-browser support:
- Accounts: create an account with full name and username, set a password, log in, and change the password while signed in. Passwords are stored encrypted, never in plaintext, and login validates the entered password against the stored value.
- Parties and visibility: an organizer creates a party and sets it **private** or **public**. Private parties are visible only to their members and joinable only through the invite link. Public parties are discoverable by all users; the organizer chooses **open join** (anyone can join) or **approval required** (organizers approve or decline requests). The organizer can promote a member to co-organizer.
- Polls: organizers (including co-organizers) create polls.
  - **Date poll** — exactly one per party; options are explicit dates; members vote; the winning date becomes the party's confirmed date.
  - **Place poll** — options are places as free text; the winning option becomes the confirmed place.
  - **Other polls** — the organizer supplies the topic and the options; members vote.
  - Members see the polls they still need to vote on and completed polls with their results.
- Date revoting: the organizer can reopen the party's date poll when a reschedule is needed; reopening unpins the confirmed date and removes its calendar entry, members revote, and the new winning date is confirmed and pinned.
- Party view: the confirmed date, confirmed place (free text), and party details are visible to every member.
- Calendar: a list of confirmed party dates plus a calendar view with those dates marked.
- Roulettes: an exchange-gift draw over the party's members, where each participant receives another member's name.
- Mobile-friendly web: every tab and core flow is usable on a mobile browser width; no native app is built.

**Out of scope**
- Maps or location search — place stays free text; a map does not change the decision loop.
- Notifications and reminders (email, push) — the app is pull-based; a messaging pipeline is not needed to test the hypothesis.
- In-party chat or comments — the point is to replace scattered chat, not recreate it.
- Photos/media, payments, or cost splitting — party logistics only.
- Native mobile apps — responsive web only for the MVP.
- Calendar sync (ICS / Google Calendar) — confirmed dates are viewed in-app only.
- Professional event planners and large public/ticketed events — different product, different trust model.
- Roulette features beyond the exchange-gift draw — the tab ships one feature.
- Email verification and SSO — deferred; a reset from an emailed link proves control of the address, so no separate verification step exists.

**Added after this draft:** forgot password moved in scope — accounts carry an email and can
request a single-use reset link (60-minute expiry, revokes every session).

## Delivery Milestones
<!-- Business outcomes, not engineering tasks. /plan turns each into a plan. -->
<!-- Status: pending | in-progress | complete -->

| # | Milestone | Outcome | Status | Plan |
|---|---|---|---|---|
| 1 | Accounts and sessions | A host can create an account, log in, and reach their party list; can change their password. | pending | — |
| 2 | Party setup, visibility, and joining | An organizer creates a party, sets it private or public, picks open or approval-based joining, shares an invite link for private parties, and can promote a member to co-organizer. | pending | — |
| 3 | Polls and party view | Organizers run one date poll, a place poll, and any other topic poll; members vote; completed polls show results; the confirmed date and place are visible to every member. | pending | — |
| 4 | Calendar and date revoting | Confirmed dates appear in a list and marked on a calendar; reopening the date poll unpins the date, and a revote pins the new one. | pending | — |
| 5 | Exchange-gift draw | The organizer runs a draw over the party's members; each participant receives another member's name. | pending | — |

## Open Questions
- [ ] Can non-organizer members propose poll options, or only vote on options organizers set?
- [ ] Are confirmed calendar entries date-only or do they include times — and how are time zones handled for members in different zones?
- [ ] What can non-members see of a public party before joining — the listing only, or the party's details?
- [ ] Does reopening the date poll discard the previous votes?

## Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| The group keeps coordinating in chat; the app becomes extra work | High | High | Join via link with no install; trial on the next real party; keep the loop invite → vote → confirm → draw |
| Minimal auth (password compare only, no verification or second factor) leaves accounts exposed to takeover | Medium | Medium | Keep public parties limited to low-sensitivity details; document the limitation and revisit before wider exposure |
| Public parties expose party details to all users, and approval is a manual gate | Medium | Medium | Private by default; organizer explicitly opts into public and picks the join policy; keep pre-join details minimal (see open question) |
| A private join link is forwarded beyond the intended group | Medium | Medium | Treat links as private to the invited group; revisit link controls after the MVP |
| Approval requests sit unseen because the MVP has no notifications, blocking joiners | Medium | Medium | Organizers review requests from the party view; no reminders in the MVP, so approval is best-effort |
| Rescheduling churn — repeated date revotes confuse the group and leave the calendar unpinned | Low | Medium | Reopening explicitly clears the old confirmation; re-pin only after a new winning date |
| Scope creep in Roulettes ("various features"), public discovery, and party details | High | Medium | MVP fixed to the stated surfaces; new ideas go to the backlog |
| Build slips past the upcoming party season, delaying validation | High | Medium | Sequence invite → vote → confirm → calendar first; trial with the nearest real party |

---
*Status: DRAFT — requirements only. Implementation planning pending via /plan.*
