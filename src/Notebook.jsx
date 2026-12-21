import { markPreviewSource, previewCaret } from "./previewCaret";
import { useCellDrag } from "./notebookCellDrag";
import { DocumentZoom, ToolSlot } from "./DocumentShell";
import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Presentation,
  Palette,
  ListOrdered,
  ChevronsDownUp,
  ChevronsUpDown,
  ChevronRight,
  ArrowDown,
  ArrowUp,
  BookOpen,
  BookMarked,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Eraser,
  FileText,
  FlaskConical,
  GripVertical,
  LoaderCircle,
  Pencil,
  Play,
  FilePlus2,
  ImagePlus,
  ClipboardPaste,
  RotateCcw,
  Square,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { newCell, parseNotebook, sourceText } from "../desktop/notebook.mjs";
import { t } from "../desktop/i18n.mjs";
import { createPortal } from "react-dom";
import { getViewState, patchViewState } from "./viewState";
import NotebookDesign, { designStyle, Panel } from "./NotebookDesign";
import NotebookChapters from "./NotebookChapters";
import { bookOutline, writeChapter } from "./notebookBook.mjs";
import { bookMarkup } from "./notebookBookMarkup";
import NotebookRoutes from "./NotebookRoutes";
import NotebookStage from "./NotebookStage";
import NotebookHighlights from "./NotebookHighlights";
import { withHighlights } from "./notebookPassages.mjs";
import { useDocumentLaser } from "./DocumentLaser";
import { describeCells, highlights, resolveSteps } from "./notebookStudio.mjs";
import {
  emptyImageTarget,
  imageCell,
  imageTypes,
  readNotebookImage,
  standaloneImage,
} from "./notebookImages.mjs";
import PythonEditor from "./PythonEditor";
import { NotebookOutput, OutputPanel } from "./NotebookOutput";
import Preview, { extractOutline } from "./Preview";
import { createLru } from "./renderCache";
import { useLanguage } from "./useLanguage";
import useNotebookViewport from "./useNotebookViewport";

import { useDocumentWheelZoom } from "./documentWheelZoom";
import "./notebook.css";
import "./notebookStudio.css";
import "./notebookBook.css";

const api = window.solaris;
// Only original, immutable revisions enter this cache. Edits create a new
// book and replace cells without mutating the parsed initial model.
const books = createLru(3, 12 * 1024 * 1024, (_, entry) => entry.bytes);
function readBook({ initial, vault, file, revision }) {
  if (!revision) return parseNotebook(initial);
  const key = JSON.stringify([vault, file, revision]);
  const cached = books.get(key);
  if (cached) return cached.book;
  const book = parseNotebook(initial);
  if (book) books.set(key, { book, bytes: initial.length * 2 });
  return book;
}

function Tool({ icon: Icon, label, text, ...props }) {
  return (
    <button type="button" title={label} aria-label={label} {...props}>
      <Icon size={15} />
      {text && <span>{text}</span>}
    </button>
  );
}

function focusCell(id, offset) {
  requestAnimationFrame(() => {
    const cell = document.getElementById("cell-" + id);
    const editor = cell?.querySelector(".cm-content,textarea");
    (editor || cell)?.focus({ preventScroll: true });
    if (Number.isInteger(offset) && editor instanceof HTMLTextAreaElement)
      editor.setSelectionRange(offset, offset);
    cell?.scrollIntoView({ block: "nearest" });
  });
}

function cleared(cell) {
  if (cell.cell_type !== "code") return cell;
  return {
    ...cell,
    execution_count: null,
    outputs: [],
    metadata: withHighlights(cell.metadata, []),
  };
}

