# Debugging

How to run the app, attach a debugger, inspect the database, and get unstuck. Verified
commands for this machine; everything is run from a WSL shell.

## Environment (WSL)

The repo lives at `/home/popoy/projects/party-planner` **inside WSL**, while DSH/VS Code
run on Windows and see it as `\\wsl.localhost\Ubuntu-26.04\home\popoy\projects\party-planner`.
Two consequences:

1. **`node` is not on the bash PATH.** It is installed at `~/.local/node/bin` and only the
   user's zsh profile adds it. Plain `wsl.exe -e bash -lc 'pnpm …'` fails with
   `pnpm: command not found`. Use the wrapper:
   ```bash
   wsl.exe -e bash /home/popoy/projects/party-planner/.dev/wsl-run.sh bash -lc 'pnpm test'
   ```
   It adds `~/.local/node/bin` to PATH, points `LD_LIBRARY_PATH` at the extra Chromium
   libraries in `~/.local/chromium-libs`, and `cd`s to the repo. From a VS Code terminal
   (zsh) plain `pnpm …` works.
2. **Ports are shared with Windows via localhost forwarding.** A server started in WSL on
   `:3000` is reachable at `http://localhost:3000` in a Windows browser, and WSL can reach
   Windows services the same way.

| Tool | Path / version |
| --- | --- |
| Node | `~/.local/node/bin/node` — v24.23.0 (project requires ≥20.11) |
| pnpm | `~/.local/node/bin/pnpm` → v10.34.9 |
| Chromium | `~/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome` |
| Env file | `.env` with `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct), both pointing at Postgres |

| Port | Used by |
| --- | --- |
| 5432 | Postgres: dev, plus the `_test`/`_e2e`/`_smoke` databases |
| 3000 | `pnpm dev` (your everyday server) |
| 3100 | Playwright's managed server (only during `pnpm test:e2e`) |
| 3200 | `pnpm smoke` (and 3201 in examples below) |
| 5555 | `pnpm db:studio` |
| 9229 | inspector of the `next dev` CLI / router process |
| 9230 | inspector of the `next-server` app process — **breakpoints in app code go here** |
| 9222 | Chromium remote debugging (only when you start it that way) |

First run on a fresh clone:

```bash
pnpm install
cp .env.example .env
pnpm db:deploy && pnpm db:seed
pnpm dev
```

### Postgres: a native cluster, no Docker

This distro has **no Docker**; Postgres is the Ubuntu package, installed once and enabled
in systemd so it comes back after a reboot or `wsl --shutdown`. A fresh WSL image has
**no Postgres and no `psql` at all**, and `pnpm dev` then dies on the first request with
`Can't reach database server at 127.0.0.1:5432` (`PrismaClientInitializationError` from
`src/server/auth.ts`), even though Next itself prints `✓ Ready`.

```bash
sudo apt-get update && sudo apt-get install -y postgresql postgresql-client
sudo systemctl enable --now postgresql          # systemd is PID 1 here, so this works
sudo -u postgres psql -c "ALTER USER postgres WITH PASSWORD 'party';"
for db in party_planner party_planner_test party_planner_e2e party_planner_smoke; do
  sudo -u postgres createdb "$db"
done
pg_isready -h 127.0.0.1 -p 5432                 # -> accepting connections
```

Two details that are easy to get wrong:

- The app connects over **TCP** to `127.0.0.1:5432`, and this cluster's `pg_hba.conf` maps
  that to `scram-sha-256`. A freshly installed `postgres` role has **no password**, so set
  it to `party` to match `.env`; peer auth over the Unix socket does not help the app.
- All four databases must exist before the harnesses run (`prisma migrate deploy` creates
  tables, never the database).

The idempotent version of that block is `.dev/pg-setup.sh` (gitignored local tooling);
re-run it any time the cluster is down:

```bash
wsl.exe -u root -e bash /home/popoy/projects/party-planner/.dev/pg-setup.sh
```

`wsl.exe -u root` needs no sudo password, which is how an agent session starts the cluster
without an interactive prompt. Verified here with PostgreSQL 18.6 on Ubuntu 26.04.

**Superseded: the userspace cluster.** `.dev/pg.sh` starts a no-root cluster from
`~/.local/pg/data`. Its `pg_ctl` child dies on every `wsl --shutdown`, so after a reboot
the port is closed and `pnpm dev` fails again; that is what happened before the system
package was installed. Its data directory is left untouched — the system cluster owns
`:5432` now, so do not run `pg.sh start` (the port is already in use). To read the old
data, stop the service first (`sudo systemctl stop postgresql`), then
`.dev/pg.sh start`.

