import assert from "node:assert/strict";
import { newCell, newNotebook } from "../desktop/notebook.mjs";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const file = "Gestos.ipynb";
  const book = newNotebook();
  const code = book.cells[0];
  code.source = "print(1)";
  code.outputs = [{ output_type: "stream", name: "stdout", text: ["1\n"] }];
  const text = { ...newCell("markdown"), source: "Primeiro **teste**", metadata: { tags: ["A"] } };
  const image = { ...newCell("markdown"), source: "![Figura](attachment:figura.svg)",
    attachments: { "figura.svg": { "image/svg+xml":
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="90"><rect width="300" height="90" fill="red"/></svg>' } } };
  book.cells.push(text, image);
  await c.write(file, JSON.stringify(book));
  const p = await c.launch();
  await c.size(1350, 900);
  const cell = n => p.locator('[data-cell-id="' + n.id + '"]');
  const words = cell(text).locator("strong");
  const input = cell(text).locator(".nb-text");
  const order = () => p.locator(".nb-sheet > [data-cell-id]").evaluateAll(nodes => nodes.map(n => n.dataset.cellId));
  await words.click();
  assert.equal(await input.count(), 0);
  await p.mouse.move(2, 2);
  await words.click();
  await input.waitFor();
  await eventually(async () => assert.ok(await input.evaluate(el => el.matches(":focus"))));
  assert.ok(await input.evaluate(el => el.selectionStart > 10 && el.selectionEnd < el.value.length));
  await input.press("Escape");
  await words.waitFor();
  await cell(text).hover();
  await cell(text).locator(".nb-grip").dragTo(cell(code), { targetPosition: { x: 90, y: 4 } });
  await eventually(async () => assert.deepEqual(await order(), [text.id, code.id, image.id]), 1500);
  await cell(image).locator(".nb-image img").dragTo(cell(text), { targetPosition: { x: 42, y: 3 } });
  await eventually(async () => assert.deepEqual(await order(), [image.id, text.id, code.id]), 1500);
  // Drop in the empty strip between the Markdown and code cells, then at the top.
  const sheet = p.locator(".nb-sheet");
  const gap = (await cell(code).boundingBox()).y - (await sheet.boundingBox()).y - 10;
  await cell(image).locator(".nb-image img").dragTo(sheet, { targetPosition: { x: 100, y: gap } });
  await eventually(async () => assert.deepEqual(await order(), [text.id, image.id, code.id]), 1500);
  await cell(image).locator(".nb-image img").dragTo(sheet, { targetPosition: { x: 100, y: 10 } });
  await eventually(async () => assert.deepEqual(await order(), [image.id, text.id, code.id]), 1500);
  await c.btn("Ler").click();
  assert.equal(await p.locator(".nb-grip").count(), 0);
  await words.dblclick();
  assert.equal(await input.count(), 0);
  await c.close();
  assert.deepEqual(JSON.parse(await c.read(file)).cells, [image, text, code]);
  console.log("OK · segundo clique, modo de leitura, ordem das células, anexos, metadados e saídas");
});
