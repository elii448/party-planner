import { prisma } from "./db";

export type ConfirmedDateEntry = {
  partyId: string;
  partyName: string;
  date: string; // 'YYYY-MM-DD'
};

/** Every confirmed date across the parties the user actively belongs to. */
export async function listConfirmedDates(
  userId: string,
): Promise<ConfirmedDateEntry[]> {
  const memberships = await prisma.membership.findMany({
    where: {
      userId,
      status: "ACTIVE",
      party: { confirmedDate: { not: null } },
    },
    include: {
      party: { select: { id: true, name: true, confirmedDate: true } },
    },
  });

  return memberships
    .map((membership) => ({
      partyId: membership.party.id,
      partyName: membership.party.name,
      date: membership.party.confirmedDate as string,
    }))
    .sort((left, right) => left.date.localeCompare(right.date));
}
