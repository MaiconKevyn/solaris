import assert from "node:assert/strict";
import { PDFDocument, rgb } from "pdf-lib";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async (c) => {
  const board = "Previsão solar.sboard",
    file = "Geração solar.pdf";
  const pdf = await PDFDocument.create();
  const sentence = "Nuvens densas reduzem a potência em minutos.";
  for (let i = 1; i <= 5; i++) {
    const page = pdf.addPage([540, 700]);
    page.drawText("ENERGIA SOLAR                                         " + i, {
      x: 48,
      y: 645,
      size: 12,
      color: rgb(0.1, 0.35, 0.5),
    });
    page.drawText("O efeito das nuvens", { x: 48, y: 568, size: 32 });
    page.drawText("A luz disponível varia durante o dia.", { x: 48, y: 525, size: 17 });
    page.drawText(sentence, { x: 48, y: 495, size: 17 });
    for (let hour = 0; hour < 18; hour++)
      page.drawRectangle({
        x: 48 + hour * 24,
        y: 210,
        width: 19,
        height: 18 + Math.sin((Math.PI * hour) / 17) * 157,
        color: rgb(0.1, 0.42, 0.58),
        opacity: 0.35 + hour * 0.03,
      });
    page.drawText("Figura 1. Potência ao longo do dia.", { x: 48, y: 170, size: 14 });
  }
  await c.write(file, await pdf.save());
  const nodes = ["Fontes", "Modelo", "Validação"].map((area, i) => ({
    id: String(i),
    area,
    type: "markdown",
    x: [35, 400, 765][i],
    y: [112, 60, 190][i],
    width: 310,
    height: 210,
    title: ["Dados horários", "Fluxo do modelo", "Erros por hora"][i],
    text: [
      "### Estação meteorológica\n- Irradiância\n- Temperatura",
      "### Treinamento\nComparar o modelo com os dados observados.",
      "### Próximos testes\n- [ ] Separar dias nublados",
    ][i],
  }));
  await c.write(
    board,
    JSON.stringify({
      layout: "canvas",
      nodes,
      edges: [
        { fromNode: "0", toNode: "1" },
        { fromNode: "1", toNode: "2" },
      ],
    }),
  );
  let p = await c.launch();
  await c.size(1500, 900);
  await c.open(board);
  await p.locator(".canvas-map").waitFor();
  await c.btn("Ajustar zoom à tela").click();
  await c.shot("areas");
  // Exercise the path from a normal Canvas Livre to a named multi-block area.
  await c.btn("Fechar navegação").click();
  await p.locator('[data-node-id="0"] .board-box-head').click({ position: { x: 8, y: 15 } });
  await p
    .locator('[data-node-id="1"] .board-box-head')
    .click({ position: { x: 8, y: 15 }, modifiers: ["Shift"] });
  await c.btn("Área").click();
  await p.getByLabel("Nome da área").fill("Grupo de teste");
  await p.getByLabel("Nome da área").press("Enter");
  await p.locator(".area-row").getByTitle("Grupo de teste").click();
  assert.equal(await p.locator(".board-box.selected").count(), 2);
  await c.btn("Desfazer no board").click();
  await p.locator(".area-row").getByTitle("Modelo").waitFor();
  await p.getByLabel("Buscar no quadro").fill("nublados");
  assert.equal(await p.locator(".area-node").count(), 1);
  await p.locator(".area-node").click();
  await p.getByLabel("Buscar no quadro").fill("");
  await c.btn("Agrupar seleção").click();
  await p.getByLabel("Nome da área").fill("Métricas");
  await p.getByLabel("Nome da área").press("Enter");
  await p
    .locator(".area-frame")
    .getByText(/Métricas/)
    .waitFor();
  await p.locator(".canvas-map").click({ position: { x: 12, y: 28 } });
  await p.locator(".board-dock").getByTitle("Post-it").click();
  await p.locator(".sticky-text").fill("Conferir em junho");
  await c.btn("Alternar barra lateral").click();
  await c.open(file);
  const go = async (n) => {
    const field = p.getByLabel("Ir para página");
    await field.fill(String(n));
    await field.press("Enter");
  };
  await p.locator(".page-text span").first().waitFor();
  await go(3);
  const select = async () => {
    const line = p.locator('[data-page="3"] .page-text').getByText(sentence, { exact: true });
    await line.waitFor();
    const r = await line.boundingBox();
    await p.mouse.move(r.x + 0.4, r.y + r.height / 2);
    await p.mouse.down();
    await p.mouse.move(r.x + r.width - 0.2, r.y + r.height / 2, { steps: 9 });
    await p.mouse.up();
    await p.locator(".clip-tools").waitFor();
  };
  await select();
  await c.shot("trecho");
  await c.btn("Fixar trecho").click();
  await p.locator(".study-board .sticky-source").waitFor();
  await p.locator(".board-box.selected .sticky-text").fill("Comparar com maio");
  await c.shot("lado-a-lado");
  const divider = p.getByRole("separator", { name: "Redimensionar painéis" });
  const widthBefore = (await p.locator(".study-reader").boundingBox()).width;
  await divider.press("ArrowLeft");
  assert.ok((await p.locator(".study-reader").boundingBox()).width < widthBefore);
  await divider.dblclick();
  await eventually(async () =>
    assert.equal((await p.locator(".study-reader").boundingBox()).width, widthBefore),
  );
  await go(1);
  await p.locator(".sticky-source").click();
  await p.locator('[data-page="3"] .pdf-search-match').first().waitFor();
  await eventually(async () => assert.equal(await p.getByLabel("Ir para página").inputValue(), "3"));
  await p.locator(".study-title").getByText("Post-it").click();
  await p.locator(".board-box.selected .sticky-text").fill("Ler novamente");
  await c.btn("Fechar quadro lateral").click();
  await c.btn("Anotações").click();
  await c.btn("Nota na página 3").click();
  await p.getByLabel("Nota lateral").fill("Revisar esta figura");
  await select();
  await c.btn("Grifar trecho").click();
  await p.locator(".note-quote").waitFor();
  await c.shot("notas");
  await c.close();
  const saved = JSON.parse(await c.read(board));
  assert.equal(saved.nodes[2].area, "Métricas");
  assert.equal(saved.nodes[3].text, "Conferir em junho");
  const quote = saved.nodes.find((n) => n.quote);
  assert.equal(quote.quote, sentence);
  assert.equal(quote.sourcePage, 3);
  assert.equal(quote.text, "Comparar com maio");
  assert.ok(quote.sourceRects.length);
  assert.equal(saved.nodes.at(-1).text, "Ler novamente");
  p = await c.launch();
  if (!(await c.nav(board).isVisible())) await c.btn("Alternar barra lateral").click();
  await c.open(board);
  await p.locator(".sticky-source").first().click();
  await p.locator('[data-page="3"] .pdf-search-match').first().waitFor();
  await c.btn("Anotações").click();
  assert.equal(await p.getByLabel("Nota lateral").inputValue(), "Revisar esta figura");
  assert.equal(await p.locator(".note-quote").innerText(), sentence);
  await c.btn("Lado a lado").click();
  await p.locator(".study-board .board-box").first().waitFor();
  await c.size(780, 540);
  await c.shot("compacto");
  assert.ok((await p.locator(".study-reader").boundingBox()).width > 340);
  await c.btn("Criar quadro ao lado").click();
  await p
    .locator(".study-title strong")
    .getByText(/Sem título/)
    .waitFor();
  await p.locator(".study-title").getByText("Post-it").click();
  await p.locator(".sticky-text").fill("Nota em novo quadro");
  await c.btn("Fechar quadro lateral").click();
  await eventually(async () =>
    assert.equal(JSON.parse(await c.read("Sem título.sboard")).nodes[0].text, "Nota em novo quadro"),
  );
  await c.btn("Anotações").click();
  await p.locator(".side-notes").getByLabel("Buscar anotações").fill("figura");
  assert.equal(await p.locator(".side-note").count(), 1);
  await p.locator(".side-note").getByTitle("Remover nota").click();
  await p.locator(".side-notes").getByTitle("Desfazer").click();
  assert.equal(await p.getByLabel("Nota lateral").inputValue(), "Revisar esta figura");
  await c.btn("Fechar anotações").click();
  console.log("OK · áreas, post-its, captura, referência, grifo e notas persistentes");
});
