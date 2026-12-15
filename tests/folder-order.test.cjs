const test = require("node:test");
const assert = require("node:assert/strict");
const { orderTree, relocateFolderOrder, reorderFolders } = require("../src/folderOrder.mjs");

const listing = (...names) => names.map((name) => ({
  name, kind: name.endsWith(".md") ? "note" : "folder",
}));
const entries = listing("A", "A/X", "A/X/1.md", "A/Y", "A/2.md", "B", "C", "C/3.md", "Z.md");

test("manual folder order keeps subtrees intact and new folders ahead of files", () => {
  assert.equal(orderTree(entries, {}), entries);
  const nested = reorderFolders(entries, {}, "A/Y", "A/X", "before");
  const ranks = reorderFolders(orderTree(entries, nested), nested, "A", "B", "after");
  const tree = orderTree(entries, ranks);
  assert.deepEqual(tree, listing("B", "A", "A/Y", "A/X", "A/X/1.md", "A/2.md", "C", "C/3.md", "Z.md"));
  assert.equal(reorderFolders(tree, ranks, "A", "B", "after"), ranks);
  assert.equal(reorderFolders(tree, ranks, "A/X", "C", "after"), ranks);
  assert.equal(reorderFolders(tree, ranks, "A/2.md", "A/X", "after"), ranks);
  const refreshed = orderTree(listing("A", "AA", "C", "1.md", "2.md"), ranks);
  assert.deepEqual(refreshed, listing("A", "C", "AA", "1.md", "2.md"));
});

test("renames preserve rank, moves preserve child order, removal clears only that subtree", () => {
  const ranks = { A: 1, "A/X": 1, "A/Y": 0, AA: 0 };
  assert.deepEqual(relocateFolderOrder(ranks, "A", "B"), { B: 1, "B/X": 1, "B/Y": 0, AA: 0 });
  assert.deepEqual(relocateFolderOrder(ranks, "A", "AA/A"), { "AA/A/X": 1, "AA/A/Y": 0, AA: 0 });
  assert.deepEqual(relocateFolderOrder(ranks, "A"), { AA: 0 });
});
