/**
 * The first-run tour: a fixed, ordered walkthrough of the app's features.
 *
 * This module is the single source of truth for step ids and order. Progress is
 * persisted as a step id (never an index), so reordering the list cannot silently
 * move a user to a different screen. A step without the data or role it needs is
 * still in the plan, just as an explainer: the tour never navigates a first-time
 * user into a 404.
 */

export const TOUR_STEP_IDS = [
  "parties",
  "new-party",
  "party-overview",
  "polls",
  "calendar",
  "roulette",
  "members",
  "settings",
  "account",
] as const;

export type TourStepId = (typeof TOUR_STEP_IDS)[number];

/**
 * What a step needs before it can point at a real screen.
 * `always` — any signed-in user. `party` — an ACTIVE membership.
 * `manager` — ORGANIZER or CO_ORGANIZER. `lead` — ORGANIZER only.
 */
export type TourGate = "always" | "party" | "manager" | "lead";

export type TourStepDefinition = {
  id: TourStepId;
  title: string;
  /** Shown when the step is live. */
  body: string;
  /** Shown instead of `body` when the gate is not met. */
  explainer?: string;
  /** Path template; `:partyId` is filled by the resolver. */
  href?: string;
  gate: TourGate;
};

export type TourStep = {
  id: TourStepId;
  title: string;
  body: string;
  kind: "live" | "explainer";
  /** A live destination, or null for an explainer or a same-screen step. */
  href: string | null;
  gate: TourGate;
};

export type TourFacts = {
  /** The first party the user is an ACTIVE member of, if any. */
  partyId: string | null;
  canManage: boolean;
  isLead: boolean;
};

export type TourPlan = {
  steps: TourStep[];
  /** Index of the step to open at; 0 for an unknown or missing id. */
  startIndex: number;
};

export const TOUR_STEPS: readonly TourStepDefinition[] = [
  {
    id: "parties",
    title: "Your parties",
    body: "This is home. Parties you belong to appear first, and public parties you can join are listed below. New party starts one.",
    href: "/parties",
    gate: "always",
  },
  {
    id: "new-party",
    title: "Set up a party",
    body: "Give it a name and optional details, then choose who can see it. Private means the invite link is the only way in; public lets people find it, either joining directly or asking for approval.",
    href: "/parties/new",
    gate: "always",
  },
  {
    id: "party-overview",
    title: "The party at a glance",
    body: "The confirmed date and place live here, each with a control to change it. Organizers also get the invite link and the member list on this screen.",
    explainer:
      "Once you create or join a party, this screen holds its confirmed date and place, the invite link, and the member list. Create a party to see it.",
    href: "/parties/:partyId",
    gate: "party",
  },
  {
    id: "polls",
    title: "Settle it with a poll",
    body: "One date poll per party, plus any number of place and other polls. Pick an option to vote and change it until the poll closes; organizers see live counts and close the poll to confirm the winner.",
    explainer:
      "Polls decide the date and place. They appear here once you are in a party: exactly one date poll per party, plus place and topic polls.",
    href: "/parties/:partyId/polls",
    gate: "party",
  },
  {
    id: "calendar",
    title: "Every date in one place",
    body: "Confirmed party dates are marked on the month grid and listed below it, with previous and next month controls. Nothing appears here until a date poll closes on a winner.",
    href: "/calendar",
    gate: "always",
  },
  {
    id: "roulette",
    title: "The gift draw",
    body: "The organizer unlocks the roulette once everyone has joined, then runs the draw over every active member. Each person sees only the name they are buying for. A run locks it again, so a new draw needs a fresh unlock and replaces everyone's assignment. Your draws are also collected under Roulettes.",
    explainer:
      "The gift draw runs from inside a party. Once you are in one, this screen shows the name you are buying for — and nobody else's.",
    href: "/parties/:partyId/roulette",
    gate: "party",
  },
  {
    id: "members",
    title: "Manage the group",
    body: "Organizers approve or decline join requests here, and can promote a member to co-organizer so they can run polls and the draw.",
    explainer:
      "Join requests and roles are managed here by the party's organizer and co-organizers. You will see this screen when you manage a party.",
    href: "/parties/:partyId/members",
    gate: "manager",
  },
  {
    id: "settings",
    title: "Party settings",
    body: "The organizer sets the name, details, visibility, and join policy here. Private parties are reachable only by their invite link; public ones can require approval.",
    explainer:
      "Only the party's organizer can change its name, details, visibility, and join policy. This screen appears when that is you.",
    href: "/parties/:partyId/settings",
    gate: "lead",
  },
  {
    id: "account",
    title: "Your account",
    body: "Your name and username live here, along with the password change. The theme switch in the header changes the whole app between light, medium, and dark.",
    href: "/account",
    gate: "always",
  },
];

export function isTourStepId(value: string): value is TourStepId {
  return (TOUR_STEP_IDS as readonly string[]).includes(value);
}

/** A missing or stale persisted id restarts the tour rather than breaking it. */
export function normalizeTourStepId(value: string | null | undefined): TourStepId {
  return value && isTourStepId(value) ? value : TOUR_STEP_IDS[0];
}

/** Index of a step id in the canonical order, or -1 when it no longer exists. */
export function tourStepIndex(stepId: string): number {
  return (TOUR_STEP_IDS as readonly string[]).indexOf(stepId);
}

/** Step ids never move past the ends, so Back/Next stay total. */
export function nextTourIndex(index: number): number {
  return Math.min(Math.max(index + 1, 0), TOUR_STEP_IDS.length - 1);
}

export function previousTourIndex(index: number): number {
  return Math.max(Math.min(index - 1, TOUR_STEP_IDS.length - 1), 0);
}

function gateIsMet(gate: TourGate, facts: TourFacts): boolean {
  if (gate === "always") return true;
  if (facts.partyId === null) return false;
  if (gate === "party") return true;
  if (gate === "manager") return facts.canManage;
  return facts.isLead;
}

function resolveHref(definition: TourStepDefinition, partyId: string | null): string | null {
  if (!definition.href) return null;
  if (!definition.href.includes(":partyId")) return definition.href;
  return partyId === null ? null : definition.href.replace(":partyId", partyId);
}

/**
 * Turns the canonical list plus the user's facts into the plan for this render.
 * Unmet gates become explainers, keeping every id in the plan so a persisted
 * step id always maps to a step.
 */
export function resolveTourPlan(
  facts: TourFacts,
  persistedStep?: string | null,
): TourPlan {
  const steps: TourStep[] = TOUR_STEPS.map((definition) => {
    const live = gateIsMet(definition.gate, facts);

    return {
      id: definition.id,
      title: definition.title,
      body: live ? definition.body : definition.explainer ?? definition.body,
      kind: live ? "live" : "explainer",
      href: live ? resolveHref(definition, facts.partyId) : null,
      gate: definition.gate,
    };
  });

  const index = persistedStep ? tourStepIndex(persistedStep) : 0;

  return { steps, startIndex: index >= 0 ? index : 0 };
}
