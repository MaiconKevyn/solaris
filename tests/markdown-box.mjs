import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

for (const layout of ["canvas", "grid", "pages"]) {
  await withApp(async c => {
    const file = "Quadro.sboard";
    await c.write(file, JSON.stringify({
      layout,
      nodes: ["a", "b"].map((id, i) => ({
        id, type: "markdown", title: i ? "" : "Título", text: "**Texto**",
        x: 90 + 380 * i, y: 130, width: 320, height: 220,
      })),
      edges: [],
    }));
    const p = await c.launch();
    await c.size(1400, 850);
    p.setDefaultTimeout(5000);
    const a = p.locator('.board-box[data-node-id="a"]');
    const b = p.locator('.board-box[data-node-id="b"]');
    const editor = a.locator(".box-textarea");
    const height = box => box.locator(".board-box-head").evaluate(el => el.offsetHeight);
    assert.ok(await height(b) < await height(a));
    await a.locator("strong").click();
    assert.equal(await editor.inputValue(), "**Texto**");
    assert.ok(await editor.evaluate(el => el === document.activeElement));
    await editor.fill("## Leitura");
    await a.getByTitle("Aumentar zoom do box Markdown").click();
    assert.ok(await editor.isVisible());
    await b.locator("strong").click();
    assert.equal(await a.locator("h2").innerText(), "Leitura");
    await b.locator(".box-textarea").fill("*Outra*");
    await a.locator(".board-box-head").click({ position: { x: 9, y: 15 } });
    assert.equal(await b.locator("em").innerText(), "Outra");
    const title = a.locator(".box-title-input");
    await title.click();
    await title.fill("");
    await a.locator(".box-md-preview").click();
    assert.equal(await height(a), await height(b));
    assert.equal(await editor.inputValue(), "## Leitura");
    await p.locator(".board-viewport").click({ position: { x: 8, y: 8 } });
    assert.equal(await a.locator("h2").innerText(), "Leitura");
    await eventually(async () => {
      const [saved] = JSON.parse(await c.read(file)).nodes;
      assert.equal(saved.title, "");
      assert.equal(saved.text, "## Leitura");
    });
    await a.locator(".board-box-head").hover({ position: { x: 65, y: 13 } });
    await a.getByTitle("Formatar título do box").click();
    await a.locator(".box-title-popover input").fill("Recuperado");
    assert.ok(await height(a) > await height(b));
    console.log("OK", layout, "edição, leitura, título compacto e restauração");
  });
}
