import assert from "node:assert/strict";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { eventually, withApp } from "./app-fixture.mjs";

// Patch only the disposable Electron process. No production delays, fault
// switches or privileged test-only APIs are exposed to the renderer.
await withApp(async c => {
  for (const name of ["A", "B", "C"]) await c.write(name + ".md", "# " + name);
  const p = await c.launch();
  const heading = p.locator(".paper h1");
  const editor = p.locator("textarea.editor");
  const active = p.locator(".tab-item.active .tab-trigger");
  const parsed = await c.app.evaluate(async ({ app }) => {
    const req = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/desktop/main.cjs");
    const { IndexParser } = req("./index-parser.cjs");
    const parser = new IndexParser(() => { throw Error("Worker unavailable"); });
    const { Vault } = req("./vault.cjs");
    const { save, openDocument } = Vault.prototype;
    Vault.prototype.openDocument = async function (name, ...args) {
      if (name === "B.md") {
        globalThis.readingB = true;
        await new Promise(resolve => setTimeout(resolve, 260));
      }
      return openDocument.call(this, name, ...args);
    };
    Vault.prototype.save = async function (...args) {
      if (globalThis.failWrite) throw Error("ENOSPC");
      if (globalThis.slowWrite) {
        globalThis.writing = true;
        await new Promise(resolve => setTimeout(resolve, 300));
        globalThis.slowWrite = false;
      }
      return save.apply(this, args);
    };
    try {
      return (await parser.parse({ kind: "note" }, "[[Test]]")).refs[0].raw;
    } finally {
      parser.stop();
    }
  });
  assert.equal(parsed, "Test");
  await p.evaluate(() => {
    window.seen = [];
    new MutationObserver(() => {
      const title = document.querySelector(".tab-item.active .tab-trigger")?.title;
      const text = document.querySelector(".paper h1")?.textContent;
      if (title && text && window.seen.at(-1)?.[0] !== title) window.seen.push([title, text]);
    }).observe(document.querySelector(".app"), { subtree: true, childList: true, characterData: true });
  });
  await c.nav("B.md").click();
  await eventually(async () => assert.ok(await c.app.evaluate(() => globalThis.readingB)));
  await c.nav("C.md").click();
  await eventually(async () => assert.equal(await heading.innerText(), "C"));
  assert.deepEqual(await p.evaluate(() => window.seen.filter(([name]) => name !== "A.md")), [["C.md", "C"]]);
  await c.btn("Voltar no histórico").click();
  await eventually(async () => assert.equal(await heading.innerText(), "A"));
  await c.btn("Avançar no histórico").click();
  await eventually(async () => assert.equal(await heading.innerText(), "C"));
  await c.write("A.md", "# Externa");
  await c.open("A.md");
  assert.equal(await heading.innerText(), "Externa");
  await c.btn("Editar").click();
  await c.app.evaluate(() => { globalThis.slowWrite = true; });
  await editor.fill("local");
  await c.app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.send("solaris:command", "save");
  });
  await eventually(async () => assert.ok(await c.app.evaluate(() => globalThis.writing)));
  await p.keyboard.insertText(" alterado");
  await editor.evaluate(el => el.setSelectionRange(2, 5, "backward"));
  await c.open("C.md");
  assert.equal(await c.read("A.md"), "local alterado");
  await c.open("A.md");
  await eventually(async () => assert.deepEqual(
    await editor.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection]),
    [2, 5, "backward"],
  ));
  await c.app.evaluate(() => { globalThis.failWrite = true; });
  await editor.fill("recuperável");
  await c.nav("B.md").click();
  await p.getByText(/ENOSPC/).first().waitFor();
  assert.equal(await active.getAttribute("title"), "A.md");
  assert.equal(await editor.inputValue(), "recuperável");
  assert.equal(await c.read("A.md"), "local alterado");
  await c.app.evaluate(() => { globalThis.failWrite = false; });
  await editor.press("End");
  await p.keyboard.insertText("!");
  const final = await editor.inputValue();
  assert.ok(final.includes("!"));
  await c.close();
  assert.equal(await c.read("A.md"), final);
  assert.equal(await c.read("B.md"), "# B");
  assert.equal(await c.read("C.md"), "# C");
  await unlink(path.join(c.root, "A.md"));
  const restored = await c.launch();
  assert.equal(await restored.locator(".paper h1").innerText(), "C");
  assert.equal(await restored.locator('.tab-trigger[title="A.md"]').count(), 0);
  await restored.getByText(/movido ou excluído no Finder/).waitFor();
  console.log("OK · worker, navegação concorrente, histórico, revisão externa, seleção, erro e fechamento");
});

