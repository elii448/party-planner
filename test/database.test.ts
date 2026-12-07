import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/server/db";

import { resetDatabase } from "./db";

/**
 * The deployment target is Postgres (Neon). SQLite let us get away with a few
 * things that do not survive the move — a `file:` URL, a dialect-specific
 * migration history, and a partial index that only existed in the SQLite SQL.
 * These tests pin the new spec so a regression back to SQLite fails loudly.
 */
const ROOT = process.cwd();

function read(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

function baselineSql(): string {
  return read("prisma/migrations/0_init/migration.sql");
}

beforeEach(async () => {
  await resetDatabase();
});

describe("Prisma datasource", () => {
  it("targets postgresql with a pooled runtime URL and a direct migration URL", () => {
    const schema = read("prisma/schema.prisma");

    expect(schema).toMatch(/provider\s*=\s*"postgresql"/);
    expect(schema).toMatch(/url\s*=\s*env\("DATABASE_URL"\)/);
    expect(schema).toMatch(/directUrl\s*=\s*env\("DATABASE_URL_UNPOOLED"\)/);
    expect(schema).not.toMatch(/provider\s*=\s*"sqlite"/);
  });

  it("keeps the models dialect-neutral: no native enums, dates still plain strings", () => {
    const schema = read("prisma/schema.prisma");

    // Invariant 9: allowed values live in src/lib/enums.ts, not in the database.
    expect(schema).not.toMatch(/\benum\s+\w+\s*\{/);
    // Invariant 7: a calendar day is a string, never a timestamp.
    expect(schema).toMatch(/confirmedDate\s+String\?/);
    expect(schema).toMatch(/confirmedDate\s+String\?[^\n]*\/\/ 'YYYY-MM-DD'/);
  });
});

describe("migration history", () => {
  it("is locked to postgresql", () => {
    expect(read("prisma/migrations/migration_lock.toml")).toMatch(
      /provider\s*=\s*"postgresql"/,
    );
  });

  it("replaced the SQLite migrations with a Postgres baseline", () => {
    const sql = baselineSql();

    expect(sql).toMatch(/CREATE TABLE "User"/);
    expect(sql).toMatch(/"createdAt" TIMESTAMP\(3\)/);
    expect(sql).not.toMatch(/DATETIME/i);
    expect(sql).not.toMatch(/PRAGMA/i);
    expect(sql).not.toMatch(/AUTOINCREMENT/i);
    // The old, file-database era is gone, not merely hidden.
    expect(existsSync(join(ROOT, "prisma/migrations/20261203192237_init"))).toBe(false);
  });

  it("still carries the one-date-poll-per-party partial index", () => {
    // Invariant 2 is enforced by the database, not only by the service layer.
    expect(baselineSql()).toMatch(/CREATE UNIQUE INDEX "poll_one_date_per_party"/);
    expect(baselineSql()).toMatch(/WHERE "type" = 'DATE'/);
  });

  it("keeps enum-shaped columns as plain text", () => {
    const sql = baselineSql();

    expect(sql).toMatch(/"visibility" TEXT NOT NULL/);
    expect(sql).toMatch(/"role" TEXT NOT NULL DEFAULT 'MEMBER'/);
    expect(sql).not.toMatch(/CREATE TYPE/i);
  });

  it("adds the per-user tour progress table with a cascade", () => {
    const sql = read(
      "prisma/migrations/20261204181100_add_tour_progress/migration.sql",
    );

    expect(sql).toMatch(/CREATE TABLE "TourProgress"/);
    expect(sql).toMatch(/"step" TEXT NOT NULL DEFAULT 'parties'/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX "TourProgress_userId_key"/);
    expect(sql).toMatch(/ON DELETE CASCADE/);
  });
});

describe("the live database", () => {
  it("is a real PostgreSQL server", async () => {
    const [row] = await prisma.$queryRaw<{ version: string }[]>`
      SELECT version() AS version
    `;

    expect(row.version).toMatch(/PostgreSQL/);
  });

  it("applied the baseline into Prisma's migration table", async () => {
    const rows = await prisma.$queryRaw<{ migration_name: string }[]>`
      SELECT migration_name FROM "_prisma_migrations" ORDER BY migration_name
    `;

    expect(rows.map((row) => row.migration_name)).toEqual([
      "0_init",
      "20261204181100_add_tour_progress",
      "20261207124457_roulette_lock",
    ]);
  });

  it("refuses a second DATE poll for one party, and still allows place polls", async () => {
    const host = await prisma.user.create({
      data: {
        fullName: "Invariant Host",
        username: "invariant_host",
        passwordHash: "not-a-real-hash",
      },
    });
    const party = await prisma.party.create({
      data: {
        name: "Invariant Party",
        visibility: "PRIVATE",
        organizerId: host.id,
        inviteToken: "invariant-party-invite",
      },
    });

    await prisma.poll.create({
      data: { partyId: party.id, type: "DATE", createdById: host.id },
    });

    await expect(
      prisma.poll.create({
        data: { partyId: party.id, type: "DATE", createdById: host.id },
      }),
    ).rejects.toMatchObject({ code: "P2002" });

    // The index is partial: unlimited place polls must stay possible.
    await expect(
      prisma.poll.create({
        data: { partyId: party.id, type: "PLACE", createdById: host.id },
      }),
    ).resolves.toMatchObject({ type: "PLACE" });
  });
});
