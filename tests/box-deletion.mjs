import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async (c) => {
  const file = "Quadro.sboard";
  await c.write(file, JSON.stringify({
    layout: "canvas",
    nodes: [
      { id: "note", type: "markdown", title: "Ideia", text: "Anotação", x: 110, y: 150, width: 310, height: 215 },
      { id: "post", type: "sticky", title: "Post-it", backgroundColor: "#fff0aa", text: "abc", x: 540, y: 150, width: 230, height: 190 },
    ],
    edges: [{ id: "link", fromNode: "note", toNode: "post" }],
  }));
  const p = await c.launch();
  await c.size(1400, 850);
  await p.locator(".canvas-rail").waitFor();
  const note = p.locator('[data-node-id="note"]');
  const post = p.locator('[data-node-id="post"]');
  const sticky = post.locator(".sticky-text");
  const trash = note.getByRole("button", { name: "Remover box" });
  const visible = (button) => button.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return el.checkVisibility({ checkOpacity: true }) &&
      el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });

  await sticky.click();
  await sticky.click();
  await sticky.press("End");
  await note.locator(".board-box-head").click({ position: { x: 9, y: 15 } });
  await p.mouse.move(2, 2);
  assert.ok(await visible(trash));
  await c.shot("selected-box");
  await p.keyboard.press("Backspace");
  await note.waitFor({ state: "detached" });
  assert.equal(await sticky.innerText(), "abc");
  await eventually(async () => {
    const saved = JSON.parse(await c.read(file));
    assert.deepEqual(saved.nodes.map((n) => n.id), ["post"]);
    assert.deepEqual(saved.edges, []);
  });
  const undo = async () => {
    await p.keyboard.press("Meta+z");
    await note.waitFor();
    await post.waitFor();
    await p.locator(".board-edge-line").first().waitFor({ state: "attached" });
  };
  await undo();

  const title = note.locator(".box-title-input");
  await title.click();
  await p.keyboard.press("Delete");
  await note.waitFor({ state: "detached" });
  await undo();

  await sticky.click();
  await p.mouse.move(2, 2);
  assert.ok(await visible(post.getByRole("button", { name: "Remover box" })));
  await p.keyboard.press("Delete");
  await post.waitFor({ state: "detached" });
  await undo();

  await sticky.click();
  await sticky.click();
  await sticky.press("Meta+ArrowLeft");
  await sticky.press("ArrowRight");
  await p.keyboard.press("Delete");
  assert.equal(await sticky.innerText(), "ac");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Backspace");
  await post.waitFor({ state: "detached" });
  await undo();

  await note.locator(".box-md-preview").dblclick();
  const editor = note.locator(".box-textarea");
  await editor.evaluate((el) => el.setSelectionRange(1, 1));
  await p.keyboard.press("Backspace");
  assert.equal(await editor.inputValue(), "notação");
  await p.keyboard.press("Escape");
  await editor.waitFor({ state: "detached" });
  await title.click();
  await title.evaluate((el) => el.setSelectionRange(1, 1));
  await p.keyboard.press("Backspace");
  assert.equal(await title.inputValue(), "deia");
  await p.mouse.move(2, 2);
  assert.ok(await visible(trash));
  await trash.click();
  await note.waitFor({ state: "detached" });
  await undo();

  await note.click();
  await post.locator(".board-box-head").click({ position: { x: 9, y: 15 }, modifiers: ["Shift"] });
  assert.equal(await p.locator(".board-box.selected").count(), 2);
  await p.keyboard.press("Delete");
  await p.locator(".board-box").first().waitFor({ state: "detached" });
  await undo();

  if (!(await c.btn("Grade Bento").isVisible())) await c.btn("Visualização e abas").click();
  for (const layout of ["Grade Bento", "Páginas"]) {
    await c.btn(layout).click();
    await p.getByRole("button", { name: layout, pressed: true }).waitFor();
    await note.locator(".board-box-head").click({ position: { x: 9, y: 15 } });
    assert.ok(await visible(trash));
    await p.keyboard.press("Delete");
    await note.waitFor({ state: "detached" });
    await undo();
    await trash.click();
    await note.waitFor({ state: "detached" });
    await undo();
  }
  console.log("OK · lixeira, exclusão por teclado, edição protegida e restauração de conexões");
});
