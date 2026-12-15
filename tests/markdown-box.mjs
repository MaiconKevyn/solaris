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
    const controls = layout === "canvas" ? p.locator(".canvas-format") : a;
    const size = controls.locator(".markdown-size select");
    const zoom = el => el.evaluate(node => Number(getComputedStyle(node).zoom));
    const before = await a.boundingBox();
    await controls.getByTitle("Aumentar texto do box Markdown").click();
    assert.equal(await zoom(editor), 1.05);
    await controls.getByTitle("Diminuir texto do box Markdown").click();
    assert.equal(await zoom(editor), 1);
    await size.selectOption("80");
    assert.equal(await zoom(editor), 0.8);
    assert.deepEqual(await a.boundingBox(), before);
    assert.equal(await zoom(b.locator(".prose")), 1);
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
    const prose = a.locator(".prose");
    assert.equal(await zoom(prose), 0.8);
    if (layout !== "grid") {
      const rect = await a.boundingBox();
      await p.mouse.move(rect.x + rect.width - 6, rect.y + rect.height - 6);
      await p.mouse.down();
      await p.mouse.move(rect.x + 130, rect.y + 64, { steps: 10 });
      await p.mouse.up();
      const resized = await a.boundingBox();
      assert.deepEqual([resized.width, resized.height], [136, 70]);
      assert.equal(await zoom(prose), 0.8);
      assert.equal(await size.inputValue(), "80");
      await c.shot("markdown-size");
    }
    await eventually(async () => {
      const [saved] = JSON.parse(await c.read(file)).nodes;
      assert.equal(saved.markdownZoom, 0.8);
      if (layout !== "grid") assert.deepEqual([saved.width, saved.height], [136, 70]);
      assert.equal(saved.title, "");
      assert.equal(saved.text, "## Leitura");
    });
    await a.locator(".board-box-head").hover({ position: { x: 42, y: layout === "grid" ? 13 : 5 } });
    await a.getByTitle("Formatar título do box").click();
    await a.locator(".box-title-popover input").fill("Recuperado");
    assert.ok(await height(a) > await height(b));
    console.log("OK", layout, "edição, leitura, título compacto e restauração");
  });
}
