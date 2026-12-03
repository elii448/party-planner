#!/usr/bin/env node
/**
 * Headless breakpoint debugging for the Next.js app process.
 *
 * Attaches to the dev server's inspector (port 9230), translates a TypeScript
 * `file:line` into the compiled server chunk using that chunk's source map, sets a
 * breakpoint, triggers a request, and prints the paused frames, local variables and
 * any expressions you ask for. No VS Code, no DAP, no browser UI.
 *
 *   pnpm debug --break src/server/auth.ts:109 --url /login
 *   pnpm debug --break src/server/access.ts:121 --url /parties --cookie "pp_session=…"
 *   pnpm debug --break src/server/actions/polls.ts:101 --watch 60   # click in the browser
 *   pnpm debug --exceptions --watch 45                              # pause on uncaught errors
 *
 * If no inspector is running it starts `pnpm dev:debug` itself and stops it again at
 * the end. Use `--no-start` to require an already-running server, `--base` to point at
 * another origin. Exit codes: 0 = something paused, 2 = nothing paused, 1 = could not run.
 */
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const OPTIONS = parseArgs(process.argv.slice(2));
let reportCount = 0;
let serverChild = null;
let serverLog = "";

function parseArgs(argv) {
  const options = {
    base: null,
    inspectorPort: 9230,
    breaks: [],
    url: "/login",
    cookie: "",
    watchSeconds: 0,
    exceptions: false,
    evals: [],
    timeoutSeconds: 20,
    json: false,
    start: true,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => argv[++index];
    if (arg === "--base") options.base = next().replace(/\/$/, "");
    else if (arg === "--port") options.inspectorPort = Number(next());
    else if (arg === "--break" || arg === "-b") options.breaks.push(next());
    else if (arg === "--url") options.url = next();
    else if (arg === "--cookie") options.cookie = next();
    else if (arg === "--watch") options.watchSeconds = Number(next());
    else if (arg === "--exceptions") options.exceptions = true;
    else if (arg === "--eval") options.evals.push(next());
    else if (arg === "--timeout") options.timeoutSeconds = Number(next());
    else if (arg === "--json") options.json = true;
    else if (arg === "--no-start") options.start = false;
    else if (arg === "--help" || arg === "-h") {
      console.log(
        [
          "usage: pnpm debug [options]",
          "  --break <file>:<line>   breakpoint in a TypeScript source file (repeatable)",
          "  --url /path             request to send after arming (default /login)",
          "  --cookie 'pp_session=…' cookie header for the request",
          "  --watch <seconds>       arm and wait for pauses while you drive the app",
          "  --exceptions            pause on uncaught exceptions",
          "  --eval <expression>     evaluate in the paused frame (repeatable)",
          "  --base <origin>         target origin (default: detected, else :3000)",
          "  --port <n>              inspector port of the app process (default 9230)",
          "  --no-start              never start a dev server",
          "  --json                  machine-readable result",
        ].join("\n"),
      );
      process.exit(0);
    } else {
      console.error(`unknown argument: ${arg}`);
      process.exit(1);
    }
  }
  for (const spec of options.breaks) {
    if (!/^[^:]+:\d+$/.test(spec)) {
      console.error(`--break expects <file>:<line>, got "${spec}"`);
      process.exit(1);
    }
  }
  return options;
}

const log = (...values) => {
  if (!OPTIONS.json) console.log(...values);
};

/* ------------------------------------------------------------------ source maps */

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Decode one base64-VLQ segment into its relative fields. */
function decodeVlq(segment) {
  const fields = [];
  let value = 0;
  let shift = 0;
  for (const char of segment) {
    const digit = BASE64.indexOf(char);
    if (digit === -1) continue;
    const hasContinuation = digit & 32;
    value += (digit & 31) << shift;
    if (hasContinuation) {
      shift += 5;
      continue;
    }
    const isNegative = value & 1;
    value >>= 1;
    fields.push(isNegative ? -value : value);
    value = 0;
    shift = 0;
  }
  return fields;
}

/**
 * Decode a `mappings` string into entries with absolute generated positions.
 * Turbopack chunk maps are indexed (`sections`), so recurse and add each section's
 * offset; a plain top-level `sources`/`mappings` reader finds nothing in them.
 */
