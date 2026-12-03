# Adding a feature

The app has exactly one shape. Find the closest existing feature, copy its skeleton, and
change the domain bits. This file is the recipe; [`CODEMAP.md`](./CODEMAP.md) has the
file list, [`ARCHITECTURE.md`](./ARCHITECTURE.md) has the rules.

## The five layers

```
1. data        prisma/schema.prisma (+ migration)         only if the shape changes
2. rule        src/server/<domain>.ts                     business logic + queries
3. input       src/lib/<domain>-validation.ts             parse + normalise form input
4. write       src/server/actions/<domain>.ts             guard → parse → service → revalidate → redirect
5. surface     src/app/**/page.tsx + *-form.tsx           render + form
```

A feature is not done until all five layers agree, and the rule is tested at layer 2 and
3 (functional/unit) and the flow at layer 5 (E2E) — see [`TESTING.md`](./TESTING.md).

## Which existing feature to copy

| If your feature is… | Copy the pattern of… | Files |
| --- | --- | --- |
| A new list/detail page | `/parties` / `/parties/[id]` | `app/(app)/parties/page.tsx`, `[id]/page.tsx` |
| A form that creates something | create party / create poll | `parties/new/create-party-form.tsx` + `actions/parties.ts:25` |
| A one-click form action with redirect | join party / close poll | `app/(app)/parties/[id]/polls/[pollId]/page.tsx:251` + `actions/polls.ts:110` |
| A form with per-field errors | sign up / change password | `(auth)/signup/signup-form.tsx` + `actions/auth.ts:117` |
| A permission-gated page | settings (lead) / members (manager) | `[id]/settings/page.tsx`, `[id]/members/page.tsx` |
| A transactional multi-table write | close poll / reopen date poll / run draw | `server/polls.ts:190,247`, `server/draw.ts:50` |
| Pure logic worth unit testing | `derangeIds`, `parsePollInput`, `buildMonthGrid` | `server/draw.ts:20`, `lib/poll-validation.ts:30` |

## Step-by-step

1. **Name the rule.** Write one sentence: "A member may X only if Y." If you cannot, the
   feature is not specified yet. That sentence becomes the guard + the test name.
2. **Decide where the rule lives.** Pure predicate → `lib/`. Needs the DB or several
   rows → `server/`. Never in a page or a client component.
3. **Schema?** Only if a new fact must persist. Then:
   `prisma/schema.prisma` → `pnpm db:migrate --name <snake_case_change>` → check the
   generated SQL → `pnpm db:seed` to refresh demo data.
4. **Service.** Small function, explicit arguments (`partyId`, `userId`, `input`), returns
   data or throws `DomainError` with a user-safe message. Use `updateMany`/`deleteMany`
   with the full `where` so a stale id cannot cross a tenant boundary.
5. **Validation.** Extend the zod schema (or the parser) in `lib/`, not inline in the
   action. Remember `readForm` + `fieldErrorsFrom` + `echo` values so a rejected form
   keeps the user's input.
6. **Action.** Copy the skeleton:
   ```ts
   "use server";
   export async function doThingAction(formData: FormData): Promise<void> {
     const user = await getCurrentUser();
     if (!user) redirect("/login");
     const partyId = String(formData.get("partyId") ?? "");
     await requirePartyManager(partyId, user.id);   // ← never skip: POST is not protected by the page
     await doThing(partyId, user.id);                 // ← service throws DomainError
     revalidatePath(`/parties/${partyId}`);           // ← every page that shows the change
     redirect(`/parties/${partyId}`);
   }
   ```
   For forms with messages use the `(previousState, formData) => ActionState` signature
   and catch `DomainError` → `errorState(error.message)`.
7. **Surface.** RSC page renders from services; add the form as a CC only if it needs
   `useActionState` or `useFormStatus`. Use `Field`/`RadioGroup`/`Card`/`Badge` from
   `components/ui.tsx`; use `SubmitButton` for pending states. Colours use token
   utilities only (`bg-surface`, `text-ink-muted`, `border-line`) — never a raw palette
   utility such as `bg-white` or `text-slate-700`. A new colour needs a `--pp-*` token in
   all three theme blocks in `src/app/globals.css`, **and** a `--color-*` entry in the
   `@theme inline` block that maps it to a utility class; `test/theme.test.ts` enforces both
   rules. Mobile-first at 390 px: wide tables, hover-only affordances, and long inline
   rows break the layout.
8. **Tests.** Functional test for the rule (happy + forbidden + edge), E2E for the flow
   if a human would notice it. See [`TESTING.md`](./TESTING.md).
9. **Verify.** `pnpm typecheck && pnpm lint && pnpm test`, then the E2E spec you touched,
   then `pnpm smoke` against a fresh server.
