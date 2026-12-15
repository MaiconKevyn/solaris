import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const file = "Trechos.sboard";
  const title = "Sol e Sol";
  const shape = { id: "one", type: "shape", shape: "rectangle", title,
    titleStyle: { size: 20, font: "system", align: "center", bold: false },
    width: 220, height: 112, x: 160, y: 180 };
  await c.write(file, JSON.stringify({ layout: "canvas", nodes: [shape], edges: [] }));
  await c.write("Nota.md", "# Outra aba");
  const p = await c.launch();
  await c.size(1400, 840);
  await c.open(file);
  const box = p.locator(".board-box").first();
  const editor = box.locator(".shape-title");
  const toolbar = p.locator(".shape-toolbar");
  const button = name => toolbar.getByRole("button", { name, exact: true });
  const selection = async text => eventually(async () =>
    assert.equal(await p.evaluate(() => window.getSelection().toString()), text));
  await box.dblclick();
  await editor.waitFor();
  const bounds = await editor.locator(".cm-line").evaluate(el => {
    const range = new Range();
    range.setStart(el.firstChild, 6);
    range.setEnd(el.firstChild, 9);
    const r = range.getBoundingClientRect();
    return { x: r.left + 1, y: r.top + r.height / 2, end: r.right - 1 };
  });
  const before = await box.boundingBox();
  await p.mouse.move(bounds.x, bounds.y);
  await p.mouse.down();
  await p.mouse.move(bounds.end, bounds.y, { steps: 10 });
  await p.mouse.up();
  assert.deepEqual(await box.boundingBox(), before);
  await selection("Sol");
  await editor.press("Meta+b");
  await selection("Sol");
  await button("Itálico").click();
  await button("Tachado").click();
  await editor.press("Meta+z");
  await eventually(async () => assert.equal(await button("Tachado").getAttribute("aria-pressed"), "false"));
  await selection("Sol");
  await toolbar.getByLabel("Fonte", { exact: true }).focus();
  await toolbar.getByLabel("Fonte", { exact: true }).selectOption("georgia");
  await toolbar.getByLabel("Tamanho da fonte").selectOption("28");
  await button("Texto").click();
  const hex = toolbar.locator(".shape-palette:popover-open").getByLabel("HEX");
  await hex.fill("#ad5211");
  await hex.press("Enter");
  await selection("Sol");
  await editor.press("Meta+u");
  const style = el => {
    const css = getComputedStyle(el);
    return [el.textContent, css.fontWeight, css.fontStyle, css.fontSize, css.textDecorationLine, css.color, css.fontFamily.includes("Georgia")];
  };
  const expected = ["Sol", "700", "italic", "28px", "underline", "rgb(173, 82, 17)", true];
  await eventually(async () => assert.deepEqual(await editor.locator(".cm-line span").last().evaluate(style), expected));
  await editor.press("Meta+a");
  await eventually(async () => assert.equal(await button("Negrito").getAttribute("aria-pressed"), "mixed"));
  await editor.press("Meta+ArrowLeft");
  await p.keyboard.insertText("🌞 ");
  await editor.press("Escape");
  const parts = box.locator(".shape-label > span > span");
  const check = async () => {
    await eventually(async () => assert.equal(await parts.count(), 2));
    assert.deepEqual(await parts.first().evaluate(style),
      ["🌞 Sol e ", "400", "normal", "20px", "none", "rgb(22, 54, 95)", false]);
    assert.deepEqual(await parts.last().evaluate(style), expected);
  };
  await check();
  await c.open("Nota.md");
  await c.open(file);
  await check();
  await c.shot("shape-inline");
  await c.btn("Exportar").click();
  await p.getByLabel("Formato de exportação").selectOption("html");
  await p.locator("dialog input").first().fill("Trechos");
  await p.locator("dialog .primary").click();
  await c.nav("Trechos.html").waitFor();
  const html = await c.read("Trechos.html");
  assert.match(html, /font-weight:700[^>]*>Sol<\/span>/);
  assert.match(html, /font-weight:400[^>]*>🌞 Sol e <\/span>/);
  await c.open(file);
  await check();
  await box.dblclick();
  await editor.press("Meta+a");
  await editor.press("ArrowRight");
  for (let i = 0; i < 3; i++) await editor.press("Shift+ArrowLeft");
  await p.keyboard.insertText("Lua");
  await editor.press("Escape");
  assert.deepEqual(await parts.last().evaluate(style), ["Lua", ...expected.slice(1)]);
  await box.click();
  await button("Negrito").click();
  assert.equal(await parts.first().evaluate(el => getComputedStyle(el).fontWeight), "700");
  assert.equal(await parts.first().evaluate(el => getComputedStyle(el).fontStyle), "normal");
  console.log("OK · seleção, atalhos, fonte, tamanho, cor, desfazer, edição, reabertura e exportação");
});
