import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async (c) => {
  const name = "Cores.excalidraw";
  const file = "Quadro.sboard";
  const scene = { type: "excalidraw", version: 2, elements: [], appState: {}, files: {} };
  await c.write(name, JSON.stringify(scene));
  await c.write(
    file,
    JSON.stringify({
      layout: "canvas",
      nodes: [
        {
          id: "sample",
          type: "excalidraw",
          title: "Cores",
          x: 40,
          y: 40,
          width: 520,
          height: 400,
          scene,
        },
      ],
      edges: [],
    }),
  );
  const p = await c.launch();
  await c.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setIgnoreMouseEvents(true),
  );
  await c.size(1510, 950);
  const sync = () =>
    p.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
  async function theme(value) {
    await c.btn("Configurações").click();
    await p.getByLabel("Tema", { exact: true }).selectOption(value);
    await c.btn("Fechar").click();
    await p.locator('html[data-theme="' + value + '"]').waitFor();
    await sync();
  }
  // Sample the composited window. Canvas.getImageData would miss CSS theme filters.
  async function pixel(x, y) {
    return c.app.evaluate(
      async ({ BrowserWindow }, [x, y]) => {
        const win = BrowserWindow.getAllWindows()[0];
        const image = await win.webContents.capturePage({
          x: Math.round(x),
          y: Math.round(y),
          width: 2,
          height: 2,
        });
        const [b, g, r] = image.toBitmap();
        return "#" + [r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("");
      },
      [x, y],
    );
  }
  // macOS color-space conversion can round a channel by one level.
  function assertColor(actual, expected) {
    const channels = (hex) =>
      hex
        .slice(1)
        .match(/../g)
        .map((n) => parseInt(n, 16));
    assert.ok(
      channels(actual).every((n, i) => Math.abs(n - channels(expected)[i]) <= 1),
      actual + " vs " + expected,
    );
  }
  const canvas = p.locator("canvas.interactive").first();
  const panel = p.locator(".drawing-inspector");
  const paint = (color) =>
    panel.getByRole("button", { name: "Fundo · " + color.toUpperCase(), exact: true });
  const menu = p.getByTestId("main-menu-trigger");
  const paper = p.locator(".di-paper");
  const choosePaper = (color) => paper.getByTitle(color.toUpperCase(), { exact: true }).click();
  const hex = paper.getByLabel("Código HEX do fundo");
  const editor = p.locator("textarea.excalidraw-wysiwyg");
  async function draw() {
    await canvas.waitFor();
    await sync();
    const bounds = await canvas.boundingBox();
    const x = Math.round(bounds.x + bounds.width * 0.63);
    const y = Math.round(bounds.y + bounds.height * 0.48);
    await p.mouse.click(x, y);
    await panel.getByRole("button", { name: "Entrada", exact: true }).click();
    await p.keyboard.press("r");
    await p.mouse.move(x - 137, y - 53);
    await p.mouse.down();
    await p.mouse.move(x + 137, y + 53, { steps: 10 });
    await p.mouse.move(x + 137, y + 53);
    await sync();
    await p.mouse.up();
    await p.mouse.dblclick(x, y);
    await editor.waitFor();
    await p.keyboard.insertText("Previsão solar");
    await p.keyboard.press("Escape");
    await editor.waitFor({ state: "detached" });
    await p.mouse.click(x, y + 30);
    await panel.getByText("1 selecionada").waitFor();
    return { x, y };
  }
  async function checkPalette({ x, y }, mode) {
    const swatches = panel.locator(".di-grid").first();
    assert.equal(await swatches.locator("button").count(), 72);
    assert.equal(
      await swatches.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length),
      12,
    );
    for (const color of ["#ffe074", "#411e61", "#b9f5e6"]) {
      const swatch = paint(color);
      await swatch.click();
      await sync();
      const button = await swatch.boundingBox();
      assertColor(await pixel(button.x + 4, button.y + 5), color);
      assertColor(await pixel(x + 79, y + 22), color);
    }
    await menu.click();
    await paper.waitFor({ timeout: 3500 });
    assert.equal(await paper.locator(".di-paper-grid button").count(), 48);
    await paper.getByRole("button", { name: "Sem fundo" }).click();
    assert.equal(await hex.inputValue(), "");
    await choosePaper("#201a17");
    await sync();
    await c.shot("cores-" + mode);
    assertColor(await pixel(x, y + 145), "#201a17");
    assert.equal(await hex.inputValue(), "#201A17");
    await hex.fill("ddeeff");
    await hex.press("Enter");
    await sync();
    assertColor(await pixel(x, y + 145), "#ddeeff");
    await hex.fill("invalid");
    await hex.press("Enter");
    assert.equal(await hex.inputValue(), "#DDEEFF");
    await paper.getByTitle("Restaurar fundo padrão").click();
    await sync();
    assertColor(await pixel(x, y + 145), "#ffffff");
    await choosePaper("#201a17");
    await p.keyboard.press("Escape");
    await paper.waitFor({ state: "hidden" });
    await p.keyboard.press("Meta+z");
    await sync();
    assertColor(await pixel(x, y + 145), "#ffffff");
    await p.keyboard.press("Meta+Shift+z");
    await sync();
    assertColor(await pixel(x, y + 145), "#201a17");
  }
  await theme("dark");
  await c.open(file);
  await c.btn("Editar desenho Excalidraw").click();
  await checkPalette(await draw(), "escuro");
  await c.btn("Concluir edição").click();
  await eventually(async () => {
    const saved = JSON.parse(await c.read(file)).nodes[0].scene;
    assert.equal(saved.appState.viewBackgroundColor, "#201a17");
    assert.equal(saved.elements[0].backgroundColor, "#b9f5e6");
  });
  const svg = p.locator(".excalidraw-svg-host svg").first();
  await svg.waitFor();
  const rect = await svg.boundingBox();
  assertColor(await pixel(rect.x + rect.width / 2, rect.y + 8), "#201a17");
  assertColor(await pixel(rect.x + rect.width / 2, rect.y + rect.height / 2 + 39), "#b9f5e6");
  await c.btn("Editar desenho Excalidraw").click();
  await canvas.waitFor();
  await menu.click();
  assert.equal(await hex.inputValue(), "#201A17");
  await choosePaper("#183962");
  await p.keyboard.press("Escape");
  await c.btn("Concluir edição").click();
  await eventually(async () => assertColor(await pixel(rect.x + rect.width / 2, rect.y + 8), "#183962"));
  await theme("light");
  await c.open(name);
  await checkPalette(await draw(), "claro");
  await eventually(async () =>
    assert.equal(JSON.parse(await c.read(name)).appState.viewBackgroundColor, "#201a17"),
  );
  console.log("OK · Cores da paleta, caixas e canvas nos temas escuro e claro, prévia, HEX e desfazer.");
});
