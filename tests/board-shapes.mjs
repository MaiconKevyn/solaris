import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

for (const layout of ["canvas", "pages", "grid"]) {
  await withApp(async c => {
    const file = "Formas.sboard";
    await c.write(file, JSON.stringify({ layout, nodes: [], edges: [] }));
    await c.write("Nota.md", "# Anotações");
    const p = await c.launch();
    await c.size(1440, 900);
    await c.open(file);
    p.setDefaultTimeout(5000);
    const box = p.locator('.board-box[data-type="shape"]').first();
    const title = box.locator(".shape-title");
    const bar = p.locator(".shape-toolbar");
    const read = async () => JSON.parse(await c.read(file));
    const choose = async label => {
      await p.locator(".shape-trigger").click();
      await p.locator(".shape-menu").getByRole("button", { name: label }).click();
    };
    const drag = async (x, y, dx, dy) => {
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x + dx, y + dy, { steps: 10 });
      await p.mouse.up();
    };
    await choose("Quadrado");
    if (layout !== "grid") {
      await p.locator(".shape-layer").click({ trial: true, position: { x: 120, y: 140 } });
      const bounds = await p.locator(".shape-layer").boundingBox();
      await drag(bounds.x + 120, bounds.y + 140, 170, 130);
    }
    await title.fill("Etapa");
    await title.press("Meta+Enter");
    await p.keyboard.type("inicial");
    assert.equal(await title.innerText(), "Etapa\ninicial");
    const toggle = name => bar.getByRole("button", { name, exact: true });
    await title.press("Meta+b");
    await title.press("Meta+i");
    await title.press("Meta+u");
    await toggle("Tachado").click();
    assert.ok(await title.evaluate(el => el === document.activeElement));
    for (const name of ["Negrito", "Itálico", "Sublinhado", "Tachado"])
      assert.equal(await toggle(name).getAttribute("aria-pressed"), "true");
    assert.equal(await title.evaluate(el => getComputedStyle(el).textDecorationLine), "underline line-through");
    await toggle("Tachado").click();
    await title.blur();
    const faceStyle = el => {
      const css = getComputedStyle(el);
      const frame = el.closest(".board-box");
      const scale = 2 / (156 / frame.clientWidth + 156 / frame.clientHeight);
      return [css.fontFamily, Math.round(parseFloat(css.fontSize) / scale),
        css.fontWeight, css.fontStyle, css.textDecorationLine, css.textAlign];
    };
    const expected = ["Georgia, serif", 24, "700", "italic", "underline", "right"];
    await bar.getByLabel("Fonte", { exact: true }).selectOption("georgia");
    await toggle("Alinhar à direita").click();
    const colors = bar.locator(".shape-palette:popover-open");
    const openColor = name => bar.getByRole("button", { name, exact: true }).click();
    await openColor("Fundo");
    await colors.getByRole("button", { name: "#ffedd5" }).click();
    assert.equal(await box.locator("rect").first().getAttribute("fill"), "#ffedd5");
    await openColor("Fundo");
    const transparent = colors.getByRole("button", { name: "Transparente" });
    await transparent.click();
    assert.equal(await box.locator("rect").first().getAttribute("fill"), "transparent");
    await openColor("Borda");
    const hex = colors.getByLabel("HEX");
    await hex.fill("ad5211");
    await hex.press("Enter");
    await openColor("Texto");
    assert.equal(await transparent.count(), 0);
    await c.shot("paleta-" + layout);
    await colors.getByLabel("Cor do texto").fill("#79310a");
    await p.keyboard.press("Escape");
    await bar.getByLabel("Tamanho da fonte").selectOption("24");
    await bar.getByLabel("Espessura").selectOption("3");
    await eventually(async () => {
      const [node] = (await read()).nodes;
      assert.equal(node.title, "Etapa\ninicial");
      assert.equal(node.type, "shape");
      assert.equal(node.shape, "square");
      assert.equal(node.backgroundColor, "transparent");
      assert.equal(node.stroke, "#ad5211");
      assert.equal(node.ink, "#79310a");
      assert.equal(node.weight, 3);
      assert.deepEqual(node.titleStyle, {
        size: 24, font: "georgia", align: "right", bold: true, italic: true, underline: true, strike: false,
      });
      if (layout !== "grid") assert.deepEqual([node.width, node.height], [170, 170]);
    });
    assert.deepEqual(await box.getByText("Etapa").evaluate(faceStyle), expected);
    await c.shot("tipografia-" + layout);
    const square = await box.boundingBox();
    assert.equal(square.width, square.height);
    await openColor("Fundo");
    assert.equal(await transparent.getAttribute("aria-pressed"), "true");
    await c.shot("forma-" + layout);
    await transparent.click();
    await openColor("Borda");
    await transparent.click();
    await eventually(async () => {
      const [node] = (await read()).nodes;
      assert.equal(node.stroke, "transparent");
      assert.equal(node.backgroundColor, "transparent");
      assert.equal(node.ink, "#79310a");
    });
    await p.keyboard.press("Escape");
    await bar.waitFor({ state: "hidden" });
    await c.shot("texto-" + layout);
    await box.dblclick();
    await eventually(async () => assert.deepEqual(await title.evaluate(faceStyle), expected));
    await title.fill("Coleta");
    await title.press("Enter");
    await p.keyboard.type("de");
    await title.press("Shift+Enter");
    await p.keyboard.type("dados");
    assert.equal(await title.innerText(), "Coleta\nde\ndados");
    await title.press("Escape");
    if (layout === "canvas") {
      const b = await box.boundingBox();
      await drag(b.x + 50, b.y + 50, 50, 20);
      const moved = await box.boundingBox();
      assert.equal(moved.x, b.x + 50);
      await drag(moved.x + moved.width - 6, moved.y + moved.height - 6, 80, 30);
      assert.equal((await box.boundingBox()).width, moved.width + 80);
      await choose("Losango");
      const layer = await p.locator(".shape-layer").boundingBox();
      await p.mouse.click(layer.x + 580, layer.y + 260);
      await p.locator(".shape-title").fill("Validar");
      await p.locator(".shape-title").press("Escape");
      await c.btn("Conectar boxes").click();
      await box.click();
      await p.locator('.board-box[data-type="shape"]').last().click();
      await eventually(async () => assert.equal((await read()).edges.length, 1));
      await c.shot("conectadas");
      await c.btn("Exportar").click();
      await p.getByLabel("Formato de exportação").selectOption("html");
      await p.locator("dialog input").first().fill("Saida");
      await p.locator("dialog .primary").click();
      await c.nav("Saida.html").waitFor();
      const html = await c.read("Saida.html");
      assert.match(html, /<polygon/);
      const exportedSize = await p.evaluate(html => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        return parseFloat(doc.querySelector(".shape-label").style.fontSize);
      }, html);
      assert.ok(exportedSize > 24);
      assert.match(html, /<rect[^>]+fill="transparent"[^>]+stroke="transparent"/);
      for (const rule of ["font-family:Georgia, serif", "font-weight:700", "font-style:italic",
        "text-decoration-line:underline", "text-align:right"]) assert.ok(html.replaceAll(": ", ":").includes(rule), rule);
      assert.match(html, /Coleta\nde\ndados/);
    }
    await c.open("Nota.md");
    await c.open(file);
    await box.getByText("Coleta").waitFor();
    await eventually(async () => assert.deepEqual(await box.getByText("Coleta").evaluate(faceStyle), expected));
    assert.equal(await box.textContent(), "Coleta\nde\ndados");
    const rect = box.locator("rect").first();
    assert.equal(await rect.getAttribute("fill"), "transparent");
    assert.equal(await rect.getAttribute("stroke"), "transparent");
    assert.equal(await box.getByText("Coleta").evaluate(el => getComputedStyle(el).color), "rgb(121, 49, 10)");
    await box.click();
    await openColor("Fundo");
    await colors.getByRole("button", { name: "#ffedd5" }).click();
    assert.equal(await rect.getAttribute("fill"), "#ffedd5");
    assert.equal(await rect.getAttribute("stroke"), "transparent");
    await openColor("Borda");
    assert.equal(await transparent.getAttribute("aria-pressed"), "true");
    await c.shot("borda-" + layout);
    await colors.getByRole("button", { name: "#3169b0" }).click();
    assert.equal(await rect.getAttribute("stroke"), "#3169b0");
    assert.equal(await rect.getAttribute("fill"), "#ffedd5");
    await toggle("Negrito").click();
    assert.equal(await toggle("Negrito").getAttribute("aria-pressed"), "false");
    await p.keyboard.press("Meta+z");
    await eventually(async () => assert.equal(await toggle("Negrito").getAttribute("aria-pressed"), "true"));
    await bar.getByTitle("Duplicar").click();
    const count = layout === "canvas" ? 3 : 2;
    await eventually(async () => assert.equal((await read()).nodes.length, count));
    await eventually(async () => assert.deepEqual(await p.locator('.board-box[data-type="shape"]').last().getByText("Coleta").evaluate(faceStyle), expected));
    await bar.getByTitle("Excluir forma").click();
    await eventually(async () => assert.equal((await read()).nodes.length, count - 1));
    await p.keyboard.press("Meta+z");
    await eventually(async () => assert.equal((await read()).nodes.length, count));
    if (layout !== "grid") {
      const layer = p.locator(".shape-layer");
      await choose("Retângulo");
      await p.keyboard.press("Escape");
      await layer.waitFor({ state: "detached" });
      for (const [label, kind] of [["Retângulo", "rectangle"], ["Elipse", "ellipse"]]) {
        await choose(label);
        const area = await layer.boundingBox();
        await p.keyboard.down("Shift");
        await drag(area.x + 810, area.y + 450, -100, -60);
        await p.keyboard.up("Shift");
        await p.locator(".shape-title").press("Escape");
        await eventually(async () => {
          const last = (await read()).nodes.at(-1);
          assert.equal(last.shape, kind);
          assert.equal(last.width, last.height);
        });
        await bar.getByTitle("Excluir forma").click();
        await eventually(async () => assert.equal((await read()).nodes.length, count));
      }
    }
    console.log("OK", layout, "formas, título, estilo, persistência, duplicar, excluir, desfazer");
  });
}

