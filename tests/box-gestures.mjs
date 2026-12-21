import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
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

for (const layout of ["canvas", "pages"]) await withApp(async c => {
  const file = "Links.sboard", url = "https://example.local/guia";
  await c.write("A.md", "");
  await c.write(file, JSON.stringify({ layout, nodes: [
    { id: "card", type: "markdown", title: "", x: 100, y: 140, width: 340, height: 250,
      text: `[Referência](<${url}> "solaris-card")` },
    { id: "two", type: "markdown", title: "Outro", x: 620, y: 150, width: 305, height: 200, text: "Texto" },
  ], edges: [] }));
  const p = await c.launch();
  const thumbnail = await c.app.evaluate(({ shell, nativeImage }, path) => {
    globalThis.opened = [];
    shell.openExternal = async href => { globalThis.opened.push(href); };
    return Array.from(nativeImage.createFromPath(path).resize({ width: 160 }).toJPEG(90));
  }, fileURLToPath(new URL("../build/icon.png", import.meta.url)));
  const key = createHash("sha256").update(url).digest("hex");
  await c.write("link-thumbnails/" + key + ".jpg", Buffer.from(thumbnail), c.profile);
  await c.size(1400, 850);
  await c.open(file);
  const card = p.locator(".link-card"), other = p.locator('[data-node-id="two"]');
  const opened = () => c.app.evaluate(() => globalThis.opened);
  const positions = () => p.locator(".board-box").evaluateAll(boxes => boxes.map(b => [b.offsetLeft, b.offsetTop]));
  const drag = async (target, dx, dy) => {
    const r = await target.boundingBox();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 8 });
    await p.mouse.up();
  };
  const img = card.locator("img");
  await img.waitFor();
  await p.keyboard.press("h");
  await p.locator(".board-viewport.pan-ready").waitFor();
  await drag(card, 0, -45);
  assert.equal(await p.locator(".board-viewport").evaluate(el => el.scrollTop), 45);
  await p.keyboard.press("v");
  if (layout === "pages") {
    await c.btn("Conectar boxes").click();
    await c.btn("Selecionar").click();
    assert.equal(await p.locator(".pick-connection").count(), 0);
  }
  await drag(img, 60, 40);
  assert.deepEqual(await positions(), [[160, 180], [620, 150]]);
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.deepEqual(await positions(), [[100, 140], [620, 150]]));
  await p.keyboard.press("Meta+Shift+z");
  await eventually(async () => assert.deepEqual(await positions(), [[160, 180], [620, 150]]));
  await other.locator(".board-box-head").click({ position: { x: 9, y: 17 } });
  await card.click({ modifiers: ["Shift"] });
  assert.equal(await p.locator(".board-box.selected").count(), 2);
  await drag(card.locator("strong"), -30, 25);
  assert.deepEqual(await positions(), [[130, 205], [590, 175]]);
  await card.click({ modifiers: ["Shift"] });
  await p.keyboard.down("Space");
  const viewport = p.locator(".board-viewport.pan-ready");
  await viewport.waitFor();
  const scroll = () => viewport.evaluate(el => el.scrollTop);
  const before = await scroll();
  await drag(card, 0, -60);
  await eventually(async () => assert.equal(await scroll(), before + 60));
  await p.keyboard.up("Space");
  assert.equal(await p.locator(".board-box.selected").getAttribute("data-node-id"), "two");
  await p.keyboard.press("Shift+ArrowRight");
  await p.keyboard.press("Shift+ArrowRight");
  const expected = [[130, 205], [layout === "pages" ? 631 : 670, 175]];
  assert.deepEqual(await positions(), expected);
  await c.nav(file).click({ button: "right" });
  const items = p.locator('[role="menu"] button:enabled');
  await items.first().waitFor();
  await p.keyboard.press("ArrowDown");
  assert.ok(await items.nth(1).evaluate(el => el.matches(":focus")));
  await p.keyboard.press("End");
  assert.ok(await items.last().evaluate(el => el.matches(":focus")));
  await p.keyboard.press("Escape");
  assert.equal(await items.count(), 0);
  assert.deepEqual(await positions(), expected);
  assert.deepEqual(await opened(), []);
  await img.click();
  await eventually(async () => assert.deepEqual(await opened(), [url]));
  const zoom = c.btn("Redefinir zoom");
  await p.keyboard.press("Meta+-");
  assert.equal(await zoom.innerText(), "85%");
  await c.btn("Aumentar zoom").click();
  assert.equal(await zoom.innerText(), "100%");
  await p.keyboard.press("Meta+=");
  assert.equal(await zoom.innerText(), "115%");
  await c.btn("Diminuir zoom").click();
  assert.equal(await zoom.innerText(), "100%");
  if (layout === "pages") {
    await c.btn("Mão").click();
    await c.btn("Grade Bento").click();
    await p.locator(".board-bento").waitFor();
    assert.equal(await p.locator(".pan-ready").count(), 0);
    await p.keyboard.press("h");
    await img.click();
    await eventually(async () => assert.deepEqual(await opened(), [url, url]));
  }
  await c.close();
  assert.deepEqual(JSON.parse(await c.read(file)).nodes.map(n => [n.x, n.y]), expected);
  console.log("OK ·", layout, "cartão com imagem, arraste, grupo, navegação, teclado e clique");
});

await withApp(async c => {
  const file = "Páginas.sboard";
  await c.write(file, JSON.stringify({ layout: "pages", nodes: [0, 1].map(i => ({
    id: String(i), type: "markdown", text: "Bloco " + i,
    x: 330, y: 1450 + i * 210, width: 500, height: 185,
  })), edges: [] }));
  const p = await c.launch();
  await c.size(1600, 900);
  const boxes = p.locator(".board-box");
  await boxes.first().locator(".board-box-head").click({ position: { x: 9, y: 17 } });
  await p.keyboard.press("Meta+a");
  const toolbar = p.locator(".board-selection-bar");
  await toolbar.getByTitle("Alinhar em linha horizontal").click();
  const inPage = () => boxes.evaluateAll(nodes => nodes.every(el =>
    el.offsetLeft >= 24 && el.offsetLeft + el.offsetWidth <= 960 - 24));
  assert.ok(await inPage());
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.equal(await boxes.last().evaluate(el => el.offsetTop), 1660));
  await p.keyboard.press("Meta+d");
  await eventually(async () => assert.equal(await boxes.count(), 4));
  assert.ok(await inPage());
  assert.ok(await p.locator(".board-box.selected").first().evaluate(el => {
    const view = el.closest(".board-viewport").getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return box.bottom <= view.bottom + 1 && box.top >= view.top - 1 && el.offsetTop > 800;
  }));
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.equal(await boxes.count(), 2));
  assert.equal(await toolbar.count(), 0);
  await c.close();
  assert.equal(JSON.parse(await c.read(file)).nodes.length, 2);
  console.log("OK · alinhamento, duplicação na página visível e seleção ao desfazer");
});
