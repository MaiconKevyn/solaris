import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { _electron as electron } from "playwright-core";
import { PDFDocument } from "pdf-lib";
import { readPdfAnnotationFile } from "../src/pdfAnnotationFile.js";

const project = fileURLToPath(new URL("../", import.meta.url));
const profile = await mkdtemp(path.join(tmpdir(), "solaris-tools-"));
const vault = path.join(profile, "Meu caderno");
await mkdir(vault);
let app, page;

function button(name) { return page.getByRole("button", { name, exact: true }); }
async function open(name) {
  await page.locator("nav").getByTitle(name, { exact: true }).click();
  await page.getByRole("tab", { name: name.replace(/\.sboard$/, ""), exact: true, selected: true }).waitFor();
}
async function eventually(check) {
  for (let i = 0; ; i++) {
    try { return await check(); } catch (e) { if (i >= 70) throw e; }
    await delay(100);
  }
}
async function draw(layer, tool, x, y, dx, dy) {
  await page.getByRole("toolbar").getByRole("button", { name: tool, exact: true }).click();
  const box = await layer.boundingBox();
  await page.mouse.move(box.x + x, box.y + y);
  await page.mouse.down();
  await page.mouse.move(box.x + x + dx, box.y + y + dy, { steps: 5 });
  await page.mouse.up();
}
const html = '<!doctype html><html><body style="height:2500px"><h1>Revisão</h1><p style="margin-top:500px">Linha</p></body></html>';
const boardName = "Quadro.sboard";
async function readBoard() { return JSON.parse(await readFile(path.join(vault, boardName), "utf8")); }
async function launch() {
  app = await electron.launch({
    args: process.env.SOLARIS_BINARY ? [] : [project],
    executablePath: process.env.SOLARIS_BINARY || createRequire(import.meta.url)("electron"),
    env: { ...process.env, SOLARIS_PROFILE: profile },
  });
  page = await app.firstWindow();
  page.setDefaultTimeout(12000);
}

