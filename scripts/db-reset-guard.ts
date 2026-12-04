/**
 * Rules for `scripts/db-reset.ts`, which drops and recreates the `public` schema
 * of a Postgres database.
 *
 * Kept apart from the CLI so the only irreversible code path in the repo can be
 * unit-tested without connecting to a database (`test/db-reset.test.ts`).
 */

export type ResetTarget = { database: string; host: string };

const RESETTABLE = /(_test|_e2e|_smoke)$/;
const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);

/**
 * `postgresql://user:secret@host/db` → `postgresql://***@host/db`. Used on every
 * path that prints or returns a connection string, because these strings carry
 * a real password once a harness points at a hosted branch.
 */
export function redactUrl(rawUrl: string): string {
  return rawUrl.replace(/\/\/[^@/]*@/, "//***@");
}

export function assertResettable(
  rawUrl: string | undefined,
  options: { force?: boolean; allowRemote?: boolean } = {},
): ResetTarget {
  if (!rawUrl) {
    throw new Error("db-reset: set DATABASE_URL to a Postgres connection string");
  }
  if (!/^postgres(ql)?:\/\//i.test(rawUrl)) {
    throw new Error(`db-reset: not a Postgres URL (${redactUrl(rawUrl)})`);
  }

  const url = new URL(rawUrl);
  const database = url.pathname.replace(/^\//, "");
  const host = url.hostname.replace(/^\[|\]$/g, "");

  // The script drops `public` unconditionally, so a URL naming a different
  // schema would destroy the wrong one.
  for (const param of url.searchParams.keys()) {
    if (param === "schema" || param === "options") {
      throw new Error(`db-reset: refusing a URL carrying ?${param}= — the public schema is dropped`);
    }
  }

  if (/-pooler(\.|$)/i.test(host)) {
    throw new Error("db-reset: refusing a pooled endpoint — DDL needs the direct connection");
  }

  // A password in a URL is a credential; a reachable database is not consent to
  // erase it.
  if (!LOOPBACK.has(host) && !options.allowRemote) {
    throw new Error(
      `db-reset: refusing non-loopback host "${host}" (set DB_RESET_ALLOW_REMOTE=1 to allow it)`,
    );
  }

  if (!options.force && !RESETTABLE.test(database)) {
    throw new Error(
      `db-reset: refusing to drop the schema of "${database}" — only *_test/_e2e/_smoke databases, ` +
        "or --force for a local development database",
    );
  }

  return { database, host };
}
