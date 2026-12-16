import assert from "node:assert/strict";
import { eventually, withApp } from "./app-fixture.mjs";

await withApp(async (c) => {
  const name = "Grande.ipynb";
  const cells = Array.from({ length: 97 }, (_, i) => {
    const id = "n" + i;
    if (i % 3 === 0)
      return {
        id,
        cell_type: "markdown",
        source: "## Seção " + i + "\n\nTexto " + i,
        metadata: i === 96 ? { solaris_highlights: [{ start: 0, quote: "Seção 96" }] } : {},
      };
    return {
      id,
      cell_type: "code",
      metadata: {},
      execution_count: null,
      source: "example = " + i + "\nprint(example)",
      outputs:
        i % 3 === 2
          ? [
              {
                output_type: "display_data",
                metadata: {},
                data: {
                  "text/html": "<table>" + "<tr><td>valor</td></tr>".repeat(300) + "</table>",
                },
              },
            ]
          : [],
    };
  });
  await c.write(name, JSON.stringify({ nbformat: 4, nbformat_minor: 5, cells, metadata: {} }));
  await c.write("Outra.md", "# Outra");
  const p = await c.launch();
  await c.open(name);
  const pane = p.locator(".nb-scroll");
  const cell = (i) => p.locator("#cell-n" + i);
  const editor = (i) => cell(i).locator(".cm-content");
  const code = (i) => cell(i).locator(".nb-code-preview");
  await code(1).waitFor();
  assert.ok((await p.locator(".nb-cell").count()) < 20);
  assert.equal(await p.locator(".cm-editor").count(), 0);
  assert.equal(await cell(96).count(), 0);
  // The very first pointer press must activate the cell and set the caret
  // inside the word, without a second click on the newly mounted editor.
  const pt = await code(1).evaluate((el) => {
    const node = el.querySelector("span").firstChild;
    const r = document.createRange();
    r.setStart(node, 3);
    r.setEnd(node, 4);
    const { x, y, height } = r.getBoundingClientRect();
    return { x: x + 1, y: y + height / 2 };
  });
  await p.mouse.click(pt.x, pt.y);
  await p.keyboard.insertText("Z");
  await eventually(async () => assert.match(await editor(1).innerText(), /^exaZmple/));
  await code(2).focus();
  await editor(2).waitFor();
  assert.equal(await p.locator(".cm-editor").count(), 1);
  await code(1).focus();
  await editor(1).waitFor();
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.match(await editor(1).innerText(), /^example/));
  await p.keyboard.press("Meta+Shift+z");
  await eventually(async () => assert.match(await editor(1).innerText(), /^exaZmple/));
  await cell(1).hover();
  await cell(1).getByTitle("Mover célula para baixo").click();
  await editor(1).focus();
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.match(await editor(1).innerText(), /^example/));
  await c.btn("Ler").click();
  assert.equal(await p.locator(".cm-editor").count(), 0);
  await c.btn("Expandir todos os códigos").click();
  await code(1).waitFor();
  assert.equal(await p.locator(".cm-editor").count(), 0);
  await c.btn("Explorar").click();
  const scroll = (y) => pane.evaluate((el, y) => (el.scrollTop = y), y);
  const inView = async (i) =>
    eventually(async () =>
      assert.ok(
        await cell(i).evaluate((el) => {
          const rect = el.getBoundingClientRect(),
            pane = el.closest(".nb-scroll").getBoundingClientRect();
          return rect.top < pane.bottom && rect.bottom > pane.top;
        }),
      ),
    );
  const painted = () => p.evaluate(() => CSS.highlights.get("solaris-notebook")?.size || 0);
  const table = cell(2).locator(".nb-output");
  await table.evaluate((el) => (el.scrollTop = 173));
  // Traverse every row through the real scroll container. A direct jump
  // alone cannot detect a missing or permanently deferred middle cell.
  const seen = await pane.evaluate(async (el) => {
    const ids = new Set();
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    for (let step = 0; step < 180; step++) {
      await frame();
      await frame();
      for (const cell of el.querySelectorAll(".nb-cell")) ids.add(cell.dataset.cellId);
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) break;
      el.scrollTop += el.clientHeight * 0.8;
    }
    return [...ids];
  });
  assert.deepEqual(new Set(seen), new Set(cells.map((cell) => cell.id)));
  await scroll(1e7);
  await inView(96);
  await eventually(async () => assert.equal(await painted(), 1));
  await c.btn("Aumentar zoom").click();
  await c.btn("Largura total").click();
  await inView(96);
  await scroll(0);
  await inView(0);
  await eventually(async () =>
    assert.ok(Math.abs(await table.evaluate((el) => el.scrollTop) - 173) < 2),
  );
  await eventually(async () => assert.equal(await painted(), 0));
  await c.btn("Alternar índice e backlinks").click();
  await p.locator(".outline-list").getByText("Seção 96", { exact: true }).click();
  await inView(96);
  await eventually(async () => assert.equal(await painted(), 1));
  await c.btn("Alternar índice e backlinks").click();
  await c.open("Outra.md");
  await c.open(name);
  await inView(96);
  await c.btn("Conteúdo").click();
  await p.locator(".search input").fill("Texto 51");
  await p.locator(".search-hit").first().click();
  await inView(51);
  assert.equal(await cell(51).evaluate((el) => el === document.activeElement), true);
  const saved = JSON.parse(await c.read(name));
  assert.equal(saved.cells.length, 97);
  assert.equal(saved.cells[2].id, "n1");
  assert.equal(saved.cells[2].source, cells[1].source);
  assert.deepEqual(saved.cells.slice(3), cells.slice(3));
  console.log("OK · 97 células, ativação, histórico, rolagem, grifos, índice, restauração e busca");
});
