import { withApp, eventually, evidence } from "./app-fixture.mjs";
import { PDFDocument, degrees } from "pdf-lib";
import { readPdfAnnotationFile } from "../src/pdfAnnotationFile.js";
import path from "node:path";
import fs from "node:fs/promises";
import assert from "node:assert/strict";

await withApp(async (c) => {
  const { open, btn, write } = c;
  const pdf = await PDFDocument.create();
  for (let i = 1; i <= 90; i++) {
    const pg = pdf.addPage([550, 740]);
    if (i === 87) pg.setRotation(degrees(90));
    if (i !== 5)
      pg.drawText((i === 87 || i === 2 ? "Estudo " : "Folha ") + i, {
        x: 100,
        y: 640,
        size: 22,
      });
    else pg.drawRectangle({ x: 15, y: 15, width: 30, height: 30 });
  }
  await write("Longo.pdf", await pdf.save());
  const nodes = Array.from({ length: 100 }, (_, i) => ({
    id: "n" + i,
    type: "markdown",
    x: 30 + (i % 10) * 340,
    y: 30 + Math.floor(i / 10) * 260,
    width: 320,
    height: 240,
    text: "### Projeto " + i,
    title: "Nota " + i,
  }));
  await write(
    "Mapa.sboard",
    JSON.stringify({
      nodes,
      layout: "canvas",
      edges: [{ id: "a", fromNode: "n0", toNode: "n99" }],
    }),
  );
  const p = await c.launch();
  await open("Longo.pdf");
  const jump = p.getByLabel("Ir para página");
  const go = async (i) => {
    await jump.fill(String(i));
    await jump.press("Enter");
    await p.waitForFunction(
      (n) =>
        document.querySelector('.pdf-page-shell[data-page="' + n + '"] canvas')
          ?.width > 300,
      i,
    );
  };
  await go(87);
  await btn("Editar PDF").click();
  const svg = p.locator('[data-page="87"] .pdf-annot-svg');
  await btn("Marca-texto").click();
  const box = await svg.boundingBox();
  await p.mouse.move(box.x + 65, box.y + 90);
  await p.mouse.down();
  await p.mouse.move(box.x + 160, box.y + 90, { steps: 6 });
  await p.mouse.up();
  await svg.locator("path").waitFor({ state: "attached" });
  await btn("Apenas leitura").click();
  await go(5);
  await p.keyboard.press("Meta+f");
  const search = p.getByRole("searchbox");
  await search.waitFor();
  await p.getByText("Página sem texto pesquisável").waitFor();
  await search.fill("Estudo");
  await p.locator('[data-page="2"] .pdf-search-match').waitFor();
  await p.getByText("1 / 2", { exact: true }).waitFor();
  await btn("Próxima ocorrência").click();
  await p.locator('[data-page="87"] .pdf-search-match').waitFor();
  await eventually(async () => assert.equal(await jump.inputValue(), "87"));
  await c.shot("pagina-87");
  await btn("Ocorrência anterior").click();
  await p.locator('[data-page="2"] .pdf-search-match').waitFor();
  await search.fill("Folha");
  await search.press("Escape");
  await search.waitFor({ state: "detached" });
  await go(1);
  await eventually(async () =>
    assert.ok(
      (await p
        .locator(".pdf-page-canvas")
        .evaluateAll((list) => list.filter((el) => el.width > 300).length)) <=
        8,
    ),
  );
  await go(87);
  assert.equal(await svg.locator("path").count(), 1);
  const copy = path.join(c.root, "Marcado.pdf");
  await c.app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, copy);
  await btn("Exportar PDF anotado…").click();
  await c.nav("Marcado.pdf").waitFor();
  const marks = await readPdfAnnotationFile(
    await fs.readFile(path.join(c.root, "Longo.pdf")),
  );
  assert.equal(marks.pages[87].length, 1);
  const saved = await PDFDocument.load(await fs.readFile(copy));
  assert.equal(saved.getPageCount(), 90);
  assert.equal(saved.getPage(86).getRotation().angle, 90);
  if (evidence) await fs.copyFile(copy, path.join(evidence, "marcado.pdf"));
  console.log(
    "10/18 · página girada 87, busca, página sem texto, ir/voltar e cópia anotada",
  );
  await open("Mapa.sboard");
  const vp = p.locator(".board-viewport");
  const scroll = async (x, y) =>
    vp.evaluate((el, [x, y]) => el.scrollTo(x, y), [x, y]);
  await scroll(2600, 2010);
  await p.locator('[data-node-id="n99"] .prose').waitFor();
  await p.locator('[data-node-id="n0"][data-deferred]').waitFor();
  await p
    .locator('[data-node-id="n99"] .board-box-head')
    .click({ position: { x: 9, y: 13 } });
  await scroll(0, 0);
  await p.locator('[data-node-id="n0"] .prose').waitFor();
  await p.locator('[data-node-id="n99"].selected .prose').waitFor();
  await btn("Aumentar zoom").click();
  await vp.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "### Conteúdo colado");
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await eventually(async () =>
    assert.equal(await p.locator(".board-box").count(), 101),
  );
  await btn("Desfazer no board").click();
  await eventually(async () =>
    assert.equal(await p.locator(".board-box").count(), 100),
  );
  await open("Longo.pdf");
  assert.deepEqual(
    JSON.parse(await c.read("Mapa.sboard")).nodes.map((n) => n.text),
    nodes.map((n) => n.text),
  );
  console.log("11 · 100 blocos, suspensão, seleção, zoom, colar e desfazer");
});
