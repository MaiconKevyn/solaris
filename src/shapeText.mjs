// Offsets use UTF-16, like String.slice and CodeMirror. Runs only store
// differences from the shape's base style and never contain markup.
const attributes = ["bold", "italic", "underline", "strike", "highlight", "font", "size", "ink"];

function append(runs, from, to, style) {
  if (to <= from || !Object.keys(style).length) return;
  const last = runs.at(-1);
  if (last?.to === from && attributes.every(key => last.style[key] === style[key])) last.to = to;
  else runs.push({ from, to, style });
}

export function normalizeRuns(raw, length, fonts, sizes) {
  const runs = [];
  if (!Array.isArray(raw)) return runs;
  for (const run of raw) {
    if (!run?.style || !Number.isInteger(run.from) || !Number.isInteger(run.to) ||
        run.from < (runs.at(-1)?.to ?? 0) || run.to > length) continue;
    const style = {};
    for (const key of attributes) {
      const value = run.style[key];
      if (key === "font" ? typeof value === "string" && Object.hasOwn(fonts, value)
        : key === "size" ? sizes.includes(value)
        : key === "ink" ? typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
        : typeof value === "boolean") style[key] = value;
    }
    append(runs, run.from, run.to, style);
  }
  return runs;
}

// Include the gaps that inherit the base style.
export function* segments(length, runs = []) {
  let start = 0;
  for (const run of runs) {
    if (start < run.from) yield { from: start, to: run.from, style: {} };
    yield run;
    start = run.to;
  }
  if (start < length) yield { from: start, to: length, style: {} };
}

export function selectedStyle({ titleStyle, ink, titleRuns }, length, { from, to }) {
  const base = { ...titleStyle, ink };
  if (from === to) { from = 0; to = length; }
  let result;
  for (const run of segments(length, titleRuns)) {
    if (run.to <= from || run.from >= to) continue;
    const current = { ...base, ...run.style };
    if (!result) result = current;
    else for (const key of attributes) {
      if (result[key] !== current[key]) result[key] = null;
    }
  }
  return result ?? base;
}

export function formatText({ titleStyle, ink, titleRuns = [] }, length, { from, to }, key, value) {
  if (key === "clear") {
    const whole = from === to || (from === 0 && to === length);
    if (whole) return { titleStyle: value, ink: "", titleRuns: [] };
    const runs = [];
    for (const run of titleRuns) {
      append(runs, run.from, Math.min(from, run.to), run.style);
      append(runs, Math.max(to, run.from), run.to, run.style);
    }
    return { titleStyle, ink, titleRuns: runs };
  }
  const runs = [];
  const whole = from === to || (from === 0 && to === length) || key === "align";
  if (whole) {
    if (key === "ink") ink = value;
    else titleStyle = { ...titleStyle, [key]: value };
    for (const run of titleRuns) {
      const style = { ...run.style };
      delete style[key];
      append(runs, run.from, run.to, style);
    }
  } else {
    const base = key === "ink" ? ink : titleStyle[key];
    for (const run of segments(length, titleRuns)) {
      const a = Math.max(run.from, from), b = Math.min(run.to, to);
      if (a >= b) {
        append(runs, run.from, run.to, run.style);
        continue;
      }
      append(runs, run.from, a, run.style);
      const style = { ...run.style };
      if (value === base) delete style[key];
      else style[key] = value;
      append(runs, a, b, style);
      append(runs, b, run.to, run.style);
    }
  }
  return { titleStyle, ink, titleRuns: runs };
}

// Preserve formatting on replacement and continue the preceding style while typing.
export function editRuns(runs, from, to, inserted) {
  const next = [], delta = inserted - (to - from);
  for (const run of runs) {
    const { style } = run;
    append(next, run.from, Math.min(from, run.to), style);
    const inherits = from === to ? run.from < from && from <= run.to
      : run.from <= from && from < run.to;
    if (inherits) append(next, from, from + inserted, style);
    append(next, Math.max(to, run.from) + delta, run.to + delta, style);
  }
  return next;
}
