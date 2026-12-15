import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const file = "Quadro.sboard";
  const base = { x: -1280, y: -820, width: 490, height: 495, angle: 0,
    strokeColor: "#333", backgroundColor: "#eee", strokeWidth: 2, strokeStyle: "solid",
    fillStyle: "solid", roughness: 0, opacity: 100, groupIds: [], seed: 1, version: 1 };
  const scene = { elements: [
    { ...base, id: "rect", type: "rectangle" },
    { ...base, id: "zero", type: "arrow", x: 0, y: 0, width: 0, height: 0, points: [[0,0],[0,0]] },
  ] };
  const node = { id: "view", type: "excalidraw", title: "Teste", scene, x: 80, y: 80, width: 477, height: 392 };
  await c.write(file, JSON.stringify({ layout: "canvas", nodes: [node], edges: [] }));
  const p = await c.launch();
  await c.size(1400, 900);
  const box = p.locator(".board-box");
  const surface = box.locator(".drawing-viewport");
  const svg = surface.locator("svg").first();
  await svg.waitFor();
  const bounds = await surface.boundingBox();
  const shape = await svg.locator('[data-scene-type="rectangle"]').first().boundingBox();
  assert.ok(shape.height > bounds.height * 0.95 && shape.height <= bounds.height);
  assert.ok(Math.abs(shape.x + shape.width / 2 - bounds.x - bounds.width / 2) < 2);
  await box.locator(".board-box-head").hover();
  await c.btn("Enquadrar desenho").click();
  const controls = box.locator(".drawing-view-controls");
  await controls.getByLabel("Aumentar zoom").click();
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.wheel(0, -30);
  await eventually(async () => assert.ok(parseInt(await controls.innerText()) > 120));
  await p.mouse.down();
  await p.mouse.move(x + 40, y - 24, { steps: 8 });
  await p.mouse.up();
  await controls.getByLabel("Concluir edição").click();
  const saved = async () => JSON.parse(await c.read(file)).nodes[0];
  await eventually(async () => {
    const n = await saved();
    assert.ok(n.drawingView.zoom > 1.2);
    assert.ok(Math.abs(n.drawingView.x * bounds.width - 40) < 1);
    assert.ok(Math.abs(n.drawingView.y * bounds.height + 24) < 1);
    assert.deepEqual(n.scene, scene);
    assert.deepEqual(await surface.boundingBox(), bounds);
  });
  const transform = await svg.evaluate(el => getComputedStyle(el).transform);
  await c.close();
  const reopened = await c.launch();
  const restored = reopened.locator(".excalidraw-svg-host > svg");
  await restored.waitFor();
  assert.equal(await restored.evaluate(el => getComputedStyle(el).transform), transform);
  await reopened.locator(".board-box-head").hover();
  await c.btn("Enquadrar desenho").click();
  await c.btn("Encaixar desenho").click();
  await reopened.keyboard.press("Escape");
  await reopened.locator(".drawing-view-controls").waitFor({ state: "hidden" });
  await eventually(async () => assert.equal((await saved()).drawingView, undefined));
  console.log("OK enquadramento, zoom, posição, reabertura e restauração");
});
