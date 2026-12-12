import { t } from "../desktop/i18n.mjs";
// Keep the write queue independent of React render timing. Navigation awaits flush().
export function documentSession(save, report, onConflict) {
  let doc = null;
  let saved = null;
  let timer;
  let pending = Promise.resolve();
  async function write() {
    let historyFull = false;
    while (doc && doc.content !== saved) {
      const body = doc.content;
      const result = await save(doc.name, body, doc.revision);
      doc.name = result.name;
      doc.revision = result.revision;
      saved = body;
      historyFull ||= result.historyFull;
      if (result.conflict) onConflict(result.name);
    }
    report(historyFull ? t("Salvo sem versão anterior · aumente a cota do histórico") : "Salvo no Mac");
  }
  function flush() {
    clearTimeout(timer);
    pending = pending.catch(() => {}).then(write);
    return pending;
  }
  return {
    open(next) {
      doc = next && { ...next };
      saved = doc?.content;
    },
    relocate(name) {
      doc.name = name;
    },
    change(content) {
      if (!doc || content === doc.content) return;
      doc.content = content;
      report("Alterações pendentes");
      clearTimeout(timer);
      timer = setTimeout(
        () =>
          flush().catch((error) => report(t("Falha ao salvar: ") + error.message)),
        450,
      );
    },
    flush,
    current: () => doc,
  };
}
