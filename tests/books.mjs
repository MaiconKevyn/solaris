import assert from "node:assert/strict";
import path from "node:path";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  await c.write("Projetos/App/Plano.md", "# Plano\n\nSolaris");
  await c.write("Projetos/Lista.md", "# Lista");
  await c.write("Ideias.md", "# Ideias\n\nSolaris");
  await c.write("Pessoal/Notas.md", "# Pessoal\n\nSolaris");
  await c.write("Diário.md", "# Diário");
  let page = await c.launch();
  const book = name => page.locator(".book-list").getByRole("button", { name, exact: true });
  const active = name => eventually(async () => assert.equal(await book(name).getAttribute("aria-pressed"), "true"));
  const tabs = async (...names) => eventually(async () => assert.deepEqual(
    await page.locator(".tab-trigger").evaluateAll(nodes => nodes.map(el => el.title)).then(list => list.sort()), names.sort()));
  const current = name => eventually(async () => assert.equal(
    await page.locator(".tab-item.active .tab-trigger").getAttribute("title"), name));
  const input = () => page.getByLabel("Nome do Book");
  await c.size(900, 640);
  await active("Geral");
  assert.equal(await page.evaluate(() => "choose" in window.solaris), false);
  await c.open("Pessoal/Notas.md");
  await c.btn("Adicionar aos favoritos").click();
  await c.open("Projetos/App/Plano.md");
  await c.btn("Novo Book").click();
  await input().fill(" geral ");
  assert.ok(await c.btn("Criar Book").isDisabled());
  await input().fill("Work");
  await c.btn("Verde").click();
  for (const name of ["Projetos", "Ideias.md"])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await c.shot("novo-book");
  await c.btn("Criar Book").click();
  await active("Work");
  await tabs("Projetos/App/Plano.md");
  assert.equal(await c.nav("Pessoal").count(), 0);
  assert.equal(await page.locator(".bookmark-entry").count(), 0);
  assert.equal(await book("Work").locator("svg").evaluate(el => getComputedStyle(el).color), "rgb(38, 155, 106)");
  await c.open("Ideias.md");
  await c.open("Projetos/App/Plano.md");
  await c.nav("Projetos/App").click();
  await c.shot("work");
  await c.btn("Conteúdo").click();
  await page.locator(".search input").fill("Solaris");
  await eventually(async () => assert.deepEqual((await page.locator(".search-hit-title span").allTextContents()).sort(),
    ["Ideias.md", "Projetos/App/Plano.md"]));
  await page.locator(".search input").fill("");
  await c.btn("Nome").click();
  await c.btn("Editar").click();
  await page.locator("textarea.editor").fill("# Projeto editado");
  await book("Geral").click();
  await active("Geral");
  assert.equal(await c.read("Projetos/App/Plano.md"), "# Projeto editado");
  await current("Pessoal/Notas.md");
  assert.equal(await page.locator(".bookmark-entry").count(), 1);
  assert.equal(await c.nav("Projetos").count(), 0);
  await c.nav("Diário.md").dragTo(book("Work"));
  await c.nav("Diário.md").waitFor({ state: "detached" });
  await page.keyboard.press("Meta+2");
  await active("Work");
  await current("Projetos/App/Plano.md");
  assert.equal(await c.nav("Projetos/App/Plano.md").count(), 0);
  await c.nav("Diário.md").waitFor();
  await c.nav("Projetos").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renomear / Mover…" }).click();
  await page.getByLabel("Novo nome", { exact: true }).fill("Produto");
  await c.btn("Renomear / Mover").click();
  await current("Produto/App/Plano.md");
  await c.btn("Novo Book").click();
  await input().fill("Personal");
  await input().press("Enter");
  await active("Personal");
  await tabs();
  assert.equal(await page.locator(".entry-row").count(), 0);
  await c.fileAction("Nova pasta");
  await page.getByRole("textbox", { name: "Nome", exact: true }).fill("Viagem");
  await c.btn("Criar").click();
  await c.nav("Viagem").waitFor();
  await c.write("Fotos/Origem.md", "# Origem", c.profile);
  await c.app.evaluate(({ dialog }, source) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] });
  }, path.join(c.profile, "Fotos"));
  await c.fileAction("Importar arquivos…");
  await c.nav("Fotos/Origem.md").waitFor();
  await c.fileAction("Nova nota Markdown (.md)");
  await page.locator(".editor").fill("# Personal");
  await c.btn("Editar Book").click();
  await input().fill("Pessoal");
  await page.getByLabel("Cor personalizada").fill("#663399");
  await page.getByRole("dialog").getByRole("button", { name: "Salvar", exact: true }).click();
  await active("Pessoal");
  await c.size(780, 540);
  await c.shot("pessoal");
  await book("Geral").click();
  await c.nav("Pessoal").dragTo(book("Pessoal"));
  await c.nav("Pessoal").waitFor({ state: "detached" });
  await tabs();
  await book("Pessoal").click();
  await current("Sem título.md");
  await tabs("Sem título.md", "Pessoal/Notas.md");
  await c.close();
  page = await c.launch();
  await active("Pessoal");
  await current("Sem título.md");
  assert.equal(await book("Pessoal").locator("svg").evaluate(el => getComputedStyle(el).color), "rgb(102, 51, 153)");
  assert.equal(await c.read("Sem título.md"), "# Personal");
  assert.equal(await c.read("Fotos/Origem.md"), "# Origem");
  await c.nav("Viagem").waitFor();
  await book("Work").click();
  await current("Produto/App/Plano.md");
  assert.equal(await c.nav("Viagem").count(), 0);
  await c.nav("Diário.md").waitFor();
  await c.btn("Editar Book").click();
  await c.btn("Remover Book").click();
  await c.btn("Remover Book").click();
  await active("Geral");
  await c.nav("Produto").waitFor();
  assert.equal(await c.read("Produto/App/Plano.md"), "# Projeto editado");
  assert.equal(await c.nav("Sem título.md").count(), 0);
  await c.nav("Diário.md").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Mover para Pessoal", exact: true }).click();
  await c.nav("Diário.md").waitFor({ state: "detached" });
  await c.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.send("solaris:command", "palette"));
  const palette = page.getByLabel("Pesquisar comandos ou arquivos");
  await palette.fill("Diário.md");
  assert.equal(await page.locator(".palette-item").count(), 0);
  await palette.fill("Book · Pessoal");
  await palette.press("Enter");
  await active("Pessoal");
  await c.nav("Diário.md").waitFor();
  assert.equal(await c.read("Diário.md"), "# Diário");
  console.log("OK · Books, cores, seleção em lote, busca, abas, edição, arraste, importação, sessão e remoção segura");
});

