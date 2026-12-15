const { test } = require("node:test");
const assert = require("node:assert/strict");
const layout = import("../src/boardLayout.mjs");

test("inserção em espaço livre com tamanhos variados e zoom", async () => {
  const { freePosition } = await layout;
  for (const width of [280, 780, 1650]) {
    const boxes = [{ id: "moved", x: 170, y: 100, width: 710, height: 394 }];
    for (let i = 0; i < 24; i++) {
      const size = { width: 280 + (i % 4) * 40, height: 200 + (i % 3) * 65 };
      const next = { ...size, ...freePosition(boxes, size, width) };
      for (const b of boxes) {
        assert.ok(next.x + next.width + 20 <= b.x || b.x + b.width + 20 <= next.x ||
          next.y + next.height + 20 <= b.y || b.y + b.height + 20 <= next.y);
      }
      boxes.push(next);
    }
  }
});

test("arraste e redimensionamento param nas quatro bordas dos vizinhos", async () => {
  const { limitMove, resizeBox } = await layout;
  const box = { id: "moving", x: 300, y: 300, width: 250, height: 200 };
  const sides = [
    { x: 35, y: 300 }, { x: 585, y: 300 }, { x: 300, y: 75 }, { x: 300, y: 530 },
  ].map((p, id) => ({ ...p, id, width: 250, height: 200 }));
  assert.equal(limitMove(box, sides, { x: 0, y: 300 }).x, 285);
  assert.equal(limitMove(box, sides, { x: 800, y: 300 }).x, 335);
  assert.equal(limitMove(box, sides, { x: 300, y: 0 }).y, 275);
  assert.equal(limitMove(box, sides, { x: 300, y: 990 }).y, 330);
  const resized = resizeBox(box, sides, "se", 300, 310);
  assert.deepEqual([resized.width, resized.height], [285, 230]);
  assert.deepEqual(resizeBox(box, sides, "nw", -500, -500), { x: 285, y: 275, width: 265, height: 225 });
  assert.deepEqual(resizeBox(box, [], "nw", -500, -500), { x: 12, y: 12, width: 538, height: 488 });
  assert.deepEqual(resizeBox(box, [], "nw", 500, 500), { x: 549, y: 499, width: 1, height: 1 });
});

test("separar uma pilha antiga mantém os blocos livres e seus conteúdos", async () => {
  const { hasOverlap, separateBoxes } = await layout;
  const nodes = [36, 96, 600].map((x, i) => ({
    id: String(i), x, y: 36, width: 320, height: 240, text: "nota " + i,
  }));
  assert.ok(hasOverlap(nodes));
  const result = separateBoxes(nodes, 930);
  assert.ok(!hasOverlap(result));
  assert.equal(result[0], nodes[0]);
  assert.equal(result[2], nodes[2]);
  assert.deepEqual(result.map(n => [n.text, n.id]), nodes.map(n => [n.text, n.id]));
});

test("seleção em área, movimento de grupo e alinhamento", async () => {
  const { nodesInRect, moveGroup, alignNodes, hasOverlap } = await layout;
  const nodes = [
    { id: "a", x: 40, y: 40, width: 200, height: 140 },
    { id: "b", x: 300, y: 80, width: 200, height: 140 },
    { id: "c", x: 700, y: 40, width: 200, height: 140 },
  ];
  const hit = nodesInRect(nodes, { x1: 20, y1: 20, x2: 400, y2: 200 });
  assert.deepEqual(hit, ["a", "b"]);

  // Move group (a, b) together rightwards: stops cleanly before obstacle c (x=700)
  const moved = moveGroup(nodes, new Set(["a", "b"]), 300, 50);
  assert.equal(moved[1].x + moved[1].width, 700); // stopped at c.x
  assert.equal(moved[0].x, 40 + 200); // same rigid dx=200
  assert.equal(moved[0].y, 90);
  assert.equal(moved[1].y, 130);
  assert.equal(moved[2].x, 700); // unselected untouched

  // Move ALL boxes together freely without colliding with themselves
  const movedAll = moveGroup(nodes, new Set(["a", "b", "c"]), 120, 60);
  assert.deepEqual(movedAll.map((n) => n.x), [160, 420, 820]);
  assert.deepEqual(movedAll.map((n) => n.y), [100, 140, 100]);

  // Align in tidy row & grid
  const rowed = alignNodes(nodes, new Set(["a", "b", "c"]), "row");
  assert.ok(!hasOverlap(rowed));
  assert.deepEqual(rowed.map((n) => n.y), [40, 40, 40]);
});

