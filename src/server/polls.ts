import type { Poll, PollOption, Prisma, User, Vote } from "@prisma/client";

import type { PollStatus } from "@/lib/enums";
import type { PollInput } from "@/lib/poll-validation";

import { prisma } from "./db";
import { DomainError } from "./errors";

export type VoteWithVoter = Vote & { user: Pick<User, "fullName"> };
export type PollOptionWithVotes = PollOption & { votes: VoteWithVoter[] };
export type PollWithOptions = Poll & { options: PollOptionWithVotes[] };

const pollInclude = {
  options: {
    orderBy: { position: "asc" },
    include: { votes: { include: { user: { select: { fullName: true } } } } },
  },
} satisfies Prisma.PollInclude;

export async function listPolls(
  partyId: string,
  status?: PollStatus,
): Promise<PollWithOptions[]> {
  return prisma.poll.findMany({
    where: { partyId, ...(status ? { status } : {}) },
    include: pollInclude,
    orderBy: { createdAt: "asc" },
  });
}

export async function getPoll(
  partyId: string,
  pollId: string,
): Promise<PollWithOptions | null> {
  return prisma.poll.findFirst({
    where: { id: pollId, partyId },
    include: pollInclude,
  });
}

async function requirePoll(
  partyId: string,
  pollId: string,
): Promise<PollWithOptions> {
  const poll = await getPoll(partyId, pollId);
  if (!poll) throw new DomainError("POLL_NOT_FOUND", "That poll does not exist.");
  return poll;
}

export async function findDatePoll(partyId: string) {
  return prisma.poll.findFirst({ where: { partyId, type: "DATE" } });
}

/** The party page links the Place row to the newest place poll still taking votes. */
export async function findOpenPlacePoll(partyId: string) {
  return prisma.poll.findFirst({
    where: { partyId, type: "PLACE", status: "OPEN" },
    orderBy: { createdAt: "desc" },
  });
}

export async function createPoll(
  partyId: string,
  createdById: string,
  input: PollInput,
): Promise<Poll> {
  if (input.type === "DATE") {
    const existing = await findDatePoll(partyId);
    if (existing) {
      throw new DomainError(
        "DATE_POLL_EXISTS",
        "This party already has a date poll. Reopen it instead of creating another.",
      );
    }
  }

  try {
    return await prisma.poll.create({
      data: {
        partyId,
        type: input.type,
        topic: input.type === "OTHER" ? input.topic : null,
        createdById,
        options: {
          create: input.options.map((label, index) => ({ label, position: index })),
        },
      },
    });
  } catch (error) {
    // The partial unique index is the backstop for concurrent create attempts.
    if ((error as { code?: string }).code === "P2002") {
      throw new DomainError(
        "DATE_POLL_EXISTS",
        "This party already has a date poll. Reopen it instead of creating another.",
      );
    }
    throw error;
  }
}

export async function addOption(
  partyId: string,
  pollId: string,
  label: string,
): Promise<void> {
  const poll = await requirePoll(partyId, pollId);
  if (poll.status !== "OPEN") {
    throw new DomainError("POLL_CLOSED", "This poll is already closed.");
  }
  if (poll.options.length >= 8) {
    throw new DomainError("TOO_MANY_OPTIONS", "A poll can hold at most 8 options.");
  }
  const duplicate = poll.options.some(
    (option) => option.label.toLowerCase() === label.toLowerCase(),
  );
  if (duplicate) {
    throw new DomainError("DUPLICATE_OPTION", "That option is already in the poll.");
  }

  await prisma.pollOption.create({
    data: {
      pollId,
      label,
      position: poll.options.reduce((max, option) => Math.max(max, option.position), -1) + 1,
    },
  });
}

export async function castVote(
  partyId: string,
  pollId: string,
  optionId: string,
  userId: string,
): Promise<void> {
  const poll = await requirePoll(partyId, pollId);
  if (poll.status !== "OPEN") {
    throw new DomainError("POLL_CLOSED", "This poll is closed; votes are final.");
  }
  if (!poll.options.some((option) => option.id === optionId)) {
    throw new DomainError("BAD_OPTION", "That option is not part of this poll.");
  }

  await prisma.vote.upsert({
    where: { pollId_userId: { pollId, userId } },
    create: { pollId, userId, optionId },
    update: { optionId },
  });
}

