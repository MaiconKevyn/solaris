// SOLARIS_BINARY=/path/to/Solaris node design-plans/validacao/desempenho.mjs [--full] [--only startup,notes,mixed,small,heavy,gestures,idle,scale,cold]
// SOLARIS_REFERENCE=/path/to/old/Solaris SOLARIS_REFERENCE_COMMIT=<sha> adds alternating baseline runs.
import electron from "electron";
import { _electron } from "playwright-core";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createNotes, createMixed, books, mixed } from "./bench-fixtures.mjs";
import { summarize, compare } from "./bench-summary.mjs";
import { scale, setupScale } from "./bench-scale.mjs";
import { exercise } from "./bench-interactions.mjs";

// --full runs ten starts per condition, three warm-ups, 30 timed interactions,
// ten memory cycles and a one-minute idle window. Groups use independent
// disposable profiles so a timeout in one format cannot hide other results.
// Exit 1 indicates a functional error (including a transient stale frame).
// A slower time alone is a review signal in report.json, not a functional failure.
const {
  values: { full, only },
} = parseArgs({ options: { full: { type: "boolean", default: false }, only: { type: "string" } } });
const project = fileURLToPath(new URL("../../", import.meta.url));
const groups = ["startup", "notes", "mixed", "small", "heavy", "gestures", "idle", "scale", "cold"];
const selected = only ? only.split(",") : groups;
if (selected.some((group) => !groups.includes(group))) throw new Error("Invalid --only");
const base = process.env.SOLARIS_PERF_DIR || os.tmpdir();
await fs.mkdir(base, { recursive: true });
const output = await fs.mkdtemp(path.join(base, "solaris-perf-"));
console.log(output);
const host = {
  macOS:
    process.platform === "darwin"
      ? execFileSync("sw_vers", ["-productVersion"], { encoding: "utf8" }).trim()
      : undefined,
  cpu: os.cpus()[0].model,
  GiB: os.totalmem() / 2 ** 30,
  os: os.version(),
  node: process.version,
  arch: os.arch(),
  full,
  selected,
};
const git = (...args) => execFileSync("git", args, { cwd: project, encoding: "utf8" }).trim();
const builds = [
  {
    id: "candidate",
    binary: process.env.SOLARIS_BINARY,
    commit: process.env.SOLARIS_COMMIT || git("rev-parse", "HEAD"),
    dirty: !!git(
      "status",
      "--porcelain",
      "--untracked-files=no",
      "--",
      "src",
      "desktop",
      "package.json",
      "package-lock.json",
      "vite.config.mjs",
    ),
  },
];
if (process.env.SOLARIS_REFERENCE)
  builds.unshift({
    id: "reference",
    binary: process.env.SOLARIS_REFERENCE,
    commit: process.env.SOLARIS_REFERENCE_COMMIT || null,
  });
