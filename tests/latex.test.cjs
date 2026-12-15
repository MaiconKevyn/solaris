const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { Vault } = require("../desktop/vault.cjs");
const { History } = require("../desktop/history.cjs");
const { planMove, commitMove } = require("../desktop/moves.cjs");
const { compileLatex } = require("../desktop/latex.cjs");

test("LaTeX preserva fonte, histórico, busca e vínculos ao renomear", async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "solaris-latex-"));
  const root = path.join(base, "cofre");
  await fs.mkdir(root);
  const v = new Vault(root);
  v.history = new History(base, root);
  t.after(async () => {
    v.index.stop();
    await fs.rm(base, { recursive: true, force: true });
  });
  const name = await v.createUntitled("", "latex");
  assert.equal(name, "Sem título.tex");
  assert.equal((await v.list())[0].kind, "latex");
  await assert.rejects(v.create("Teste.md", "latex"));
  const original = await v.read(name);
  assert.match(original.content, /\\begin\{document\}/);
  const content = original.content.replace("Introdução", "Integração numérica");
  await v.save(name, content, original.revision);
  assert.equal((await v.searchContent("integração numérica"))[0].name, name);
  const history = await v.history.list(name);
  assert.equal(await v.history.read(name, history.versions[0].id), original.content);
  const board = await v.createUntitled("", "board");
  const doc = await v.read(board);
  await v.save(board, JSON.stringify({ nodes: [{ type: "latex", file: name }] }), doc.revision);
  const plan = await planMove(v, name, "Artigo.TeX");
  await commitMove(v, plan.id);
  assert.equal((await v.read("Artigo.TeX")).content, content);
  assert.equal(JSON.parse((await v.read(board)).content).nodes[0].file, "Artigo.TeX");
});

test("LaTeX recusa entradas inválidas antes de chamar o compilador", async () => {
  await assert.rejects(compileLatex(null), /4 MB/);
  await assert.rejects(compileLatex("á".repeat(2100000)), /4 MB/);
});
