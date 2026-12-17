const STORAGE_KEY = "solaris:view-state:v1";
const MAX_ENTRIES_PER_VAULT = 400;

let cache = null;
let flushTimer = null;
let dirty = false;
let source = null;
// Only pending fields belong to this renderer. Never replace another window's
// scroll position or style when committing an unrelated delayed zoom.
const changes = new Map();
function rebase(raw) {
  if (raw === source) return;
  const next = JSON.parse(raw || "{}");
  if (!next || typeof next !== "object" || Array.isArray(next)) return;
  for (const [vault, files] of changes) {
    const bucket = next[vault] ||= {};
    for (const [file, patch] of files) {
      bucket[file] = { ...bucket[file], ...patch };
    }
  }
  cache = next;
  source = raw;
}

function readAll() {
  if (cache) return cache;
  try {
    source = localStorage.getItem(STORAGE_KEY);
    const parsed = JSON.parse(source || "{}");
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
    if (changes.size) rebase(localStorage.getItem(STORAGE_KEY));
    const encoded = JSON.stringify(cache);
    localStorage.setItem(STORAGE_KEY, encoded);
    source = encoded;
    changes.clear();
  } catch {
    dirty = true;
    if (typeof window !== "undefined")
      window.dispatchEvent(new Event("solaris:view-write-error"));
    return false;
  }
  return true;
}

function scheduleFlush() {
  dirty = true;
  if (flushTimer) return;
  flushTimer = setTimeout(flushViewState, 250);
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", event => {
    if (event.key !== STORAGE_KEY || !cache) return;
    try { rebase(localStorage.getItem(STORAGE_KEY)); } catch { /* Keep valid local hints. */ }
  });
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
  const previous = bucket[filePath];
  bucket[filePath] = {
    ...(bucket[filePath] || {}),
    ...patch,
    updatedAt: Date.now(),
  };

  let files = changes.get(vaultName);
  if (!files) changes.set(vaultName, files = new Map());
  const pending = files.get(filePath);
  files.set(filePath, { ...pending, ...patch, updatedAt: bucket[filePath].updatedAt });

  // Saved annotation strokes and presentations are authored content, not disposable scroll hints.
  const keys = Object.keys(bucket).filter((key) => {
    const studio = bucket[key]?.notebook;
    return !studio?.marks?.length && !studio?.routes?.length;
  });
  if (keys.length > MAX_ENTRIES_PER_VAULT) {
    keys
      .sort((a, b) => (bucket[a]?.updatedAt || 0) - (bucket[b]?.updatedAt || 0))
      .slice(0, keys.length - MAX_ENTRIES_PER_VAULT)
      .forEach((k) => delete bucket[k]);
  }
  dirty = true;
  if (!immediate) scheduleFlush();
  else if (flushViewState() === false) {
    if (pending) files.set(filePath,pending);
    else files.delete(filePath);
    const current = cache[vaultName];
    if (previous) current[filePath] = previous;
    else delete current[filePath];
    return false;
  }
  return true;
}

export function renameViewState(vaultName, oldPath, newPath) {
  if (!vaultName || !oldPath || !newPath || oldPath === newPath) return;
  // A structural mutation must follow any queued patches for the old paths.
  if (changes.size) {
    flushViewState();
    changes.clear();
  }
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
  if (changed) {
    dirty = true;
    flushViewState();
  }
}

export function deleteViewState(vaultName, targetPath) {
  if (!vaultName || !targetPath) return;
  // A structural mutation must follow any queued patches for the old paths.
  if (changes.size) {
    flushViewState();
    changes.clear();
  }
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
  if (changed) {
    dirty = true;
    flushViewState();
  }
}

// Legacy profiles stored view hints by folder name. An explicit association
// avoids silently sharing positions between unrelated folders called "Notes".
export function hasLegacyState(name) {
  return Object.hasOwn(readAll(), name) && !/^[a-f0-9]{64}$/.test(name);
}

export function importLegacyState(name, key, paths) {
  // A structural mutation must follow any queued patches for the old paths.
  if (changes.size) {
    flushViewState();
    changes.clear();
  }
  const all = readAll();
  if (!hasLegacyState(name)) return;
  const bucket = (all[key] ||= {});
  for (const [file, state] of Object.entries(all[name])) {
    if (!paths.has(file) || !state || typeof state !== "object") continue;
    // Never transfer permission to run HTML or write PDFs.
    const { allowScripts, pdfEditMode, ...view } = state;
    bucket[file] = { ...view, ...bucket[file] };
  }
  delete all[name];
  dirty = true;
  flushViewState();
}

export function readSession(key) {
  try {
    const data = JSON.parse(localStorage.getItem("solaris:session:" + key));
    if (data?.enabled === false) return { enabled: false };
    if (Array.isArray(data?.tabs) && Array.isArray(data?.collapsed))
      return data;
  } catch {}
  return {};
}

export function writeSession(key, enabled, tabs, active, collapsed, lastByBook, split) {
  try {
    localStorage.setItem(
      "solaris:session:" + key,
      JSON.stringify(
        enabled
          ? { enabled, tabs, active, collapsed: [...collapsed], lastByBook, split }
          : { enabled },
      ),
    );
  } catch {}
}
