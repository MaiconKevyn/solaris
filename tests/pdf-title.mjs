import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, PDFName } from "pdf-lib";
import { withApp } from "./app-fixture.mjs";

async function pdf(title, lines = []) {
  const doc = await PDFDocument.create();
  if (title) doc.setTitle(title);
  const page = doc.addPage([600, 800]);
  for (const [text, size, y] of lines) page.drawText(text, { size, x: 65, y });
  return Buffer.from(await doc.save());
}

await withApp(async c => {
  const source = "Estudos/1706.03762v7.PDF";
  const renamed = "Estudos/Novas abordagens para a leitura.PDF";
  const article = await pdf("Untitled", [
    ["Journal of Studies", 9, 775], ["Novas abordagens", 23, 710],
    ["para a leitura", 23, 683], ["João da Silva", 12, 623], ["Resumo", 14, 570],
  ]);
  const linked = await pdf("Análise: dados e saúde");
  const scan = await PDFDocument.create();
  scan.addPage();
  const xmp = scan.context.stream(
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
    '<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt>' +
    '<rdf:li xml:lang="x-default">Solar energy systems</rdf:li>' +
    '</rdf:Alt></dc:title></rdf:Description></rdf:RDF></x:xmpmeta>',
    { Type: "Metadata", Subtype: "XML" },
  );
  scan.catalog.set(PDFName.of("Metadata"), scan.context.register(xmp));
  const note = "Veja [[paper.pdf]] e [texto](paper.pdf).";
  const bytes = file => readFile(path.join(c.root, file));
  await c.write(source, article);
  await c.write("paper.pdf", linked);
  await c.write("Guia.md", note);
  await c.write("scan.pdf", await pdf("Document1"));
  await c.write("metadata.pdf", await scan.save());
  await c.write("copia.pdf", await pdf("Outro artigo"));
  await c.write("Outro artigo.pdf", article);
  await c.write("quebrado.pdf", "PDF inválido");

  const page = await c.launch();
  const network = [];
  page.context().on("request", req => {
    if (/^https?:/i.test(req.url())) network.push(req.url());
  });
  const action = page.getByRole("menuitem", { name: "Renomear pelo título", exact: true });
  const rename = async locator => {
    await locator.click({ button: "right" });
    await action.click();
  };
  const alert = page.locator(".notice");
  const undo = c.btn("Desfazer mudança");
  await c.open("Guia.md");
  await c.nav("Guia.md").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renomear / Mover…" }).waitFor();
  assert.equal(await action.count(), 0);
  await page.keyboard.press("Escape");
  await rename(c.nav(source));
  await c.nav(renamed).waitFor();
  assert.equal(await page.locator(".tab-item.active .tab-trigger").getAttribute("title"), "Guia.md");
  assert.deepEqual(await bytes(renamed), article);
  await undo.click();
  await c.nav(source).waitFor();
  assert.deepEqual(await bytes(source), article);

  await c.open(source);
  const tab = page.locator(".tab-item.active .tab-trigger");
  const reader = page.locator(".pdf-canvas-viewer .page-text span").first();
  await reader.waitFor();
  await rename(tab);
  await c.nav(renamed).waitFor();
  await reader.waitFor();
  assert.equal(await tab.getAttribute("title"), renamed);
  await rename(tab);
  await alert.getByText(/já tem o título/).waitFor();
  await rename(c.nav("scan.pdf"));
  await alert.getByText(/identificar o título/).waitFor();
  await c.nav("scan.pdf").waitFor();
  await rename(c.nav("quebrado.pdf"));
  await alert.getByText(/Não foi possível abrir o PDF/).waitFor();
  await rename(c.nav("copia.pdf"));
  await alert.getByText(/Já existe um item/).waitFor();
  assert.deepEqual(await bytes("Outro artigo.pdf"), article);
  await c.nav("copia.pdf").waitFor();
  await rename(c.nav("metadata.pdf"));
  await c.nav("Solar energy systems.pdf").waitFor();

  await rename(c.nav("paper.pdf"));
  await c.btn("Mover e atualizar links").click();
  await undo.waitFor();
  assert.deepEqual(await bytes("Análise - dados e saúde.pdf"), linked);
  assert.equal(await c.read("Guia.md"),
    "Veja [[/Análise - dados e saúde.pdf]] e [texto](An%C3%A1lise%20-%20dados%20e%20sa%C3%BAde.pdf).");
  await undo.click();
  await c.nav("paper.pdf").waitFor();
  assert.equal(await c.read("Guia.md"), note);
  await rename(c.nav("paper.pdf"));
  await c.btn("Mover e atualizar links").waitFor();
  await c.write("paper.pdf", article);
  await c.btn("Mover e atualizar links").click();
  await page.locator("dialog").getByText(/mudou no disco/).waitFor();
  await c.btn("Cancelar").click();
  assert.deepEqual(await bytes("paper.pdf"), article);
  assert.equal(await c.read("Guia.md"), note);
  assert.deepEqual(network, []);
  console.log("OK · título local, arquivo fechado, aba aberta, colisão, links, conflito e desfazer");
});

