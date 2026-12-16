import { t } from "../desktop/i18n.mjs";

const MAX_UNSAVED_MS = 2000;
export function saveDelay(name, content) {
  if (typeof content === "function" || /\.(ipynb|sboard|excalidraw)$/i.test(name)) return 600;
  return content.length < 32 * 1024 ? 200 : 350;
}

// A lazy edit captures an immutable snapshot. Only a flush, export or explicit
// snapshot request needs its serialized representation.
export function documentSession(save, report, onConflict) {
  let doc, saved, timer, running, firstEdit;
  let generation = 0, written = 0, snapshot;

  function materialize() {
    if (snapshot) {
      const content = snapshot();
      doc.content = content;
      snapshot = null;
    }
    return doc?.content;
  }

  async function drain() {
    let historyFull = false;
    while (written !== generation) {
      const target = generation;
      const body = materialize();
      if (body !== saved) {
        const result = await save(doc.name, body, doc.revision);
        doc.name = result.name;
        doc.revision = result.revision;
        saved = body;
        historyFull ||= result.historyFull;
        if (result.conflict) onConflict(result.name);
      }
      written = target;
    }
    clearTimeout(timer);
    firstEdit = undefined;
    report(historyFull ? t("Salvo sem versão anterior · aumente a cota do histórico") : "Salvo no Mac");
  }

  function flush() {
    clearTimeout(timer);
    if (running) return running;
    if (written === generation) return Promise.resolve();
    running = drain().finally(() => { running = null; });
    return running;
  }

  return {
    open(next) {
      if (running || written !== generation) throw new Error(t("Alterações pendentes"));
      clearTimeout(timer);
      doc = next && { ...next };
      saved = doc?.content;
      snapshot = null;
      firstEdit = undefined;
    },
    relocate(name) {
      doc.name = name;
    },
    change(content) {
      if (!doc || (!snapshot && content === doc.content)) return;
      snapshot = typeof content === "function" ? content : null;
      if (!snapshot) doc.content = content;
      generation++;
      report("Alterações pendentes");
      const now = Date.now();
      firstEdit ??= now;
      clearTimeout(timer);
      const delay = Math.min(saveDelay(doc.name, content), firstEdit + MAX_UNSAVED_MS - now);
      timer = setTimeout(() => flush().catch((error) => {
        firstEdit = undefined;
        report(t("Falha ao salvar: ") + error.message);
      }), Math.max(0, delay));
    },
    flush,
    materialize,
    dirty: () => written !== generation,
    current: () => doc,
  };
}
