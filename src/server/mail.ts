import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

/**
 * Outbound mail. The app has no queue and no external service, so sending is one
 * awaited call. Two transports exist: an SMTP adapter for real delivery and an
 * append-only outbox for local development and the E2E suite.
 */
export type MailMessage = {
  to: string;
  subject: string;
  text: string;
  /** Present on link mail so the outbox stays readable and testable. */
  url?: string;
};

type Transport = (message: MailMessage) => Promise<void>;

/**
 * The deployment is misconfigured rather than the mail server failing. Callers
 * must rethrow it: silently claiming a link was sent hides a broken install.
 */
export class MailConfigError extends Error {}

/** Where the outbox writes when MAIL_OUTBOX_PATH is unset. Gitignored. */
export const DEFAULT_OUTBOX_PATH = ".dev/outbox.jsonl";

const SMTP_TIMEOUTS = {
  connectionTimeout: 5_000,
  greetingTimeout: 5_000,
  socketTimeout: 10_000,
};

async function outboxTransport(message: MailMessage): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new MailConfigError("The outbox transport must never be used in production.");
  }

  const path = process.env.MAIL_OUTBOX_PATH?.trim() || DEFAULT_OUTBOX_PATH;
  await mkdir(dirname(path), { recursive: true });
  const line = JSON.stringify({ ...message, sentAt: new Date().toISOString() });
  await appendFile(path, `${line}\n`, "utf8");
}

async function smtpTransport(message: MailMessage): Promise<void> {
  const url = process.env.SMTP_URL?.trim();
  const from = process.env.MAIL_FROM?.trim();
  if (!url) throw new MailConfigError("SMTP_URL must be set when MAIL_TRANSPORT=smtp.");
  if (!from) throw new MailConfigError("MAIL_FROM must be set when MAIL_TRANSPORT=smtp.");

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new MailConfigError("SMTP_URL must be a valid smtp:// or smtps:// URL.");
  }

  if (parsed.protocol !== "smtp:" && parsed.protocol !== "smtps:") {
    throw new MailConfigError("SMTP_URL must start with smtp:// or smtps://.");
  }

  const port = parsed.port ? Number(parsed.port) : parsed.protocol === "smtps:" ? 465 : 587;

  // Imported lazily so the outbox path never loads (or needs) the SMTP client.
  const { default: nodemailer } = await import("nodemailer");
  const transport = nodemailer.createTransport({
    host: parsed.hostname,
    port,
    secure: parsed.protocol === "smtps:" || port === 465,
    // STARTTLS is opportunistic by default; a relay that does not offer it would
    // otherwise receive the credentials and the reset link in cleartext.
    requireTLS: parsed.protocol === "smtp:",
    auth: parsed.username
      ? {
          user: decodeURIComponent(parsed.username),
          pass: decodeURIComponent(parsed.password),
        }
      : undefined,
    ...SMTP_TIMEOUTS,
  });
  await transport.sendMail({
    from,
    to: message.to,
    subject: message.subject,
    text: message.text,
  });
}

/**
 * Resolved per call, not at import time, so tests and scripts can change the
 * environment without reloading the module. Production defaults to SMTP and
 * refuses the outbox outright.
 */
export function resolveTransport(): Transport {
  const configured = process.env.MAIL_TRANSPORT?.trim().toLowerCase();
  // Only development and tests get the outbox by default; anything else must
  // configure a transport, so an environment without NODE_ENV cannot silently
  // write reset links to disk.
  const nodeEnv = process.env.NODE_ENV;
  const development = nodeEnv === "development" || nodeEnv === "test";
  const kind = configured || (development ? "outbox" : "smtp");

  if (kind === "outbox") return outboxTransport;
  if (kind === "smtp") return smtpTransport;
  throw new MailConfigError(`Unknown MAIL_TRANSPORT "${kind}". Use "outbox" or "smtp".`);
}

export type PasswordResetEmail = {
  to: string;
  fullName: string;
  resetUrl: string;
  expiresInMinutes: number;
};

/** Sends the "set a new password" link. Throws only on a transport fault. */
export async function sendPasswordResetEmail({
  to,
  fullName,
  resetUrl,
  expiresInMinutes,
}: PasswordResetEmail): Promise<void> {
  const text = [
    `Hello ${fullName},`,
    "",
    "Someone asked to set a new password for your Party Planner account.",
    `Open this link within ${expiresInMinutes} minutes to choose one:`,
    "",
    resetUrl,
    "",
    "If this was not you, ignore this email. Your password has not changed.",
  ].join("\n");

  await resolveTransport()({
    to,
    subject: "Set a new password",
    text,
    url: resetUrl,
  });
}
