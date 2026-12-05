import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

/**
 * Outbound mail. The app has no queue and no external service, so sending is one
 * awaited call. Three transports exist: an SMTP adapter, a Resend HTTP adapter for
 * hosted/serverless deployments, and an append-only outbox for development and E2E.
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

/**
 * The verified sender. EMAIL_FROM is the documented name; MAIL_FROM is still
 * accepted so a configuration written before the rename keeps working.
 */
function senderAddress(): string | undefined {
  return process.env.EMAIL_FROM?.trim() || process.env.MAIL_FROM?.trim() || undefined;
}

/** Hosts reserved for documentation (RFC 2606/6761): no relay can live there. */
const DOCUMENTATION_HOSTS = [
  "example.com",
  "example.net",
  "example.org",
  "example",
  "invalid",
  "test",
  "localhost",
];

function isDocumentationHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return DOCUMENTATION_HOSTS.some(
    (reserved) => host === reserved || host.endsWith(`.${reserved}`),
  );
}

/** The SMTP settings, validated. Throws MailConfigError when they cannot work. */
function smtpConfig(): { parsed: URL; from: string } {
  const url = process.env.SMTP_URL?.trim();
  const from = senderAddress();
  if (!url) throw new MailConfigError("SMTP_URL must be set when MAIL_TRANSPORT=smtp.");
  if (!from) throw new MailConfigError("EMAIL_FROM must be set when MAIL_TRANSPORT=smtp.");

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new MailConfigError("SMTP_URL must be a valid smtp:// or smtps:// URL.");
  }

  if (parsed.protocol !== "smtp:" && parsed.protocol !== "smtps:") {
    throw new MailConfigError("SMTP_URL must start with smtp:// or smtps://.");
  }

  // `.env.example` shows `smtp.example.com`, which is a placeholder, not a relay.
  // Dialling it turns a configuration mistake into a DNS error, and a DNS error is
  // a delivery fault the action must swallow — which is exactly how a deployment
  // ends up telling readers a link was sent when nothing left the building.
  if (isDocumentationHost(parsed.hostname)) {
    throw new MailConfigError(
      `SMTP_URL points at ${parsed.hostname}, a documentation host that cannot receive mail. Set SMTP_URL to the real relay, or use RESEND_API_KEY instead.`,
    );
  }

  return { parsed, from };
}

async function smtpTransport(message: MailMessage): Promise<void> {
  const { parsed, from } = smtpConfig();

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

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const RESEND_TIMEOUT_MS = 5_000;

/**
 * HTTP API transport, preferred on serverless hosts: there is no SMTP handshake
 * to keep alive inside a function that stops once it responds.
 */
/** The Resend settings, validated. Throws MailConfigError when they cannot work. */
function resendConfig(): { apiKey: string; from: string } {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = senderAddress();
  if (!apiKey) throw new MailConfigError("RESEND_API_KEY must be set when MAIL_TRANSPORT=resend.");
  if (!from) throw new MailConfigError("EMAIL_FROM must be set when MAIL_TRANSPORT=resend.");
  return { apiKey, from };
}

async function resendTransport(message: MailMessage): Promise<void> {
  const { apiKey, from } = resendConfig();

  const response = await fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
    }),
    signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
  });

  if (!response.ok) {
    // The body names the provider's reason (unverified domain, bad key) and never
    // contains the key itself, so it is safe to keep. Truncated to stay readable.
    const detail = (await response.text()).slice(0, 300);

    // 401/403 mean the key or the sending domain is wrong. That is a broken
    // deployment, not a transient send failure, so it must surface instead of
    // being swallowed as "we sent a link".
    if (response.status === 401 || response.status === 403) {
      throw new MailConfigError(
        `Resend rejected the request (${response.status}): ${detail}`,
      );
    }

    throw new Error(`Resend rejected the message (${response.status}): ${detail}`);
  }
}

/**
 * Resolved per call, not at import time, so tests and scripts can change the
 * environment without reloading the module.
 *
 * An explicit MAIL_TRANSPORT always wins. Otherwise development and tests use the
 * outbox (a real key in .env must not mail a real person from a laptop), and every
 * other environment uses Resend when a key is present, SMTP when only SMTP_URL is
 * set, and refuses when neither is: silencing a hostless send is what made an
 * unconfigured deployment blame a variable nobody had set.
 */
export function resolveTransport(): Transport {
  const configured = process.env.MAIL_TRANSPORT?.trim().toLowerCase();

  if (configured === "outbox") return outboxTransport;
  if (configured === "smtp") return smtpTransport;
  if (configured === "resend") return resendTransport;
  if (configured) {
    throw new MailConfigError(`Unknown MAIL_TRANSPORT "${configured}". Use "outbox", "smtp" or "resend".`);
  }

  const nodeEnv = process.env.NODE_ENV;
  if (nodeEnv === "development" || nodeEnv === "test") return outboxTransport;

  if (process.env.RESEND_API_KEY?.trim()) return resendTransport;

  // An SMTP-only setup stays valid — MAIL_TRANSPORT=smtp is optional — but nothing
  // is configured must not be reported as "MAIL_TRANSPORT=smtp has no SMTP_URL",
  // which reads like a leftover variable rather than a missing key.
  if (process.env.SMTP_URL?.trim()) return smtpTransport;

  throw new MailConfigError(
    "No mail transport is configured. Set RESEND_API_KEY and EMAIL_FROM (preferred on a serverless host), or set MAIL_TRANSPORT=smtp together with SMTP_URL.",
  );
}

/**
 * Validates the selected transport without sending anything. The action calls
 * this before it looks an address up: a configuration that cannot deliver must
 * answer every address the same way, or only the accounts that exist would fail,
 * which is an enumeration oracle. A reason is meant for the server log.
 */
export function checkMailConfig(): { ok: true } | { ok: false; reason: string } {
  try {
    const transport = resolveTransport();
    if (transport === smtpTransport) smtpConfig();
    else if (transport === resendTransport) resendConfig();
    else if (process.env.NODE_ENV === "production") {
      return { ok: false, reason: "the outbox transport must never be used in production." };
    }
    return { ok: true };
  } catch (error) {
    if (error instanceof MailConfigError) return { ok: false, reason: error.message };
    throw error;
  }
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

export type EmailChangedNotice = {
  /** The address being dropped — the reader who can no longer be reached otherwise. */
  to: string;
  fullName: string;
  nextEmail: string | null;
};

/**
 * Sent to the address that has just been removed. Without it a change of
 * sign-in email is silent: the reader whose mailbox was quietly dropped has no
 * other way to find out, and a hijacked session could repoint recovery and use
 * "forgot password" unseen.
 */
export async function sendEmailChangedNotice({
  to,
  fullName,
  nextEmail,
}: EmailChangedNotice): Promise<void> {
  const detail = nextEmail
    ? `The account now uses ${nextEmail} to sign in.`
    : "The account no longer has an email address, so password reset is unavailable until one is added back.";

  const text = [
    `Hello ${fullName},`,
    "",
    "The sign-in email on your Party Planner account was just changed.",
    detail,
    `The address this message was sent to (${to}) is no longer on the account.`,
    "",
    'If you did not make this change, someone may have access to your account. Use "Forgot your password?" on the login page to set a new password; that signs out every other device.',
  ].join("\n");

  await resolveTransport()({
    to,
    subject: "Your Party Planner sign-in email changed",
    text,
  });
}