export type OptionSummary = {
  id: string;
  label: string;
  position: number;
  count: number;
  voterNames: string[];
};

export type PollSummary = {
  options: OptionSummary[];
  totalVotes: number;
  leadingOptionIds: string[];
  isTie: boolean;
};

export function summarizePoll(poll: PollWithOptions): PollSummary {
  const options = poll.options.map((option) => ({
    id: option.id,
    label: option.label,
    position: option.position,
    count: option.votes.length,
    voterNames: option.votes.map((vote) => vote.user.fullName),
  }));

  const totalVotes = options.reduce((total, option) => total + option.count, 0);
  const highest = options.reduce((max, option) => Math.max(max, option.count), 0);
  const leadingOptionIds =
    highest > 0 ? options.filter((option) => option.count === highest).map((o) => o.id) : [];

  return {
    options,
    totalVotes,
    leadingOptionIds,
    isTie: leadingOptionIds.length > 1,
  };
}

export function findUserVote(
  poll: PollWithOptions,
  userId: string,
): string | null {
  for (const option of poll.options) {
    if (option.votes.some((vote) => vote.userId === userId)) return option.id;
  }
  return null;
}

export type ClosePollResult =
  | { status: "closed"; confirmedLabel: string; confirmedOptionId: string }
  | { status: "tie"; optionIds: string[] }
  | { status: "no_votes" };

async function confirmWinner(
  poll: PollWithOptions,
  optionId: string,
): Promise<void> {
  const option = poll.options.find((candidate) => candidate.id === optionId);
  if (!option) throw new DomainError("BAD_OPTION", "That option is not part of this poll.");

  await prisma.$transaction(async (tx) => {
    await tx.poll.update({
      where: { id: poll.id },
      data: { status: "CLOSED", confirmedOptionId: optionId, closedAt: new Date() },
    });

    if (poll.type === "DATE") {
      await tx.party.update({
        where: { id: poll.partyId },
        data: { confirmedDate: option.label },
      });
    } else if (poll.type === "PLACE") {
      await tx.party.update({
        where: { id: poll.partyId },
        data: { confirmedPlace: option.label },
      });
    }
  });
}

export async function closePoll(
  partyId: string,
  pollId: string,
): Promise<ClosePollResult> {
  const poll = await requirePoll(partyId, pollId);

  if (poll.status === "CLOSED") {
    const confirmed = poll.options.find((option) => option.id === poll.confirmedOptionId);
    return {
      status: "closed",
      confirmedOptionId: poll.confirmedOptionId ?? "",
      confirmedLabel: confirmed?.label ?? "",
    };
  }

  const summary = summarizePoll(poll);
  if (summary.totalVotes === 0) return { status: "no_votes" };
  if (summary.isTie) return { status: "tie", optionIds: summary.leadingOptionIds };

  const winner = summary.options.find((option) => option.id === summary.leadingOptionIds[0]);
  if (!winner) return { status: "no_votes" };

  await confirmWinner(poll, winner.id);
  return { status: "closed", confirmedLabel: winner.label, confirmedOptionId: winner.id };
}

/**
 * Reschedules a party: the date poll reopens, every vote is discarded, the round
 * advances, and the confirmed date is unpinned.
 */
export async function reopenDatePoll(partyId: string, pollId: string): Promise<void> {
  const poll = await requirePoll(partyId, pollId);
  if (poll.type !== "DATE") {
    throw new DomainError("NOT_DATE_POLL", "Only a date poll can be reopened.");
  }
  if (poll.status === "OPEN") {
    throw new DomainError("POLL_OPEN", "This date poll is already open.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.vote.deleteMany({ where: { pollId } });
    await tx.poll.update({
      where: { id: pollId },
      data: {
        status: "OPEN",
        confirmedOptionId: null,
        closedAt: null,
        round: { increment: 1 },
      },
    });
    await tx.party.update({
      where: { id: partyId },
      data: { confirmedDate: null },
    });
  });
}

/** Used to break a tie: the organizer picks one of the tied options. */
export async function confirmOption(
  partyId: string,
  pollId: string,
  optionId: string,
): Promise<void> {
  const poll = await requirePoll(partyId, pollId);
  if (poll.status !== "OPEN") {
    throw new DomainError("POLL_CLOSED", "This poll is already closed.");
  }
  await confirmWinner(poll, optionId);
}