test("detecção automática ao colar Mermaid, Excalidraw, HTML ou texto no board", async () => {
  const { detectPastedBoardContent } = await import("../src/boardPaste.mjs");

  const rawMermaid = detectPastedBoardContent("flowchart TD\n  A[Start] --> B[End]");
  assert.equal(rawMermaid.type, "mermaid");
  assert.match(rawMermaid.text, /A\[Start\] --> B\[End\]/);

  const fencedMermaid = detectPastedBoardContent("```mermaid\nsequenceDiagram\n  Alice->>Bob: Olá\n```");
  assert.equal(fencedMermaid.type, "mermaid");
  assert.equal(fencedMermaid.title, "Sequência");
  assert.equal(fencedMermaid.text, "sequenceDiagram\n  Alice->>Bob: Olá");

  const withDirective = detectPastedBoardContent("%%{init: {'theme': 'neutral'}}%%\ngraph LR\n  X --> Y");
  assert.equal(withDirective.type, "mermaid");

  const html = detectPastedBoardContent("<!doctype html><html><body><h1>Oi</h1></body></html>");
  assert.equal(html.type, "html");

  const md = detectPastedBoardContent("# Minhas ideias\n- Item 1");
  assert.equal(md.type, "markdown");
  assert.equal(md.title, "Minhas ideias");
});

test("detecção e dimensionamento de imagem colada no board", async () => {
  const { extractPastedImage, computePastedImageBoxSize } = await import("../src/boardPaste.mjs");

  const fakePng = { name: "captura.png", type: "image/png" };
  const fakeJpg = { name: "foto.jpg", type: "image/jpeg" };
  const fromItems = extractPastedImage({
    items: [
      { kind: "file", type: "image/jpeg", getAsFile: () => fakeJpg },
      { kind: "file", type: "image/png", getAsFile: () => fakePng },
    ],
  });
  assert.equal(fromItems.mime, "image/png");
  assert.equal(fromItems.extension, ".png");
  assert.equal(fromItems.file, fakePng);
  assert.equal(fromItems.needsNativeFallback, false);

  const fromFiles = extractPastedImage({ files: [fakeJpg] });
  assert.equal(fromFiles.mime, "image/jpeg");
  assert.equal(fromFiles.extension, ".jpg");
  assert.equal(fromFiles.file, fakeJpg);

  const tiffFallback = extractPastedImage({
    items: [{ kind: "file", type: "image/tiff", getAsFile: () => null }],
  });
  assert.equal(tiffFallback.needsNativeFallback, true);

  const textOnly = extractPastedImage({
    items: [{ kind: "string", type: "text/plain" }],
    files: [],
  });
  assert.equal(textOnly, null);

  const wide = computePastedImageBoxSize(1600, 900);
  assert.ok(wide.width >= 400 && wide.width <= 480);
  assert.ok(wide.height >= 280 && wide.height <= 430);

  const tall = computePastedImageBoxSize(400, 1200);
  assert.ok(tall.width >= 260 && tall.height >= 360);

  const fallback = computePastedImageBoxSize(0, 0);
  assert.deepEqual(fallback, { width: 360, height: 280 });
});

test("canvas infinito expande continuamente para a direita e para baixo", async () => {
  const { computeInfiniteCanvasBounds } = await import("../src/boardLayout.mjs");

  const initial = computeInfiniteCanvasBounds([], null, {
    zoom: 1,
    clientWidth: 1000,
    clientHeight: 700,
    scrollLeft: 0,
    scrollTop: 0,
  });
  assert.ok(initial.w >= 2200);
  assert.ok(initial.h >= 1600);

  const expandedRight = computeInfiniteCanvasBounds([], initial, {
    zoom: 1,
    clientWidth: 1000,
    clientHeight: 700,
    scrollLeft: initial.w - 1100,
    scrollTop: 0,
  });
  assert.ok(expandedRight.w > initial.w, `Expected width to grow: ${expandedRight.w} > ${initial.w}`);

  const expandedDown = computeInfiniteCanvasBounds([], expandedRight, {
    zoom: 1,
    clientWidth: 1000,
    clientHeight: 700,
    scrollLeft: 0,
    scrollTop: expandedRight.h - 800,
  });
  assert.ok(expandedDown.h > expandedRight.h, `Expected height to grow: ${expandedDown.h} > ${expandedRight.h}`);
});

