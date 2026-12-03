import bcrypt from "bcryptjs";

import { prisma } from "@/server/db";

let counter = 0;

/**
 * Users are cheap fixtures. Hashing with a low cost keeps the suite fast; the
 * production cost only matters for real hashes, and verification reads the
 * cost from the stored hash.
 */
export async function createTestUser(overrides: {
  fullName?: string;
  username?: string;
  password?: string;
} = {}) {
  counter += 1;
  const username = overrides.username ?? `tester${counter}`;
  const password = overrides.password ?? "password123";

  return prisma.user.create({
    data: {
      fullName: overrides.fullName ?? `Test User ${counter}`,
      username,
      passwordHash: await bcrypt.hash(password, 4),
    },
  });
}