function indexSourceMap(map, offsetLine = 0, offsetColumn = 0, sourceBase = 0) {
  if (Array.isArray(map.sections)) {
    const indexed = { sources: [], entries: [] };
    for (const section of map.sections) {
      const inner = indexSourceMap(
        section.map,
        offsetLine + (section.offset?.line ?? 0),
        section.offset?.column ?? 0,
        indexed.sources.length,
      );
      indexed.sources.push(...inner.sources);
      indexed.entries.push(...inner.entries);
    }
    return indexed;
  }

  const sources = (map.sources ?? []).map(String);
  const entries = [];
  let generatedLine = 0;
  let sourceIndex = 0;
  let sourceLine = 0;

  for (const line of (map.mappings ?? "").split(";")) {
    let generatedColumn = 0;
    if (line) {
      for (const segment of line.split(",")) {
        if (!segment) continue;
        const fields = decodeVlq(segment);
        if (fields.length === 0) continue;
        generatedColumn += fields[0];
        if (fields.length >= 4) {
          sourceIndex += fields[1];
          sourceLine += fields[2];
          entries.push({
            genLine: offsetLine + generatedLine,
            genCol: generatedLine === 0 ? offsetColumn + generatedColumn : generatedColumn,
            srcIdx: sourceIndex + sourceBase,
            srcLine: sourceLine,
            source: sources[sourceIndex] ?? "",
          });
        }
      }
    }
    generatedLine += 1;
  }

  return { sources, entries };
}

/* --------------------------------------------------------------------- CDP client */

