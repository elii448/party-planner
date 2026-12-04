import { TEST_DATABASE_URL } from "./database-urls";

// Every DB-backed suite runs against a real Postgres database. The host is set
// here, before any test imports the Prisma client; global-setup.ts empties the
// schema and applies the migrations once for the whole run.
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.DATABASE_URL_UNPOOLED ??= TEST_DATABASE_URL;
