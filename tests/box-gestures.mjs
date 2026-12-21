import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

for (const type of ["Excalidraw", "HTML"]) {
  await withApp(async (c) => {
    const file = "Quadro.sboard";
    await c.write(file, JSON.stringify({ layout: "canvas", nodes: [], edges: [] }));
    const p = await c.launch();
    await c.size(1400, 900);
    await c.btn("Mais tipos de box").click();
    await p.locator(".canvas-add-menu").getByRole("button", { name: type }).click();
    const box = p.locator(".board-box.selected");
    const title = box.locator(".box-title-input");
    await title.hover();
    const drag = async (x, y) => {
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x + 60, y + 40, { steps: 10 });
      await p.mouse.up();
    };
    const before = await box.boundingBox();
    const t = await title.boundingBox();
    await drag(Math.round(t.x + t.width / 2), Math.round(t.y + t.height / 2));
    const moved = await box.boundingBox();
    // Inside the original 12px corner, independently of the visual handle size.
    await drag(moved.x + moved.width - 9, moved.y + moved.height - 9);
    await eventually(async () => {
      const after = await box.boundingBox();
      assert.deepEqual({
        move: [moved.x - before.x, moved.y - before.y],
        resize: [after.width - moved.width, after.height - moved.height],
      }, { move: [60, 40], resize: [60, 40] });
      const [saved] = JSON.parse(await c.read(file)).nodes;
      assert.deepEqual([saved.width, saved.height], [after.width, after.height]);
      assert.deepEqual([saved.x, saved.y], await box.evaluate(el => [el.offsetLeft, el.offsetTop]));
    });
    // Force release in the same task as movement, before any frame can run.
    // The release position differs from the last sample.
    const expected = await box.locator(".board-box-head").evaluate(header => {
      const frame = header.closest(".board-box");
      const { x, y } = header.getBoundingClientRect();
      const start = { clientX: x + 9, clientY: y + 13, bubbles: true, button: 0 };
      const final = [frame.offsetLeft + 30, frame.offsetTop + 20];
      header.dispatchEvent(new MouseEvent("mousedown", start));
      for (const [type, dx, dy] of [["pointermove", 7, 4], ["pointerup", 30, 20]]) {
        window.dispatchEvent(new PointerEvent(type, {
          isPrimary: true, clientX: start.clientX + dx, clientY: start.clientY + dy,
        }));
      }
      return final;
    });
    await eventually(async () => {
      const [saved] = JSON.parse(await c.read(file)).nodes;
      assert.deepEqual([saved.x, saved.y], expected);
      assert.deepEqual(await box.evaluate(el => [el.offsetLeft, el.offsetTop]), expected);
    });
    await title.click();
    await p.keyboard.press("Meta+a");
    await p.keyboard.type("Teste");
    assert.equal(await title.inputValue(), "Teste");
    console.log("OK", type, "movimento, tamanho, persistência e edição");
  });
}

await withApp(async c => {
  const file = "Tamanhos.sboard";
  const types = ["sticky", "markdown", "code", "excalidraw", "image", "pdf", "html", "mermaid", "youtube"];
  const nodes = types.map((type, i) => ({
    id: type, type, x: 60 + (i % 3) * 315, y: 50 + Math.floor(i / 3) * 206,
    width: 265, height: 190, title: type === "sticky" ? "Post-it" : type,
    text: type === "mermaid" ? "flowchart LR\nA --> B" : "Ideia para amanhã",
  }));
  await c.write(file, JSON.stringify({ layout: "canvas", nodes, edges: [] }));
  const p = await c.launch();
  await c.size(1400, 900);
  const box = type => p.locator(`[data-node-id="${type}"]`);
  const resize = async (type, width, height) => {
    const frame = box(type);
    const handle = frame.locator('[data-direction="se"]');
    const before = await frame.boundingBox();
    const r = await handle.boundingBox();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    assert.ok(await handle.evaluate(el => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el;
    }), type);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + width - before.width, y + height - before.height, { steps: 5 });
    await p.mouse.up();
    await eventually(async () => {
      assert.deepEqual(await frame.boundingBox(), { ...before, width, height }, type);
    }, 1500);
  };
  const field = box("sticky").locator(".sticky-text");
  const font = () => field.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
  await field.waitFor();
  await p.evaluate(() => document.fonts.ready);
  const original = await font();
  for (const type of types) {
    await resize(type, 84, 61);
    const body = await box(type).locator(".board-box-body").boundingBox();
    assert.ok(body.height > 30 && body.width <= 84, type);
  }
  const small = await font();
  assert.ok(small > 0 && small < original);
  await c.shot("boxes-compactos");
  await resize("sticky", 1, 1);
  await resize("sticky", 305, 202);
  await eventually(async () => assert.equal(await font(), original));
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.equal((await box("sticky").boundingBox()).width, 1));
  await p.keyboard.press("Meta+Shift+z");
  await eventually(async () => assert.equal((await box("sticky").boundingBox()).width, 305));
  const text = "Revisar o relatório com a equipe.\n".repeat(10);
  await field.click();
  await field.press("Meta+a");
  await p.keyboard.insertText(text);
  await resize("sticky", 120, 90);
  const fitted = await font();
  assert.ok(fitted > 0 && fitted < small);
  assert.ok(await field.evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth));
  await eventually(async () => {
    const saved = JSON.parse(await c.read(file)).nodes;
    assert.equal(saved[0].text, text);
    for (const n of saved) assert.deepEqual([n.width, n.height], n.type === "sticky" ? [120, 90] : [84, 61]);
  });
  await c.close();
  const reopened = await c.launch();
  const restored = reopened.locator(".sticky-text");
  assert.equal(await restored.textContent(), text);
  await reopened.evaluate(() => document.fonts.ready);
  await eventually(async () => assert.equal(await restored.evaluate(el => parseFloat(getComputedStyle(el).fontSize)), fitted));
  console.log("OK · nove formatos compactos, post-it em 1 × 1, ampliação, desfazer, refazer e reabertura");
});

