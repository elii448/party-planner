import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";
import { createParty, joinByInviteToken } from "@/server/parties";
import {
  derangeIds,
  getDrawSummary,
  getMyAssignment,
  listMyDraws,
  runDraw,
} from "@/server/draw";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

beforeEach(async () => {
  await resetDatabase();
});

describe("derangeIds", () => {
  it("never assigns anybody themselves and is a permutation", () => {
    for (let size = 2; size <= 10; size += 1) {
      const ids = Array.from({ length: size }, (_, index) => `user-${index}`);
      for (let round = 0; round < 50; round += 1) {
        const assignments = derangeIds(ids);
        expect(assignments).toHaveLength(size);
        expect(assignments.some((pair) => pair.giverId === pair.receiverId)).toBe(false);
        expect(new Set(assignments.map((pair) => pair.giverId)).size).toBe(size);
        expect(new Set(assignments.map((pair) => pair.receiverId)).size).toBe(size);
      }
    }
  });

  it("produces a valid draw even for a degenerate random source", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const assignments = derangeIds(ids, () => 0);
    expect(assignments.some((pair) => pair.giverId === pair.receiverId)).toBe(false);
    expect(new Set(assignments.map((pair) => pair.receiverId)).size).toBe(ids.length);
  });

  it("refuses fewer than two participants", () => {
    expect(() => derangeIds([])).toThrow();
    expect(() => derangeIds(["only"])).toThrow();
  });
});

async function setupPartyWithPending() {
  const host = await createTestUser({ fullName: "Host" });
  const guest = await createTestUser({ fullName: "Guest" });
  const pending = await createTestUser({ fullName: "Pending" });
  const party = await createParty(
    { name: "Gift Party", details: "", visibility: "PRIVATE", joinPolicy: "OPEN" },
    host.id,
  );
  await joinByInviteToken(party.inviteToken, guest.id);
  await prisma.membership.create({
    data: { partyId: party.id, userId: pending.id, status: "PENDING" },
  });
  return { host, guest, pending, party };
}

describe("runDraw", () => {
  it("covers active members only and gives everyone somebody else", async () => {
    const { host, guest, pending, party } = await setupPartyWithPending();

    const draw = await runDraw(party.id, host.id);
    expect(draw.assignments).toHaveLength(2);

    const byGiver = new Map(
      draw.assignments.map((assignment) => [assignment.giverId, assignment.receiverId]),
    );
    expect(byGiver.get(host.id)).toBe(guest.id);
    expect(byGiver.get(guest.id)).toBe(host.id);
    expect(byGiver.has(pending.id)).toBe(false);
  });

  it("needs at least two members", async () => {
    const host = await createTestUser();
    const party = await createParty(
      { name: "Solo", details: "", visibility: "PRIVATE", joinPolicy: "OPEN" },
      host.id,
    );
    await expect(runDraw(party.id, host.id)).rejects.toMatchObject({
      code: "NEEDS_TWO_MEMBERS",
    });
  });

  it("replaces an earlier draw instead of stacking assignments", async () => {
    const { host, guest, party } = await setupPartyWithPending();
    const first = await runDraw(party.id, host.id);
    const second = await runDraw(party.id, guest.id);

    expect(second.id).not.toBe(first.id);
    await expect(prisma.draw.count({ where: { partyId: party.id } })).resolves.toBe(1);
    await expect(prisma.drawAssignment.count()).resolves.toBe(2);

    const summary = await getDrawSummary(party.id);
    expect(summary?._count.assignments).toBe(2);
    expect(summary?.createdBy.fullName).toBe("Guest");
  });
});

describe("assignment privacy", () => {
  it("shows each member only their own receiver", async () => {
    const { host, guest, pending, party } = await setupPartyWithPending();
    await runDraw(party.id, host.id);

    const hostAssignment = await getMyAssignment(party.id, host.id);
    const guestAssignment = await getMyAssignment(party.id, guest.id);

    expect(hostAssignment?.receiverName).toBe("Guest");
    expect(guestAssignment?.receiverName).toBe("Host");
    await expect(getMyAssignment(party.id, pending.id)).resolves.toBeNull();
  });

  it("returns nothing when no draw exists", async () => {
    const { host, party } = await setupPartyWithPending();
    await expect(getMyAssignment(party.id, host.id)).resolves.toBeNull();
    await expect(getDrawSummary(party.id)).resolves.toBeNull();
  });

  it("lists only draws the member participates in", async () => {
    const { host, guest, pending, party } = await setupPartyWithPending();
    await runDraw(party.id, host.id);

    const hostDraws = await listMyDraws(host.id);
    expect(hostDraws).toEqual([
      {
        partyId: party.id,
        partyName: "Gift Party",
        receiverName: "Guest",
        drawnAt: expect.any(Date),
      },
    ]);

    const guestDraws = await listMyDraws(guest.id);
    expect(guestDraws[0]?.receiverName).toBe("Host");

    await expect(listMyDraws(pending.id)).resolves.toEqual([]);
  });
});
