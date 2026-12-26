const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fromMarkdown } = require("mdast-util-from-markdown");
const { changeColumnCount, groupNoteColumns, insertColumns, replaceColumnText, resizeNoteBlock } = require("../src/noteColumns.mjs");

function blocks(source) {
  // Model the raw root comments handed to the rehype plugin without handling
  // the contents of fenced code, lists or quotes as layout instructions.
  const tree = fromMarkdown(source);
  for (const n of tree.children) if (n.type === "html") n.type = "raw";
  groupNoteColumns(tree, p => ({ source, start: p.start.offset, end: p.end.offset }), {});
  return tree.children.filter(n => n.tagName === "solaris-columns").map(n => n.data.block);
}

function apply({ source, start, end, text }) {
  return source.slice(0, start) + text + source.slice(end);
}

test("wrap whole sections, keep neighboring Markdown and restore the original note", () => {
  for (const newline of ["\n", "\r\n"]) {
    const sections = ["## A\n\n**um** 🎉", "## B\n\n- [ ] dois", "## C\n\n![foto](a.jpg)"].map(s => s.replaceAll("\n", newline));
    const source = ["Início", ...sections, "Fim"].join(newline + newline);
    const patch = insertColumns(source, { start: source.indexOf("## A") + 1, end: source.indexOf(".jpg") }, 3, "az-08");
    const [block] = blocks(apply(patch));
    assert.deepEqual(block.cells.map(c => c.text), sections);
    assert.equal(block.size.id, "az-08");
    const [changed] = blocks(apply(resizeNoteBlock(block, { ...block.size, height: 455, width: 88, widths: [20, 45, 35] })));
    assert.deepEqual(changed.size, { id: "az-08", height: 455, width: 88, widths: [20, 45, 35] });
    const [pair] = blocks(apply(changeColumnCount(changed, 2)));
    assert.equal(pair.cells[1].text, sections.slice(1).join(newline + newline));
    assert.equal(apply(changeColumnCount(pair, 1)), source);
  }
});

test("inline edits replace only the chosen cell, preserving identical siblings, line endings and whitespace", () => {
  for (const newline of ["\n", "\r\n"]) {
    const source = ["Antes", "<!-- solaris:columns 20 45 35 w=91 h=437 id=a -->", "Igual",
      "<!-- solaris:column -->", "Igual", "<!-- solaris:column -->", "Igual", "<!-- /solaris:columns -->", "Fim"].join(newline.repeat(2));
    const [block] = blocks(source);
    for (const value of ["", "\n  texto  \n", "## Dia\n\n- [ ] ✈️\n\n~~~\nA\n~~~"]) {
      const next = replaceColumnText(block, 1, value);
      const [changed] = blocks(next);
      assert.deepEqual(changed.cells.map(c => c.text), ["Igual", value.replaceAll("\n", newline), "Igual"]);
      assert.equal(replaceColumnText(changed, 1, "Igual"), source);
    }
  }
});

test("slash command and empty columns have editable insertion points", () => {
  const source = "# Título\n\n/colunas\n\nFim";
  const range = { start: source.indexOf("/"), end: source.indexOf("\n\nFim"), command: true };
  const patch = insertColumns(source, range, 2, "x");
  const [block] = blocks(apply(patch));
  assert.equal(block.cells[0].start, patch.start + patch.caret);
  assert.deepEqual(block.cells.map(c => c.text), ["", ""]);
  assert.equal(blocks(apply(changeColumnCount(block, 3)))[0].cells.length, 3);
  assert.equal(insertColumns(block.source, { start: block.cells[1].start, end: block.cells[1].start }, 2, "y"), undefined);
  assert.equal(insertColumns(block.source, { start: 0, end: block.source.length }, 2, "y"), undefined);
});

test("one list or table stays intact and inline slash commands cannot replace code", () => {
  for (const source of ["- [ ] item\n- foobar", "| a | b |\n|---|---|\n| 1 | 2 |", "~~~md\n/colunas\n~~~"]) {
    const patch = insertColumns(source, { start: 3, end: source.length - 2 }, 2, "a");
    assert.deepEqual(blocks(apply(patch))[0].cells.map(c => c.text), [source, ""]);
  }
  const source = "~~~md\n/colunas\n~~~";
  assert.equal(insertColumns(source, { start: 6, end: 14, command: true }, 2, "a"), undefined);
});

test("invalid markers and literal examples stay ordinary Markdown, duplicate ids keep separate positions", () => {
  const valid = "<!-- solaris:columns 60 40 id=a -->\n\nA\n\n<!-- solaris:column -->\n\nB\n\n<!-- /solaris:columns -->";
  const bad = [valid.replace("60 40", "99 1"), valid.replace("60 40", "60 41"), valid.replace("id=a", "h=9999"),
    valid.replace("id=a", "w=500"), valid.replace("60 40", "30 30 40"), valid.replace("A", valid),
    valid.slice(0, -6), "~~~md\n" + valid + "\n~~~", valid.split("\n").map(s => "> " + s).join("\n")];
  for (const s of bad) assert.equal(blocks(s).length, 0, s);
  const [first, second] = blocks(valid + "\n\n" + valid);
  assert.notEqual(first.key, second.key);
});