await withApp(async c => {
  const file = "Canvas.sboard";
  await c.write(file, JSON.stringify({
    layout: "canvas",
    nodes: [
      { id: "post", type: "sticky", title: "Post-it", text: "Sol e chuva", x: 60, y: 145, width: 265, height: 205 },
      { id: "photo", type: "image", title: "", customTitle: true, file: "Foto.png", x: 465, y: 145, width: 340, height: 300 },
    ],
    edges: [{ id: "link", fromNode: "photo", toNode: "post" }],
  }));
  await c.write("Foto.png", await readFile(new URL("../build/icon.png", import.meta.url)));
  const p = await c.launch();
  await c.size(1380, 850);
  await c.open(file);
  const post = p.locator('[data-node-id="post"]');
  const photo = p.locator('[data-node-id="photo"]');
  const text = post.locator(".sticky-text");
  const drag = async (box, target, dx, dy) => {
    const before = await box.boundingBox();
    const r = await target.boundingBox();
    const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 8 });
    await p.mouse.up();
    await eventually(async () => assert.deepEqual(await box.boundingBox(),
      { ...before, x: before.x + dx, y: before.y + dy }), 1500);
  };
  await c.btn("Mão").click();
  await c.btn("Grade Bento").click();
  await c.btn("Canvas Livre").click();
  await p.locator('.canvas-rail button:first-child[aria-pressed=true]').waitFor();
  await photo.locator("img").waitFor();
  await drag(photo, photo.locator("img"), 55, 35);
  await drag(post, text, 45, 30);
  await drag(post, text.locator(".cm-line"), 20, 15);
  assert.equal(await text.evaluate(el => el.matches(":focus")), false);
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.equal(await post.evaluate(el => el.offsetLeft), 105));
  await photo.click();
  await text.click();
  assert.equal(await text.evaluate(el => el.matches(":focus")), false);
  const point = await text.locator(".cm-line").evaluate(el => {
    const range = document.createRange();
    range.setStart(el.firstChild, 3);
    range.collapse(true);
    const r = range.getBoundingClientRect();
    return [r.left, r.top + r.height / 2];
  });
  await p.mouse.click(...point);
  assert.equal(await text.evaluate(el => el.matches(":focus")), true);
  await p.keyboard.insertText("!");
  await p.keyboard.press("Escape");
  await drag(post, text, 10, 25);
  await c.close();
  const saved = JSON.parse(await c.read(file));
  assert.equal(saved.nodes[0].text, "Sol! e chuva");
  assert.deepEqual(saved.nodes.map(n => [n.x, n.y]), [[115, 200], [520, 180]]);
  assert.equal(saved.edges.length, 1);
  const reopened = await c.launch();
  await reopened.locator(".sticky-text").waitFor();
  assert.equal(await reopened.locator(".sticky-text").textContent(), "Sol! e chuva");
  console.log("OK · arraste pelo conteúdo, seleção, edição no segundo clique, desfazer e reabertura");
});
