import { describe, expect, it } from "vitest";

import { signUpSchema } from "@/lib/validation";

const base = {
  fullName: "Ada Lovelace",
  username: "ada",
  password: "party1234",
  confirmPassword: "party1234",
};

describe("signUpSchema", () => {
  it("requires a well-formed email", () => {
    expect(signUpSchema.safeParse(base).success).toBe(false);
    expect(signUpSchema.safeParse({ ...base, email: "" }).success).toBe(false);

    const malformed = signUpSchema.safeParse({ ...base, email: "not-an-email" });
    expect(malformed.success).toBe(false);
    if (malformed.success) return;
    expect(malformed.error.issues[0]?.path[0]).toBe("email");
  });

  it("trims and lowercases the email", () => {
    const parsed = signUpSchema.safeParse({ ...base, email: "  Ada@Example.TEST " });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.email).toBe("ada@example.test");
  });
});
