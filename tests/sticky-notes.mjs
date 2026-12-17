import assert from "node:assert/strict";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const file = "Lembretes.sboard";
  const note = { id: "post", type: "sticky", x: 245, y: 155, width: 265, height: 205,
    title: "Revisão", titleStyle: { font: "avenir", size: 14 }, backgroundColor: "#fff0aa", text: "Sol e Sol" };
  await c.write(file, JSON.stringify({ layout: "canvas", nodes: [note], edges: [] }));
  let p = await c.launch();
  await c.size(1280, 800);
  const box = () => p.locator('[data-node-id="post"]');
  const field = () => box().locator(".sticky-text");
  const toolbar = () => p.getByRole("toolbar", { name: "Formatar post-it" });
  const button = name => toolbar().getByRole("button", { name, exact: true });
  const selected = async text => eventually(async () =>
    assert.equal(await p.evaluate(() => window.getSelection().toString()), text));
  const saved = async () => JSON.parse(await c.read(file)).nodes[0];
  const color = async (label, value) => {
    await button(label).click();
    const hex = toolbar().locator(".shape-palette:popover-open").getByLabel("HEX");
    await hex.fill(value);
    await hex.press("Enter");
  };
  const style = el => {
    const css = getComputedStyle(el);
    return [el.textContent, css.fontFamily.split(",")[0], css.fontSize, css.fontWeight, css.fontStyle,
      css.textDecorationLine, css.color, css.backgroundColor];
  };
  await field().click();
  await toolbar().waitFor();
  await button("Fundo").click();
  await toolbar().locator(".shape-palette:popover-open").getByLabel("#16365f").click();
  await eventually(async () => assert.equal(await field().evaluate(el => getComputedStyle(el).color), "rgb(250, 250, 248)"));
  await color("Fundo", "#cdf2ef");
  await color("Texto", "#123456");
  await toolbar().getByLabel("Fonte", { exact: true }).selectOption("georgia");
  await toolbar().getByLabel("Tamanho da fonte").selectOption("24");
  await button("Centralizar").click();
  await c.shot("sticky-base");
  const line = field().locator(".cm-line");
  await eventually(async () => {
    assert.equal(await line.evaluate(el => getComputedStyle(el).textAlign), "center");
    assert.equal(await line.evaluate(el => getComputedStyle(el).fontSize), "24px");
  });
  const bounds = await line.evaluate(el => {
    const r = new Range();
    r.setStart(el.firstChild, 6);
    r.setEnd(el.firstChild, 9);
    const rect = r.getBoundingClientRect();
    return { x: rect.left + 1, y: rect.top + rect.height / 2, end: rect.right - 1 };
  });
  await p.mouse.move(bounds.x, bounds.y);
  await p.mouse.down();
  await p.mouse.move(bounds.end, bounds.y, { steps: 10 });
  await p.mouse.up();
  await selected("Sol");
  await field().press("Meta+b");
  await button("Itálico").click();
  await button("Tachado").click();
  await field().press("Meta+z");
  await selected("Sol");
  await field().press("Meta+u");
  await button("Destacar").click();
  await toolbar().getByLabel("Tamanho da fonte").selectOption("36");
  await color("Texto", "#8b2350");
  await selected("Sol");
  const check = async parts => {
    await eventually(async () => {
      assert.equal(await parts.count(), 2);
      assert.deepEqual(await parts.first().evaluate(style),
        ["Sol e ", "Georgia", "24px", "400", "normal", "none", "rgb(18, 52, 86)", "rgba(0, 0, 0, 0)"]);
      assert.deepEqual(await parts.last().evaluate(style),
        ["Sol", "Georgia", "36px", "700", "italic", "underline", "rgb(139, 35, 80)", "rgba(255, 201, 40, 0.5)"]);
    });
  };
  await check(line.locator("span"));
  await button("Limpar formatação").click();
  await eventually(async () => assert.equal(await line.locator("span").count(), 0));
  await field().press("Meta+z");
  await check(line.locator("span"));
  await c.shot("sticky-selection");
  await eventually(async () => {
    const node = await saved();
    assert.equal(node.text, note.text);
    assert.equal(node.title, note.title);
    assert.equal(node.titleStyle.font, "avenir");
    assert.equal(node.backgroundColor, "#cdf2ef");
    assert.equal(node.textRuns[0].from, 6);
    assert.equal(node.textRuns[0].to, 9);
  });
  await c.close();
  p = await c.launch();
  await check(field().locator("span"));
  await c.shot("sticky-reopened");
  await field().click();
  await field().click();
  await field().press("Meta+a");
  await button("Lista").click();
  await eventually(async () => assert.equal((await saved()).text, "• Sol e Sol"));
  await button("Lista numerada").click();
  await eventually(async () => assert.equal((await saved()).text, "1. Sol e Sol"));
  await button("Lista numerada").click();
  await check(field().locator(".cm-line span"));
  await field().press("Escape");
  for (const format of ["html", "pdf"]) {
    await c.btn("Exportar").click();
    await p.getByLabel("Formato de exportação").selectOption(format);
    await p.locator("dialog .primary").click();
    await c.nav("Lembretes." + format).waitFor();
    if (format === "html") {
      const html = await c.read("Lembretes.html");
      assert.match(html, /background:#cdf2ef/);
      assert.match(html, /font-family:Georgia[^>]*font-size:1.5em[^>]*color:(#8b2350|rgb\(139, 35, 80\))[^>]*font-weight:700[^>]*>Sol<\/span>/);
    } else {
      const text = execFileSync("pdftotext", [path.join(c.root, "Lembretes.pdf"), "-"], { encoding: "utf8" });
      assert.match(text, /Sol\s+e\s*Sol/);
    }
    await c.open(file);
  }
  console.log("OK · sticky colors, rich text selection, shortcuts, lists, undo, persistence, HTML and PDF");
});

for (const layout of ["grid", "pages", "canvas"]) {
  await withApp(async c => {
    const file = "Ideas.sboard";
    await c.write(file, JSON.stringify({ layout, nodes: [], edges: [] }));
    const p = await c.launch();
    await c.size(1060, 720);
    await c.btn("Post-it").click();
    await p.waitForSelector(".sticky-text:focus");
    await c.btn("Destacar").click();
    await p.keyboard.insertText("Uma ideia");
    assert.equal(await p.locator(".sticky-text .cm-line span").innerText(), "Uma ideia");
    await c.btn("Destacar").click();
    await p.keyboard.press("Meta+b");
    const toolbar = p.locator(".sticky-toolbar");
    await toolbar.getByRole("button", { name: "Fundo" }).click();
    await toolbar.getByLabel("#ffdfbd").click();
    const check = async color => eventually(async () => {
      const node = JSON.parse(await c.read(file)).nodes[0];
      assert.equal(node.text, "Uma ideia");
      assert.equal(node.textStyle.bold, true);
      assert.equal(node.backgroundColor, color);
      assert.equal(await p.locator(".sticky-text").evaluate(el => getComputedStyle(el).fontWeight), "700");
    });
    await check("#ffdfbd");
    await c.btn("Desfazer no board").click();
    await check("#fff0aa");
    await c.btn("Refazer no board").click();
    await check("#ffdfbd");
    await c.shot("sticky-" + layout);
    console.log("OK · new sticky, immediate typing, whole-note style, board undo/redo", layout);
  });
}
