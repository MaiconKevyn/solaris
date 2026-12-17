import assert from "node:assert/strict";
import { newCell, newNotebook } from "../desktop/notebook.mjs";
import { withApp, eventually } from "./app-fixture.mjs";

const name = "Livro.ipynb";
const book = newNotebook();
book.cells[0].source = "print(42)";
book.cells[0].outputs = [{ output_type: "stream", name: "stdout", text: "42" }];
book.cells.unshift({
  ...newCell("markdown"),
  source:
    "## 2  /  Luz e geração\n\n### Dois dias em Adera\n\nEm 23 de abril e 14 de maio de 2026, a irradiação nos painéis variou apenas **0,14%**. A diferença aparece quando comparamos o tempo que a usina operou com restrição durante as horas de luz.",
  metadata: {
    tags: ["SEAM"],
    solaris_chapters: {
      0: { subtitle: "Como dois dias com quase a mesma luz produziram 3 e 143 MWh?" },
    },
  },
});
book.cells.push({
  ...newCell("markdown"),
  source: "### Curvas de irradiação e potência\n\nTexto final.",
});
const source = JSON.stringify(book);

await withApp(async (c) => {
  await c.write(name, source);
  const p = await c.launch();
  await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await c.size(1480, 910);
  await c.open(name);
  const text = p.locator('[data-nb-text="markdown"]');
  const original = await text.allTextContents();
  await c.btn("Ler").click();
  const chapter = p.locator(".nb-sheet .nb-chapter");
  await chapter.first().waitFor();
  await c.shot("livro");
  assert.equal(await chapter.getAttribute("data-number"), "02");
  assert.deepEqual(await text.allTextContents(), original);
  assert.equal(await p.locator(".nb-section").last().getAttribute("data-number"), "2.2");
  assert.equal(await c.read(name), source);
  await c.btn("Capítulos").click();
  await c.btn("Apresentar a partir de Luz e geração").click();
  await p.locator(".nb-stage .nb-chapter").waitFor();
  await c.shot("livro-palco");
  await p.keyboard.press("ArrowRight");
  await p.locator(".nb-stage .nb-section").waitFor();
  await p.keyboard.press("Escape");
  await c.btn("Capítulos").click();
  await c.btn("Editar capítulo 02").click();
  await c.shot("livro-editor");
  await p.getByRole("textbox", { name: "Subtítulo", exact: true }).fill("Dois dias de sol");
  await c.btn("Violeta").click();
  await c.btn("Salvar").click();
  await eventually(async () => {
    const first = JSON.parse(await c.read(name)).cells[0];
    assert.deepEqual(first.metadata.tags, ["SEAM"]);
    assert.equal(first.source, book.cells[0].source);
    assert.equal(first.metadata.solaris_chapters[0].subtitle, "Dois dias de sol");
  });
  await c.btn("Capítulos").click();
  await c.btn("Novo capítulo").click();
  await p.getByLabel("Título", { exact: true }).fill("Resultados");
  await p.getByLabel("Primeira seção").fill("Análise");
  await c.btn("Salvar").click();
  await eventually(async () =>
    assert.equal(
      JSON.parse(await c.read(name)).cells.at(-1).source,
      "## Resultados\n\n### Análise",
    ),
  );
  assert.equal(await chapter.last().getAttribute("data-number"), "03");
  await c.btn("Estilo do notebook").click();
  await p.getByLabel(/^Livro ·/).uncheck();
  await c.btn("Concluir").click();
  assert.equal(await chapter.count(), 0);
  await c.btn("Estilo do notebook").click();
  await p.getByLabel(/^Livro ·/).check();
  await c.btn("Concluir").click();
  await c.size(780, 800);
  await c.shot("livro-estreito");
  assert.ok(await p.locator(".nb-scroll").evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await c.close();
  await c.launch();
  await c.open(name);
  assert.equal(await c.page.locator(".nb-chapter").first().getAttribute("data-ink"), "violet");
});
