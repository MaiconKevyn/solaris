import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  await c.write("Projeto/Base.md", "# Base");
  const board = "Projeto/Quadro.sboard";
  await c.write(board, JSON.stringify({ layout: "grid", nodes: [], edges: [] }));
  const p = await c.launch();
  await c.size(1380, 850);
  await c.open("Projeto/Base.md");
  await c.fileAction("Novo LaTeX (.tex)");
  const tex = "Projeto/Sem título.tex";
  const field = p.locator(".tex-editor .cm-content");
  const page = p.locator(".tex-output .tex-sheet canvas").first();
  await page.waitFor({ timeout: 310000 });
  assert.ok((await field.boundingBox()).x < (await page.boundingBox()).x);
  await c.shot("latex");
  async function replace(text) {
    await field.focus();
    await p.keyboard.press("Meta+a");
    await p.keyboard.insertText(text);
  }
  const source = String.raw`\documentclass{article}
\begin{document}
Introdução e $a^2+b^2=c^2$.
\newpage Segunda página.
\end{document}`;
  await replace(source.replace("Introdução", "\\comandoInexistente"));
  await c.btn("Linha 3").click();
  assert.ok(await page.isVisible());
  assert.ok(await c.btn("Exportar PDF").isDisabled());
  await replace(source);
  await p.keyboard.press("Meta+Enter");
  await p.locator(".tex-sheet").nth(1).waitFor();
  await eventually(async () => assert.equal(await c.read(tex), source));
  const destination = path.join(c.profile, "Teste.pdf");
  await c.app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, destination);
  await c.btn("Exportar PDF").click();
  await eventually(async () => assert.equal((await PDFDocument.load(await fs.readFile(destination))).getPageCount(), 2));
  await c.open(board);
  await c.btn("+ Box LaTeX").click();
  const select = p.getByLabel("Vincular arquivo LaTeX");
  await select.selectOption(tex);
  const preview = p.locator(".latex-box-preview canvas");
  await preview.nth(1).waitFor();
  const snapshot = () => preview.first().evaluate(canvas => canvas.toDataURL());
  const original = await snapshot();
  await preview.nth(1).scrollIntoViewIfNeeded();
  assert.ok(await p.locator(".latex-box-preview .tex-pages").evaluate(el => el.scrollTop > 0));
  await preview.nth(1).click();
  await field.waitFor();
  assert.match(await field.innerText(), /Segunda página/);
  await page.waitFor();
  assert.ok((await field.boundingBox()).x < (await page.boundingBox()).x);
  const updated = source.replace("{article}", String.raw`{article}
\usepackage[paperwidth=10cm,paperheight=14cm,margin=1cm]{geometry}`).replace("Introdução e $a^2+b^2=c^2$.", String.raw`\section{Teorema de Pitágoras}
Em um triângulo retângulo, os catetos $a$ e $b$ e a hipotenusa $c$ satisfazem
\[ a^2+b^2=c^2. \]`);
  await replace(updated);
  await c.open(board);
  assert.equal(await select.inputValue(), tex);
  await preview.first().waitFor();
  assert.notEqual(await snapshot(), original);
  await c.shot("latex-board");
  await c.write(tex, updated.replace("Em um", "\\invalido Em um"));
  await p.locator(".latex-box-status").filter({ hasText: "Linha 5" }).waitFor();
  await c.write(tex, source);
  await eventually(async () => assert.equal(await snapshot(), original));
  await p.locator(".board-dock").getByRole("button", { name: "LaTeX", exact: true }).click();
  await c.btn("Novo LaTeX (.tex)").click();
  await page.waitFor();
  await eventually(async () => assert.deepEqual(
    JSON.parse(await c.read(board)).nodes.map(node => node.file), [tex, "Projeto/Sem título 2.tex"]));
  await c.size(800, 560);
  await c.shot("latex-small");
  await c.close();
  await c.launch();
  await c.open(board);
  await c.page.locator(".latex-box-preview").nth(1).locator("canvas").first().waitFor();
  await c.page.locator(".latex-box-open").first().click();
  await c.page.locator(".tex-sheet").nth(1).waitFor();
  console.log("OK · LaTeX, diagnóstico, prévia, PDF, vínculo e reabertura");
});

for (const layout of ["canvas", "pages"]) {
  await withApp(async c => {
    await c.write("Artigo.tex", String.raw`\documentclass{article}\begin{document}Solaris\end{document}`);
    await c.write("Board.sboard", JSON.stringify({ layout, nodes: [], edges: [] }));
    const p = await c.launch();
    await c.size(1350, 810);
    await c.open("Board.sboard");
    if (layout === "canvas") await c.btn("Mais tipos de box").click();
    await p.locator(".board-dock").getByRole("button", { name: "LaTeX", exact: true }).click();
    await p.getByLabel("Vincular arquivo LaTeX").selectOption("Artigo.tex");
    const preview = p.locator(".latex-box-preview canvas");
    await preview.waitFor();
    await c.shot("latex-box-" + layout);
    await preview.click({ position: { x: 45, y: 75 } });
    await p.locator(".tex-output .tex-sheet canvas").waitFor();
    console.log("OK · LaTeX em " + layout);
  });
}

await withApp(async c => {
  await c.write("Outra nota.md", "# Solaris");
  await c.write("Board.sboard", JSON.stringify({ layout: "grid", nodes: [], edges: [] }));
  const p = await c.launch();
  await c.app.evaluate(({ Menu }) => {
    const command = Menu.getApplicationMenu().items.flatMap(item => item.submenu?.items || [])
      .find(item => item.label === "Novo LaTeX (.tex)");
    command.click();
  });
  await p.locator(".tex-sheet canvas").waitFor();
  await c.open("Board.sboard");
  await c.nav("Sem título.tex").dragTo(p.locator(".board-viewport"));
  await eventually(async () => assert.equal(JSON.parse(await c.read("Board.sboard")).nodes[0].file, "Sem título.tex"));
  await c.btn("Abrir código e PDF").click();
  await p.locator(".tex-output .tex-sheet canvas").waitFor();
  await c.open("Board.sboard");
  await p.locator(".latex-box-preview canvas").waitFor();
  console.log("OK · menu nativo, arraste da barra lateral e fechamento com prévia");
});
