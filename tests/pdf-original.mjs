import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { _electron as electron } from "playwright-core";
import { PDFDocument, PDFName } from "pdf-lib";
import { readPdfAnnotationFile } from "../src/pdfAnnotationFile.js";

const project = fileURLToPath(new URL("../", import.meta.url));
const profile = await mkdtemp(path.join(tmpdir(), "solaris-pdf-original-"));
const vault = path.join(profile, "Meu caderno");
await mkdir(vault);
let app;
async function launch() {
  app = await electron.launch({
    args: process.env.SOLARIS_BINARY ? [] : [project],
    executablePath: process.env.SOLARIS_BINARY || createRequire(import.meta.url)("electron"),
    env: { ...process.env, SOLARIS_PROFILE: profile },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  return page;
}

async function makePdf(label) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([550, 690]);
  page.drawText(label, { x: 80, y: 610 });
  const existing = pdf.context.register(pdf.context.obj({
    Type: "Annot", Subtype: "Text", Rect: [420, 580, 440, 600],
  }));
  page.node.addAnnot(existing);
  return pdf.save();
}

async function open(page, filename) {
  await page.locator("nav").getByTitle(filename, { exact: true }).click();
  await page.getByRole("tab", { name: filename, selected: true, exact: true }).waitFor();
  await page.locator(".pdf-page-canvas").first().waitFor();
  const edit = page.getByRole("button", { name: "Editar PDF", exact: true });
  if (await edit.getAttribute("aria-pressed") !== "true") await edit.click();
  await page.locator(".pdf-markup-bar").waitFor();
}

async function draw(page, tool, start, end) {
  const toolbar = page.locator(".pdf-markup-bar");
  await toolbar.getByRole("button", { name: tool, exact: true }).click();
  const box = await page.locator(".pdf-annot-svg").first().boundingBox();
  await page.mouse.move(box.x + start[0], box.y + start[1]);
  await page.mouse.down();
  if (end) await page.mouse.move(box.x + end[0], box.y + end[1], { steps: 5 });
  await page.mouse.up();
}

async function readMarks(filename, count) {
  let data;
  for (let attempt = 0; attempt < 80; attempt++) {
    data = await readPdfAnnotationFile(await readFile(path.join(vault, filename)));
    if (data.pages !== null && (data.pages[1]?.length || 0) === count) return data;
    await wait(100);
  }
  assert.fail("Expected " + count + " marks in " + filename + ", got " + JSON.stringify(data.pages));
}

const originalName = "Original.pdf";
const originalPath = path.join(vault, originalName);
const conflictName = "Concorrente.pdf";
const conflictPath = path.join(vault, conflictName);
const legacyName = "Anotado antes.pdf";
try {
  const originalBytes = Buffer.from(await makePdf("Conteudo original do PDF"));
  await writeFile(originalPath, originalBytes);
  await writeFile(conflictPath, await makePdf("Primeira versao"));
  await writeFile(path.join(vault, legacyName), originalBytes);
  let page = await launch();
  await open(page, originalName);
  await draw(page, "Marca-texto", [80, 120], [235, 120]);
  await draw(page, "Lápis", [90, 176], [180, 195]);
  await draw(page, "Destaque", [80, 222], [245, 279]);
  await draw(page, "Texto", [80, 306]);
  await page.getByRole("textbox", { name: "Anotação de texto no PDF" }).fill("Revisão em português");

  // Closing the window flushes marks even before the debounce expires.
  await Promise.all([
    app.waitForEvent("close"),
    app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()),
  ]);
  const savedBytes = await readFile(originalPath);
  assert.notDeepEqual(savedBytes, originalBytes);
  const saved = await readMarks(originalName, 4);
  assert.deepEqual(saved.pages[1].map((item) => item.kind), ["highlighter", "pen", "rect", "text"]);
  assert.equal(saved.pages[1][3].text, "Revisão em português");
  const diskPage = (await PDFDocument.load(savedBytes)).getPage(0);
  assert.equal(diskPage.node.Annots().size(), 1);
  assert.ok(diskPage.node.Resources().has(PDFName.of("XObject")));
  assert.ok(!(await PDFDocument.load(saved.baseBytes)).getPage(0).node.Resources().has(PDFName.of("XObject")));
  if (process.env.SOLARIS_PDF_EVIDENCE) {
    await mkdir(process.env.SOLARIS_PDF_EVIDENCE, { recursive: true });
    await cp(originalPath, path.join(process.env.SOLARIS_PDF_EVIDENCE, "digitally-marked.pdf"));
  }

  page = await launch();
  await open(page, originalName);
  assert.equal(await page.getByRole("textbox", { name: "Anotação de texto no PDF" }).inputValue(), "Revisão em português");
  assert.equal(await page.locator(".pdf-annot-svg path").count(), 2);
  await draw(page, "Borracha", [80, 120]);
  assert.ok(!(await readMarks(originalName, 3)).pages[1].some((item) => item.kind === "highlighter"));
  const toolbar = page.locator(".pdf-markup-bar");
  await toolbar.getByRole("button", { name: "Desfazer", exact: true }).click();
  await readMarks(originalName, 4);
  await toolbar.getByRole("button", { name: "Refazer", exact: true }).click();
  await readMarks(originalName, 3);

  // The first open migrates legacy marks from the auxiliary JSON to the original PDF.
  await page.evaluate(async (name) => {
    const activeVault = await window.solaris.current();
    await window.solaris.saveAnnotations(activeVault.id, name, { pages: {
      1: [{ id: "legacy", kind: "highlighter", color: "#facc15", width: 22, points: [[80, 140], [400, 140]] }],
    } });
  }, legacyName);
  await open(page, legacyName);
  assert.equal((await readMarks(legacyName, 1)).pages[1][0].id, "legacy");
  await page.getByRole("button", { name: "Limpar página", exact: true }).click();
  await readMarks(legacyName, 0);

  // A newer external version is preserved, and the marks are saved in a separate PDF.
  await open(page, conflictName);
  const external = Buffer.from(await makePdf("Versao alterada fora do Solaris"));
  await writeFile(conflictPath, external);
  await draw(page, "Marca-texto", [80, 120], [235, 120]);
  await page.getByRole("status").filter({ hasText: "O PDF mudou no disco" }).waitFor();
  assert.deepEqual(await readFile(conflictPath), external);
  const recovery = (await readdir(vault)).find((name) => name.startsWith("Concorrente (conflito "));
  assert.ok(recovery);
  await readMarks(recovery, 1);
  console.log("OK · PDF original, quatro ferramentas, fechar, reabrir, apagar, desfazer/refazer, migração e concorrência.");
} finally {
  if (app) await app.close().catch(() => {});
  await rm(profile, { recursive: true, force: true });
}
