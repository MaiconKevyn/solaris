const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { newNotebook, newCell, parseNotebook, sourceText } = require("../desktop/notebook.mjs");
const { Vault } = require("../desktop/vault.cjs");
const { History } = require("../desktop/history.cjs");
const { planMove, commitMove } = require("../desktop/moves.cjs");

async function fixture(t) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "nb-test-"));
  const root = path.join(profile, "vault");
  await fs.mkdir(root);
  const vault = new Vault(root);
  vault.history = new History(profile, root);
  t.after(async () => {
    vault.index.stop();
    await vault.index.serial;
    await fs.rm(profile, { recursive: true, force: true });
  });
  return vault;
}

test("v4 mantém linhas, metadados, anexos e saídas. IDs repetidos são reparados", () => {
  const book = newNotebook();
  const code = book.cells[0];
  code.source = ["a = 21\n", "a * 2"];
  code.metadata = { tags: ["qa"] };
  code.outputs = [
    {
      output_type: "display_data",
      metadata: {},
      data: { "text/plain": "42", "application/custom": { a: 1 } },
    },
  ];
  const markdown = {
    ...newCell("markdown"),
    id: code.id,
    attachments: { "test.png": { "image/png": "abcd" } },
  };
  book.cells.push(markdown, newCell("raw"));
  const actual = parseNotebook(JSON.stringify(book));
  assert.notEqual(actual.cells[1].id, code.id);
  actual.cells[1].id = code.id;
  assert.deepEqual(actual, book);
  assert.equal(sourceText(code.source), "a = 21\na * 2");
  for (const value of [
    "{oops",
    "null",
    '{"nbformat":3}',
    '{"nbformat":4,"cells":{}}',
    JSON.stringify({ ...book, cells: [{ ...code, outputs: [null] }] }),
  ])
    assert.equal(parseNotebook(value), null);
});

test("criação, cópia de exemplo, conflito e histórico de notebook no cofre", async (t) => {
  const vault = await fixture(t);
  await vault.create("Pasta", "folder");
  const name = await vault.createUntitled("Pasta", "notebook");
  assert.equal(name, "Pasta/Sem título.ipynb");
  assert.equal((await vault.list()).find((e) => e.name === name).kind, "notebook");
  const original = await vault.read(name);
  const book = parseNotebook(original.content);
  book.cells[0].source = "print(42)";
  await vault.save(name, JSON.stringify(book), original.revision);
  const { versions } = await vault.history.list(name);
  assert.equal(await vault.history.read(name, versions[0].id), original.content);
  const conflict = await vault.save(name, original.content, original.revision);
  assert.ok(conflict.conflict);
  assert.equal((await vault.read(conflict.name)).content, original.content);
  assert.equal((await vault.read(name)).content, JSON.stringify(book));
  const first = await vault.createUntitled("Pasta", "notebook", "example");
  const second = await vault.createUntitled("Pasta", "notebook", "example");
  assert.notEqual(first, second);
  const example = parseNotebook((await vault.read(first)).content);
  assert.equal(
    example.cells.flatMap((c) => c.outputs || []).filter((o) => o.data?.["image/png"]).length,
    2,
  );
  await assert.rejects(vault.create("Outra.md", "notebook"));
});

test("busca e atualização de links distinguem narrativa, código e resultados", async (t) => {
  const vault = await fixture(t);
  await vault.create("A.md", "note");
  const name = "Estudo.ipynb";
  const book = newNotebook();
  const code = book.cells[0];
  code.source = "print('[[A]] sintético')";
  code.outputs.push({ output_type: "stream", name: "stdout", text: "segredo-de-saida" });
  book.cells.push({ ...newCell("markdown"), source: ["# Título\n", "[[A]] e [texto](A.md)"] });
  await fs.writeFile(path.join(vault.root, name), JSON.stringify(book));
  await vault.index.sync(await vault.list());
  assert.equal((await vault.index.search("sintético"))[0].name, name);
  assert.equal((await vault.index.search("Título"))[0].line, 2);
  assert.equal((await vault.index.search("segredo-de-saida")).length, 0);
  assert.equal((await vault.index.backlinks("A.md"))[0].name, name);
  const plan = await planMove(vault, "A.md", "B.md");
  await commitMove(vault, plan.id, true);
  const result = parseNotebook((await vault.read(name)).content);
  assert.deepEqual(result.cells[0], code);
  assert.equal(result.cells[1].source, "# Título\n[[/B]] e [texto](B.md)");
});