// A queued close or Book switch must use the latest committed tab list.
await withApp(async c => {
  await c.write("A.md", "# Primeiro");
  await c.write("B.md", "# Segundo");
  await c.write("Outro/B.md", "# Outro Book");
  const p = await c.launch();
  await c.btn("Novo Book").click();
  await p.getByLabel("Nome do Book").fill("Work");
  await p.getByRole("checkbox", { name: "Outro", exact: true }).check();
  await c.btn("Criar Book").click();
  await c.open("Outro/B.md");
  await c.btn("Geral").click();
  await c.open("A.md");
  await c.app.evaluate(({ app }) => {
    const req = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/desktop/main.cjs");
    const { Vault } = req("./vault.cjs");
    const read = Vault.prototype.openDocument;
    Vault.prototype.openDocument = async function (file, ...args) {
      if (file === "B.md") {
        globalThis.started = true;
        await new Promise(resolve => setTimeout(resolve, 400));
      }
      return read.call(this, file, ...args);
    };
  });
  const start = async () => {
    await c.app.evaluate(() => { globalThis.started = false; });
    await c.nav("B.md").click();
    await eventually(async () => assert.ok(await c.app.evaluate(() => globalThis.started)));
  };
  await start();
  await c.btn("Fechar aba A.md").click();
  await eventually(async () => {
    assert.equal(await p.locator(".tab-item").count(), 1);
    assert.equal(await p.locator(".paper h1").innerText(), "Segundo");
  });
  await c.open("A.md");
  await start();
  await c.btn("Work").click();
  await eventually(async () => assert.equal(await p.locator(".paper h1").innerText(), "Outro Book"));
  assert.equal(await p.locator(".tab-item").count(), 1);
  assert.equal(await c.read("B.md"), "# Segundo");
  assert.equal(await c.read("Outro/B.md"), "# Outro Book");
  console.log("OK · fechar aba e trocar de Book com leitura pendente");
});

await withApp(async c => {
  await c.write("Pasta/Anterior.md", "# Anterior");
  await c.write("Outra/Sem título.md", "# Outra");
  const p = await c.launch();
  await c.open("Pasta/Anterior.md");
  await c.nav("Pasta").click();
  await c.write("Pasta/Sem título.md", "# Finder");
  await c.fileAction("Nova nota Markdown (.md)");
  const created = "Pasta/Sem título 2.md";
  await eventually(async () => assert.equal(
    await p.locator(".tab-item.active .tab-trigger").getAttribute("title"), created));
  await p.keyboard.insertText("primeira");
  await c.nav(created).waitFor();
  await p.locator(".search input").fill("Anterior");
  await c.fileAction("Nova nota Markdown (.md)");
  const third = "Pasta/Sem título 3.md";
  await c.nav(third).waitFor();
  assert.equal(await p.locator(".search input").inputValue(), "");
  assert.equal(await c.read(created), "primeira");
  await p.keyboard.insertText("continua");
  await c.app.evaluate(({ app }) => {
    const req = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/desktop/main.cjs");
    req("./vault.cjs").Vault.prototype.createDocument = async () => { throw Error("EACCES"); };
  });
  await c.fileAction("Nova nota Markdown (.md)");
  await p.getByText(/EACCES/).first().waitFor();
  assert.equal(await p.locator(".tab-item.active .tab-trigger").getAttribute("title"), third);
  assert.equal(await p.locator("textarea.editor").inputValue(), "continua");
  await c.fileAction("Atualizar arquivos");
  await c.nav("Pasta/Sem título.md").waitFor();
  for (const name of [created, third, "Pasta/Sem título.md", "Outra/Sem título.md"])
    assert.equal(await c.nav(name).count(), 1);
  assert.equal(await c.read("Pasta/Sem título.md"), "# Finder");
  assert.equal(await c.read("Outra/Sem título.md"), "# Outra");
  assert.equal(await c.read(third), "continua");
  console.log("OK · pasta recolhida, filtro, nomes concorrentes, primeira tecla e acesso negado");
});
