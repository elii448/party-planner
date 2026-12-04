/**
 * Connection strings for the throwaway Postgres databases the test harnesses own.
 *
 * The defaults match the local cluster documented in `docs/DEPLOYMENT.md` §3e
 * (Postgres on 5432, user `postgres`, password `party`). Point a harness at a
 * Neon branch instead by exporting TEST_DATABASE_URL / E2E_DATABASE_URL /
 * SMOKE_DATABASE_URL — every harness resets only the database it names, and
 * `scripts/db-reset.ts` refuses anything that is not a *_test/_e2e/_smoke name.
 * `scripts/smoke.mjs` mirrors the smoke default because it runs as plain Node.
 */
const DEFAULT_ORIGIN = "postgresql://postgres:party@127.0.0.1:5432";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? `${DEFAULT_ORIGIN}/party_planner_test`;

export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? `${DEFAULT_ORIGIN}/party_planner_e2e`;

export const SMOKE_DATABASE_URL =
  process.env.SMOKE_DATABASE_URL ?? `${DEFAULT_ORIGIN}/party_planner_smoke`;
