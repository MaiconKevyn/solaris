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
