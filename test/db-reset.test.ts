import { describe, expect, it } from "vitest";

import { assertResettable, redactUrl } from "../scripts/db-reset-guard";

/**
 * `scripts/db-reset.ts` is the only irreversible code path in the repo: it drops
 * a schema. These tests pin the rules that keep it away from a real database.
 */
const LOCAL = "postgresql://postgres:party@127.0.0.1:5432";

describe("db-reset guard", () => {
  it("accepts a loopback throwaway database", () => {
    expect(assertResettable(`${LOCAL}/party_planner_test`).database).toBe("party_planner_test");
  });

  it("accepts a Neon-shaped URL for a throwaway database when remote is allowed", () => {
    const url =
      "postgresql://user:pw@ep-cool-1234.us-east-1.aws.neon.tech/party_planner_test" +
      "?sslmode=require&channel_binding=require";

    expect(assertResettable(url, { allowRemote: true }).database).toBe("party_planner_test");
  });

  it("refuses a database that is not named as throwaway", () => {
    expect(() => assertResettable(`${LOCAL}/neondb`)).toThrow(/refusing to drop the schema/);
  });

  it("refuses a SQLite URL", () => {
    expect(() => assertResettable("file:./dev.db")).toThrow(/not a Postgres URL/);
  });

  it("refuses a missing URL", () => {
    expect(() => assertResettable(undefined)).toThrow(/set DATABASE_URL/);
  });

  it("refuses a trailing slash rather than guessing the database", () => {
    expect(() => assertResettable(`${LOCAL}/party_planner_test/`)).toThrow(/refusing to drop/);
  });

  it("refuses ?schema= because public is dropped regardless", () => {
    expect(() => assertResettable(`${LOCAL}/party_planner_test?schema=personal`)).toThrow(/schema=/);
  });

  it("refuses a non-loopback host unless explicitly allowed", () => {
    expect(() => assertResettable("postgresql://u:p@db.example.com/party_planner_test")).toThrow(
      /non-loopback/,
    );
  });

  it("refuses a pooled endpoint", () => {
    const url = "postgresql://u:p@ep-x-pooler.us-east-1.aws.neon.tech/party_planner_test";

    expect(() => assertResettable(url, { allowRemote: true })).toThrow(/pooled/);
  });

  it("only --force relaxes the database-name rule, never the host rule", () => {
    expect(assertResettable(`${LOCAL}/party_planner`, { force: true }).database).toBe(
      "party_planner",
    );
    expect(() =>
      assertResettable("postgresql://u:p@db.example.com/party_planner", { force: true }),
    ).toThrow(/non-loopback/);
  });

  it("redacts the password before anything is printed", () => {
    expect(redactUrl("postgresql://user:s3cret@host:5432/db")).toBe(
      "postgresql://***@host:5432/db",
    );
  });
});