## The debug map (`.vscode/`)

Open the folder as a **Remote-WSL** window (the existing window already is one), so the
debugger runs inside WSL.

| Task / config | What it does |
| --- | --- |
| Task **dev: debug (inspector 9229 / app 9230)** | Runs `pnpm dev:debug` — starts Next with `NODE_OPTIONS=--inspect=127.0.0.1:9229` |
| `pnpm debug` (no editor) | Headless breakpoints: starts the inspector if needed, prints frames and locals |
| Launch **Next: attach to app server (:9230)** | Breakpoints in pages, Server Actions, services — the one you normally want. It needs the task above running first (an attach has nothing to connect to otherwise) |
| Launch **Next: attach to dev CLI (:9229, rarely needed)** | The `next dev` launcher (loads `.env`, reads `next.config.ts`, spawns the server). No app code runs there — only useful when Next dies before `✓ Ready` |
| Task **db: reset and seed** | `pnpm exec tsx scripts/db-reset.ts --force && pnpm db:deploy && pnpm db:seed` |
| Launch **Vitest: debug current test file** | Debugs the test file open in the editor |
| Launch **Playwright: debug current spec (headed)** | Runs the spec in `@playwright/test`'s inspector with a visible browser |
| Launch **Chromium: attach to Playwright browser (:9222)** | Browser-side breakpoints, for the remote-debugging command below |

### Why two inspector ports

`next dev` runs **two Node processes** in this version, and only one of them serves your
app:

```
node …/next/dist/bin/next dev --turbopack     ← 9229, the launcher (loads .env/config,
  │                                               spawns the server, forwards signals)
  └─ next-server (v15.5.29)                    ← 9230, owns :3000, routes + renders +
                                                  runs Server Actions
```

Measured on this machine: the launcher's inspector sees 0 compiled server chunks; the
`next-server` inspector sees all 59 of them (`.next/server/app/**/page.js`, shared
chunks, and the source maps that hold your `src/**` lines). Next's own message calls the
child the "router server":

> the --inspect option was detected, the Next.js router server should be inspected at
> 127.0.0.1:9230

So: **attach to 9230 only.** A breakpoint in `castVote` on 9229 will never pause, because
that code is not loaded in the launcher. The two inspector ports exist at the same time
because the launcher passes the inspect flag down to the child, but you never need to run
both configurations — a session attached to one cannot see the other's code.

## Debugging server code

Two ways. The CLI needs no editor and is what an agent session uses; VS Code attach is
for interactive stepping.

### From the terminal or an agent: `pnpm debug`

`scripts/debug.mjs` attaches over the Chrome DevTools Protocol, translates your
TypeScript line through Turbopack's indexed source map into the compiled server chunk,
sets a real breakpoint, calls the URL, and prints the frames and locals. If no inspector
is listening it starts `pnpm dev:debug`, waits for the route to compile, and stops the
server again on exit.

```bash
pnpm debug --break src/server/auth.ts:109 --url /login
pnpm debug --break src/server/access.ts:121 --url /parties --cookie "pp_session=…"
pnpm debug --break src/server/actions/polls.ts:101 --watch 60   # click in the browser
pnpm debug --exceptions --watch 45                              # uncaught errors
pnpm debug --break src/server/polls.ts:19 --eval "poll.status"  # inspect in-frame
```

Real output:

```text
no inspector on :9230 — starting `pnpm dev:debug`
  dev server ready at http://localhost:3000
  mapping tables: 28 server chunks
  breakpoint src/server/access.ts:121 -> [root-of-the-server]__5b3dde4c._.js:242
  triggering GET /parties

▸ paused (other)
    listMyParties — src/server/access.ts:121
    PartiesPage — src/app/(app)/parties/page.tsx:16
    locals: userId = "cmx7…"
  response: 200
done (1 pause)
```

Reading it: the frame you asked for, the call site that reached it, then the locals at
that point. Exit code 0 = paused, 2 = never hit (wrong URL, missing cookie, or a line
that does not execute), 1 = could not run.

Things that save time:

- Break on the first executable line *inside* a function body. Type lines, imports and
  decorators never execute.
- Authenticated pages need a cookie: `--cookie "pp_session=…"`. Sign in once in the
  browser and copy it from DevTools, or mint one against the local DB with
  `.dev/mint-session.cjs`.
