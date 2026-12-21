import { withApp, eventually } from "./app-fixture.mjs";
import assert from "node:assert/strict";

const box = (id, x, y, width = 168, height = 76) => ({
  id,
  type: "rectangle",
  x,
  y,
  width,
  height,
  angle: 0,
  backgroundColor: { a: "#86c4ff", b: "#eeefff", c: "#c7f6bf" }[id],
  strokeColor: "#20242b",
  fillStyle: "solid",
  roughness: 0,
  strokeWidth: 2,
  version: 1,
  versionNonce: 21,
  seed: 1,
});
const row = [box("a", 0, 0), box("b", 310, 90), box("c", 620, 0)];
const column = [box("a", 0, 0), box("b", 125, 210), box("c", 0, 420)];
const line = (from, to) => ({ elementId: from, focus: to, gap: 5 });
const legacy = [
  { ...box("a", 0, 0), boundElements: [{ id: "old", type: "arrow" }] },
  { ...box("b", 310, 0), boundElements: [{ id: "old", type: "arrow" }] },
  box("c", 620, 0),
  {
    id: "old",
    type: "arrow",
    x: 172.5,
    y: 33,
    width: 132,
    height: 10,
    points: [
      [0.5, 0.5],
      [132.5, 10.5],
    ],
    angle: 0,
    strokeColor: "#505764",
    strokeWidth: 2,
    roughness: 0,
    endArrowhead: "arrow",
    startBinding: line("a", -0.4),
    endBinding: line("b", -0.4),
    version: 1,
    versionNonce: 22,
  },
];
const scene = (elements) => ({ type: "excalidraw", version: 2, elements, appState: {}, files: {} });
await withApp(async (c) => {
  const cases = { Fila: row, Coluna: column, Anterior: legacy, Inversa: row };
  for (const [name, elements] of Object.entries(cases))
    await c.write(name + ".excalidraw", JSON.stringify(scene(elements)));
  await c.write(
    "Quadro.sboard",
    JSON.stringify({
      layout: "canvas",
      nodes: [
        {
          id: "draw",
          type: "excalidraw",
          title: "Conexões",
          x: 20,
          y: 20,
          width: 500,
          height: 340,
          scene: scene(row),
        },
      ],
      edges: [],
    }),
  );
  const p = await c.launch();
  await c.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setIgnoreMouseEvents(true),
  );
  await c.size(1580, 950);
  const canvas = p.locator("canvas.interactive").first();
  const sync = () =>
    p.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
  const panel = p.locator(".drawing-inspector");
  const choose = async (label) => {
    await panel.getByRole("button", { name: label, exact: true }).click();
    await sync();
  };
  let file, origin;
  const pos = (x, y) => [origin.x + x, origin.y + y];
  async function open(name) {
    file = name === "Quadro" ? "Quadro.sboard" : name + ".excalidraw";
    await c.open(file);
    if (name === "Quadro") await c.btn("Editar desenho Excalidraw").click();
    await canvas.waitFor();
    await panel.getByLabel("Guias de alinhamento").waitFor();
    // Excalidraw mounts its canvas before its first ResizeObserver update.
    await eventually(async () => {
      const bounds = await canvas.boundingBox();
      assert.ok(bounds?.width > 850 && bounds?.height > 700);
      assert.ok(await panel.getByLabel("Guias de alinhamento").isChecked());
    });
    await sync();
    const b = await canvas.boundingBox();
    const width = name === "Coluna" ? 293 : 788;
    const height = name === "Coluna" ? 496 : name === "Anterior" ? 76 : 166;
    // Centering an even-sized drawing in an odd viewport leaves a half-pixel offset.
    origin = {
      x: b.x + (b.width - width) / 2,
      y: b.y + (b.height - height) / 2,
    };
    await p.mouse.click(...pos(410, -90));
  }
  async function read() {
    const data = JSON.parse(await c.read(file));
    const elements = (data.nodes?.[0].scene || data).elements.filter((e) => !e.isDeleted);
    return {
      elements,
      arrows: elements.filter((e) => e.type === "arrow"),
      boxes: elements.filter((e) => e.type === "rectangle"),
    };
  }
  async function check(count, inspect = () => {}) {
    await eventually(async () => {
      const { boxes, arrows } = await read();
      assert.equal(arrows.length, count);
      for (const a of arrows) {
        assert.deepEqual(a.points[0], [0, 0]);
        assert.ok(a.startBinding && a.endBinding);
        assert.notEqual(a.startBinding.elementId, a.endBinding.elementId);
        for (const b of boxes) {
          const expected = +(a.startBinding.elementId === b.id || a.endBinding.elementId === b.id);
          assert.equal((b.boundElements || []).filter((e) => e.id === a.id).length, expected);
        }
      }
      inspect(arrows, boxes);
    }, 3000);
  }
  const horizontal = (a) => assert.equal(a.points[1][1], 0);
  const vertical = (a) => assert.equal(a.points[1][0], 0);
  const start = p.locator(".di-relink[aria-label='Mover origem da seta']");
  const end = p.locator(".di-relink[aria-label='Mover destino da seta']");
  const port = (side) => p.locator('.di-port[aria-label="Conectar · ' + side + '"]');
  async function drag(point, dest, cancel = false) {
    await p.mouse.move(...point);
    await p.mouse.down();
    await p.mouse.move(...dest, { steps: 12 });
    await sync();
    if (cancel) await p.keyboard.press("Escape");
    await p.mouse.up();
    await sync();
  }
  async function handle(button, to, cancel = false) {
    await button.hover({ timeout: 2500 });
    const r = await button.boundingBox();
    await drag([r.x + r.width / 2, r.y + r.height / 2], to, cancel);
  }
  async function link(src, side, dest) {
    await p.mouse.move(...src);
    await sync();
    await handle(port(side), dest);
  }
  async function select(...points) {
    await p.mouse.click(...points[0]);
    await p.keyboard.down("Shift");
    for (const point of points.slice(1)) await p.mouse.click(...point);
    await p.keyboard.up("Shift");
    await sync();
  }
  async function shortcut(keys) {
    await p.keyboard.press(keys);
    await sync();
  }
  await open("Fila");
  await link(pos(84, 38), "Direita", pos(394, 128));
  await link(pos(394, 128), "Direita", pos(704, 38));
  await check(2, ([ab, bc]) => {
    assert.deepEqual(ab.points[1], [132, 90]);
    assert.deepEqual(bc.points[1], [132, -90]);
  });
  await select(pos(84, 38), pos(394, 128), pos(704, 38));
  await choose("Centralizar na vertical");
  await check(2, (arrows) => arrows.forEach(horizontal));
  await c.shot("fila");
  await shortcut("Meta+z");
  await check(2, ([ab]) => assert.equal(ab.points[1][1], 90));
  await shortcut("Meta+Shift+z");
  await check(2, (arrows) => arrows.forEach(horizontal));
  await p.mouse.click(...pos(400, 250));
  for (const dy of [106, -94, 137]) {
    await drag(pos(394, 83), pos(394, 83 + dy));
    await check(2, ([ab, bc]) => {
      assert.equal(ab.points[1][1], dy);
      assert.equal(bc.points[1][1], -dy);
    });
    await drag(pos(394, 83 + dy), pos(394, 83 + 2));
    await check(2, (arrows) => arrows.forEach(horizontal));
  }
  await p.mouse.click(...pos(400, 250));
  await p.mouse.click(...pos(237, 83));
  await sync();
  await p.mouse.move(...pos(184, 83));
  await sync();
  assert.equal(await p.locator(".di-port").count(), 0);
  assert.equal(await p.locator(".di-relink").count(), 2);
  await c.shot("pontas");
  const oldId = (await read()).arrows[0].id;
  await start.click();
  await sync();
  await handle(start, pos(704, 83), true);
  await handle(end, pos(390, 250));
  await handle(end, pos(84, 83));
  await check(2, ([ab]) => assert.equal(ab.startBinding.elementId, "a"));
  await handle(end, pos(704, 83));
  await check(2, ([ac]) => {
    assert.equal(ac.id, oldId);
    assert.equal(ac.endBinding.elementId, "c");
    horizontal(ac);
  });
  await shortcut("Meta+z");
  await check(2, ([ab]) => assert.equal(ab.endBinding.elementId, "b"));
  await shortcut("Meta+Shift+z");
  await check(2, ([ac]) => assert.equal(ac.endBinding.elementId, "c"));
  await handle(end, pos(394, 83));
  await handle(start, pos(704, 83));
  await check(2, ([cb], [, b, c]) => {
    assert.equal(cb.id, oldId);
    assert.equal(cb.startBinding.elementId, "c");
    assert.deepEqual(cb.points[1], [b.x + b.width - c.x + 10, 0]);
  });
  await handle(start, pos(84, 83));
  await check(2, ([ab]) => assert.equal(ab.startBinding.elementId, "a"));
  console.log("OK horizontal, drag, undo, cancel, retarget both ends");
  // Repeating an existing connection must not add a hidden duplicate.
  await p.keyboard.down("Shift");
  await handle(start, pos(394, 83));
  await handle(start, pos(704, 83));
  await p.keyboard.up("Shift");
  await check(3, ([ab, , ac]) => {
    assert.equal(ab.id, oldId);
    assert.equal(ab.endBinding.elementId, "b");
    assert.equal(ac.startBinding.elementId, "a");
    assert.equal(ac.endBinding.elementId, "c");
    horizontal(ac);
  });
  await shortcut("Meta+z");
  await check(2, ([ab]) => assert.equal(ab.id, oldId));
  console.log("OK explicit branch, duplicate protection");
  await open("Coluna");
  await link(pos(84, 38), "Inferior", pos(209, 248));
  await check(1, ([ab]) => assert.deepEqual(ab.points[1], [125, 124]));
  await shortcut("Meta+z");
  await check(0);
  await link(pos(84, 458), "Superior", pos(209, 248));
  await link(pos(209, 248), "Superior", pos(84, 38));
  await check(2, ([cb, ba]) => {
    assert.deepEqual(cb.points[1], [125, -124]);
    assert.deepEqual(ba.points[1], [-125, -124]);
  });
  await select(pos(84, 458), pos(209, 248), pos(84, 38));
  await choose("Centralizar na horizontal");
  await check(2, (arrows) => arrows.forEach(vertical));
  await c.shot("coluna");
  await p.mouse.click(...pos(445, 260));
  await drag(pos(147, 248), pos(287, 248));
  await check(2, ([cb]) => assert.ok(cb.points[1][0] > 130));
  await drag(pos(287, 248), pos(145, 248));
  await check(2, (arrows) => arrows.forEach(vertical));
  console.log("OK vertical, snap, reverse");
  await p.mouse.click(...pos(407, 200));
  await p.mouse.move(...pos(147, 38));
  await sync();
  await end.click();
  await sync();
  await handle(end, pos(147, 458));
  await check(2, ([, bc]) => assert.deepEqual(bc.points[1], [0, 124]));
  await handle(end, pos(147, 38));
  await check(2, ([, ba]) => assert.deepEqual(ba.points[1], [0, -124]));
  await open("Anterior");
  await p.mouse.move(...pos(84, 38));
  await sync();
  await start.waitFor({ timeout: 1800 });
  await start.click();
  await sync();
  await handle(end, pos(310, 60));
  await check(1, ([a]) => {
    assert.equal(a.id, "old");
    assert.equal(a.points[1][1], 22);
  });
  await handle(end, pos(310, 40));
  await check(1, ([a]) => horizontal(a));
  await handle(end, pos(704, 38));
  await check(1, ([a]) => {
    assert.equal(a.id, "old");
    horizontal(a);
    assert.equal(a.endBinding.elementId, "c");
  });
  await handle(end, pos(394, 38));
  await check(1, ([a]) => {
    assert.equal(a.id, "old");
    horizontal(a);
    assert.equal(a.endBinding.elementId, "b");
  });
  console.log("OK existing 0.4.5 arrow");
  await open("Inversa");
  await link(pos(704, 38), "Esquerda", pos(394, 128));
  await check(1, ([cb]) => assert.deepEqual(cb.points[1], [-132, 90]));
  await p.mouse.click(...pos(400, 260));
  await drag(pos(394, 128), pos(394, 38));
  await check(1, ([cb]) => assert.deepEqual(cb.points[1], [-132, 0]));
  await p.mouse.click(...pos(394, 38));
  await sync();
  await drag(pos(482, 80), pos(508, 80));
  await check(1, ([cb], boxes) => {
    assert.ok(boxes[1].width > 180);
    horizontal(cb);
  });
  console.log("OK resize");
  await p.mouse.click(...pos(510, 230));
  const zoom = p.locator(".excalidraw .reset-zoom-button");
  await p.locator(".excalidraw .zoom-in-button").click();
  await sync();
  assert.notEqual(await zoom.innerText(), "100%");
  await p.mouse.move(...pos(394, 38));
  await sync();
  await end.waitFor({ timeout: 1800 });
  await end.click();
  await sync();
  assert.equal(await p.locator(".di-port").count(), 0);
  await check(1, ([cb]) => horizontal(cb));
  await zoom.click();
  await sync();
  assert.equal(await zoom.innerText(), "100%");
  await open("Quadro");
  await link(pos(84, 38), "Direita", pos(394, 128));
  await check(1, ([ab]) => assert.equal(ab.endBinding.elementId, "b"));
  await select(pos(84, 38), pos(394, 128));
  await choose("Centralizar na vertical");
  await check(1, ([ab]) => horizontal(ab));
  await c.btn("Concluir edição").click();
  await check(1, ([ab]) => horizontal(ab));
  console.log("OK embedded");
});
