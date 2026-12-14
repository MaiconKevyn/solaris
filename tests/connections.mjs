import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async (c) => {
  await c.write("Projetos/Ideias.md", "# Ideias");
  let p = await c.launch();
  await c.size(1400, 850);
  const create = async (name) => {
    await c.nav("Projetos").click({ button: "right" });
    await c.shot("menu");
    await p.getByRole("menuitem", { name, exact: true }).click();
  };
  await create("Novo Canvas");
  await p.locator(".canvas-nav").waitFor();
  assert.equal(JSON.parse(await c.read("Projetos/Sem título.sboard")).layout, "canvas");
  await c.btn("Alternar barra lateral").click();
  await create("Novo Board");
  await p.getByRole("button", { name: "Grade Bento", pressed: true }).waitFor();
  const file = "Projetos/Sem título 2.sboard";
  const saved = async () => JSON.parse(await c.read(file));
  assert.equal((await saved()).layout, "grid");
  const box = (i) => p.locator(".board-box").nth(i);
  for (const note of ["Ler o artigo", "Revisar as conclusões"]) {
    await p.locator(".board-dock").getByTitle("Post-it").click();
    await p.locator(".selected .sticky-text").fill(note);
  }
  const drag = async (el, x, y) => {
    const rect = await el.boundingBox();
    await p.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await p.mouse.down();
    await p.mouse.move(x, y, { steps: 12 });
    await p.mouse.up();
  };
  const port = async (i, side) => {
    await box(i).hover();
    return box(i).locator('.connection-port[data-side="' + side + '"]');
  };
  const target = await box(1).boundingBox();
  await drag(await port(0, "right"), target.x + 60, target.y + 100);
  const line = () => p.locator(".board-edge-line").first();
  const path = () => line().getAttribute("d");
  const midpoint = () =>
    line().evaluate((el) => {
      const { x, y } = el.getPointAtLength(el.getTotalLength() / 2).matrixTransform(el.getScreenCTM());
      return { x, y };
    });
  await line().waitFor({ state: "attached" });
  assert.match(await path(), / C /);
  await drag(await port(1, "left"), (await box(0).boundingBox()).x + 60, target.y + 100);
  assert.equal(await p.locator(".board-edge-line").count(), 1);
  const mid = await midpoint();
  await p.mouse.click(mid.x, mid.y);
  const dialog = p.locator(".connection-popup");
  await dialog.getByLabel("Texto da conexão").fill("Depois");
  await dialog.getByLabel("Traçado").selectOption("straight");
  assert.match(await path(), / L /);
  await dialog.getByLabel("Traçado").selectOption("orthogonal");
  await dialog.getByLabel("Direção").selectOption("both");
  await dialog.getByLabel("Espessura").selectOption("3");
  await dialog.getByLabel("Cor da conexão").fill("#218265");
  await dialog.getByLabel("Tracejada").check();
  await c.shot("editar");
  await p.keyboard.press("Escape");
  await eventually(async () => assert.equal((await saved()).edges[0]?.dashed, true));
  const edge = (await saved()).edges[0];
  assert.deepEqual(
    [edge.shape, edge.direction, edge.width, edge.label, edge.color, edge.fromSide],
    ["orthogonal", "both", 3, "Depois", "#218265", "right"],
  );
  await c.size(900, 800);
  await eventually(async () => assert.notEqual((await midpoint()).y, mid.y));
  await c.shot("bento");
  await c.size(1400, 850);
  await c.btn("Canvas Livre").click();
  await p.locator(".board-canvas-inner").waitFor();
  // The SVG follows the box during a move and after resizing, including at non-default zoom.
  const lineEnd = () =>
    line().evaluate((el) => {
      const pt = el.getPointAtLength(el.getTotalLength()).matrixTransform(el.getScreenCTM());
      return [pt.x, pt.y];
    });
  const aligned = async () => {
    const [x, y] = await lineEnd(),
      b = await box(1).boundingBox();
    assert.ok(Math.abs(x - b.x) < 2 && Math.abs(y - (b.y + b.height / 2)) < 2);
  };
  await aligned();
  const head = await box(1).locator(".board-box-head").boundingBox();
  await p.mouse.move(head.x + 9, head.y + 15);
  await p.mouse.down();
  await p.mouse.move(head.x + 175, head.y + 100, { steps: 8 });
  await p.mouse.up();
  assert.ok((await box(1).boundingBox()).x > head.x + 100);
  await eventually(aligned);
  const grip = box(1).locator('[data-direction="se"]');
  const corner = await grip.boundingBox();
  const before = await box(1).boundingBox();
  await drag(grip, corner.x + 30, corner.y + 45);
  assert.ok((await box(1).boundingBox()).height > before.height);
  await p.keyboard.press("Meta+-");
  await eventually(async () => assert.ok((await box(1).boundingBox()).width < before.width));
  await eventually(aligned);
  await c.shot("canvas");
  await p.keyboard.press("Meta+0");
  const vp = await p.locator(".board-viewport").boundingBox();
  await drag(await port(0, "bottom"), vp.x + 300, vp.y + 450);
  await dialog.waitFor();
  await c.shot("novo-conectado");
  await dialog.getByRole("button", { name: "Post-it" }).click();
  await box(2).waitFor();
  assert.equal(await p.locator(".board-edge-line").count(), 2);
  await c.btn("Desfazer no board").click();
  assert.equal(await p.locator(".board-edge-line").count(), 1);
  assert.equal(await p.locator(".board-box").count(), 2);
  await c.btn("Páginas").click();
  await p.locator(".board-page-sheet").first().waitFor();
  await p.locator(".board-edge-label").filter({ hasText: "Depois" }).waitFor();
  await c.btn("Grade Bento").click();
  await p.locator(".board-bento").waitFor();
  await c.close();
  p = await c.launch();
  await p.locator(".board-bento").waitFor();
  assert.deepEqual((await saved()).edges, [edge]);
  await p.locator(".board-edge-label").click();
  await p.getByTitle("Excluir conexão").click();
  await eventually(async () => assert.equal((await saved()).edges.length, 0));
  await c.btn("Conectar boxes").click();
  await box(0).click();
  await box(1).click();
  await eventually(async () => assert.equal((await saved()).edges.length, 1));
  console.log(
    "OK — criação na pasta, conexão, estilos, layout, criação vinculada, desfazer, persistência e exclusão",
  );
});
