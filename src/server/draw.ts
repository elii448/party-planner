import type { Prisma } from "@prisma/client";

import { prisma } from "./db";
import { DomainError } from "./errors";

export type Assignment = { giverId: string; receiverId: string };

function shuffleInPlace<T>(items: T[], random: () => number): void {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapWith = Math.floor(random() * (index + 1));
    [items[index], items[swapWith]] = [items[swapWith], items[index]];
  }
}

/**
 * Draws an exchange-gift assignment where nobody gets themselves. Two members is
 * the smallest workable draw (each gets the other). A rotation is the fallback so
 * a derangement is always produced, never an error.
 */
export function derangeIds(
  ids: string[],
  random: () => number = Math.random,
): Assignment[] {
  if (ids.length < 2) {
    throw new DomainError("NEEDS_TWO_MEMBERS", "A draw needs at least two members.");
  }

  const receivers = [...ids];
  for (let attempt = 0; attempt < 200; attempt += 1) {
    shuffleInPlace(receivers, random);
    if (receivers.every((receiver, index) => receiver !== ids[index])) {
      return ids.map((giverId, index) => ({ giverId, receiverId: receivers[index] }));
    }
  }

  return ids.map((giverId, index) => ({
    giverId,
    receiverId: ids[(index + 1) % ids.length],
  }));
}

const drawInclude = {
  createdBy: { select: { fullName: true } },
  assignments: true,
} satisfies Prisma.DrawInclude;

export type DrawRecord = Prisma.DrawGetPayload<{ include: typeof drawInclude }>;

/**
 * A roulette starts locked so the draw cannot run over a half-joined party.
 * Running a draw consumes the manager's unlock and replaces any earlier draw in
 * the same transaction: nobody keeps a stale assignment, and the party is locked
 * again until somebody deliberately unlocks it.
 *
 * The unlock is claimed with a conditional update, so two managers drawing at the
 * same time cannot both win: exactly one draw per unlock.
 */
export async function runDraw(partyId: string, createdById: string): Promise<DrawRecord> {
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.party.updateMany({
      where: { id: partyId, rouletteUnlocked: true },
      data: { rouletteUnlocked: false },
    });
    if (claimed.count === 0) {
      throw new DomainError(
        "ROULETTE_LOCKED",
        "The roulette is locked. Unlock it before running the draw.",
      );
    }

    // Read after the claim, inside the same transaction: a member approved just
    // before this point is included. An undersized party throws, which rolls the
    // claim back — the unlock is not spent, so the manager can retry after a join.
    const members = await tx.membership.findMany({
      where: { partyId, status: "ACTIVE" },
      select: { userId: true },
    });
    const pairs = derangeIds(members.map((member) => member.userId));

    await tx.drawAssignment.deleteMany({ where: { draw: { partyId } } });
    await tx.draw.deleteMany({ where: { partyId } });
    return tx.draw.create({
      data: {
        partyId,
        createdById,
        assignments: { create: pairs },
      },
      include: drawInclude,
    });
  });
}

/**
 * Unlocks the roulette for one draw. Purely a flag: the current assignments stay
 * readable until the next successful draw replaces them. If this lands just after
 * another manager's draw commits, the party simply stays unlocked — a state the page
 * shows, and one any manager may set, because unlocking never touches assignments.
 */
export async function unlockRoulette(partyId: string): Promise<void> {
  await prisma.party.update({
    where: { id: partyId },
    data: { rouletteUnlocked: true },
  });
}

/** Metadata only: never returns other members' assignments. */
export async function getDrawSummary(partyId: string) {
  const draw = await prisma.draw.findUnique({
    where: { partyId },
    select: {
      id: true,
      createdAt: true,
      createdBy: { select: { fullName: true } },
      _count: { select: { assignments: true } },
    },
  });
  return draw;
}

export type MyAssignment = {
  drawnAt: Date;
  receiverName: string;
  receiverUsername: string;
};

/** The one assignment the signed-in member is allowed to see. */
export async function getMyAssignment(
  partyId: string,
  userId: string,
): Promise<MyAssignment | null> {
  const draw = await prisma.draw.findUnique({
    where: { partyId },
    select: { id: true, createdAt: true },
  });
  if (!draw) return null;

  const assignment = await prisma.drawAssignment.findUnique({
    where: { drawId_giverId: { drawId: draw.id, giverId: userId } },
    include: { receiver: { select: { fullName: true, username: true } } },
  });
  if (!assignment) return null;

  return {
    drawnAt: draw.createdAt,
    receiverName: assignment.receiver.fullName,
    receiverUsername: assignment.receiver.username,
  };
}

export type MyDrawEntry = {
  partyId: string;
  partyName: string;
  receiverName: string | null;
  drawnAt: Date | null;
};

/** Every draw the member participates in, with only their own assignment. */
export async function listMyDraws(userId: string): Promise<MyDrawEntry[]> {
  const memberships = await prisma.membership.findMany({
    where: {
      userId,
      status: "ACTIVE",
      party: { draw: { isNot: null } },
    },
    include: {
      party: {
        select: {
          id: true,
          name: true,
          draw: {
            select: {
              createdAt: true,
              assignments: {
                where: { giverId: userId },
                select: { receiver: { select: { fullName: true } } },
              },
            },
          },
        },
      },
    },
    orderBy: { party: { createdAt: "desc" } },
  });

  return memberships.map((membership) => ({
    partyId: membership.party.id,
    partyName: membership.party.name,
    receiverName: membership.party.draw?.assignments[0]?.receiver.fullName ?? null,
    drawnAt: membership.party.draw?.createdAt ?? null,
  }));
}
