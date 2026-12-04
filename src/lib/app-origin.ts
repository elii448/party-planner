/**
 * The absolute origin used in emailed links.
 *
 * `APP_ORIGIN` is typed by hand into a hosting dashboard, so this resolver accepts
 * the two shapes an operator actually produces — a bare hostname, and a value
 * still carrying the quotes `.env.example` shows — and otherwise reports *which*
 * value it refused, because a broken deployment must be fixable from its own log
 * line. It never guesses at anything else.
 *
 * In production the origin is never derived from the request: a `Host` header is
 * caller-controlled, so a forged one would redirect the emailed link.
 */

export type OriginResolution =
  | { ok: true; origin: string; normalised?: string }
  | { ok: false; reason: string };

export type OriginInput = {
  configured: string | undefined;
  nodeEnv: string | undefined;
  /** Request headers, read only when APP_ORIGIN is unset outside production. */
  requestHost?: string | null;
  requestProtocol?: string | null;
};

const EXAMPLE = "https://party.example.com";
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

/** Strips one matching pair of surrounding quotes, the shape `.env` files use. */
function unquote(value: string): string {
  const match = /^(['"])([\s\S]*)\1$/.exec(value);
  return match ? (match[2] ?? "").trim() : value;
}

/** True for a hostname that only resolves on this machine. */
function isLoopback(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]"
  );
}

function refused(value: string, problem: string): OriginResolution {
  return {
    ok: false,
    reason: `APP_ORIGIN is ${JSON.stringify(value)}, ${problem} Expected an absolute origin such as ${EXAMPLE}.`,
  };
}

export function resolveAppOrigin(input: OriginInput): OriginResolution {
  const configured = input.configured?.trim();

  if (configured) {
    const unquoted = unquote(configured);
    // A bare hostname or host:port has no scheme. https is the only safe guess.
    const candidate = HAS_SCHEME.test(unquoted) ? unquoted : `https://${unquoted}`;

    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      return refused(configured, "which is not a URL.");
    }

    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return refused(configured, "which is not an http or https URL.");
    }

    if (input.nodeEnv === "production" && url.protocol !== "https:") {
      return refused(configured, "which is not https, and production links must be https.");
    }

    if (input.nodeEnv === "production" && isLoopback(url.hostname)) {
      return refused(configured, "which only resolves on this machine, so the link would not reach the reader.");
    }

    // `url.origin` drops trailing slashes, a path, credentials and a default port.
    return url.origin === configured
      ? { ok: true, origin: url.origin }
      : { ok: true, origin: url.origin, normalised: url.origin };
  }

  if (input.nodeEnv !== "development" && input.nodeEnv !== "test") {
    return {
      ok: false,
      reason: `APP_ORIGIN is not set. It is required outside development, because a forged Host header must not decide where a reset link points. Expected an absolute origin such as ${EXAMPLE}.`,
    };
  }

  const host = input.requestHost?.trim() || "localhost:3000";
  const protocol = input.requestProtocol?.trim() || "http";

  try {
    return { ok: true, origin: new URL(`${protocol}://${host}`).origin };
  } catch {
    return {
      ok: false,
      reason: `APP_ORIGIN is not set and the request host ${JSON.stringify(host)} is not a usable origin. Set APP_ORIGIN to an absolute origin such as ${EXAMPLE}.`,
    };
  }
}
