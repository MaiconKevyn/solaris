// Books partition the existing vault by top-level name. A directory and all
// its descendants always travel together, including files added in Finder.
export function initialLibrary(name = "Geral") {
  return { books: [{ id: "main", name, color: "#3785e9" }], active: "main", roots: {} };
}

export function normalizeLibrary(raw, fallbackName) {
  const ids = new Set();
  const books = [];
  if (Array.isArray(raw?.books)) {
    for (const item of raw.books) {
      if (!item || typeof item.id !== "string" || !item.id || ids.has(item.id) ||
          typeof item.name !== "string" || !item.name.trim() || !/^#[0-9a-f]{6}$/i.test(item.color)) continue;
      ids.add(item.id);
      books.push({ id: item.id, name: item.name.trim(), color: item.color });
    }
  }
  if (!books.length) return initialLibrary(fallbackName);
  const roots = Object.fromEntries(Object.entries(raw.roots || {}).filter(([name, id]) =>
    name && !name.includes("/") && ids.has(id) && id !== books[0].id));
  return { books, active: ids.has(raw.active) ? raw.active : books[0].id, roots };
}

export function readLibrary(key, fallbackName) {
  try {
    return normalizeLibrary(JSON.parse(localStorage.getItem("solaris:books:" + key)), fallbackName);
  } catch {
    return initialLibrary(fallbackName);
  }
}

export function ownerOf(library, path) {
  const end = path.indexOf("/");
  const root = end < 0 ? path : path.slice(0, end);
  return Object.hasOwn(library.roots, root) ? library.roots[root] : library.books[0].id;
}

// Rebuild only on membership or listing changes, never for a tab switch.
export function partitionEntries(books, roots, entries) {
  if (books.length === 1) return new Map([[books[0].id, entries]]);
  const groups = new Map(books.map(book => [book.id, []]));
  const library = { books, roots };
  for (const entry of entries) groups.get(ownerOf(library, entry.name)).push(entry);
  return groups;
}

export function bookEntries(library, entries) {
  return library.books.length === 1 ? entries :
    entries.filter(entry => ownerOf(library, entry.name) === library.active);
}

// Send only the roots that matter to the index, before applying its result limit.
export function searchScope({ books, active, roots }) {
  if (books.length === 1) return null;
  const exclude = active === books[0].id;
  return { exclude, names: Object.keys(roots).filter(name => exclude || roots[name] === active) };
}

export function assignRoots(library, paths, id = library.active) {
  if (!library.books.some(book => book.id === id)) return library;
  let roots;
  for (const path of paths) {
    if (!path || path.includes("/") || ownerOf(library, path) === id) continue;
    roots ??= Object.assign(Object.create(null), library.roots);
    if (id === library.books[0].id) delete roots[path];
    else roots[path] = id;
  }
  return roots ? { ...library, roots } : library;
}

export function relocateRoot(library, from, to) {
  const owner = ownerOf(library, from);
  const cleared = assignRoots(library, [from], library.books[0].id);
  return to ? assignRoots(cleared, [to], owner) : cleared;
}

export function removeBook(library, id) {
  const books = library.books.filter(book => book.id !== id);
  if (!books.length) return library;
  // The first remaining Book receives the removed Book's roots.
  return normalizeLibrary({ ...library, books });
}
