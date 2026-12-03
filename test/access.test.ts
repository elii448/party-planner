import { beforeEach, describe, expect, it, vi } from "vitest";

// The access helpers are the security boundary: they must behave as 404 for
// anyone who is not an admitted member, never as 403.
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

import {
  requireActiveParty,
  requirePartyLead,
  requirePartyManager,
} from "@/server/access";
import { prisma } from "@/server/db";
import { createParty, joinByInviteToken } from "@/server/parties";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

beforeEach(async () => {
  await resetDatabase();
});

const input = {
  name: "Housewarming",
  details: "",
  visibility: "PRIVATE" as const,
  joinPolicy: "OPEN" as const,
};

async function setupPartyWithMembers() {
  const host = await createTestUser({ fullName: "Host" });
  const member = await createTestUser({ fullName: "Member" });
  const stranger = await createTestUser({ fullName: "Stranger" });
  const party = await createParty(input, host.id);
  await joinByInviteToken(party.inviteToken, member.id);
  return { host, member, stranger, party };
}

describe("party access", () => {
  it("admits active members only", async () => {
    const { host, party, member, stranger } = await setupPartyWithMembers();

    await expect(requireActiveParty(party.id, member.id)).resolves.toMatchObject({
      membership: { role: "MEMBER" },
    });
    await expect(requireActiveParty(party.id, stranger.id)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(requireActiveParty(party.id, host.id)).resolves.toBeTruthy();
  });

  it("treats a pending request as not found", async () => {
    const host = await createTestUser();
    const guest = await createTestUser();
    const party = await createParty(
      { ...input, visibility: "PUBLIC", joinPolicy: "APPROVAL" },
      host.id,
    );
    await joinByInviteToken(party.inviteToken, guest.id);

    await expect(prisma.membership.count()).resolves.toBe(2);
    await expect(requireActiveParty(party.id, guest.id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("limits manager access to organizers and co-organizers", async () => {
    const { party, member, host } = await setupPartyWithMembers();

    await expect(requirePartyManager(party.id, host.id)).resolves.toBeTruthy();
    await expect(requirePartyManager(party.id, member.id)).rejects.toThrow("NEXT_NOT_FOUND");

    await prisma.membership.updateMany({
      where: { partyId: party.id, userId: member.id },
      data: { role: "CO_ORGANIZER" },
    });
    await expect(requirePartyManager(party.id, member.id)).resolves.toBeTruthy();
    await expect(requirePartyLead(party.id, member.id)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("limits settings access to the creator", async () => {
    const { party, host } = await setupPartyWithMembers();
    await expect(requirePartyLead(party.id, host.id)).resolves.toMatchObject({
      party: { organizer: { fullName: "Host" } },
    });
  });
});
