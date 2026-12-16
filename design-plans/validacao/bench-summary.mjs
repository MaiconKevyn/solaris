import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function stats(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const n = sorted.length;
  return {
    attempts: values.length,
    failed: values.length - n,
    median: n ? (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2 : null,
    p95: n >= 20 ? sorted[Math.ceil(0.95 * n) - 1] : null,
    max: sorted.at(-1) ?? null,
  };
}

const budgets = {
  create: 50,
  "switch.2": 30,
  "switch.20": 30,
  long: 100,
  "heavy.book": 200,
  "small.book": 200,
  "heavy.return": 100,
  "small.return": 100,
  pdfCold: 150,
  pdfWarm: 100,
  "type.visible": 16.7,
  "type.hidden": 16.7,
  "type.burst": 16.7,
  "mixed.note": 30,
  "mixed.book": 100,
  "mixed.board": 100,
  "mixed.pdf": 100,
  "mixed.drawing": 100,
};
const formats = ["note", "book", "board", "pdf", "drawing"];
const percent = (value, reference) =>
  reference > 0 && value != null ? +((value / reference - 1) * 100).toFixed(1) : null;

export function summarize(report) {
  const summary = Object.fromEntries(Object.entries(report.samples).map(([k, v]) => [k, stats(v)]));
  const checks = {
    integrity: { state: report.errors?.length ? "review" : "pass", failures: report.errors?.length || 0 },
  };
  for (const [key, limit] of Object.entries(budgets)) {
    const row = summary[key];
    const state = !row
      ? "missing"
      : row.failed || row.median > limit || row.p95 > 2 * limit
        ? "review"
        : row.attempts >= 30
          ? "pass"
          : "provisional";
    checks[key] = { state, limitMs: limit };
  }
  const cold = summary["cold.pdf"];
  if (cold) {
    checks["cold.pdf"] = {
      limitMs: 150,
      state: cold.failed || cold.median >= 150 ? "review" : cold.attempts >= 10 ? "pass" : "provisional",
    };
  }
  for (const [key, row] of Object.entries(summary)) {
    if (!/^scale\.\d+\.(create|code\.(hidden|visible))$/.test(key)) continue;
    const limitMs = key.endsWith(".create") ? 50 : 16.7;
    checks[key] = {
      limitMs,
      state: row.failed || row.median > limitMs || row.p95 > 2 * limitMs ? "review"
        : row.attempts >= 30 ? "pass" : "provisional",
    };
  }
  for (const kind of formats) {
    const few = summary["few." + kind],
      many = summary["mixed." + kind];
    const pct = percent(many?.p95, few?.p95);
    checks["tabs." + kind] = {
      p95ChangePct: pct,
      state:
        !few || !many
          ? "missing"
          : few.failed || many.failed || pct > 20
            ? "review"
            : pct === null
              ? "provisional"
              : "pass",
    };
  }
  const idle = report.samples["idle.cpu"]?.filter(Number.isFinite);
  const mean = idle?.length ? idle.reduce((s, x) => s + x, 0) / idle.length : null;
  checks.idle = {
    mean,
    state: mean === null ? "missing" : mean >= 2 ? "review" : idle.length === 60 ? "pass" : "provisional",
  };
  const fps = report.frames?.map((x) => +x.fps.toFixed(1));
  checks.scroll = {
    fps,
    state: !fps?.length ? "missing" : fps.some((n) => n < 59.5) ? "review" : "pass",
  };
  const retained = (report.resources || [])
    .filter((row) => row.tag.startsWith("closed-"))
    .map((row) => row.memory.filter((m) => m.type === "Tab").reduce((sum, m) => sum + m.KiB, 0));
  if (retained.length)
    checks.memory = { state: retained.length < 10 ? "provisional" : "inspect", closedKiB: retained };
  return { ...report, summary, checks };
}

export function compare(before, after) {
  if (["cpu", "GiB", "os", "arch", "full"].some((key) => before[key] !== after[key]))
    throw Error("Host or mode mismatch");
  const scenarios = {};
  for (const key of new Set([...Object.keys(before.summary), ...Object.keys(after.summary)])) {
    if (key.startsWith("warm.")) continue;
    const old = before.summary[key],
      next = after.summary[key];
    const medianPct = percent(next?.median, old?.median);
    const p95Pct = percent(next?.p95, old?.p95);
    scenarios[key] = {
      old,
      next,
      medianPct,
      p95Pct,
      review:
        !old ||
        !next ||
        !!next.failed ||
        p95Pct > 20 ||
        (key.startsWith("startup.5000.") && key.endsWith(".ready") && medianPct > -20),
    };
  }
  return {
    before: before.version,
    after: after.version,
    errors: after.errors,
    checks: after.checks,
    scenarios,
  };
}

// node bench-summary.mjs old/report.json new/report.json [previous-comparison.json]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [before, after, last] = await Promise.all(
    process.argv.slice(2).map(async (file) => JSON.parse(await fs.readFile(file, "utf8"))),
  );
  if (!before || !after) throw Error("Expected baseline and candidate report.json");
  const comparison = compare(before, after);
  if (last)
    comparison.repeatedRegressions = Object.keys(comparison.scenarios).filter(
      (key) => comparison.scenarios[key].p95Pct > 20 && last.scenarios[key]?.p95Pct > 20,
    );
  await fs.writeFile(
    path.join(path.dirname(process.argv[3]), "comparison.json"),
    JSON.stringify(comparison, null, 2) + "\n",
  );
  console.table(comparison.checks);
  console.log(
    "Review",
    Object.keys(comparison.scenarios).filter((key) => comparison.scenarios[key].review),
  );
}
