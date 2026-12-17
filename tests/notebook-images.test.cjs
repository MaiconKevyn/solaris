const { test } = require("node:test");
const assert = require("node:assert/strict");
const { newCell } = require("../desktop/notebook.mjs");
const {
  imageCell,
  attachmentUrl,
  emptyImageTarget,
  standaloneImage,
} = require("../src/notebookImages.mjs");

test("O anexo preserva texto, nomes repetidos e os outros dados da célula", () => {
  const image = { type: "image/png", data: "QUJD", name: "meu [diagrama].png" };
  const md = { ...newCell("markdown"), source: "EsquerdaDireita", metadata: { tags: ["aula"] } };
  const output = imageCell(md, [image, image], { start: 8, end: 8 });
  assert.equal(output.id, md.id);
  assert.equal(
    output.source,
    "Esquerda\n\n![meu diagrama](attachment:meu-diagrama.png)\n\n![meu diagrama](attachment:meu-diagrama-2.png)\n\nDireita",
  );
  assert.deepEqual(output.metadata, md.metadata);
  assert.equal(output.attachments["meu-diagrama-2.png"]["image/png"], "QUJD");
  assert.equal(standaloneImage(output), null);
  assert.equal(md.attachments, undefined);
});

test("Colar usa apenas células vazias sem código executado, saídas ou texto", () => {
  const cell = newCell();
  assert.ok(emptyImageTarget(cell));
  assert.ok(emptyImageTarget(newCell("markdown")));
  assert.ok(!emptyImageTarget({ ...cell, source: "print(1)" }));
  assert.ok(!emptyImageTarget({ ...cell, outputs: [{ text: "42" }] }));
  assert.ok(!emptyImageTarget({ ...cell, execution_count: 1 }));
  const result = imageCell(cell, [{ type: "image/png", data: "QUJD", name: "Gráfico.png" }]);
  assert.equal(result.cell_type, "markdown");
  assert.equal(result.id, cell.id);
  assert.ok(!Object.hasOwn(result, "outputs"));
  assert.equal(standaloneImage(result).url, "data:image/png;base64,QUJD");
});

test("Referências de anexos do Jupyter são locais e restritas a imagens", () => {
  const bundles = {
    "meu gráfico.png": { "image/png": ["QU", "JD\n"] },
    html: { "text/html": "example" },
  };
  assert.equal(
    attachmentUrl(bundles, "attachment:meu%20gr%C3%A1fico.png"),
    "data:image/png;base64,QUJD",
  );
  for (const key of [
    "attachment:html",
    "attachment:__proto__",
    "attachment:%ZZ",
    "https://example.org",
  ])
    assert.equal(attachmentUrl(bundles, key), "");
});
