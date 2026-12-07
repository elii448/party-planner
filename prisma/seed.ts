import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const PASSWORD = "party1234";
const USERNAMES = ["ada", "grace", "alan"];

/**
 * Demo data for local play: three friends, one party with a confirmed date, an
 * open place poll, an open "what to bring" poll, and a gift draw.
 * Re-runnable: it replaces the seeded accounts and anything they organize.
 */
async function main() {
  await prisma.party.deleteMany({
    where: { organizer: { username: { in: USERNAMES } } },
  });
  await prisma.user.deleteMany({ where: { username: { in: USERNAMES } } });

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const ada = await prisma.user.create({
    data: { fullName: "Ada Lovelace", username: "ada", email: "ada@example.com", passwordHash },
  });
  const grace = await prisma.user.create({
    data: { fullName: "Grace Hopper", username: "grace", email: "grace@example.com", passwordHash },
  });
  const alan = await prisma.user.create({
    data: { fullName: "Alan Turing", username: "alan", email: "alan@example.com", passwordHash },
  });

  // The demo accounts are returning users: smoke and manual demos must not open
  // the first-run tour over them. The permanent entry still opens it by hand.
  await prisma.tourProgress.createMany({
    data: [ada, grace, alan].map((user) => ({
      userId: user.id,
      step: "account",
      status: "COMPLETED",
    })),
  });

  const party = await prisma.party.create({
    data: {
      name: "Ada's 30th",
      details: "Backyard party. Bring a chair if you can, and a gift under £15.",
      visibility: "PRIVATE",
      joinPolicy: "OPEN",
      inviteToken: "ada-30th-demo-invite",
      organizerId: ada.id,
      confirmedDate: "2027-05-10",
      memberships: {
        create: [
          { userId: ada.id, role: "ORGANIZER", status: "ACTIVE" },
          { userId: grace.id, role: "CO_ORGANIZER", status: "ACTIVE" },
          { userId: alan.id, role: "MEMBER", status: "ACTIVE" },
        ],
      },
    },
  });

  // A closed date poll, as if the group already voted.
  const datePoll = await prisma.poll.create({
    data: {
      partyId: party.id,
      type: "DATE",
      status: "CLOSED",
      createdById: ada.id,
      closedAt: new Date(),
      options: {
        create: [
          { label: "2027-05-10", position: 0 },
          { label: "2027-05-17", position: 1 },
        ],
      },
    },
    include: { options: { orderBy: { position: "asc" } } },
  });
  await prisma.poll.update({
    where: { id: datePoll.id },
    data: { confirmedOptionId: datePoll.options[0]?.id },
  });
  await prisma.vote.createMany({
    data: [
      { pollId: datePoll.id, optionId: datePoll.options[0]!.id, userId: grace.id },
      { pollId: datePoll.id, optionId: datePoll.options[0]!.id, userId: alan.id },
    ],
  });

  // An open place poll with one vote so far.
  const placePoll = await prisma.poll.create({
    data: {
      partyId: party.id,
      type: "PLACE",
      status: "OPEN",
      createdById: ada.id,
      options: {
        create: [
          { label: "The back garden", position: 0 },
          { label: "The park pavilion", position: 1 },
        ],
      },
    },
    include: { options: { orderBy: { position: "asc" } } },
  });
  await prisma.vote.create({
    data: {
      pollId: placePoll.id,
      optionId: placePoll.options[0]!.id,
      userId: grace.id,
    },
  });

  // An open "what to bring" poll.
  await prisma.poll.create({
    data: {
      partyId: party.id,
      type: "OTHER",
      topic: "What should everyone bring?",
      status: "OPEN",
      createdById: grace.id,
      options: {
        create: [
          { label: "A dish to share", position: 0 },
          { label: "Drinks", position: 1 },
          { label: "Dessert", position: 2 },
        ],
      },
    },
  });

  // A gift draw over the three members. Like any finished draw, it leaves the roulette locked.
  await prisma.draw.create({
    data: {
      partyId: party.id,
      createdById: ada.id,
      assignments: {
        create: [
          { giverId: ada.id, receiverId: grace.id },
          { giverId: grace.id, receiverId: alan.id },
          { giverId: alan.id, receiverId: ada.id },
        ],
      },
    },
  });

  console.log("Seeded demo data.");
  console.log(`  Users: ${USERNAMES.join(", ")} — password: ${PASSWORD}`);
  console.log("  Party: Ada's 30th (private, confirmed 2027-05-10)");
  console.log("  Open the party's invite page at /join/ada-30th-demo-invite");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
