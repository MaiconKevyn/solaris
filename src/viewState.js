const STORAGE_KEY = "solaris:view-state:v1";
const MAX_ENTRIES_PER_VAULT = 400;

let cache = null;
let flushTimer = null;
let dirty = false;

function readAll() {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    cache = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    cache = {};
  }
  return cache;
}

export function flushViewState() {
  if (!cache || !dirty) return;
  clearTimeout(flushTimer);
  flushTimer = null;
  dirty = false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // ignore quota errors
  }
}

function scheduleFlush() {
  dirty = true;
  if (flushTimer) return;
  flushTimer = setTimeout(flushViewState, 250);
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", flushViewState);
  window.addEventListener("pagehide", flushViewState);
}

export function getViewState(vaultName, filePath) {
  if (!vaultName || !filePath) return null;
  const all = readAll();
  const entry = all[vaultName]?.[filePath];
  return entry ? { ...entry } : null;
}

export function patchViewState(vaultName, filePath, patch, immediate = false) {
  if (!vaultName || !filePath || !patch || typeof patch !== "object") return;
  const all = readAll();
  if (!all[vaultName] || typeof all[vaultName] !== "object") {
    all[vaultName] = {};
  }
  const bucket = all[vaultName];
  bucket[filePath] = {
    ...(bucket[filePath] || {}),
    ...patch,
    updatedAt: Date.now(),
  };

  const keys = Object.keys(bucket);
  if (keys.length > MAX_ENTRIES_PER_VAULT) {
    keys
      .sort((a, b) => (bucket[a]?.updatedAt || 0) - (bucket[b]?.updatedAt || 0))
      .slice(0, keys.length - MAX_ENTRIES_PER_VAULT)
      .forEach((k) => delete bucket[k]);
  }
  if (immediate) flushViewState();
  else scheduleFlush();
}

export function renameViewState(vaultName, oldPath, newPath) {
  if (!vaultName || !oldPath || !newPath || oldPath === newPath) return;
  const all = readAll();
  const bucket = all[vaultName];
  if (!bucket) return;
  const oldPrefix = oldPath + "/";
  let changed = false;
  for (const key of Object.keys(bucket)) {
    if (key === oldPath) {
      bucket[newPath] = bucket[key];
      delete bucket[key];
      changed = true;
    } else if (key.startsWith(oldPrefix)) {
      const remapped = newPath + "/" + key.slice(oldPrefix.length);
      bucket[remapped] = bucket[key];
      delete bucket[key];
      changed = true;
    }
  }
  if (changed) flushViewState();
}

export function deleteViewState(vaultName, targetPath) {
  if (!vaultName || !targetPath) return;
  const all = readAll();
  const bucket = all[vaultName];
  if (!bucket) return;
  const prefix = targetPath + "/";
  let changed = false;
  for (const key of Object.keys(bucket)) {
    if (key === targetPath || key.startsWith(prefix)) {
      delete bucket[key];
      changed = true;
    }
  }
  if (changed) flushViewState();
}
