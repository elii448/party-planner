# Deploying to Vercel

This is the runbook for taking the current checkout to a public Vercel URL. The
SQLite→Postgres switch described in §3 has been applied; the repo now carries the
Postgres baseline migration, the split pooled/direct URLs, and a test harness that runs
against Postgres. Read §3 as the record of what was done and what to repeat on a new
environment, not as pending work.

## 1. Why it does not deploy as-is

The app used to store everything in a local SQLite file (`prisma/dev.db`,
`DATABASE_URL="file:./dev.db"`). Vercel runs each request in a serverless function whose
filesystem is read-only except `/tmp`, and `/tmp` is per-instance and discarded — so a
`file:` database either fails to open, gets written to a copy that disappears, or silently
loses every sign-up and party. There is no persistent disk to mount, which is why the
database is now Postgres (Neon).

A second constraint: Prisma migration SQL is dialect-specific. The old
`prisma/migrations/**` was SQLite (`DATETIME` and `TEXT` columns) and cannot be applied to
Postgres, so the history was replaced with a Postgres baseline (§3c). The Prisma *models*
needed no changes — `src/server/db.ts` and every service stayed exactly as they were, and
the "enums as text" design ported over untouched.

Everything else is already Vercel-compatible: Next.js 15 App Router, Server Actions, no
middleware, no API routes, no client fetching, `bcryptjs` (pure JS, no native build), and the
session cookie is `Secure` only when `NODE_ENV === "production"` (`src/server/auth.ts:91`).

## 2. Pick a database — all provisioned from the Vercel dashboard

Every option below is created in **Vercel → Storage → Create Database**, connected to the project in
the same flow, and billed on the Vercel invoice. There is no separate provider signup, console, or
credit card: Vercel provisions the tenant and injects the credentials as environment variables.
(Advanced operations — restore a branch, rotate a credential — open the provider console through
Vercel single sign-on.)

| Option | What it is | Free tier | Preview isolation | Repo work |
| --- | --- | --- | --- | --- |
| **Neon Postgres** (recommended) | Postgres with a pooled endpoint | Yes | A database branch per preview deployment | §3 onward, as written |
| **Prisma Postgres** | Postgres with the pooler built in, no cold starts | 200k ops/month, 2 GB, 50 databases | None by default — connect a second database to Preview | Same, plus `DATABASE_URL_POOLED` in the client |
| **Supabase** | Postgres plus auth/storage this app does not use | Yes, but idle projects pause after about a week | No | Same as Neon, database only |
| **Turso** | libSQL — the SQLite dialect already in use | Yes | No | Driver adapter plus an out-of-band migration step |
| **MongoDB Atlas** | Document store | Yes | No | Rewrite: composite uniques, cascade deletes, the partial index |
| ~~Vercel Postgres / Vercel KV~~ | Retired — Postgres moved to Neon in Dec 2024, KV to Upstash | — | — | — |

Not databases, despite the names: **Vercel Blob** is object storage (no queries, no transactions,
no indexes) and **Edge Config** is small read-mostly key-value configuration. Neither can hold this
app's data, and there is no Vercel disk to put a SQLite file on. **AWS Aurora Postgres** is on the
Marketplace too, but has no free tier and is overkill at this size.

For a party app with a handful of users, **Neon** is the boring choice: mature, generous free tier,
a database branch per preview deployment so a PR's migrations never touch production, and the most
Prisma documentation. **Prisma Postgres** is the lower-configuration choice — pooling is part of the
product, so there is no pooler URL to get wrong — at the cost of per-operation pricing and previews
sharing production data until you connect a second database to the Preview environment.

Everything below targets Postgres, so it applies to Neon, Prisma Postgres, Supabase, and Aurora with
only the environment-variable names differing (§5). **Turso** is the one exception worth weighing if
you want to keep the current dialect: it keeps Prisma's `sqlite` provider, so §3c's migration rewrite
disappears, but `prisma migrate deploy` does not speak `libsql://`. Migrations are applied with
`turso db shell` or the platform API, and the client needs `@prisma/adapter-libsql` reading
`TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`. That migration step is the one thing that reaches outside
the Vercel dashboard.

## 3. The Prisma/Postgres switch (applied — kept as the record)

### 3a. Create the database

**Vercel → Storage → Create Database**, choose the provider from §2, pick the region closest to
your function region, then **Connect** it to the project for the Production and Preview
environments. The integration writes the credentials into the project's environment variables; the
same strings are in the database's **Connection Details** panel when you need them locally — for
`migrate deploy`, or to point `pnpm dev` at a Neon branch instead of Docker.

- **Pooled** — host contains `-pooler` (Neon) or is `pooled.db.prisma.io` (Prisma Postgres); the
  app uses this at runtime.
- **Direct** — what `prisma migrate` and Studio use; a PgBouncer in transaction mode cannot run DDL
  reliably.

