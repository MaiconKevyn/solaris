import { selectedAncestor } from "./entries.mjs";

// Both processes must interpret a destination in the context of the same file.
const cache = new WeakMap();
const key = (s) => s.normalize("NFC").toLowerCase();

// Move plans have disjoint roots. Descendants keep their relative paths.
export function remapForMoves(moves) {
  if (moves.length === 1) {
    const [{ from, to }] = moves;
    return name => name === from || name.startsWith(from + "/") ? to + name.slice(from.length) : name;
  }
  const paths = new Map(moves.map(({ from, to }) => [from, to]));
  return name => {
    const root = selectedAncestor(paths, name);
    return root ? paths.get(root) + name.slice(root.length) : name;
  };
}

function lookup(entries) {
  if (cache.has(entries)) return cache.get(entries);
  const paths = new Map(),
    leaves = new Map();
  for (const { name, kind } of entries) {
    if (kind === "folder") continue;
    for (const [map, k] of [
      [paths, key(name)],
      [leaves, key(name.split("/").pop())],
    ]) {
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(name);
    }
  }
  const index = { paths, leaves };
  cache.set(entries, index);
  return index;
}

export function destination(raw, source, entries, style = "markdown") {
  let value = raw?.trim() || "";
  if (style !== "file") {
    value = value.split("#")[0];
    if (style === "markdown") {
      try {
        value = decodeURIComponent(value);
      } catch {
        return {};
      }
    }
  }
  if (!value || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(value) || /[\\\0]/.test(value))
    return {};
  const wiki = style === "wiki";
  const segments =
    style === "file" || value.startsWith("/")
      ? []
      : source.split("/").slice(0, -1);
  for (const part of value.split("/")) {
    if (part === "..") {
      if (!segments.length) return {};
      segments.pop();
    } else if (part && part !== ".") {
      if (part.startsWith(".")) return {};
      segments.push(part);
    }
  }
  const local = segments.join("/");
  if (!local) return {};
  const { paths, leaves } = lookup(entries);
  const suffixes = wiki
    ? ["", ".md", ".markdown", ".sboard", ".excalidraw", ".ipynb", ".tex"]
    : [""];
  const choose = (names) =>
    names.length === 1 ? { name: names[0] } : { choices: names };
  if (wiki && !value.includes("/")) {
    for (const ext of suffixes) {
      const matches = leaves.get(key(value + ext));
      if (matches) return choose(matches);
    }
  }
  for (const ext of suffixes) {
    for (const name of [local, value]) {
      const matches = paths.get(key(name + ext));
      if (matches) return choose(matches);
    }
  }
  const missing =
    wiki &&
    !/\.(?:md|markdown)$/i.test(local) &&
    !/\.[a-z0-9]{1,9}$/i.test(local)
      ? local + ".md"
      : local;
  return /\.(md|markdown)$/i.test(missing) ? { missing } : {};
}

export function resolveHref(href, source, entries) {
  const prefix = /^\.\/__(?:embed|wiki)__\//.exec(href || "");
  if (!prefix) return destination(href, source, entries);
  try {
    return destination(
      decodeURIComponent(href.slice(prefix[0].length)),
      source,
      entries,
      "wiki",
    );
  } catch {
    return {};
  }
}

export function relativeUrl(target, source) {
  const base = source.split("/").slice(0, -1),
    parts = target.split("/");
  while (base.length && base[0] === parts[0]) {
    base.shift();
    parts.shift();
  }
  return "../".repeat(base.length) + parts.map(encodeURIComponent).join("/");
}
