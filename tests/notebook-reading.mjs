import assert from "node:assert/strict";
import { newCell, newNotebook } from "../desktop/notebook.mjs";
import { withApp } from "./app-fixture.mjs";

const name = "Leitura.ipynb";
const book = newNotebook();
const result = book.cells[0];
result.source = "print(42)";
result.outputs = [
  { output_type: "stream", name: "stdout", text: "42" },
  {
    output_type: "display_data",
    metadata: {},
    data: { "text/html": "<table><thead><tr><th>Modelo</th></tr></thead><tbody><tr><td>A</td></tr></tbody></table>" },
  },
];
book.cells.unshift({ ...newCell("markdown"), source: "### Avaliação\n\nMédia por dia." });
book.cells.push({ ...newCell("markdown"), source: "Interpretação." }, newCell());
const source = JSON.stringify(book);

await withApp(async (c) => {
  await c.write(name, source);
  const p = await c.launch();
  await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await c.size(1440, 900);
  await c.open(name);
  await c.btn("Recolher todos os códigos").click();
  assert.equal(await p.locator(".nb-text-label").count(), 2);
  const panel = p.locator(".nb-sheet .nb-result");
  const fold = p.locator(".nb-fold").first();
  assert.equal(await panel.count(), 1);
  assert.equal(await panel.locator(".nb-kind").innerText(), "Saída");
  assert.deepEqual(await panel.locator("[data-nb-text]").allTextContents(), ["42", "ModeloA"]);
  await fold.click();
  await p.locator(".nb-input").waitFor();
  await c.btn("Ler").click();
  assert.equal(await p.locator(".nb-input").count(), 0);
  assert.deepEqual(await p.locator(".nb-text-label").allTextContents(), ["Texto", "Texto"]);
  assert.equal(await p.locator("[data-nb-text] .nb-kind").count(), 0);

  async function checkLayout(compact) {
    const box = (selector) => p.locator(selector).first().boundingBox();
    const label = await box(".nb-text-label");
    const prose = await box(".nb-markdown .prose");
    const output = await box(".nb-result .nb-kind svg");
    const button = await fold.boundingBox();
    assert.ok(label.x >= (await box(".nb-scroll")).x);
    assert.ok(compact ? label.y + label.height <= prose.y : label.x + label.width <= prose.x);
    assert.ok(output.y >= button.y && output.y < button.y + button.height);
    assert.ok(await p.locator(".nb-scroll").evaluate((e) => e.scrollWidth === e.clientWidth));
  }
  await checkLayout(false);
  await c.size(780, 600);
  await c.btn("Aumentar zoom").click();
  await checkLayout(true);
  await fold.click();
  await p.locator(".nb-input").waitFor();
  await fold.click();
  await c.btn("Redefinir zoom").click();
  await c.size(1440, 900);
  await c.btn("Apresentar").click();
  await p.locator(".nb-stage").waitFor();
  await p.keyboard.press("ArrowRight");
  await p.locator(".nb-stage .nb-result .nb-table").waitFor();
  await p.keyboard.press("Escape");
  await p.locator(".nb-stage").waitFor({ state: "detached" });
  assert.equal(await c.read(name), source);
  console.log("OK · leitura, margens, saídas agrupadas, zoom, código e apresentação");
});
