import { t } from "../desktop/i18n.mjs";
// Keep the write queue independent of React render timing. Navigation awaits flush().
export function documentSession(save, report, onConflict) {
  let doc = null;
  let saved = null;
  let timer;
  let pending = Promise.resolve();
  async function write() {
    while (doc && doc.content !== saved) {
      const body = doc.content;
      const result = await save(doc.name, body, doc.revision);
      doc.name = result.name;
      doc.revision = result.revision;
      saved = body;
      if (result.conflict) onConflict(result.name);
    }
    report("Salvo no Mac");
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
