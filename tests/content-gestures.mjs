import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { withApp, eventually } from "./app-fixture.mjs";

async function drag(p, target, dx, dy) {
  const r = await target.boundingBox();
  const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + dx, y + dy, { steps: 8 });
  await p.mouse.up();
}

await withApp(async c => {
  const file = "Arraste.sboard";
  const nodes = [
    { type: "markdown", text: "**Sol** e chuva\n\n**Sol** e vento\n\n- [ ] Teste\n\n[Abrir](Nota.md)" },
    { type: "freeText", title: "Sol e chuva", titleStyle: { size: 28 }, height: 39 },
    { type: "code", text: "const teste = 42;", language: "js" },
    { type: "shape", shape: "rectangle", title: "Etapa" },
    { type: "mermaid", text: "flowchart LR\nA --> B" },
    { type: "markdown", id: "card", text: '[Guia](<https://example.local/guia> "solaris-card")' },
  ].map((n, i) => ({ id: n.type, x: 60 + 340 * (i % 3), y: 125 + 270 * Math.floor(i / 3),
    width: 290, height: 205, title: "", ...n }));
  await c.write("Nota.md", "Destino");
  await c.write(file, JSON.stringify({ layout: "canvas", nodes, edges: [] }));
  const p = await c.launch();
  await c.size(1460, 920);
  await c.open(file);
  const box = type => p.locator('[data-node-id="' + type + '"]');
  const clear = () => p.locator(".board-viewport").click({ position: { x: 15, y: 15 } });
  await box("mermaid").locator("svg[role]").waitFor();
  await p.evaluate(() => document.fonts.ready);
  await c.app.evaluate(({ shell }) => {
    globalThis.opened = [];
    shell.openExternal = async url => { globalThis.opened.push(url); };
  });
  const card = box("card");
  await drag(p, card.locator(".link-card-art"), 18, 15);
  await clear();
  await card.locator("strong").click();
  assert.equal(await card.locator("textarea").count(), 0);
  await card.locator("strong").click();
  const field = card.locator("textarea");
  assert.equal(await field.inputValue(), nodes.at(-1).text);
  await field.press("Escape");
  assert.deepEqual(await c.app.evaluate(() => globalThis.opened), []);
  await card.locator(".link-card-art").click();
  await eventually(async () => assert.deepEqual(await c.app.evaluate(() => globalThis.opened), ["https://example.local/guia"]));
  const md = box("markdown");
  const editor = md.locator("textarea");
  await md.getByRole("checkbox").click();
  await eventually(async () => assert.equal(await md.getByRole("checkbox").isChecked(), true));
  await drag(p, md.locator("a"), 15, 10);
  assert.equal(await md.isVisible(), true);
  assert.equal(await editor.count(), 0);
  await md.locator("a").click();
  await p.locator('.tab-item.active [title="Nota.md"]').waitFor();
  await c.open(file);
  await box("mermaid").locator("svg[role]").waitFor();
  for (const [type, target, field] of [
    ["markdown", md.locator("strong").last(), editor],
    ["freeText", box("freeText").locator("div").first(), box("freeText").locator("textarea")],
    ["code", box("code").locator("pre code"), box("code").locator("textarea")],
    ["shape", box("shape"), box("shape").locator(".shape-title")],
    ["mermaid", box("mermaid").locator(".box-diagram-stage"), box("mermaid").locator("textarea")],
  ]) {
    await clear();
    const el = box(type);
    const before = await el.boundingBox();
    await drag(p, target, 18, 18);
    assert.deepEqual(await el.boundingBox(), { ...before, x: before.x + 18, y: before.y + 18 }, type);
    assert.equal(await field.count(), 0, type);
    await drag(p, target, 7, 6);
    assert.equal(await field.count(), 0, type);
    await clear();
    await target.click();
    assert.equal(await field.count(), 0, type);
    assert.ok(await el.evaluate(node => node.classList.contains("selected")));
    // Separate clicks, including an intervening move away, not a native double-click.
    await p.mouse.move(5, 5);
    if (type === "markdown" || type === "freeText") {
      const point = await target.evaluate(node => {
        const r = document.createRange();
        r.setStart(node.firstChild, 2);
        r.collapse(true);
        const rect = r.getBoundingClientRect();
        return [rect.left, rect.top + rect.height / 2];
      });
      await p.mouse.click(...point);
      assert.equal(await field.evaluate(input => input.selectionStart),
        type === "markdown" ? nodes[0].text.lastIndexOf("Sol") + 2 : 2, type);
    } else await target.click();
    assert.ok(await field.evaluate(input => input.matches(":focus")), type);
    const rect = await el.boundingBox();
    await drag(p, field, 18, 5);
    assert.deepEqual(await el.boundingBox(), rect);
    await p.keyboard.press("Escape");
    await field.waitFor({ state: "detached" });
    console.log("OK", type, "selecionar, mover e editar");
  }
  await clear();
  await md.click();
  await p.keyboard.press("Enter");
  await editor.waitFor();
  await editor.press("Escape");
  const origin = await md.boundingBox();
  await p.mouse.move(origin.x + 80, origin.y + 90);
  await p.mouse.down();
  await p.mouse.move(origin.x + 130, origin.y + 125, { steps: 8 });
  await p.keyboard.press("Escape");
  await p.mouse.up();
  assert.deepEqual(await md.boundingBox(), origin);
  assert.equal(await editor.count(), 0);
  await clear();
  await md.click();
  await box("freeText").click({ modifiers: ["Shift"] });
  await p.keyboard.press("Meta+-");
  await eventually(async () => assert.ok((await md.boundingBox()).width < 290));
  const positions = () => p.locator(".board-box.selected").evaluateAll(els => els.map(el => el.offsetLeft));
  const start = await positions();
  assert.equal(start.length, 2);
  await drag(p, md.locator("strong").first(), 24, 10);
  const end = await positions();
  assert.ok(end[0] > start[0]);
  assert.equal(end[0] - start[0], end[1] - start[1]);
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.deepEqual(await positions(), start));
  await p.keyboard.press("Meta+Shift+z");
  await eventually(async () => assert.deepEqual(await positions(), end));
  await c.close();
  const saved = JSON.parse(await c.read(file));
  assert.deepEqual(saved.nodes.slice(0, 2).map(n => n.x), end);
  assert.ok(saved.nodes[0].text.includes("[x]"));
  assert.equal(saved.nodes[1].title, nodes[1].title);
  console.log("OK · links, tarefas, arraste em grupo, zoom, desfazer, refazer e persistência");
});

