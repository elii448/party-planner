import { prisma } from "@/server/db";

/** Wipe every table in FK-safe order. Call from beforeEach in DB-backed suites. */
export async function resetDatabase(): Promise<void> {
  await prisma.tourProgress.deleteMany();
  await prisma.drawAssignment.deleteMany();
  await prisma.draw.deleteMany();
  await prisma.vote.deleteMany();
  await prisma.pollOption.deleteMany();
  await prisma.poll.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.party.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();
}
