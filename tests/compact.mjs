import { withApp, eventually } from "./app-fixture.mjs";
import assert from "node:assert/strict";
await withApp(async (c) => {
  const { write, open, btn } = c;
  const note =
    "Agenda do projeto de pesquisa sobre uma hipótese bastante longa.md";
  await write(
    note,
    "# Caderno de projeto\n\n## Delineamento\n\n- [x] Anotar\n\n| Dado | Análise |\n| --- | --- |\n| 52 | Registros |\n\n~~~mermaid\nflowchart LR\n A[Dados] --> B[Análise]\n~~~",
  );
  await write("Vazio.sboard", '{"nodes":[],"edges":[]}');
  await write(
    "Roteiro.sboard",
    JSON.stringify({
      layout: "pages",
      nodes: [
        {
          type: "markdown",
          title: "Uma seção de título muito longo para uma janela compacta",
          x: 32,
          y: 32,
          width: 320,
          height: 240,
          text: "## Caderno de projeto",
        },
      ],
      edges: [],
    }),
  );
  const p = await c.launch();
  await c.size(780, 540);
  await btn("Dividido").click();
  const palette = async (term) => {
    await btn("Paleta de comandos (⌘P)").click();
    await p.locator(".palette-input-row input").fill(term);
    await p.locator(".palette-item").first().click();
  };
  await palette("backlinks");
  await p.locator(".inspector").waitFor();
  assert.equal(await p.locator(".inspector").count(), 1);
  await p.keyboard.press("Escape");
  await palette("tema escuro");
  await btn("Configurações").click();
  await p.getByRole("tab", { name: "Idioma", exact: true }).click();
  await p.getByLabel("Idioma do aplicativo").selectOption("en-US");
  await btn("Close").click();
  const assertActive = async () => {
    await eventually(async () =>
      assert.ok(
        await p.evaluate(() => {
          const tab = document
            .querySelector(".tab-item.active")
            .getBoundingClientRect();
          const strip = document
            .querySelector(".tab-strip")
            .getBoundingClientRect();
          return (
            tab.right <= strip.right + 1 &&
            tab.left >= strip.left - 1 &&
            document.body.scrollWidth === innerWidth &&
            document.body.scrollHeight === innerHeight
          );
        }),
      ),
    );
  };
  const resize = p.locator(".sidebar-resize-handle");
  for (const [w, h] of [
    [780, 540],
    [1024, 700],
    [1280, 840],
  ]) {
    await c.size(w, h);
    await open(note);
    await p.locator(".diagram > div > svg").waitFor();
    assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");
    await btn("Toggle outline and backlinks").click();
    await assertActive();
    await btn("Toggle outline and backlinks").click();
    await c.shot("en-nota-" + w);
    await open("Vazio.sboard");
    await assertActive();
    for (const b of await p.locator(".board-empty-actions button").all()) {
      await b.scrollIntoViewIfNeeded();
      assert.ok(
        await b.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          );
        }),
      );
    }
    await c.shot("en-quadro-" + w);
    await open("Roteiro.sboard");
    await btn("Annotate").click();
    await p.locator(".pdf-markup-bar").waitFor();
    await p.locator(".board-page-pill").waitFor();
    await resize.press("End");
    await assertActive();
    await c.shot("en-anotacao-" + w);
    const heights = await p.locator(".board-viewport").boundingBox();
    assert.ok(heights.height > 50);
    await p.locator(".dock-btn[title=Mermaid]").click();
    await p.locator(".board-box.selected[data-type=mermaid]").waitFor();
    await resize.press("Home");
    await assertActive();
    console.log(
      w,
      "· EN, escuro, larguras da lateral, índice, anotação e inserção",
    );
  }
});
