import assert from "node:assert/strict";
import { newCell, newNotebook } from "../desktop/notebook.mjs";
import { eventually, withApp } from "./app-fixture.mjs";

const name = "Estudo.ipynb";
const book = newNotebook();
const intro = {
  ...newCell("markdown"),
  source: [
    "# Energia solar\n",
    "\n",
    "A geração **solar** depende da luz.\n\nA geração solar varia.",
  ],
  metadata: { tags: ["estudo"], custom: { keep: true } },
};
const code = book.cells[0];
code.source = "print('Sol')";
code.outputs = [
  { output_type: "stream", name: "stdout", text: ["Sol\n"] },
  {
    output_type: "display_data",
    metadata: {},
    data: { "text/html": "<table><tr><td>Energia</td></tr></table>" },
  },
];
book.cells.unshift(intro);
async function check(page, expected) {
  await eventually(async () =>
    assert.deepEqual(
      await page.evaluate(() =>
        Array.from(CSS.highlights.get("solaris-notebook") || [], (r) => r.toString()),
      ),
      expected,
    ),
  );
}
async function drag(p, locator) {
  const box = await locator.evaluate((el) => {
    const r = new Range();
    r.selectNodeContents(el);
    const { left, right, top, height } = r.getBoundingClientRect();
    return { left, right, y: top + height / 2 };
  });
  await p.mouse.move(box.left + 0.5, box.y);
  await p.mouse.down();
  await p.mouse.move(box.right - 0.5, box.y, { steps: 12 });
  await p.mouse.up();
}

let saved;
await withApp(async (c) => {
  await c.write(name, JSON.stringify(book));
  const p = await c.launch();
  await c.open(name);
  const highlighter = c.btn("Grifar");
  const laser = c.btn("Laser");
  await c.size(780, 540);
  await highlighter.locator("span").waitFor();
  await c.shot("explorar-compacto");
  await c.size(1280, 840);
  await c.btn("Ler").click();
  await highlighter.click();
  assert.equal(await highlighter.getAttribute("aria-pressed"), "true");
  await laser.click();
  assert.equal(await highlighter.getAttribute("aria-pressed"), "false");
  await highlighter.click();
  assert.equal(await laser.getAttribute("aria-pressed"), "false");
  assert.equal(await p.locator(".nb-laser").count(), 0);
  await p.keyboard.press("Escape");
  assert.equal(await highlighter.getAttribute("aria-pressed"), "false");
  const mark = c.btn("Grifar trecho");
  await drag(p, p.locator(".nb-markdown p").first());
  await mark.waitFor();
  await p.keyboard.press("Escape");
  await mark.waitFor({ state: "detached" });
  await drag(p, p.locator(".nb-markdown p").first());
  await mark.waitFor();
  await c.shot("grifar");
  await mark.click();
  await check(p, ["A geração solar depende da luz."]);
  await c.btn("Aumentar zoom").click();
  await c.btn("Largura total").click();
  await highlighter.click();
  await drag(p, p.locator(".nb-output pre"));
  await check(p, ["A geração solar depende da luz.", "Sol"]);
  assert.equal(await p.locator(".nb-clip").count(), 0);
  await drag(p, p.locator(".nb-table td"));
  const quotes = ["A geração solar depende da luz.", "Sol", "Energia"];
  await check(p, quotes);
  await c.shot("grifos");
  await p.keyboard.press("Escape");
  assert.equal(await highlighter.getAttribute("aria-pressed"), "false");
  await c.btn("Explorar").click();
  await check(p, quotes);
  await c.btn("Editar Markdown").click();
  await check(p, ["Sol", "Energia"]);
  await c.btn("Visualizar Markdown").click();
  await check(p, quotes);
  await c.close();
  saved = await c.read(name);
  const actual = JSON.parse(saved);
  assert.deepEqual(
    actual.cells[0].metadata.solaris_highlights.map((m) => m.quote),
    [quotes[0]],
  );
  assert.deepEqual(
    actual.cells[1].metadata.solaris_highlights.map((m) => m.output),
    [0, 1],
  );
  for (const cell of actual.cells) delete cell.metadata.solaris_highlights;
  assert.deepEqual(actual, book);
});

// Only the file is carried over. The new profile has no prior view state.
await withApp(async (c) => {
  const copy = "Cópia.ipynb";
  await c.write(copy, saved);
  const p = await c.launch();
  await c.open(copy);
  await check(p, ["A geração solar depende da luz.", "Sol", "Energia"]);
  await c.btn("Ler").click();
  await p.locator(".nb-markdown strong").click();
  await c.btn("Remover grifo").click();
  await check(p, ["Sol", "Energia"]);
  await c.btn("Explorar").click();
  await c.btn("Grifar").click();
  await drag(p, p.locator(".nb-markdown p").last());
  await p.keyboard.press("Escape");
  await check(p, ["A geração solar varia.", "Sol", "Energia"]);
  await p
    .locator(".nb-markdown p")
    .last()
    .click({ position: { x: 12, y: 10 } });
  await c.btn("Remover grifo").click();
  await c.btn("Limpar saídas").click();
  await check(p, []);
  await c.close();
  const actual = JSON.parse(await c.read(copy));
  assert.deepEqual(actual.cells[0], intro);
  assert.deepEqual(actual.cells[1].metadata, code.metadata);
  console.log(
    "OK · seleção, zoom, Markdown, texto, tabela, cópia em outro perfil, remoção e limpeza",
  );
});

