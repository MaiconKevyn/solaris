// In-memory LRU cache for parsed PDF.js documents, page metrics,
// rendered page bitmaps, and annotations so switching tabs is instantaneous.

const MAX_CACHED_PDFS = 6;
const MAX_BITMAPS_PER_PDF = 24;

// Map<key, { doc, loadingTask, metrics, annotations, bitmaps: Map<string, HTMLCanvasElement> }>
const pdfStore = new Map();

function makeKey(vaultId, filePath) {
  return `${vaultId}::${filePath}`;
}

function touch(key, entry) {
  pdfStore.delete(key);
  pdfStore.set(key, entry);
  while (pdfStore.size > MAX_CACHED_PDFS) {
    const oldestKey = pdfStore.keys().next().value;
    evictPdfByKey(oldestKey);
  }
}

function evictPdfByKey(key) {
  const entry = pdfStore.get(key);
  if (!entry) return;
  pdfStore.delete(key);
  entry.bitmaps?.clear();
  try {
    Promise.resolve(entry.doc?.destroy?.()).catch(() => {});
  } catch {
    // ignore
  }
  try {
    Promise.resolve(entry.loadingTask?.destroy?.()).catch(() => {});
  } catch {
    // ignore
  }
}

export function getCachedPdf(vaultId, filePath) {
  const key = makeKey(vaultId, filePath);
  const entry = pdfStore.get(key);
  if (!entry) return null;
  touch(key, entry);
  return entry;
}

export function setCachedPdf(vaultId, filePath, data) {
  const key = makeKey(vaultId, filePath);
  const existing = pdfStore.get(key);
  if (existing && existing.doc !== data.doc) {
    evictPdfByKey(key);
  }
  const entry = {
    doc: data.doc,
    loadingTask: data.loadingTask,
    metrics: data.metrics,
    annotations: data.annotations || {},
    autosave: data.autosave,
    bitmaps: existing?.doc === data.doc ? existing.bitmaps : new Map(),
  };
  touch(key, entry);
  return entry;
}

export function updateCachedPdfAnnotations(vaultId, filePath, pages) {
  const entry = pdfStore.get(makeKey(vaultId, filePath));
  if (entry) entry.annotations = pages;
}

export function getCachedPageBitmap(vaultId, filePath, pageNumber, zoom, dpr) {
  const entry = pdfStore.get(makeKey(vaultId, filePath));
  if (!entry) return null;
  const bKey = `${pageNumber}@${zoom.toFixed(2)}@${dpr.toFixed(2)}`;
  const bmp = entry.bitmaps.get(bKey);
  if (!bmp) return null;
  // Refresh LRU within bitmaps
  entry.bitmaps.delete(bKey);
  entry.bitmaps.set(bKey, bmp);
  return bmp;
}

export function setCachedPageBitmap(
  vaultId,
  filePath,
  pageNumber,
  zoom,
  dpr,
  sourceCanvas,
) {
  const entry = pdfStore.get(makeKey(vaultId, filePath));
  if (!entry || !sourceCanvas || !sourceCanvas.width || !sourceCanvas.height)
    return;
  const bKey = `${pageNumber}@${zoom.toFixed(2)}@${dpr.toFixed(2)}`;
  const copy = document.createElement("canvas");
  copy.width = sourceCanvas.width;
  copy.height = sourceCanvas.height;
  const ctx = copy.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(sourceCanvas, 0, 0);
  entry.bitmaps.delete(bKey);
  entry.bitmaps.set(bKey, copy);
  while (entry.bitmaps.size > MAX_BITMAPS_PER_PDF) {
    const oldest = entry.bitmaps.keys().next().value;
    entry.bitmaps.delete(oldest);
  }
}

export function invalidatePdfCache(vaultId, filePath = null) {
  if (!filePath) {
    for (const key of [...pdfStore.keys()]) {
      if (!vaultId || key.startsWith(`${vaultId}::`)) evictPdfByKey(key);
    }
    return;
  }
  evictPdfByKey(makeKey(vaultId, filePath));
}
