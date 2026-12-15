import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Eraser,
  FileText,
  FlaskConical,
  LoaderCircle,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Square,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { newCell, parseNotebook, sourceText } from "../desktop/notebook.mjs";
import { t } from "../desktop/i18n.mjs";
import LaserOverlay, { LaserToolIcon } from "./LaserOverlay";
import PythonEditor from "./PythonEditor";
import { NotebookOutput } from "./NotebookOutput";
import Preview from "./Preview";
import ZoomControls from "./ZoomControls";
import { useDocumentWheelZoom } from "./documentWheelZoom";
import "./notebook.css";

const api = window.solaris;
function Tool({ icon: Icon, label, text, ...props }) {
  return (
    <button type="button" title={label} aria-label={label} {...props}>
      <Icon size={15} />
      {text && <span>{text}</span>}
    </button>
  );
}

function focusCell(id) {
  requestAnimationFrame(() => {
    const cell = document.getElementById("cell-" + id);
    (cell?.querySelector(".cm-content,textarea") || cell)?.focus({ preventScroll: true });
    cell?.scrollIntoView({ block: "nearest" });
  });
}

function cleared(cell) {
  return cell.cell_type === "code" ? { ...cell, execution_count: null, outputs: [] } : cell;
}

export default function Notebook(props) {
  const {
    initial,
    file,
    vault,
    change,
    executing,
    busy,
    hit,
    dark,
    boards,
    pin,
    notify,
    entries,
    navigate,
    onMissing,
    example,
    layout,
    zoom,
    onStep,
    onReset,
  } = props;
  const [book, setBook] = useState(() => parseNotebook(initial));
  const [selected, select] = useState(book?.cells[0]?.id);
  const [editing, edit] = useState(null);
  const [running, setRunning] = useState(null);
  const [phase, setPhase] = useState("");
  const [progress, setProgress] = useState("");
  const [dirty, setDirty] = useState(new Set());
  const [env, setEnv] = useState({});
  const [laser, setLaser] = useState(false);
  const [settings, showSettings] = useState(false);
  const [error, warn] = useState("");
  const [removed, setRemoved] = useState(null);
  const scroll = useRef(null),
    session = useRef(null),
    cancel = useRef(false);
  const model = useRef(book);
  useDocumentWheelZoom(scroll, onStep);
  useEffect(() => {
    if (!scroll.current) return;
    function shortcut(event) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        event.target.isContentEditable ||
        event.target.closest?.("input, textarea, select, dialog, [role=dialog]")
      )
        return;
      if (event.key.toLowerCase() === "l") {
        event.preventDefault();
        setLaser((active) => !active);
      } else if (event.key === "Escape") setLaser(false);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(
    () =>
      api.onPythonProgress((id, text) => {
        if (id === file) setPhase(text);
        else if (id === session.current) setProgress(text);
      }),
    [file],
  );
  useEffect(() => {
    let live = true;
    session.current = null;
    api
      .pythonInfo(vault, file)
      .then((info) => {
        if (live) setEnv(info);
      })
      .catch((e) => warn(e.message));
    return () => {
      live = false;
    };
  }, [vault, file]);
  useEffect(() => {
    if (!hit || !model.current) return;
    let line = hit.line;
    for (const cell of model.current.cells) {
      line -= sourceText(cell.source).split("\n").length;
      if (line <= 0) {
        select(cell.id);
        document.getElementById("cell-" + cell.id)?.scrollIntoView({ block: "center" });
        break;
      }
    }
  }, [hit]);

  if (!book)
    return (
      <div className="empty" role="alert">
        {t("Notebook inválido ou incompatível.")}
      </div>
    );
  const { cells } = book;
  const index = cells.findIndex((c) => c.id === selected);
  const language = book.metadata.kernelspec?.language || book.metadata.language_info?.name;
  const python = !language || /^python[0-9.]*$/i.test(language);
  const locked = busy || Boolean(running);
  const blank =
    cells.length === 0 ||
    (cells.length === 1 && !sourceText(cells[0].source) && !cells[0].outputs?.length);
  function save(next) {
    const result = { ...model.current, cells: next };
    model.current = result;
    setBook(result);
    change(JSON.stringify(result, null, 1) + "\n");
  }
  function patch(id, fields) {
    save(model.current.cells.map((c) => (c.id === id ? { ...c, ...fields } : c)));
  }
  function insert(cell, position = index + 1) {
    const next = cells.slice();
    next.splice(position, 0, cell);
    save(next);
    select(cell.id);
    edit(cell.cell_type === "markdown" ? cell.id : null);
    focusCell(cell.id);
  }
  function move(i, offset) {
    const next = cells.slice();
    next.splice(i + offset, 0, ...next.splice(i, 1));
    save(next);
    select(cells[i].id);
    focusCell(cells[i].id);
  }
  function remove(i) {
    const next = cells.filter((_, j) => i !== j);
    setRemoved({ cell: cells[i], position: i });
    save(next);
    select((next[i] || next.at(-1))?.id);
  }
  function advance(id) {
    const list = model.current.cells;
    const next = list[list.findIndex((c) => c.id === id) + 1];
    if (next) {
      select(next.id);
      focusCell(next.id);
    } else {
      const cell = newCell();
      save([...list, cell]);
      select(cell.id);
      focusCell(cell.id);
    }
  }
  async function run(list, forward = false, restart = false) {
    if (locked || executing.current || !python) return;
    executing.current = true;
    cancel.current = false;
    warn("");
    showSettings(false);
    setPhase(t("Verificando ambiente…"));
    setRunning(true);
    try {
      const sources = model.current.cells
        .filter((cell) => cell.cell_type === "code")
        .map((cell) => sourceText(cell.source));
      const kernel = await api.startPython(vault, file, restart, sources);
      if (!kernel) return;
      session.current = kernel.id;
      setEnv(kernel);
      for (const cell of list) {
        if (cancel.current) break;
        setProgress("");
        setRunning(cell.id);
        select(cell.id);
        const source = sourceText(cell.source);
        if (!source.trim()) {
          patch(cell.id, cleared(cell));
          continue;
        }
        const { failed, ...result } = await api.runPython(vault, file, kernel.id, source);
        patch(cell.id, result);
        setDirty((previous) => {
          const next = new Set(previous);
          next.delete(cell.id);
          return next;
        });
        if (failed) {
          requestAnimationFrame(() =>
            document
              .querySelector(".nb-cell.active .nb-error")
              ?.scrollIntoView({ block: "nearest" }),
          );
          return;
        }
      }
      if (forward && !cancel.current) advance(list[0].id);
      else if (list.length === 1 && !cancel.current) focusCell(list[0].id);
    } catch (e) {
      if (!cancel.current) {
        warn(e.message.replace(/^Error invoking remote method .*?: Error: /, ""));
        showSettings(true);
      }
      setEnv((old) => ({ ...old, version: null }));
    } finally {
      executing.current = false;
      setRunning(null);
    }
  }
  async function stop(force = false) {
    cancel.current = true;
    try {
      if (force || running === true) {
        await api.stopPython(vault, file);
        setEnv((old) => ({ ...old, version: null }));
      } else await api.interruptPython(vault, file, session.current);
    } catch (e) {
      warn(e.message);
    }
  }
  async function choose(reset) {
    try {
      const info = await api.choosePython(vault, reset);
      if (info) {
        setEnv(info);
        warn("");
        showSettings(false);
      }
    } catch (e) {
      warn(e.message);
    }
  }
  const executable = cells.filter((c) => c.cell_type === "code" && sourceText(c.source).trim());
  return (
    <div className="notebook">
      <div className="nb-bar">
        <Tool
          icon={Plus}
          label={t("Adicionar código")}
          text={t("Código")}
          disabled={locked}
          onClick={() => insert(newCell())}
        />
        <Tool
          icon={Plus}
          label={t("Adicionar Markdown")}
          text="Markdown"
          disabled={locked}
          onClick={() => insert(newCell("markdown"))}
        />
        <i />
        <Tool
          icon={Play}
          label={t("Executar tudo")}
          text={t("Executar tudo")}
          disabled={locked || !python || !executable.length}
          onClick={() => run(executable)}
        />
        <Tool icon={Square} label={t("Interromper")} disabled={!running} onClick={() => stop()} />
        <Tool
          icon={RotateCcw}
          label={t("Reiniciar kernel")}
          disabled={locked || !env.version}
          onClick={() => run([], false, true)}
        />
        <Tool
          icon={Eraser}
          label={t("Limpar saídas")}
          disabled={locked || !cells.some((c) => c.outputs?.length)}
          onClick={() => save(cells.map(cleared))}
        />
        <i />
        <Tool
          icon={LaserToolIcon}
          className="laser-tool-btn"
          label={t("Laser")}
          text={t("Laser")}
          title={t("Laser vermelho · Arraste para apontar (L) · Esc para sair")}
          aria-pressed={laser}
          aria-keyshortcuts="L"
          onClick={() => setLaser((active) => !active)}
        />
        <div className="nb-space" />
        <button
          className="nb-kernel"
          title={env.standard && !env.version ? t("Ambiente automático") : env.python}
          aria-label={t("Ambiente Python")}
          aria-expanded={settings}
          onClick={() => showSettings(!settings)}
        >
          {running ? (
            <LoaderCircle size={15} className="nb-spin" />
          ) : (
            <span className={env.version ? "nb-ready" : ""} />
          )}
          {running === true ? phase : "Python" + (env.version ? " " + env.version : "")}
          <ChevronDown size={13} />
        </button>
        <ZoomControls {...{ zoom, onStep, onReset }} />
      </div>
      {settings && (
        <div className="nb-settings">
          <strong>
            <Terminal size={15} /> {t("Ambiente Python")}
          </strong>
          <span>
            {env.standard
              ? t(
                  "Ambiente automático. Ao executar, o Solaris verifica as dependências do projeto e instala os pacotes necessários em um ambiente isolado.",
                )
              : t(
                  "Use um ambiente com ipykernel e jupyter-client. Trocar o Python encerra todas as sessões.",
                )}
          </span>
          {(!env.standard || env.version) && <code>{env.python}</code>}
          {env.cwd && (
            <span>
              {t("Pasta de execução")} · <code>{env.cwd}</code>
            </span>
          )}
          {env.specs && <code>{env.specs.join(", ")}</code>}
          <div>
            <button disabled={locked} onClick={() => choose(false)}>
              {t("Selecionar executável Python")}
            </button>
            {!env.standard && (
              <button disabled={locked} onClick={() => choose(true)}>
                {t("Usar ambiente automático")}
              </button>
            )}
            {(env.version || running) && (
              <button onClick={() => stop(true)}>{t("Encerrar kernel")}</button>
            )}
          </div>
        </div>
      )}
      {!python && (
        <div className="nb-message">{t("Este kernel não é Python. Execução desativada.")}</div>
      )}
      {error && (
        <div role="alert" className="nb-message nb-error">
          {error}
          <Tool icon={X} label={t("Fechar")} onClick={() => warn("")} />
        </div>
      )}
      {removed && (
        <div className="nb-message">
          {t("Célula removida.")}
          <button
            disabled={locked}
            onClick={() => {
              insert(removed.cell, removed.position);
              setRemoved(null);
            }}
          >
            {t("Desfazer")}
          </button>
          <Tool icon={X} label={t("Fechar")} onClick={() => setRemoved(null)} />
        </div>
      )}
      <div className="nb-scroll" ref={scroll}>
        {laser && (
          <div className="nb-laser">
            <LaserOverlay active label={t("Ponteiro laser do notebook")} />
          </div>
        )}
        <div className="nb-sheet" data-layout={layout} style={{ zoom }}>
          {cells.map((cell, i) => {
            const { id, cell_type: type } = cell;
            const code = type === "code",
              markdown = type === "markdown";
            const active = id === selected;
            const source = sourceText(cell.source);
            const preview = markdown && editing !== id && source.length > 0;
            const toggle = () => {
              if (locked) return;
              edit(preview ? id : null);
              select(id);
              if (preview) focusCell(id);
            };
            return (
              <section
                key={id}
                id={"cell-" + id}
                tabIndex={-1}
                className={"nb-cell nb-" + type + (active ? " active" : "")}
                onMouseDown={() => select(id)}
                onFocus={() => select(id)}
                onKeyDown={(e) => {
                  if (locked || e.defaultPrevented || e.key !== "Enter") return;
                  if (e.shiftKey || e.metaKey || e.ctrlKey) {
                    e.preventDefault();
                    if (code) run([cell], e.shiftKey);
                    else {
                      edit(null);
                      if (e.shiftKey) advance(id);
                    }
                  } else if (e.target === e.currentTarget && preview) toggle();
                }}
              >
                <div className="nb-gutter">
                  {code ? (
                    <>
                      <Tool
                        icon={running === id ? LoaderCircle : Play}
                        className={running === id ? "nb-spin" : ""}
                        label={t("Executar célula {0}", i + 1)}
                        disabled={locked || !python}
                        onClick={() => run([cell])}
                      />
                      <small>[{running === id ? "*" : (cell.execution_count ?? " ")}]</small>
                    </>
                  ) : markdown ? (
                    <Tool
                      icon={preview ? Pencil : Check}
                      disabled={locked}
                      label={preview ? t("Editar Markdown") : t("Visualizar Markdown")}
                      onClick={toggle}
                    />
                  ) : (
                    <FileText size={15} />
                  )}
                </div>
                <div className="nb-main">
                  {code ? (
                    <PythonEditor
                      source={source}
                      dark={dark}
                      disabled={locked}
                      onChange={(value) => {
                        if (cell.outputs.length) setDirty((prev) => new Set(prev).add(id));
                        patch(id, { source: value });
                      }}
                      onRun={(forward) => run([cell], forward)}
                    />
                  ) : preview ? (
                    <div onDoubleClick={toggle}>
                      <Preview
                        text={source}
                        {...{ dark, file, vault, entries, navigate, notify, onMissing }}
                      />
                    </div>
                  ) : (
                    <textarea
                      className="nb-text"
                      aria-label={markdown ? "Markdown" : "Raw"}
                      placeholder={markdown ? "Markdown" : "Raw"}
                      readOnly={locked}
                      value={source}
                      onChange={(e) => patch(id, { source: e.target.value })}
                    />
                  )}
                  <div className="nb-tools">
                    {!cell.attachments && (markdown || code) && (
                      <Tool
                        icon={code ? FileText : Code2}
                        label={code ? t("Converter em Markdown") : t("Converter em código")}
                        disabled={locked || !!cell.outputs?.length}
                        onClick={() => {
                          const converted = {
                            ...newCell(code ? "markdown" : "code"),
                            id,
                            source,
                            metadata: cell.metadata,
                          };
                          save(cells.map((c) => (c === cell ? converted : c)));
                          edit(code ? id : null);
                          focusCell(id);
                        }}
                      />
                    )}
                    <Tool
                      icon={ArrowUp}
                      label={t("Mover célula para cima")}
                      disabled={locked || !i}
                      onClick={() => move(i, -1)}
                    />
                    <Tool
                      icon={ArrowDown}
                      label={t("Mover célula para baixo")}
                      disabled={locked || i === cells.length - 1}
                      onClick={() => move(i, 1)}
                    />
                    <Tool
                      icon={Copy}
                      label={t("Duplicar célula")}
                      disabled={locked}
                      onClick={() => insert({ ...cleared(cell), id: crypto.randomUUID() }, i + 1)}
                    />
                    <Tool
                      icon={Trash2}
                      label={t("Remover célula")}
                      disabled={locked}
                      onClick={() => remove(i)}
                    />
                  </div>
                  {running === id && progress && (
                    <pre className="nb-progress" role="status">
                      {progress}
                    </pre>
                  )}
                  {code && running !== id && !!cell.outputs.length && (
                    <div className="nb-output">
                      {dirty.has(id) && (
                        <small>{t("Código alterado desde a última execução.")}</small>
                      )}
                      {cell.outputs.map((output, j) => (
                        <NotebookOutput key={j} {...{ output, vault, boards, pin, notify }} />
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
          {blank && (
            <div className="nb-start">
              <div>
                <Code2 size={15} /> <kbd>Shift + Enter</kbd> {t("Executar e avançar")}
              </div>
              <div>
                <BookOpen size={15} /> <kbd>⌘ + Enter</kbd> {t("Executar nesta célula")}
              </div>
              <Tool
                icon={FlaskConical}
                label={t("Exploração de exemplo")}
                text={t("Exploração de exemplo")}
                disabled={locked}
                onClick={example}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
