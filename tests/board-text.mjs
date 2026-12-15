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