test("modo paginado gera páginas infinitas para baixo e acomoda boxes sem cortar quebras de página", async () => {
  const {
    PAGE_HEIGHT,
    PAGE_PAD,
    PAGE_STRIDE,
    PAGE_WIDTH,
    activePageIndex,
    computePageCount,
    fitNodesIntoPages,
    freePosition,
  } = await import("../src/boardLayout.mjs");

  assert.equal(computePageCount([], 2, { zoom: 1, clientHeight: 700, scrollTop: 0 }), 2);

  // Scrolling near the bottom of page 2 automatically spawns page 3+
  const nearBottom = 2 * PAGE_STRIDE - 700;
  const grown = computePageCount([], 2, { zoom: 1, clientHeight: 700, scrollTop: nearBottom });
  assert.ok(grown >= 3, `Expected at least 3 pages on downward scroll, got ${grown}`);
  assert.equal(activePageIndex(PAGE_STRIDE + 80, 700, 1, grown), 1);

  // Boxes placed far right on an infinite canvas reflow cleanly inside PAGE_WIDTH
  const wideNodes = [
    { id: "a", x: 36, y: 36, width: 320, height: 240 },
    { id: "b", x: 1800, y: 80, width: 320, height: 240 },
  ];
  const fitted = fitNodesIntoPages(wideNodes, PAGE_WIDTH);
  assert.equal(fitted[0].x, 36);
  assert.ok(fitted[1].x >= PAGE_PAD && fitted[1].x + fitted[1].width <= PAGE_WIDTH - PAGE_PAD);

  // Box placement in paginated mode never straddles the gap between Page 1 and Page 2
  const nearBreakNodes = [
    { id: "fill", x: PAGE_PAD, y: PAGE_PAD, width: PAGE_WIDTH - PAGE_PAD * 2, height: PAGE_HEIGHT - 180 },
  ];
  const pos = freePosition(nearBreakNodes, { width: 320, height: 240 }, PAGE_WIDTH, { paginated: true });
  assert.equal(pos.y, PAGE_STRIDE + PAGE_PAD);
});

test("detecção de arquivo HTML arrastado da sidebar ou do Finder para o board", async () => {
  const {
    extractDraggedHtmlEntry,
    extractDroppedHtmlFiles,
    isHtmlVaultEntry,
  } = await import("../src/boardPaste.mjs");

  assert.equal(isHtmlVaultEntry({ name: "relatorio.html", kind: "html" }), true);
  assert.equal(isHtmlVaultEntry({ name: "relatorio-sem-ext", kind: "html" }), true);
  assert.equal(isHtmlVaultEntry({ name: "nota.md", kind: "note" }), false);

  const entries = [
    { name: "Docs/Relatorio.html", kind: "html" },
    { name: "Docs/Nota.md", kind: "note" },
  ];
  const fromPayload = extractDraggedHtmlEntry(
    {
      getData: (type) =>
        type === "application/x-solaris-entry"
          ? JSON.stringify({ name: "Docs/Relatorio.html", kind: "html" })
          : "",
    },
    entries,
  );
  assert.equal(fromPayload.name, "Docs/Relatorio.html");

  const fromPlain = extractDraggedHtmlEntry(
    { getData: (type) => (type === "text/plain" ? "Docs/Relatorio.html" : "") },
    entries,
  );
  assert.equal(fromPlain.name, "Docs/Relatorio.html");

  const nonHtml = extractDraggedHtmlEntry(
    { getData: (type) => (type === "text/plain" ? "Docs/Nota.md" : "") },
    entries,
  );
  assert.equal(nonHtml, null);

  const dropped = extractDroppedHtmlFiles({
    files: [
      { name: "painel.html", type: "text/html" },
      { name: "foto.png", type: "image/png" },
      { name: "pagina.htm", type: "" },
    ],
  });
  assert.deepEqual(
    dropped.map((f) => f.name),
    ["painel.html", "pagina.htm"],
  );
});

