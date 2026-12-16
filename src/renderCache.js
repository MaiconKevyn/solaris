// Approximate retained UTF-16 storage. Limits apply to recomputable data only.
const MiB = 1024 * 1024;
const textBytes = (key, value) => 2 * (key.length + value.length);

export function createLru(maxSize, budget, weigh = textBytes) {
  const map = new Map();
  let bytes = 0, hits = 0, misses = 0, evictions = 0;
  function remove(key) {
    const item = map.get(key);
    if (!item) return;
    bytes -= item.bytes;
    map.delete(key);
  }
  return {
    get(key) {
      const item = map.get(key);
      if (!item) {
        misses++;
        return;
      }
      hits++;
      map.delete(key);
      map.set(key, item);
      return item.value;
    },
    set(key, value) {
      remove(key);
      const size = weigh(key, value);
      if (!Number.isFinite(size) || size < 0 || size > budget) return;
      map.set(key, { value, bytes: size });
      bytes += size;
      while (map.size > maxSize || bytes > budget) {
        remove(map.keys().next().value);
        evictions++;
      }
    },
    delete: remove,
    clearPrefix(prefix) {
      for (const key of map.keys()) if (key.startsWith(prefix)) remove(key);
    },
    clear() {
      map.clear();
      bytes = 0;
    },
    stats: () => ({ size: map.size, bytes, hits, misses, evictions }),
  };
}

export const mermaidSvgCache = createLru(80, 12 * MiB);
export const excalidrawSvgCache = createLru(60, 16 * MiB);
export const docReadCache = createLru(40, 32 * MiB,
  (key, doc) => 2 * (key.length + (doc.content?.length || 0)));