export default function Notebook(props) {
  const {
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
    onNotebookCells,
    example,
    layout,
    zoom,
    onStep,
    onReset,
  } = props;
  const { tools, storageKey } = props;
  const [book, setBook] = useState(() => readBook(props));
  useLayoutEffect(() => {
    onNotebookCells?.(book?.cells ?? null);
  }, [onNotebookCells, book]);
  useLayoutEffect(() => () => onNotebookCells?.(null), [onNotebookCells]);
  const [position] = useState(() => getViewState(storageKey, file)?.notebookPosition);
  const [selected, select] = useState(
    () => book?.cells.find((cell) => cell.id === position?.selected)?.id || book?.cells[0]?.id,
  );
  const [sessions] = useState(
    () => new Map(position?.selection ? [[selected, { selection: position.selection }]] : []),
  );
  const actions = useRef(null);
  const reorder = useCellDrag();
  let handlers = null;
  useLayoutEffect(() => { actions.current = handlers; });
  const [outputScroll] = useState(() => new WeakMap());
  const [editing, edit] = useState(null);
  const [running, setRunning] = useState(null);
  const [phase, setPhase] = useState("");
  const [progress, setProgress] = useState("");
  const [dirty, setDirty] = useState(new Set());
  const [env, setEnv] = useState({});
  const [prefs, setPrefs] = useState(() => getViewState(storageKey, file)?.notebook || {});
  const [dialog, panel] = useState(null);
  const [stage, present] = useState(null);
  const anchor = useRef(null);
  const { reader = false, style = {}, routes = [], route } = prefs;
  const activeRoute = routes.find((r) => r.id === route);
  const theme =
    style.theme && style.theme !== "auto"
      ? style.theme
      : reader
        ? dark
          ? "night"
          : "editorial"
        : "auto";
  const isDark = theme === "auto" ? dark : ["stage", "night"].includes(theme);
  const foldKey = reader ? "readFolds" : "editFolds";
  const { all = reader, exceptions = [] } = prefs[foldKey] || {};
  const showBook = style.book !== false && (reader || all);
  const needsOutline = showBook || dialog === "chapters" || dialog === "routes";
  const outline = useMemo(
    () => (needsOutline && book ? bookOutline(book.cells) : null),
    [needsOutline, book?.cells],
  );
  function update(change) {
    const next = { ...prefs, ...change };
    const authored = "routes" in change || "highlighter" in change;
    if (patchViewState(storageKey, file, { notebook: next }, authored) === false) {
      notify(t("Sem espaço para salvar as preferências do notebook."));
      return false;
    }
    setPrefs(next);
    return true;
  }
  function keepPosition(change) {
    const pane = scroll.current,
      top = pane.getBoundingClientRect().top;
    const cell = Array.from(pane.querySelectorAll(".nb-cell")).find(
      (el) => el.getBoundingClientRect().bottom > top,
    );
    if (cell && pane.scrollTop > 0) anchor.current = { cell, y: cell.getBoundingClientRect().top };
    update(change);
  }
  useLayoutEffect(() => {
    if (anchor.current) {
      const { cell, y } = anchor.current;
      scroll.current.scrollTop += cell.getBoundingClientRect().top - y;
      anchor.current = null;
    }
  }, [prefs]);
  function switchMode(reader) {
    showSettings(false);
    if (reader) edit(null);
    keepPosition({ reader });
  }
  function openStage(steps = activeRoute?.steps, plot, chapter) {
    const useBook = !!chapter || style.book !== false;
    const entries = !plot && (useBook || steps?.some((s) => s.part))
      ? outline || bookOutline(book.cells)
      : undefined;
    const items = describeCells(book.cells, entries);
    const sequence = plot
      ? items.flatMap((i) => i.images.map((img) => ({ cell: img.cell, plot: img.position })))
      : steps || highlights(items);
    const resolved = resolveSteps(items, sequence);
    if (!resolved.length) {
      notify(t("Nenhuma etapa disponível. Confira o roteiro."));
      return;
    }
    panel(null);
    present({
      steps: resolved,
      useBook,
      start: plot
        ? Math.max(
            0,
            resolved.findIndex(
              (item) => item.image.cell === plot.cell && item.image.position === plot.position,
            ),
          )
        : chapter ? Math.max(0, resolved.findIndex((s) => s.chapter === chapter)) : 0,
      fromChapter: !!chapter,
      gallery: !!plot,
    });
  }
  const [settings, showSettings] = useState(false);
  const [error, warn] = useState("");
  const [conversion, setConversion] = useState(null);
  const [removed, setRemoved] = useState(null);
  const scroll = useRef(null),
    session = useRef(null),
    cancel = useRef(false);
  const model = useRef(book);
  // A newly opened notebook can have a selection before any editor has focus.
  useEffect(() => {
    function paste(event) {
      if (event.target === document.body && !document.querySelector("dialog[open]"))
        actions.current?.transferImages(event);
    }
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, []);
  const viewport = useNotebookViewport({
    cells: book?.cells,
    scroll,
    file,
    storageKey,
    initial: position,
    selected,
    editing,
    sessions,
    reader,
    layout,
    zoom,
  });
  const invalidSurface = useRef(null);
  const surface = book ? scroll : invalidSurface;
  useDocumentWheelZoom(surface, onStep);
  const [highlighting, setHighlighting] = useState(false);
  const laser = useDocumentLaser({
    root: surface,
    surface: !book,
    onActivate: () => setHighlighting(false),
    paused: !!stage || !!dialog,
  });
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
    function jump(event) {
      let index = event.detail;
      for (const cell of model.current?.cells || []) {
        if (cell.cell_type !== "markdown") continue;
        const headings = extractOutline(sourceText(cell.source));
        if (index >= headings.length) {
          index -= headings.length;
          continue;
        }
        select(cell.id);
        edit(null);
        requestAnimationFrame(() => {
          const section = document.getElementById("cell-" + cell.id);
          if (!section || !scroll.current?.contains(section)) return;
          const heading = section.querySelectorAll("h1,h2,h3")[index];
          (heading || section).scrollIntoView({ block: "start" });
        });
        break;
      }
    }
    document.addEventListener("solaris:notebook-heading", jump);
    return () => document.removeEventListener("solaris:notebook-heading", jump);
  }, []);
  useLayoutEffect(() => {
    if (!hit || !model.current) return;
    let line = hit.line;
    for (const cell of model.current.cells) {
      line -= sourceText(cell.source).split("\n").length;
      if (line <= 0) {
        select(cell.id);
        const frame = requestAnimationFrame(() => {
          const section = document.getElementById("cell-" + cell.id);
          section?.scrollIntoView({ block: "center" });
          section?.focus({ preventScroll: true });
        });
        return () => cancelAnimationFrame(frame);
      }
    }
  }, [hit]);

  if (!book)
    return (
      <div ref={invalidSurface} className="empty" role="alert" style={{position:"relative"}}>
        <ToolSlot name="laser">{laser.tools}</ToolSlot>
        <DocumentZoom {...{zoom,onStep,onReset}}/>
        {laser.layer}
        <span style={{zoom}}>{t("Notebook inválido ou incompatível.")}</span>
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
    setConversion((undo) => undo && next.includes(undo.after) ? undo : null);
    change(() => JSON.stringify(result, null, 1) + "\n");
  }
  function jumpChapter(heading) {
    panel(null);
    select(heading.cell);
    edit(null);
    if (!reader || !showBook) update({ reader: true, style: { ...style, book: true } });
    requestAnimationFrame(() => {
      const cell = document.getElementById("cell-" + heading.cell);
      if (!cell || !scroll.current?.contains(cell)) return;
      const opener = cell.querySelector(`.nb-chapter[data-line="${heading.line}"]`);
      (opener || cell).scrollIntoView({ block: "start" });
    });
  }
  function saveChapter(heading, values) {
    const cell = writeChapter(cells.find((c) => c.id === heading?.cell), heading, values);
    save(heading ? cells.map((c) => (c.id === cell.id ? cell : c)) : [...cells, cell]);
    jumpChapter(heading || { cell: cell.id, line: 1 });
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
  async function pasteImage(cell) {
    try {
      const image = await api.notebookClipboardImage(vault);
      if (!image) return notify(t("Copie uma imagem e tente novamente."));
      const file = new File([image.bytes], t("Imagem") + image.extension, { type: image.type });
      await addImages([file], null, cell);
    } catch (error) {
      notify(error.message);
    }
  }
  async function addImages(files, target, destination) {
    if (!files.length || locked || reader || dialog || stage) return;
    const id = destination?.id || target?.closest(".nb-cell")?.dataset.cellId || selected;
    const original = destination || cells.find((cell) => cell.id === id);
    const selection =
      target?.matches("textarea.nb-text") && original?.cell_type === "markdown"
        ? { start: target.selectionStart, end: target.selectionEnd }
        : null;
    const reuse = !!selection || emptyImageTarget(original);
    try {
      const images = [];
      for (const file of files) images.push(await readNotebookImage(file));
      if (!scroll.current) return;
      const list = model.current.cells;
      const position = list.indexOf(original);
      if ((original && position < 0) || !actions.current.canInsertImage) {
        notify(t("A célula mudou. Insira a imagem novamente."));
        return;
      }
      const next = list.slice();
      const added = selection
        ? [imageCell(original, images, selection)]
        : images.map((image, i) => imageCell(i === 0 && reuse ? original : null, [image]));
      if (reuse) sessions.delete(id);
      next.splice(reuse ? position : position + 1, reuse ? 1 : 0, ...added);
      save(next);
      edit(null);
      select(added[0].id);
      focusCell(added[0].id);
    } catch (error) {
      notify(error.message);
    }
  }
  function transferImages(event) {
    const data = event.clipboardData || event.dataTransfer;
    const files = Array.from(data?.files || []).filter((file) => file.type.startsWith("image/"));
    if (!files.length) return;
    event.preventDefault();
    event.stopPropagation();
    addImages(files, event.target);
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
    if (reader || locked || executing.current || !python) return;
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
        patch(cell.id, { ...result, metadata: withHighlights(cell.metadata, []) });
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
  const items = dialog === "routes" ? describeCells(cells, outline) : [];
  const previewProps = { dark: isDark, file, vault, entries, navigate, notify, onMissing };
  // Stable dispatch ref lets unchanged cells skip renders, while actions
  // such as "move" and "duplicate" always operate on the latest book.
  handlers = {
    canInsertImage: !locked && !reader && !stage && !dialog,
    transferImages,
    pasteImage,
    addImages,
    select,
    edit,
    advance,
    run,
    move,
    insert,
    remove,
    patch,
    openStage,
    pin,
    notify,
    navigate,
    onMissing,
    setDirty,
    toggleFold(id) {
      keepPosition({
        [foldKey]: {
          all,
          exceptions: exceptions.includes(id)
            ? exceptions.filter((item) => item !== id)
            : [...exceptions, id],
        },
      });
    },
    convert(cell) {
      if (locked || reader) return;
      if (cell.outputs?.length) panel({ convert: cell });
      else convertCell(cell);
    },
  };

  function replaceCell(before, after) {
    // Never apply an old confirmation or undo over a later edit.
    const current = model.current.cells;
    if (locked || reader || !current.includes(before)) return false;
    sessions.delete(before.id);
    save(current.map((item) => item === before ? after : item));
    select(after.id);
    edit(after.cell_type === "markdown" && !sourceText(after.source).trim() ? after.id : null);
    focusCell(after.id);
    return true;
  }

  function convertCell(cell) {
    const next = {
      ...newCell(cell.cell_type === "code" ? "markdown" : "code"),
      id: cell.id,
      source: cell.source,
      metadata: withHighlights(cell.metadata, []),
    };
    if (replaceCell(cell, next))
      setConversion({ before: cell, after: next });
  }

  return (
    <div
      className="notebook"
      data-highlighting={highlighting}
      data-reader={reader}
      data-theme-nb={theme}
      style={designStyle(style)}
    >
      {tools &&
        createPortal(
          <div role="group" aria-label={t("Modo do notebook")} className="segment nb-modes">
            <Tool
              icon={Code2}
              label={t("Explorar")}
              text={t("Explorar")}
              aria-pressed={!reader}
              onClick={() => switchMode(false)}
            />
            <Tool
              icon={BookOpen}
              label={t("Ler")}
              text={t("Ler")}
              aria-pressed={reader}
              disabled={locked}
              onClick={() => switchMode(true)}
            />
            <Tool
              icon={Presentation}
              label={t("Apresentar")}
              text={t("Apresentar")}
              title={t("Apresentar") + " · " + (activeRoute?.name || t("Automático"))}
              disabled={locked || blank}
              onClick={() => openStage()}
            />
          </div>,
          tools,
        )}
      {dialog?.convert && (
        <Panel title={t("Converter em Markdown")} close={() => panel(null)}>
          <div className="nb-panel-body">
            {t("O texto será mantido. A conversão remove as saídas e a contagem de execução apenas desta célula.")}
          </div>
          <div className="nb-foot">
            <button type="button" onClick={() => panel(null)}>{t("Cancelar")}</button>
            <button type="button" className="nb-primary" disabled={locked} onClick={() => {
              convertCell(dialog.convert);
              panel(null);
            }}>{t("Converter esta célula")}</button>
          </div>
        </Panel>
      )}
      {dialog === "design" && (
        <NotebookDesign
          style={style}
          change={(style) => keepPosition({ style })}
          close={() => panel(null)}
        />
      )}
      {dialog === "chapters" && (
        <NotebookChapters
          chapters={outline.chapters}
          close={() => panel(null)}
          jump={jumpChapter}
          save={saveChapter}
          present={(chapter) => openStage(null, null, chapter)}
        />
      )}
      {dialog === "routes" && (
        <NotebookRoutes
          items={items}
          automatic={highlights(items, style.book !== false)}
          routes={routes}
          active={activeRoute}
          save={update}
          close={() => panel(null)}
          present={openStage}
        />
      )}
      {stage && (
        <NotebookStage
          {...stage}
          preview={previewProps}
          name={stage.gallery ? t("Gráficos") : stage.fromChapter ? t("Automático") : activeRoute?.name || t("Automático")}
          close={() => present(null)}
          theme={style.theme || "auto"}
        />
      )}
      <div className="nb-bar" data-laser={laser.active}>
        {!reader && (
          <>
            <Tool
              icon={Code2}
              label={t("Adicionar código")}
              text={t("Código")}
              disabled={locked}
              onClick={() => insert(newCell())}
            />
            <Tool
              icon={FilePlus2}
              label={t("Adicionar Markdown")}
              text="Markdown"
              disabled={locked}
              onClick={() => insert(newCell("markdown"))}
            />
            <Tool
              icon={ImagePlus}
              label={t("Inserir imagem")}
              text={t("Imagem")}
              disabled={locked}
              onClick={() => insert({ ...newCell("markdown"), metadata: { solaris_image: true } })}
            />
            <i />
            <Tool
              icon={Play}
              label={t("Executar tudo")}
              text={t("Executar tudo")}
              disabled={locked || !python || !executable.length}
              onClick={() => run(executable)}
            />
            <Tool
              icon={Square}
              label={t("Interromper")}
              disabled={!running}
              onClick={() => stop()}
            />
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
          </>
        )}
        <Tool
          icon={all ? ChevronsUpDown : ChevronsDownUp}
          label={all ? t("Expandir todos os códigos") : t("Recolher todos os códigos")}
          text={reader ? (all ? t("Mostrar código") : t("Ocultar código")) : null}
          disabled={!cells.some((c) => c.cell_type === "code")}
          onClick={() => keepPosition({ [foldKey]: { all: !all } })}
        />
        <Tool
          icon={Palette}
          label={t("Estilo do notebook")}
          text={t("Estilo")}
          onClick={() => panel("design")}
        />
        <Tool
          icon={BookMarked}
          label={t("Capítulos")}
          text={reader ? t("Capítulos") : null}
          disabled={locked}
          onClick={() => panel("chapters")}
        />
        <Tool
          icon={ListOrdered}
          label={t("Roteiros")}
          text={t("Roteiros")}
          disabled={locked}
          onClick={() => panel("routes")}
        />
        <i />
        <NotebookHighlights
          root={scroll}
          cells={cells}
          windowRange={viewport.range}
          showBook={showBook}
          selected={selected}
          editing={editing}
          paused={locked || laser.active || !!stage || !!dialog}
          disabled={locked}
          active={highlighting}
          theme={theme}
          dark={isDark}
          preference={prefs.highlighter}
          remember={(highlighter) => update({ highlighter })}
          toggle={(next) => {
            if (next) {
              laser.stop();
              edit(null);
            }
            setHighlighting(next);
          }}
          patch={patch}
          notify={notify}
        />
        <ToolSlot name="laser">{laser.tools}</ToolSlot>
        <div className="nb-space" />
        {!reader && (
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
        )}
        <DocumentZoom {...{ zoom, onStep, onReset }} />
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
      {!reader && conversion && cells.includes(conversion.after) && (
        <div className="nb-message" role="status">
          {conversion.after.cell_type === "markdown" ? t("Célula convertida em Markdown.") : t("Célula convertida em código.")}
          <button type="button" disabled={locked} onClick={() => {
            if (replaceCell(conversion.after, conversion.before)) setConversion(null);
          }}>{t("Desfazer conversão")}</button>
          <Tool icon={X} label={t("Fechar")} onClick={() => setConversion(null)} />
        </div>
      )}
      {!reader && removed && (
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
      <div
        className="nb-scroll"
        ref={scroll}
        onPasteCapture={transferImages}
        onDragStartCapture={reorder.start}
        onDragEndCapture={reorder.clear}
        onDragOverCapture={(e) => {
          if (reorder.handle(e, cells, !reader && !locked && move)) return;
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = reader || locked ? "none" : "copy";
          }
        }}
        onDropCapture={e => {
          if (!reorder.handle(e, cells, !reader && !locked && move)) transferImages(e);
        }}
      >
        {laser.layer}
        <div className="nb-sheet" data-layout={layout} style={{ zoom }}>
          {cells.map((cell, i) => {
            const { id } = cell;
            const folded = cell.cell_type === "code" && all !== exceptions.includes(id);
            const height = viewport.placeholder(cell, i, folded);
            if (height != null)
              return (
                <section
                  key={id}
                  className="nb-spacer"
                  data-cell-id={id}
                  aria-hidden="true"
                  style={{ height }}
                />
              );
            return (
              <Cell
                key={id}
                cell={cell}
                i={i}
                last={i === cells.length - 1}
                active={!reader && id === selected}
                editing={editing === id}
                running={running === id}
                progress={running === id ? progress : ""}
                dirty={dirty.has(id)}
                folded={folded}
                markText={reader || all}
                headings={showBook ? outline.byCell.get(id) : undefined}
                {...{
                  reader,
                  locked,
                  python,
                  isDark,
                  highlighting,
                  actions,
                  sessions,
                  outputScroll,
                  file,
                  vault,
                  entries,
                  boards,
                }}
              />
            );
          })}
          {!reader && blank && (
            <div className="nb-start">
              <div>
                <ImagePlus size={15} /> <kbd>⌘ + V</kbd> {t("Colar imagem")}
              </div>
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

function ImagePlaceholder({ cell, actions, locked }) {
  const picker = useRef(null);
  return (
    <div className="nb-image-placeholder">
      <button
        type="button"
        aria-label={t("Colar imagem")}
        aria-keyshortcuts="Meta+V"
        disabled={locked}
        onClick={() => actions.current.pasteImage(cell)}
      >
        <ClipboardPaste size={16} /> {t("Colar imagem")} <kbd>⌘V</kbd>
      </button>
      <button type="button" disabled={locked} onClick={() => picker.current.click()}>
        <ImagePlus size={16} /> {t("Importar imagem")}
      </button>
      <input
        ref={picker}
        hidden
        type="file"
        accept={imageTypes}
        multiple
        onChange={(e) => {
          actions.current.addImages(Array.from(e.target.files), null, cell);
          e.target.value = "";
        }}
      />
      <span>{t("ou arraste uma imagem aqui")}</span>
    </div>
  );
}

const Cell = memo(function Cell({
  cell,
  i,
  last,
  active,
  editing,
  running,
  progress,
  dirty,
  folded,
  markText,
  headings,
  reader,
  locked,
  python,
  isDark,
  highlighting,
  actions,
  sessions,
  outputScroll,
  file,
  vault,
  entries,
  boards,
}) {
  useLanguage();
  const { id, cell_type: type } = cell;
  const code = type === "code";
  const markdown = type === "markdown";
  const source = sourceText(cell.source);
  const preview = markdown && !editing && source.length > 0;
  const image = preview && standaloneImage(cell);
  const placeholder = markdown && !source && cell.metadata?.solaris_image === true;
  const press = useRef(null);
  const decorate = useMemo(() => {
    const format = headings && bookMarkup(headings);
    if (reader) return format;
    if (!format) return markPreviewSource;
    return (root, lines) => {
      markPreviewSource(root, lines);
      format(root, lines);
    };
  }, [reader, headings]);
  const toggle = (offset) => {
    if (reader || locked) return;
    actions.current.edit(preview ? id : null);
    actions.current.select(id);
    if (preview) focusCell(id, offset);
  };
  return (
    <section
      id={"cell-" + id}
      data-cell-id={id}
      data-folded={folded}
      tabIndex={-1}
      className={"nb-cell nb-" + type + (active ? " active" : "")}
      onMouseDown={() => actions.current.select(id)}
      onFocus={() => actions.current.select(id)}
      onKeyDown={(e) => {
        if (reader || locked || e.defaultPrevented || e.key !== "Enter") return;
        if (e.shiftKey || e.metaKey || e.ctrlKey) {
          e.preventDefault();
          if (code) actions.current.run([cell], e.shiftKey);
          else {
            actions.current.edit(null);
            if (e.shiftKey) actions.current.advance(id);
          }
        } else if (e.target === e.currentTarget && preview) toggle();
      }}
    >
      {!reader && (
        <div className="nb-gutter">
          {code ? (
            <>
              <Tool
                icon={running ? LoaderCircle : Play}
                className={running ? "nb-spin" : ""}
                label={t("Executar célula {0}", i + 1)}
                disabled={locked || !python}
                onClick={() => actions.current.run([cell])}
              />
              <small>[{running ? "*" : (cell.execution_count ?? " ")}]</small>
            </>
          ) : placeholder ? (
            <ImagePlus size={15} />
          ) : markdown ? (
            <Tool
              icon={preview ? Pencil : Check}
              disabled={locked}
              label={preview ? t("Editar Markdown") : t("Visualizar Markdown")}
              onClick={() => toggle()}
            />
          ) : (
            <FileText size={15} />
          )}
        </div>
      )}
      <div className="nb-main">
        {markText && preview && !headings && !image && (
          <div className="nb-kind nb-text-label">
            <BookOpen size={16} aria-hidden="true" />
            {t("Texto")}
          </div>
        )}
        {code ? (
          <>
            <Tool
              className="nb-fold"
              aria-expanded={!folded}
              icon={folded ? ChevronRight : ChevronDown}
              label={
                folded
                  ? t("Expandir código da célula {0}", i + 1)
                  : t("Recolher código da célula {0}", i + 1)
              }
              text={reader || folded ? t("Código") : null}
              onClick={() => actions.current.toggleFold(id)}
            />
            {!folded && (
              <div>
                <PythonEditor
                  id={id}
                  active={active}
                  activate={() => actions.current.select(id)}
                  sessions={sessions}
                  source={source}
                  dark={isDark}
                  disabled={locked || reader}
                  onChange={(value) => {
                    if (cell.outputs.length)
                      actions.current.setDirty((prev) => new Set(prev).add(id));
                    actions.current.patch(id, { source: value });
                  }}
                  onRun={(forward) => actions.current.run([cell], forward)}
                />
              </div>
            )}
          </>
        ) : placeholder ? (
          reader ? null : <ImagePlaceholder cell={cell} actions={actions} locked={locked} />
        ) : image ? (
          <button
            type="button"
            className="nb-image" draggable={!reader && !locked}
            aria-label={t("Ampliar imagem")}
            disabled={locked}
            onClick={() => actions.current.openStage([{ cell: id }])}
          >
            <img draggable={reader} src={image.url} alt={image.alt} decoding="async" />
          </button>
        ) : preview ? (
          <div data-nb-text="markdown" tabIndex={reader ? undefined : -1}
            onMouseDown={e => {
              press.current = !reader && !locked && !highlighting && e.button === 0 &&
                !e.target.closest("a, button, input, select, [role=button]") &&
                !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey
                ? { again: e.currentTarget === document.activeElement, x: e.clientX, y: e.clientY } : null;
            }}
            onClick={e => {
              const start = press.current;
              press.current = null;
              if (!start || highlighting || e.defaultPrevented || Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 3) return;
              if (e.detail !== 2 && (!start.again || !window.getSelection().isCollapsed)) return;
              toggle(previewCaret(e.currentTarget, "markdown", source, start.x, start.y));
            }}>
            <Preview
              attachments={cell.attachments}
              decorate={decorate}
              text={source}
              dark={isDark}
              file={file}
              vault={vault}
              entries={entries}
              navigate={(...args) => actions.current.navigate(...args)}
              notify={(...args) => actions.current.notify(...args)}
              onMissing={(...args) => actions.current.onMissing(...args)}
            />
          </div>
        ) : (
          <textarea
            className="nb-text"
            onKeyDown={e => {
              if (e.key === "Escape" && !e.nativeEvent.isComposing && markdown && source) {
                e.stopPropagation();
                actions.current.edit(null);
                e.currentTarget.closest(".nb-cell").focus({ preventScroll: true });
              }
            }}
            aria-label={markdown ? "Markdown" : "Raw"}
            placeholder={markdown ? t("Markdown ou ⌘V para colar uma imagem") : "Raw"}
            readOnly={locked || reader}
            value={source}
            onChange={(e) => actions.current.patch(id, { source: e.target.value })}
          />
        )}
        {!reader && (
          <div className="nb-tools">
            {!locked && <span draggable className="nb-grip" title={t("Arrastar para mover célula")}>
              <GripVertical size={15}/>
            </span>}
            {!cell.attachments && (markdown || code) && (
              <Tool
                icon={code ? FileText : Code2}
                label={code ? t("Converter em Markdown") : t("Converter em código")}
                disabled={locked}
                aria-haspopup={cell.outputs?.length ? "dialog" : undefined}
                onClick={() => actions.current.convert(cell)}
              />
            )}
            <Tool
              icon={ArrowUp}
              label={t("Mover célula para cima")}
              disabled={locked || !i}
              onClick={() => actions.current.move(i, -1)}
            />
            <Tool
              icon={ArrowDown}
              label={t("Mover célula para baixo")}
              disabled={locked || last}
              onClick={() => actions.current.move(i, 1)}
            />
            <Tool
              icon={Copy}
              label={t("Duplicar célula")}
              disabled={locked}
              onClick={() =>
                actions.current.insert({ ...cleared(cell), id: crypto.randomUUID() }, i + 1)
              }
            />
            <Tool
              icon={Trash2}
              label={t("Remover célula")}
              disabled={locked}
              onClick={() => actions.current.remove(i)}
            />
          </div>
        )}
        {running && progress && (
          <pre className="nb-progress" role="status">
            {progress}
          </pre>
        )}
        {code && !running && !!cell.outputs.length && (
          <CellOutputs
            outputs={cell.outputs}
            vault={reader ? null : vault}
            {...{ actions, boards, locked, id, dirty, outputScroll }}
          />
        )}
      </div>
    </section>
  );
});

const CellOutputs = memo(function CellOutputs({
  outputs,
  vault,
  actions,
  boards,
  locked,
  id,
  dirty,
  outputScroll,
}) {
  useLanguage();
  const root = useRef(null);
  useLayoutEffect(() => {
    const el = root.current;
    const offset = outputScroll.get(outputs);
    if (offset) el.scrollTop = offset;
    return () => outputScroll.set(outputs, el.scrollTop);
  }, [outputs, outputScroll]);
  return (
    <OutputPanel scrollRef={root} vault={vault} notify={(message) => actions.current.notify(message)}>
      {dirty && <small>{t("Código alterado desde a última execução.")}</small>}
      {outputs.map((output, j) => (
        <NotebookOutput
          key={j}
          index={j}
          output={output}
          boards={boards}
          pin={(...args) => actions.current.pin(...args)}
          notify={(...args) => actions.current.notify(...args)}
          vault={vault}
          onExpand={
            locked ? null : () => actions.current.openStage(null, { cell: id, position: j })
          }
        />
      ))}
    </OutputPanel>
  );
});
