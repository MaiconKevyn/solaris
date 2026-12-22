export const parent = (path) => path?.substring(0, path.lastIndexOf("/")) || "";

// A selected directory carries its descendants, including collapsed rows.
export function selectedAncestor(paths, name) {
  for (let current = name; current; current = parent(current)) {
    if (paths.has(current)) return current;
  }
  return null;
}

export function selectionRoots(names) {
  const paths = new Set(names);
  return [...paths].filter(name => !selectedAncestor(paths, parent(name)));
}

// Insert into the flat, depth-first list produced by Vault.list. Custom folder
// ranks are applied later by orderTree, so sibling files keep the vault order.
export function insertFile(entries, { name, kind }, language) {
  const folder = parent(name);
  const prefix = folder ? folder + "/" : "";
  const start = folder ? entries.findIndex(e => e.name === folder) + 1 : 0;
  if (folder && !start) return null;
  const leaf = name.slice(prefix.length);
  let i = start;
  for (; i < entries.length; i++) {
    const current = entries[i];
    if (!current.name.startsWith(prefix)) break;
    if (current.name === name)
      return entries.map(e => e === current ? { name, kind } : e);
    if (current.kind === "folder" || parent(current.name) !== folder) continue;
    if (current.name.slice(prefix.length).localeCompare(leaf, language) > 0) break;
  }
  return [...entries.slice(0, i), { name, kind }, ...entries.slice(i)];
}
