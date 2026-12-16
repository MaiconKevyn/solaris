const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { Vault } = require("../desktop/vault.cjs");
const { documentSession, saveDelay } = require("../src/document.js");
const { createLru } = require("../src/renderCache.js");
const { insertFile } = require("../desktop/entries.mjs");

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "solaris-perf-unit-"));
  const vault = new Vault(root);
  t.after(async () => {
    vault.index.stop();
    await vault.index.serial;
    await fs.rm(root, { recursive: true, force: true });
  });
  return vault;
}

test("Uma gravação em andamento não confirma a edição seguinte", async () => {
  const pending = [], writes = [], states = [];
  const draft = documentSession((...args) => {
    writes.push(args);
    return new Promise(resolve => pending.push(resolve));
  }, state => states.push(state));
  draft.open({ name: "A.ipynb", revision: "a", content: "one" });
  let serializations = 0;
  for (const value of ["two", "three"]) draft.change(() => { serializations++; return value; });
  assert.equal(serializations, 0);
  const first = draft.flush();
  assert.equal(draft.flush(), first);
  assert.equal(serializations, 1);
  draft.change(() => "four");
  assert.throws(() => draft.open(null), /pendentes/);
  pending.shift()({ name: "A.ipynb", revision: "b" });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(writes, [["A.ipynb", "three", "a"], ["A.ipynb", "four", "b"]]);
  assert.equal(states.includes("Salvo no Mac"), false);
  pending.shift()({ name: "A.ipynb", revision: "c" });
  await first;
  assert.equal(draft.dirty(), false);
  assert.equal(draft.current().revision, "c");
  assert.equal(draft.materialize(), "four");
  assert.equal(states.at(-1), "Salvo no Mac");
});

test("Falha de gravação preserva o rascunho e repetir usa a revisão correta", async () => {
  let fail = true;
  const conflicts = [];
  const draft = documentSession(async (name, content, base) => {
    if (fail) throw Error("ENOSPC");
    assert.deepEqual([name, content, base], ["A.md", "final", "a"]);
    return { conflict: true, name: "cópia.md", revision: "b" };
  }, () => {}, name => conflicts.push(name));
  draft.open({ name: "A.md", content: "origem", revision: "a" });
  draft.change("teste");
  await assert.rejects(draft.flush(), /ENOSPC/);
  assert.equal(draft.dirty(), true);
  assert.equal(draft.materialize(), "teste");
  draft.change("final");
  fail = false;
  await draft.flush();
  assert.deepEqual(conflicts, ["cópia.md"]);
  assert.equal(draft.current().name, "cópia.md");
  assert.equal(draft.dirty(), false);
});

test("Digitação contínua grava em até dois segundos e respeita o tamanho", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const writes = [];
  const draft = documentSession(async (name, content) => {
    writes.push(content);
    return { name, revision: "saved" };
  }, () => {});
  assert.equal(saveDelay("p.md", "x".repeat(32768)), 350);
  assert.equal(saveDelay("p.sboard", () => "{}"), 600);
  draft.open({ name: "p.md", content: "" });
  for (let n = 1; n <= 20; n++) {
    draft.change("x".repeat(n));
    t.mock.timers.tick(100);
  }
  assert.deepEqual(writes, ["x".repeat(20)]);
  await draft.flush();
  draft.change("new");
  t.mock.timers.tick(199);
  assert.equal(writes.length, 1);
  t.mock.timers.tick(1);
  await draft.flush();
  assert.equal(writes.at(-1), "new");
});

test("Cache respeita o orçamento global e o acesso mais recente", () => {
  const cache = createLru(3, 10, (_, text) => text.length);
  cache.set("a", "12345");
  cache.set("b", "12345");
  cache.get("a");
  cache.set("c", "1234");
  assert.equal(cache.get("b"), undefined);
  cache.set("a", "1");
  assert.equal(cache.stats().bytes, 5);
  cache.set("a", "012345678910");
  assert.equal(cache.get("a"), undefined);
  cache.clearPrefix("c");
  assert.equal(cache.stats().bytes, 0);
});