await withApp(async (c) => {
  const old = { start: 0, quote: "Grifo antigo" };
  const file = "Cores.ipynb";
  const sample = {
    ...newCell("markdown"),
    source: "Grifo antigo\n\nOutra ideia\n\nTerceiro trecho",
    metadata: { solaris_highlights: [old] },
  };
  await c.write(file, JSON.stringify({ ...newNotebook(), cells: [sample] }));
  let p = await c.launch();
  await c.open(file);
  await c.btn("Ler").click();
  await check(p, [old.quote]);
  const panel = () => p.locator("dialog.nb-ink-panel");
  const palette = () => c.btn("Cor e opacidade").click();
  const slider = () => panel().getByRole("slider", { name: "Opacidade" });
  const hex = () => panel().getByLabel("Cor personalizada", { exact: true });
  const passages = () => p.locator(".nb-markdown p");
  const painted = () =>
    p.evaluate(() =>
      Object.fromEntries(
        Array.from(CSS.highlights)
          .filter(([key]) => key.startsWith("solaris-notebook"))
          .map(([key, layer]) => [key, Array.from(layer, (r) => r.toString())]),
      ),
    );
  await palette();
  assert.equal(await c.btn("Amarelo").getAttribute("aria-pressed"), "true");
  assert.equal(await slider().inputValue(), "85");
  await c.btn("Azul").click();
  await slider().press("Home");
  for (let i = 0; i < 5; i++) await slider().press("PageUp");
  const opacity = +(await slider().inputValue()) / 100;
  assert.ok(opacity > 0.05 && opacity < 0.85);
  await c.shot("paleta-grifo");
  await c.btn("Aplicar").click();
  assert.equal(await c.btn("Grifar").getAttribute("aria-pressed"), "true");
  await drag(p, passages().nth(1));
  await drag(p, passages().nth(2));
  await p.keyboard.press("Escape");
  await passages()
    .first()
    .click({ position: { x: 12, y: 11 } });
  await c.btn("Editar grifo").click();
  await hex().fill("#zz");
  assert.equal(await c.btn("Aplicar").isDisabled(), true);
  await hex().fill("#572D93");
  await slider().press("End");
  await c.shot("editar-grifo");
  await c.btn("Aplicar").click();
  const expected = {
    "solaris-notebook-572d93-100": [old.quote],
    ["solaris-notebook-80caff-" + Math.round(opacity * 100)]: ["Outra ideia", "Terceiro trecho"],
  };
  await eventually(async () => assert.deepEqual(await painted(), expected));
  await palette();
  assert.equal(await hex().inputValue(), "#80caff");
  await c.btn("Restaurar padrão").click();
  assert.equal(await slider().inputValue(), "85");
  assert.equal(await hex().inputValue(), "#ffe477");
  await p.keyboard.press("Escape");
  await panel().waitFor({ state: "detached" });
  await c.btn("Estilo do notebook").click();
  await c.btn("Noturno").click();
  await c.btn("Concluir").click();
  await p.waitForTimeout(300);
  await c.shot("cores-noturno");
  await c.close();
  const cell = JSON.parse(await c.read(file)).cells[0];
  assert.equal(cell.source, sample.source);
  assert.deepEqual(
    cell.metadata.solaris_highlights.map(({ color, opacity }) => [color, opacity]),
    [
      ["#572d93", 1],
      ["#80caff", opacity],
      ["#80caff", opacity],
    ],
  );
  p = await c.launch();
  await c.open(file);
  await eventually(async () => assert.deepEqual(await painted(), expected));
  await c.size(780, 540);
  await palette();
  assert.equal(await hex().inputValue(), "#80caff");
  assert.equal(+(await slider().inputValue()) / 100, opacity);
  await c.shot("cores-compacto");
  await c.btn("Restaurar padrão").click();
  await c.btn("Aplicar").click();
  await p.keyboard.press("Escape");
  assert.deepEqual(await painted(), expected);
  await passages()
    .nth(2)
    .click({ position: { x: 12, y: 10 } });
  await c.btn("Remover grifo").click();
  await drag(p, passages().nth(2));
  await c.btn("Personalizar grifo").click();
  await panel().locator("input[type=color]").fill("#32a852");
  await slider().press("Home");
  await c.btn("Aplicar").click();
  await c.close();
  const final = JSON.parse(await c.read(file)).cells[0].metadata.solaris_highlights;
  assert.deepEqual(
    final.map(({ color, opacity }) => [color, opacity]),
    [
      ["#572d93", 1],
      ["#80caff", opacity],
      ["#32a852", 0.05],
    ],
  );
  console.log("OK · legado, paleta, opacidade, hexadecimal, edição individual, tema e reabertura");
});
