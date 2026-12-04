import { describe, expect, it } from "vitest";

import { TOUR_STATUSES, isTourStatus } from "@/lib/enums";
import {
  TOUR_STEPS,
  TOUR_STEP_IDS,
  nextTourIndex,
  normalizeTourStepId,
  previousTourIndex,
  resolveTourPlan,
  tourStepIndex,
  type TourFacts,
} from "@/lib/tour";

const NO_PARTY: TourFacts = { partyId: null, canManage: false, isLead: false };
const MEMBER: TourFacts = { partyId: "party-1", canManage: false, isLead: false };
const CO_ORGANIZER: TourFacts = { partyId: "party-1", canManage: true, isLead: false };
const LEAD: TourFacts = { partyId: "party-1", canManage: true, isLead: true };

function kinds(facts: TourFacts) {
  return Object.fromEntries(
    resolveTourPlan(facts).steps.map((step) => [step.id, step.kind]),
  );
}

describe("tour step catalogue", () => {
  it("keeps the ordered ids and the definitions in step", () => {
    expect(TOUR_STEPS.map((step) => step.id)).toEqual([...TOUR_STEP_IDS]);
    expect(new Set(TOUR_STEP_IDS).size).toBe(TOUR_STEP_IDS.length);
  });

  it("gives every step copy and a gate", () => {
    for (const step of TOUR_STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.body.length).toBeGreaterThan(0);
      expect(step.href ?? "").toMatch(/^\//);
      expect(["always", "party", "manager", "lead"]).toContain(step.gate);
    }
  });

  it("accepts exactly the persisted statuses", () => {
    for (const status of TOUR_STATUSES) {
      expect(isTourStatus(status)).toBe(true);
    }
    for (const value of ["", "pending", "DONE", "__proto__", "constructor"]) {
      expect(isTourStatus(value)).toBe(false);
    }
  });
});

describe("tour step ids", () => {
  it("normalises a missing or stale id to the first step", () => {
    for (const id of TOUR_STEP_IDS) {
      expect(normalizeTourStepId(id)).toBe(id);
    }
    for (const value of [null, undefined, "", "nope", "__proto__"]) {
      expect(normalizeTourStepId(value)).toBe(TOUR_STEP_IDS[0]);
    }
  });

  it("maps a known id to its index and rejects unknown ids", () => {
    expect(tourStepIndex("parties")).toBe(0);
    expect(tourStepIndex("account")).toBe(TOUR_STEP_IDS.length - 1);
    expect(tourStepIndex("nope")).toBe(-1);
  });

  it("clamps Back and Next at both ends", () => {
    expect(nextTourIndex(-5)).toBe(0);
    expect(nextTourIndex(0)).toBe(1);
    expect(nextTourIndex(TOUR_STEP_IDS.length - 1)).toBe(TOUR_STEP_IDS.length - 1);
    expect(previousTourIndex(0)).toBe(0);
    expect(previousTourIndex(1)).toBe(0);
    expect(previousTourIndex(99)).toBe(TOUR_STEP_IDS.length - 1);
  });
});

describe("resolveTourPlan", () => {
  it("explains party, poll, draw, member and settings steps when there is no party", () => {
    const plan = resolveTourPlan(NO_PARTY);
    const byId = kinds(NO_PARTY);

    expect(plan.steps).toHaveLength(TOUR_STEP_IDS.length);
    expect(byId.parties).toBe("live");
    expect(byId["new-party"]).toBe("live");
    expect(byId.calendar).toBe("live");
    expect(byId.account).toBe("live");
    for (const id of ["party-overview", "polls", "roulette", "members", "settings"] as const) {
      expect(byId[id]).toBe("explainer");
    }
    for (const step of plan.steps) {
      if (step.kind === "explainer") expect(step.href).toBeNull();
    }
  });

  it("points party steps at the real party for an active member", () => {
    const plan = resolveTourPlan(MEMBER);
    const byId = Object.fromEntries(plan.steps.map((step) => [step.id, step]));

    expect(byId["party-overview"].kind).toBe("live");
    expect(byId["party-overview"].href).toBe("/parties/party-1");
    expect(byId.polls.href).toBe("/parties/party-1/polls");
    expect(byId.roulette.href).toBe("/parties/party-1/roulette");
    expect(byId.members.kind).toBe("explainer");
    expect(byId.settings.kind).toBe("explainer");
  });

  it("opens member management for a co-organizer but not settings", () => {
    const byId = kinds(CO_ORGANIZER);

    expect(byId.members).toBe("live");
    expect(byId.settings).toBe("explainer");
  });

  it("opens both organizer-only steps for the lead", () => {
    const plan = resolveTourPlan(LEAD);
    const byId = Object.fromEntries(plan.steps.map((step) => [step.id, step]));

    expect(byId.members.kind).toBe("live");
    expect(byId.members.href).toBe("/parties/party-1/members");
    expect(byId.settings.kind).toBe("live");
    expect(byId.settings.href).toBe("/parties/party-1/settings");
  });

  it("never leaves a template placeholder in an href", () => {
    for (const facts of [NO_PARTY, MEMBER, CO_ORGANIZER, LEAD]) {
      for (const step of resolveTourPlan(facts).steps) {
        expect(step.href ?? "").not.toContain(":partyId");
      }
    }
  });

  it("uses explainer copy that differs from the live copy", () => {
    const live = resolveTourPlan(LEAD);
    const empty = resolveTourPlan(NO_PARTY);

    const liveSettings = live.steps.find((step) => step.id === "settings")!;
    const emptySettings = empty.steps.find((step) => step.id === "settings")!;

    expect(liveSettings.body).not.toBe(emptySettings.body);
    expect(emptySettings.body.length).toBeGreaterThan(0);
  });

  it("opens at the persisted step, falling back to the first", () => {
    expect(resolveTourPlan(MEMBER, "polls").startIndex).toBe(tourStepIndex("polls"));
    expect(resolveTourPlan(MEMBER, "account").startIndex).toBe(TOUR_STEP_IDS.length - 1);
    expect(resolveTourPlan(MEMBER, "nope").startIndex).toBe(0);
    expect(resolveTourPlan(MEMBER, null).startIndex).toBe(0);
  });
});