- `--watch` arms the breakpoints and waits while you (or Playwright) drive the app —
  the way to catch a Server Action, which only runs on POST.
- The route is fetched once to compile it; before that, its modules have no source maps.
- `--json` makes the result machine-readable for scripts.

### From VS Code

1. Run the task (or `pnpm dev:debug` in a terminal). Wait for `✓ Ready`.
2. In the Run and Debug view pick **Next: attach to app server (:9230)** and press F5.
3. Set breakpoints. Good places: `src/server/actions/*.ts` (entry), `src/server/polls.ts`
   / `parties.ts` / `draw.ts` (rules), `src/server/access.ts` (why a 404?).
4. Trigger the request from the browser (a form submit or a navigation).

Caveats worth knowing before you blame the debugger:

- **Turbopack hot reload re-evaluates modules.** After an edit, the old breakpoint may be
  unbound. Reload the page (or restart the server for a clean slate) and re-check that the
  hollow breakpoint turned solid.
- **`redirect()` and `notFound()` throw.** A paused "exception" inside `next/navigation`
  is normal control flow. Do not enable *break on all exceptions*; keep it on uncaught
  exceptions only.
- **A page's `requireUser` redirect** happens in the layout before your page code runs.
  Put breakpoints in `src/app/(app)/layout.tsx` and `src/server/auth.ts` when chasing
  auth loops.
- **Server Actions run in the 9230 process**, so this is also how you debug a POST that
  "does nothing".
- **`ECONNREFUSED 127.0.0.1:9230` when you press F5** means nothing is listening on 9230:
  the **dev: debug** task is not running (a plain `pnpm dev` starts no inspector). Start
  the task, wait for `✓ Ready`, then attach.
- If the *first* request has to be caught, arm before triggering: `pnpm debug` sets the
  breakpoint first and only then calls the URL, so the first hit is never missed.

## Debugging browser code

Client components are only `app-nav`, `submit-button`, `invite-link`, `theme-switch`, and
the `*-form.tsx` files — which is why browser debugging rarely matters here. When it does:

- **Simplest:** open `http://localhost:3000` in Chrome/Edge on Windows and use its DevTools
  (sources are mapped; React DevTools works there). Server-rendered markup is inspectable,
  client components behave normally.
- **From VS Code**, start Chromium with a debugging port (headless; add `--headless=new`
  only if you do not want a window):
  ```bash
  wsl.exe -e bash /home/popoy/projects/party-planner/.dev/wsl-run.sh bash -lc \
    '"$HOME/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome" \
      --headless=new --no-sandbox --remote-debugging-port=9222 \
      --user-data-dir=/tmp/pp-chrome about:blank'
  ```
  Then attach **Chromium: attach to Playwright browser (:9222)**, navigate that browser to
  `http://127.0.0.1:3000`, and set breakpoints in `.tsx` files. `webRoot` is the repo, so
  Next's dev source maps resolve.
- Hydration mismatches and console errors show up in either DevTools or the smoke test
  (`pnpm smoke` fails on any console/page error).

## Debugging tests

```bash
# one functional test, paused in VS Code: open the file, run "Vitest: debug current test file"
pnpm exec vitest run test/polls.test.ts -t "tie"    # no debugger, just one test
pnpm exec playwright test e2e/polls.spec.ts --headed          # watch the browser
PWDEBUG=1 pnpm exec playwright test -g "date poll"            # inspector, step through
pnpm exec playwright show-trace test-results/<run>/trace.zip  # replay a failure
pnpm test:e2e:ui                                              # UI mode: time travel + pick tests
```

The Playwright trace is usually faster than a debugger: it shows DOM snapshots, network,
and console per step. Screenshots land in `test-results/` on failure.

## Database

```bash
pnpm db:studio                       # Prisma Studio at http://localhost:5555
psql "$DATABASE_URL" -c '\dt'
psql "$DATABASE_URL" -c 'select username, "fullName" from "User";'
```

Watch out for which database you are looking at:

| File | Owner |
| --- | --- |
| `party_planner` | your dev server |
| `party_planner_test` | Vitest (schema emptied every run) |
| `party_planner_e2e` | Playwright (schema emptied by the webServer command) |
| `party_planner_smoke` | `pnpm smoke` (`--keep-db` to keep its rows) |

Useful one-liners:

```bash
# who is in a party, and in what state?
psql "$DATABASE_URL" -c "select u.username, m.role, m.status from \"Membership\" m join \"User\" u on u.id = m.\"userId\" join \"Party\" p on p.id = m.\"partyId\" where p.name like 'Ada%';"
# nuke the demo data and rebuild it
pnpm db:seed                          # re-runnable: deletes the seeded users and their parties
```

## Logging and instrumentation

There is no logging library; do not add one for a debugging session.

- Server code: `console.log`/`console.error` prints to the dev-server terminal (the task
  panel or the background job output). Use `JSON.stringify(value)` for objects — Next's
  terminal is not a full inspector.
- Server Action failures are visible in the dev-server terminal (uncaught) or as the
  form's `ActionState` message (caught `DomainError`).
- Browser code: console output appears in DevTools, and the smoke test fails the run so it
  cannot be ignored silently.

## Common failures

| Symptom | Cause | Fix |
| --- | --- | --- |
| `pnpm: command not found` | bash has no node on PATH | Use `.dev/wsl-run.sh` (see above) |
| Chromium: `error while loading shared libraries: libnss3.so` (or similar) | Missing libs for the Playwright build | Run through `.dev/wsl-run.sh`; re-run `.dev/chromium-libs.sh` if the cache was wiped |
| `EADDRINUSE :3000` | Another dev server (often an old background job) | `ss -ltn \| grep :3000`, then kill that PID; or use `--port 3001` |
| `EADDRINUSE :3100` during E2E | Leftover Playwright server; `reuseExistingServer` masks it in dev | Kill it and rerun; CI never reuses |
| `Can't reach database server at 127.0.0.1:5432` (dev prints `✓ Ready` first) | No Postgres: not installed, or the cluster is not running | `pg_isready -h 127.0.0.1`; `sudo systemctl start postgresql`, or `.dev/pg-setup.sh` |
| Prisma `P2021` / "table does not exist" | That database has no migrations yet | `DATABASE_URL=postgresql://… pnpm db:deploy` against it |
| Prisma: unknown field/argument after a schema change | Client not regenerated | `pnpm db:generate` (or restart `db:migrate`) |
| "Too many attempts. Try again in a few minutes." | Login rate limit: 10 failures per username+IP per 5 min, in memory | Restart the dev server (clears it) or `resetRateLimit` in a test |
| 404 on a party that exists | Membership is `PENDING` (or missing) — 404 is deliberate | Check `Membership.status`; approve the member |
| Session lost on every refresh | Cookies are `Secure` in production but HTTP locally | Run in dev (`NODE_ENV!==production`), not `next start` |
| HMR shows stale markup / phantom errors | Turbopack cache | `rm -rf .next` and restart |
| VS Code: `Cannot find runtime 'node'` | Debug adapter cannot resolve `node` in WSL PATH | `launch.json` already pins `${env:HOME}/.local/node/bin/node`; adjust if node moves |
| Attach succeeds but breakpoints never hit | Attached to 9229 instead of 9230, or breakpoint is in a client component | Attach to 9230; browser code needs the Chromium attach |
| A hidden `<input>` id is wrong in a form | Copy/paste from another form | Compare against the page's props and the action's `formData.get` names |

## Reset everything

```bash
# in WSL, from the repo root
rm -rf .next node_modules/.cache            # build cache
pnpm exec tsx scripts/db-reset.ts --force   # empty the local schema (reads .env)
pnpm db:deploy && pnpm db:seed             # migrations + demo data
pnpm dev
```

Kill stray servers first if ports complain:

```bash
ss -ltn | grep -e :3000 -e :3100 -e :3200
pkill -f "[n]ext dev"        # the bracket keeps the pattern from matching this command
```

## Agent notes (working without a GUI)

- Long-lived processes must be **managed background jobs**; a server started with `&`
  inside a short command is killed when that command returns.
- To "run debug", start `pnpm dev:debug` as a background job and report the two inspector
  URLs; a human (or VS Code) attaches. Do not open an interactive debugger yourself.
- To verify a page without a debugger: `curl -s -o /dev/null -w "%{http_code}" URL`, then
  `pnpm smoke` for a DOM-level check, then `read_image` on a screenshot from
  `.dev/screens.mjs` when layout matters.
- Editing files through the Windows-side tools on this UNC path can fail with
  `GetFileSecurityW EIO`. Workaround: apply the change from inside WSL (a small Node
  script, or delete the file first and rewrite it).