10. **Document.** If you changed a rule, update the rules table in `README.md` and, if it
    is architectural, `docs/ARCHITECTURE.md`. Keep this file honest.

## Worked example A — "Leave a party" (no schema change)

Currently out of scope by design (`README.md`), so this also shows how to cross a
deliberate boundary: get agreement first, then:

| Step | Change |
| --- | --- |
| Rule | "An ACTIVE member who is not the ORGANIZER may leave a party." |
| Service | `leaveParty(partyId, userId)` in `src/server/parties.ts`: `prisma.membership.deleteMany({ where: { partyId, userId, status: "ACTIVE", role: { not: "ORGANIZER" } } })`, return the count. `deleteMany` with the full filter makes the guard atomic. |
| Action | `leavePartyAction(formData)` in `src/server/actions/parties.ts`: `requireActiveParty` (so pending members get 404, consistent with the rest), call the service, `revalidatePath('/parties')`, `/calendar`, `/roulettes`, then `redirect('/parties')`. |
| Surface | A `dangerButtonClass` form on `app/(app)/parties/[id]/page.tsx`, rendered only when `membership.role !== "ORGANIZER"`, with a confirm step. |
| Tests | `test/parties.test.ts`: creator is refused; member leaves and `listMyParties` no longer returns it; leaving twice is a no-op. E2E: extend `e2e/parties.spec.ts` — join via invite in a second context, leave, expect `/parties` redirect and 404 on the old party URL. |
| Decide | What happens to an existing `DrawAssignment` for a leaver? Either re-run the draw (organizer action) or filter leavers out when reading. Pick one and write it down — this is the kind of gap an E2E test catches. |

## Worked example B — add a field ("RSVP by")

| Step | Change |
| --- | --- |
| Schema | `rsvpBy String?` on `Party` (a `YYYY-MM-DD` day, never a DateTime — see invariant 9). |
| Migration | `pnpm db:migrate --name add_party_rsvp_by`; read the SQL, confirm `ALTER TABLE "Party" ADD COLUMN "rsvpBy" TEXT;` |
| Validation | `createPartySchema` in `src/lib/party-validation.ts`: `rsvpBy: z.string().trim().regex(ISO_DATE).optional().or(z.literal(""))` then normalise empty → `null` in the service (`input.rsvpBy || null`). Cross-field rules (RSVP must be on or before the confirmed date?) belong in the service, not the schema, if they need DB state. |
| Service | `createParty` and `updateParty` pass the field through; if it is date-sensitive, compare with `todayIsoDate()` from `lib/format.ts`. |
| Action | Nothing new — the existing party actions already forward the parsed schema. |
| Surface | `settings-form.tsx` + `create-party-form.tsx` add the input; `[id]/page.tsx` shows it next to confirmed details via `DefinitionRow` + `formatPartyDate`. |
| Tests | `test/parties.test.ts`: persisted on create, cleared when blank, invalid format rejected. E2E: set it in settings and see it on the party page. |
| Docs | Add the field to the table in `docs/ARCHITECTURE.md` ("Field semantics") and to `README.md` if user-visible. |

## Checklist (definition of done)

- [ ] Rule stated in one sentence, enforced in exactly one place
- [ ] Action has its own guard; no reliance on the page having one
- [ ] Hidden ids (`partyId`, `pollId`) are validated against the current user's access,
      not trusted
- [ ] `DomainError` for user-fixable failures, thrown `Error` for bugs
- [ ] Every affected path revalidated (`/parties`, `/parties/<id>`, `/calendar`,
      `/roulettes` — whichever show the change)
- [ ] Functional test for the rule; E2E for the flow
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test` clean; new E2E spec passes locally
- [ ] Mobile 390×844 still fits (no horizontal overflow)
- [ ] Works in all three themes (light / medium / dark)
- [ ] `README.md` / `docs/` updated if behaviour or architecture changed

## Anti-patterns (reject these in review)

- Adding an API route or `fetch()` from a client component. The app is RSC + Server
  Actions on purpose.
- Putting a Prisma query in a page "just this once", or business logic in a form component.
- Copying an enum string (`"CO_ORGANIZER"`) into a new file instead of using
  `lib/enums.ts`.
- Guarding only the page. A POST can be replayed without ever loading the page.
- `revalidatePath('/')` as a catch-all, or forgetting the poll page after a vote.
- Changing `Party.confirmedDate` to a `DateTime`, or formatting it with `new Date(label)`
  in a component (breaks the no-time-zone invariant).
- Returning `ActionState` from a plain `<form action>` action, or `redirect()` from a
  `useActionState` action before its error branches are handled.
- Ignoring the partial unique index on date polls and letting `createPoll` surface a raw
  P2002.
