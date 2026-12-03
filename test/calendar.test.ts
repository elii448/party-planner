import { beforeEach, describe, expect, it } from "vitest";

import { buildMonthGrid, chunkIntoWeeks, isMonthKey } from "@/lib/calendar";
import { prisma } from "@/server/db";
import { createParty, joinByInviteToken } from "@/server/parties";
import { listConfirmedDates } from "@/server/calendar";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

beforeEach(async () => {
  await resetDatabase();
});

describe("month grid", () => {
  it("pads to whole Monday-start weeks", () => {
    const days = buildMonthGrid("2027-05");
    expect(days).toHaveLength(42);
    expect(days[0]?.date).toBe("2027-04-26");
    expect(days[41]?.date).toBe("2027-06-06");
    expect(days.filter((day) => day.inMonth)).toHaveLength(31);
    expect(days.filter((day) => day.inMonth)[0]?.date).toBe("2027-05-01");
  });

  it("chunks into weeks of seven", () => {
    const weeks = chunkIntoWeeks(buildMonthGrid("2027-05"));
    expect(weeks).toHaveLength(6);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  it("validates month keys", () => {
    expect(isMonthKey("2027-05")).toBe(true);
    expect(isMonthKey("2027-13")).toBe(false);
    expect(isMonthKey("2027-5")).toBe(false);
    expect(isMonthKey(undefined)).toBe(false);
  });
});

describe("listConfirmedDates", () => {
  it("returns confirmed dates for active members only", async () => {
    const host = await createTestUser();
    const guest = await createTestUser();
    const pending = await createTestUser();
    const stranger = await createTestUser();

    const party = await createParty(
      { name: "Confirmed Party", details: "", visibility: "PRIVATE", joinPolicy: "OPEN" },
      host.id,
    );
    await joinByInviteToken(party.inviteToken, guest.id);

    const approvalParty = await createParty(
      { name: "Pending Party", details: "", visibility: "PUBLIC", joinPolicy: "APPROVAL" },
      host.id,
    );
    await joinByInviteToken(approvalParty.inviteToken, pending.id); // stays pending

    await prisma.party.update({
      where: { id: party.id },
      data: { confirmedDate: "2027-05-10" },
    });
    await prisma.party.update({
      where: { id: approvalParty.id },
      data: { confirmedDate: "2027-06-01" },
    });

    await expect(listConfirmedDates(guest.id)).resolves.toEqual([
      { partyId: party.id, partyName: "Confirmed Party", date: "2027-05-10" },
    ]);
    await expect(listConfirmedDates(host.id)).resolves.toHaveLength(2);
    await expect(listConfirmedDates(pending.id)).resolves.toEqual([]);
    await expect(listConfirmedDates(stranger.id)).resolves.toEqual([]);
  });

  it("omits parties without a confirmed date and sorts by date", async () => {
    const host = await createTestUser();
    const unconfirmed = await createParty(
      { name: "No date yet", details: "", visibility: "PRIVATE", joinPolicy: "OPEN" },
      host.id,
    );
    const later = await createParty(
      { name: "Later", details: "", visibility: "PRIVATE", joinPolicy: "OPEN" },
      host.id,
    );
    const sooner = await createParty(
      { name: "Sooner", details: "", visibility: "PRIVATE", joinPolicy: "OPEN" },
      host.id,
    );

    await prisma.party.update({
      where: { id: later.id },
      data: { confirmedDate: "2027-09-01" },
    });
    await prisma.party.update({
      where: { id: sooner.id },
      data: { confirmedDate: "2027-01-05" },
    });

    const dates = await listConfirmedDates(host.id);
    expect(dates.map((entry) => entry.partyName)).toEqual(["Sooner", "Later"]);
    expect(dates.map((entry) => entry.partyId)).not.toContain(unconfirmed.id);
  });
});
