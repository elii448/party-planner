# CLAUDE.md

Project instructions live in **AGENTS.md** (kept tool-agnostic). Read it first:
@AGENTS.md — the short version:

- **Stack:** Next.js 15 App Router + Server Actions, React 19, TS strict, Tailwind 4,
  Prisma 6 + PostgreSQL (Neon on Vercel), Vitest, Playwright.
- **Writes** are Server Actions in `src/server/actions/` (guard → validate → service →
  `revalidatePath` → `redirect`). **Reads** are Server Components in `src/app/`.
  **Rules** live in `src/server/*.ts`; pure helpers in `src/lib/`.
- **Verify:** `pnpm typecheck && pnpm lint && pnpm test`, then the touched
  `pnpm test:e2e` spec, then `pnpm smoke` for UI changes.
- **Never break:** 404 (not 403) for non-members; one date poll per party; dates stored as
  `YYYY-MM-DD` strings; draw assignments private; enum strings only from `src/lib/enums.ts`.

## Running commands (this checkout is in WSL)

Node is not on the bash PATH. From Windows/DSH:

```bash
wsl.exe -e bash /home/popoy/projects/party-planner/.dev/wsl-run.sh bash -lc 'pnpm test'
```

From a VS Code terminal (zsh) plain `pnpm …` works. Use pnpm, never npm/yarn.

## Documentation map

| Doc | Contents |
| --- | --- |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Layers, data flow, auth/access, invariants, request lifecycle |
| [`docs/CODEMAP.md`](docs/CODEMAP.md) | Every route, action, service, test + "I want to…" table |
| [`docs/ADDING-A-FEATURE.md`](docs/ADDING-A-FEATURE.md) | Step-by-step recipe, worked examples, review anti-patterns |
| [`docs/TESTING.md`](docs/TESTING.md) | Functional, E2E, smoke, visual pass, failure triage, CI |
| [`docs/DEBUGGING.md`](docs/DEBUGGING.md) | WSL environment, VS Code attach configs, DB inspection, common errors |
| [`README.md`](README.md) | Product rules and user-facing behaviour |

## Debugging

Prefer the CLI, which needs no editor and works from any session:

```bash
pnpm debug --break src/server/auth.ts:109 --url /login
pnpm debug --break src/server/access.ts:121 --url /parties --cookie "pp_session=…"
pnpm debug --break src/server/actions/polls.ts:101 --watch 60   # click in the browser
```

It starts `dev:debug` if needed, maps the TypeScript line through Turbopack's source
maps, prints frames and locals, then exits. VS Code attach configs also live in
`.vscode/launch.json` (see below).

### VS Code

`.vscode/launch.json` is ready: run the task **dev: debug (inspector 9229 / app 9230)**,
then attach **Next: attach to app server (:9230)** — app code (pages, actions, services)
runs in the 9230 process, not the CLI's 9229. Details and caveats:
[`docs/DEBUGGING.md`](docs/DEBUGGING.md).
