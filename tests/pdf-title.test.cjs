const test = require("node:test");
const assert = require("node:assert/strict");
const { pdfTitleStem } = require("../src/pdfTitle.mjs");

const viewport = {
  width: 600, height: 800, scale: 1,
  convertToViewportPoint: (x, y) => [x, 800 - y],
};
const line = (str, height, y, x = 60) => ({
  str, height, width: str.length * height / 2,
  transform: [height, 0, 0, height, x, 800 - y],
});
const title = (items, titles = [], author) => pdfTitleStem({ items, titles, author, viewport });

test("O título nos metadados pode ser confirmado mesmo quando o texto tem tamanho uniforme", () => {
  const items = [line("A ciência", 11, 70), line("dos dados", 11, 84)];
  assert.equal(title(items, ["Título de outro documento", "A ciência dos dados"]), "A ciência dos dados");
  assert.equal(title([], ["Untitled", "Caminhos da Educação"]), "Caminhos da Educação");
  assert.equal(title([], ["João da Silva"], "João da Silva"), "");
});

test("Reconstrói um título fragmentado e em várias linhas sem incluir cabeçalho, rodapé ou autor", () => {
  const items = [
    line("Open Access", 14, 30),
    { ...line("arXiv:1234.56789", 26, 180), transform: [0, 26, -26, 0, 22, 620] },
    line("o cuidado em saúde", 20, 112, 120),
    line("caminhos para", 20, 88, 180),
    line("Novos", 20, 88, 120),
    line("João da Silva", 13, 160),
    line("Resumo", 14, 215),
    line("Uma seção com letras grandes", 32, 350),
  ];
  assert.equal(title(items, ["Microsoft Word - texto-final.docx"]), "Novos caminhos para o cuidado em saúde");
});

test("Distingue a tipografia de um artigo de títulos de seção e de texto corrido", () => {
  const body = [310, 325, 340, 355].map(y => line("Este documento contém vários parágrafos.", 10, y));
  assert.equal(title([line("Modelos para séries temporais", 14, 78), ...body]), "Modelos para séries temporais");
  assert.equal(title([line("Este documento é um exemplo", 10, 80), ...body]), "");
  assert.equal(title([line("Primeira opção", 24, 100), line("Outra opção", 24, 230)]), "");
  assert.equal(title([line("Resumo", 24, 100), ...body]), "");
  assert.equal(title([line("Nature", 38, 50), line("Solar energy systems", 22, 130), ...body]),
    "Solar energy systems");
  assert.equal(title([line("Introduction to", 19, 110), line("Algorithms", 19, 134)], ["Introduction to"]),
    "Introduction to Algorithms");
});

test("Ignora títulos genéricos, marcadores de página, URLs e nomes técnicos", () => {
  for (const value of [
    "Document1", "Title", "Documento sem título", "Untitled-1", "Sem título", "scan_2025",
    "Microsoft Word - new", "Folha 1", "Page 12 of 35", "Página 4 de 5", "s41586-021-03819-2",
    "1706.03762v7.pdf", "10.1109/TKDE.2025.123456", "https://example.com", "C:\\Desktop\\draft.docx",
    "../outro", "�Texto ilegível", "arXiv:2303.12345v1", "Open Access",
  ]) assert.equal(title([line(value, 20, 85)], [value]), "", value);
});

test("Gera um único componente seguro, sem extensão duplicada e sem quebrar UTF-8", () => {
  assert.equal(title([], ["  Atenção:\nDados / Saúde  Pública.pdf  "]), "Atenção - Dados - Saúde Pública");
  assert.equal(title([], ["Nota #1 [teste] | ano \\ dia\u202e"]), "Nota 1 teste - ano - dia");
  const long = title([], ["Análise " + "界".repeat(120)]);
  assert.ok(long.length > 80 && Buffer.byteLength(long + ".pdf") <= 255);
  assert.ok(long.endsWith("界"));
});
