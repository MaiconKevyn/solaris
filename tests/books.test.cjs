const { test } = require("node:test");
const assert = require("node:assert/strict");
const { assignRoots, bookEntries, normalizeLibrary, ownerOf, relocateRoot, removeBook, searchScope } = require("../src/books.mjs");
const { SearchIndex } = require("../desktop/search-index.cjs");

const library = normalizeLibrary({
  books: [{ id: "a", name: "Work", color: "#113355" }, { id: "b", name: "Other", color: "#554422" }],
  active: "b",
  roots: { Project: "b", "File.md": "b" },
});

test("Books inherit ownership by whole root, including unusual folder names", () => {
  const next = assignRoots(library, ["__proto__", "constructor", "Work/Child"]);
  const list = ["Project", "Project/Child", "Project 2", "File.md", "Work/Child", "__proto__/a", "constructor"].map(name => ({ name }));
  assert.deepEqual(bookEntries(normalizeLibrary(JSON.parse(JSON.stringify(next))), list).map(e => e.name),
    ["Project", "Project/Child", "File.md", "__proto__/a", "constructor"]);
  assert.equal(ownerOf(library, "New"), "a");
  assert.equal(ownerOf(assignRoots(next, ["Project"], "a"), "Project/Child"), "a");
});

test("rename, nest, extract, trash and remove Books without orphaning items", () => {
  const renamed = relocateRoot(library, "Project", "Client");
  assert.equal(ownerOf(renamed, "Client/First"), "b");
  assert.equal(ownerOf(renamed, "Project"), "a");
  const nested = relocateRoot(renamed, "File.md", "Client/File.md");
  assert.equal(ownerOf(nested, "File.md"), "a");
  const extracted = relocateRoot(nested, "Client/File.md", "Other.md");
  assert.equal(ownerOf(extracted, "Other.md"), "b");
  assert.equal(ownerOf(relocateRoot(extracted, "Other.md"), "Other.md"), "a");
  const merged = removeBook(library, "b");
  assert.equal(merged.active, "a");
  assert.deepEqual(merged.roots, {});
  assert.equal(ownerOf(removeBook(library, "a"), "New"), "b");
  assert.equal(removeBook(merged, "a"), merged);
  assert.deepEqual(normalizeLibrary({ books: [null], roots: { Project: "b" } }).roots, {});
});

test("the index filters Books before paginating", async () => {
  const entries = Array.from({ length: 100 }, (_, i) => ({ name: "Elsewhere/" + i }));
  entries.push({ name: "Project/Last.md" });
  const index = { version: 0, entries, sync: async () => {},
    files: new Map(entries.map(e => [e.name, { lower: "match", text: "match" }])) };
  const results = await SearchIndex.prototype.search.call(index, "match", 60, searchScope(library));
  assert.deepEqual(results.map(e => e.name), ["Project/Last.md"]);
  assert.equal((await SearchIndex.prototype.search.call(index, "match", 120, searchScope({ ...library, active: "a" }))).length, 100);
});
