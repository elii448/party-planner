import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";
import {
  beginTour,
  completeTour,
  dismissTour,
  getTourFacts,
  getTourProgress,
  setTourStep,
} from "@/server/tour";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

beforeEach(resetDatabase);

describe("getTourProgress", () => {
  it("returns null before the tour has been started", async () => {
    const user = await createTestUser();

    await expect(getTourProgress(user.id)).resolves.toBeNull();
  });

  it("normalises a stale step id and an unknown status on read", async () => {
    const user = await createTestUser();
    await prisma.tourProgress.create({
      data: { userId: user.id, step: "legacy-step", status: "BOGUS" },
    });

    await expect(getTourProgress(user.id)).resolves.toEqual({
      step: "parties",
      status: "PENDING",
    });
  });
});

describe("beginTour", () => {
  it("creates the row in progress for a user who never started", async () => {
    const user = await createTestUser();

    await beginTour(user.id);

    await expect(getTourProgress(user.id)).resolves.toEqual({
      step: "parties",
      status: "IN_PROGRESS",
    });
  });

  it("is idempotent and keeps the saved step", async () => {
    const user = await createTestUser();
    await prisma.tourProgress.create({
      data: { userId: user.id, step: "polls", status: "PENDING" },
    });

    await beginTour(user.id);
    await beginTour(user.id);

    await expect(getTourProgress(user.id)).resolves.toEqual({
      step: "polls",
      status: "IN_PROGRESS",
    });
    await expect(
      prisma.tourProgress.count({ where: { userId: user.id } }),
    ).resolves.toBe(1);
  });

  it("never reopens a dismissed tour", async () => {
    const user = await createTestUser();
    await dismissTour(user.id);

    await beginTour(user.id);

    await expect(getTourProgress(user.id)).resolves.toEqual({
      step: "parties",
      status: "DISMISSED",
    });
  });
});

describe("setTourStep", () => {
  it("stores the step and marks the tour in progress", async () => {
    const user = await createTestUser();

    await setTourStep(user.id, "calendar");

    await expect(getTourProgress(user.id)).resolves.toEqual({
      step: "calendar",
      status: "IN_PROGRESS",
    });
  });

  it("falls back to the first step for an unknown id", async () => {
    const user = await createTestUser();

    await setTourStep(user.id, "not-a-step");

    await expect(getTourProgress(user.id)).resolves.toEqual({
      step: "parties",
      status: "IN_PROGRESS",
    });
  });

  it("restarts a completed tour", async () => {
    const user = await createTestUser();
    await completeTour(user.id);

    await setTourStep(user.id, "parties");

    await expect(getTourProgress(user.id)).resolves.toEqual({
      step: "parties",
      status: "IN_PROGRESS",
    });
  });
});

describe("dismissTour and completeTour", () => {
  it("keeps the step on dismiss so the tour can resume", async () => {
    const user = await createTestUser();
    await setTourStep(user.id, "roulette");

    await dismissTour(user.id);

    await expect(getTourProgress(user.id)).resolves.toEqual({
      step: "roulette",
      status: "DISMISSED",
    });
  });

  it("marks the final step complete", async () => {
    const user = await createTestUser();

    await completeTour(user.id);

    await expect(getTourProgress(user.id)).resolves.toEqual({
      step: "account",
      status: "COMPLETED",
    });
  });
});

describe("getTourFacts", () => {
  it("returns no party facts for a user with no membership", async () => {
    const user = await createTestUser();

    await expect(getTourFacts(user.id)).resolves.toEqual({
      partyId: null,
      canManage: false,
      isLead: false,
    });
  });

  it("reads the role of the first active party", async () => {
    const host = await createTestUser();
    const member = await createTestUser();
    const party = await prisma.party.create({
      data: {
        name: "Tour Facts",
        visibility: "PRIVATE",
        inviteToken: "tour-facts-invite",
        organizerId: host.id,
      },
    });
    await prisma.membership.createMany({
      data: [
        { partyId: party.id, userId: host.id, role: "ORGANIZER", status: "ACTIVE" },
        { partyId: party.id, userId: member.id, role: "MEMBER", status: "ACTIVE" },
      ],
    });

    await expect(getTourFacts(host.id)).resolves.toEqual({
      partyId: party.id,
      canManage: true,
      isLead: true,
    });
    await expect(getTourFacts(member.id)).resolves.toEqual({
      partyId: party.id,
      canManage: false,
      isLead: false,
    });
  });

  it("ignores a pending membership", async () => {
    const host = await createTestUser();
    const pending = await createTestUser();
    const party = await prisma.party.create({
      data: {
        name: "Pending Party",
        visibility: "PUBLIC",
        inviteToken: "pending-party-invite",
        organizerId: host.id,
      },
    });
    await prisma.membership.createMany({
      data: [
        { partyId: party.id, userId: host.id, role: "ORGANIZER", status: "ACTIVE" },
        { partyId: party.id, userId: pending.id, role: "MEMBER", status: "PENDING" },
      ],
    });

    await expect(getTourFacts(pending.id)).resolves.toEqual({
      partyId: null,
      canManage: false,
      isLead: false,
    });
  });
});