await withApp(async c => {
  const pdf = await PDFDocument.create();
  pdf.addPage([600, 840]);
  await c.write("A.pdf", await pdf.save());
  await c.write("B.html", '<html><body style="height:2000px">Página</body></html>');
  await c.write("C.sboard", JSON.stringify({ layout: "canvas", edges: [], nodes: [
    { id: "note", type: "markdown", text: "Nota", x: 50, y: 80, width: 370, height: 250 },
  ] }));
  const p = await c.launch();
  await c.size(1450, 900);
  const bar = p.locator(".pdf-markup-bar");
  const button = name => bar.getByRole("button", { name, exact: true });
  for (const [file, selector, x, y] of [
    ["A.pdf", ".pdf-annot-svg", 100, 140],
    ["B.html", ".html-ink", 100, 140],
    ["C.sboard", ".board-world-ink", 500, 170],
    ["C.sboard", ".board-box-ink", 35, 50],
  ]) {
    if (selector !== ".board-box-ink") {
      await c.open(file);
      await c.btn(file === "A.pdf" ? "Editar PDF" : "Anotar").click();
      await button("Texto").click();
    }
    const layer = p.locator(selector).first();
    await layer.waitFor();
    if (file === "B.html") {
      await layer.hover();
      await p.mouse.wheel(0, 260);
      await eventually(async () => assert.ok(await p.frameLocator(".html-iframe").locator("html").evaluate(() => scrollY > 200)));
    }
    const r = await layer.boundingBox();
    await p.mouse.click(r.x + x, r.y + y);
    const field = layer.locator("textarea");
    await field.waitFor();
    assert.ok(await field.evaluate(el => el.matches(":focus")));
    await p.keyboard.insertText("Solaris");
    await p.keyboard.press("Escape");
    const before = await field.boundingBox();
    await drag(p, field, 40, 25);
    const moved = await field.boundingBox();
    assert.ok(Math.abs(moved.x - before.x - 40) < 1 && Math.abs(moved.y - before.y - 25) < 1, selector);
    await button("Desfazer").click();
    await eventually(async () => assert.deepEqual(await field.boundingBox(), before));
    await button("Refazer").click();
    await eventually(async () => assert.deepEqual(await field.boundingBox(), moved));
    await field.click();
    assert.equal(await field.evaluate(el => el.matches(":focus")), false);
    await field.click();
    assert.equal(await field.evaluate(el => el.matches(":focus")), true);
    await p.keyboard.press("Meta+ArrowDown");
    await p.keyboard.insertText("!");
    await drag(p, field, 15, 8);
    assert.deepEqual(await field.boundingBox(), moved);
    assert.equal(await field.inputValue(), "Solaris!");
    console.log("OK", selector, "mover, desfazer, refazer, selecionar e editar");
  }
  await c.close();
  const saved = JSON.parse(await c.read("C.sboard"));
  assert.equal(saved.annotations[0].text, "Solaris!");
  assert.equal(saved.nodes[0].annotations[0].text, "Solaris!");
  const reopened = await c.launch();
  await c.open("A.pdf");
  await c.btn("Editar PDF").click();
  assert.equal(await reopened.locator(".pdf-annot-svg textarea").inputValue(), "Solaris!");
  await c.open("B.html");
  await c.btn("Anotar").click();
  assert.equal(await reopened.locator(".html-ink textarea").inputValue(), "Solaris!");
});
