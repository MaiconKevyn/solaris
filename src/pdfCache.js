// In-memory LRU cache for parsed PDF.js documents, page metrics,
// rendered page bitmaps, and annotations so switching tabs is instantaneous.

const MAX_CACHED_PDFS = 6;
const BITMAP_BUDGET = 48 * 1024 * 1024;
const bytes = (canvas) => canvas.width * canvas.height * 4;
function release(map, key) {
  const canvas = map.get(key);
  if (!canvas) return;
  canvas.width = canvas.height = 0;
  map.delete(key);
}
function trim() {
  let total = 0;
  for (const entry of pdfStore.values())
    for (const bmp of entry.bitmaps.values()) total += bytes(bmp);
  for (const entry of pdfStore.values())
    for (const [key, bmp] of entry.bitmaps) {
      if (total <= BITMAP_BUDGET) return;
      total -= bytes(bmp);
      release(entry.bitmaps, key);
    }
}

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
  for (const key of entry.bitmaps.keys()) release(entry.bitmaps, key);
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
  if (bytes(sourceCanvas) > BITMAP_BUDGET) return;
  const copy = document.createElement("canvas");
  copy.width = sourceCanvas.width;
  copy.height = sourceCanvas.height;
  const ctx = copy.getContext("2d");
  if (!ctx) return;
  ctx.drawImage(sourceCanvas, 0, 0);
  release(entry.bitmaps, bKey);
  entry.bitmaps.set(bKey, copy);
  trim();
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
