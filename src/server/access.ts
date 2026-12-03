import type { Membership, Party, User } from "@prisma/client";
import { notFound } from "next/navigation";

import { canManageParty, isLeadOrganizer, type PartyRole } from "@/lib/enums";

import { prisma } from "./db";

export type PartyView = Party & { organizer: Pick<User, "fullName"> };

export type PartyAccess = {
  party: PartyView;
  membership: Membership;
};

/**
 * Resolves a party only for its active members. Anything else — missing party,
 * pending request, unrelated user — is reported as 404 so private party names
 * never leak through a 403.
 */
export async function getPartyMembership(
  partyId: string,
  userId: string,
): Promise<(Membership & { party: PartyView }) | null> {
  return prisma.membership.findUnique({
    where: { partyId_userId: { partyId, userId } },
    include: {
      party: { include: { organizer: { select: { fullName: true } } } },
    },
  });
}

export async function requireActiveParty(
  partyId: string,
  userId: string,
): Promise<PartyAccess> {
  const membership = await getPartyMembership(partyId, userId);
  if (!membership || membership.status !== "ACTIVE") notFound();
  return { party: membership.party, membership };
}

/** Organizers and co-organizers: polls, join requests, the draw. */
export async function requirePartyManager(
  partyId: string,
  userId: string,
): Promise<PartyAccess> {
  const access = await requireActiveParty(partyId, userId);
  if (!canManageParty(access.membership.role as PartyRole)) notFound();
  return access;
}

/** Only the creator: visibility, join policy, roles, details. */
export async function requirePartyLead(
  partyId: string,
  userId: string,
): Promise<PartyAccess> {
  const access = await requireActiveParty(partyId, userId);
  if (!isLeadOrganizer(access.membership.role as PartyRole)) notFound();
  return access;
}

export type PartyMember = {
  userId: string;
  fullName: string;
  username: string;
  role: string;
  status: string;
  joinedAt: Date;
};

export async function listPartyMembers(partyId: string): Promise<PartyMember[]> {
  const memberships = await prisma.membership.findMany({
    where: { partyId, status: "ACTIVE" },
    include: { user: { select: { fullName: true, username: true } } },
    orderBy: [{ createdAt: "asc" }],
  });

  return memberships.map((membership) => ({
    userId: membership.userId,
    fullName: membership.user.fullName,
    username: membership.user.username,
    role: membership.role,
    status: membership.status,
    joinedAt: membership.createdAt,
  }));
}

export type PendingRequest = {
  membershipId: string;
  userId: string;
  fullName: string;
  username: string;
  requestedAt: Date;
};

export async function listPendingRequests(
  partyId: string,
): Promise<PendingRequest[]> {
  const memberships = await prisma.membership.findMany({
    where: { partyId, status: "PENDING" },
    include: { user: { select: { fullName: true, username: true } } },
    orderBy: { createdAt: "asc" },
  });

  return memberships.map((membership) => ({
    membershipId: membership.id,
    userId: membership.userId,
    fullName: membership.user.fullName,
    username: membership.user.username,
    requestedAt: membership.createdAt,
  }));
}

export type PartySummary = Party & {
  organizerName: string;
  activeMemberCount: number;
};

export async function listMyParties(userId: string): Promise<
  Array<PartySummary & { membershipRole: string; pendingRequestCount: number }>
> {
  const memberships = await prisma.membership.findMany({
    where: { userId, status: "ACTIVE" },
    include: {
      party: {
        include: {
          organizer: { select: { fullName: true } },
          _count: { select: { memberships: { where: { status: "ACTIVE" } } } },
        },
      },
    },
    orderBy: { party: { createdAt: "desc" } },
  });

  const managedPartyIds = memberships
    .filter((membership) => canManageParty(membership.role as PartyRole))
    .map((membership) => membership.partyId);

  const pending =
    managedPartyIds.length > 0
      ? await prisma.membership.groupBy({
          by: ["partyId"],
          where: { partyId: { in: managedPartyIds }, status: "PENDING" },
          _count: { _all: true },
        })
      : [];
  const pendingByParty = new Map(pending.map((row) => [row.partyId, row._count._all]));

  return memberships.map((membership) => ({
    ...membership.party,
    organizerName: membership.party.organizer.fullName,
    activeMemberCount: membership.party._count.memberships,
    membershipRole: membership.role,
    pendingRequestCount: pendingByParty.get(membership.partyId) ?? 0,
  }));
}

/** Public discovery: listing fields only, for parties the user has no tie to. */
export async function listPublicParties(userId: string): Promise<PartySummary[]> {
  const parties = await prisma.party.findMany({
    where: { visibility: "PUBLIC", memberships: { none: { userId } } },
    include: {
      organizer: { select: { fullName: true } },
      _count: { select: { memberships: { where: { status: "ACTIVE" } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  return parties.map((party) => ({
    ...party,
    organizerName: party.organizer.fullName,
    activeMemberCount: party._count.memberships,
  }));
}

export async function findPartyByInviteToken(
  token: string,
): Promise<PartyView | null> {
  return prisma.party.findUnique({
    where: { inviteToken: token },
    include: { organizer: { select: { fullName: true } } },
  });
}
