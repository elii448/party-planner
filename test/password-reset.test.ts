import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";

import { resetDatabase } from "./db";
import { createTestUser } from "./factories";

describe("email on the account", () => {
  beforeEach(resetDatabase);

  it("stores an email and reads it back", async () => {
    const user = await createTestUser({ email: "ada@example.test" });

    expect(user.email).toBe("ada@example.test");
  });

  it("allows any number of accounts without an email", async () => {
    await createTestUser();
    await createTestUser();

    expect(await prisma.user.count({ where: { email: null } })).toBe(2);
  });

  it("refuses a second account with the same email", async () => {
    await createTestUser({ email: "ada@example.test" });

    await expect(
      createTestUser({ email: "ada@example.test" }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
});
