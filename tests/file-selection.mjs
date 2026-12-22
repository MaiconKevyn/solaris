import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

// Keep the test files available for byte and retry checks outside the vault.
async function captureTrash(c) {
  await c.app.evaluate(({ shell }, { root, profile }) => {
    const fs = process.getBuiltinModule("fs/promises");
    const path = process.getBuiltinModule("path");
    globalThis.trashed = [];
    shell.trashItem = async source => {
      const name = path.relative(await fs.realpath(root), source);
      if (name.startsWith("..") || !name) throw Error("outside temporary vault");
      globalThis.trashed.push(name);
      if (name === globalThis.refuseTrash) throw Error("simulated failure");
      const dest = path.join(profile, "Lixeira", name);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.rename(source, dest);
    };
  }, { root: c.root, profile: c.profile });
  return () => c.app.evaluate(() => globalThis.trashed);
}

await withApp(async c => {
  for (const name of ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"])
    await c.write(name + ".md", "# " + name);
  await c.write("Pasta/Filho.md", "# Filho");
  const page = await c.launch();
  const requests = await captureTrash(c);
  const selected = () => page.locator("nav .entry[aria-pressed=true]").evaluateAll(rows => rows.map(el => el.title));
  const add = name => c.nav(name).click({ modifiers: ["Meta"] });
  const waitRemoved = async name => {
    await c.nav(name).waitFor({ state: "detached" });
    await page.locator(".create-menu-button:enabled").waitFor();
  };
  await c.open("A.md");
  await add("C.md");
  await add("E.md");
  await add("C.md");
  assert.deepEqual(await selected(), ["A.md", "E.md"]);
  assert.equal(await page.locator(".tab-item.active .tab-trigger").getAttribute("title"), "A.md");
  await c.shot("selecao");
  await page.keyboard.press("Meta+Backspace");
  await waitRemoved("A.md");
  await waitRemoved("E.md");
  assert.deepEqual(await requests(), ["A.md", "E.md"]);
  await c.open("B.md");
  await page.keyboard.press("Delete");
  await waitRemoved("B.md");
  await c.nav("C.md").click();
  await page.keyboard.press("Backspace");
  await waitRemoved("C.md");
  await c.open("D.md");
  await page.keyboard.press("Meta+Delete");
  await waitRemoved("D.md");

  await c.open("F.md");
  await c.nav("H.md").click({ modifiers: ["Shift"] });
  assert.deepEqual(await selected(), ["F.md", "G.md", "H.md"]);
  await c.app.evaluate(() => { globalThis.refuseTrash = "G.md"; });
  await c.btn("Mover seleção para a Lixeira").click();
  await c.btn("Tentar novamente").waitFor();
  await waitRemoved("F.md");
  assert.deepEqual(await selected(), ["G.md"]);
  assert.equal(await c.read("G.md"), "# G");
  await c.app.evaluate(() => { globalThis.refuseTrash = null; });
  await c.btn("Tentar novamente").click();
  await waitRemoved("G.md");
  assert.deepEqual((await requests()).slice(-4), ["F.md", "G.md", "H.md", "G.md"]);

  await c.open("Pasta/Filho.md");
  await add("Pasta");
  await add("I.md");
  await c.nav("I.md").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mover para Lixeira" }).click();
  await waitRemoved("Pasta");
  assert.deepEqual((await requests()).slice(-2), ["Pasta", "I.md"]);
  assert.equal(await c.read("Lixeira/Pasta/Filho.md", c.profile), "# Filho");
  await c.open("J.md");
  await page.keyboard.press("Meta+a");
  assert.deepEqual(await selected(), ["J.md", "K.md"]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Delete");
  assert.deepEqual(await selected(), []);
  await c.btn("Editar").click();
  const editor = page.locator("textarea.editor");
  await editor.fill("texto");
  await editor.press("Backspace");
  assert.equal(await editor.inputValue(), "text");
  await c.open("J.md");
  const search = page.locator(".search input");
  await search.fill("Outra");
  await search.press("Meta+Backspace");
  await search.fill("");
  await c.open("J.md");
  await c.nav("J.md").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renomear / Mover…" }).click();
  await page.getByLabel("Novo nome", { exact: true }).press("Backspace");
  await page.keyboard.press("Escape");
  assert.ok(!(await requests()).includes("J.md"));
  assert.equal(await c.read("J.md"), "text");
  assert.equal(await c.read("K.md"), "# K");
  console.log("OK · seleção, Delete, ⌘ Delete, Lixeira, falha parcial, repetição, pastas e edição protegida");
});

await withApp(async c => {
  const note = "[[Grupo/Filho.md]] e [nota](Solta.md)";
  await c.write("Grupo/Filho.md", "# Filho");
  await c.write("Solta.md", "# Solta");
  await c.write("Destino/Índice.md", "# Índice");
  await c.write("Links.md", note);
  await c.write("X.md", "# X");
  await c.write("Y.md", "# Y");
  const page = await c.launch();
  const add = name => c.nav(name).click({ modifiers: ["Meta"] });
  await c.open("Grupo/Filho.md");
  await add("Grupo");
  await add("Solta.md");
  await c.btn("Mover para pasta…").click();
  const folder = page.getByRole("dialog").getByRole("combobox");
  assert.deepEqual(await folder.locator("option").allTextContents(), ["Geral", "Destino"]);
  await folder.selectOption("Destino");
  await c.btn("Mover").click();
  await c.btn("Mover e atualizar links").click();
  await c.btn("Desfazer mudança").waitFor();
  const active = page.locator(".tab-item.active .tab-trigger");
  assert.equal(await active.getAttribute("title"), "Destino/Grupo/Filho.md");
  assert.equal(await c.read("Links.md"), "[[/Destino/Grupo/Filho.md]] e [nota](Destino/Solta.md)");
  await c.btn("Desfazer mudança").click();
  await c.nav("Solta.md").waitFor();
  assert.equal(await c.read("Links.md"), note);
  assert.equal(await active.getAttribute("title"), "Grupo/Filho.md");
  await c.open("X.md");
  await add("Y.md");
  await c.nav("Y.md").dragTo(c.nav("Destino"));
  await c.nav("Destino/X.md").waitFor();
  await c.nav("Destino/Y.md").waitFor();
  await c.open("Destino/X.md");
  await add("Destino/Y.md");
  await c.nav("Destino/Y.md").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mover para pasta…" }).click();
  await c.btn("Mover").click();
  await eventually(async () => assert.equal(await c.read("X.md"), "# X"));
  assert.equal(await c.read("Y.md"), "# Y");
  console.log("OK · mover seleção com pasta, links, abas, desfazer, arraste e retorno à raiz");
});

await withApp(async c => {
  await c.write("Fora.md", "# Fora");
  for (const name of ["Estudo A.md", "Estudo B.md", "Destino/Estudo B.md"])
    await c.write(name, "# " + name);
  const page = await c.launch();
  const requests = await captureTrash(c);
  await c.open("Estudo A.md");
  await c.nav("Estudo B.md").click({ modifiers: ["Meta"] });
  await c.btn("Mover para pasta…").click();
  await page.getByRole("dialog").getByRole("combobox").selectOption("Destino");
  await c.btn("Mover").click();
  await page.getByRole("dialog").getByText(/já está em uso/).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await c.read("Destino/Estudo B.md"), "# Destino/Estudo B.md");
  assert.equal(await c.read("Estudo A.md"), "# Estudo A.md");
  for (const action of ["Adicionar aos favoritos", "Remover dos favoritos", "Duplicar"]) {
    await c.nav("Estudo A.md").click({ button: "right" });
    await page.getByRole("menuitem", { name: action, exact: true }).click();
    if (action !== "Duplicar") assert.equal(await page.locator(".bookmark-entry").count(), action === "Adicionar aos favoritos" ? 2 : 0);
  }
  await c.nav("Estudo A (cópia).md").waitFor();
  await c.nav("Estudo B (cópia).md").waitFor();
  await page.locator(".search input").fill("(cópia)");
  await c.open("Estudo A (cópia).md");
  await page.keyboard.press("Meta+a");
  await page.keyboard.press("Delete");
  await c.nav("Estudo B (cópia).md").waitFor({ state: "detached" });
  assert.deepEqual(await requests(), ["Estudo A (cópia).md", "Estudo B (cópia).md"]);
  assert.equal(await c.read("Fora.md"), "# Fora");
  console.log("OK · conflito sem sobrescrita, favoritos, duplicação e ⌘ A restrito aos resultados visíveis");
});