await withApp(async c => {
  const file = "Rótulos.sboard";
  const title = "Sol";
  const longTitle = "Coleta de dados\nValidação e análise\nIdentificadorSemEspaços123456789";
  const shapes = ["square", "rectangle", "ellipse", "diamond"];
  const nodes = shapes.map((shape, i) => ({
    id: shape, type: "shape", shape, title, titleStyle: { size: 20, align: "center" },
    x: 100 + (i % 2) * 400, y: 100 + Math.floor(i / 2) * 300, width: 250, height: 250,
    weight: i % 2 ? 8 : 2,
  }));
  await c.write(file, JSON.stringify({ layout: "canvas", nodes, edges: [] }));
  const p = await c.launch();
  await c.size(1440, 900);
  const check = async (box, editing = false) => eventually(async () => {
    const state = await box.locator(editing ? ".shape-editor" : ".shape-label > span").evaluate(label => {
      const frame = label.parentElement.getBoundingClientRect();
      const rect = label.getBoundingClientRect();
      const style = getComputedStyle(label);
      return {
        size: parseFloat(style.fontSize) * new DOMMatrix(style.transform === "none" ? undefined : style.transform).a,
        inside: rect.left >= frame.left - .1 && rect.right <= frame.right + .1 &&
          rect.top >= frame.top - .1 && rect.bottom <= frame.bottom + .1 &&
          label.scrollWidth <= label.clientWidth && label.scrollHeight <= label.clientHeight,
      };
    });
    assert.ok(state.inside && state.size > 0, JSON.stringify(state));
    return state.size;
  });
  const resize = async (box, w, h) => {
    const before = await box.boundingBox();
    const handle = await box.locator('[data-direction="se"]').boundingBox();
    const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + w - before.width, y + h - before.height, { steps: 6 });
    await p.mouse.up();
    await eventually(async () => assert.deepEqual(await box.boundingBox(), { ...before, width: w, height: h }));
  };
  for (const shape of shapes) {
    const box = p.locator(`.board-box[data-node-id="${shape}"]`);
    const initial = await check(box);
    assert.ok(initial > 20, `${shape}: ${initial}px`);
    await resize(box, 125, 125);
    await eventually(async () => assert.ok(Math.abs(await check(box) * 2 - initial) < 0.1, shape));
    await resize(box, 250, 250);
    await eventually(async () => assert.equal(await check(box), initial));
    await box.dblclick();
    await eventually(async () => assert.equal(await check(box, true), initial));
    await box.locator(".shape-title").press("Escape");
    await resize(box, 80, 80);
    const small = initial * 80 / 250;
    await eventually(async () => assert.ok(Math.abs(await check(box) - small) < 0.1, shape));
    await box.dblclick();
    const editor = box.locator(".shape-title");
    await editor.fill(longTitle);
    const edited = await check(box, true);
    assert.ok(edited < small, shape);
    await editor.press("Escape");
    const compact = await check(box);
    assert.ok(compact < small, shape);
    await resize(box, 250, 250);
    await eventually(async () => assert.ok(await check(box) > compact, shape));
    await resize(box, 80, 80);
    await eventually(async () => assert.equal(await check(box), compact));
  }
  await c.shot("formas-compactas");
  await c.btn("Exportar").click();
  await p.getByLabel("Formato de exportação").selectOption("html");
  await p.locator("dialog input").first().fill("Compactas");
  await p.locator("dialog .primary").click();
  await c.nav("Compactas.html").waitFor();
  const exported = await p.evaluate(html => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    return [...doc.querySelectorAll(".shape-label")].map(el => [el.textContent, parseFloat(el.style.fontSize)]);
  }, await c.read("Compactas.html"));
  assert.equal(exported.length, shapes.length);
  for (const [text, size] of exported) {
    assert.equal(text, longTitle);
    assert.ok(size > 0 && size < 20);
  }
  await eventually(async () => {
    for (const node of JSON.parse(await c.read(file)).nodes) {
      assert.equal(node.title, longTitle);
      assert.equal(node.titleStyle.size, 20);
      assert.deepEqual([node.width, node.height], [80, 80]);
    }
  });
  await c.close();
  const reopened = await c.launch();
  await c.open(file);
  for (const shape of shapes) {
    const box = reopened.locator(`.board-box[data-node-id="${shape}"]`);
    assert.equal(await box.textContent(), longTitle);
    assert.ok(await check(box) < 20);
  }
  console.log("OK · títulos das quatro formas cabem na edição, redução, ampliação e reabertura");
});
