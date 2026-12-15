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
    await title.click();
    await p.keyboard.press("Meta+a");
    await p.keyboard.type("Teste");
    assert.equal(await title.inputValue(), "Teste");
    console.log("OK", type, "movimento, tamanho, persistência e edição");
  });
}
