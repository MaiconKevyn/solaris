import { withApp, eventually } from "./app-fixture.mjs";
import assert from "node:assert/strict";
const sizes = [
  [780, 540],
  [1024, 700],
  [1280, 840],
];
await withApp(async (c) => {
  const { write, open, btn } = c;
  const names = Array.from(
    { length: 12 },
    (_, i) => "Caderno de pesquisa da biblioteca regional " + (10 + i) + ".md",
  );
  for (const name of names)
    await write(
      name,
      "# Caderno de pesquisa\n\n## Área de estudo\n\n- [ ] Testar a interface",
    );
  const types = [
    "excalidraw",
    "markdown",
    "code",
    "image",
    "pdf",
    "html",
    "youtube",
    "mermaid",
  ];
  for (const [w] of sizes)
    for (const layout of ["canvas", "pages", "grid"])
      for (let i = 0; i < types.length; i++)
        await write(
          w + layout + i + ".sboard",
          JSON.stringify({ layout, nodes: [], edges: [] }),
        );
  const p = await c.launch();
  const checkTab = () =>
    eventually(async () =>
      assert.ok(
        await p.evaluate(() => {
          const strip = document
            .querySelector(".tab-strip")
            .getBoundingClientRect();
          const tab = document
            .querySelector(".tab-item.active")
            .getBoundingClientRect();
          return tab.left >= strip.left - 1 && tab.right <= strip.right + 1;
        }),
      ),
    );
  for (const n of names) {
    await open(n);
    await checkTab();
  }
  await open(names[0]);
  await checkTab();
  await btn("Voltar no histórico").click();
  await checkTab();
  await btn("Dividido").click();
  await p.locator("textarea.editor").evaluate((e) => e.setSelectionRange(7, 7));
  for (const [w, h] of sizes) {
    await c.size(w, h);
    await checkTab();
    const measure = await p.evaluate(() => {
      const header = document.querySelector(".prose h1"),
        r = document.createRange();
      r.setStart(header.firstChild, 0);
      r.setEnd(header.firstChild, 7);
      return [
        header.clientWidth,
        r.getClientRects().length,
        document.querySelector(".md-quickbar").offsetHeight,
      ];
    });
    console.log("04/06", w, measure);
    await c.shot("dividido-" + w);
    assert.ok(measure[0] >= 180 && measure[1] === 1 && measure[2] < 60);
    await btn("Alternar índice e backlinks").click();
    await p.locator(".inspector").waitFor();
    await eventually(async () =>
      assert.ok(
        (await p.locator(".prose h1").evaluate((el) => el.clientWidth)) >= 180,
      ),
    );
    await btn("Alternar índice e backlinks").click();
    assert.equal(
      await p.locator("textarea.editor").evaluate((e) => e.selectionStart),
      7,
    );
  }
  await btn("Aumentar zoom").click();
  await c.size(780, 540);
  await btn("Alternar índice e backlinks").click();
  await p.keyboard.press("Escape");
  await p.locator(".inspector").waitFor({ state: "detached" });
  assert.equal(await btn("Redefinir zoom").innerText(), "115%");
  await btn("Mermaid").click();
  await p.locator(".diagram > div > svg").waitFor();
  await c.shot("insercao-direta");
  await btn("Adicionar aos favoritos").click();
  await p.locator(".notice").waitFor();
  await open(names[0]);
  await p.locator(".notice").waitFor({ state: "detached" });
  await btn("Conteúdo").click();
  await p.locator(".search input").fill("flowchart");
  await p.locator(".search-hit").first().click();
  await checkTab();
  await p.locator(".search input").fill("");
  await btn("Nome").click();
  for (const [w, h] of sizes)
    for (const layout of ["canvas", "pages", "grid"]) {
      await c.size(w, h);
      for (let i = 0; i < types.length; i++) {
        await open(w + layout + i + ".sboard");
        const actions = p.locator(".board-empty-actions button");
        await actions.first().waitFor();
        if (!i) {
          await c.shot(layout + "-" + w);
          if (layout === "canvas") {
            const hit = await actions.evaluateAll((buttons) =>
              buttons.map((el) => {
                const rect = el.getBoundingClientRect();
                return el.contains(
                  document.elementFromPoint(
                    rect.x + rect.width / 2,
                    rect.y + rect.height / 2,
                  ),
                );
              }),
            );
            assert.deepEqual(hit, Array(types.length).fill(true));
          }
        }
        if (i < types.length - 1 || layout === "canvas") {
          await actions.nth(i).click();
          if (i === types.length - 1) {
            await btn("Páginas")
              .and(p.locator('[aria-pressed="true"]'))
              .waitFor();
            continue;
          }
          await p.locator('.board-box[data-type="' + types[i] + '"]').waitFor();
        }
        if (i === 0) {
          for (const [index, type] of types.entries()) {
            let button = p.locator(".dock-btn").nth(index);
            if (layout === "canvas") {
              if (type === "excalidraw" || type === "html") await btn("Mais tipos de box").click();
              const labels = ["Excalidraw", "Markdown", "Código", "Imagem", "PDF", "HTML", "YouTube", "Mermaid"];
              button = p.locator(".board-dock").getByTitle(labels[index], { exact: true });
            }
            await button.scrollIntoViewIfNeeded();
            const box = await button.boundingBox();
            const target = await p.evaluate(
              (b) =>
                document
                  .elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
                  ?.closest("button")?.textContent,
              box,
            );
            assert.equal(target, await button.textContent());
            await button.click();
            await p
              .locator('.board-box.selected[data-type="' + type + '"]')
              .waitFor();
          }
          await c.shot(layout + "-cheio-" + w);
        }
      }
      console.log("05", layout, w);
    }
});
