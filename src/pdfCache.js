// Keep the active document usable even when it alone exceeds the warm-cache budget.
// Source bytes estimate both PDF.js' worker buffer and the editable original.
const MAX_CACHED_PDFS = 6;
const SOURCE_BUDGET = 96 * 1024 * 1024;
const BITMAP_BUDGET = 48 * 1024 * 1024;
const bytes = (canvas) => canvas.width * canvas.height * 4;
const pdfStore = new Map();
const makeKey = (vaultId, filePath) => vaultId + "::" + filePath;
const bitmapKey = (page, zoom, dpr) => [page, zoom, dpr].join("@");
let sourceBytes = 0, bitmapBytes = 0;
const counts = { hits: 0, misses: 0, evictions: 0, bitmapHits: 0, bitmapMisses: 0 };

export function pdfCacheStats() {
  return { ...counts, documents: pdfStore.size, sourceBytes, bitmapBytes };
}

function release(map, key) {
  const canvas = map.get(key);
  if (!canvas) return;
  bitmapBytes -= bytes(canvas);
  canvas.width = canvas.height = 0;
  map.delete(key);
}

function evictPdfByKey(key) {
  const entry = pdfStore.get(key);
  if (!entry) return;
  pdfStore.delete(key);
  sourceBytes -= entry.sourceBytes;
  counts.evictions++;
  for (const key of entry.bitmaps.keys()) release(entry.bitmaps, key);
  // PDFDocumentProxy.destroy() delegates to the loading task. Do not destroy both.
  const owner = entry.loadingTask || entry.doc;
  Promise.resolve().then(() => owner.destroy()).catch(() => {});
}

export function cachedPdfRevision(vaultId, filePath) {
  const entry = pdfStore.get(makeKey(vaultId, filePath));
  if (!entry || entry.autosave?.conflict) return undefined;
  return entry.autosave?.revision ?? entry.revision;
}

export function getCachedPdf(vaultId, filePath, revision) {
  const key = makeKey(vaultId, filePath);
  if (!revision || revision !== cachedPdfRevision(vaultId, filePath)) {
    counts.misses++;
    evictPdfByKey(key);
    return null;
  }
  counts.hits++;
  const entry = pdfStore.get(key);
  pdfStore.delete(key);
  pdfStore.set(key, entry);
  return entry;
}

export function setCachedPdf(vaultId, filePath, data) {
  const key = makeKey(vaultId, filePath);
  const existing = pdfStore.get(key);
  if (existing?.doc === data.doc) return;
  evictPdfByKey(key);
  pdfStore.set(key, { ...data, bitmaps: new Map() });
  sourceBytes += data.sourceBytes;
  while (pdfStore.size > 1 && (pdfStore.size > MAX_CACHED_PDFS || sourceBytes > SOURCE_BUDGET))
    evictPdfByKey(pdfStore.keys().next().value);
}

export function releaseInactivePdf(vaultId, filePath) {
  const key = makeKey(vaultId, filePath);
  const entry = pdfStore.get(key);
  if (entry && (entry.sourceBytes > SOURCE_BUDGET || entry.autosave?.conflict))
    evictPdfByKey(key);
}

export function updateCachedPdfAnnotations(vaultId, filePath, pages) {
  const entry = pdfStore.get(makeKey(vaultId, filePath));
  if (entry) entry.annotations = pages;
}

// Bitmap identity includes the exact raster scale, density and PDF.js document.
// An obsolete render can never populate a replacement file's cache.
export function getCachedPageBitmap(vaultId, filePath, doc, pageNumber, zoom, dpr) {
  const entry = pdfStore.get(makeKey(vaultId, filePath));
  if (entry?.doc !== doc) return null;
  const key = bitmapKey(pageNumber, zoom, dpr);
  const bmp = entry.bitmaps.get(key);
  if (!bmp) {
    counts.bitmapMisses++;
    return null;
  }
  counts.bitmapHits++;
  entry.bitmaps.delete(key);
  entry.bitmaps.set(key, bmp);
  return bmp;
}

export function setCachedPageBitmap(vaultId, filePath, doc, pageNumber, zoom, dpr, sourceCanvas) {
  const entry = pdfStore.get(makeKey(vaultId, filePath));
  if (entry?.doc !== doc || !sourceCanvas?.width || !sourceCanvas.height) return;
  const key = bitmapKey(pageNumber, zoom, dpr);
  const size = bytes(sourceCanvas);
  if (size > BITMAP_BUDGET) return;
  release(entry.bitmaps, key);
  for (const pdf of pdfStore.values()) {
    if (bitmapBytes + size <= BITMAP_BUDGET) break;
    for (const old of pdf.bitmaps.keys()) {
      release(pdf.bitmaps, old);
      if (bitmapBytes + size <= BITMAP_BUDGET) break;
    }
  }
  const copy = document.createElement("canvas");
  copy.width = sourceCanvas.width;
  copy.height = sourceCanvas.height;
  const ctx = copy.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(sourceCanvas, 0, 0);
  entry.bitmaps.set(key, copy);
  bitmapBytes += size;
}

export function invalidatePdfCache(vaultId, filePath = null) {
  for (const key of pdfStore.keys()) {
    if (vaultId && !key.startsWith(vaultId + "::")) continue;
    if (filePath && key !== makeKey(vaultId, filePath) && !key.startsWith(makeKey(vaultId, filePath) + "/")) continue;
    evictPdfByKey(key);
  }
}
