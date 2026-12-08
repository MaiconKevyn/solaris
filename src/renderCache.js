// Lightweight in-memory LRU caches for Mermaid SVGs, Excalidraw SVGs,
// and recently opened text documents so tab switches feel instant.

function createLru(maxSize) {
  const map = new Map();
  return {
    get(key) {
      if (!map.has(key)) return undefined;
      const val = map.get(key);
      map.delete(key);
      map.set(key, val);
      return val;
    },
    set(key, val) {
      map.delete(key);
      map.set(key, val);
      while (map.size > maxSize) {
        map.delete(map.keys().next().value);
      }
    },
    delete(key) {
      map.delete(key);
    },
    clearPrefix(prefix) {
      for (const k of [...map.keys()]) {
        if (k.startsWith(prefix)) map.delete(k);
      }
    },
    clear() {
      map.clear();
    },
  };
}

export const mermaidSvgCache = createLru(80);
export const excalidrawSvgCache = createLru(60);
export const docReadCache = createLru(40);