await withApp(async c => {
  await c.write("A/Hoje.md", "# Hoje");
  await c.write("B/Amanhã.md", "# Amanhã");
  for (let i = 0; i < 20; i++) {
    await Promise.all(Array.from({ length: 100 }, (_, j) => c.write("A/" + i + "/" + j + ".md", "Atlas")));
  }
  const p = await c.launch();
  await c.btn("Novo Book").click();
  await p.getByLabel("Nome do Book").fill("Outro");
  await p.getByRole("checkbox", { name: "B" }).check();
  await c.btn("Criar Book").click();
  await c.open("B/Amanhã.md");
  await c.app.evaluate(({ app }) => {
    const req = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/desktop/main.cjs");
    const proto = req("./vault.cjs").Vault.prototype;
    const originalList = proto.list;
    const originalSave = proto.save;
    globalThis.lists = 0;
    proto.list = function (...args) {
      globalThis.lists++;
      return originalList.apply(this, args);
    };
    proto.save = function (...args) {
      if (globalThis.denySave) throw Error("ENOSPC");
      return originalSave.apply(this, args);
    };
  });
  const times = await p.evaluate(async () => {
    const books = document.querySelectorAll(".book-tab");
    const samples = [];
    for (let i = 0; i < 12; i++) {
      const target = books[i % 2];
      const start = performance.now();
      target.click();
      do {
        await new Promise(resolve => requestAnimationFrame(resolve));
        if (performance.now() - start > 3000) throw Error("Book switch timed out");
      } while (target.getAttribute("aria-pressed") !== "true" || target.disabled);
      samples.push(Math.round(performance.now() - start));
    }
    return samples;
  });
  assert.equal(await c.app.evaluate(() => globalThis.lists), 0);
  console.log("OK · 2.002 notas, 12 trocas sem relistar arquivos, ms até o próximo frame", times);
  await c.btn("Editar").click();
  await c.app.evaluate(() => { globalThis.denySave = true; });
  await p.locator("textarea.editor").fill("salvar antes de trocar");
  await c.btn("Geral").click();
  await p.getByRole("alert").filter({ hasText: "ENOSPC" }).waitFor();
  assert.equal(await c.btn("Outro").getAttribute("aria-pressed"), "true");
  assert.equal(await p.locator("textarea.editor").inputValue(), "salvar antes de trocar");
  await c.app.evaluate(() => { globalThis.denySave = false; });
  await c.btn("Geral").click();
  await eventually(async () => assert.equal(await c.read("B/Amanhã.md"), "salvar antes de trocar"));
  console.log("OK · falha de gravação bloqueia troca sem perder o rascunho");
});
