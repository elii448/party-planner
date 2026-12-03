import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";
import { createParty, joinByInviteToken } from "@/server/parties";
import {
  castVote,
  closePoll,
  createPoll,
  getPoll,
  reopenDatePoll,
} from "@/server/polls";
import { listConfirmedDates } from "@/server/calendar";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

beforeEach(async () => {
  await resetDatabase();
});

async function setupConfirmedDate() {
  const host = await createTestUser({ fullName: "Host" });
  const guest = await createTestUser({ fullName: "Guest" });
  const party = await createParty(
    { name: "Party", details: "", visibility: "PRIVATE", joinPolicy: "OPEN" },
    host.id,
  );
  await joinByInviteToken(party.inviteToken, guest.id);

  const poll = await createPoll(party.id, host.id, {
    type: "DATE",
    topic: null,
    options: ["2027-05-10", "2027-05-17"],
  });
  const options = (await getPoll(party.id, poll.id))!.options;
  await castVote(party.id, poll.id, options[1].id, guest.id);
  await closePoll(party.id, poll.id);

  return { host, guest, party, poll, options };
}

describe("reopening the date poll", () => {
  it("clears votes, unpins the date, and advances the round", async () => {
    const { host, party, poll } = await setupConfirmedDate();
    const before = await prisma.party.findUniqueOrThrow({ where: { id: party.id } });
    expect(before.confirmedDate).toBe("2027-05-17");

    await reopenDatePoll(party.id, poll.id);

    const after = await prisma.party.findUniqueOrThrow({ where: { id: party.id } });
    expect(after.confirmedDate).toBeNull();

    const reopened = await getPoll(party.id, poll.id);
    expect(reopened?.status).toBe("OPEN");
    expect(reopened?.round).toBe(2);
    expect(reopened?.confirmedOptionId).toBeNull();
    expect(reopened?.closedAt).toBeNull();
    expect(reopened?.options.flatMap((option) => option.votes)).toHaveLength(0);

    await expect(listConfirmedDates(host.id)).resolves.toEqual([]);
  });

  it("drops out of members' calendars until a new winner is confirmed", async () => {
    const { guest, party, poll } = await setupConfirmedDate();
    await expect(listConfirmedDates(guest.id)).resolves.toHaveLength(1);

    await reopenDatePoll(party.id, poll.id);
    await expect(listConfirmedDates(guest.id)).resolves.toEqual([]);

    const reopened = await getPoll(party.id, poll.id);
    const options = reopened!.options;
    await castVote(party.id, poll.id, options[0].id, guest.id);
    await closePoll(party.id, poll.id);

    const dates = await listConfirmedDates(guest.id);
    expect(dates[0]?.date).toBe("2027-05-10");

    const round = (await getPoll(party.id, poll.id))!.round;
    expect(round).toBe(2);
  });

  it("leaves a confirmed place alone", async () => {
    const { host, guest, party, poll } = await setupConfirmedDate();
    const place = await createPoll(party.id, host.id, {
      type: "PLACE",
      topic: null,
      options: ["Garden", "Park"],
    });
    const placeOption = (await getPoll(party.id, place.id))!.options[0];
    await castVote(party.id, place.id, placeOption.id, guest.id);
    await closePoll(party.id, place.id);

    await reopenDatePoll(party.id, poll.id);

    const updated = await prisma.party.findUniqueOrThrow({ where: { id: party.id } });
    expect(updated.confirmedPlace).toBe("Garden");
    expect(updated.confirmedDate).toBeNull();
  });

  it("refuses non-date polls and polls that are already open", async () => {
    const { host, party, poll } = await setupConfirmedDate();
    const other = await createPoll(party.id, host.id, {
      type: "OTHER",
      topic: "What to bring",
      options: ["Dishes", "Drinks"],
    });

    await expect(reopenDatePoll(party.id, other.id)).rejects.toMatchObject({
      code: "NOT_DATE_POLL",
    });

    await reopenDatePoll(party.id, poll.id);
    await expect(reopenDatePoll(party.id, poll.id)).rejects.toMatchObject({
      code: "POLL_OPEN",
    });
  });
});
