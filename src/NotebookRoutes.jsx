import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Plus,
  Play,
  Trash2,
  X,
  Code2,
  ChartColumn,
  FileText,
  Check,
} from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { Panel } from "./NotebookDesign";
import { stepContent, makeStep, reorder } from "./notebookStudio.mjs";

export default function NotebookRoutes({ items, automatic, active, routes, save, close, present }) {
  const [list, set] = useState(routes),
    [current, choose] = useState(active?.id || "");
  const [filter, search] = useState(""),
    [confirm, ask] = useState(false),
    [index, select] = useState(0);
  const route = list.find((r) => r.id === current) || { name: t("Automático"), steps: automatic };
  const { steps } = route;
  const byId = new Map(items.map((item) => [item.cell.id, item]));
  const content = steps.map((s) => stepContent(byId.get(s.cell), s));
  const valid = content.some(Boolean);
  const canSave = list.every((item) => item.name.trim() && item.steps.length);
  const step = steps[index],
    selected = content[index];
  function open(id) {
    choose(id);
    select(0);
    ask(false);
  }
  function patch(change) {
    set(list.map((r) => (r.id === current ? { ...r, ...change } : r)));
  }
  function edit(change) {
    patch({ steps: steps.map((s, i) => (i === index ? { ...s, ...change } : s)) });
  }
  function create(copy) {
    const id = crypto.randomUUID();
    set([
      ...list,
      {
        id,
        name: copy ? t("Cópia de {0}", route.name) : t("Roteiro {0}", list.length + 1),
        steps: copy ? steps : [],
      },
    ]);
    open(id);
  }
  function finish(start) {
    if (!save({ routes: list, route: current })) return;
    if (start) present(steps);
    else close();
  }
  function shift(offset) {
    patch({ steps: reorder(steps, index, offset) });
    select(index + offset);
  }
  return (
    <Panel title={t("Roteiros")} className="nb-routes" close={close}>
      <div className="nb-route-bar">
        <select
          aria-label={t("Roteiro ativo")}
          value={current}
          onChange={(e) => open(e.target.value)}
        >
          <option value="">{t("Automático")}</option>
          {list.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name || "…"}
            </option>
          ))}
        </select>
        <button onClick={() => create(false)}>
          <Plus size={15} />
          {t("Novo roteiro")}
        </button>
        <button onClick={() => create(true)}>
          <Copy size={15} />
          {t("Duplicar")}
        </button>
        {current && (
          <button
            className="nb-danger"
            onClick={() => {
              if (confirm) {
                set(list.filter((r) => r.id !== current));
                open("");
              } else ask(true);
            }}
          >
            <Trash2 size={15} />
            {confirm ? t("Confirmar exclusão") : t("Excluir")}
          </button>
        )}
      </div>
      <div className="nb-columns">
        {current && (
          <section>
            <input
              type="search"
              placeholder={t("Buscar células")}
              aria-label={t("Buscar células")}
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
            <div className="nb-list">
              {items
                .filter((item) => item.source.toLowerCase().includes(filter.toLowerCase()))
                .map((item) => {
                  const Icon = item.images.length ? ChartColumn : item.code ? Code2 : FileText;
                  return (
                    <button
                      key={item.cell.id}
                      title={item.title}
                      aria-label={t("Incluir célula {0}", item.index + 1)}
                      onClick={() => {
                        patch({ steps: [...steps, makeStep(item)] });
                        select(steps.length);
                      }}
                    >
                      <Icon size={16} />
                      <span>
                        <small>
                          {t("Célula {0}", item.index + 1)} ·{" "}
                          {item.images.length
                            ? t("Gráfico")
                            : item.code
                              ? "Python"
                              : item.cell.cell_type}
                        </small>
                        {item.title || "…"}
                      </span>
                      <Plus size={14} />
                    </button>
                  );
                })}
            </div>
          </section>
        )}
        <section>
          {current ? (
            <input
              aria-label={t("Nome do roteiro")}
              maxLength={80}
              value={route.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
          ) : (
            <b>{t("Sequência automática")}</b>
          )}
          <div className="nb-list">
            {!steps.length && (
              <p>{t("Selecione células à esquerda para montar a apresentação.")}</p>
            )}
            {steps.map((s, i) => {
              const item = content[i];
              return (
                <button key={i} aria-pressed={index === i} onClick={() => select(i)}>
                  <em>{String(i + 1).padStart(2, "0")}</em>
                  <span>
                    <small>{item?.chapter ? t("Capítulo") + " " + item.chapter.label : item ? t("Célula {0}", item.index + 1) : t("Célula removida.")}</small>
                    {s.title || (item?.code ? item.heading : "") || item?.title || "…"}
                  </span>
                </button>
              );
            })}
          </div>
          {current && step && (
            <div className="nb-order">
              <button
                aria-label={t("Mover etapa para cima")}
                title={t("Mover etapa para cima")}
                disabled={!index}
                onClick={() => shift(-1)}
              >
                <ArrowUp size={16} />
              </button>
              <button
                aria-label={t("Mover etapa para baixo")}
                title={t("Mover etapa para baixo")}
                disabled={index === steps.length - 1}
                onClick={() => shift(1)}
              >
                <ArrowDown size={16} />
              </button>
              <button
                onClick={() => {
                  patch({ steps: steps.filter((_, i) => i !== index) });
                  select(Math.max(0, index - 1));
                }}
              >
                <X size={15} />
                {t("Remover etapa")}
              </button>
            </div>
          )}
        </section>
        <section className="nb-options">
          {selected && (
            <>
              <b>{t("Etapa {0} de {1}", index + 1, steps.length)}</b>
              {selected.standalone ? (
                <img alt={selected.standalone.alt} src={selected.standalone.url} />
              ) : selected.images.length ? (
                <img
                  alt={t("Gráfico do notebook")}
                  src={
                    (
                      selected.images.find((img) => img.position === step.plot) ||
                      selected.images[0]
                    ).url
                  }
                />
              ) : (
                <p>{selected.source.slice(0, 200)}</p>
              )}
              {current ? (
                <>
                  <label>
                    {t("Título da etapa")}
                    <input
                      maxLength={130}
                      placeholder={(selected.code ? selected.heading : "") || selected.title}
                      value={step.title || ""}
                      onChange={(e) => edit({ title: e.target.value })}
                    />
                  </label>
                  {selected.images.length > 0 && (
                    <select
                      aria-label={t("Conteúdo da etapa")}
                      value={step.plot ?? ""}
                      onChange={(e) =>
                        edit({ plot: e.target.value === "" ? undefined : +e.target.value })
                      }
                    >
                      <option value="">{t("Todas as saídas")}</option>
                      {selected.images.map((img, n) => (
                        <option key={img.position} value={img.position}>
                          {t("Gráfico {0}", n + 1)}
                        </option>
                      ))}
                    </select>
                  )}
                  {selected.code && (
                    <label>
                      <input
                        type="checkbox"
                        checked={!!step.code}
                        disabled={!selected.cell.outputs.length}
                        onChange={(e) => edit({ code: e.target.checked })}
                      />{" "}
                      {t("Exibir código")}
                    </label>
                  )}
                  <label>
                    {t("Notas do apresentador")}
                    <textarea
                      rows={4}
                      maxLength={4000}
                      value={step.notes || ""}
                      onChange={(e) => edit({ notes: e.target.value })}
                    />
                  </label>
                </>
              ) : (
                <p>{t("Duplique para editar a sequência e adicionar notas.")}</p>
              )}
            </>
          )}
        </section>
      </div>
      <div className="nb-foot">
        {!canSave && <small>{t("Dê um nome e inclua ao menos uma célula em cada roteiro.")}</small>}
        <button disabled={!canSave} onClick={() => finish(false)}>
          <Check size={15} />
          {t("Salvar")}
        </button>
        <button className="nb-primary" disabled={!canSave || !valid} onClick={() => finish(true)}>
          <Play size={15} />
          {t("Salvar e apresentar")}
        </button>
      </div>
    </Panel>
  );
}
