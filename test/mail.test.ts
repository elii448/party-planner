import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  checkMailConfig,
  MailConfigError,
  sendEmailChangedNotice,
  sendPasswordResetEmail,
} from "@/server/mail";

let dir: string;
let outbox: string;

function records(): Array<Record<string, string>> {
  if (!existsSync(outbox)) return [];
  return readFileSync(outbox, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, string>);
}

const message = {
  to: "ada@example.test",
  fullName: "Ada Lovelace",
  resetUrl: "http://localhost:3000/reset-password/token-abc",
  expiresInMinutes: 60,
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "pp-mail-"));
  outbox = join(dir, "outbox.jsonl");
  vi.stubEnv("MAIL_TRANSPORT", "outbox");
  vi.stubEnv("MAIL_OUTBOX_PATH", outbox);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

describe("email changed notice", () => {
  it("writes to the address that was dropped, not the new one", async () => {
    await sendEmailChangedNotice({
      to: "old@example.test",
      fullName: "Ada Lovelace",
      nextEmail: "new@example.test",
    });

    const [record, ...rest] = records();
    expect(rest).toHaveLength(0);
    expect(record?.to).toBe("old@example.test");
    expect(record?.subject).toContain("sign-in email changed");
    expect(record?.text).toContain("new@example.test");
    expect(record?.text).toContain("old@example.test");
  });

  it("says password reset is unavailable when the address is removed", async () => {
    await sendEmailChangedNotice({
      to: "old@example.test",
      fullName: "Ada Lovelace",
      nextEmail: null,
    });

    const [record] = records();
    expect(record?.text).toContain("no longer has an email address");
  });
});

