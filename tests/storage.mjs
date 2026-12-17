import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import { withApp } from "./app-fixture.mjs";

await withApp(async c => {
  const drive = path.join(c.profile, "iCloud Drive");
  await c.write("Agenda.md", "# Original");
  await c.write(".solaris/snippets/custom.css", "/* custom */");
  let p = await c.launch();
  await c.size(780, 540);
  const current = () => p.evaluate(() => window.solaris.current());
  const initial = await current();
  const settings = async () => {
    await c.btn("Configurações").click();
    await p.getByRole("tab", { name: "Armazenamento" }).click();
    assert.ok(await p.locator("dialog").evaluate(d => d.scrollWidth <= d.clientWidth));
  };
  const change = async cloud => {
    await Promise.all([
      p.waitForEvent("load"),
      c.btn(cloud ? "Copiar e usar no iCloud Drive" : "Copiar e usar neste Mac").click(),
    ]);
    await p.locator(".create-menu-button:enabled").waitFor();
    const next = await current();
    assert.equal(next.storageKey, initial.storageKey);
    assert.equal(next.storage, cloud ? "icloud" : "local");
    assert.notEqual(next.id, initial.id);
    await p.locator('.book-list [aria-pressed="true"]').getByText("Teste").waitFor();
    await p.locator(".bookmark-entry").waitFor();
    assert.ok(await p.evaluate(async () => {
      const api = window.solaris;
      return (await api.historyList((await api.current()).id, "Agenda.md")).versions.length;
    }));
  };
  await c.open("Agenda.md");
  await c.btn("Novo Book").click();
  await p.getByLabel("Nome do Book").fill("Teste");
  await p.getByRole("checkbox", { name: "Agenda.md" }).check();
  await c.btn("Criar Book").click();
  await c.btn("Adicionar aos favoritos").click();
  await c.btn("Editar").click();
  await p.locator("textarea.editor").fill("# Salvo");
  await settings();
  await c.shot("local");
  await c.btn("Copiar e usar no iCloud Drive").click();
  await p.getByRole("alert").filter({ hasText: "Ative o iCloud Drive" }).waitFor();
  assert.equal((await current()).id, initial.id);
  await fs.mkdir(drive);
  await change(true);
  const cloud = path.join(drive, "Solaris");
  assert.equal(await c.read("Agenda.md", cloud), "# Salvo");
  assert.equal(await c.read(".solaris/snippets/custom.css", cloud), "/* custom */");
  const [snapshot] = (await fs.readdir(path.join(cloud, ".solaris"))).filter(n => n.startsWith("settings-"));
  const saved = JSON.parse(await c.read(".solaris/" + snapshot, cloud));
  assert.equal(saved.library.books[1].name, "Teste");
  assert.deepEqual(saved.bookmarks, ["Agenda.md"]);
  await c.close();
  p = await c.launch();
  assert.equal((await current()).storage, "icloud");
  await c.open("Agenda.md");
  if (await c.btn("Editar").isVisible()) await c.btn("Editar").click();
  await p.locator("textarea.editor").fill("# iCloud");
  await settings();
  await c.shot("cloud");
  await change(false);
  assert.equal(await c.read("Agenda.md", cloud), "# iCloud");
  assert.equal(await c.read("Agenda.md"), "# Salvo");
  const config = JSON.parse(await c.read("vault.json", c.profile));
  assert.equal(await c.read("Agenda.md", config.root), "# iCloud");
  console.log("Storage · isolated drive, unavailable provider, round trip, restart, Books, bookmarks, history and edits");
});
