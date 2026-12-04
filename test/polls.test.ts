import { beforeEach, describe, expect, it } from "vitest";

import { parsePollInput } from "@/lib/poll-validation";
import { prisma } from "@/server/db";
import { createParty, joinByInviteToken } from "@/server/parties";
import {
  addOption,
  castVote,
  closePoll,
  confirmOption,
  createPoll,
  findOpenPlacePoll,
  findUserVote,
  getPoll,
  listPolls,
  summarizePoll,
} from "@/server/polls";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

beforeEach(async () => {
  await resetDatabase();
});

async function setupParty() {
  const host = await createTestUser({ fullName: "Host" });
  const guest = await createTestUser({ fullName: "Guest" });
  const party = await createParty(
    { name: "Party", details: "", visibility: "PRIVATE", joinPolicy: "OPEN" },
    host.id,
  );
  await joinByInviteToken(party.inviteToken, guest.id);
  return { host, guest, party };
}

describe("parsePollInput", () => {
  it("sorts date options and rejects duplicate or invalid dates", () => {
    const ok = parsePollInput({
      type: "DATE",
      options: ["2027-05-17", "2027-05-10", "2027-05-13"],
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.data.options).toEqual(["2027-05-10", "2027-05-13", "2027-05-17"]);

    const duplicate = parsePollInput({
      type: "DATE",
      options: ["2027-05-10", "2027-05-10"],
    });
    expect(duplicate.ok).toBe(false);

    const invalid = parsePollInput({ type: "DATE", options: ["2027-02-30", "2027-05-10"] });
    expect(invalid.ok).toBe(false);
  });

  it("requires two to eight distinct options", () => {
    expect(parsePollInput({ type: "PLACE", options: ["Garden"] }).ok).toBe(false);
    expect(
      parsePollInput({ type: "PLACE", options: ["Garden", "Park", "Hall", "Pub", "Cafe"] })
        .ok,
    ).toBe(true);
    expect(
      parsePollInput({
        type: "PLACE",
        options: ["A", "B", "C", "D", "E", "F", "G", "H", "I"],
      }).ok,
    ).toBe(false);
    expect(parsePollInput({ type: "PLACE", options: ["Park", " park "] }).ok).toBe(false);
  });

  it("requires a topic for other polls and clears it elsewhere", () => {
    expect(
      parsePollInput({ type: "OTHER", topic: "", options: ["Dishes", "Drinks"] }).ok,
    ).toBe(false);

    const ok = parsePollInput({
      type: "OTHER",
      topic: "  What to bring  ",
      options: ["Dishes", "Drinks"],
    });
    expect(ok).toEqual({
      ok: true,
      data: { type: "OTHER", topic: "What to bring", options: ["Dishes", "Drinks"] },
    });

    const place = parsePollInput({ type: "PLACE", topic: "ignored", options: ["Park", "Pub"] });
    expect(place.ok && place.data.topic).toBeNull();
  });
});

describe("creating polls", () => {
  it("allows exactly one date poll per party", async () => {
    const { host, party } = await setupParty();

    const poll = await createPoll(party.id, host.id, {
      type: "DATE",
      topic: null,
      options: ["2027-05-10", "2027-05-17"],
    });
    expect(poll.type).toBe("DATE");

    await expect(
      createPoll(party.id, host.id, {
        type: "DATE",
        topic: null,
        options: ["2027-06-01", "2027-06-02"],
      }),
    ).rejects.toMatchObject({ code: "DATE_POLL_EXISTS" });
  });

  it("allows repeat place and other polls and stores their topic", async () => {
    const { host, party } = await setupParty();

    await createPoll(party.id, host.id, { type: "PLACE", topic: null, options: ["Garden", "Park"] });
    const second = await createPoll(party.id, host.id, {
      type: "PLACE",
      topic: null,
      options: ["Pub", "Cafe"],
    });
    expect(second.type).toBe("PLACE");

    const other = await createPoll(party.id, host.id, {
      type: "OTHER",
      topic: "What to bring",
      options: ["Dishes", "Drinks"],
    });
    expect(other.topic).toBe("What to bring");
  });
});

describe("listing polls", () => {
  it("lists only open polls when filtered to OPEN", async () => {
    const { host, guest, party } = await setupParty();
    const date = await createPoll(party.id, host.id, {
      type: "DATE",
      topic: null,
      options: ["2027-05-10", "2027-05-17"],
    });
    const place = await createPoll(party.id, host.id, {
      type: "PLACE",
      topic: null,
      options: ["Garden", "Park"],
    });
    const placeOption = (await getPoll(party.id, place.id))!.options[0];
    await castVote(party.id, place.id, placeOption.id, guest.id);
    await closePoll(party.id, place.id);

    const open = await listPolls(party.id, "OPEN");
    expect(open.map((poll) => poll.id)).toEqual([date.id]);

    const all = await listPolls(party.id);
    expect(all.map((poll) => poll.id).sort()).toEqual([date.id, place.id].sort());
  });

  it("finds the newest open place poll and returns null when none is open", async () => {
    const { host, guest, party } = await setupParty();
    await createPoll(party.id, host.id, {
      type: "DATE",
      topic: null,
      options: ["2027-05-10", "2027-05-17"],
    });
    expect(await findOpenPlacePoll(party.id)).toBeNull();

    const first = await createPoll(party.id, host.id, {
      type: "PLACE",
      topic: null,
      options: ["Garden", "Park"],
    });
    // Pin the ordering so the assertion never depends on clock resolution.
    await prisma.poll.update({
      where: { id: first.id },
      data: { createdAt: new Date("2020-01-01T00:00:00.000Z") },
    });
    const second = await createPoll(party.id, host.id, {
      type: "PLACE",
      topic: null,
      options: ["Hall", "Pub"],
    });
    expect((await findOpenPlacePoll(party.id))?.id).toBe(second.id);

    const secondOption = (await getPoll(party.id, second.id))!.options[0];
    await castVote(party.id, second.id, secondOption.id, guest.id);
    await closePoll(party.id, second.id);
    expect((await findOpenPlacePoll(party.id))?.id).toBe(first.id);

    const firstOption = (await getPoll(party.id, first.id))!.options[0];
    await castVote(party.id, first.id, firstOption.id, guest.id);
    await closePoll(party.id, first.id);
    expect(await findOpenPlacePoll(party.id)).toBeNull();
  });
});

describe("voting", () => {
  it("records one vote per member and lets them change it", async () => {
    const { host, guest, party } = await setupParty();
    const poll = await createPoll(party.id, host.id, {
      type: "DATE",
      topic: null,
      options: ["2027-05-10", "2027-05-17"],
    });
    const detail = await getPoll(party.id, poll.id);
    const [first, second] = detail!.options;

    await castVote(party.id, poll.id, first.id, guest.id);
    expect(findUserVote((await getPoll(party.id, poll.id))!, guest.id)).toBe(first.id);

    await castVote(party.id, poll.id, second.id, guest.id);
    const afterChange = await getPoll(party.id, poll.id);
    expect(findUserVote(afterChange!, guest.id)).toBe(second.id);
    expect(afterChange!.options.flatMap((option) => option.votes)).toHaveLength(1);
  });

  it("rejects votes for options of another poll and votes on closed polls", async () => {
    const { host, guest, party } = await setupParty();
    const poll = await createPoll(party.id, host.id, {
      type: "DATE",
      topic: null,
      options: ["2027-05-10", "2027-05-17"],
    });
    const place = await createPoll(party.id, host.id, {
      type: "PLACE",
      topic: null,
      options: ["Garden", "Park"],
    });

    const placeOption = (await getPoll(party.id, place.id))!.options[0];
    await expect(castVote(party.id, poll.id, placeOption.id, guest.id)).rejects.toMatchObject({
      code: "BAD_OPTION",
    });

    const options = (await getPoll(party.id, poll.id))!.options;
    await castVote(party.id, poll.id, options[0].id, guest.id);
    await closePoll(party.id, poll.id);

    await expect(castVote(party.id, poll.id, options[1].id, guest.id)).rejects.toMatchObject({
      code: "POLL_CLOSED",
    });
  });
});

describe("closing polls", () => {
  it("refuses to close a poll without votes", async () => {
    const { host, party } = await setupParty();
    const poll = await createPoll(party.id, host.id, {
      type: "DATE",
      topic: null,
      options: ["2027-05-10", "2027-05-17"],
    });

    await expect(closePoll(party.id, poll.id)).resolves.toEqual({ status: "no_votes" });
  });

  it("confirms a winning date on the party", async () => {
    const { host, guest, party } = await setupParty();
    const poll = await createPoll(party.id, host.id, {
      type: "DATE",
      topic: null,
      options: ["2027-05-10", "2027-05-17"],
    });
    const options = (await getPoll(party.id, poll.id))!.options;

    await castVote(party.id, poll.id, options[1].id, host.id);
    await castVote(party.id, poll.id, options[1].id, guest.id);

    const result = await closePoll(party.id, poll.id);
    expect(result).toMatchObject({ status: "closed", confirmedLabel: "2027-05-17" });

    const updatedParty = await prisma.party.findUniqueOrThrow({ where: { id: party.id } });
    expect(updatedParty.confirmedDate).toBe("2027-05-17");

    const closed = await getPoll(party.id, poll.id);
    expect(closed?.status).toBe("CLOSED");
    expect(closed?.confirmedOptionId).toBe(options[1].id);
  });

  it("confirms a winning place and leaves other poll types unconfirmed", async () => {
    const { host, guest, party } = await setupParty();
    const place = await createPoll(party.id, host.id, {
      type: "PLACE",
      topic: null,
      options: ["The garden", "The park"],
    });
    const placeOptions = (await getPoll(party.id, place.id))!.options;
    await castVote(party.id, place.id, placeOptions[0].id, guest.id);

    await expect(closePoll(party.id, place.id)).resolves.toMatchObject({ status: "closed" });
    const updated = await prisma.party.findUniqueOrThrow({ where: { id: party.id } });
    expect(updated.confirmedPlace).toBe("The garden");

    const other = await createPoll(party.id, host.id, {
      type: "OTHER",
      topic: "What to bring",
      options: ["Dishes", "Drinks"],
    });
    const otherOptions = (await getPoll(party.id, other.id))!.options;
    await castVote(party.id, other.id, otherOptions[0].id, guest.id);
    await closePoll(party.id, other.id);
    const afterOther = await prisma.party.findUniqueOrThrow({ where: { id: party.id } });
    expect(afterOther.confirmedPlace).toBe("The garden");
    expect(afterOther.confirmedDate).toBeNull();
  });

  it("keeps a tied poll open until the organizer picks a winner", async () => {
    const { host, guest, party } = await setupParty();
    const poll = await createPoll(party.id, host.id, {
      type: "DATE",
      topic: null,
      options: ["2027-05-10", "2027-05-17"],
    });
    const options = (await getPoll(party.id, poll.id))!.options;

    await castVote(party.id, poll.id, options[0].id, host.id);
    await castVote(party.id, poll.id, options[1].id, guest.id);

    const summary = summarizePoll((await getPoll(party.id, poll.id))!);
    expect(summary.isTie).toBe(true);
    expect(summary.leadingOptionIds).toHaveLength(2);

    const result = await closePoll(party.id, poll.id);
    expect(result).toEqual({ status: "tie", optionIds: [options[0].id, options[1].id] });

    const stillOpen = await getPoll(party.id, poll.id);
    expect(stillOpen?.status).toBe("OPEN");

    await confirmOption(party.id, poll.id, options[1].id);
    const closed = await getPoll(party.id, poll.id);
    expect(closed?.status).toBe("CLOSED");
    expect((await prisma.party.findUniqueOrThrow({ where: { id: party.id } })).confirmedDate).toBe(
      "2027-05-17",
    );
  });
});

describe("adding options", () => {
  it("adds up to eight options and rejects duplicates", async () => {
    const { host, party } = await setupParty();
    const poll = await createPoll(party.id, host.id, {
      type: "PLACE",
      topic: null,
      options: ["Garden", "Park"],
    });

    await addOption(party.id, poll.id, "Rooftop");
    let detail = await getPoll(party.id, poll.id);
    expect(detail?.options.map((option) => option.label)).toEqual([
      "Garden",
      "Park",
      "Rooftop",
    ]);

    await expect(addOption(party.id, poll.id, "rooftop")).rejects.toMatchObject({
      code: "DUPLICATE_OPTION",
    });

    for (const label of ["Hall", "Pub", "Cafe", "Club", "Beach"]) {
      await addOption(party.id, poll.id, label);
    }
    detail = await getPoll(party.id, poll.id);
    expect(detail?.options).toHaveLength(8);
    await expect(addOption(party.id, poll.id, "Attic")).rejects.toMatchObject({
      code: "TOO_MANY_OPTIONS",
    });
  });

  it("refuses to add options to a closed poll", async () => {
    const { host, guest, party } = await setupParty();
    const poll = await createPoll(party.id, host.id, {
      type: "PLACE",
      topic: null,
      options: ["Garden", "Park"],
    });
    const options = (await getPoll(party.id, poll.id))!.options;
    await castVote(party.id, poll.id, options[0].id, guest.id);
    await closePoll(party.id, poll.id);

    await expect(addOption(party.id, poll.id, "Rooftop")).rejects.toMatchObject({
      code: "POLL_CLOSED",
    });
  });
});
