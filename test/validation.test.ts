import { describe, expect, it } from "vitest";

import { changeIdentitySchema, changeNameSchema, signUpSchema } from "@/lib/validation";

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

  it("rejects a name made only of invisible characters", () => {
    const invisible = String.fromCharCode(0x200b, 0x2060);

    expect(signUpSchema.safeParse({ ...base, fullName: invisible, email: "a@b.test" }).success)
      .toBe(false);
  });
});

describe("changeNameSchema", () => {
  it("rejects a blank full name", () => {
    const parsed = changeNameSchema.safeParse({ fullName: "   " });

    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(parsed.error.issues[0]?.path[0]).toBe("fullName");
  });

  it("trims the full name", () => {
    const parsed = changeNameSchema.safeParse({ fullName: "  Ada Lovelace  " });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.fullName).toBe("Ada Lovelace");
  });

  it("rejects a name longer than 80 characters", () => {
    const parsed = changeNameSchema.safeParse({ fullName: "a".repeat(81) });

    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(parsed.error.issues[0]?.path[0]).toBe("fullName");
  });

  it("rejects zero-width and bidi override characters", () => {
    const control = `${String.fromCharCode(0x200b)}Ada${String.fromCharCode(0x202e)}`;

    expect(changeNameSchema.safeParse({ fullName: control }).success).toBe(false);
  });

  it("keeps ordinary punctuation in a name", () => {
    const parsed = changeNameSchema.safeParse({ fullName: "Ada O'Byrne-Smith" });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.fullName).toBe("Ada O'Byrne-Smith");
  });
});

describe("changeIdentitySchema", () => {
  const identity = { username: "ada", email: "ada@example.test" };

  it("lowercases and trims the username", () => {
    const parsed = changeIdentitySchema.safeParse({
      ...identity,
      username: "  Ada_Lovelace ",
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.username).toBe("ada_lovelace");
  });

  it("rejects a username that breaks the shared rule", () => {
    const tooShort = changeIdentitySchema.safeParse({ ...identity, username: "ab" });
    expect(tooShort.success).toBe(false);

    const badChars = changeIdentitySchema.safeParse({ ...identity, username: "ada lovelace" });
    expect(badChars.success).toBe(false);
  });

  it("accepts a blank email and parses it as null", () => {
    const parsed = changeIdentitySchema.safeParse({ ...identity, email: "   " });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.email).toBeNull();
  });

  it("lowercases and trims a new email", () => {
    const parsed = changeIdentitySchema.safeParse({
      ...identity,
      email: "  Ada@Example.TEST ",
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.email).toBe("ada@example.test");
  });

  it("rejects a malformed email", () => {
    const parsed = changeIdentitySchema.safeParse({ ...identity, email: "not-an-email" });

    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(parsed.error.issues[0]?.path[0]).toBe("email");
  });
});
