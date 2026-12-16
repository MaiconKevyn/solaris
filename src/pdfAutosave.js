// Keep queued writes alive even after their PDF tab closes.
const pending = new Set();

export function flushPdfAutosaves() {
  return Promise.all([...pending].map((save) => save.flush()));
}

export function createPdfAutosave(name, revision, write) {
  const original = name;
  const listeners = new Set();
  let state = "Salvo";
  let nextPages = null;
  let timer = null;
  let running = null;

  function report(status) {
    state = status;
    for (const listener of listeners) listener(state);
  }

  const save = {
    schedule(pages) {
      nextPages = pages;
      pending.add(save);
      report("Salvando anotações…");
      clearTimeout(timer);
      timer = setTimeout(() => save.flush().catch(() => {}), 320);
    },
    flush() {
      clearTimeout(timer);
      if (running) return running;
      if (!nextPages) return Promise.resolve();
      running = (async () => {
        while (nextPages) {
          const snapshot = nextPages;
          const result = await write(name, revision, snapshot);
          name = result.name;
          revision = result.revision;
          if (nextPages === snapshot) nextPages = null;
        }
        report(name === original ? "Anotações salvas no PDF original" : { conflict: name });
      })().catch((error) => {
        report({ error: error.message });
        throw error;
      }).finally(() => {
        running = null;
        if (!nextPages) pending.delete(save);
      });
      return running;
    },
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => listeners.delete(listener);
    },
    get revision() {
      return revision;
    },
    get conflict() {
      return name !== original;
    },
  };
  return save;
}
