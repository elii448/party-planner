import { randomBytes } from "node:crypto";
import type { Party } from "@prisma/client";

import type { CreatePartyInput } from "@/lib/party-validation";
import { effectiveJoinPolicy } from "@/lib/party-validation";

import { prisma } from "./db";

export function newInviteToken(): string {
  return randomBytes(16).toString("base64url");
}

export type MembershipStatus = "ACTIVE" | "PENDING";

export type JoinOutcome = {
  partyId: string;
  status: MembershipStatus;
  joinedNow: boolean;
};

export async function createParty(
  input: CreatePartyInput,
  organizerId: string,
): Promise<Party> {
  return prisma.party.create({
    data: {
      name: input.name,
      details: input.details.length > 0 ? input.details : null,
      visibility: input.visibility,
      joinPolicy: effectiveJoinPolicy(input.visibility, input.joinPolicy),
      inviteToken: newInviteToken(),
      organizerId,
      memberships: {
        create: { userId: organizerId, role: "ORGANIZER", status: "ACTIVE" },
      },
    },
  });
}

export async function updateParty(
  partyId: string,
  input: CreatePartyInput,
): Promise<Party> {
  return prisma.party.update({
    where: { id: partyId },
    data: {
      name: input.name,
      details: input.details.length > 0 ? input.details : null,
      visibility: input.visibility,
      joinPolicy: effectiveJoinPolicy(input.visibility, input.joinPolicy),
    },
  });
}

async function readExistingMembership(
  partyId: string,
  userId: string,
): Promise<MembershipStatus | null> {
  const membership = await prisma.membership.findUnique({
    where: { partyId_userId: { partyId, userId } },
    select: { status: true },
  });
  return (membership?.status as MembershipStatus | undefined) ?? null;
}

async function addMembership(
  partyId: string,
  userId: string,
  status: MembershipStatus,
): Promise<MembershipStatus> {
  try {
    await prisma.membership.create({
      data: { partyId, userId, role: "MEMBER", status },
    });
    return status;
  } catch (error) {
    // Two tabs racing on the same link: the row already exists, so read it.
    if ((error as { code?: string }).code === "P2002") {
      const existing = await readExistingMembership(partyId, userId);
      if (existing) return existing;
    }
    throw error;
  }
}

/**
 * Opening an invite link: private parties admit immediately, public parties
 * still honour their join policy.
 */
export async function joinByInviteToken(
  token: string,
  userId: string,
): Promise<JoinOutcome | null> {
  const party = await prisma.party.findUnique({ where: { inviteToken: token } });
  if (!party) return null;

  const existing = await readExistingMembership(party.id, userId);
  if (existing) {
    return { partyId: party.id, status: existing, joinedNow: false };
  }

  const status: MembershipStatus =
    party.visibility === "PRIVATE" || party.joinPolicy === "OPEN" ? "ACTIVE" : "PENDING";
  return {
    partyId: party.id,
    status: await addMembership(party.id, userId, status),
    joinedNow: true,
  };
}

/** Joining straight from the public listing. Private parties are not joinable here. */
export async function requestToJoinPublicParty(
  partyId: string,
  userId: string,
): Promise<JoinOutcome | null> {
  const party = await prisma.party.findUnique({ where: { id: partyId } });
  if (!party || party.visibility !== "PUBLIC") return null;

  const existing = await readExistingMembership(partyId, userId);
  if (existing) {
    return { partyId, status: existing, joinedNow: false };
  }

  const status: MembershipStatus = party.joinPolicy === "OPEN" ? "ACTIVE" : "PENDING";
  return { partyId, status: await addMembership(partyId, userId, status), joinedNow: true };
}

/** Idempotent: approving an already-active member changes nothing. */
export async function approveMembership(
  partyId: string,
  membershipId: string,
): Promise<number> {
  const result = await prisma.membership.updateMany({
    where: { id: membershipId, partyId, status: "PENDING" },
    data: { status: "ACTIVE" },
  });
  return result.count;
}

/** Declining removes the request so a mistaken decline is not permanent. */
export async function declineMembership(
  partyId: string,
  membershipId: string,
): Promise<number> {
  const result = await prisma.membership.deleteMany({
    where: { id: membershipId, partyId, status: "PENDING" },
  });
  return result.count;
}

/** Only MEMBER <-> CO_ORGANIZER is changeable; the creator's role is fixed. */
export async function setMemberRole(
  partyId: string,
  userId: string,
  role: "MEMBER" | "CO_ORGANIZER",
): Promise<number> {
  const result = await prisma.membership.updateMany({
    where: { partyId, userId, status: "ACTIVE", role: { in: ["MEMBER", "CO_ORGANIZER"] } },
    data: { role },
  });
  return result.count;
}

export async function countPendingRequests(partyId: string): Promise<number> {
  return prisma.membership.count({ where: { partyId, status: "PENDING" } });
}
