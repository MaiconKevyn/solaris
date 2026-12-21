import assert from "node:assert/strict";
import path from "node:path";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  await c.write("Projetos/Ideia.md", "# Ideia");
  const p = await c.launch();
  await c.size(900, 640);
  await c.open("Projetos/Ideia.md");
  const plus = c.btn("Criar ou importar");
  const menu = p.getByRole("menu", { name: "Criar ou importar" });
  assert.equal(await p.locator(".tree-head button").count(), 1);
  await plus.click();
  await menu.getByText("Criar em Projetos").waitFor();
  assert.equal(await menu.getByRole("menuitem").count(), 12);
  await c.shot("create-menu");
  await plus.click();
  assert.equal(await menu.count(), 0);
  await c.btn("Adicionar aos favoritos").click();
  await c.size(780, 540);
  await plus.click();
  const bounds = await menu.boundingBox();
  assert.ok(bounds.y + bounds.height <= 540);
  await plus.click();
  assert.equal(await menu.count(), 0);
  await plus.press("Enter");
  await p.keyboard.press("ArrowDown");
  assert.equal(await p.locator(":focus").innerText(), "Novo Canvas");
  await p.keyboard.press("Escape");
  assert.equal(await menu.count(), 0);
  await c.fileAction("Nova nota Markdown (.md)");
  await p.locator(".editor").waitFor();
  assert.equal(await c.read("Projetos/Sem título.md"), "");
  await c.write("Exemplo.md", "# Importado", c.profile);
  await c.app.evaluate(({ dialog }, source) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [source] });
  }, path.join(c.profile, "Exemplo.md"));
  await c.fileAction("Importar arquivos…");
  await eventually(async () => assert.equal(await c.read("Projetos/Exemplo.md"), "# Importado"));
  for (const [index, [name, layout]] of [
    ["Novo Scroll (Páginas)", "pages"], ["Novo Board", "grid"], ["Novo Canvas", "canvas"],
  ].entries()) {
    await c.fileAction(name);
    const file = "Projetos/Sem título" + (index ? " " + (index + 1) : "") + ".sboard";
    await eventually(async () => assert.equal(JSON.parse(await c.read(file)).layout, layout));
    await p.locator(".board-root").waitFor();
    if (layout === "pages") await p.getByRole("button", { name: "Páginas", pressed: true }).waitFor();
  }
  console.log("OK · menu +, teclado, pasta, Markdown, importação e três layouts");
});

await withApp(async c => {
  await c.write("Ideia.md", "# Ideia");
  const p = await c.launch();
  await c.size(780, 540);
  const trigger = c.btn("Paleta de comandos (⌘P)");
  await trigger.click();
  const input = p.locator(".palette-input-row input");
  await input.press("ArrowUp");
  const last = p.getByRole("option").last();
  await eventually(async () => {
    assert.equal(await input.getAttribute("aria-activedescendant"), await last.getAttribute("id"));
    const list = await p.locator(".palette-list").boundingBox();
    const item = await last.boundingBox();
    assert.ok(item.y >= list.y && item.y + item.height <= list.y + list.height + 1);
  });
  await p.keyboard.press("Tab");
  assert.ok(await last.evaluate(el => el.matches(":focus")));
  await p.keyboard.press("Escape");
  assert.equal(await input.count(), 0);
  assert.ok(await trigger.evaluate(el => el.matches(":focus")));
  console.log("OK · paleta compacta, opção visível, Tab, Escape e retorno do foco");
});
