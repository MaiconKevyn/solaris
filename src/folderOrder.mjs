import { parent } from "../desktop/entries.mjs";
export { parent, insertFile } from "../desktop/entries.mjs";

// The vault lists folders first, in depth-first order. Sort only siblings,
// keeping each subtree together and unranked entries in their original order.
export function orderTree(entries, ranks) {
  if (!Object.keys(ranks).length) return entries;
  const children = new Map();
  for (const entry of entries) {
    const dir = parent(entry.name);
    if (!children.has(dir)) children.set(dir, []);
    children.get(dir).push(entry);
  }
  const rank = ({ kind, name }) =>
    kind === "folder" && Object.hasOwn(ranks, name) ? ranks[name] : Number.MAX_SAFE_INTEGER;
  const result = [];
  function visit(dir) {
    const siblings = children.get(dir);
    if (!siblings) return;
    siblings.sort((a, b) => rank(a) - rank(b));
    for (const entry of siblings) {
      result.push(entry);
      if (entry.kind === "folder") visit(entry.name);
    }
  }
  visit("");
  return result;
}

export function reorderFolders(tree, ranks, source, target, position) {
  const dir = parent(source);
  const siblings = tree
    .filter((entry) => entry.kind === "folder" && parent(entry.name) === dir)
    .map((entry) => entry.name);
  const from = siblings.indexOf(source);
  if (from < 0 || source === target || !siblings.includes(target)) return ranks;
  siblings.splice(from, 1);
  const to = siblings.indexOf(target) + (position === "after" ? 1 : 0);
  if (from === to) return ranks;
  siblings.splice(to, 0, source);
  return { ...ranks, ...Object.fromEntries(siblings.map((path, i) => [path, i])) };
}

// Renaming keeps the folder's slot. Moving to a new parent keeps only
// the internal ordering of the subtree. Removing it drops all its ranks.
export function relocateFolderOrder(ranks, from, to) {
  const keepSlot = to && parent(from) === parent(to);
  const next = [];
  let changed = false;
  for (const [path, rank] of Object.entries(ranks)) {
    if (path !== from && !path.startsWith(from + "/")) {
      next.push([path, rank]);
      continue;
    }
    changed = true;
    if (to && (path !== from || keepSlot)) next.push([to + path.slice(from.length), rank]);
  }
  return changed ? Object.fromEntries(next) : ranks;
}
