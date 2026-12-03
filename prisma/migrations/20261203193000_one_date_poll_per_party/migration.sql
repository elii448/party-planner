-- Exactly one date poll per party. Prisma cannot express a partial unique index,
-- so it lives here and is enforced by the database (the service layer also
-- checks inside a transaction for a friendlier error).
CREATE UNIQUE INDEX "poll_one_date_per_party" ON "Poll" ("partyId") WHERE "type" = 'DATE';
