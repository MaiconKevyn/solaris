const test = require("node:test");
const assert = require("node:assert/strict");

const MiB = 1024 * 1024;

test("PDFs respeitam revisão, escala, densidade e orçamento de memória", async (t) => {
  const cache = await import("../src/pdfCache.js");
  const { createPdfAutosave } = await import("../src/pdfAutosave.js");
  const destroyed = [];
  const entry = (revision, size = 1) => ({
    doc: { destroy: () => destroyed.push(revision) }, revision, sourceBytes: size * MiB,
  });
  const canvas = () => ({ width: 2048, height: 2048, getContext: () => ({ drawImage() {} }) });
  global.document = { createElement: canvas };
  t.after(() => {
    delete global.document;
    cache.invalidatePdfCache();
  });
  const a = entry("a");
  a.autosave = createPdfAutosave("a.pdf", "a", async () => ({ name: "a.pdf", revision: "b" }));
  cache.setCachedPdf("vault", "a.pdf", a);
  const bitmap = (page, zoom = 1, density = 2) =>
    cache.getCachedPageBitmap("vault", "a.pdf", a.doc, page, zoom, density);
  const render = (page) =>
    cache.setCachedPageBitmap("vault", "a.pdf", a.doc, page, 1, 2, canvas());
  render(1);
  const first = bitmap(1);
  assert.equal(first.width, 2048);
  assert.equal(bitmap(1, 1.001), null);
  assert.equal(bitmap(1, 1, 1.99), null);
  for (const page of [2, 3, 4]) render(page);
  assert.equal(first.width, 0);
  assert.equal(cache.pdfCacheStats().bitmapBytes, 48 * MiB);
  a.autosave.schedule({});
  await a.autosave.flush();
  assert.equal(cache.cachedPdfRevision("vault", "a.pdf"), "b");
  assert.equal(cache.getCachedPdf("vault", "a.pdf", "b").doc, a.doc);
  assert.equal(cache.getCachedPdf("vault", "a.pdf", "c"), null);
  assert.equal(cache.pdfCacheStats().bitmapBytes, 0);

  cache.setCachedPdf("vault", "a.pdf", entry("c", 60));
  render(1);
  assert.equal(cache.pdfCacheStats().bitmapBytes, 0, "ignora rasterização antiga");
  cache.setCachedPdf("vault", "folder/test.pdf", entry("d", 40));
  assert.equal(cache.cachedPdfRevision("vault", "a.pdf"), undefined);
  assert.equal(cache.pdfCacheStats().sourceBytes, 40 * MiB);
  cache.invalidatePdfCache("vault", "folder");
  assert.equal(cache.pdfCacheStats().documents, 0);
  cache.setCachedPdf("vault", "large.pdf", entry("e", 150));
  assert.equal(cache.pdfCacheStats().documents, 1);
  cache.releaseInactivePdf("vault", "large.pdf");
  assert.equal(cache.pdfCacheStats().sourceBytes, 0);
  await Promise.resolve();
  assert.deepEqual(destroyed, ["a", "c", "d", "e"]);
});