Append `?sslmode=require` if the string does not already carry it.

### 3b. Change the datasource

`prisma/schema.prisma`:

```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL") // pooled — runtime
  directUrl = env("DATABASE_URL_UNPOOLED") // direct — migrate / studio
}
```

Leave every `model` untouched. `TEXT` becomes `text`, `DATETIME` becomes `timestamp` — Prisma
handles that from the schema, not from the old SQL.

For **Prisma Postgres** the integration's `DATABASE_URL` is already the direct string, so drop
`directUrl` and point the client at the pooled one instead (`src/server/db.ts`):

```ts
new PrismaClient({
  datasourceUrl: process.env.DATABASE_URL_POOLED ?? process.env.DATABASE_URL,
});
```

### 3c. The Postgres baseline migration

The committed `prisma/migrations/0_init/migration.sql` was generated with the command below
and then edited by hand (§3c note). Reproduce it the same way if the history is ever rebuilt:

```bash
cd /home/popoy/projects/party-planner
rm -rf prisma/migrations            # the SQLite SQL cannot be reused
mkdir -p prisma/migrations/0_init

pnpm exec prisma migrate diff \
  --from-empty \
  --to-schema-datamodel prisma/schema.prisma \
  --script > prisma/migrations/0_init/migration.sql
```

Prisma 6.19 spells the flag `--to-schema-datamodel` (older docs say `--to-schema`). If the
command complains that `DATABASE_URL` is unset, prefix both Postgres URLs — `--from-empty`
never connects, but the schema still has to load.

Two hand edits are required, because Prisma Migrate cannot express them:

1. Keep `prisma/migrations/migration_lock.toml` pinned to the new dialect:

   ```toml
   provider = "postgresql"
   ```

2. Append the partial unique index from invariant 2 to `0_init/migration.sql`:

   ```sql
   CREATE UNIQUE INDEX "poll_one_date_per_party" ON "Poll" ("partyId") WHERE "type" = 'DATE';
   ```

   Postgres supports partial indexes, so this line is valid as written. Keep the note from
   `README.md` in mind: a future `prisma migrate dev` will see this index as drift and try to
   drop it — reintroduce it the same way when you regenerate migrations.

### 3d. Apply it

```bash
DATABASE_URL="postgresql://…-pooler…" \
DATABASE_URL_UNPOOLED="postgresql://…" \
pnpm exec prisma migrate deploy
```

The old local `prisma/dev.db` held nothing worth migrating (demo seed only), so there was no
data step: the baseline was applied to an empty database.

### 3e. Point local development at Postgres

`.env` (gitignored):

```bash
DATABASE_URL="postgresql://postgres:party@localhost:5432/party_planner"
DATABASE_URL_UNPOOLED="postgresql://postgres:party@localhost:5432/party_planner"
```

```bash
docker run -d --name party-planner-db \
  -e POSTGRES_PASSWORD=party -e POSTGRES_DB=party_planner \
  -p 127.0.0.1:5432:5432 postgres:16
pnpm db:deploy && pnpm db:seed && pnpm dev
```

A native cluster works too, and is what this WSL machine uses (no Docker there): install
`postgresql`, `systemctl enable --now postgresql`, give the `postgres` role the password
`party`, and create the four databases by hand. Full recipe:
[`DEBUGGING.md`](DEBUGGING.md) → *Postgres: a native cluster, no Docker*.
Mirror the same note into `.env.example`.

### 3f. Move the test harness off `file:` URLs

Four places used to hardcode a throwaway SQLite file and delete it to reset. They now
share `test/database-urls.ts` and `scripts/db-reset.ts`:

| File | What to change |
| --- | --- |
| `test/setup.ts` | points `DATABASE_URL` at `party_planner_test` (`TEST_DATABASE_URL` overrides) |
| `test/global-setup.ts` | `scripts/db-reset.ts`, then `prisma migrate deploy` |
| `playwright.config.ts` | the same reset against `party_planner_e2e` in the `webServer` command |
| `scripts/smoke.mjs` | the same reset against `party_planner_smoke`; `--keep-db` keeps its rows |

Schema reset for a Postgres test database:

```bash
pnpm exec prisma db execute --url "$TEST_DATABASE_URL" --stdin <<'SQL'
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
SQL
```

