import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";
import {
  approveMembership,
  createParty,
  declineMembership,
  joinByInviteToken,
  requestToJoinPublicParty,
  setMemberRole,
  updateParty,
} from "@/server/parties";
import { listMyParties, listPublicParties } from "@/server/access";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

beforeEach(async () => {
  await resetDatabase();
});

const baseInput = {
  name: "Sam's 30th",
  details: "Backyard, bring a chair",
  visibility: "PRIVATE" as const,
  joinPolicy: "OPEN" as const,
};

describe("createParty", () => {
  it("makes the creator an active organizer with a private invite token", async () => {
    const host = await createTestUser({ fullName: "Sam Host" });
    const party = await createParty(baseInput, host.id);

    expect(party.name).toBe("Sam's 30th");
    expect(party.visibility).toBe("PRIVATE");
    expect(party.inviteToken.length).toBeGreaterThanOrEqual(20);

    const membership = await prisma.membership.findUniqueOrThrow({
      where: { partyId_userId: { partyId: party.id, userId: host.id } },
    });
    expect(membership.role).toBe("ORGANIZER");
    expect(membership.status).toBe("ACTIVE");
  });

  it("ignores approval policy for private parties", async () => {
    const host = await createTestUser();
    const party = await createParty(
      { ...baseInput, joinPolicy: "APPROVAL" },
      host.id,
    );
    expect(party.joinPolicy).toBe("OPEN");
  });

  it("keeps approval policy for public parties", async () => {
    const host = await createTestUser();
    const party = await createParty(
      { ...baseInput, visibility: "PUBLIC", joinPolicy: "APPROVAL" },
      host.id,
    );
    expect(party.joinPolicy).toBe("APPROVAL");
  });
});

describe("joinByInviteToken", () => {
  it("admits a guest immediately to a private party", async () => {
    const host = await createTestUser();
    const guest = await createTestUser();
    const party = await createParty(baseInput, host.id);

    const outcome = await joinByInviteToken(party.inviteToken, guest.id);
    expect(outcome).toMatchObject({ partyId: party.id, status: "ACTIVE", joinedNow: true });

    const membership = await prisma.membership.findUniqueOrThrow({
      where: { partyId_userId: { partyId: party.id, userId: guest.id } },
    });
    expect(membership.role).toBe("MEMBER");
  });

  it("respects approval policy on a public party link", async () => {
    const host = await createTestUser();
    const guest = await createTestUser();
    const party = await createParty(
      { ...baseInput, visibility: "PUBLIC", joinPolicy: "APPROVAL" },
      host.id,
    );

    const outcome = await joinByInviteToken(party.inviteToken, guest.id);
    expect(outcome?.status).toBe("PENDING");
  });

  it("is idempotent for an existing member and for unknown tokens", async () => {
    const host = await createTestUser();
    const guest = await createTestUser();
    const party = await createParty(baseInput, host.id);

    await joinByInviteToken(party.inviteToken, guest.id);
    const again = await joinByInviteToken(party.inviteToken, guest.id);
    expect(again).toMatchObject({ status: "ACTIVE", joinedNow: false });
    await expect(prisma.membership.count({ where: { partyId: party.id } })).resolves.toBe(2);

    await expect(joinByInviteToken("not-a-token", guest.id)).resolves.toBeNull();
  });
});

describe("joining from the public listing", () => {
  it("refuses private parties", async () => {
    const host = await createTestUser();
    const guest = await createTestUser();
    const party = await createParty(baseInput, host.id);
    await expect(requestToJoinPublicParty(party.id, guest.id)).resolves.toBeNull();
  });

  it("joins immediately when open and requests when approval is needed", async () => {
    const host = await createTestUser();
    const openGuest = await createTestUser();
    const approvalGuest = await createTestUser();

    const openParty = await createParty(
      { ...baseInput, visibility: "PUBLIC", joinPolicy: "OPEN" },
      host.id,
    );
    const approvalParty = await createParty(
      { ...baseInput, visibility: "PUBLIC", joinPolicy: "APPROVAL" },
      host.id,
    );

    const openOutcome = await requestToJoinPublicParty(openParty.id, openGuest.id);
    expect(openOutcome?.status).toBe("ACTIVE");

    const approvalOutcome = await requestToJoinPublicParty(approvalParty.id, approvalGuest.id);
    expect(approvalOutcome?.status).toBe("PENDING");
  });
});