async function inspectorTarget(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/list`);
  if (!response.ok) throw new Error(`inspector on :${port} returned ${response.status}`);
  const targets = await response.json();
  const target = targets.find((entry) => entry.webSocketDebuggerUrl);
  if (!target) throw new Error(`inspector on :${port} has no attachable target`);
  return target;
}

async function connect(port) {
  const target = await inspectorTarget(port);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener(
      "error",
      () => reject(new Error(`inspector refused the connection on :${port}`)),
      { once: true },
    );
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result ?? {});
      return;
    }
    for (const listener of listeners.get(message.method) ?? []) listener(message.params);
  });

  return {
    send(method, params = {}) {
      const id = nextId++;
      socket.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    },
    on(method, listener) {
      listeners.set(method, [...(listeners.get(method) ?? []), listener]);
    },
    close: () => socket.close(),
  };
}

/* ------------------------------------------------------------- starting the server */

/** Start `pnpm dev:debug`, learn the real origin from Next's log, wait for the inspector. */
async function startServer() {
  const child = spawn("pnpm", ["dev:debug"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true, // own process group so the whole tree can be stopped
  });
  serverChild = child;
  let origin = null;
  const collect = (chunk) => {
    serverLog += chunk.toString();
    if (serverLog.length > 20_000) serverLog = serverLog.slice(-20_000);
    const match = serverLog.match(/- Local:\s+(https?:\/\/\S+)/);
    if (match && !origin) origin = match[1];
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);
  child.on("exit", (code) => {
    if (code !== 0 && code !== null) serverLog += `\n[dev:debug exited ${code}]`;
  });

  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      await inspectorTarget(OPTIONS.inspectorPort);
      if (origin) return origin;
    } catch {
      // still booting
    }
    await delay(400);
  }
  throw new Error(`dev server did not expose an inspector on :${OPTIONS.inspectorPort}\n${serverLog.slice(-1500)}`);
}

function stopServer() {
  if (!serverChild || serverChild.exitCode !== null) return;
  try {
    process.kill(-serverChild.pid, "SIGTERM");
  } catch {
    try {
      serverChild.kill("SIGTERM");
    } catch {
      // already gone
    }
  }
}

/* ------------------------------------------------------------------------- main */

async function main() {
  let base = OPTIONS.base;

  let inspectorUp = true;
  try {
    await inspectorTarget(OPTIONS.inspectorPort);
  } catch {
    inspectorUp = false;
  }

  if (!inspectorUp) {
    if (!OPTIONS.start) {
      throw new Error(
        `no inspector on :${OPTIONS.inspectorPort}. Run \`pnpm dev:debug\` first, ` +
          `or drop --no-start so this command starts it.`,
      );
    }
    log(`no inspector on :${OPTIONS.inspectorPort} — starting \`pnpm dev:debug\``);
    const detected = await startServer();
    base = base ?? detected;
    log(`  dev server ready at ${base}`);
  }
  base = base ?? "http://127.0.0.1:3000";

  const session = { scripts: new Map(), maps: new Map(), pauses: [] };
  const client = await connect(OPTIONS.inspectorPort);

  client.on("Debugger.scriptParsed", (params) => {
    session.scripts.set(params.scriptId, { url: params.url, sourceMapURL: params.sourceMapURL });
  });
  client.on("Debugger.paused", (params) => session.pauses.push(params));

  await client.send("Runtime.enable");
  await client.send("Debugger.enable");
  log(`debug → ${base}  (inspector :${OPTIONS.inspectorPort})`);

  // Compile the route once so its server modules exist, then read their maps.
  // Awaiting is safe here: no breakpoints are armed yet and exception pausing is
  // enabled below, so nothing can hold the request.
  const warmDeadline = Date.now() + 60_000;
  while (Date.now() < warmDeadline && session.maps.size === 0) {
    await Promise.race([
      fetch(`${base}${OPTIONS.url}`, { headers: cookieHeader(), redirect: "manual" }).catch(
        () => undefined,
      ),
      delay(20_000),
    ]);
    await delay(700);
    await loadSourceMaps(session);
  }
  log(`  mapping tables: ${session.maps.size} server chunks`);
  if (OPTIONS.exceptions) {
    await client.send("Debugger.setPauseOnExceptions", { state: "uncaught" });
  }
  if (session.maps.size === 0) {
    throw new Error(
      "route " + OPTIONS.url + " produced no readable server source maps — is the dev server still compiling? Try --url with a page that renders that code.",
    );
  }

  const breakpoints = [];
  for (const spec of OPTIONS.breaks) {
    const separator = spec.lastIndexOf(":");
    const file = spec.slice(0, separator);
    const line = Number(spec.slice(separator + 1));

    const candidates = [];
    for (const [scriptId, record] of session.maps) {
      for (const entry of record.index.entries) {
        if (!sourcePath(entry.source).endsWith(`/${file}`)) continue;
        candidates.push({ scriptId, url: record.url, entry, sourceLine: entry.srcLine + 1 });
      }
    }
    if (candidates.length === 0) {
      const known = knownFiles(session);
      const basename = file.split("/").pop() ?? file;
      const hints = known.filter((name) => name.endsWith(`/${basename}`));
      throw new Error(
        `no compiled mapping for ${file}. ` +
          (hints.length > 0
            ? `Found the file at ${hints.slice(0, 3).join(", ")} — use that path.`
            : `Known sources include: ${known.slice(0, 5).join(", ")}`),
      );
    }

    const exact = candidates.filter((candidate) => candidate.sourceLine === line);
    const picked = (exact.length > 0 ? exact : candidates).sort(
      (left, right) => Math.abs(left.sourceLine - line) - Math.abs(right.sourceLine - line),
    )[0];
    if (picked.sourceLine !== line) {
      log(`  note: ${file}:${line} is not an executable mapping; using nearest line ${picked.sourceLine}`);
    }

    await client.send("Debugger.setBreakpointByUrl", {
      url: picked.url,
      lineNumber: picked.entry.genLine,
      columnNumber: picked.entry.genCol,
    });
    breakpoints.push({
      spec,
      chunk: picked.url.split("/").pop(),
      compiledLine: picked.entry.genLine + 1,
      sourceLine: picked.sourceLine,
    });
    log(`  breakpoint ${file}:${line} -> ${picked.url.split("/").pop()}:${picked.entry.genLine + 1}`);
  }

  let responseStatus = null;
  let responsePromise = null;
  if (OPTIONS.watchSeconds > 0) {
    log(`  watching ${OPTIONS.watchSeconds}s — drive the app now (click, submit, navigate)`);
  } else if (OPTIONS.breaks.length > 0) {
    log(`  triggering GET ${OPTIONS.url}`);
    // Do not await: if a breakpoint hits, this resolves only after we resume.
    responsePromise = fetch(`${base}${OPTIONS.url}`, {
      headers: cookieHeader(),
      redirect: "manual",
    })
      .then((response) => response.status)
      .catch((error) => `request failed: ${error.message}`);
  }

  const windowMs =
    OPTIONS.watchSeconds > 0 ? OPTIONS.watchSeconds * 1000 : OPTIONS.timeoutSeconds * 1000;
  const deadline = Date.now() + windowMs;
  while (Date.now() < deadline) {
    if (session.pauses.length === 0) {
      await delay(100);
      continue;
    }
    const pause = session.pauses.shift();
    await reportPause(session, client, pause);
    await client.send("Debugger.resume");
  }

  if (responsePromise) responseStatus = await responsePromise;
  if (OPTIONS.breaks.length > 0) log(`  response: ${responseStatus}`);

  if (OPTIONS.json) {
    console.log(JSON.stringify({ base, breakpoints, responseStatus, pauses: reportCount }, null, 2));
  } else if (reportCount === 0) {
    log(
      "\nnothing paused. Check that the URL renders that code (and `--cookie` is set); " +
        "prefer the first executable line inside a function body.",
    );
  }
  log(`done (${reportCount} pause${reportCount === 1 ? "" : "s"})`);

  client.close();
  return reportCount > 0 ? 0 : 2;
}

