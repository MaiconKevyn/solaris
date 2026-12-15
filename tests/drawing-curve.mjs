import { withApp, eventually } from "./app-fixture.mjs";
import assert from "node:assert/strict";

await withApp(async (c) => {
  const name = "Fluxo.excalidraw";
  await c.write(
    name,
    JSON.stringify({ type: "excalidraw", version: 2, elements: [], appState: {}, files: {} }),
  );
  await c.write("Outra.md", "Outra");
  const p = await c.launch();
  // Keep the physical pointer from interrupting Playwright drags on macOS.
  await c.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setIgnoreMouseEvents(true),
  );
  await c.size(1440, 900);
  await c.open(name);
  const canvas = p.locator("canvas.interactive").first();
  await canvas.waitFor();
  const read = async () => JSON.parse(await c.read(name)).elements.filter((e) => !e.isDeleted);
  const drag = async (x, y, a, b) => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(a, b, { steps: 32 });
    await p.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
    await p.mouse.up();
  };
  const bounds = await canvas.boundingBox();
  await p.mouse.click(bounds.x + bounds.width / 2, bounds.y + 200);
  const y = bounds.y + Math.round(bounds.height * 0.5);
  const [a, b] = [0.24, 0.74].map((f) => bounds.x + Math.round(bounds.width * f));
  for (const x of [a, b]) {
    await p.keyboard.press("r");
    await drag(x - 70, y - 40, x + 70, y + 40);
  }
  await p.mouse.click(a, y + 140);
  await p.mouse.move(a, y);
  const port = await p.locator(".di-port").nth(1).boundingBox();
  await drag(port.x + port.width / 2, port.y + port.height / 2, b, y);
  const arrow = async () => (await read()).find((e) => e.type === "arrow");
  const original = await eventually(async () => {
    const link = await arrow();
    assert.ok(link?.startBinding && link.endBinding);
    return link;
  });

  // Edit immediately, before reopening the file can normalize the arrow.
  const mid = (a + b) / 2;
  await p.mouse.click(mid - 30, y);
  const checkCurve = (dx, dy) => eventually(async () => {
    const link = await arrow();
    assert.equal(link.id, original.id);
    assert.equal(link.roundness?.type, 2);
    assert.equal(link.startBinding.elementId, original.startBinding.elementId);
    assert.equal(link.endBinding.elementId, original.endBinding.elementId);
    // Native undo re-intersects both bindings with the box outlines.
    assert.ok(Math.hypot(link.x - original.x, link.y - original.y) < 2);
    assert.equal(link.points.length, 3);
    assert.deepEqual(link.points[0], [0, 0]);
    assert.ok(Math.hypot(
      link.x + link.points[2][0] - original.x - original.points[1][0],
      link.y + link.points[2][1] - original.y - original.points[1][1],
    ) < 2);
    assert.ok(Math.abs(link.x + link.points[1][0] + bounds.x - mid - dx) <= 1);
    assert.ok(Math.abs(link.y + link.points[1][1] + bounds.y - y - dy) <= 1);
  });
  await drag(mid, y, mid, y - 100);
  await checkCurve(0, -100);
  await drag(mid, y - 100, mid + 40, y + 90);
  await checkCurve(40, 90);
  await c.shot("curve");
  await p.keyboard.press("Meta+z");
  await checkCurve(0, -100);
  await p.keyboard.press("Meta+Shift+z");
  await checkCurve(40, 90);
  await c.open("Outra.md");
  await c.open(name);
  await canvas.waitFor();
  await p.mouse.click(mid, y - 160);
  await p.keyboard.press("r");
  await drag(mid - 40, y + 170, mid + 40, y + 210);
  await eventually(async () => assert.equal((await read()).length, 4));
  await checkCurve(40, 90);
});
