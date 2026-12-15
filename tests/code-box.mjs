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
    await p.keyboard.insertText(source);
    await box.getByLabel("Linguagem do bloco").selectOption("python");
    await p.locator(".board-viewport").click({ position: { x: 8, y: 8 } });
    assert.equal(await pre.textContent(), source);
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
    });
    await c.open("Nota.md");
    assert.equal(await p.locator(".code-box-pre code").innerHTML(), markup);
    await c.open(file);
    assert.equal(await pre.innerHTML(), markup);
    if (layout === "canvas") {
      await c.btn("Exportar").click();
      await p.getByLabel("Formato de exportação").selectOption("html");
      await p.locator("dialog input").first().fill("Resultado");
      await p.locator("dialog .primary").click();
      await c.nav("Resultado.html").waitFor();
      const html = await c.read("Resultado.html");
      assert.ok(html.includes("&lt;tag&gt; **texto**"));
      assert.ok(html.includes("tok-keyword"));
    }
    console.log("OK", layout, "código, cópia, equivalência com Markdown, reabertura");
  });
}
