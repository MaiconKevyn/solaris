import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";
import { columnPatch, columnTracks } from "../src/boardMarkdown.mjs";

async function checkWidths(row, expected) {
  await eventually(async () => {
    const actual = await row.evaluate(el => Array.from(el.querySelectorAll(".markdown-cell"),
      cell => cell.getBoundingClientRect().width * 100 / el.getBoundingClientRect().width));
    assert.equal(actual.length, expected.length);
    expected.forEach((percent, i) =>
      assert.ok(Math.abs(actual[i] - percent) < .35, actual + " vs " + expected));
  }, 2500);
}

async function drag(row, index, percent, cancel = false) {
  const page = row.page();
  const grip = row.locator(".markdown-divider").nth(index);
  await grip.hover();
  const r = await row.boundingBox();
  const handle = await grip.boundingBox();
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * percent / 100, handle.y + handle.height / 2, { steps: 10 });
  assert.equal(await grip.getAttribute("data-resizing"), "true");
  if (cancel) await page.keyboard.press("Escape");
  await page.mouse.up();
}

for (const layout of ["canvas", "pages", "grid"]) await withApp(async c => {
  const file = "Chile.sboard";
  const node = {
    id: "trip", type: "markdown", title: "Roteiro", x: 75, y: 115, width: 810, height: 390,
    ...columnPatch(["## Santiago\n\n[Parque](<https://guia.local/parque> \"solaris-card\")",
      "## Valparaíso\n\n- [ ] Reservar", "## Viña del Mar"]),
  };
  await c.write(file, JSON.stringify({ layout, nodes: [node], edges: [] }));
  const p = await c.launch();
  await c.size(1490, 840);
  await c.open(file);
  const box = p.locator(".board-box");
  const row = box.locator(".markdown-row");
  const divider = row.getByRole("separator").first();
  const saved = async () => JSON.parse(await c.read(file)).nodes[0];
  const equal = [100 / 3, 100 / 3, 100 / 3];
  await checkWidths(row, equal);
  await drag(row, 0, 44);
  await checkWidths(row, [44, 100 / 3 * 2 - 44, 100 / 3]);
  await drag(row, 1, 75);
  await checkWidths(row, [44, 31, 25]);
  await drag(row, 0, 18, true);
  await checkWidths(row, [44, 31, 25]);
  await p.keyboard.press("Meta+z");
  await checkWidths(row, [44, 100 / 3 * 2 - 44, 100 / 3]);
  await p.keyboard.press("Meta+Shift+z");
  await checkWidths(row, [44, 31, 25]);
  await divider.dblclick();
  await checkWidths(row, equal);
  await p.keyboard.press("Meta+z");
  await checkWidths(row, [44, 31, 25]);
  await divider.press("Shift+ArrowLeft");
  await checkWidths(row, [39, 36, 25]);
  assert.equal(await box.locator(".box-textarea").count(), 0);
  await eventually(async () => assert.ok((await saved()).markdownWidths?.[3]));
  const before = await saved();
  assert.deepEqual([before.x, before.y, before.width, before.height, before.text, before.markdownBreaks],
    [node.x, node.y, node.width, node.height, node.text, node.markdownBreaks]);
  if (layout === "canvas") {
    await p.keyboard.press("Meta+-");
    await drag(row, 1, 66);
    await checkWidths(row, [39, 27, 34]);
    const handle = box.locator('[data-direction="se"]');
    await handle.hover();
    const corner = await handle.boundingBox();
    await p.mouse.down();
    await p.mouse.move(corner.x + 147, corner.y + 43, { steps: 10 });
    await p.mouse.up();
    await eventually(async () => assert.ok((await saved()).width > node.width + 100));
    await checkWidths(row, [39, 27, 34]);
    await c.btn("Dividido").click();
    await drag(row, 0, 36);
    await checkWidths(row, [36, 30, 34]);
    assert.equal(await box.locator(".pane-divider").getAttribute("aria-valuenow"), "50");
    await c.btn("Dividido").click();
    const count = p.getByLabel("Colunas de Markdown");
    await count.selectOption("2");
    await checkWidths(row, [50, 50]);
    await drag(row, 0, 62);
    await checkWidths(row, [62, 38]);
    await count.selectOption("3");
    await checkWidths(row, [36, 30, 34]);
    await row.locator(".move-card").press("ArrowRight");
    await row.locator(".markdown-cell").nth(1).locator(".link-card").waitFor();
    await checkWidths(row, [36, 30, 34]);
    await c.shot("larguras");
  }
  await c.close();
  const reopened = await c.launch();
  const restored = reopened.locator(".markdown-row");
  await checkWidths(restored, layout === "canvas" ? [36, 30, 34] : [39, 36, 25]);
  if (layout === "canvas") {
    const { markdownWidths } = await saved();
    assert.ok(Math.abs(markdownWidths[2][0] - 62) < .35);
    await c.btn("Exportar").click();
    await reopened.getByLabel("Formato de exportação").selectOption("html");
    await reopened.locator("dialog input").first().fill("Viagem");
    await reopened.locator("dialog .primary").click();
    await reopened.locator("dialog").waitFor({ state: "detached" });
    assert.ok((await c.read("Viagem.html")).includes(columnTracks(3, markdownWidths[3])));
  }
  console.log("OK ·", layout, "larguras, arraste, cancelamento, histórico, teclado e reabertura");
});