await withApp(async c => {
  const first = await pdf("Energia solar");
  const second = await pdf("Untitled", [["Sistemas de energia", 22, 705], ["Ana Silva", 11, 652]]);
  const source = "Artigos/a.pdf", dest = "Artigos/Energia solar.pdf";
  const other = "Artigos/b.PDF", target = "Artigos/Sistemas de energia.PDF";
  const preserved = {
    "Artigos/c.pdf": await pdf("ENERGIA SOLAR"),
    "Artigos/d.pdf": await pdf("Já existente"),
    "Artigos/Já existente.pdf": await pdf("Já existente"),
    "Artigos/scan.pdf": await pdf("Scan"),
    "Artigos/00-invalido.pdf": Buffer.from("PDF inválido"),
    "Artigos/Subpasta/fora.pdf": first,
    "Artigos/Apoio.md": Buffer.from("# Notas"),
    "Vazia/Outra/fora.pdf": first,
    "raiz.pdf": second,
  };
  for (const [name, data] of Object.entries(preserved)) await c.write(name, data);
  await c.write(source, first);
  await c.write(other, second);
  const page = await c.launch();
  await c.size(860, 620);
  const bytes = name => readFile(path.join(c.root, name));
  const notice = page.locator(".notice");
  const batch = async folder => {
    await c.nav(folder).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Renomear PDFs pelo título", exact: true }).click();
  };
  const checkOriginals = async () => {
    assert.deepEqual(await bytes(source), first);
    assert.deepEqual(await bytes(other), second);
    for (const [name, data] of Object.entries(preserved)) assert.deepEqual(await bytes(name), data);
  };
  await c.open(source);
  await c.open(other);
  await page.locator(".pdf-canvas-viewer .page-text span").first().waitFor();
  await batch("Vazia");
  await notice.getByText(/Não há PDFs diretamente/).waitFor();
  await batch("Artigos");
  await notice.getByText("PDFs renomeados (2/7)", { exact: true }).waitFor();
  await c.shot("pdf-pasta");
  await page.locator(".tab-item.active").getByTitle(target, { exact: true }).waitFor();
  await page.locator(".tab-item").getByTitle(dest, { exact: true }).waitFor();
  assert.deepEqual(await bytes(dest), first);
  assert.deepEqual(await bytes(target), second);
  for (const [name, data] of Object.entries(preserved)) assert.deepEqual(await bytes(name), data);
  await c.btn("Ver detalhes").click();
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.locator("section").count(), 7);
  assert.equal(await dialog.getByText(/já está em uso/).count(), 2);
  await dialog.getByText(/“ENERGIA SOLAR\.pdf”/).waitFor();
  await dialog.getByText(/Não foi possível abrir o PDF/).waitFor();
  await c.shot("pdf-detalhes");
  await dialog.getByRole("button", { name: "Fechar" }).click();
  await c.btn("Desfazer mudança").click();
  await notice.getByText(/voltaram aos nomes anteriores/).waitFor();
  await page.locator(".tab-item.active").getByTitle(other, { exact: true }).waitFor();
  await checkOriginals();

  const note = "[[Artigos/a.pdf]] e [segundo](Artigos/b.PDF)";
  await c.write("Lista.md", note);
  await batch("Artigos");
  await c.btn("Renomear e atualizar links").waitFor();
  await c.shot("pdf-revisao");
  await checkOriginals();
  await c.btn("Cancelar").click();
  await checkOriginals();
  await batch("Artigos");
  await c.btn("Renomear e atualizar links").click();
  await c.btn("Desfazer mudança").waitFor();
  assert.equal(await c.read("Lista.md"), "[[/Artigos/Energia solar.pdf]] e [segundo](Artigos/Sistemas%20de%20energia.PDF)");
  await c.btn("Desfazer mudança").click();
  await notice.getByText(/voltaram aos nomes anteriores/).waitFor();
  assert.equal(await c.read("Lista.md"), note);
  await checkOriginals();
  console.log("OK · pasta, títulos repetidos, subpastas, detalhes, abas, revisão única e reversão completa");
});

await withApp(async c => {
  const bytes = await pdf("Material de leitura");
  const files = Array.from({ length: 80 }, (_, i) => "Coleção/" + i + ".pdf");
  for (const name of files) await c.write(name, bytes);
  const page = await c.launch();
  await c.nav("Coleção").click();
  await c.nav("Coleção").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Renomear PDFs pelo título" }).click();
  await page.locator(".notice").getByRole("button", { name: "Cancelar" }).click();
  await page.getByText(/Renomeação cancelada/).waitFor();
  for (const name of files) assert.deepEqual(await readFile(path.join(c.root, name)), bytes);
  console.log("OK · cancelamento durante a leitura de uma pasta recolhida com 80 PDFs");
});
