import { _electron as electron } from "playwright-core";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { realpath, mkdtemp, mkdir, readFile, writeFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { degrees, PDFDocument, PDFName, StandardFonts } from "pdf-lib";

const project = fileURLToPath(new URL("../", import.meta.url));
const profile = await mkdtemp(path.join(await realpath(tmpdir()), "solaris-desktop-"));
const vault = path.join(profile, "Meu caderno");
let app;
const failures = [];
async function launch() {
  app = await electron.launch({
    args: process.env.SOLARIS_BINARY ? [] : [project],
    executablePath:
      process.env.SOLARIS_BINARY || createRequire(import.meta.url)("electron"),
    env: { ...process.env, SOLARIS_PROFILE: profile },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => {
    failures.push(e.message);
    console.error(e);
  });
  return page;
}
async function eventually(check) {
  let error;
  for (let i = 0; i < 75; i++) {
    try {
      await check();
      return;
    } catch (e) {
      error = e;
      await wait(100);
    }
  }
  throw error;
}
async function renameTitle(page, initial, next) {
  const field = page.getByRole("textbox", { name: "Título do arquivo" });
  await eventually(async () => assert.equal(await field.inputValue(), initial));
  assert.equal(await page.getByRole("dialog").count(), 0);
  await field.click();
  await field.fill(next);
  await field.press("Enter");
  await eventually(async () => assert.equal(await field.inputValue(), next));
}
async function zoomByWheel(page, target, deltaY, zoomControl, expected) {
  await target.hover({ force: true });
  await page.keyboard.down("Meta");
  try {
    await page.mouse.wheel(0, deltaY);
    await eventually(async () => assert.equal(await zoomControl.textContent(), expected));
  } finally {
    await page.keyboard.up("Meta");
  }
}

try {
  let page = await launch();
  // Returning to a focused Canvas hides the file tree and its creation menu.
  const showFiles = async (name = "Alternar barra lateral") => {
    if (await page.locator(".app.folded").isVisible())
      await page.getByRole("button", { name, exact: true }).click();
  };
  const fileAction = async name => {
    await showFiles();
    await page.getByRole("button", { name: "Criar ou importar" }).click();
    await page.getByRole("menuitem", { name, exact: true }).click();
  };
  await page
    .getByRole("heading", { name: "Primeiros passos", exact: true })
    .waitFor();
  await page.locator("figure svg[role], figure div svg").first().waitFor();
  await page.getByRole("link", { name: "Primeiros passos" }).click();
  await fileAction("Nova nota Markdown (.md)");
  const editor = page.getByRole("textbox", { name: "Editor Markdown" });
  const titleField = page.getByRole("textbox", { name: "Título do arquivo" });
  await editor.fill("# Texto salvo\n\nOlá, Solaris.");
  await titleField.fill("Nome cancelado");
  await titleField.press("Escape");
  assert.equal(await titleField.inputValue(), "Sem título");
  await titleField.fill("Primeiros passos");
  await titleField.press("Enter");
  await page.getByRole("alert").filter({ hasText: "Já existe" }).waitFor();
  assert.ok((await stat(path.join(vault, "Sem título.md"))).isFile());
  await titleField.fill("Teste local");
  await editor.click();
  await eventually(async () => {
    assert.equal(await titleField.inputValue(), "Teste local");
    assert.equal(await readFile(path.join(vault, "Teste local.md"), "utf8"), "# Texto salvo\n\nOlá, Solaris.");
  });
  await page.getByRole("button", { name: "Ler", exact: true }).click();
  await page.getByRole("heading", { name: "Texto salvo" }).waitFor();

  const noteZoom = page.getByRole("button", { name: "Redefinir zoom", exact: true });
  const notePreview = page.getByRole("heading", { name: "Texto salvo" });
  await zoomByWheel(page, notePreview, -100, noteZoom, "115%");
  await zoomByWheel(page, notePreview, 100, noteZoom, "100%");
  await page.getByRole("button", { name: "Aumentar zoom", exact: true }).click();
  assert.equal(await noteZoom.textContent(), "115%");
  assert.equal(await page.locator(".paper > .prose").evaluate(el => getComputedStyle(el).zoom), "1.15");

  // Markdown /code slash command -> paste box -> highlighted CodeBox with Copy button + inline ``code`` + line breaks + full width
  await page.getByRole("button", { name: "Dividido", exact: true }).click();
  assert.equal(await editor.evaluate(el => getComputedStyle(el).zoom), "1.15");
  await zoomByWheel(page, editor, -100, noteZoom, "130%");
  await zoomByWheel(page, editor, 100, noteZoom, "115%");
  await page.getByRole("button", { name: "Diminuir zoom", exact: true }).click();
  assert.equal(await noteZoom.textContent(), "100%");
  await page.getByRole("button", { name: "Aumentar zoom", exact: true }).click();
  await editor.click();
  await editor.press("Meta+ArrowDown");
  await editor.type("\n\nLinha um\nLinha dois\n\n\n``atalho rapido``\n\n/code");
  await page.locator(".slash-menu").waitFor();
  await editor.press("Enter");
  await page
    .getByRole("textbox", { name: "Conteúdo do bloco de código" })
    .fill('echo "Solaris Ready"');
  await page.getByRole("button", { name: "Inserir bloco", exact: true }).click();
  await page.locator(".code-box").waitFor();
  await page.locator(".inline-copy-code").first().waitFor();
  await page.locator(".prose br").first().waitFor({ state: "attached" });
  await page.locator(".prose .md-spacer").first().waitFor();
  await page.getByRole("button", { name: "Formato da página", exact: true }).click();
  await page.getByRole("button", { name: "Tela cheia", exact: true }).click();
  await page.locator(".prose.layout-full").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Copiar código", exact: true }).click();
  await page.getByText("Copiado!", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Ler", exact: true }).click();

  await eventually(async () =>
    assert.match(
      await readFile(path.join(vault, "Teste local.md"), "utf8"),
      /echo "Solaris Ready"/,
    ),
  );
  await writeFile(path.join(vault, "Teste local.md"), "Alteração externa");
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await editor.fill("Minha cópia local");
  await page.getByRole("alert").filter({ hasText: "conflito" }).waitFor();
  assert.equal(
    await readFile(path.join(vault, "Teste local.md"), "utf8"),
    "Alteração externa",
  );
  await page.getByRole("button", { name: "Dispensar aviso" }).click();

  // Appearance Studio + Theme + Snippets (Phase 3)
  await page.getByRole("button", { name: "Configurações", exact: true }).click();
  await page.getByLabel("Tema", { exact: true }).selectOption("dark");
  await page.getByRole("tab", { name: /CSS Snippets/ }).click();
  await page.getByRole("textbox", { name: "Nome do snippet CSS" }).fill("custom");
  await page.getByRole("button", { name: "Criar", exact: true }).click();
  await page.getByRole("button", { name: "Salvar snippet", exact: true }).click();
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  assert.match(
    await readFile(path.join(vault, ".solaris/snippets/custom.css"), "utf8"),
    /\.prose h2/,
  );

  // Excalidraw standalone
  await fileAction("Novo desenho (.excalidraw)");
  await renameTitle(page, "Sem título", "Mapa");
  const canvas = page.locator("canvas.interactive");
  await canvas.waitFor();
  await page
    .locator("label")
    .filter({ has: page.getByTestId("toolbar-rectangle") })
    .click();
  const bounds = await canvas.boundingBox();
  await page.mouse.move(
    bounds.x + bounds.width * 0.4,
    bounds.y + bounds.height * 0.4,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.6,
    bounds.y + bounds.height * 0.6,
    { steps: 8 },
  );
  await page.mouse.up();
  const drawing = path.join(vault, "Mapa.excalidraw");
  await eventually(async () =>
    assert.equal(
      JSON.parse(await readFile(drawing, "utf8")).elements[0]?.type,
      "rectangle",
    ),
  );

  // Phase 1: Modular Board (.sboard) with Excalidraw + Markdown boxes
  await fileAction("Novo Canvas");
  await renameTitle(page, "Sem título", "Quadro");
  await page.getByRole("button", { name: /\+ Box Excalidraw/ }).click();
  await page.locator(".board-dock").getByRole("button", { name: "Markdown", exact: true }).click();
  const boxes = page.locator(".board-box");
  await boxes.nth(1).scrollIntoViewIfNeeded();
  const firstBox = await boxes.nth(0).boundingBox();
  const secondBox = await boxes.nth(1).boundingBox();
  assert.ok(secondBox.x >= firstBox.x + firstBox.width + 19);
  const markdownBox = boxes.nth(1);
  const boxZoom = page.locator(".markdown-size select");
  await boxZoom.selectOption("115");
  assert.equal(await boxZoom.inputValue(), "115");
  assert.equal(
    await markdownBox.getByRole("textbox", { name: "Conteúdo Markdown do box" })
      .evaluate(el => getComputedStyle(el).zoom),
    "1.15",
  );
  await markdownBox.getByRole("button", { name: "Visualizar box" }).click();
  assert.equal(await markdownBox.locator(".prose").evaluate(el => getComputedStyle(el).zoom), "1.15");
  assert.equal(await page.getByRole("button", { name: "Redefinir zoom", exact: true }).textContent(), "100%");
  // Move towards the first box, then grow the first box towards its neighbour.
  const header = await boxes.nth(1).locator(".board-box-head").boundingBox();
  const dragX = header.x + 9;
  const dragY = header.y + header.height / 2;
  await page.mouse.move(dragX, dragY);
  await page.mouse.down();
  await page.mouse.move(dragX - 100, dragY, { steps: 6 });
  await page.mouse.up();
  await eventually(async () => {
    const stopped = await boxes.nth(1).boundingBox();
    assert.equal(stopped.x, firstBox.x + firstBox.width);
  });
  const handle = await boxes.nth(0).locator('.box-resize-handle[data-direction="se"]').boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 100, handle.y + 45, { steps: 6 });
  await page.mouse.up();
  const resized = await boxes.nth(0).boundingBox();
  assert.equal(resized.width, firstBox.width);
  assert.ok(resized.height > firstBox.height);
  // Drag each side and corner towards the centre, then undo the single gesture.
  for (const direction of ["n", "e", "s", "w", "ne", "se", "sw", "nw"]) {
    const grip = await boxes.first().locator(`[data-direction="${direction}"]`).boundingBox();
    const x = grip.x + grip.width / 2;
    const y = grip.y + grip.height / 2;
    const dx = direction.includes("w") ? 20 : direction.includes("e") ? -20 : 0;
    const dy = direction.includes("n") ? 15 : direction.includes("s") ? -15 : 0;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
    const expected = {
      x: resized.x + Math.max(0, dx),
      y: resized.y + Math.max(0, dy),
      width: resized.width - Math.abs(dx),
      height: resized.height - Math.abs(dy),
    };
    await eventually(async () => assert.deepEqual(await boxes.first().boundingBox(), expected, direction));
    await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
    assert.deepEqual(await boxes.first().boundingBox(), resized);
  }

  // The color is applied to the actual drawing surface and belongs to just this box.
  const colorButton = boxes.first().getByRole("button", { name: "Cor de fundo do box" });
  const boxColors = boxes.first().getByRole("group", { name: "Escolher cor do box" });
  const surfaceColor = () => boxes.first().locator(".box-excalidraw-stage")
    .evaluate(el => getComputedStyle(el).backgroundColor);
  const defaultColor = await surfaceColor();
  const neighborColor = await boxes.nth(1).evaluate(el => getComputedStyle(el).backgroundColor);
  await colorButton.click();
  await boxColors.getByRole("button", { name: "Menta" }).click();
  assert.equal(await surfaceColor(), "rgb(238, 246, 241)");
  await colorButton.click();
  await boxColors.getByRole("button", { name: "Tema (Automático)" }).click();
  assert.equal(await surfaceColor(), defaultColor);
  await colorButton.click();
  await boxColors.getByLabel("Cor personalizada do fundo").fill("#c8b4de");
  assert.equal(await surfaceColor(), "rgb(200, 180, 222)");
  assert.equal(await boxes.nth(1).evaluate(el => getComputedStyle(el).backgroundColor), neighborColor);
  await page.getByRole("button", { name: "Personalizar fundo do quadro", exact: true }).click();
  await page.getByRole("button", { name: "Listrado", exact: true }).click();
  await page.getByRole("button", { name: "Azul Blueprint", exact: true }).click();
  await page.keyboard.press("Escape");

  // Zoom from anywhere on the board (pinch/ctrl+wheel over a box + reset + HUD in Grade Bento)
  await boxes.nth(0).evaluate((el) => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(
      new WheelEvent("wheel", {
        deltaY: -45,
        ctrlKey: true,
        clientX: r.left + r.width / 2,
        clientY: r.top + r.height / 2,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await eventually(async () => {
    const txt = await page.getByRole("button", { name: "Redefinir zoom", exact: true }).textContent();
    const pct = parseInt(txt || "0", 10);
    assert.ok(pct > 110, `Expected board zoom > 110%, got ${txt}`);
  });
  await page.getByRole("button", { name: "Redefinir zoom", exact: true }).click();
  await eventually(async () => {
    assert.equal(
      await page.getByRole("button", { name: "Redefinir zoom", exact: true }).textContent(),
      "100%",
    );
  });

  // Marquee area selection + group drag + duplicate + undo on board
  const vpBox = await page.locator(".board-viewport").boundingBox();
  const b0Before = await boxes.nth(0).boundingBox();
  const b1Before = await boxes.nth(1).boundingBox();
  await page.mouse.move(vpBox.x + 8, vpBox.y + 8);
  await page.mouse.down();
  await page.mouse.move(
    Math.min(vpBox.x + vpBox.width - 10, b1Before.x + b1Before.width + 10),
    Math.min(vpBox.y + vpBox.height - 10, Math.max(b0Before.y + b0Before.height, b1Before.y + b1Before.height) + 10),
    { steps: 8 },
  );
  await page.mouse.up();
  await page.locator(".board-selection-bar").getByText("2 selecionados").waitFor();
  // Drag the group together by grabbing the body of the first selected box
  await page.mouse.move(b0Before.x + b0Before.width / 2, b0Before.y + 80);
  await page.mouse.down();
  await page.mouse.move(b0Before.x + b0Before.width / 2 + 40, b0Before.y + 115, { steps: 6 });
  await page.mouse.up();
  await eventually(async () => {
    const b0After = await boxes.nth(0).boundingBox();
    const b1After = await boxes.nth(1).boundingBox();
    assert.ok(b0After.x > b0Before.x + 20, `Expected box 0 moved right`);
    assert.ok(b1After.x > b1Before.x + 20, `Expected box 1 moved right with group`);
    assert.ok(b0After.y > b0Before.y + 15, `Expected box 0 moved down`);
    assert.ok(b1After.y > b1Before.y + 15, `Expected box 1 moved down with group`);
  });
  // Duplicate selection -> 4 boxes, then Undo -> back to 2 boxes
  await page.locator(".board-selection-bar").getByRole("button", { name: "Duplicar" }).click();
  await eventually(async () => assert.equal(await boxes.count(), 4));
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await eventually(async () => assert.equal(await boxes.count(), 2));
  await page.keyboard.press("Escape");

  // Paste the Markdown-escaped workflow onto the board and reopen its native drawing.
  const workflow = await readFile(new URL("./fixtures/pasted-workflow.txt", import.meta.url), "utf8");
  const boardFile = path.join(vault, "Quadro.sboard");
  const viewport = page.locator(".board-viewport");
  await viewport.evaluate((el, source) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", source);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, workflow);
  const overlay = page.getByRole("dialog", { name: "Editor Excalidraw do Box" });
  const preview = boxes.nth(2).locator(".excalidraw-svg-host svg");
  await preview.waitFor();
  assert.equal(await overlay.count(), 0);
  const expectedLabels = [...workflow.matchAll(/(?:\["|\{")(.+?)"(?:\]|\})/g)]
    .map((match) => match[1].replace("\\*", "*"))
    .concat(["Hit", "Miss", "Native OK", "Flagged"]);
  await eventually(async () => {
    const { nodes } = JSON.parse(await readFile(boardFile, "utf8"));
    assert.equal(nodes.length, 3);
    assert.equal(nodes[2].type, "excalidraw");
    const elements = nodes[2].scene.elements;
    assert.equal(elements.filter(e => e.type === "arrow").length, 10);
    const labels = elements.filter(e => e.type === "text");
    assert.deepEqual(labels.map(e => e.originalText).sort(), [...expectedLabels].sort());
    assert.ok(labels.every(e => elements.some(shape => shape.id === e.containerId)));
  });
  const visibleText = (await preview.locator("text").allTextContents()).join("").replace(/\s+/g, "");
  for (const label of expectedLabels) assert.ok(visibleText.includes(label.replace(/\s+/g, "")), label);
  // Edit the persisted native elements through the SVG at board scale.
  const readPastedScene = async () => JSON.parse(await readFile(boardFile, "utf8")).nodes[2].scene;
  const originalScene = await readPastedScene();
  const cacheLabel = originalScene.elements.find(e => e.originalText === "Page JSON cache hit?");
  const cacheShape = originalScene.elements.find(e => e.id === cacheLabel.containerId);
  const labelTarget = preview.locator(`[data-scene-element="${cacheLabel.id}"]`);
  const quickEditor = page.getByRole("dialog", { name: "Edição rápida do elemento" });
  const inline = page.getByRole("textbox", { name: "Editar rótulo no desenho" });
  const shapeTarget = preview.locator(`[data-scene-element="${cacheShape.id}"]`);
  const wordPoint = await labelTarget.locator("text").filter({ hasText: "cache" }).evaluate(line => {
    const r = line.getExtentOfChar(line.textContent.indexOf("cache") + 2);
    const p = new DOMPoint(r.x + r.width / 2, r.y + r.height / 2).matrixTransform(line.getScreenCTM());
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(wordPoint.x, wordPoint.y);
  assert.equal(await quickEditor.count(), 0);
  assert.equal(await inline.count(), 0);
  await page.mouse.dblclick(wordPoint.x, wordPoint.y);
  await inline.waitFor();
  assert.equal(await quickEditor.count(), 0);
  assert.equal(await overlay.count(), 0);
  assert.equal(await inline.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), "cache");
  const inlineBounds = await inline.boundingBox();
  assert.ok(inlineBounds.x <= wordPoint.x && wordPoint.x <= inlineBounds.x + inlineBounds.width);
  assert.ok(inlineBounds.y <= wordPoint.y && wordPoint.y <= inlineBounds.y + inlineBounds.height);
  await page.keyboard.insertText("CACHE");
  await inline.press("Enter");
  await inline.waitFor({ state: "detached" });
  await eventually(async () => {
    const { elements } = await readPastedScene();
    assert.equal(elements.find(e => e.id === cacheLabel.id).originalText, "Page JSON CACHE hit?");
    assert.equal((await labelTarget.locator("text").allTextContents()).join(" ").trim(), "Page JSON CACHE hit?");
  });
  await labelTarget.dblclick();
  await inline.fill("Cancelar esta edição");
  await inline.press("Escape");
  await inline.waitFor({ state: "detached" });
  assert.equal((await labelTarget.locator("text").allTextContents()).join(" ").trim(), "Page JSON CACHE hit?");

  await labelTarget.click({ button: "right" });
  assert.equal(await quickEditor.getByLabel("Texto", { exact: true }).count(), 0);
  await quickEditor.getByLabel("Fundo", { exact: true }).fill("#ffde80");
  await quickEditor.getByLabel("Traço", { exact: true }).fill("#004488");
  await quickEditor.getByLabel("Cor do texto", { exact: true }).fill("#332211");
  await quickEditor.getByRole("button", { name: "Aplicar" }).click();
  await eventually(async () => {
    const { elements } = await readPastedScene();
    assert.deepEqual(elements.map(e => e.id), originalScene.elements.map(e => e.id));
    const shape = elements.find(e => e.id === cacheShape.id);
    const label = elements.find(e => e.id === cacheLabel.id);
    assert.equal(shape.backgroundColor, "#ffde80");
    assert.equal(shape.strokeColor, "#004488");
    assert.equal(label.strokeColor, "#332211");
    assert.equal(label.originalText, "Page JSON CACHE hit?");
    assert.equal(label.containerId, shape.id);
    assert.deepEqual(shape.boundElements, cacheShape.boundElements);
    assert.deepEqual(elements.filter(e => e.type === "arrow"), originalScene.elements.filter(e => e.type === "arrow"));
  });
  const undo = page.getByRole("button", { name: "Desfazer no board", exact: true });
  await undo.click();
  await undo.click();
  await eventually(async () => assert.deepEqual(await readPastedScene(), originalScene));

  // Removing the inline label leaves the shape available for a new native binding.
  await labelTarget.dblclick();
  await inline.fill("");
  await inline.press("Enter");
  await labelTarget.waitFor({ state: "detached" });
  await shapeTarget.press("Enter");
  await quickEditor.getByLabel("Texto", { exact: true }).fill("Novo rótulo");
  await quickEditor.getByLabel("Texto", { exact: true }).press("Enter");
  await eventually(async () => {
    const { elements } = await readPastedScene();
    const added = elements.find(e => !e.isDeleted && e.originalText === "Novo rótulo");
    const shape = elements.find(e => e.id === cacheShape.id);
    assert.equal(added?.containerId, shape.id);
    assert.ok(shape.boundElements.some(e => e.type === "text" && e.id === added.id));
  });
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await eventually(async () => assert.deepEqual(await readPastedScene(), originalScene));
  const edgeLabel = originalScene.elements.find(e => e.originalText === "Hit");
  const edgeTarget = preview.locator(`[data-scene-element="${edgeLabel.id}"]`);
  await edgeTarget.focus();
  await edgeTarget.press("Enter");
  await inline.fill("Acerto");
  await inline.press("Enter");
  await eventually(async () => {
    const { elements } = await readPastedScene();
    assert.equal(elements.find(e => e.id === edgeLabel.id).originalText, "Acerto");
    assert.deepEqual(elements.filter(e => e.type === "arrow"), originalScene.elements.filter(e => e.type === "arrow"));
  });
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await eventually(async () => assert.deepEqual(await readPastedScene(), originalScene));

  // Resize the pasted workflow at a non-default board zoom while its preview stays visible.
  await page.getByRole("button", { name: "Diminuir zoom", exact: true }).click();
  const eastGrip = boxes.nth(2).locator('[data-direction="e"]');
  await eastGrip.hover();
  const grip = await eastGrip.boundingBox();
  const previewBefore = await preview.boundingBox();
  const startX = grip.x + grip.width / 2;
  const startY = grip.y + grip.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX - 36, startY, { steps: 5 });
  await page.mouse.up();
  await eventually(async () => {
    const previewAfter = await preview.boundingBox();
    assert.ok(Math.abs(previewBefore.width - previewAfter.width - 36) < 1);
    assert.equal(previewBefore.height, previewAfter.height);
  });
  assert.equal(await overlay.count(), 0);
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await page.getByRole("button", { name: "Redefinir zoom", exact: true }).click();

  const pencil = boxes.nth(2).getByRole("button", { name: "Editar desenho Excalidraw" });
  assert.equal(await pencil.innerText(), "");
  await pencil.click();
  await overlay.locator("canvas.interactive").waitFor();
  await overlay.getByRole("button", { name: "Concluir edição" }).click();
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await eventually(async () => assert.equal(await boxes.count(), 2));

  // A tall flowchart with an explicitly named subgraph stays editable and readable.
  const groupedWorkflow = [
    "flowchart LR",
    ...Array.from({ length: 9 }, (_, i) => `  A${i}["Entradas de medição da unidade ${i}"] --> B${i}`),
    '  subgraph Storage["Armazenamento · projeto de exemplo"]',
    ...Array.from({ length: 9 }, (_, i) => `    B${i}["Tabela com o histórico de medições ${i}"]`),
    "  end",
  ].join("\n");
  await viewport.evaluate((el, source) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", source);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, groupedWorkflow);
  await preview.locator("text").filter({ hasText: "Armazenamento · projeto de exemplo" }).waitFor();
  assert.equal(await preview.locator("image").count(), 0);
  assert.ok(await preview.locator("text").first().evaluate(label => label.getBoundingClientRect().height >= 10));
  await eventually(async () => {
    const { elements } = await readPastedScene();
    assert.equal(elements.filter(el => el.type === "arrow").length, 9);
    const labels = elements.filter(el => el.type === "text");
    assert.equal(labels.length, 19);
    const groupLabel = labels.find(el => el.originalText === "Armazenamento · projeto de exemplo");
    const inputLabel = labels.find(el => el.originalText === "Entradas de medição da unidade 0");
    const group = elements.find(el => el.id === groupLabel.containerId);
    const input = elements.find(el => el.id === inputLabel.containerId);
    assert.ok(group.x >= input.x + input.width);
  });
  await pencil.click();
  await overlay.locator("canvas.interactive").waitFor();
  await eventually(async () => {
    const [zoomLabel] = await overlay.getByText(/^\d+%$/).allTextContents();
    assert.ok(parseInt(zoomLabel, 10) < 100, `Expected zoom to fit tall scene, got ${zoomLabel}`);
  });
  await overlay.getByRole("button", { name: "Concluir edição" }).click();
  await undo.click();
  await eventually(async () => assert.equal(await boxes.count(), 2));

  // Pasting an image from clipboard creates an image box automatically (DOM File & native Electron clipboard).
  const tinyPngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP8z8DwnwEIGBihgAEABnIB/9c3i8gAAAAASUVORK5CYII=";
  await viewport.evaluate((el, b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const file = new File([bytes], "image.png", { type: "image/png" });
    const clipboardData = new DataTransfer();
    clipboardData.items.add(file);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, tinyPngBase64);
  await eventually(async () => assert.equal(await boxes.count(), 3));
  const pastedImgBox = boxes.nth(2);
  const pastedImgEl = pastedImgBox.locator(".box-image-stage img");
  await pastedImgEl.waitFor();
  await eventually(async () => {
    assert.ok((await stat(path.join(vault, "Imagem colada.png"))).isFile());
    const w = await pastedImgEl.evaluate((img) => img.naturalWidth);
    assert.equal(w, 2);
  });
  assert.equal(
    await pastedImgBox.getByRole("combobox", { name: "Selecionar imagem do cofre" }).inputValue(),
    "Imagem colada.png",
  );

  // Native macOS/Electron clipboard image fallback (e.g., screenshot / Preview copy) creates a second image box.
  await app.evaluate(({ clipboard }, b64) => {
    globalThis.restoreClipboardRead = clipboard.read;
    const pngBytes = Buffer.from(b64, "base64");
    clipboard.read = async () => [
      {
        types: ["image/png"],
        getType: async () => new Blob([pngBytes], { type: "image/png" }),
      },
    ];
  }, tinyPngBase64);
  try {
    await viewport.evaluate((el) => {
      const clipboardData = new DataTransfer();
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    });
    await eventually(async () => assert.equal(await boxes.count(), 4));
    await eventually(async () => {
      assert.ok((await stat(path.join(vault, "Imagem colada 2.png"))).isFile());
      const w = await boxes.nth(3).locator(".box-image-stage img").evaluate((img) => img.naturalWidth);
      assert.equal(w, 2);
    });
  } finally {
    await app.evaluate(({ clipboard }) => {
      clipboard.read = globalThis.restoreClipboardRead;
      delete globalThis.restoreClipboardRead;
    });
  }
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await eventually(async () => assert.equal(await boxes.count(), 2));

  // Manually created Mermaid boxes still show labels and keep their own zoom.
  await page.locator(".board-dock").getByRole("button", { name: "Mermaid", exact: true }).click();
  const mermaidBox = boxes.nth(2);
  await mermaidBox.getByRole("textbox", { name: "Código Mermaid do box" }).fill("flowchart LR\n  A[Colar] --> B[Diagrama]");
  await mermaidBox.getByRole("button", { name: "Visualizar box" }).click();
  const mermaidSvg = mermaidBox.locator(".box-diagram-stage svg[role]");
  await mermaidSvg.waitFor();
  await mermaidSvg.locator("text").filter({ hasText: "Colar" }).first().waitFor();
  assert.equal(
    await mermaidBox.getByRole("button", { name: "Redefinir zoom do diagrama", exact: true }).textContent(),
    "100%",
  );
  await mermaidBox.getByRole("button", { name: "Aumentar zoom do diagrama", exact: true }).click();
  await mermaidBox.getByRole("button", { name: "Aumentar zoom do diagrama", exact: true }).click();
  await eventually(async () => {
    assert.equal(
      await mermaidBox.getByRole("button", { name: "Redefinir zoom do diagrama", exact: true }).textContent(),
      "140%",
    );
  });
  // Board zoom itself remains untouched at 100%
  assert.equal(
    await page.getByRole("button", { name: "Redefinir zoom", exact: true }).textContent(),
    "100%",
  );
  await mermaidBox.getByRole("button", { name: "Diminuir zoom do diagrama", exact: true }).click();
  await eventually(async () => {
    assert.equal(
      await mermaidBox.getByRole("button", { name: "Redefinir zoom do diagrama", exact: true }).textContent(),
      "120%",
    );
  });
  await mermaidBox.getByRole("button", { name: "Redefinir zoom do diagrama", exact: true }).click();
  await eventually(async () => {
    assert.equal(
      await mermaidBox.getByRole("button", { name: "Redefinir zoom do diagrama", exact: true }).textContent(),
      "100%",
    );
  });
  // Undo the manually inserted box before checking board layout persistence.
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await eventually(async () => assert.equal(await boxes.count(), 2));

  await page.getByRole("button", { name: "Grade Bento", exact: true }).click();
  await page.locator(".board-zoom-hud").waitFor();
  assert.equal(await boxZoom.inputValue(), "115");
  await eventually(async () => {
    const parsed = JSON.parse(await readFile(boardFile, "utf8"));
    assert.equal(parsed.layout, "grid");
    assert.equal(parsed.background?.pattern, "stripes");
    assert.equal(parsed.background?.color, "#eef4fb");
    assert.equal(parsed.nodes.length, 2);
    assert.equal(parsed.nodes[0].type, "excalidraw");
    assert.equal(parsed.nodes[1].type, "markdown");
    assert.equal(parsed.nodes[1].markdownZoom, 1.15);
  });

  // Phase 2: Export Markdown to PDF and HTML inside vault folder
  await page.getByRole("button", { name: "Primeiros passos", exact: true }).click();
  await page.getByRole("button", { name: "Dividido", exact: true }).click();
  await page.getByRole("button", { name: "Exportar", exact: true }).click();
  await page.getByPlaceholder("Raiz do cofre ou ex: Exportados").fill("Exportados");
  await page.getByRole("button", { name: "Salvar PDF no cofre" }).click();
  await eventually(async () => {
    const st = await stat(path.join(vault, "Exportados/Primeiros passos.pdf"));
    assert.ok(st.size > 500);
  });

  // PDF GoodNotes/Apple Markup: read-only lock by default, toggle pencil to draw + highlight
  const pdfSvg = page.locator("svg.pdf-annot-svg").first();
  await page.locator("canvas.pdf-page-canvas").first().waitFor();
  await pdfSvg.waitFor();
  const pdfZoom = page.getByRole("button", { name: "Redefinir zoom", exact: true });
  const pdfScrollArea = page.locator(".pdf-canvas-viewer");
  await zoomByWheel(page, pdfScrollArea, -100, pdfZoom, "115%");
  await zoomByWheel(page, pdfScrollArea, 100, pdfZoom, "100%");
  assert.equal(
    await page.getByRole("button", { name: "Apenas leitura", exact: true }).getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(await page.locator(".pdf-markup-bar").count(), 0);

  await page.getByRole("button", { name: "Editar PDF", exact: true }).click();
  await page.locator(".pdf-markup-bar").waitFor();
  const pdfBox = await pdfSvg.boundingBox();
  // Pen stroke
  await page.mouse.move(pdfBox.x + 80, pdfBox.y + 80);
  await page.mouse.down();
  await page.mouse.move(pdfBox.x + 180, pdfBox.y + 110, { steps: 6 });
  await page.mouse.up();
  // Choose a highlighter color and opacity, then draw a stroke.
  await page.getByRole("button", { name: "Marca-texto", exact: true }).click();
  const pdfColors = page.getByRole("group", { name: "Cores", exact: true });
  const redHighlighter = pdfColors.getByRole("button", { name: "Vermelho puro", exact: true });
  const grayHighlighter = pdfColors.getByRole("button", { name: "Cinza claro", exact: true });
  const opacitySlider = page.getByRole("slider", { name: "Opacidade", exact: true });
  assert.equal(await opacitySlider.inputValue(), "36");
  await redHighlighter.click();
  await opacitySlider.fill("63");
  const highlightBox = await pdfSvg.boundingBox();
  await page.mouse.move(highlightBox.x + 80, highlightBox.y + 150);
  await page.mouse.down();
  await page.mouse.move(highlightBox.x + 240, highlightBox.y + 150, { steps: 6 });
  await page.mouse.up();
  await eventually(async () => {
    assert.equal(await pdfSvg.locator("path").count(), 2);
  });
  const redStroke = pdfSvg.locator('path[stroke="#ff0000"]');
  assert.equal(await redStroke.getAttribute("opacity"), "0.63");
  await grayHighlighter.click();
  await opacitySlider.fill("25");
  assert.equal(await redStroke.getAttribute("opacity"), "0.63");
  // Switch back to Lock (read-only): toolbar hides, annotations remain visible
  await page.getByRole("button", { name: "Apenas leitura", exact: true }).click();
  assert.equal(await page.locator(".pdf-markup-bar").count(), 0);
  assert.equal(await pdfSvg.locator("path").count(), 2);

  // PDF reading state persistence across tab switches: zoom + scroll + edit mode
  await page.getByRole("button", { name: "Editar PDF", exact: true }).click();
  await page.getByRole("button", { name: "Aumentar zoom do PDF", exact: true }).click();
  await page.getByRole("button", { name: "Aumentar zoom do PDF", exact: true }).click();
  await page.getByText("130%", { exact: true }).waitFor();
  await page.locator(".pdf-canvas-viewer").evaluate((el) => {
    el.scrollTop = 240;
    el.dispatchEvent(new Event("scroll"));
  });
  await page.getByRole("tab", { name: "Primeiros passos", exact: true }).click();
  await page.getByRole("tab", { name: "Primeiros passos.pdf", exact: true }).click();
  await page.locator("canvas.pdf-page-canvas").first().waitFor();
  await page.getByText("130%", { exact: true }).waitFor();
  assert.equal(await opacitySlider.inputValue(), "25");
  assert.equal(await grayHighlighter.getAttribute("aria-pressed"), "true");
  assert.equal(await redStroke.getAttribute("opacity"), "0.63");
  assert.equal(
    await page.getByRole("button", { name: "Editar PDF", exact: true }).getAttribute("aria-pressed"),
    "true",
  );
  await eventually(async () => {
    const top = await page.locator(".pdf-canvas-viewer").evaluate((el) => el.scrollTop);
    assert.ok(top >= 180, `Expected restored PDF scrollTop >= 180, got ${top}`);
  });

  // Export a marked-up PDF through the file picker with distant pages still unrendered.
  const sourcePdf = await PDFDocument.create();
  const sourceFont = await sourcePdf.embedFont(StandardFonts.Helvetica);
  for (let n = 1; n <= 6; n++) {
    const sheet = sourcePdf.addPage(n === 6 ? [720, 480] : [576, 792]);
    sheet.drawText("Texto original " + n, { x: 60, y: n === 6 ? 415 : 630, font: sourceFont });
  }
  sourcePdf.getPage(5).setCropBox(40, 30, 640, 420);
  sourcePdf.getPage(5).setRotation(degrees(90));
  const fixtureName = "Relatório de revisão.pdf";
  const fixturePath = path.join(vault, fixtureName);
  const fixtureBytes = await sourcePdf.save();
  await writeFile(fixturePath, fixtureBytes);
  await page.evaluate(async (name) => {
    const activeVault = await window.solaris.current();
    await window.solaris.saveAnnotations(activeVault.id, name, {
      pages: {
        1: [
          { id: "legacy-highlight", kind: "highlighter", color: "#facc15", width: 22, points: [[80, 60], [200, 60]] },
        ],
        6: [
          { id: "rect", kind: "rect", x: 220, y: 250, w: 580, h: 130, color: "#1d4ed8" },
          { id: "note", kind: "text", x: 220, y: 430, text: "Revisão com ação\nSegunda linha", color: "#1c1d1a" },
        ],
      },
    });
  }, fixtureName);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.send("solaris:command", "refresh");
  });
  await page.getByRole("button", { name: fixtureName, exact: true }).click();
  await pdfSvg.waitFor();
  await page.getByRole("button", { name: "Editar PDF", exact: true }).click();
  await page.getByRole("button", { name: "Marca-texto", exact: true }).click();
  assert.equal(await pdfSvg.locator('path[stroke="#facc15"]').getAttribute("opacity"), "0.36");
  await redHighlighter.click();
  await opacitySlider.fill("67");
  const reviewBox = await pdfSvg.boundingBox();
  await page.mouse.move(reviewBox.x + 65, reviewBox.y + 194);
  await page.mouse.down();
  await page.mouse.move(reviewBox.x + 200, reviewBox.y + 194, { steps: 6 });
  await page.mouse.up();
  await redStroke.waitFor({ state: "attached" });
  // A distant page keeps its author annotations and layout without a canvas.
  const distant = page.locator('.pdf-page-shell[data-page="6"]');
  assert.equal(await distant.count(), 1);
  assert.equal(await distant.locator("canvas").count(), 0);
  assert.equal(await distant.locator(".pdf-annot-svg textarea").inputValue(), "Revisão com ação\nSegunda linha");
  await page.getByRole("button", { name: "Apenas leitura", exact: true }).click();
  await page.getByRole("status").filter({ hasText: "Anotações salvas no PDF original" }).waitFor();
  const annotatedOriginal = await readFile(fixturePath);
  assert.notDeepEqual(annotatedOriginal, Buffer.from(fixtureBytes));
  const exportPath = path.join(profile, "Revisão exportada.pdf");
  const exportButton = page.getByRole("button", { name: "Exportar PDF anotado…", exact: true });
  async function mockPdfDestination(destination) {
    await app.evaluate(({ dialog }, filename) => {
      const show = dialog.showSaveDialog;
      dialog.showSaveDialog = async (_window, options) => {
        dialog.showSaveDialog = show;
        if (!options.defaultPath.endsWith("Relatório de revisão (anotado).pdf") ||
            options.filters[0].extensions[0] !== "pdf") {
          throw new Error("Unexpected PDF save dialog options");
        }
        return filename ? { canceled: false, filePath: filename } : { canceled: true };
      };
    }, destination);
  }
  await mockPdfDestination(null);
  await exportButton.click();
  await exportButton.waitFor();
  await eventually(async () => assert.equal(await exportButton.isEnabled(), true));
  await assert.rejects(stat(exportPath), { code: "ENOENT" });
  await mockPdfDestination(fixturePath);
  await exportButton.click();
  await page.getByRole("alert").filter({ hasText: "preservar o PDF original" }).waitFor();
  await mockPdfDestination(exportPath);
  await exportButton.click();
  await page.getByRole("alert").filter({ hasText: "Cópia anotada salva" }).waitFor();
  assert.deepEqual(await readFile(fixturePath), annotatedOriginal);
  const exportedPdf = await PDFDocument.load(await readFile(exportPath));
  assert.equal(exportedPdf.getPageCount(), 6);
  assert.equal(exportedPdf.getPage(5).getRotation().angle, 90);
  assert.deepEqual(exportedPdf.getPage(5).getCropBox(), sourcePdf.getPage(5).getCropBox());
  // The PDF preserves both the legacy default and the custom stroke opacity.
  const overlays = exportedPdf.getPage(0).node.Resources().lookup(PDFName.of("XObject"));
  const form = exportedPdf.context.lookup(overlays.values()[0]);
  const states = form.dict.lookup(PDFName.of("Resources")).lookup(PDFName.of("ExtGState"));
  const opacities = states.values().map(ref =>
    exportedPdf.context.lookup(ref).lookup(PDFName.of("CA")).asNumber(),
  );
  assert.deepEqual(opacities.sort(), [0.36, 0.67]);
  assert.ok(exportedPdf.getPage(5).node.Resources().get(PDFName.of("XObject")));
  await page.getByRole("tab", { name: "Primeiros passos.pdf", exact: true }).click();

  // HTML creation & preview
  await fileAction("Novo HTML (.html)");
  await renameTitle(page, "Sem título", "Resumo");
  await page.locator("iframe.html-iframe").waitFor();

  await page.getByRole("button", { name: "Fixar no Quadro" }).click();
  await page.getByRole("button", { name: "Canvas Livre", exact: true }).click();
  await eventually(async () => {
    const { nodes } = JSON.parse(await readFile(boardFile, "utf8"));
    assert.equal(nodes.length, 3);
    assert.equal(nodes[0].backgroundColor, "#c8b4de");
    assert.equal(await surfaceColor(), "rgb(200, 180, 222)");
    const pinned = nodes[2];
    assert.equal(pinned.file, "Exportados/Resumo.html");
    for (const n of nodes.slice(0, 2)) {
      assert.ok(pinned.x >= n.x + n.width || pinned.y >= n.y + n.height ||
        pinned.x + pinned.width <= n.x || pinned.y + pinned.height <= n.y);
    }
  });

  // Open a board saved by 0.2.0 with two overlapping Markdown notes.
  const legacyNodes = [36, 96].map((x, i) => ({
    id: "old-" + i, type: "markdown", title: "Nota " + i, text: "Texto " + i,
    x, y: 36 + i * 52, width: 320, height: 240,
  }));
  const legacyPath = path.join(vault, "Antigo.sboard");
  await writeFile(legacyPath, JSON.stringify({ nodes: legacyNodes, edges: [] }));
  await fileAction("Atualizar cofre");
  await page.getByRole("button", { name: "Antigo", exact: true }).click();
  await page.getByRole("button", { name: "Separar blocos", exact: true }).click();
  await eventually(async () => {
    const { nodes } = JSON.parse(await readFile(legacyPath, "utf8"));
    const [a, b] = nodes;
    assert.ok(b.x >= a.x + a.width || b.y >= a.y + a.height);
    assert.deepEqual(nodes.map(n => n.text), legacyNodes.map(n => n.text));
  });
  await page.getByRole("tab", { name: "Quadro", exact: true }).click();
  await page.locator('.tab-item.active [title="Quadro.sboard"]').waitFor({ state: "attached" });
  await showFiles();
  await page.getByRole("tab", { name: "Antigo", exact: true }).click();
  await page.locator(".board-box").nth(1).waitFor();
  assert.equal(await page.getByRole("button", { name: "Separar blocos", exact: true }).count(), 0);

  // The same title controls work on all box types, including boards predating title styles.
  const types = ["excalidraw", "image", "pdf", "html", "markdown", "mermaid"];
  const titlesPath = path.join(vault, "Títulos.sboard");
  await writeFile(titlesPath, JSON.stringify({ layout: "grid", nodes: types.map(type => ({
    type, id: type, title: type, file: type === "excalidraw" ? "Mapa.excalidraw" : "",
    text: type === "mermaid" ? "graph LR\nA --> B" : "",
  })) }));
  await fileAction("Atualizar cofre");
  await page.getByRole("button", { name: "Títulos", exact: true }).click();
  for (const [index, type] of types.entries()) {
    const box = boxes.nth(index);
    const title = box.getByRole("textbox", { name: "Título do box", exact: true });
    const menu = box.getByRole("group", { name: "Formatação do título" });
    await eventually(async () => {
      assert.equal(await title.inputValue(), type);
      assert.equal(await title.evaluate(el => getComputedStyle(el).fontSize), "12.5px");
    });
    await box.getByRole("button", { name: "Formatar título do box" }).click();
    await menu.getByLabel("Título", { exact: true }).fill("Título " + type);
    await menu.getByLabel("Fonte do título", { exact: true }).selectOption("georgia");
    await menu.getByLabel("Tamanho do título", { exact: true }).selectOption("24");
    await menu.getByRole("button", { name: "Centralizar" }).click();
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    assert.equal(await title.inputValue(), "Título " + type);
    const css = await title.evaluate(el => [getComputedStyle(el).fontSize, getComputedStyle(el).fontFamily, getComputedStyle(el).textAlign]);
    assert.deepEqual(css, ["24px", "Georgia, serif", "center"]);
    const inputRect = await title.boundingBox();
    const actions = await box.locator(".box-head-actions").boundingBox();
    const boxRect = await box.boundingBox();
    assert.ok(inputRect.x >= boxRect.x && inputRect.x + inputRect.width <= actions.x);
    assert.ok(Math.abs((inputRect.y + inputRect.height / 2) - (actions.y + actions.height / 2)) < 1);
    if (inputRect.width + 2 * (actions.width + 17) <= boxRect.width) {
      assert.ok(Math.abs((inputRect.x + inputRect.width / 2) - (boxRect.x + boxRect.width / 2)) < 1);
    }
  }
  assert.equal(await boxes.locator(".board-box-head > svg, .box-dot").count(), 0);
  assert.equal(await boxes.first().getByRole("combobox", { name: "Fonte do Excalidraw" }).count(), 0);
  await boxes.first().locator(".excalidraw-svg-host svg").waitFor();
  const head = await boxes.first().locator(".board-box-head").boundingBox();
  const stage = await boxes.first().locator(".box-excalidraw-stage").boundingBox();
  assert.ok(Math.abs(stage.y - head.y - head.height) < 1);
  await page.getByRole("tab", { name: "Antigo", exact: true }).click();
  await page.getByRole("tab", { name: "Títulos", exact: true }).click();
  await eventually(async () => {
    const { nodes } = JSON.parse(await readFile(titlesPath, "utf8"));
    assert.deepEqual(nodes.map(n => n.title), types.map(type => "Título " + type));
    for (const node of nodes) assert.deepEqual(node.titleStyle, { font: "georgia", size: 24, align: "center" });
  });
  await page.getByRole("button", { name: "Canvas Livre", exact: true }).click();
  const styleMenu = boxes.first().getByRole("group", { name: "Formatação do título" });
  await boxes.first().getByRole("button", { name: "Formatar título do box" }).click();
  await styleMenu.getByRole("button", { name: "Alinhar à direita" }).click();
  assert.equal(await boxes.first().locator(".box-title-input").evaluate(el => getComputedStyle(el).textAlign), "right");
  await styleMenu.getByRole("button", { name: "Restaurar padrão" }).click();
  await page.keyboard.press("Escape");
  assert.equal(await boxes.first().locator(".box-title-input").evaluate(el => getComputedStyle(el).fontSize), "12.5px");
  assert.equal(await boxes.nth(1).locator(".box-title-input").evaluate(el => getComputedStyle(el).fontSize), "24px");

  await page.getByRole("button", { name: "Exportar", exact: true }).click();
  await page.getByLabel("Formato de exportação").selectOption("html");
  await page.getByRole("button", { name: "Salvar HTML no cofre" }).click();
  await eventually(async () => {
    const html = await readFile(path.join(vault, "Títulos.html"), "utf8");
    assert.match(html, /font-family:Georgia, serif;font-size:24px;text-align:center">Título image</);
  });

  // Infinite Canvas Livre: scrolling right/down and mouse panning expand the canvas infinitely.
  await page.getByRole("tab", { name: "Títulos", exact: true }).click();
  const stageEl = page.locator(".board-canvas-stage");
  const initialStage = await stageEl.evaluate((el) => ({
    w: parseFloat(el.style.width),
    h: parseFloat(el.style.height),
  }));
  assert.ok(initialStage.w >= 2200, `Expected wide initial infinite canvas, got ${initialStage.w}`);
  assert.ok(initialStage.h >= 1600, `Expected tall initial infinite canvas, got ${initialStage.h}`);
  await viewport.evaluate((el) => {
    el.scrollLeft = el.scrollWidth - el.clientWidth;
    el.scrollTop = el.scrollHeight - el.clientHeight;
    el.dispatchEvent(new Event("scroll"));
  });
  await eventually(async () => {
    const grown = await stageEl.evaluate((el) => ({
      w: parseFloat(el.style.width),
      h: parseFloat(el.style.height),
    }));
    assert.ok(grown.w > initialStage.w, `Expected infinite canvas width > ${initialStage.w}, got ${grown.w}`);
    assert.ok(grown.h > initialStage.h, `Expected infinite canvas height > ${initialStage.h}, got ${grown.h}`);
  });
  // Hand tool mouse drag pans further right and down cleanly.
  await page.getByRole("button", { name: "Mão", exact: true }).click();
  const scrollBeforePan = await viewport.evaluate((el) => ({ l: el.scrollLeft, t: el.scrollTop }));
  const vpRect = await viewport.boundingBox();
  await page.mouse.move(vpRect.x + vpRect.width * 0.7, vpRect.y + vpRect.height * 0.7);
  await page.mouse.down();
  await page.mouse.move(vpRect.x + vpRect.width * 0.3, vpRect.y + vpRect.height * 0.3, { steps: 6 });
  await page.mouse.up();
  await eventually(async () => {
    const afterPan = await viewport.evaluate((el) => ({ l: el.scrollLeft, t: el.scrollTop }));
    assert.ok(afterPan.l > scrollBeforePan.l + 80, `Expected mouse pan right`);
    assert.ok(afterPan.t > scrollBeforePan.t + 60, `Expected mouse pan down`);
  });
  await page.getByRole("button", { name: "Selecionar", exact: true }).click();

  // Paginated Board mode ("Páginas"): vertical page sheets with infinite downward scroll + explicit "+ Nova página".
  await page.getByRole("button", { name: "Páginas", exact: true }).click();
  const pageSheets = page.locator(".board-page-sheet");
  await eventually(async () => assert.ok((await pageSheets.count()) >= 2));
  const pagesBeforeScroll = await pageSheets.count();
  await viewport.evaluate((el) => {
    el.scrollTop = el.scrollHeight - el.clientHeight;
    el.dispatchEvent(new Event("scroll"));
  });
  await eventually(async () => {
    assert.ok(
      (await pageSheets.count()) > pagesBeforeScroll,
      `Expected infinite vertical scroll to generate more pages`,
    );
  });
  const pagesBeforeBtn = await pageSheets.count();
  await page.getByRole("button", { name: "Nova página", exact: true }).click();
  await eventually(async () => assert.equal(await pageSheets.count(), pagesBeforeBtn + 1));
  await page.getByRole("button", { name: "Canvas Livre", exact: true }).click();

  // Dragging an HTML file from the sidebar OR from Finder onto the board creates linked HTML boxes automatically.
  const boxesBeforeHtmlDrop = await boxes.count();
  await viewport.evaluate((el) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "Títulos.html");
    dt.setData("application/x-solaris-entry", JSON.stringify({ name: "Títulos.html", kind: "html" }));
    el.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
    el.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await eventually(async () => assert.equal(await boxes.count(), boxesBeforeHtmlDrop + 1));
  const sidebarDroppedHtmlBox = boxes.nth(boxesBeforeHtmlDrop);
  assert.equal(
    await sidebarDroppedHtmlBox.getByRole("combobox", { name: "Fonte HTML do box" }).inputValue(),
    "Títulos.html",
  );
  await sidebarDroppedHtmlBox.locator("iframe.board-iframe").waitFor();

  await viewport.evaluate((el) => {
    const file = new File(
      ["<!doctype html><html><body><h2>Widget Externo</h2></body></html>"],
      "widget-externo.html",
      { type: "text/html" },
    );
    const dt = new DataTransfer();
    dt.items.add(file);
    el.dispatchEvent(new DragEvent("dragover", { dataTransfer: dt, bubbles: true, cancelable: true }));
    el.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await eventually(async () => assert.equal(await boxes.count(), boxesBeforeHtmlDrop + 2));
  const externalDroppedHtmlBox = boxes.nth(boxesBeforeHtmlDrop + 1);
  await eventually(async () => {
    assert.ok((await stat(path.join(vault, "widget-externo.html"))).isFile());
    assert.equal(
      await externalDroppedHtmlBox.getByRole("combobox", { name: "Fonte HTML do box" }).inputValue(),
      "widget-externo.html",
    );
  });
  await externalDroppedHtmlBox.locator("iframe.board-iframe").waitFor();

  // Board Laser Pointer: draws temporary red fading trail directly across any boxes without moving them.
  const laserBtn = page.getByRole("button", { name: "Laser", exact: true });
  await laserBtn.click();
  const laserCanvas = page.locator(".board-laser-overlay");
  await eventually(async () => assert.equal(await laserCanvas.getAttribute("data-laser-active"), "true"));
  const firstBoxBeforeLaser = await boxes.first().boundingBox();
  const lcBox = await laserCanvas.boundingBox();
  await page.mouse.move(lcBox.x + 80, lcBox.y + 80);
  await page.mouse.down();
  await page.mouse.move(lcBox.x + 260, lcBox.y + 180, { steps: 8 });
  await eventually(async () => {
    const redPixels = await laserCanvas.evaluate((c) => {
      const ctx = c.getContext("2d");
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 180 && data[i + 3] > 40) count++;
      }
      return count;
    });
    assert.ok(redPixels > 20, `Expected visible red laser pixels on board overlay, got ${redPixels}`);
  });
  await page.mouse.up();
  await page.mouse.move(0, 0);
  // Box underneath stayed untouched
  const firstBoxAfterLaser = await boxes.first().boundingBox();
  assert.equal(Math.round(firstBoxAfterLaser.x), Math.round(firstBoxBeforeLaser.x));
  assert.equal(Math.round(firstBoxAfterLaser.y), Math.round(firstBoxBeforeLaser.y));
  // Temporary trail fades away cleanly
  await eventually(async () => {
    const redPixels = await laserCanvas.evaluate((c) => {
      const ctx = c.getContext("2d");
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 180 && data[i + 3] > 40) count++;
      }
      return count;
    });
    assert.equal(redPixels, 0, `Expected temporary laser trail to fade completely`);
  });
  await page.keyboard.press("Escape");
  await eventually(async () => assert.equal(await laserCanvas.getAttribute("data-laser-active"), "false"));

  // Obsidian-style folder right-click context menu: create folder "scion" at root and create drawing inside it
  await page.getByRole("button", { name: "Primeiros passos", exact: true }).click();
  await fileAction("Nova pasta");
  await page.getByRole("textbox", { name: "Nome", exact: true }).fill("scion");
  await page.getByRole("button", { name: "Criar", exact: true }).click();
  const scionFolder = page.getByRole("button", { name: "scion", exact: true });
  await scionFolder.waitFor();
  await scionFolder.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Novo desenho (.excalidraw)" }).click();
  await renameTitle(page, "Sem título", "FluxoScion");
  await eventually(async () => {
    const st = await stat(path.join(vault, "scion/FluxoScion.excalidraw"));
    assert.ok(st.size > 10);
  });

  // Excalidraw Laser Pointer button + shortcut inside Drawing editor.
  const excalidrawLaserBtn = page.locator("button.solaris-excalidraw-laser");
  await excalidrawLaserBtn.waitFor();
  assert.equal(await excalidrawLaserBtn.getAttribute("aria-pressed"), "false");
  await excalidrawLaserBtn.click();
  await eventually(async () => assert.equal(await excalidrawLaserBtn.getAttribute("aria-pressed"), "true"));
  const exCanvas = page.locator("canvas.interactive").first();
  const exBox = await exCanvas.boundingBox();
  await page.mouse.move(exBox.x + exBox.width * 0.35, exBox.y + exBox.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(exBox.x + exBox.width * 0.55, exBox.y + exBox.height * 0.55, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press("l");
  await eventually(async () => assert.equal(await excalidrawLaserBtn.getAttribute("aria-pressed"), "false"));

  await page.locator("nav").getByTitle("scion/FluxoScion.excalidraw", { exact: true })
    .dragTo(page.getByRole("button", { name: "Exportados", exact: true }));
  await eventually(async () => assert.ok((await stat(path.join(vault, "Exportados/FluxoScion.excalidraw"))).isFile()));
  await assert.rejects(stat(path.join(vault, "scion/FluxoScion.excalidraw")), { code: "ENOENT" });

  // Native file drags carry paths from the OS even when the folder is collapsed.
  const importFolder = path.join(vault, "benchmarks");
  await mkdir(importFolder);
  await fileAction("Atualizar cofre");
  const folderRow = page.getByRole("button", { name: "benchmarks", exact: true });
  await folderRow.click();
  await folderRow.scrollIntoViewIfNeeded();
  const externalHtml = path.join(profile, "relatório.html");
  const htmlSource = `<!doctype html><h1>Resultados do benchmark</h1><table><tbody></tbody></table>
    <script>
      for (const score of [92.3, 88.6]) {
        document.querySelector("tbody").insertRow().insertCell().textContent = score + "%";
      }
    </script>`;
  const externalPdf = path.join(profile, "resultado.pdf");
  const pdfBytes = await readFile(path.join(vault, "Exportados/Primeiros passos.pdf"));
  await writeFile(externalHtml, htmlSource);
  await writeFile(externalPdf, pdfBytes);
  const dropSession = await page.context().newCDPSession(page);
  async function dropOnFolder(files) {
    await folderRow.scrollIntoViewIfNeeded();
    const rect = await folderRow.boundingBox();
    const drag = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2,
      data: { items: [], files, dragOperationsMask: 1 } };
    await dropSession.send("Input.dispatchDragEvent", { ...drag, type: "dragEnter" });
    await dropSession.send("Input.dispatchDragEvent", { ...drag, type: "dragOver" });
    await page.locator('.drag-over[data-folder="benchmarks"]').waitFor();
    await dropSession.send("Input.dispatchDragEvent", { ...drag, type: "drop" });
  }
  await dropOnFolder([externalHtml]);
  const imported = page.getByTitle("benchmarks/relatório.html", { exact: true });
  await imported.waitFor();
  assert.equal(await readFile(path.join(importFolder, "relatório.html"), "utf8"), htmlSource);
  assert.equal(await readFile(externalHtml, "utf8"), htmlSource);
  await writeFile(externalHtml, "<h1>Versão alterada na origem</h1>");
  await dropOnFolder([externalHtml, externalPdf]);
  await page.getByRole("alert").filter({ hasText: "relatório.html já existe" }).waitFor();
  assert.equal(await readFile(path.join(importFolder, "relatório.html"), "utf8"), htmlSource);
  assert.deepEqual(await readFile(path.join(importFolder, "resultado.pdf")), pdfBytes);
  await assert.rejects(stat(path.join(vault, "relatório.html")), { code: "ENOENT" });
  await imported.click();
  const htmlFrame = page.frameLocator("iframe.html-iframe");
  await htmlFrame.getByRole("heading", { name: "Resultados do benchmark" }).waitFor();
  const htmlPreview = page.locator("iframe.html-iframe");
  const htmlZoom = page.getByRole("button", { name: "Redefinir zoom", exact: true });
  await zoomByWheel(page, htmlPreview, -100, htmlZoom, "115%");
  assert.equal(await htmlPreview.evaluate(el => getComputedStyle(el).zoom), "1.15");
  await zoomByWheel(page, htmlPreview, 100, htmlZoom, "100%");

  const scores = htmlFrame.getByRole("cell");
  await scores.first().waitFor();
  assert.deepEqual(await scores.allTextContents(), ["92.3%", "88.6%"]);
  const scripts = page.getByLabel("Permitir JS local");
  await scripts.uncheck();
  await page.locator("iframe.html-iframe[srcdoc]").waitFor();
  await htmlFrame.getByRole("heading", { name: "Resultados do benchmark" }).waitFor();
  await zoomByWheel(page, htmlPreview, -100, htmlZoom, "115%");
  await zoomByWheel(page, htmlPreview, 100, htmlZoom, "100%");
  assert.equal(await scores.count(), 0);
  await scripts.check();
  await scores.first().waitFor();
  await page.getByRole("button", { name: "Dividido", exact: true }).click();
  await page.getByRole("textbox", { name: "Editor HTML" }).fill(htmlSource.replace("88.6", "90.1"));
  await htmlFrame.getByRole("cell", { name: "90.1%" }).waitFor();
  const htmlEditor = page.getByRole("textbox", { name: "Editor HTML" });
  await zoomByWheel(page, htmlEditor, -100, htmlZoom, "115%");
  await zoomByWheel(page, htmlEditor, 100, htmlZoom, "100%");

  const wordSource = path.join(profile, "Word zoom.txt");
  const wordContent = "Conteúdo de teste do Word";
  await writeFile(wordSource, wordContent);
  for (const extension of ["docx", "doc"]) {
    const wordName = "Word zoom." + extension;
    const wordPath = path.join(vault, wordName);
    execFileSync("/usr/bin/textutil", ["-convert", extension, "-output", wordPath, wordSource]);
    const originalWord = await readFile(wordPath);
    await fileAction("Atualizar cofre");
    await page.locator("nav").getByTitle(wordName, { exact: true }).click();
    const wordSelector = `iframe.word-iframe[title="${wordName}"]`;
    const wordFrame = page.locator(wordSelector);
    const wordText = page.frameLocator(wordSelector).getByText(wordContent, { exact: true });
    const wordZoom = page.getByRole("button", { name: "Redefinir zoom", exact: true });
    await wordText.waitFor();
    await eventually(async () => {
      assert.equal(await wordFrame.evaluate(frame => frame.contentDocument.readyState), "complete");
    });
    await zoomByWheel(page, wordFrame, -100, wordZoom, "115%");
    assert.equal(await wordFrame.evaluate(el => getComputedStyle(el).zoom), "1.15");
    await zoomByWheel(page, wordFrame, 100, wordZoom, "100%");
    assert.deepEqual(await readFile(wordPath), originalWord);
  }

  const reportDir = path.join(profile, "Rodada 01");
  const assets = path.join(reportDir, "assets");
  const extensionless = "RAG Engine vs Agent Retrieval";
  const sourceReport = '<!doctype html><html><head><link rel="stylesheet" href="assets/cores.css"></head>' +
    '<body><h1>Comparação de resultados</h1><img src="assets/marca.svg"></body></html>';
  await mkdir(path.join(assets, "vazia"), { recursive: true });
  await writeFile(path.join(reportDir, extensionless), sourceReport);
  await writeFile(path.join(assets, "cores.css"), "h1 {color: rgb(12, 34, 56)}");
  await writeFile(path.join(assets, "marca.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="41" height="12"/>');
  await dropOnFolder([reportDir]);
  await page.getByTitle("benchmarks/Rodada 01/" + extensionless, { exact: true }).click();
  const heading = htmlFrame.getByRole("heading", { name: "Comparação de resultados" });
  await heading.waitFor();
  await eventually(async () => {
    assert.equal(await heading.evaluate(el => getComputedStyle(el).color), "rgb(12, 34, 56)");
    assert.equal(await htmlFrame.locator("img").evaluate(el => el.naturalWidth), 41);
  });
  assert.ok((await stat(path.join(importFolder, "Rodada 01/assets/vazia"))).isDirectory());
  assert.equal(await readFile(path.join(importFolder, "Rodada 01", extensionless), "utf8"), sourceReport);
  await writeFile(path.join(reportDir, "outro.txt"), "novo");
  await dropOnFolder([reportDir]);
  await page.getByRole("alert").filter({ hasText: "Rodada 01 já existe" }).waitFor();
  await assert.rejects(stat(path.join(importFolder, "Rodada 01/outro.txt")), { code: "ENOENT" });
  await dropSession.detach();

  // Both context menus send the absolute path to the native clipboard.
  await app.evaluate(({ clipboard }) => {
    globalThis.restoreClipboard = clipboard.writeText;
    clipboard.writeText = text => { globalThis.copiedPath = text; };
  });
  try {
    for (const relative of ["benchmarks/Rodada 01", "benchmarks/relatório.html"]) {
      await page.locator("nav").getByTitle(relative, { exact: true }).click({ button: "right" });
      await page.getByRole("menuitem", { name: "Copiar caminho completo" }).click();
      await eventually(async () => {
        const copied = await app.evaluate(() => globalThis.copiedPath);
        assert.equal(copied, path.join(vault, relative));
      });
    }
  } finally {
    await app.evaluate(({ clipboard }) => {
      clipboard.writeText = globalThis.restoreClipboard;
      delete globalThis.restoreClipboard;
      delete globalThis.copiedPath;
    });
  }

  // Right-click file -> Duplicate
  await page.getByRole("button", { name: "FluxoScion", exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Duplicar" }).click();
  await eventually(async () => {
    const st = await stat(path.join(vault, "Exportados/FluxoScion (cópia).excalidraw"));
    assert.ok(st.size > 10);
  });

  // Command Palette opens & filters
  await page.getByRole("button", { name: "Paleta de comandos (⌘P)" }).click();
  await page.getByRole("dialog", { name: "Paleta de comandos" }).waitFor();
  await page.keyboard.press("Escape");

  // Switch back to Teste local, verify tabs & autosave on close
  await page.getByRole("button", { name: "Teste local", exact: true }).click();
  await page.getByRole("button", { name: "Mapa", exact: true }).click();
  await canvas.waitFor();
  await page.getByRole("button", { name: "Teste local", exact: true }).click();
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await editor.fill("Última edição antes de fechar");
  await Promise.all([
    app.waitForEvent("close", { timeout: 10000 }),
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].close(),
    ),
  ]);
  assert.equal(
    await readFile(path.join(vault, "Teste local.md"), "utf8"),
    "Última edição antes de fechar",
  );
  page = await launch();
  await page.getByRole("button", { name: "Teste local", exact: true }).click();
  await page
    .getByText("Última edição antes de fechar", { exact: true })
    .waitFor();
  const restoredNoteZoom = page.getByRole("button", { name: "Redefinir zoom", exact: true });
  assert.equal(await restoredNoteZoom.textContent(), "115%");
  await restoredNoteZoom.click();
  assert.equal(await restoredNoteZoom.textContent(), "100%");
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  // Verify PDF zoom, scroll, and edit mode survive full app restart
  await page.getByRole("button", { name: "Primeiros passos.pdf", exact: true }).click();
  await page.locator("canvas.pdf-page-canvas").first().waitFor();
  await page.getByText("130%", { exact: true }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Editar PDF", exact: true }).getAttribute("aria-pressed"),
    "true",
  );
  await eventually(async () => {
    const top = await page.locator(".pdf-canvas-viewer").evaluate((el) => el.scrollTop);
    assert.ok(top >= 180, `Expected PDF scrollTop >= 180 after restart, got ${top}`);
  });

  // Change the application language with a document open, then check other views and relaunch.
  await page.getByRole("button", { name: "Configurações", exact: true }).click();
  await page.getByRole("tab", { name: "Idioma", exact: true }).click();
  await page.getByLabel("Idioma do aplicativo").selectOption("en-US");
  await page.getByLabel("App language").waitFor();
  assert.equal(await page.locator("html").getAttribute("lang"), "en-US");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("toolbar", { name: "PDF annotation tools" }).waitFor();
  await page.getByRole("button", { name: "Highlighter", exact: true }).waitFor();
  const nativeMenuLabels = () => app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu().items.map(item => item.label));
  assert.ok((await nativeMenuLabels()).includes("File"));
  assert.ok((await nativeMenuLabels()).includes("View"));
  await page.locator("nav").getByTitle("Quadro.sboard", { exact: true }).click();
  await page.getByRole("toolbar", { name: "Add a box to the board" }).waitFor();
  await showFiles("Toggle sidebar");
  await page.getByRole("button", { name: "Create or import", exact: true }).waitFor();
  await page.getByRole("button", { name: "Create or import", exact: true }).click();
  await page.getByRole("menuitem", { name: "New Jupyter notebook (.ipynb)", exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator("nav").getByTitle("Mapa.excalidraw", { exact: true }).click();
  await page.getByTestId("toolbar-rectangle").waitFor({ state: "attached" });
  assert.equal(await page.getByTestId("toolbar-rectangle").getAttribute("aria-label"), "Rectangle");
  await page.locator("nav").getByTitle("Exportados/Resumo.html", { exact: true }).click();
  await page.getByRole("button", { name: "Preview", exact: true }).waitFor();
  await page.locator("nav").getByTitle("Teste local.md", { exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Copy full path" }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator("nav").getByTitle("Teste local.md", { exact: true }).click();
  await page.getByText("Última edição antes de fechar", { exact: true }).waitFor();
  await app.close();
  page = await launch();
  await page.getByRole("button", { name: "Create or import", exact: true }).waitFor();
  assert.ok((await nativeMenuLabels()).includes("File"));
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Language", exact: true }).click();
  assert.equal(await page.getByLabel("App language").inputValue(), "en-US");
  await page.getByLabel("App language").selectOption("pt-BR");
  await page.getByLabel("Idioma do aplicativo").waitFor();
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  assert.equal(await page.locator("html").getAttribute("lang"), "pt-BR");
  assert.ok((await nativeMenuLabels()).includes("Arquivo"));

  const existing = path.join(profile, "Cofre existente");
  await mkdir(path.join(existing, ".obsidian"), { recursive: true });
  await writeFile(path.join(existing, ".obsidian", "app.json"), "{}");
  await writeFile(path.join(existing, "Índice.md"), "# Meu índice");
  const image = path.join(profile, "Foto.png");
  await writeFile(
    image,
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFMkAAAAASUVORK5CYII=",
      "base64",
    ),
  );
  // Only replace the OS picker. The actual buttons, IPC and disk operations run normally.
  await app.evaluate(
    ({ dialog }, [directory, source]) => {
      dialog.showOpenDialog = async (_window, options) => ({
        canceled: false,
        filePaths: [
          options.properties.includes("openDirectory") ? directory : source,
        ],
      });
    },
    [existing, image],
  );
  const openImportSettings = async () => {
    await page.getByRole("button", { name: "Configurações", exact: true }).click();
    await page.getByRole("tab", { name: "Importação" }).click();
  };
  await openImportSettings();
  await page.getByRole("button", { name: "Abrir outro caderno" }).click();
  await page.getByRole("heading", { name: "Meu índice" }).waitFor();
  await openImportSettings();
  await page.getByRole("button", { name: "Importar arquivos" }).click();
  await page.getByRole("button", { name: "Foto.png", exact: true }).click();
  await page.getByRole("img", { name: "Foto.png" }).waitFor();
  await fileAction("Nova pasta");
  await page
    .getByRole("textbox", { name: "Nome", exact: true })
    .fill("Projetos");
  await page.getByRole("button", { name: "Criar", exact: true }).click();
  await page.getByRole("button", { name: "Projetos", exact: true }).waitFor();
  assert.equal(
    await readFile(path.join(existing, ".obsidian/app.json"), "utf8"),
    "{}",
  );
  assert.equal(
    JSON.parse(await readFile(path.join(profile, "vault.json"), "utf8")).root,
    await (await import("node:fs/promises")).realpath(existing),
  );

  const resizer = () => page.getByRole("separator", { name: "Redimensionar barra lateral" });
  const sidebarWidth = () => page.locator(".vault-sidebar").evaluate(el => el.getBoundingClientRect().width);
  const gripRect = await resizer().boundingBox();
  const originalWidth = await sidebarWidth();
  const gripX = gripRect.x + gripRect.width / 2;
  const gripY = gripRect.y + gripRect.height / 2;
  await page.mouse.move(gripX, gripY);
  assert.equal(await resizer().evaluate(el => getComputedStyle(el).cursor), "col-resize");
  await page.mouse.down();
  await page.mouse.move(gripX + 90, gripY, { steps: 9 });
  await page.mouse.up();
  const expandedWidth = originalWidth + 90;
  await eventually(async () => assert.equal(await sidebarWidth(), expandedWidth));
  assert.equal(await page.locator(".chrome-left").evaluate(el => el.getBoundingClientRect().width), expandedWidth);
  await resizer().press("ArrowLeft");
  const savedWidth = expandedWidth - 16;
  assert.equal(await sidebarWidth(), savedWidth);

  await mkdir(path.join(existing, "Outros"));
  await fileAction("Atualizar cofre");
  const sidebarEntry = name => page.locator("nav").getByTitle(name, { exact: true });
  const iconColor = name => sidebarEntry(name).locator(".sidebar-file-icon").evaluate(el => getComputedStyle(el).color);
  const colorMenu = () => page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Cor do ícone da pasta" }) });
  async function openFolderColors(folder) {
    await sidebarEntry(folder).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Cor do ícone da pasta", exact: true }).click();
    await colorMenu().waitFor();
  }
  const defaultFolderColor = await iconColor("Outros");
  await openFolderColors("Projetos");
  await colorMenu().getByRole("button", { name: "Verde", exact: true }).click();
  await colorMenu().getByRole("button", { name: "Fechar", exact: true }).click();
  assert.equal(await iconColor("Projetos"), "rgb(38, 155, 106)");
  assert.equal(await iconColor("Outros"), defaultFolderColor);
  await openFolderColors("Outros");
  await colorMenu().getByLabel("Cor personalizada", { exact: true }).fill("#aa2255");
  await colorMenu().getByRole("button", { name: "Fechar", exact: true }).click();
  assert.equal(await iconColor("Outros"), "rgb(170, 34, 85)");
  await sidebarEntry("Projetos").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renomear / Mover…", exact: true }).click();
  await page.getByRole("textbox", { name: "Novo nome", exact: true }).fill("Planejamento");
  await page.getByRole("button", { name: "Renomear / Mover", exact: true }).click();
  assert.equal(await iconColor("Planejamento"), "rgb(38, 155, 106)");
  await app.close();
  page = await launch();
  await sidebarEntry("Planejamento").waitFor();
  assert.equal(await sidebarWidth(), savedWidth);
  assert.equal(await iconColor("Planejamento"), "rgb(38, 155, 106)");
  assert.equal(await iconColor("Outros"), "rgb(170, 34, 85)");
  assert.equal(await iconColor("Índice.md"), "rgb(96, 165, 250)");
  await openFolderColors("Outros");
  await colorMenu().getByRole("button", { name: "Restaurar padrão", exact: true }).click();
  await colorMenu().getByRole("button", { name: "Fechar", exact: true }).click();
  assert.equal(await iconColor("Outros"), defaultFolderColor);

  // Folder row highlight: Estilo C (Tint suave + guia) with same folder color, then Estilo B (Faixa sólida) with custom color.
  await writeFile(path.join(existing, "Planejamento", "Escopo.md"), "# Escopo\n");
  await fileAction("Atualizar cofre");
  await sidebarEntry("Planejamento/Escopo.md").waitFor();

  const folderRowEl = name => page.locator(`.entry-row[data-folder="${name}"]`);
  await openFolderColors("Planejamento");
  const folderDialogBounds = await colorMenu().boundingBox();
  await colorMenu().getByRole("checkbox", { name: /Destacar pasta/ }).check();
  assert.deepEqual(await colorMenu().boundingBox(), folderDialogBounds);
  await colorMenu().getByRole("button", { name: "Tint suave + guia", exact: true }).click();
  await colorMenu().getByRole("button", { name: "Fechar", exact: true }).click();
  await eventually(async () => {
    assert.equal(await folderRowEl("Planejamento").getAttribute("data-folder-highlight"), "grouped");
    const childRow = page
      .locator("nav .entry-row")
      .filter({ has: page.getByTitle("Planejamento/Escopo.md", { exact: true }) });
    assert.equal(await childRow.getAttribute("data-project-guide"), "true");
    assert.equal(await childRow.locator(".entry-project-guide").count(), 1);
  });

  await openFolderColors("Planejamento");
  await colorMenu().getByRole("button", { name: "Faixa sólida", exact: true }).click();
  await colorMenu().getByRole("button", { name: "Cor própria", exact: true }).click();
  assert.deepEqual(await colorMenu().boundingBox(), folderDialogBounds);
  await colorMenu().getByRole("button", { name: "Destaque Vermelho", exact: true }).click();
  await colorMenu().getByRole("button", { name: "Fechar", exact: true }).click();
  await eventually(async () => {
    assert.equal(await folderRowEl("Planejamento").getAttribute("data-folder-highlight"), "solid");
    assert.equal(
      await folderRowEl("Planejamento").evaluate(el => getComputedStyle(el).backgroundColor),
      "rgb(224, 82, 82)",
    );
    assert.equal(
      await folderRowEl("Planejamento").evaluate(el => getComputedStyle(el).color),
      "rgb(255, 255, 255)",
    );
  });

  assert.deepEqual(failures, []);
  console.log(
    "OK · Markdown++, Split, Quadro .sboard, PDF/HTML export & viewer, CSS Snippets, Excalidraw e reabertura.",
  );
} finally {
  if (app) await app.close().catch(() => {});
  await rm(profile, { recursive: true, force: true });
}