Run it *before* `migrate deploy` in each harness. A shared cluster with four databases
(`party_planner`, `…_test`, `…_e2e`, `…_smoke`) keeps suites isolated without a container per
run. Then re-run the full definition of done:

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e && pnpm smoke
```

## 4. Wire up the build

`package.json` scripts:

```json
"postinstall": "prisma generate",
"vercel-build": "prisma generate && prisma migrate deploy && next build"
```

- Vercel runs `vercel-build` instead of `build` when the script exists.
- `postinstall` guarantees the generated client exists even if pnpm's blocked-build-script
  policy changes; `pnpm.onlyBuiltDependencies` already allowlists `prisma` and `@prisma/client`,
  so do not remove that block.
- Pin the package manager so Vercel does not pick a different pnpm major than the lockfile
  expects:

  ```json
  "packageManager": "pnpm@10.0.0"
  ```

**Preview-deployment caveat.** `migrate deploy` runs on every build, including previews. If
production and previews share one database, a preview merge can migrate production early. Two
ways out: Neon's integration can give each preview its own database branch (Prisma Postgres
cannot — connect a separate database to Preview instead), or guard the migrate step on
`VERCEL_ENV=production` and run migrations manually before promoting.

## 5. Deploy

1. Push the branch to GitHub (`pnpm-lock.yaml` is committed; `.env` is ignored).
2. Vercel → **Add New → Project → Import** the repo. Framework preset: Next.js. Leave Build
   Command on the default so `vercel-build` is used.
3. Environment variables (Production *and* Preview) — the integration sets most of them:
   - Neon: nothing to add — the integration sets `DATABASE_URL` (pooled) and
     `DATABASE_URL_UNPOOLED` (direct). Supabase / Aurora: set `DATABASE_URL_UNPOOLED` yourself.
   - Prisma Postgres: `DATABASE_URL` (direct, used by CLI commands) and `DATABASE_URL_POOLED`
     (used by the app, see §3b).
   - **`APP_ORIGIN`** — required: the absolute origin that emailed reset links are
     built from, e.g. `https://party.example.com`. It needs the scheme and must be
     `https` in production; a bare host is read as `https://<host>`. The code reads
     it on every request, but a deployment's environment is fixed when Vercel creates
     that deployment — an edit does nothing until you redeploy (see *Troubleshooting*
     below).
   - **Mail** — `EMAIL_FROM` plus exactly one transport. The transport is chosen
     per call in `src/server/mail.ts`:

     | `MAIL_TRANSPORT` | `RESEND_API_KEY` | `SMTP_URL` | Selected |
     | --- | --- | --- | --- |
     | unset | set | anything | Resend — the key wins over a leftover `SMTP_URL` |
     | unset | unset | set | SMTP |
     | unset | unset | unset | none: the form reports that mail is not configured |
     | `resend` | required | ignored | Resend |
     | `smtp` | ignored | required | SMTP |
     | `outbox` | ignored | ignored | outbox, refused when `NODE_ENV=production` |

     For **Resend only**: set `RESEND_API_KEY` and `EMAIL_FROM`, and delete
     `MAIL_TRANSPORT` and `SMTP_URL`. On Vercel prefer Resend — a serverless
     function is a poor home for an SMTP session. Redeploy after any change.

     Per scope, the same Resend setup is:

     | Scope | `MAIL_TRANSPORT` | `RESEND_API_KEY` | `EMAIL_FROM` |
     | --- | --- | --- | --- |
     | Production | `resend` | set | sender on a verified domain |
     | Preview (review apps) | `resend` | set | verified domain, or `Party Planner <onboarding@resend.dev>` |
     | Development (local, Vitest, E2E) | leave unset | ignored | — the outbox is the test inbox |

     Naming `MAIL_TRANSPORT=resend` explicitly is worth it: a missing key then says
     "RESEND_API_KEY must be set when MAIL_TRANSPORT=resend" instead of quietly
     selecting another transport.

     **Review apps.** A preview runs with `NODE_ENV=production`, so the outbox is
     refused and Resend is selected as soon as the key exists — there is no code
     switch to flip. Two values decide whether a test link is usable:

     - `EMAIL_FROM` — the sandbox sender `onboarding@resend.dev` only delivers to the
       Resend account owner, so request the reset for that address; a verified domain
       can deliver to anyone.
     - `APP_ORIGIN` — each preview has its own URL. Point it at the branch's stable
       alias or at production, and remember a link built from a preview origin only
       works against the database that preview uses. A preview sharing the production
       database with `APP_ORIGIN` set to the production alias gives a link that opens
       production, which is usually what you want for a mail test.

     Redeploy the branch after adding or changing the variables: previews do not pick
     up environment edits either.
4. Settings → Functions → Region: same region as the database (e.g. `sin1`, `fra1`). Cross-
   continent calls add ~150 ms to every query.
5. Deploy. In the build log, confirm `prisma generate` and `prisma migrate deploy` ran and
   `_prisma_migrations` was created.

### "password reset mail failed" in the function log

The form says "If that email is registered, we sent a link" and nothing arrives. That
answer is deliberate — it must not reveal whether an account exists — so only the **log**
tells the truth. `getaddrinfo ENOTFOUND smtp.example.com` (or `EBUSY`/`EDNS` on Vercel,
which wraps the same failure) means the transport was configured with the placeholder from
`.env.example`.

