import { _electron as electron } from "playwright-core";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";

const project = fileURLToPath(new URL("../", import.meta.url));
const profile = await mkdtemp(path.join(tmpdir(), "solaris-desktop-"));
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

try {
  let page = await launch();
  await page
    .getByRole("heading", { name: "Primeiros passos", exact: true })
    .waitFor();
  await page.locator("figure svg[role], figure div svg").first().waitFor();
  await page.getByRole("link", { name: "Primeiros passos" }).click();
  await page.getByRole("button", { name: "Nova nota", exact: true }).click();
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

  // Markdown /code slash command -> paste box -> highlighted CodeBox with Copy button + inline ``code`` + line breaks + full width
  await page.getByRole("button", { name: "Dividido", exact: true }).click();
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
  await page.getByRole("button", { name: "Aparência", exact: true }).click();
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
  await page.getByRole("button", { name: "Novo desenho", exact: true }).click();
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
  await page.getByRole("button", { name: "Novo quadro", exact: true }).click();
  await renameTitle(page, "Sem título", "Quadro");
  await page.getByRole("button", { name: /\+ Box Excalidraw/ }).click();
  await page.locator(".board-dock").getByRole("button", { name: "Markdown", exact: true }).click();
  const boxes = page.locator(".board-box");
  const firstBox = await boxes.nth(0).boundingBox();
  const secondBox = await boxes.nth(1).boundingBox();
  assert.ok(secondBox.x >= firstBox.x + firstBox.width + 19);
  // Move towards the first box, then grow the first box towards its neighbour.
  const dot = await boxes.nth(1).locator(".box-dot").boundingBox();
  await page.mouse.move(dot.x + 3, dot.y + 3);
  await page.mouse.down();
  await page.mouse.move(dot.x - 100, dot.y + 3, { steps: 6 });
  await page.mouse.up();
  const stopped = await boxes.nth(1).boundingBox();
  assert.equal(stopped.x, firstBox.x + firstBox.width);
  const handle = await boxes.nth(0).locator(".box-resize-handle").boundingBox();
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 100, handle.y + 45, { steps: 6 });
  await page.mouse.up();
  const resized = await boxes.nth(0).boundingBox();
  assert.equal(resized.width, firstBox.width);
  assert.ok(resized.height > firstBox.height);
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

  // Smart paste Mermaid code directly onto board + per-box diagram zoom
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "flowchart LR\n  A[Colar] --> B[Diagrama]");
    const ev = new ClipboardEvent("paste", {
      clipboardData: dt,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(ev);
  });
  await eventually(async () => assert.equal(await boxes.count(), 3));
  const mermaidBox = boxes.nth(2);
  await mermaidBox.locator('.box-diagram-stage svg[role="graphics-document document"]').waitFor();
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
  // Undo paste so Quadro.sboard stays at 2 boxes for the subsequent layout persistence checks
  await page.getByRole("button", { name: "Desfazer no board", exact: true }).click();
  await eventually(async () => assert.equal(await boxes.count(), 2));

  await page.getByRole("button", { name: "Grade Bento", exact: true }).click();
  await page.locator(".board-zoom-hud").waitFor();
  const boardFile = path.join(vault, "Quadro.sboard");
  await eventually(async () => {
    const parsed = JSON.parse(await readFile(boardFile, "utf8"));
    assert.equal(parsed.layout, "grid");
    assert.equal(parsed.background?.pattern, "stripes");
    assert.equal(parsed.background?.color, "#eef4fb");
    assert.equal(parsed.nodes.length, 2);
    assert.equal(parsed.nodes[0].type, "excalidraw");
    assert.equal(parsed.nodes[1].type, "markdown");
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
  // Switch to Highlighter and draw highlight stroke
  await page.getByRole("button", { name: "Marca-texto", exact: true }).click();
  await page.mouse.move(pdfBox.x + 80, pdfBox.y + 150);
  await page.mouse.down();
  await page.mouse.move(pdfBox.x + 240, pdfBox.y + 150, { steps: 6 });
  await page.mouse.up();
  await eventually(async () => {
    assert.equal(await pdfSvg.locator("path").count(), 2);
  });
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
  assert.equal(
    await page.getByRole("button", { name: "Editar PDF", exact: true }).getAttribute("aria-pressed"),
    "true",
  );
  await eventually(async () => {
    const top = await page.locator(".pdf-canvas-viewer").evaluate((el) => el.scrollTop);
    assert.ok(top >= 180, `Expected restored PDF scrollTop >= 180, got ${top}`);
  });

  // HTML creation & preview
  await page.getByRole("button", { name: "Novo HTML", exact: true }).click();
  await renameTitle(page, "Sem título", "Resumo");
  await page.locator("iframe.html-iframe").waitFor();

  await page.getByRole("button", { name: "Fixar no Quadro" }).click();
  await page.getByRole("button", { name: "Canvas Livre", exact: true }).click();
  await eventually(async () => {
    const { nodes } = JSON.parse(await readFile(boardFile, "utf8"));
    assert.equal(nodes.length, 3);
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
  await page.getByRole("button", { name: "Atualizar cofre", exact: true }).click();
  await page.getByRole("button", { name: "Antigo", exact: true }).click();
  await page.getByRole("button", { name: "Separar blocos", exact: true }).click();
  await eventually(async () => {
    const { nodes } = JSON.parse(await readFile(legacyPath, "utf8"));
    const [a, b] = nodes;
    assert.ok(b.x >= a.x + a.width || b.y >= a.y + a.height);
    assert.deepEqual(nodes.map(n => n.text), legacyNodes.map(n => n.text));
  });
  await page.getByRole("tab", { name: "Quadro", exact: true }).click();
  await page.getByRole("tab", { name: "Antigo", exact: true }).click();
  await page.locator(".board-box").nth(1).waitFor();
  assert.equal(await page.getByRole("button", { name: "Separar blocos", exact: true }).count(), 0);

  // Obsidian-style folder right-click context menu: create folder "scion" at root and create drawing inside it
  await page.getByRole("button", { name: "Primeiros passos", exact: true }).click();
  await page.getByRole("button", { name: "Nova pasta", exact: true }).click();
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

  await page.locator("nav").getByTitle("scion/FluxoScion.excalidraw", { exact: true })
    .dragTo(page.getByRole("button", { name: "Exportados", exact: true }));
  await eventually(async () => assert.ok((await stat(path.join(vault, "Exportados/FluxoScion.excalidraw"))).isFile()));
  await assert.rejects(stat(path.join(vault, "scion/FluxoScion.excalidraw")), { code: "ENOENT" });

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
  await page.locator("button.vault").click();
  await page.getByRole("heading", { name: "Meu índice" }).waitFor();
  await page.getByRole("button", { name: "Importar arquivos" }).click();
  await page.getByRole("button", { name: "Foto.png", exact: true }).click();
  await page.getByRole("img", { name: "Foto.png" }).waitFor();
  await page.getByRole("button", { name: "Nova pasta" }).click();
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
  assert.deepEqual(failures, []);
  console.log(
    "OK · Markdown++, Split, Quadro .sboard, PDF/HTML export & viewer, CSS Snippets, Excalidraw e reabertura.",
  );
} finally {
  if (app) await app.close().catch(() => {});
  await rm(profile, { recursive: true, force: true });
}
