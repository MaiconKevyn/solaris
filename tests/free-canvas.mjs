import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async (c) => {
  const file = "Energia/Previsão solar.sboard";
  await c.write(
    file,
    JSON.stringify({
      layout: "canvas",
      nodes: [
        {
          id: "idea",
          type: "markdown",
          title: "Hipóteses",
          text: "- [ ] Separar dias nublados\n- [ ] Testar defasagem de 1 h",
          x: 230,
          y: 165,
          width: 360,
          height: 235,
        },
        {
          id: "postit",
          type: "sticky",
          title: "Post-it",
          backgroundColor: "#fff0aa",
          text: "E nos dias de chuva?",
          x: 730,
          y: 350,
          width: 230,
          height: 170,
        },
      ],
      edges: [],
    }),
  );
  const p = await c.launch();
  await c.size(1380, 850);
  await p.locator(".canvas-rail").waitFor();
  const rail = p.locator(".canvas-rail");
  const controls = rail.getByRole("button");
  assert.equal(await controls.count(), 5);
  const note = p.locator('[data-node-id="idea"]');
  const paper = p.locator('[data-node-id="postit"]');
  const boardColor = locator => locator.locator('svg[data-file-kind="board"]')
    .evaluate(el => getComputedStyle(el).stroke);
  const purple = await boardColor(c.nav(file));
  const activeTab = p.locator(".tab-item.active");
  assert.equal(await boardColor(activeTab),
    await activeTab.locator(".tab-trigger").evaluate(el => getComputedStyle(el).color));
  await c.btn("Alternar barra lateral").click();
  const toolbar = p.locator(".canvas-format");
  const saved = async () => JSON.parse(await c.read(file));
  await c.btn("Conectar boxes").click();
  await note.click();
  await paper.click();
  await eventually(async () => assert.equal((await saved()).edges.length, 1));
  await note.getByRole("checkbox").first().click();
  await eventually(async () => assert.ok((await saved()).nodes[0].text.startsWith("- [x]")));
  await toolbar.waitFor();
  const before = await note.boundingBox();
  const actionRect = await toolbar.boundingBox();
  assert.ok(actionRect.y + actionRect.height < before.y);
  await c.shot("canvas-format");
  await note.locator(".box-md-preview").dblclick();
  const editor = note.locator(".box-textarea");
  await editor.evaluate((el) => el.setSelectionRange(6, 13));
  await toolbar.getByTitle("Negrito").click();
  assert.match(await editor.inputValue(), /\*\*Separar\*\*/);
  await note.getByTitle("Visualizar box").click();
  await note.locator("strong").filter({ hasText: "Separar" }).waitFor();
  await p.mouse.move(2, 2);
  assert.deepEqual(await note.boundingBox(), before);
  assert.equal(await note.locator(".box-head-actions").evaluate((el) => getComputedStyle(el).opacity), "0");
  await c.btn("Mão").click();
  assert.equal(await toolbar.count(), 0);
  await c.btn("Anotar").click();
  await p.locator(".board-world-ink.tool-pen").waitFor();
  await c.btn("Apagar anotações").click();
  await p.locator(".board-world-ink.tool-eraser").waitFor();
  await c.btn("Selecionar").click();
  await c.btn("Visualização e abas").click();
  assert.equal(await boardColor(p.locator('#canvas-views > button[aria-current="true"]')), purple);
  await c.btn("Grade Bento").click();
  await p.locator(".board-bento").waitFor();
  assert.equal(await rail.count(), 0);
  await c.btn("Canvas Livre").click();
  await rail.waitFor();
  const viewport = p.locator(".board-viewport");
  const edge = (await viewport.boundingBox()).x;
  const title = await note.locator(".box-title-input").boundingBox();
  await p.mouse.move(title.x + 40, title.y + title.height / 2);
  await p.mouse.down();
  await p.mouse.move(edge + 4, title.y + title.height / 2, { steps: 10 });
  await p.mouse.up();
  await eventually(async () => {
    assert.equal((await note.boundingBox()).x, edge);
    assert.equal((await saved()).nodes.find(n => n.id === "idea").x, 0);
  });
  for (const [w, h] of [
    [780, 540],
    [1120, 720],
    [1480, 850],
  ]) {
    await c.size(w, h);
    const dock = await p.locator(".board-dock").boundingBox();
    const tools = await rail.boundingBox();
    assert.ok(tools.width > tools.height && tools.y >= dock.y && tools.y + tools.height <= dock.y + dock.height);
    assert.ok(dock.y > (await viewport.boundingBox()).y + (await viewport.boundingBox()).height / 2);
    for (const el of await p
      .locator(".canvas-rail button, .board-dock > button, .scale-slot[data-board=true] button")
      .all()) {
      assert.ok(
        await el.evaluate((b) => {
          const r = b.getBoundingClientRect();
          return (
            r.width > 0 && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
          );
        }),
        String(await el.getAttribute("title")),
      );
    }
  }
  console.log(
    "OK · ferramentas flutuantes, formatação e tarefas, conexões, troca de layout e três tamanhos",
  );
});
