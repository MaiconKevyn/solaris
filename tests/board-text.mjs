import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

for (const layout of ["canvas", "pages", "grid"]) {
  await withApp(async c => {
    const file = "Texto.sboard";
    await c.write(file, JSON.stringify({ layout, nodes: [], edges: [] }));
    await c.write("Nota.md", "# Nota");
    const p = await c.launch();
    await c.size(1440, 900);
    await c.open(file);
    const read = async () => JSON.parse(await c.read(file));
    const box = p.locator('.board-box[data-type="freeText"]').first();
    const editor = box.locator(".board-text-editor");
    const bar = p.locator(".board-text-toolbar");
    const create = async shortcut => {
      if (shortcut) await p.keyboard.press("t");
      else await p.locator(".text-trigger").click();
      if (layout !== "grid") {
        await p.locator(".board-text-layer").click({ position: { x: 180, y: 160 } });
      }
      await editor.waitFor();
      assert.ok(await editor.evaluate(el => el === document.activeElement));
    };
    await create(false);
    await p.keyboard.press("Escape");
    await box.waitFor({ state: "detached" });
    await create(true);
    await p.keyboard.type("Etapa inicial");
    await p.keyboard.press("Enter");
    await p.keyboard.type("Coleta de dados");
    assert.equal(await editor.inputValue(), "Etapa inicial\nColeta de dados");
    assert.equal(await c.btn("Laser").getAttribute("aria-pressed"), "false");
    await p.keyboard.press("Escape");
    await bar.getByLabel("Tamanho da fonte").selectOption("32");
    await bar.getByLabel("Fonte", { exact: true }).selectOption("georgia");
    await bar.getByTitle("Negrito").click();
    await bar.getByTitle("Cor do texto").click();
    await bar.getByRole("button", { name: "#3169b0" }).click();
    await eventually(async () => {
      const { nodes } = await read();
      assert.equal(nodes.length, 1);
      const [n] = nodes;
      assert.equal(n.type, "freeText");
      assert.equal(n.title, "Etapa inicial\nColeta de dados");
      assert.equal(n.titleStyle.size, 32);
      assert.equal(n.titleStyle.bold, true);
      assert.equal(n.ink, "#3169b0");
      if (layout !== "grid") {
        assert.equal(n.x, 180);
        assert.ok(n.height >= 80 && n.width > 180);
      }
    });
    assert.equal(await box.locator(".board-box-head, .shape-label").count(), 0);
    await c.shot("texto-" + layout);
    if (layout === "canvas") {
      const b = await box.boundingBox();
      await p.mouse.move(b.x + 20, b.y + 20);
      await p.mouse.down();
      await p.mouse.move(b.x + 80, b.y + 65, { steps: 6 });
      await p.mouse.up();
      assert.equal((await box.boundingBox()).x, b.x + 60);
    }
    await box.dblclick();
    await editor.fill("Resumo <A>\nColeta");
    await p.locator(".board-viewport").click({ position: { x: 780, y: 480 } });
    await editor.waitFor({ state: "detached" });
    await c.open("Nota.md");
    await c.open(file);
    await box.getByText("Resumo").waitFor();
    assert.equal(await box.textContent(), "Resumo <A>\nColeta");
    assert.equal(await box.getByText("Resumo").evaluate(el => getComputedStyle(el).fontWeight), "700");
    await box.click();
    const corners = box.locator(".box-resize-handle");
    assert.equal(await corners.count(), layout === "grid" ? 0 : 4);
    if (layout !== "grid") {
      const size = bar.getByLabel("Tamanho da fonte");
      const zoom = p.locator(".scale-slot[data-board=true] .zoom-readout-btn");
      const drag = async (direction, factor) => {
        const before = await box.boundingBox();
        const oldSize = Number(await size.inputValue());
        const oldZoom = await zoom.innerText();
        const handle = await box.locator(`[data-direction="${direction}"]`).boundingBox();
        const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
        const west = direction.includes("w"), north = direction.includes("n");
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x + before.width * (factor - 1) * (west ? -1 : 1),
          y + before.height * (factor - 1) * (north ? -1 : 1), { steps: 8 });
        await p.mouse.up();
        const after = await box.boundingBox();
        const next = Number(await size.inputValue());
        assert.ok(Math.abs(next - oldSize * factor) < 0.5, direction + ": " + next);
        assert.ok(Math.abs(after.x - before.x + (west ? after.width - before.width : 0)) < 1);
        assert.ok(Math.abs(after.y - before.y + (north ? after.height - before.height : 0)) < 1);
        assert.equal(await zoom.innerText(), oldZoom);
        await eventually(async () => assert.equal((await read()).nodes[0].titleStyle.size, next));
        return next;
      };
      const large = await drag("se", 1.7);
      await p.keyboard.press("Meta+z");
      await eventually(async () => assert.equal(await size.inputValue(), "32"));
      await p.keyboard.press("Meta+Shift+z");
      await eventually(async () => assert.equal(Number(await size.inputValue()), large));
      await drag("nw", 0.7);
      await p.keyboard.press("Meta+-");
      await eventually(async () => assert.notEqual(await zoom.innerText(), "100%"));
      await drag("sw", 1.15);
      const finalSize = await drag("ne", 0.8);
      await c.shot("cantos-" + layout);
      await c.open("Nota.md");
      await c.open(file);
      await box.click();
      assert.equal(Number(await size.inputValue()), finalSize);
      assert.equal(await box.getByText("Resumo").evaluate(el => parseFloat(getComputedStyle(el).fontSize)), finalSize);
      assert.equal(await box.textContent(), "Resumo <A>\nColeta");
    }
    await bar.getByTitle("Duplicar").click();
    await eventually(async () => assert.equal((await read()).nodes[1].title, "Resumo <A>\nColeta"));
    await bar.getByTitle("Excluir texto").click();
    await eventually(async () => assert.equal((await read()).nodes.length, 1));
    if (layout === "canvas") {
      await c.btn("Exportar").click();
      await p.getByLabel("Formato de exportação").selectOption("html");
      await p.locator("dialog input").first().fill("Saida");
      await p.locator("dialog .primary").click();
      await c.nav("Saida.html").waitFor();
      const html = await c.read("Saida.html");
      assert.match(html, /class="export-text"/);
      assert.match(html, /Resumo &lt;A&gt;\nColeta/);
    }
    console.log("OK", layout, "texto direto, atalho, edição, estilo e persistência");
  });
}