- A documentation host as the mail host (`example.com`, `example.net`, `example.org`,
  `.test`, `.invalid`, `localhost`) is refused *before* anything is dialled and logged as
  `password reset is unavailable: SMTP_URL points at …`, identically for every address.
  Replace it with the real relay.
- `No mail transport is configured` means neither a key nor `SMTP_URL` reached the
  deployment — check the Production scope and redeploy. Without `MAIL_TRANSPORT` the key
  wins; SMTP is only selected when `SMTP_URL` is set and the key is not.
- On Vercel prefer Resend: set `RESEND_API_KEY` and `EMAIL_FROM`, and remove
  `MAIL_TRANSPORT`/`SMTP_URL` so the key is selected automatically. A serverless function
  is a poor home for an SMTP session anyway.
- `EMAIL_FROM` must be on a domain verified with the provider, and not the
  `resend.dev` test sender — that one only delivers to the account owner.
- Redeploy: environment-variable edits do not reach an existing deployment.

### "APP_ORIGIN must be an absolute http(s) origin"

The app refuses to build a reset link from an origin it cannot parse, because a forged
`Host` header must never decide where the link points. The message means the variable is
**set**, but the value is not a URL: a bare host without a scheme, a value pasted with the
quotes `.env.example` used to show, `APP_ORIGIN=…` pasted whole, or full-width
characters. A variable that is missing instead reports "APP_ORIGIN must be set outside
development…", and Production and Preview are separate scopes.

A refused value is now logged with the value itself and answered with "Password reset is
unavailable", a form error, instead of an unhandled 500. A value that is accepted but not
already canonical (bare host, quotes, trailing slash, a path) is logged as
`APP_ORIGIN normalised to …`, so check the function log after a deploy. Vercel does
**not** apply environment-variable edits to existing deployments — redeploy after
changing it:
<https://vercel.com/docs/environment-variables/managing-environment-variables>.

### If Vercel reports a missing `public` output directory

This app is server-rendered — Server Actions, Prisma queries, and session cookies mean it
cannot be a static export — so `next build` writes `.next/` and never `public/`. Vercel's
**Next.js** builder deploys `.next/`; a `public/` directory is optional (static assets
only) and this repo deliberately has none.

The committed `vercel.json` sets `framework` to `nextjs` and `buildCommand`
to `pnpm vercel-build`; both take precedence over the dashboard, so a re-import cannot
silently turn this into a static build. If the error persists, the dashboard still holds a
conflicting value; check:

1. Settings → General → Framework Preset: **Next.js**.
2. Settings → Build and Deployment → Build Command: leave on the default, so Vercel runs
   `vercel-build` (which also applies migrations). Output Directory: leave empty/default —
   **not** `public`, **not** `.next`.
3. Redeploy; if the old setting is cached, use **Clear Build Cache**.

Do not "fix" it by adding `--output public` to the build script. `--output` is not a
`next build` flag (it exits with `error: unknown option '--output'`); the config option is
`output: 'export' | 'standalone'`, and neither writes the server build into `public/`.

## 6. Verify

- Load the URL, sign up a real account, create a party, invite, vote, close a poll, run the
  draw. The 404-for-non-members invariant is the one to spot-check by hand.
- `BASE_URL=https://<deployment> SMOKE_USER=<user> SMOKE_PASSWORD=<pass> pnpm smoke` — but read
  `scripts/smoke.mjs` first: it is written around demo data (`Ada's 30th`, the
  `ada-30th-demo-invite` slug), so run it against a preview seeded with `pnpm db:seed`, not
  against production.
- Do **not** run `pnpm db:seed` on production: it creates `ada`/`grace`/`alan` with the
  published password `party1234`.

## 7. Known production behaviour

- Login rate limiting is in memory (`src/server/rate-limit.ts`): per instance, so the effective
  limit multiplies by the number of warm functions, and it resets on cold start. Fine for a
  small party, not a real limiter.
- Sessions are opaque tokens hashed in the DB (`ARCHITECTURE.md`), so no secret to rotate
  and no JWT key to set. Beyond `APP_ORIGIN` and one mail transport (§5), nothing
  else needs an env var.
- Neon free tier autosuspends when idle; the first request after a quiet period pays a cold
  start (`P1001` timeouts are usually this, not a bad URL).
- `next build` uses webpack; Turbopack is dev-only here. If the build ever complains about the
  Prisma engine not being traced, add `outputFileTracingIncludes` for
  `node_modules/.prisma/client/**` — not needed today.

## 8. Rollback

- App: Vercel → Deployments → previous deployment → **Promote to Production**. Instant.
- Schema: only forward. Because migrations are additive and this is a fresh database, a bad
  migration is fixed with a new migration, not `migrate resolve` against production.
