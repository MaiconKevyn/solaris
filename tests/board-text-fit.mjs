import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const file = "Fracsun.sboard";
  const style = { size: 20, font: "system", align: "center", bold: false };
  const nodes = [
    { id: "label", type: "shape", shape: "rectangle", title: "Fracsun",
      titleStyle: style, backgroundColor: "#3169b0", ink: "#ffffff" },
    { id: "note", type: "sticky", title: "Post-it", text: "Fracsun",
      textStyle: style, backgroundColor: "#fff0aa" },
  ].map((node, i) => ({ ...node, x: 180 + i * 310, y: 200, width: 180, height: 134 }));
  await c.write(file, JSON.stringify({ layout: "canvas", nodes, edges: [] }));
  const p = await c.launch();
  await c.size(1280, 800);
  const box = id => p.locator(`[data-node-id="${id}"]`);
  const saved = async () => JSON.parse(await c.read(file)).nodes;
  const check = async frame => eventually(async () => {
    const state = await frame.locator(".cm-line, .shape-label > span, .sticky-body > .sticky-text").evaluate(el => {
      const text = new Range();
      text.selectNodeContents(el);
      const r = text.getBoundingClientRect();
      const b = el.closest(".board-box").getBoundingClientRect();
      return [getComputedStyle(el).fontSize, text.getClientRects().length,
        Math.abs(r.left + r.right - b.left - b.right) < 1, r.top >= b.top && r.bottom <= b.bottom];
    });
    assert.deepEqual(state, ["20px", 1, true, true]);
  });
  await p.locator(".shape-label").waitFor();
  await p.evaluate(() => document.fonts.ready);
  for (const { id } of nodes) {
    const frame = box(id);
    await check(frame);
    const handle = await frame.locator('[data-direction="se"]').boundingBox();
    const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x - 90, y - 96, { steps: 8 });
    await p.mouse.up();
    await eventually(async () => assert.equal((await frame.boundingBox()).height, 38));
    await check(frame);
    await p.keyboard.press("Meta+z");
    await eventually(async () => assert.equal((await frame.boundingBox()).height, 134));
  }
  await p.keyboard.press("Meta+-");
  await eventually(async () => assert.ok((await box("label").boundingBox()).width < 180));
  for (const { id, x, y, width, height } of nodes) {
    const frame = box(id);
    await frame.click();
    assert.deepEqual(await frame.evaluate(el => [el.offsetLeft, el.offsetTop]), [x, y]);
    await c.btn("Ajustar ao texto").click();
    await eventually(async () => {
      const result = (await saved()).find(n => n.id === id);
      assert.ok(result.width >= 75 && result.width < 90 && result.height <= 40, JSON.stringify(result));
      assert.equal(result.x + result.width / 2, x + width / 2);
      assert.equal(result.y + result.height / 2, y + height / 2);
    });
    await check(frame);
    // Repeating the action must not shrink again or create another undo step.
    await c.btn("Ajustar ao texto").click();
    await p.keyboard.press("Meta+z");
    await eventually(async () => assert.equal((await saved()).find(n => n.id === id).width, width));
    await p.keyboard.press("Meta+Shift+z");
    await eventually(async () => assert.ok((await saved()).find(n => n.id === id).width < 90));
    await check(frame);
  }
  for (const { id } of nodes) {
    const frame = box(id);
    await frame.hover();
    assert.ok(await frame.evaluate(el => {
      const r = el.getBoundingClientRect();
      return !document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        .closest(".connection-port, .box-resize-handle");
    }), id);
  }
  await box("label").dblclick();
  await box("label").locator(".shape-title").waitFor();
  await check(box("label"));
  await p.keyboard.press("Escape");
  await c.shot("fracsun");
  await c.btn("Exportar").click();
  await p.getByLabel("Formato de exportação").selectOption("html");
  await p.locator("dialog .primary").click();
  await c.nav("Fracsun.html").waitFor();
  const html = await c.read("Fracsun.html");
  assert.deepEqual(await p.evaluate(html => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return [doc.querySelector(".shape-label").style.fontSize, doc.querySelector(".sticky-text").textContent,
      doc.querySelector(".export-box-head") === null];
  }, html), ["20px", "Fracsun", true]);
  await c.close();
  await c.launch();
  await c.open(file);
  for (const { id } of nodes) await check(c.page.locator(`[data-node-id="${id}"]`));
  console.log("OK · Fracsun, margens, zoom, ajuste ao texto, edição, desfazer, refazer, HTML e reabertura");
});