for (const b of builds) {
  const pkg = b.binary && path.resolve(b.binary, "../../Resources/app.asar");
  const sha256 =
    pkg &&
    createHash("sha256")
      .update(await fs.readFile(pkg))
      .digest("hex");
  b.report = {
    ...host,
    build: b.id,
    commit: b.commit,
    dirty: b.dirty,
    sha256,
    samples: {},
    errors: [],
    load: [],
  };
}
async function save(b) {
  const { report } = b;
  const dir = path.join(
    output,
    b.id + "-" + (report.version || "unknown").replace(/[^0-9a-z.+-]/gi, "_"),
  );
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "report.json"), JSON.stringify(summarize(report), null, 2) + "\n");
  const group = report.load.at(-1).group;
  console.log(
    b.id,
    report.version,
    group,
    report.errors.filter((error) => error.group === group).at(-1) || "OK",
  );
}
function record(report, key, value) {
  (report.samples[key] ??= []).push(value === null ? null : +value.toFixed(2));
}
async function deadline(work, timeout = 25000) {
  let timer;
  try {
    return await Promise.race([
      work,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("watchdog")), timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
async function run(b, group, profile, action) {
  let app;
  const r = b.report;
  const put = (key, value) => record(r, key, value);
  let current = group;
  const measure = async (key, operation, timeout) => {
    current = key;
    const value = await deadline(operation(), timeout);
    if (!Number.isFinite(value) || value < 0) throw Error("invalid");
    put(key, value);
    current = group;
  };
  r.load.push({ group, at: new Date().toISOString(), average: os.loadavg() });
  try {
    const t = performance.now();
    app = await _electron.launch({
      executablePath: b.binary || electron,
      args: b.binary ? [] : [project],
      env: { ...process.env, SOLARIS_PROFILE: profile },
      timeout: 30000,
    });
    const p = await app.firstWindow({ timeout: 15000 });
    const windowMs = performance.now() - t;
    p.setDefaultTimeout(20000);
    p.on("pageerror", () => r.errors.push({ group, code: "renderer-error" }));
    const { version, dir, hz } = await app.evaluate(({ app, screen }) => ({
      version: app.getVersion(),
      dir: app.getPath("userData"),
      hz: screen.getPrimaryDisplay().displayFrequency,
    }));
    if (dir !== profile) throw Error("profile");
    r.version = version;
    r.hz = hz;
    await deadline(
      action({ app, p, r, put, measure, t, windowMs, profile, full, deadline, group }),
      full ? 1200000 : 180000,
    );
    await deadline(app.close(), 12000);
    app = null;
  } catch (err) {
    put(current, null);
    const code = [
      "watchdog",
      "invalid",
      "profile",
      "wrong-content",
      "stale",
      "count",
      "disk",
      "tabs",
      "input",
      "button",
      "index",
      "position",
    ].includes(err.message)
      ? err.message
      : err.name === "TimeoutError"
        ? "timeout"
        : err.name;
    const site = err.stack?.match(/(?:desempenho|bench-interactions)\.mjs:\d+:\d+/)?.[0];
    r.errors.push({ group, scenario: current, code, site });
    console.error(current, code, site);
    if (app) {
      const child = app.process();
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      await delay(300);
    }
  }
  await save(b);
}
const profile = async () => fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), "solaris-synthetic-"));
const remove = (p) => fs.rm(p, { recursive: true, force: true, maxRetries: 3 });
const ordered = (i) => (i % 2 ? builds.slice().reverse() : builds);
const rounds = full ? 10 : 1;
async function startup(c, mode) {
  const { p, t, put, measure, group, windowMs } = c;
  put(group + ".window", windowMs);
  await measure(
    group + ".ready",
    async () => {
      await p.waitForFunction(
        (mode) => {
          if (!document.querySelector(".create-menu-button:enabled")) return false;
          if (mode === "empty") return !document.querySelector(".tab-item");
          if (mode === "book")
            return (
              document.querySelectorAll(".tab-item").length === 30 &&
              document.querySelector(".nb-cell h2")?.textContent === "Seção 0"
            );
          return document.querySelector(".paper h1")?.textContent === "A00";
        },
        mode,
        { timeout: 25000 },
      );
      put(group + ".content", performance.now() - t);
      await p.locator(".create-menu-button").click();
      await p.locator('[role="menuitem"]').first().waitFor();
      return performance.now() - t;
    },
    30000,
  );
  await p.keyboard.press("Escape");
  if (mode === "empty") return;
  await measure(group + ".searchReady", async () => {
    const ok = await p.evaluate(
      async (book) => {
        const { id } = await window.solaris.current();
        const hits = await window.solaris.searchContent(id, book ? "Seção 0" : "alvo-unico", 10);
        return hits.length === (book ? 5 : 1);
      },
      mode === "book" || mode === "prepare",
    );
    if (!ok) throw Error("index");
    return performance.now() - t;
  });
  if (mode === "notes" && group.endsWith("restore")) {
    const n = Number(group.split(".")[1]);
    for (const [action, count] of [
      ["list", n + n / 50],
      ["searchContent", 1],
      ["backlinks", 1],
    ]) {
      await measure(group + "." + action, async () => {
        const result = await p.evaluate(async (action) => {
          const api = window.solaris,
            id = (await api.current()).id;
          const t = performance.now();
          const rows = await (action === "list"
            ? api.list(id)
            : action === "searchContent"
              ? api.searchContent(id, "alvo-unico")
              : api.backlinks(id, "P00000/A00.md"));
          return { duration: performance.now() - t, count: rows.length };
        }, action);
        if (result.count !== count) throw Error("count");
        return result.duration;
      });
    }
    await p.locator(".search-mode-row button").last().click();
    await measure(group + ".searchUI", async () => {
      const field = p.locator(".search input");
      await p.evaluate(() =>
        document.querySelector(".search input").addEventListener(
          "input",
          () => {
            window.searchStart = performance.now();
          },
          { once: true, capture: true },
        ),
      );
      await field.fill("alvo-unico");
      await p.waitForFunction(() =>
        document.querySelector(".search-hit")?.textContent.includes("alvo-unico"),
      );
      return p.evaluate(() => performance.now() - window.searchStart);
    });
  }
  if (mode === "prepare") {
    await p.evaluate(
      async ({ mixed, books }) => {
        const { storageKey } = await window.solaris.current();
        localStorage.setItem(
          "solaris:session:" + storageKey,
          JSON.stringify({ enabled: true, tabs: mixed, active: books[0], collapsed: [] }),
        );
      },
      { mixed, books },
    );
  }
}
if (selected.includes("startup")) {
  for (const n of [0, 50, 1000, 5000, "book"]) {
    for (let i = 0; i < rounds; i++) {
      for (const b of ordered(i)) {
        const dir = await profile();
        try {
          const root = path.join(dir, "Meu caderno");
          if (n === "book") b.report.sizes = await createMixed(root);
          else await createNotes(root, n);
          const prefix = "startup." + n;
          const mode = n === "book" ? "prepare" : n ? "notes" : "empty";
          await run(b, prefix + ".fresh", dir, (c) => startup(c, mode));
          if (n)
            await run(b, prefix + ".restore", dir, (c) => startup(c, n === "book" ? "book" : "notes"));
        } finally {
          await remove(dir);
        }
      }
    }
  }
}
for (const [i, group] of selected.entries()) {
  if (group === "startup") continue;
  if (group === "cold") {
    for (let j = 0; j < rounds; j++) {
      for (const b of ordered(j)) {
        const dir = await profile();
        try {
          b.report.sizes = await createMixed(path.join(dir, "Meu caderno"));
          await run(b, group, dir, exercise);
        } finally {
          await remove(dir);
        }
      }
    }
    continue;
  }
  if (group === "scale") {
    for (const n of [50, 1000, 5000]) {
      for (const b of ordered(i)) {
        const dir = await profile();
        try {
          await setupScale(path.join(dir, "Meu caderno"), n);
          await run(b, "scale." + n, dir, async c => {
            await scale(c);
            if (full && n >= 1000) await delay(2200);
          });
          // A rapid launch-close loop may end before the idle snapshot write.
          // Also exercise a real restart with a persisted, private index.
          if (full && n >= 1000) {
            const files = await fs.readdir(path.join(dir, "search-v1")).catch(() => []);
            const saved = files.some(name => name.endsWith(".idx"));
            (b.report.snapshots ??= {})[n] = saved;
            await run(b, "scale." + n + ".restart", dir, c => startup(c, "cached"));
          }
        } finally {
          await remove(dir);
        }
      }
    }
    continue;
  }
  for (const b of ordered(i)) {
    const dir = await profile();
    try {
      b.report.sizes = await createMixed(path.join(dir, "Meu caderno"));
      await run(b, group, dir, exercise);
    } finally {
      await remove(dir);
    }
  }
}
if (builds.length === 2) {
  const comparison = compare(...builds.map((b) => summarize(b.report)));
  await fs.writeFile(path.join(output, "comparison.json"), JSON.stringify(comparison, null, 2) + "\n");
}
if (builds.some((b) => b.report.errors.length)) process.exitCode = 1;