test("Criação e índice atualizam só o arquivo afetado e mantêm a ordem", async t => {
  const v = await fixture(t);
  for (const folder of ["A", "A/B", "Z"]) await v.create(folder, "folder");
  for (const file of ["A/B/Z.md", "A/Uma.md", "A/ABC.md", "Z/ABC.md", "Fim.md"])
    await v.create(file, "note");
  const list = await v.list();
  await v.index.sync(list);
  let scans = 0;
  const originalList = v.list.bind(v);
  v.list = async (...args) => { scans++; return originalList(...args); };
  const doc = await v.createDocument("A", "note");
  assert.equal(doc.content, "");
  assert.equal(doc.kind, "note");
  await v.index.sync();
  const updated = insertFile(list, doc, "pt-BR");
  assert.deepEqual(v.index.entries, updated);
  assert.deepEqual(insertFile(updated, doc, "pt-BR"), updated);
  assert.equal(scans, 0);
  assert.deepEqual(updated, await originalList());
  assert.deepEqual(await v.openDocument(doc.name), doc);
  assert.equal((await v.openDocument(doc.name, doc.revision)).unchanged, true);
  await fs.writeFile(path.join(v.root, doc.name), "[[Fim]]");
  assert.equal((await v.openDocument(doc.name, doc.revision)).content, "[[Fim]]");
  await v.index.sync(await v.list(), true);
  assert.equal((await v.backlinks("Fim.md"))[0].name, doc.name);
  assert.equal(v.index.parser.processed, 1);
  assert.ok(v.index.parser.worker);
  assert.equal(v.index.parser.requests.size, 0);
  await assert.rejects(v.openDocument("../escape.md"));
  await assert.rejects(v.openDocument("A"));
});

test("O worker isola erros, ignora saídas e descarta trabalho de cofres fechados", async t => {
  const v = await fixture(t);
  const doc = await v.createDocument("", "notebook");
  const book = JSON.parse(doc.content);
  book.cells[0].source = "solar";
  book.cells[0].outputs = [{ text: "invisível" }];
  await v.save(doc.name, JSON.stringify(book), doc.revision);
  await fs.writeFile(path.join(v.root, "quebrado.ipynb"), "{");
  await v.index.sync();
  assert.equal(v.index.parser.processed, 2);
  assert.equal((await v.searchContent("solar")).length, 1);
  assert.equal((await v.searchContent("invisível")).length, 0);
  const pending = v.index.parser.parse({ kind: "notebook" }, JSON.stringify(book));
  v.index.stop();
  await assert.rejects(pending, /stopped/);
  assert.equal(v.index.files.size, 0);
});

test("Índice local é privado, revalidado por arquivo e reconstruível após corrupção", async t => {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "solaris-index-test-"));
  const root = path.join(profile, "vault");
  await fs.mkdir(root);
  const owners = [];
  const open = dir => {
    const v = new Vault(dir, profile);
    owners.push(v);
    return v;
  };
  t.after(async () => {
    for (const v of owners) {
      v.index.stop();
      await v.index.persisted;
    }
    await fs.rm(profile, { recursive: true, force: true });
  });
  const initial = open(root);
  await initial.create("Fonte.md", "note");
  await initial.index.sync();
  assert.equal(initial.index.large, false);
  await assert.rejects(fs.stat(initial.index.snapshot.file), { code: "ENOENT" });
  initial.index.stop();
  for (let group = 0; group < 10; group++) {
    await Promise.all(Array.from({ length: 100 }, (_, n) =>
      fs.writeFile(path.join(root, group + "-" + n + ".md"), "origem")));
  }
  await fs.writeFile(path.join(root, "0-2.md"), "[[Fonte]]");
  const v = open(root);
  await v.index.sync();
  await v.index.persist();
  const snapshot = v.index.snapshot.file;
  assert.equal((await fs.stat(snapshot)).mode & 0o077, 0);
  assert.ok(!snapshot.startsWith(root + "/"));
  assert.equal(open(profile).index.snapshot, undefined);
  const second = path.join(profile, "other");
  await fs.mkdir(second);
  assert.notEqual(open(second).index.snapshot.file, snapshot);
  v.index.stop();
  await fs.writeFile(path.join(root, "0-0.md"), "trocas");
  await fs.unlink(path.join(root, "0-1.md"));
  await fs.rename(path.join(root, "0-2.md"), path.join(root, "Mudou.md"));
  const next = open(root);
  await next.index.sync();
  assert.equal(next.index.reused, 998);
  assert.equal((await next.searchContent("trocas"))[0].name, "0-0.md");
  assert.equal((await next.backlinks("Fonte.md"))[0].name, "Mudou.md");
  assert.equal(next.index.files.has("0-1.md"), false);
  next.index.stop();
  await fs.writeFile(snapshot, "invalid");
  const clean = open(root);
  await clean.index.sync();
  assert.equal(clean.index.reused, 0);
  assert.equal((await clean.searchContent("trocas"))[0].name, "0-0.md");
  assert.equal((await clean.backlinks("Fonte.md"))[0].name, "Mudou.md");
  await fs.writeFile(path.join(root, "0-0.md"), "outras");
  await clean.index.sync(await clean.list(), true);
  assert.equal((await clean.searchContent("outras"))[0].name, "0-0.md");
});
