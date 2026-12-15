import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

const source = 'def calcular(n):\n    # Exemplo\n    return "<tag> **texto**" if n > 3 else "~~~"\n';
for (const layout of ["canvas", "grid", "pages"]) {
  await withApp(async c => {
    const file = "Board.sboard";
    await c.write(file, JSON.stringify({ layout, nodes: [], edges: [] }));
    await c.write("Nota.md", "~~~python\n" + source + "\n~~~");
    const p = await c.launch();
    await c.size(1420, 870);
    await c.open(file);
    await p.locator(".board-dock").getByRole("button", { name: "Código", exact: true }).click();
    const box = p.locator('.board-box[data-type="code"]');
    const field = box.locator("textarea");
    const pre = box.locator("pre code");
    assert.ok(await field.evaluate(el => el === document.activeElement));
    const size = box.locator(".code-size select");
    const font = el => el.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
    assert.equal(await size.inputValue(), "auto");
    await size.selectOption("120");
    const manualSize = await font(field);
    await box.getByTitle("Diminuir fonte do código").click();
    assert.equal(await size.inputValue(), "115");
    assert.ok(await font(field) < manualSize);
    await box.getByTitle("Aumentar fonte do código").click();
    assert.equal(await size.inputValue(), "120");
    await field.focus();
    await p.keyboard.insertText(source);
    await box.getByLabel("Linguagem do bloco").selectOption("python");
    await p.locator(".board-viewport").click({ position: { x: 8, y: 8 } });
    assert.equal(await pre.textContent(), source);
    assert.equal(await font(pre), manualSize);
    assert.equal(await pre.locator(".tok-number").textContent(), "3");
    await c.shot("codigo-" + layout);
    await p.evaluate(() => { navigator.clipboard.writeText = async text => { window.copied = text; }; });
    await c.btn("Copiar código").click();
    assert.equal(await p.evaluate(() => window.copied), source);
    assert.equal(await field.count(), 0);
    await pre.click();
    assert.equal(await field.inputValue(), source);
    await field.press("Escape");
    const markup = await pre.innerHTML();
    await eventually(async () => {
      const { nodes } = JSON.parse(await c.read(file));
      assert.equal(nodes.length, 1);
      assert.equal(nodes[0].type, "code");
      assert.equal(nodes[0].language, "python");
      assert.equal(nodes[0].text, source);
      assert.equal(nodes[0].codeZoom, 1.2);
    });
    await c.open("Nota.md");
    assert.equal(await p.locator(".code-box-pre code").innerHTML(), markup);
    await c.open(file);
    assert.equal(await pre.innerHTML(), markup);
    assert.equal(await size.inputValue(), "120");
    assert.equal(await font(pre), manualSize);
    if (layout === "canvas") {
      await c.btn("Exportar").click();
      await p.getByLabel("Formato de exportação").selectOption("html");
      await p.locator("dialog input").first().fill("Resultado");
      await p.locator("dialog .primary").click();
      await c.nav("Resultado.html").waitFor();
      const html = await c.read("Resultado.html");
      assert.ok(html.includes("&lt;tag&gt; **texto**"));
      assert.ok(html.includes("tok-keyword"));
      assert.ok(html.includes("--code-scale:1.2"));
    }
    console.log("OK", layout, "código, cópia, equivalência com Markdown, reabertura");
  });
}

await withApp(async c => {
  const file = "Grande.sboard";
  const text = ("const frase = '" + "abc ".repeat(60) + "';\n").repeat(80);
  await c.write(file, JSON.stringify({
    layout: "canvas", edges: [], nodes: [
      { id: "test", type: "code", title: "", text, language: "js", x: 80, y: 100, width: 440, height: 260 },
    ],
  }));
  const p = await c.launch();
  await c.size(1400, 870);
  const box = p.locator(".board-box");
  const pre = box.locator("pre");
  const size = box.locator(".code-size select");
  const font = () => pre.evaluate(el => {
    const surface = el.closest(".box-text-surface");
    return parseFloat(getComputedStyle(el).fontSize) * new DOMMatrix(getComputedStyle(surface).transform).a;
  });
  const assertFits = el => eventually(async () => {
    assert.ok(await el.evaluate(node => {
      node.scrollTo(100, 100);
      return !node.scrollLeft && !node.scrollTop && node.scrollHeight <= node.clientHeight &&
        node.scrollWidth <= node.clientWidth;
    }));
  });
  const resize = async (w, h) => {
    const rect = await box.boundingBox();
    await p.mouse.move(rect.x + rect.width - 6, rect.y + rect.height - 6);
    await p.mouse.down();
    await p.mouse.move(rect.x + w - 6, rect.y + h - 6, { steps: 8 });
    await p.mouse.up();
    await eventually(async () => assert.equal((await box.boundingBox()).width, w));
  };
  await pre.waitFor();
  await assertFits(pre);
  const initial = await font();
  assert.equal(await size.inputValue(), "auto");
  await resize(220, 150);
  await assertFits(pre);
  await eventually(async () => assert.ok(await font() < initial));
  await size.selectOption("150");
  await assertFits(pre);
  const small = await font();
  await resize(600, 340);
  await assertFits(pre);
  await eventually(async () => assert.ok(await font() > small));
  assert.equal(await size.inputValue(), "150");
  await size.selectOption("auto");
  await assertFits(pre);
  await eventually(async () => assert.ok(await font() > initial));
  await pre.click();
  const field = box.locator("textarea");
  assert.equal(await field.inputValue(), text);
  await assertFits(field);
  await field.fill("x = 42");
  await eventually(async () => assert.equal(await field.evaluate(el =>
    getComputedStyle(el.closest(".box-text-surface")).getPropertyValue("--text-fit").trim()), "1"));
  const longLine = "    const data = '" + "x".repeat(1500) + "';";
  await field.fill(longLine);
  await assertFits(field);
  await field.press("Escape");
  assert.equal(await pre.textContent(), longLine);
  await assertFits(pre);
  console.log("OK · ajuste nos dois eixos, tamanho preferido, edição e linhas longas sem rolagem");
});
