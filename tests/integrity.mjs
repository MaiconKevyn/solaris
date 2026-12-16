import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async (c) => {
  const { write, read, open, btn, nav, profile, root } = c;
  const B = path.join(profile, "Caderno B"),
    C = path.join(profile, "C", "Meu caderno");
  for (const [dir, id] of [
    [root, "A"],
    [B, "B"],
    [C, "C"],
  ])
    await write("Indice.md", "# Projeto " + id, dir);
  let p = await c.launch();
  await btn("Adicionar aos favoritos").click();
  await btn("Aumentar zoom").click();
  p = await c.launchLegacy(B);
  assert.equal(await p.locator(".prose h1").innerText(), "Projeto B");
  await btn("Editar").click();
  await p.locator("textarea.editor").fill("# Projeto B editado");
  p = await c.launchLegacy(C);
  assert.equal(await p.locator(".prose h1").innerText(), "Projeto C");
  assert.equal(await p.locator(".bookmarks-block").count(), 0);
  assert.equal(await btn("Redefinir zoom").innerText(), "100%");
  for (const [dir, id] of [
    [root, "A"],
    [B, "B editado"],
    [C, "C"],
  ])
    assert.equal(await read("Indice.md", dir), "# Projeto " + id);
  p = await c.launchLegacy(root);
  assert.equal(await btn("Redefinir zoom").innerText(), "115%");
  assert.equal(await p.locator(".bookmarks-block").count(), 1);
  console.log("03 · pastas legadas A/B/C, favoritos, zoom e edição isolados");
  const raw = JSON.stringify({
    nodes: [
      {
        type: "link",
        url: "https://example.com",
        x: 30,
        y: 20,
        width: 220,
        height: 140,
        id: "a",
      },
      {
        type: "group",
        label: "Ensaio",
        x: 350,
        y: 10,
        width: 250,
        height: 150,
        id: "b",
      },
    ],
    edges: [{ fromNode: "a", toNode: "b", fromSide: "right" }],
  });
  await write("Legado.canvas", raw);
  await write("Legado.sboard", '{"nodes":[],"edges":[]}');
  await write("Arquivo.md", "# Descartável");
  await write("Teste/Filho.md", "# Filho");
  await write("Notas/Rascunho.md", "# Rascunho");
  await write("Pagina.html", "<h1>HTML</h1>");
  await c.fileAction("Atualizar arquivos");
  await open("Legado.canvas");
  await btn("Criar cópia .sboard").click();
  await btn("Cancelar").click();
  assert.equal(await read("Legado.canvas"), raw);
  await assert.rejects(
    p.evaluate(async () => {
      const api = window.solaris,
        { id } = await api.current(),
        doc = await api.read(id, "Legado.canvas");
      return api.save(id, doc.name, "{}", doc.revision);
    }),
    /somente leitura/,
  );
  await btn("Criar cópia .sboard").click();
  assert.match(await p.locator("dialog").innerText(), /Grupos.*conexões/s);
  await btn("Criar cópia").click();
  await p.locator(".board-box").first().waitFor();
  assert.equal(
    JSON.parse(await read("Legado 2.sboard")).nodes[0].text,
    "https://example.com",
  );
  assert.equal(await read("Legado.sboard"), '{"nodes":[],"edges":[]}');
  await open("Pagina.html");
  assert.ok(
    !(await p.locator("select option").allTextContents()).includes(
      "Legado.canvas",
    ),
  );
  await btn("Fixar no Quadro").click();
  await p.locator(".board-root").waitFor();
  assert.equal(await read("Legado.canvas"), raw);
  console.log(
    "02 · leitura, bloqueio de escrita, cancelar, copiar, fixar e preservar Canvas",
  );
  await c.app.evaluate(({ shell }) => {
    shell.trashItem = async () => {
      throw Error("Falha de teste");
    };
  });
  await open("Arquivo.md");
  for (const name of ["Arquivo.md", "Teste"]) {
    if (await p.locator(".notice").count())
      await btn("Dispensar aviso").first().click();
    await nav(name).click({ button: "right" });
    await p.getByRole("menuitem", { name: "Mover para Lixeira" }).click();
    await btn("Tentar novamente").waitFor();
    assert.doesNotMatch(
      await p.locator("main").innerText(),
      /Movido para a Lixeira/,
    );
    await btn("Tentar novamente").click();
    await p.locator(".create-menu-button:enabled").waitFor();
    assert.equal(await read("Arquivo.md"), "# Descartável");
    assert.equal(await read("Teste/Filho.md"), "# Filho");
    assert.equal(await nav(name).count(), 1);
    assert.equal(
      await p.locator(".tab-item.active .tab-trigger").getAttribute("title"),
      "Arquivo.md",
    );
  }
  // Use a local stand-in for the native Trash destination in this isolated profile.
  await c.app.evaluate(
    ({ shell }, dir) => {
      shell.trashItem = async (name) =>
        process.getBuiltinModule("fs/promises").rename(name, dir);
    },
    path.join(profile, "Lixeira"),
  );
  await btn("Tentar novamente").click();
  await p
    .getByRole("alert")
    .filter({ hasText: "Movido para a Lixeira" })
    .waitFor();
  assert.equal(await read("Lixeira/Filho.md", profile), "# Filho");
  assert.equal(await nav("Teste").count(), 0);
  console.log(
    "01 · falha em arquivo e pasta, repetição e sucesso da Lixeira simulada",
  );
  await open("Notas/Rascunho.md");
  await nav("Notas").click();
  await open("Indice.md");
  await btn("Editar").click();
  await p.locator("textarea.editor").fill("# Retomar");
  await p.locator("textarea.editor").press("ArrowLeft");
  const tabs = await p.locator(".tab-trigger").count();
  await c.close();
  await fs.unlink(path.join(root, "Arquivo.md"));
  const q = await c.launch();
  assert.equal(await q.locator(".tab-trigger").count(), tabs - 1);
  assert.equal(await q.locator("textarea.editor").inputValue(), "# Retomar");
  await eventually(async () =>
    assert.equal(
      await q.locator("textarea.editor").evaluate((el) => el.selectionStart),
      8,
    ),
  );
  assert.equal(await nav("Notas/Rascunho.md").count(), 0);
  await btn("Configurações").click();
  await q.getByLabel("Retomar abas dos Books ao abrir").uncheck();
  await btn("Fechar").click();
  await c.close();
  const r = await c.launch();
  assert.equal(await r.locator(".tab-trigger").count(), 1);
  console.log(
    "15 · sessão, cursor, pasta recolhida, arquivo removido e preferência",
  );
});