try {
  const pdf = await PDFDocument.create();
  pdf.addPage([550, 700]);
  await writeFile(path.join(vault, "Folha.pdf"), await pdf.save());
  await writeFile(path.join(vault, "Página.html"), html);
  await writeFile(path.join(vault, "Interativo.html"), html.replace("<h1>", "<script>window.loaded = true</script><h1>"));
  await writeFile(path.join(vault, boardName), JSON.stringify({ nodes: [{
    id: "box", type: "markdown", text: "Conteúdo", x: 50, y: 70, width: 330, height: 240,
  }] }));
  await launch();
  await open("Folha.pdf");
  await button("Editar PDF").click();
  const bar = page.locator(".pdf-markup-bar");
  const pageLayer = page.locator(".pdf-annot-svg").first();
  for (const width of [950, 1350]) {
    await app.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setSize(width, 820), width);
    await delay(100);
    const bounds = async () => Promise.all([bar, bar.getByRole("button", { name: "Lápis", exact: true }),
      bar.getByRole("button", { name: "Desfazer", exact: true }), page.locator(".pdf-canvas-viewer")].map(el => el.boundingBox()));
    const expected = await bounds();
    for (const name of ["Destaque", "Marca-texto", "Borracha", "Lápis"]) {
      await bar.getByRole("button", { name, exact: true }).click();
      assert.deepEqual(await bounds(), expected);
    }
    await button("Configurações").click();
    const dialog = page.getByRole("dialog");
    const tabs = dialog.getByRole("tab");
    const expectedDialog = await dialog.boundingBox();
    const expectedTab = await tabs.first().boundingBox();
    for (const tab of await tabs.all()) {
      await tab.click();
      assert.deepEqual(await dialog.boundingBox(), expectedDialog);
      assert.deepEqual(await tabs.first().boundingBox(), expectedTab);
    }
    await dialog.getByRole("button", { name: "Fechar" }).click();
  }
  for (const [i, name] of ["Elipse", "Linha", "Seta"].entries()) {
    await draw(pageLayer, name, 90, 100 + i * 75, 90, 48);
  }
  await eventually(async () => {
    const data = await readPdfAnnotationFile(await readFile(path.join(vault, "Folha.pdf")));
    assert.deepEqual(data.pages[1].map(m => m.kind), ["ellipse", "line", "arrow"]);
  });

  for (const name of ["Página.html", "Interativo.html"]) {
    await open(name);
    await button("Anotar").click();
    const pane = page.locator(".html-ink");
    const frame = page.frameLocator(".html-iframe");
    await frame.getByRole("heading", { name: "Revisão" }).waitFor();
    await pane.hover();
    await page.mouse.wheel(0, 320);
    await eventually(async () => assert.ok(await frame.locator("html").evaluate(() => window.scrollY) >= 250));
    await draw(pane, "Marca-texto", 100, 110, 90, 15);
    await draw(pane, "Elipse", 120, 180, 65, 38);
    await button("Desfazer").click();
    assert.equal(await pane.locator("path").count(), 1);
    await button("Refazer").click();
    const slider = bar.getByRole("slider");
    await bar.getByRole("button", { name: "Marca-texto", exact: true }).click();
    await slider.fill("55");
    await draw(pane, "Marca-texto", 100, 250, 70, 0);
    await eventually(async () => {
      const body = await readFile(path.join(vault, name), "utf8");
      const match = body.match(/<!--solaris-annotations-v1:(.*?)-->/);
      const { items: marks } = JSON.parse(decodeURIComponent(match[1]));
      assert.equal(marks.length, 3);
      assert.ok(marks[0].points[0][1] > 300);
      assert.equal(marks[2].opacity, 0.55);
    });
    const layoutWidth = await frame.locator("html").evaluate(() => window.innerWidth);
    await button("Dividido").click();
    await eventually(async () => assert.ok(Math.abs(await frame.locator("html").evaluate(() => window.innerWidth) - layoutWidth) <= 1));
    await button("Visualizar").click();
    await button("Anotar").click();
    const rect = await pane.locator("path").first().boundingBox();
    await frame.getByRole("heading").evaluate(() => window.scrollBy(0, 100));
    await eventually(async () => assert.ok((await pane.locator("path").first().boundingBox()).y < rect.y - 90));
  }

  // Open the saved HTML directly in Chromium, without the Solaris overlay,
  // and sample the center of a painted stroke in the rendered bitmap.
  const painted = await app.evaluate(async ({ BrowserWindow }, filename) => {
    const win = new BrowserWindow({ show: false, width: 1000, height: 820, webPreferences: { sandbox: true } });
    try {
      await win.loadFile(filename);
      const { x, y } = await win.webContents.executeJavaScript(`
        (() => {
          const p = document.querySelector("svg[data-solaris-annotations] path");
          const r = p.getBoundingClientRect();
          window.scrollBy(0, r.y - 120);
          const visible = p.getBoundingClientRect();
          return { x: Math.round(visible.x + visible.width/2), y: Math.round(visible.y + visible.height/2) };
        })()
      `);
      await win.webContents.executeJavaScript("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))");
      const image = await win.webContents.capturePage({ x, y, width: 1, height: 1 });
      return [...image.toBitmap().subarray(0, 3)];
    } finally { win.destroy(); }
  }, path.join(vault, "Página.html"));
  assert.ok(painted[2] > painted[0] + 25, "Expected yellow ink on the standalone HTML page: " + painted);
  await open(boardName);
  await button("Anotar").click();
  const world = page.locator(".board-world-ink");
  const box = page.locator(".board-box-ink");
  await draw(world, "Seta", 465, 150, 70, 60);
  await draw(box, "Lápis", 45, 80, 90, 35);
  await eventually(async () => {
    const b = await readBoard();
    assert.equal(b.annotations[0].kind, "arrow");
    assert.equal(b.nodes[0].annotations[0].kind, "pen");
  });
  await button("Anotar").click();
  const oldMark = await box.locator("path").boundingBox();
  const handle = await page.locator(".board-box-head").boundingBox();
  await page.mouse.move(handle.x + 125, handle.y + 10);
  await page.mouse.down();
  await page.mouse.move(handle.x + 190, handle.y + 60, { steps: 8 });
  await page.mouse.up();
  await eventually(async () => assert.ok((await box.locator("path").boundingBox()).x > oldMark.x + 50));
  await button("Páginas").click();
  await world.locator("path").waitFor();
  await button("Grade Bento").click();
  await box.locator("path").waitFor();
  await button("Canvas Livre").click();
  await button("Exportar").click();
  await page.getByRole("combobox", { name: "Formato de exportação" }).selectOption("html");
  await page.getByPlaceholder("Raiz do cofre ou ex: Exportados").fill("Exportados");
  await button("Salvar HTML no cofre").click();
  await eventually(async () => {
    const exported = await readFile(path.join(vault, "Exportados", "Quadro.html"), "utf8");
    assert.equal(exported.match(/data-solaris-annotations=""/g)?.length, 2);
  });
  await app.close();
  await launch();
  await open(boardName);
  await page.locator(".board-box-ink path").waitFor();
  await page.locator(".board-world-ink path").waitFor();
  await open("Página.html");
  await eventually(async () => assert.equal(await page.locator(".html-ink path").count(), 3));
  console.log("OK · barras estáveis, oito ferramentas, PDF, HTML estático e interativo, quadro e box.");
} finally {
  await app?.close().catch(() => {});
  await rm(profile, { recursive: true, force: true });
}