test("laser interpola a cauda, atenua e expira sem saltar de uma amostra à outra", async () => {
  const { LASER_TTL_MS, addSample, trimTrail, trailOpacity } = await import("../src/laserTrail.mjs");
  const points = [];
  addSample(points, 10, 10, 1000);
  addSample(points, 10.5, 10.5, 1002);
  addSample(points, NaN, 20, 1010);
  assert.equal(points.length, 1);
  addSample(points, 40, 50, 1080);
  addSample(points, 70, 90, 1120);
  trimTrail(points, 1040 + LASER_TTL_MS);
  assert.deepEqual(points[0], { x: 25, y: 30, t: 1040 });
  trimTrail(points, 1060 + LASER_TTL_MS);
  assert.deepEqual(points[0], { x: 32.5, y: 40, t: 1060 });
  assert.equal(trailOpacity(0), 1);
  assert.ok(trailOpacity(250) > trailOpacity(700));
  assert.equal(trailOpacity(LASER_TTL_MS), 0);
  trimTrail(points, 1120 + LASER_TTL_MS);
  assert.equal(points.length, 0);
});

test("laser usa uma curva contínua que termina no ponteiro até com amostras esparsas", async () => {
  const { traceTrail } = await import("../src/laserTrail.mjs");
  const commands = [];
  const path = {
    moveTo: (...args) => commands.push(["M", ...args]),
    lineTo: (...args) => commands.push(["L", ...args]),
    quadraticCurveTo: (...args) => commands.push(["Q", ...args]),
  };
  traceTrail(path, [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 80, y: 100 }, { x: 80, y: 90 }]);
  assert.deepEqual(commands, [
    ["M", 0, 0], ["L", 0, 88], ["Q", 0, 100, 12, 100],
    ["L", 68, 100], ["Q", 80, 100, 80, 95], ["L", 80, 90],
  ]);
});

test("highlight de linha de pasta (estilos solid e grouped) e guia nos arquivos filhos", async () => {
  const {
    findAncestorProjectGuide,
    isLightHexColor,
    normalizeFolderHighlight,
    resolveFolderHighlight,
  } = await import("../src/sidebarPreferences.js");

  assert.deepEqual(normalizeFolderHighlight({ style: "solid", color: "" }), { style: "solid", color: "" });
  assert.deepEqual(normalizeFolderHighlight({ style: "grouped", color: "#3785e9" }), {
    style: "grouped",
    color: "#3785e9",
  });
  assert.equal(normalizeFolderHighlight({ style: "invalid", color: "#3785e9" }), null);

  const folderColors = { Projeto: "#269b6a", Design: "#bf9a24" };
  const folderHighlights = {
    Projeto: { style: "grouped", color: "" },
    Design: { style: "solid", color: "#f5e050" },
  };

  const projHl = resolveFolderHighlight("Projeto", folderColors, folderHighlights);
  assert.equal(projHl.style, "grouped");
  assert.equal(projHl.color, "#269b6a");

  const designHl = resolveFolderHighlight("Design", folderColors, folderHighlights);
  assert.equal(designHl.style, "solid");
  assert.equal(designHl.color, "#f5e050");
  assert.equal(isLightHexColor("#f5e050"), true);
  assert.equal(designHl.foreground, "#1d1f1b");

  const guide = findAncestorProjectGuide("Projeto/Sub/Nota.md", folderColors, folderHighlights);
  assert.deepEqual(guide, { color: "#269b6a", depth: 0 });
  assert.equal(findAncestorProjectGuide("Design/Logo.md", folderColors, folderHighlights), null);
});

test("redimensionar pelas oito alças mantém a borda oposta e permite voltar a ampliar", async () => {
  const { resizeBox } = await layout;
  const box = { id: "a", x: 40, y: 40, width: 320, height: 220 };
  for (const direction of ["n", "e", "s", "w", "ne", "nw", "se", "sw"]) {
    const dx = direction.includes("w") ? 500 : -500;
    const dy = direction.includes("n") ? 500 : -500;
    const tiny = resizeBox(box, [], direction, dx, dy);
    assert.deepEqual(tiny, {
      x: direction.includes("w") ? 359 : 40,
      y: direction.includes("n") ? 259 : 40,
      width: /[we]/.test(direction) ? 1 : 320,
      height: /[ns]/.test(direction) ? 1 : 220,
    });
    assert.deepEqual(resizeBox(tiny, [], direction, -Math.sign(dx) * 319, -Math.sign(dy) * 219),
      { x: 40, y: 40, width: 320, height: 220 });
  }
  assert.equal(resizeBox(box, [], "e", 5000, 0).width, 5320);
  assert.equal(resizeBox(box, [], "e", 5000, 0, 936).width, 896);
});
