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
  const matchOn = async (page) => {
    await p.waitForFunction((n) => {
      const reader = document.querySelector(".pdf-canvas-viewer");
      const hit = reader.querySelector('[data-page="' + n + '"] .pdf-search-match');
      if (!hit || reader.closest(".pdf-annotator").querySelector(".page-jump").value !== String(n))
        return false;
      const match = hit.getBoundingClientRect(), view = reader.getBoundingClientRect();
      return match.top >= view.top && match.bottom <= view.bottom &&
        match.left >= view.left && match.right <= view.right;
    }, page);
    // A delayed scroll callback must not revert the page indicator.
    await p.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
    assert.equal(await jump.inputValue(), String(page));
  };
  await p.getByText("1 / 2", { exact: true }).waitFor();
  await matchOn(2);
  for (let attempt = 0; attempt < 4; attempt++) {
    await btn("Próxima ocorrência").click();
    await matchOn(87);
    if (!attempt) await c.shot("pagina-87");
    await btn("Ocorrência anterior").click();
    await matchOn(2);
  }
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
  const first = p.locator('[data-node-id="n0"]');
  await first.locator(".prose").waitFor();
  const drag = async (x, y, dx, dy) => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 8 });
    await p.mouse.up();
  };
  const bounds = await first.boundingBox();
  await drag(bounds.x + 9, bounds.y + 13, -10, -8);
  const grip = await first.locator('[data-direction="se"]').boundingBox();
  await drag(grip.x + grip.width / 2, grip.y + grip.height / 2, -40, -30);
  const expected = [20, 22, 280, 210];
  await eventually(async () => assert.deepEqual(await first.evaluate(el =>
    [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]), expected));
  const port = await first.locator('.connection-port[data-side="right"]').boundingBox();
  await drag(port.x + port.width / 2, port.y + port.height / 2, 140, 0);
  await eventually(async () => assert.equal(await p.locator(".board-edge-line").count(), 2));
  const view = await vp.boundingBox();
  await btn("Mão").click();
  await drag(view.x + 340, view.y + 250, -150, -120);
  await btn("Selecionar").click();
  await eventually(async () => assert.deepEqual(await vp.evaluate(el =>
    [el.scrollLeft, el.scrollTop]), [150, 120]));
  await scroll(2600, 2010);
  await p.locator('[data-node-id="n99"] .prose').waitFor();
  await p
    .locator('[data-node-id="n99"] .board-box-head')
    .click({ position: { x: 9, y: 13 } });
  await p.locator('[data-node-id="n0"][data-deferred]').waitFor();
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
  const map = JSON.parse(await c.read("Mapa.sboard"));
  assert.deepEqual(map.nodes.map(n => n.text), nodes.map(n => n.text));
  const { x, y, width, height } = map.nodes[0];
  assert.deepEqual([x, y, width, height], expected);
  assert.equal(map.edges.length, 2);
  assert.ok(map.edges.some(e => e.fromNode === "n0" && e.toNode === "n1"));
  await p.locator('[data-page="87"] .pdf-annot-svg path').waitFor({state:"attached"});
  await eventually(async () => assert.equal(await jump.inputValue(), "87"));
  console.log("11 · 100 blocos, arraste, tamanho, conexão, câmera, suspensão, seleção, zoom, colar e desfazer");

  // Replace an inactive PDF under the same path before the cached tab expires.
  await open("Mapa.sboard");
  const replacement = await PDFDocument.create();
  replacement.addPage([530, 650]).drawText("Outra revisao");
  await write("Longo.pdf", await replacement.save());
  await open("Longo.pdf");
  await p.locator(".page-text").getByText("Outra revisao").waitFor();
  assert.equal(await p.locator(".pdf-page-shell").count(), 1);
  assert.equal(await jump.inputValue(), "1");
  assert.equal(await p.locator(".pdf-annot-svg path").count(), 0);
  console.log("OK · cache de PDF validado após substituição externa");
});