main()
  .then((code) => {
    stopServer();
    process.exit(code);
  })
  .catch((error) => {
    stopServer();
    console.error(`\ndebug could not run: ${error.message}`);
    process.exit(1);
  });

/* ----------------------------------------------------------------------- helpers */

/** Read the source maps of every compiled server chunk seen so far (cached). */
async function loadSourceMaps(session) {
  for (const [scriptId, script] of session.scripts) {
    if (!script.sourceMapURL || !script.url.includes("/.next/server/")) continue;
    if (session.maps.has(scriptId)) continue;
    try {
      const mapPath = fileURLToPath(new URL(script.sourceMapURL, script.url));
      const map = JSON.parse(await readFile(mapPath, "utf8"));
      session.maps.set(scriptId, { url: script.url, index: indexSourceMap(map) });
    } catch {
      // a chunk without a readable map cannot hold a breakpoint
    }
  }
}

function cookieHeader() {
  return OPTIONS.cookie ? { cookie: OPTIONS.cookie } : {};
}

/** `file:///…/src/x.ts` and `webpack://_N_E/./src/x.ts` both become `/…/src/x.ts`. */
function sourcePath(source) {
  return String(source)
    .replace(/^file:\/\//, "")
    .replace(/^webpack:\/\/[^/]*\//, "/")
    .replace(/^\.\//, "/");
}

function knownFiles(session) {
  const files = new Set();
  for (const record of session.maps.values()) {
    for (const source of record.index.sources) {
      const path = sourcePath(source);
      if (path.includes("/src/")) files.add(path);
    }
  }
  return [...files].sort();
}

function describeLocation(session, frame) {
  const chunk = frame.url.split("/").pop() ?? "?";
  const name = frame.functionName || "(anonymous)";
  const record = session.maps.get(frame.location.scriptId);
  if (!record) return `${name} @ ${chunk}:${frame.location.lineNumber + 1}`;
  const entry = nearestEntry(record.index.entries, frame.location.lineNumber);
  if (!entry) return `${name} @ ${chunk}:${frame.location.lineNumber + 1}`;
  const path = sourcePath(entry.source).replace(/^.*\/party-planner\//, "");
  return `${name} — ${path}:${entry.srcLine + 1}`;
}

function nearestEntry(entries, generatedLine) {
  let best = null;
  for (const entry of entries) {
    if (entry.genLine > generatedLine) break;
    best = entry;
  }
  return best;
}

async function reportPause(session, client, pause) {
  reportCount += 1;
  const top = pause.callFrames[0];
  const detail = pause.data?.description ? `: ${String(pause.data.description).split("\n")[0]}` : "";
  log(`\n▸ paused (${pause.reason}${detail})`);
  for (const frame of pause.callFrames.slice(0, 5)) {
    log(`    ${describeLocation(session, frame)}`);
  }
  if (!top) return;

  const scope =
    top.scopeChain.find((entry) => entry.type === "local" && entry.object?.objectId) ??
    top.scopeChain.find((entry) => entry.object?.objectId);
  if (scope) {
    const properties = await client.send("Runtime.getProperties", {
      objectId: scope.object.objectId,
      ownProperties: true,
    });
    const shown = (properties.result ?? [])
      .filter((property) => property.value && property.value.type !== "function")
      .slice(0, 12)
      .map((property) => `${property.name} = ${formatValue(property.value)}`);
    log(`    locals: ${shown.join(", ") || "(none)"}`);
  }

  for (const expression of OPTIONS.evals) {
    try {
      const result = await client.send("Debugger.evaluateOnCallFrame", {
        callFrameId: top.callFrameId,
        expression,
        returnByValue: true,
        silent: true,
      });
      log(`    ${expression} => ${formatValue(result.result)}`);
    } catch (error) {
      log(`    ${expression} => error: ${error.message}`);
    }
  }
}

function formatValue(value) {
  if (!value) return "undefined";
  if (value.type === "object" || value.type === "function") {
    return value.description?.split("\n")[0] ?? value.type;
  }
  return JSON.stringify(value.value ?? value.description ?? value.type);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
