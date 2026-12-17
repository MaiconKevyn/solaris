const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const installer = import("../scripts/install-mac.mjs");

async function fixture(t) {
  const { install } = await installer;
  const root = fs.mkdtempSync(join(tmpdir(), "solaris-install-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = join(root, "Solaris.app");
  const source = join(root, "release", "Solaris.app");
  const work = join(root, ".solaris-install.noindex");
  const previous = join(work, "previous");
  for (const [dir, version] of [[target, "1.0.9"], [source, "1.0.10"]]) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(join(dir, "version"), version);
  }
  const inspect = dir => fs.readFileSync(join(dir, "version"), "utf8");
  const events = [];
  const ops = {
    inspect,
    verify: (dir, version) => assert.equal(inspect(dir), version),
    compare: (a, b) => assert.equal(inspect(a), inspect(b)),
    copy: (a, b) => fs.cpSync(a, b, { recursive: true }),
    quit: dir => events.push("quit " + inspect(dir)),
    smokeTest: () => assert.equal(inspect(previous), "1.0.9"),
    launch: dir => events.push("open " + inspect(dir)),
  };
  return { run: () => install(source, target, "1.0.10", ops),
    ops, events, target, source, previous, work, inspect };
}

test("instalação mantém a anterior até a reabertura e remove só os pacotes temporários", async t => {
  const f = await fixture(t);
  const file = join(f.source, "..", "notas.md");
  fs.writeFileSync(file, "manter");
  f.ops.launch = dir => {
    assert.equal(f.inspect(dir), "1.0.10");
    assert.equal(f.inspect(f.previous), "1.0.9");
    assert.ok(fs.existsSync(f.source));
  };
  await f.run();
  assert.equal(f.inspect(f.target), "1.0.10");
  assert.equal(fs.existsSync(f.work), false);
  assert.equal(fs.existsSync(f.source), false);
  assert.equal(fs.readFileSync(file, "utf8"), "manter");
});

for (const failure of ["compare", "smokeTest", "launch"]) {
  test(`falha em ${failure} restaura e reabre a versão funcional`, async t => {
    const f = await fixture(t);
    const original = f.ops[failure];
    f.ops[failure] = (...args) => {
      if (f.inspect(f.target) === "1.0.10") throw new Error("falha simulada");
      return original(...args);
    };
    await assert.rejects(f.run(), /falha simulada/);
    assert.equal(f.inspect(f.target), "1.0.9");
    assert.equal(f.events.at(-1), "open 1.0.9");
    assert.equal(f.inspect(f.source), "1.0.10");
    assert.equal(fs.existsSync(f.work), false);
  });
}

test("fechamento cancelado ou pacote mais antigo deixa a instalação intacta", async t => {
  const f = await fixture(t);
  f.ops.quit = () => { throw new Error("cancelado"); };
  await assert.rejects(f.run(), /cancelado/);
  assert.equal(f.inspect(f.target), "1.0.9");
  fs.writeFileSync(join(f.target, "version"), "1.0.11");
  await assert.rejects(f.run(), /mais recente/);
  assert.equal(f.inspect(f.target), "1.0.11");
});

test("se não puder fechar a nova versão, preserva a cópia para recuperação", async t => {
  const f = await fixture(t);
  f.ops.launch = () => { throw new Error("falha"); };
  f.ops.quit = dir => {
    if (f.inspect(dir) === "1.0.10") throw new Error("pendente");
  };
  await assert.rejects(f.run(), /pendente/);
  await assert.rejects(f.run(), { code: "EEXIST" });
  assert.equal(f.inspect(f.previous), "1.0.9");
});