describe("approval and roles", () => {
  async function setupPendingRequest() {
    const host = await createTestUser();
    const guest = await createTestUser();
    const party = await createParty(
      { ...baseInput, visibility: "PUBLIC", joinPolicy: "APPROVAL" },
      host.id,
    );
    await joinByInviteToken(party.inviteToken, guest.id);
    const request = await prisma.membership.findUniqueOrThrow({
      where: { partyId_userId: { partyId: party.id, userId: guest.id } },
    });
    return { host, guest, party, request };
  }

  it("approving activates the membership and is idempotent", async () => {
    const { party, request, guest } = await setupPendingRequest();

    await expect(approveMembership(party.id, request.id)).resolves.toBeGreaterThan(0);
    await expect(approveMembership(party.id, request.id)).resolves.toBe(0);

    const membership = await prisma.membership.findUniqueOrThrow({
      where: { partyId_userId: { partyId: party.id, userId: guest.id } },
    });
    expect(membership.status).toBe("ACTIVE");
  });

  it("declining deletes the request", async () => {
    const { party, request } = await setupPendingRequest();
    await expect(declineMembership(party.id, request.id)).resolves.toBeGreaterThan(0);
    await expect(
      prisma.membership.findUnique({ where: { id: request.id } }),
    ).resolves.toBeNull();
  });

  it("promotes members to co-organizer and back, never the creator", async () => {
    const host = await createTestUser();
    const guest = await createTestUser();
    const party = await createParty(baseInput, host.id);
    await joinByInviteToken(party.inviteToken, guest.id);

    await setMemberRole(party.id, guest.id, "CO_ORGANIZER");
    let membership = await prisma.membership.findUniqueOrThrow({
      where: { partyId_userId: { partyId: party.id, userId: guest.id } },
    });
    expect(membership.role).toBe("CO_ORGANIZER");

    await setMemberRole(party.id, guest.id, "MEMBER");
    membership = await prisma.membership.findUniqueOrThrow({
      where: { partyId_userId: { partyId: party.id, userId: guest.id } },
    });
    expect(membership.role).toBe("MEMBER");

    await setMemberRole(party.id, host.id, "CO_ORGANIZER");
    const creator = await prisma.membership.findUniqueOrThrow({
      where: { partyId_userId: { partyId: party.id, userId: host.id } },
    });
    expect(creator.role).toBe("ORGANIZER");
  });
});

describe("party lists", () => {
  it("reports pending requests only to managers and hides members from discovery", async () => {
    const host = await createTestUser();
    const guest = await createTestUser();
    const party = await createParty(
      { ...baseInput, visibility: "PUBLIC", joinPolicy: "APPROVAL" },
      host.id,
    );

    await expect(listMyParties(host.id)).resolves.toMatchObject([
      { id: party.id, pendingRequestCount: 0 },
    ]);

    await joinByInviteToken(party.inviteToken, guest.id);

    const [hostList, guestList, discovery] = await Promise.all([
      listMyParties(host.id),
      listMyParties(guest.id),
      listPublicParties(host.id),
    ]);
    expect(hostList[0]?.pendingRequestCount).toBe(1);
    expect(guestList).toHaveLength(0);
    // The host is a member, so the party must not appear in their discovery list.
    expect(discovery.map((entry) => entry.id)).not.toContain(party.id);
  });

  it("shows public parties to non-members with listing fields only", async () => {
    const host = await createTestUser();
    const stranger = await createTestUser();
    const party = await createParty(
      { ...baseInput, visibility: "PUBLIC" },
      host.id,
    );

    const discovery = await listPublicParties(stranger.id);
    const found = discovery.find((entry) => entry.id === party.id);
    expect(found).toBeDefined();
    expect(found?.organizerName).toBe(host.fullName);
    expect(found?.activeMemberCount).toBe(1);
  });

  it("updates party details and normalizes an empty details field", async () => {
    const host = await createTestUser();
    const party = await createParty(baseInput, host.id);

    const updated = await updateParty(party.id, {
      ...baseInput,
      name: "Sam's 31st",
      details: "",
      visibility: "PUBLIC",
      joinPolicy: "APPROVAL",
    });
    expect(updated.name).toBe("Sam's 31st");
    expect(updated.details).toBeNull();
    expect(updated.visibility).toBe("PUBLIC");
    expect(updated.joinPolicy).toBe("APPROVAL");
  });
});