describe("mail transport", () => {
  it("appends one JSON line holding the reset link", async () => {
    await sendPasswordResetEmail(message);

    const [record, ...rest] = records();
    expect(rest).toHaveLength(0);
    expect(record?.to).toBe("ada@example.test");
    expect(record?.url).toBe(message.resetUrl);
    expect(record?.text).toContain(message.resetUrl);
  });

  it("refuses the outbox in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MAIL_TRANSPORT", "outbox");

    await expect(sendPasswordResetEmail(message)).rejects.toThrow(/outbox/i);
    expect(existsSync(outbox)).toBe(false);
  });

  it("requires SMTP_URL for the smtp transport", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "smtp");
    vi.stubEnv("SMTP_URL", "");
    vi.stubEnv("MAIL_FROM", "party@example.test");

    // Config faults are their own error class so the action can rethrow them.
    await expect(sendPasswordResetEmail(message)).rejects.toBeInstanceOf(MailConfigError);
  });

  it("refuses the documentation placeholder host without dialling it", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "smtp");
    vi.stubEnv("SMTP_URL", "smtp://user:pass@smtp.example.com:587");
    vi.stubEnv("EMAIL_FROM", "Party Planner <party@example.com>");

    // A placeholder is a configuration fault, not a delivery fault the action has
    // to swallow: nothing resolves, so no link can ever leave.
    const sending = sendPasswordResetEmail(message);
    await expect(sending).rejects.toBeInstanceOf(MailConfigError);
    await expect(sending).rejects.toThrow(/documentation host/);
  });

  it("posts to Resend with the key, sender and link", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "resend");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("EMAIL_FROM", "Party Planner <no-reply@pooper.party>");

    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    });

    await sendPasswordResetEmail(message);

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_test_key");
    const body = JSON.parse(String(calls[0]?.init.body)) as {
      from: string;
      to: string[];
      subject: string;
      text: string;
    };
    expect(body.from).toBe("Party Planner <no-reply@pooper.party>");
    expect(body.to).toEqual(["ada@example.test"]);
    expect(body.subject).toBe("Set a new password");
    expect(body.text).toContain(message.resetUrl);
  });

  it("accepts MAIL_FROM as an alias for EMAIL_FROM", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "resend");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("EMAIL_FROM", "");
    vi.stubEnv("MAIL_FROM", "legacy@pooper.party");

    let sentFrom = "";
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sentFrom = (JSON.parse(String(init.body)) as { from: string }).from;
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    });

    await sendPasswordResetEmail(message);

    expect(sentFrom).toBe("legacy@pooper.party");
  });

  it("selects Resend from the key alone outside development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MAIL_TRANSPORT", "");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("EMAIL_FROM", "Party Planner <no-reply@pooper.party>");

    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    });

    await sendPasswordResetEmail(message);

    expect(urls).toEqual(["https://api.resend.com/emails"]);
  });

  it("prefers the key over a leftover SMTP_URL", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MAIL_TRANSPORT", "");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("EMAIL_FROM", "Party Planner <no-reply@pooper.party>");
    vi.stubEnv("SMTP_URL", "smtp://user:pass@smtp.example.com:587");

    let called = false;
    vi.stubGlobal("fetch", async () => {
      called = true;
      return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
    });

    await sendPasswordResetEmail(message);

    // The placeholder relay is never dialled: the key wins when MAIL_TRANSPORT is unset.
    expect(called).toBe(true);
  });

  it("keeps an SMTP-only setup working without MAIL_TRANSPORT", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MAIL_TRANSPORT", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "Party Planner <no-reply@pooper.party>");
    vi.stubEnv("SMTP_URL", "smtps://user:pass@mail.pooper.party:465");

    expect(checkMailConfig()).toEqual({ ok: true });
  });

  it("names the missing configuration instead of blaming MAIL_TRANSPORT", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MAIL_TRANSPORT", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("SMTP_URL", "");
    vi.stubEnv("EMAIL_FROM", "Party Planner <no-reply@pooper.party>");

    const result = checkMailConfig();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain("No mail transport is configured");
    expect(result.reason).toContain("RESEND_API_KEY");
  });

  it("requires RESEND_API_KEY for the resend transport", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "resend");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("MAIL_FROM", "no-reply@pooper.party");

    await expect(sendPasswordResetEmail(message)).rejects.toBeInstanceOf(MailConfigError);
  });

  it("treats a rejected key or domain as a configuration fault", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "resend");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("MAIL_FROM", "no-reply@pooper.party");

    vi.stubGlobal("fetch", async () =>
      new Response("domain is not verified", { status: 403 }),
    );

    // MailConfigError is rethrown by the action, so a bad key or an unverified
    // domain fails the request instead of telling the reader a link was sent.
    await expect(sendPasswordResetEmail(message)).rejects.toBeInstanceOf(MailConfigError);
  });

  it("accepts a real relay and reports the placeholder one", () => {
    vi.stubEnv("MAIL_TRANSPORT", "smtp");
    vi.stubEnv("EMAIL_FROM", "Party Planner <no-reply@pooper.party>");

    vi.stubEnv("SMTP_URL", "smtp://user:pass@smtp.example.com:587");
    const placeholder = checkMailConfig();
    expect(placeholder.ok).toBe(false);
    if (placeholder.ok) return;
    expect(placeholder.reason).toContain("smtp.example.com");
    expect(placeholder.reason).toContain("documentation host");

    vi.stubEnv("SMTP_URL", "smtps://user:pass@mail.pooper.party:465");
    expect(checkMailConfig()).toEqual({ ok: true });
  });

  it("refuses the outbox in production before a send is attempted", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("MAIL_TRANSPORT", "outbox");

    const result = checkMailConfig();
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain("outbox");
  });

  it("keeps a transient provider failure out of the config channel", async () => {
    vi.stubEnv("MAIL_TRANSPORT", "resend");
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubEnv("MAIL_FROM", "no-reply@pooper.party");

    vi.stubGlobal("fetch", async () => new Response("rate limited", { status: 429 }));

    const sending = sendPasswordResetEmail(message);
    await expect(sending).rejects.not.toBeInstanceOf(MailConfigError);
    await expect(sending).rejects.toThrow("429");
  });
});
