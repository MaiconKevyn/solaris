import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

const base = { width: 180, height: 70, x: 0, y: 0, strokeColor: "#20242b", roughness: 0,
  strokeWidth: 2, fillStyle: "solid", version: 1, angle: 0, groupIds: ["diagram"] };
const arrow = { ...base, type: "arrow", x: 190, y: 35, height: 0, points: [[0, 0], [180, 0]],
  endArrowhead: "arrow", strokeColor: "#505764" };
const scene = { type: "excalidraw", version: 2, appState: {}, files: {}, elements: [
  { ...base, id: "box", type: "rectangle", backgroundColor: "#86c4ff",
    boundElements: [{ type: "text", id: "label" }] },
  { ...base, id: "label", type: "text", text: "Entrada", originalText: "Entrada",
    fontFamily: 2, fontSize: 20, containerId: "box", strokeColor: "#13171d" },
  { ...base, id: "dest", x: 380, type: "rectangle", backgroundColor: "#cbd1db" },
  { ...arrow, id: "a" },
  { ...arrow, id: "b", y: 130, strokeColor: "#12813b", points: [[0, 0], [90, 40], [180, 0]], height: 40 },
  { ...arrow, id: "line", type: "line", endArrowhead: null, y: 200 },
  { ...arrow, id: "locked", groupIds: [], locked: true, y: 250 },
] };

await withApp(async c => {
  const file = "Diagrama.excalidraw";
  await c.write(file, JSON.stringify(scene));
  await c.write("Quadro.sboard", JSON.stringify({ layout: "canvas", edges: [], nodes: [
    { type: "excalidraw", id: "drawing", title: "Fluxo", x: 80, y: 80, width: 520, height: 370, scene },
  ] }));
  const p = await c.launch();
  await c.size(1510, 950);
  await c.btn("Configurações").click();
  await p.getByLabel("Tema", { exact: true }).selectOption("dark");
  await c.btn("Fechar").click();
  const palette = p.getByRole("group", { name: "Cor das setas", exact: true });
  for (const name of [file, "Quadro.sboard"]) {
    await c.open(name);
    if (name !== file) await c.btn("Editar desenho Excalidraw").click();
    const canvas = p.locator("canvas.interactive").first();
    await canvas.waitFor();
    await canvas.click({ position: { x: 320, y: 140 } });
    assert.equal(await palette.count(), 0);
    await p.keyboard.press("Meta+a");
    await palette.getByText("Várias cores").waitFor();
    await palette.getByTitle("Cor das setas · #DF2835").click();
    await c.shot("arrow-colors");
    const verify = (a, b) => eventually(async () => {
      const data = JSON.parse(await c.read(name));
      const elements = (data.nodes?.[0].scene || data).elements;
      const saved = Object.fromEntries(elements.map(e => [e.id, e]));
      for (const e of scene.elements) {
        assert.equal(saved[e.id].strokeColor, ({ a, b })[e.id] ?? e.strokeColor, e.id);
        if (e.backgroundColor) assert.equal(saved[e.id].backgroundColor, e.backgroundColor);
        if (e.points) assert.deepEqual(saved[e.id].points, e.points);
      }
      assert.equal(saved.label.text, "Entrada");
    });
    await verify("#df2835", "#df2835");
    await p.keyboard.press("Meta+z");
    await verify("#505764", "#12813b");
    await p.keyboard.press("Meta+Shift+z");
    await verify("#df2835", "#df2835");
    await palette.locator('input[type="color"]').fill("#29aabb");
    await verify("#29aabb", "#29aabb");
    await canvas.click({ position: { x: 320, y: 140 } });
    await palette.waitFor({ state: "detached" });
    console.log("OK", name, "cores das setas, grupo, texto, bordas, linha, bloqueio, desfazer e refazer");
  }
});
