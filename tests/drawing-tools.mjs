import { withApp, eventually } from "./app-fixture.mjs";
import assert from "node:assert/strict";

await withApp(async (c) => {
  const name = "Fluxo.excalidraw";
  await c.write(
    name,
    JSON.stringify({ type: "excalidraw", version: 2, elements: [], appState: {}, files: {} }),
  );
  await c.write("Outra.md", "Outra");
  const embedded = "Quadro.sboard";
  await c.write(
    embedded,
    JSON.stringify({
      layout: "canvas",
      nodes: [
        {
          id: "test",
          type: "excalidraw",
          title: "Teste",
          x: 30,
          y: 30,
          width: 380,
          height: 320,
          scene: { type: "excalidraw", version: 2, elements: [], appState: {}, files: {} },
        },
      ],
      edges: [],
    }),
  );
  const p = await c.launch();
  // Keep the physical pointer from interrupting Playwright drags on macOS.
  await c.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setIgnoreMouseEvents(true),
  );
  await c.size(1440, 900);
  await c.open(name);
  const canvas = p.locator("canvas.interactive").first();
  await canvas.waitFor();
  const panel = p.locator(".drawing-inspector");
  const button = (name) => panel.getByRole("button", { name, exact: true });
  const read = async () => JSON.parse(await c.read(name)).elements.filter((e) => !e.isDeleted);
  const drag = async (x, y, a, b) => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(a, b, { steps: 10 });
    await p.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    await p.mouse.up();
  };
  const bounds = await canvas.boundingBox();
  await p.mouse.click(bounds.x + bounds.width / 2, bounds.y + 200);
  const y = bounds.y + Math.round(bounds.height * 0.5);
  const [a, b] = [0.24, 0.74].map((f) => bounds.x + Math.round(bounds.width * f));
  async function draw(x, text) {
    await p.keyboard.press("r");
    await drag(x - 85, y - 45, x + 85, y + 45);
    await p.mouse.dblclick(x, y);
    const editor = p.locator("textarea.excalidraw-wysiwyg");
    await editor.waitFor({ timeout: 3500 });
    await p.keyboard.insertText(text);
    await p.keyboard.press("Escape");
    await editor.waitFor({ state: "detached" });
  }
  await button("Entrada").click();
  await draw(a, "Dados");
  await eventually(async () => {
    const label = (await read()).find((e) => e.type === "text");
    assert.equal(label?.fontFamily, 2);
    assert.equal(label.strokeColor, "#005c36");
  }, 2200);
  await draw(b, "Modelo");
  await p.mouse.click(a, y + 45);
  await c.shot("selected");
  await button("Modelo").click();
  await button("4 px").click();
  await button("Negrito · Arial").click();
  await c.shot("inspector");
  await button("Pincel de formatação").click({ timeout: 1800 });
  await p.keyboard.down("Shift");
  await p.mouse.click(b, y);
  await p.keyboard.up("Shift");
  assert.equal(await button("Pincel de formatação").getAttribute("aria-pressed"), "true");
  await p.keyboard.press("Escape");
  assert.equal(await button("Pincel de formatação").getAttribute("aria-pressed"), "false");
  await eventually(async () => {
    const elements = await read();
    const boxes = elements.filter((e) => e.type === "rectangle");
    assert.equal(boxes.length, 2);
    for (const e of boxes) {
      assert.equal(e.roughness, 0);
      assert.equal(e.roundness.type, 3);
      assert.equal(e.strokeWidth, 4);
      assert.equal(e.backgroundColor, "#cfe7ff");
    }
    const labels = elements.filter((e) => e.type === "text");
    assert.deepEqual(
      labels.map((e) => e.text),
      ["Dados", "Modelo"],
    );
    for (const label of labels) {
      assert.equal(label.fontFamily, 2);
      assert.equal(label.customData.solarisArial, 1);
      assert.equal(label.strokeColor, "#113d8b");
    }
  }, 3500);
  await p.mouse.click(a, y + 150);
  await p.mouse.move(a, y + 24);
  const port = p.locator(".di-port").nth(1);
  await eventually(async () => assert.ok((await port.boundingBox())?.x < b - 100));
  const point = await port.boundingBox();
  await drag(point.x + 10, point.y + 10, a + 120, y - 160);
  assert.equal(await p.locator(".di-highlight").count(), 0);
  await p.mouse.move(a, y + 24);
  await port.hover();
  await drag(point.x + 10, point.y + 10, b, y);
  const arrow = async () => (await read()).find((e) => e.type === "arrow");
  await eventually(async () => {
    const elements = await read();
    const [start, end] = elements.filter((e) => e.type === "rectangle");
    assert.equal(elements.filter((e) => e.type === "arrow").length, 1);
    const link = elements.find((e) => e.type === "arrow");
    assert.equal(link?.startBinding?.elementId, start.id);
    assert.equal(link?.endBinding?.elementId, end.id);
    for (const e of [start, end]) assert.ok(e.boundElements.some((bound) => bound.id === link.id));
  });
  await c.shot("linked");
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.equal(await arrow(), undefined));
  await p.keyboard.press("Meta+Shift+z");
  await eventually(async () => assert.ok(await arrow()));
  const before = await arrow();
  await drag(b, y + 22, b, y + 127);
  await eventually(async () => assert.notDeepEqual((await arrow()).points, before.points));
  await c.shot("moved");
  await p.mouse.click(b, y + 105);
  await button("Salvar como padrão").click();
  await c.open("Outra.md");
  await c.open(name);
  await canvas.waitFor();
  await eventually(async () =>
    assert.equal(await button("Negrito · Arial").getAttribute("aria-pressed"), "true"),
  );
  await c.shot("reopened");
  await button("Restaurar padrão").click();
  await c.btn("Exportar").click();
  await p.getByLabel("Formato de exportação").selectOption("html");
  await p.locator("dialog input").first().fill("Resultado");
  await p.locator("dialog .primary").click();
  await c.nav("Resultado.html").waitFor();
  assert.match(await c.read("Resultado.html"), /font-weight="bold"/);
  await c.open(name);
  await canvas.waitFor();
  await c.size(1280, 800);
  await c.shot("standard");
  await c.size(850, 600);
  await c.btn("Estilo da caixa").click();
  await c.shot("compact");
  await button("Recolher estilos").click();
  await c.size(1440, 900);
  await c.open(embedded);
  await c.btn("Editar desenho Excalidraw").click();
  await canvas.waitFor();
  const full = await canvas.boundingBox();
  const cx = full.x + full.width * 0.5,
    cy = full.y + full.height * 0.46;
  await button("Saída").click();
  await p.keyboard.press("r");
  await drag(cx - 80, cy - 40, cx + 80, cy + 40);
  await p.locator(".di-port").first().waitFor();
  await c.btn("Concluir edição").click();
  await eventually(async () => {
    const saved = JSON.parse(await c.read(embedded)).nodes[0].scene.elements;
    assert.equal(saved[0].backgroundColor, "#ffdfbf");
    assert.equal(saved[0].roughness, 0);
  });
  console.log("OK · Estilos, pincel, conexões, desfazer e movimentação.");
});
