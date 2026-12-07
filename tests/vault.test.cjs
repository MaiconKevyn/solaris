const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { Vault } = require("../desktop/vault.cjs");

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "solaris-vault-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return new Vault(root);
}
test("listas aninhadas, desenhos e criação exclusiva", async (t) => {
  const v = await fixture(t);
  await v.create("Notas", "folder");
  await v.create("Notas/A.md", "note");
  await v.create("Mapa.excalidraw", "drawing");
  assert.equal(
    JSON.parse((await v.read("Mapa.excalidraw")).content).type,
    "excalidraw",
  );
  assert.deepEqual(
    (await v.list()).map((e) => e.kind),
    ["folder", "note", "drawing"],
  );
  await assert.rejects(v.create("Notas/A.md", "note"), { code: "EEXIST" });
});
test("edições concorrentes preservam os dois textos", async (t) => {
  const v = await fixture(t);
  await v.create("A.md", "note");
  const { revision } = await v.read("A.md");
  const [a, b] = await Promise.all([
    v.save("A.md", "primeiro", revision),
    v.save("A.md", "segundo", revision),
  ]);
  assert.equal(a.name, "A.md");
  assert.ok(b.conflict);
  assert.equal((await v.read("A.md")).content, "primeiro");
  assert.equal((await v.read(b.name)).content, "segundo");
});
test("exclusão externa preserva o rascunho sem recriar o original", async (t) => {
  const v = await fixture(t);
  await v.create("A.md", "note");
  const doc = await v.read("A.md");
  await fs.unlink(path.join(v.root, doc.name));
  const result = await v.save(doc.name, "alteração", doc.revision);
  assert.ok(result.conflict);
  assert.equal((await v.read(result.name)).content, "alteração");
  await assert.rejects(v.read(doc.name), { code: "ENOENT" });
});
test("limites do cofre e arquivos ocultos", async (t) => {
  const v = await fixture(t);
  await fs.symlink(os.tmpdir(), path.join(v.root, "atalho"));
  await fs.mkdir(path.join(v.root, ".obsidian"));
  await assert.rejects(v.create("../fora.md", "note"));
  await assert.rejects(v.create("atalho/fora.md", "note"));
  await assert.rejects(v.create(".obsidian/config.md", "note"));
  assert.deepEqual(await v.list(), []);
});
