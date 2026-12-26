import { AttachmentSurface, Notebook, Board, HtmlViewer, WordViewer, Drawing, LatexEditor, PdfAnnotator } from "./viewers";
import { CompactGroup, NoteStyle } from "./StyleControls";
import { sourceText } from "../desktop/notebook.mjs";
import { remapForMoves } from "../desktop/links.mjs";
import { selectedAncestor, selectionRoots } from "../desktop/entries.mjs";
import { useFileSelection } from "./useFileSelection";
import NoteEditor, { replace as replaceNoteRange } from "./NoteEditor";
import { ColumnEditing } from "./NoteColumns.jsx";
import { insertColumns } from "./noteColumns.mjs";
import { cardMarkdown } from "./linkFormat.mjs";
import { CardPhotos } from "./LinkCard";
import { setLanguage, t } from "../desktop/i18n.mjs";
import { useLanguage } from "./useLanguage";
import React, {
  Suspense,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Columns2,
  Columns3,
  Command,
  Copy,
  Download,
  FileCode2,
  FilePlus2,
  FileSpreadsheet,
  Sigma,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  Workflow,
  Link2,
  ListTree,
  Lock,
  Maximize2,
  NotebookPen,
  MoreHorizontal,
  PanelLeft,
  Palette,
  Paperclip,
  Pencil,
  PenTool,
  Plus,
  RotateCw,
  Search,
  ScrollText,
  Settings2,
  Star,
  Sun,
  Trash2,
  Upload,
  WandSparkles,
  X,
} from "lucide-react";
import Preview, { CodeLanguageOptions, extractOutline, extractTags } from "./Preview";
import { freePosition } from "./boardLayout.mjs";
import CanvasReader from "./CanvasReader";
import { measureGridBoxes } from "./connections.mjs";
import { useDocumentWheelZoom } from "./documentWheelZoom";
import { closeLatexPdfs } from "./latexTasks";
import { flushPdfAutosaves } from "./pdfAutosave";
import AppearanceStudio, { defaultAppearance } from "./AppearanceStudio";
import { BookDialog, BookShelf } from "./BookShelf";
import { assignRoots, bookEntries, initialLibrary, ownerOf, partitionEntries, readLibrary, relocateRoot, removeBook, searchScope } from "./books.mjs";
import ContextMenu from "./ContextMenu";
import CommandPalette from "./CommandPalette";
import SolarisLogo from "./SolarisLogo";
import { clampDocumentZoom } from "./ZoomControls";
import { documentSession } from "./document";
import {
  deleteViewState, readSession, writeSession, hasLegacyState, importLegacyState,
  flushViewState,
  getViewState,
  patchViewState,
  renameViewState,
} from "./viewState";
import { invalidatePdfCache, cachedPdfRevision } from "./pdfCache";
import { docReadCache } from "./renderCache";
import SidebarResizeHandle, { useSidebarWidth } from "./SidebarResizeHandle";
import FolderColorControls from "./FolderColorControls";
import {
  isFolderColor,
  normalizeFolderHighlight,
  readFolderColors,
  readFolderHighlights,
  readFolderOrder,
  saveFolderColors,
  saveFolderHighlights,
  saveFolderOrder,
} from "./sidebarPreferences";
import { insertFile, orderTree, parent, relocateFolderOrder, reorderFolders } from "./folderOrder.mjs";
import VersionHistory from "./VersionHistory";
import FileTree, { FileIcon, fileIcons, leaf, title } from "./FileTree";
import { revealEditorPosition, revealLine, toggleTask } from "./noteNavigation";
import "./style.css";
import { DropPreview, EditorDivider, EditorFrame, PaneDivider, opposite, splitLabel, useTabDrag } from "./WorkspaceSplit";
import "./study.css";
import "./freeCanvas.css";
import { describe, inferKind, layouts, tools, resolveLayout } from "./documentTools.mjs";
import { DocumentShell, DocumentSurface, DocumentZoom, UniversalToolbar, runTool } from "./DocumentShell";

window.EXCALIDRAW_ASSET_PATH = "solaris://app/";
let api = window.solaris;

const fileStem = (path) => leaf(path).replace(/\.[^.]+$/, "");

function initialPrefs() {
  try {
    return {
      ...defaultAppearance,
      ...JSON.parse(localStorage.getItem("appearance")),
    };
  } catch {
    return defaultAppearance;
  }
}

function loadBookmarks(vaultName) {
  try {
    const raw = JSON.parse(localStorage.getItem("solaris:bookmarks") || "{}");
    return Array.isArray(raw[vaultName]) ? raw[vaultName] : [];
  } catch {
    return [];
  }
}

function saveBookmarks(vaultName, list) {
  try {
    const raw = JSON.parse(localStorage.getItem("solaris:bookmarks") || "{}");
    raw[vaultName] = list;
    localStorage.setItem("solaris:bookmarks", JSON.stringify(raw));
  } catch {
    // ignore storage errors
  }
}

const types = {
  note: "Nota Markdown",
  notebook: "Notebook Jupyter",
  board: "Quadro Modular",
  drawing: "Desenho Excalidraw",
  html: "Documento HTML",
  latex: "LaTeX",
  pdf: "Documento PDF",
  word: "Documento do Word",
  video: "Vídeo",
  attachment: "Anexo",
};

function FileTitle({ path, disabled, rename, inputRef }) {
  const stem = fileStem(path);
  const [value, setValue] = useState(stem);
  const cancel = useRef(false);
  return (
    <input
      ref={inputRef}
      className="file-title"
      aria-label={t("Título do arquivo")}
      title={path + t(" — clique para renomear")}
      value={value}
      readOnly={disabled}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => {
        if (!cancel.current) rename(value);
        cancel.current = false;
        setValue(stem);
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Escape" || event.key === "Enter") {
          event.preventDefault();
          cancel.current = event.key === "Escape";
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function IconButton({ label, children, ...props }) {
  return (
    <button
      type="button"
      className="icon"
      title={label}
      aria-label={label}
      {...props}
    >
      {children}
    </button>
  );
}

function Modal({ heading, close, wide = false, locked = false, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={wide ? "wide" : ""} onCancel={event => locked ? event.preventDefault() : close()}>
      <header>
        <h2>{heading}</h2>
        {!locked && <IconButton label={t("Fechar")} onClick={close}>
          <X />
        </IconButton>}
      </header>
      {children}
    </dialog>
  );
}

function QuickInsert({ children }) {
  const [expanded, setExpanded] = useState(false);
  const bar = useRef();
  useEffect(() => {
    if (!expanded) return;
    function dismiss(e) {
      if (e.key === "Escape" || !bar.current?.contains(e.target)) setExpanded(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [expanded]);
  return (
    <div ref={bar} className="note-more" aria-label={t("Inserção rápida")}>
      <button className="insert-toggle" type="button" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)} title={t("Inserir…")} aria-label={t("Inserir…")}>•••</button>
      <div className="insert-options" onClick={() => setExpanded(false)}>{children}</div>
    </div>
  );
}

// Keep callbacks passed to memoized previews stable across unrelated renders.
function useAction(handler) {
  const latest = useRef(handler);
  useLayoutEffect(() => { latest.current = handler; });
  return React.useCallback((...args) => latest.current(...args), []);
}

function App({ pane }) {
  // Only the outer window owns the vault, tab list and sidebar. The second
  // document has its own renderer, draft, undo history and viewer controls.
  const deck = useRef(null);
  const peer = useRef(null);
  const [split, setSplit] = useState(null);
  const [peerFocused, setPeerFocused] = useState(false);
  const [immersed, setImmersed] = useState(false);
  const [ratio, setRatio] = useState(50);
  const focusPeer = useAction(() => setPeerFocused(true));
  const focusMain = useAction(() => setPeerFocused(false));
  const peerChanged = useAction(name => setSplit(current =>
    current && current.name !== name ? { ...current, name } : current));
  function unsplit() {
    setSplit(null);
    setImmersed(false);
    focusMain();
  }
  const language = useLanguage();
  const sidebarSize = useSidebarWidth();
  const [vault, setVault] = useState(pane?.vault ?? null);
  const entryState = useState([]);
  const [allEntries, setEntries] = pane?.entryState ?? entryState;
  const [localSnippets, setSnippets] = useState([]);
  const snippets = pane?.snippets ?? localSnippets;
  const [file, setFile] = useState(null),
    [allTabs, setLocalTabs] = useState([]),
    [body, setBody] = useState(""),
    [mode, setMode] = useState("read"),
    [pdfEditMode, setPdfEditMode] = useState(false),
    [mdLayout, setMdLayout] = useState("centered"),
    [mdAlign, setMdAlign] = useState("left"),
    [mdFont, setMdFont] = useState(""),
    [mdZoom, setMdZoom] = useState(1),
    [mdSpacing, setMdSpacing] = useState("normal");
  const setOpenTabs = pane?.setOpenTabs ?? setLocalTabs;
  const focusedName = split && peerFocused ? split.name : file?.name;
  const [localLibrary, setLibrary] = useState(initialLibrary);
  const library = pane?.library ?? localLibrary;
  const libraryRef = useRef(library);
  if (pane) libraryRef.current = library;
  const lastByBook = useRef({});
  const [editingBook, setEditingBook] = useState(null);
  const activeBook = library.books.find(book => book.id === library.active);
  const groups = useMemo(() => partitionEntries(library.books, library.roots, allEntries),
    [library.books, library.roots, allEntries]);
  const entries = groups.get(library.active);
  const expandableFolders = useMemo(() => {
    const folders = new Set();
    for (const entry of entries) {
      const dir = parent(entry.name);
      if (dir) folders.add(dir);
    }
    return folders;
  }, [entries]);
  const bookHistories = useRef(new Map());
  const openTabs = useMemo(() => allTabs.filter(name => ownerOf(library, name) === library.active), [library, allTabs]);
  const kinds = useMemo(() => new Map(entries.map(e => [e.name, e.kind])), [entries]);
  const [{ paths: history, index: historyIndex }, setHistory] = useState({ paths: [], index: -1 });
  const [resume, setResume] = useState(true);
  const [readyVault, setReadyVault] = useState(null);
  const bookmarkState = useState([]);
  const [bookmarks, setBookmarks] = pane?.bookmarkState ?? bookmarkState;
  const [folderColors, setFolderColors] = useState({});
  const [folderHighlights, setFolderHighlights] = useState({});
  const [folderOrder, setFolderOrder] = useState({});
  const [selectedFolder, setSelectedFolder] = useState(null);
  const [moveTargets, setMoveTargets] = useState([]);
  const [retryTrash, setRetryTrash] = useState(null);
  const [versions,setVersions] = useState(null);
  const [movePreview,setMovePreview] = useState(null);
  const [linkPrompt,setLinkPrompt] = useState(null);
  const [conversion, setConversion] = useState(null);
  const [showInspector, setShowInspector] = useState(false);
  useEffect(()=>{
    if (!showInspector || mode!=="split") return;
    const dismiss = event=>{
      if(event.key==="Escape" && !event.defaultPrevented && !document.querySelector("dialog[open]")) setShowInspector(false);
    };
    window.addEventListener("keydown",dismiss);
    return ()=>window.removeEventListener("keydown",dismiss);
  },[mode,showInspector]);
  const [backlinks, setBacklinks] = useState([]);
  const [status, setStatus] = useState("Salvo no Mac"),
    [alert, setAlert] = useState(null);
  const notice = alert?.message;
  const notify = React.useCallback((message, success = false) =>
    setAlert(message ? { message:String(message).replace(/^Error invoking remote method .*?: Error: /,""), success } : null), []);
  const tabsRef = useRef();
  useLayoutEffect(() => {
    const strip = tabsRef.current;
    if (!strip || split) return;
    function reveal() {
      const tab = strip.querySelector(".tab-item.active");
      if (!tab) return;
      const visible = strip.getBoundingClientRect(), active = tab.getBoundingClientRect();
      strip.scrollLeft += Math.min(0, active.left - visible.left) || Math.max(0, active.right - visible.right);
    }
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    reveal();
    return () => observer.disconnect();
  }, [openTabs, focusedName, language, split]);
  const [collapsed, collapse] = useState(new Set()),
    [query, search] = useState(""),
    [searchMode, setSearchMode] = useState("name"),
    [contentMatches, setContentMatches] = useState([]),
    [sidebar, showSidebar] = useState(true);
  // The study and map workspaces borrow the file column while they are active.
  const [workspace,setWorkspace] = useState("");
  const [notebookCells, setNotebookCells] = useState(null);
  const [notebookTools, setNotebookTools] = useState(null);
  const [canvasHeader, setCanvasHeader] = useState(null);
  const [canvasOptions, setCanvasOptions] = useState(null);
  const [freeCanvas, setFreeCanvas] = useState(false);
  const [filesInWorkspace,setFilesInWorkspace] = useState(false);
  const filesVisible = !pane && (workspace && !split ? filesInWorkspace : sidebar);
  const toggleFiles = workspace && !split ? setFilesInWorkspace : showSidebar;
  const [searchState, setSearchState] = useState(null);
  const [indexVersion, bumpIndex] = useState(0);
  useEffect(()=>api.onFilesChanged((id,names)=>{
    if (id !== scope.current?.id) return;
    if (names.includes("*")) docReadCache.clearPrefix(id+"::");
    else for (const name of names) docReadCache.delete(id+"::"+name);
    bumpIndex(n=>n+1);
  }),[]);
  const [hit, setHit] = useState(null);
  const [resultIndex, setResultIndex] = useState(0);
  const [limit, setLimit] = useState(60);
  const [previewUndo, setPreviewUndo] = useState(null);
  const [columnControls, setColumnControls] = useState(true);
  const [activeColumn, setActiveColumn] = useState(null);
  const pendingBlock = useRef(null);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [draggedEntry, setDraggedEntry] = useState(null),
    [dragOverTarget, setDragOverTarget] = useState(null);
  const [modal, setModal] = useState(""),
    [name, setName] = useState(""),
    [folder, setFolder] = useState(""),
    [manageTarget, setManageTarget] = useState(null),
    [exportFormat, setExportFormat] = useState("pdf"),
    [codeLang, setCodeLang] = useState("sh"),
    [codeDraft, setCodeDraft] = useState(""),
    [codeRange, setCodeRange] = useState(null),
    [slashMenu, setSlashMenu] = useState(null),
    [slashIndex, setSlashIndex] = useState(0);
  const [formError, setFormError] = useState(""),
    [localBusy, setBusy] = useState(false);
  const busy = localBusy || !!pane?.busy;
  const [localPrefs, setPrefs] = useState(initialPrefs),
    [systemDark, setSystemDark] = useState(
      matchMedia("(prefers-color-scheme: dark)").matches,
    );
  const prefs = pane?.prefs ?? localPrefs;
  const dark =
    prefs.theme === "dark" || (prefs.theme === "system" && systemDark);

  const executing = useRef(false);
  const navigation = useRef(null);
  const closeRequested = useRef(false);
  const afterNavigation = useRef(null);
  const firstFocus = useRef(null);
  const lock = useRef(false),
    scope = useRef(pane?.vault ?? null),
    input = useRef(null),
    editorRef = useRef(null),
    titleRef = useRef(null),
    renameFieldRef = useRef(null),
    noteZoomRef = useRef(null),
    proseWrapRef = useRef(null),
    annotatedPdfExportRef = useRef(null),
    pdfFitWidthRef = useRef(null),
    session = useRef(null);

  if (!session.current)
    session.current = documentSession(
      (...args) => api.save(scope.current.id, ...args),
      setStatus,
      (newName) => {
        registerCreated([newName], libraryRef.current.active);
        setFile((old) => {
          const oldName = old?.name;
          if (oldName) {
            setOpenTabs((tabs) =>
              tabs.map((t) => (t === oldName ? newName : t)),
            );
          }
          return { ...old, name: newName };
        });
        notify(
          t("O arquivo mudou no disco. Suas alterações foram salvas em ") +
            newName +
            ".",
        );
        const owner = scope.current;
        api.list(owner.id)
          .then(list => { if (owner === scope.current) setEntries(list); })
          .catch(e => { if (owner === scope.current) notify(e.message); });
      },
    );
  const draft = session.current;
  const showOther = useAction((doc, side, focus) => {
    if (doc.name === companion?.name) closeCompanion();
    if (peer.current) peer.current.load(doc);
    setSplit({ name: doc.name, initial: peer.current ? null : doc, side });
    setPeerFocused(focus);
    revealParents(doc.name);
    setOpenTabs(tabs => tabs.includes(doc.name) ? tabs : [...tabs, doc.name]);
  });
  const [companion, setCompanion] = useState(null);
  const [sourceTarget, setSourceTarget] = useState(null);
  const sideSession = useRef(null);
  const insertSideNode = useRef(null);
  const pendingSideNode = useRef(null);

  useEffect(() => {
    if (!companion || !pendingSideNode.current || !insertSideNode.current) return;
    insertSideNode.current(pendingSideNode.current);
    pendingSideNode.current = null;
  }, [companion]);

  async function createDocument(folder, kind, layout) {
    const doc = await api.createDocument(vault.id, folder, kind, layout);
    registerCreated([doc.name]);
    const next = insertFile(allEntries, doc, language);
    setEntries(next ?? await api.list(vault.id));
    return doc;
  }

  function closeCompanion() {
    sideSession.current = null;
    pendingSideNode.current = null;
    setCompanion(null);
  }

  function openCompanion(path, node = null) {
    if (path && path === (pane?.primary ?? split?.name)) {
      notify(t("Este arquivo já está aberto no outro painel."));
      return;
    }
    if (path && path === companion?.name && insertSideNode.current) {
      if (node) insertSideNode.current(node);
      return;
    }
    run(async () => {
      const doc = path ? await api.read(vault.id, path)
        : await createDocument(parent(file.name), "board");
      const { parseBoard } = await import("./Board");
      if (!parseBoard(doc.content)) throw new Error(t("Quadro inválido."));
      const side = documentSession(
        async (name, body, revision) => {
          const result = await api.save(vault.id, name, body, revision);
          docReadCache.delete(vault.id + "::" + name);
          return result;
        },
        setStatus,
        name => {
          registerCreated([name]);
          setCompanion(old => old && {...old, name});
          notify(t("O arquivo mudou no disco. Suas alterações foram salvas em ") + name);
          api.list(vault.id).then(setEntries).catch(e=>notify(e.message));
        },
      );
      side.open(doc);
      sideSession.current = side;
      pendingSideNode.current = node;
      setCompanion({...doc, viewId: crypto.randomUUID()});
    });
  }

  function revealSource(node) {
    if (!inBook(node.file)) return;
    if (file?.name === node.file) setSourceTarget({...node});
    else run(async () => {
      await openFile(node.file);
      setSourceTarget({...node});
    });
  }

  async function run(action, allowExecution = false, propagate = false) {
    if (executing.current && !allowExecution) {
      notify(t("Aguarde a execução ou interrompa o kernel para sair do notebook."));
      return;
    }
    if (lock.current || pane?.ownerLock.current) return;
    lock.current = true;
    // Reading a note has no editable surface to lock. For a fast cache
    // validation skip the intermediate disabled render of the whole window.
    const reading = !split && navigation.current && mode === "read" && file?.kind === "note" && !draft.dirty();
    const pending = reading ? setTimeout(() => setBusy(true), 60) : undefined;
    if (!reading) setBusy(true);
    try {
      if (peer.current) await peer.current.flush(allowExecution);
      if (sideSession.current) await sideSession.current.flush();
      await draft.flush();
      await flushPdfAutosaves();
      await action();
    } catch (error) {
      if (propagate) throw error;
      notify(error.message);
      setFormError(error.message);
    } finally {
      clearTimeout(pending);
      lock.current = false;
      setBusy(false);
      const next = afterNavigation.current;
      afterNavigation.current = null;
      if (closeRequested.current) {
        closeRequested.current = false;
        setTimeout(() => commands.current("close"), 0);
      } else if (next) setTimeout(next, 0);
    }
  }

  function savePosition() {
    // Save active Markdown scroll position right before leaving current file
    if (scope.current?.id === vault?.id && vault && file?.name) {
      const patch = {};
      if (proseWrapRef.current) {
        patch.previewScrollTop = Math.round(proseWrapRef.current.scrollTop);
      }
      if (editorRef.current) {
        patch.editorScrollTop = Math.round(editorRef.current.scrollTop);
        patch.cursorPos = editorRef.current.selectionStart ?? 0;
        patch.selectionEnd = editorRef.current.selectionEnd;
        patch.selectionDirection = editorRef.current.selectionDirection;
      }
      if (Object.keys(patch).length) {
        patchViewState(scope.current.storageKey, file.name, patch);
      }
    }
  }

  function load(next, editMode = false, recordHistory = true, rememberPrevious = true) {
    if (next && next.name === pane?.primary) {
      pane.focusMain();
      return;
    }
    if (split && (!next || next.name === split.name)) unsplit();
    if (split && next?.name !== file?.name) focusMain();
    savePosition();
    const prevDoc = draft.current();
    if (prevDoc?.name !== next?.name) setAlert(prev => prev?.success ? null : prev);
    if (rememberPrevious && scope.current?.id === vault?.id && prevDoc?.name && prevDoc.name !== next?.name && prevDoc.content !== null && kinds.has(prevDoc.name)) {
      docReadCache.set(`${scope.current.id}::${prevDoc.name}`, { ...prevDoc });
    }
    setHit(null);
    setLinkPrompt(null);
    setPreviewUndo(null);
    closeCompanion();
    setFilesInWorkspace(false);
    setSourceTarget(null);
    draft.open(next);
    setFile(next && { ...next, viewId: crypto.randomUUID() });
    setBody(next?.content ?? "");
    const savedView =
      scope.current?.storageKey && next?.name
        ? getViewState(scope.current.storageKey, next.name)
        : null;
    if (editMode || savedView?.mdMode === "edit") {
      setMode("edit");
    } else if (savedView?.mdMode === "split") {
      setMode("split");
    } else {
      setMode("read");
    }
    setPdfEditMode(Boolean(savedView?.pdfEditMode));
    setMdLayout(resolveLayout(savedView?.mdLayout, describe(next?.kind || inferKind(kinds, next?.name), next?.name)));
    setMdAlign(savedView?.mdAlign || "left");
    setMdFont(savedView?.mdFont || "");
    setMdZoom(clampDocumentZoom(savedView?.mdZoom));
    setMdSpacing(savedView?.mdSpacing || "normal");
    setColumnControls(savedView?.columnControls !== false);
    setActiveColumn(null);
    pendingBlock.current = null;
    setStatus("Salvo no Mac");
    if (next?.name) {
      setSelectedFolder(null);
      setOpenTabs((tabs) =>
        tabs.includes(next.name) ? tabs : [...tabs, next.name],
      );
      if (recordHistory) {
        setHistory(prev => {
          const base = prev.paths.slice(0, prev.index + 1);
          if (base.at(-1) === next.name) return prev;
          const paths = [...base, next.name].slice(-40);
          return { paths, index: paths.length - 1 };
        });
      }
    }
  }

  async function readDocument(fileName, request) {
    const owner = scope.current;
    const key = owner.id + "::" + fileName;
    const cached = docReadCache.get(key);
    const stale = () => scope.current !== owner || (request && navigation.current !== request);
    let read;
    try {
      read = await api.openDocument(owner.id, fileName, cached?.revision);
    } catch (error) {
      if (stale()) return false;
      throw error;
    }
    if (stale()) return false;
    const next = read.unchanged ? cached : read;
    if (next.content !== null) docReadCache.set(key, next);
    return next;
  }

  async function openFile(fileName, editMode = false, recordHistory = true, request = null, rememberPrevious = true) {
    const next = await readDocument(fileName, request);
    if (!next) return false;
    load(next, editMode, recordHistory, rememberPrevious);
    revealParents(fileName);
    return true;
  }

  function revealParents(fileName) {
    collapse(old => {
      const dirs = [...old].filter(dir => !fileName.startsWith(dir + "/"));
      return dirs.length === old.size ? old : new Set(dirs);
    });
  }

  async function loadSnippets(vaultId) {
    try {
      const list = await api.listSnippets(vaultId);
      if (vaultId === scope.current.id) setSnippets(list);
    } catch {
      if (vaultId === scope.current.id) setSnippets([]);
    }
  }

  async function openVault(next) {
    setLanguage(next.language);
    document.documentElement.lang = next.language;
    setReadyVault(null);
    load(null, false, false);
    flushViewState();
    invalidatePdfCache();
    docReadCache.clear();
    scope.current = next;
    setVault(next);
    setEntries([]);
    setOpenTabs([]);
    setHistory({ paths: [], index: -1 });
    setSelectedFolder(null);
    setBookmarks(loadBookmarks(next.storageKey));
    setSnippets([]);
    setRetryTrash(null);
    setShowInspector(false);
    setMovePreview(null);
    setVersions(null);
    setModal("");
    setCtxMenu(null);
    setPaletteOpen(false);
    setSearchMode("name");
    setBacklinks([]);
    notify("");
    setFolderColors(readFolderColors(next.storageKey));
    setFolderHighlights(readFolderHighlights(next.storageKey));
    setFolderOrder(readFolderOrder(next.storageKey));
    setDraggedEntry(null);
    setDragOverTarget(null);
    search("");
    setContentMatches([]);
    setLimit(60);
    setResultIndex(0);
    collapse(new Set());
    const restored = readSession(next.storageKey);
    const books = readLibrary(next.storageKey, t("Geral"));
    libraryRef.current = books;
    setLibrary(books);
    lastByBook.current = { ...restored.lastByBook };
    const tabs = [...new Set((restored.tabs || []).filter(name => typeof name === "string"))];
    const localTabs = tabs.filter(name => ownerOf(books, name) === books.active);
    const active = localTabs.includes(restored.active) ? restored.active : localTabs.at(-1);
    setResume(restored.enabled !== false);
    const listing = api.list(next.id);
    // Attach an error handler while the independent active read is in flight.
    listing.catch(() => {});
    void loadSnippets(next.id);
    // Start reading the last document independently of directory enumeration.
    // Only the main process resolves and validates the path from the session.
    const early = active && await api.openDocument(next.id, active).catch(() => null);
    if (scope.current !== next) return;
    if (early) {
      setOpenTabs(tabs);
      setEntries([{ name: active, kind: early.kind }]);
      load(early, false, false);
      setHistory({ paths: [active], index: 0 });
    }
    const files = await listing;
    if (scope.current !== next) return;
    setEntries(files);
    const paths = new Set(files.filter(e => e.kind !== "folder").map(e => e.name));
    const dirs = new Set(files.filter(e => e.kind === "folder").map(e => e.name));
    const existing = tabs.filter(name => paths.has(name));
    setOpenTabs(existing);
    if (!early || !paths.has(early.name)) {
      const localFiles = bookEntries(books, files);
      const recent = localTabs.filter(name => paths.has(name) && name !== active);
      const first = recent.at(-1) || localFiles.find(e => e.name === "Primeiros passos.md" && e.name !== active)?.name ||
        localFiles.find(e => e.kind === "note" && e.name !== active)?.name ||
        localFiles.find(e => e.kind !== "folder" && e.name !== active)?.name;
      setHistory({ paths: [], index: -1 });
      if (first) await openFile(first);
      else if (early) load(null, false, false);
      if (active) notify(t(paths.has(active) ? "Não foi possível abrir o arquivo." : "O arquivo foi movido ou excluído no Finder."));
    }
    const savedSplit = restored.split;
    if (savedSplit && early && paths.has(active) && savedSplit.other !== active &&
        localTabs.includes(savedSplit.other) && paths.has(savedSplit.other)) {
      const other = await api.openDocument(next.id, savedSplit.other).catch(() => null);
      if (other && scope.current === next) {
        setSplit({ name: other.name, initial: other, side: savedSplit.side === "left" ? "left" : "right" });
        if (Number.isFinite(savedSplit.ratio)) setRatio(Math.max(25, Math.min(75, savedSplit.ratio)));
      }
    }
    if (scope.current !== next) return;
    collapse(new Set((restored.collapsed || []).filter(name => dirs.has(name))));
    setReadyVault(next.id);
  }

  useEffect(() => {
    if (pane || !vault || readyVault !== vault.id || scope.current?.id !== vault.id) return;
    lastByBook.current[library.active] = focusedName;
    const layout = split && {
      other: peerFocused ? file?.name : split.name,
      side: peerFocused ? opposite(split.side) : split.side,
      ratio,
    };
    writeSession(vault.storageKey, resume, allTabs, focusedName, collapsed, lastByBook.current, layout);
  }, [vault, readyVault, resume, allTabs, focusedName, collapsed, library.active,
    split, peerFocused, file?.name, ratio]);

  useEffect(() => {
    if (vault && file?.kind !== "folder" && file?.name && /\.(md|markdown)$/i.test(file.name))
      patchViewState(vault.storageKey, file.name, { mdMode: mode });
  }, [vault, file?.name, mode]);

  const previousTabs = useRef([]);
  useEffect(() => {
    for (const name of previousTabs.current) {
      if (/\.ipynb$/i.test(name) && !allTabs.includes(name) && vault)
        api.stopPython(vault.id, name).catch(() => {});
    }
    previousTabs.current = allTabs;
  }, [allTabs, vault]);

  function claimLegacy() {
    const paths = new Set(allEntries.map(entry => entry.name));
    importLegacyState(vault.name, vault.storageKey, paths);
    const old = loadBookmarks(vault.name).filter(name => paths.has(name));
    const favorites = [...new Set([...bookmarks, ...old])];
    saveBookmarks(vault.storageKey, favorites);
    saveBookmarks(vault.name, []);
    setBookmarks(favorites);
    setModal("");
    notify(t("Preferências importadas. Reabra o arquivo para aplicá-las."), true);
  }

  useEffect(() => {
    if (!pane) run(async () => {
      const current = await api.current();
      await openVault(current);
      if (sessionStorage.getItem("storageChanged") === current.storage) {
        sessionStorage.removeItem("storageChanged");
        notify(t("Pasta alterada e arquivos verificados."), true);
      }
    });
  }, []);

  // Prefer the recent session over speculative loading on every launch.
  const warmPdf = openTabs.some(name => /\.pdf$/i.test(name));
  useEffect(() => {
    if (!warmPdf || !readyVault) return;
    const handle = requestIdleCallback(() => import("./PdfAnnotator").catch(() => {}));
    return () => cancelIdleCallback(handle);
  }, [warmPdf, readyVault]);

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const listen = (e) => setSystemDark(e.matches);
    media.addEventListener("change", listen);
    return () => media.removeEventListener("change", listen);
  }, []);

  useEffect(() => {
    if (!pane) localStorage.setItem("appearance", JSON.stringify(prefs));
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.dataset.preset = prefs.preset || "paper";
  }, [prefs, dark]);

  function updateMdFormat(patch) {
    if (patch.mdLayout !== undefined) setMdLayout(patch.mdLayout);
    if (patch.mdAlign !== undefined) setMdAlign(patch.mdAlign);
    if (patch.mdSpacing !== undefined) setMdSpacing(patch.mdSpacing);
    if (patch.mdFont !== undefined) setMdFont(patch.mdFont);
    if (patch.mdZoom !== undefined) setMdZoom(patch.mdZoom);
    if (vault?.storageKey && file?.name) {
      patchViewState(vault.storageKey, file.name, patch);
    }
  }

  // Restore saved Markdown scroll & cursor position when opening or switching mode
  useEffect(() => {
    if (!vault?.storageKey || !file?.name || inferKind(kinds, file.name) !== "note")
      return;
    const saved = getViewState(vault.storageKey, file.name);
    if (!saved) return;
    const raf = requestAnimationFrame(() => {
      if (proseWrapRef.current && Number.isFinite(saved.previewScrollTop)) {
        proseWrapRef.current.scrollTop = saved.previewScrollTop;
      }
      if (editorRef.current && Number.isFinite(saved.editorScrollTop)) {
        editorRef.current.scrollTop = saved.editorScrollTop;
      }
      if (
        editorRef.current &&
        mode !== "read" &&
        Number.isFinite(saved.cursorPos)
      ) {
        const pos = Math.min(saved.cursorPos, editorRef.current.value.length);
        editorRef.current.setSelectionRange(pos, saved.selectionEnd ?? pos, saved.selectionDirection ?? "none");
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [vault?.storageKey, file?.viewId, mode]);

  // Refresh real backlinks whenever active file or inspector changes
  useEffect(() => {
    if (!vault || !file?.name || !showInspector) {
      setBacklinks([]);
      return;
    }
    let active = true;
    api
      .backlinks(vault.id, file.name)
      .then((list) => {
        if (active) setBacklinks(list.filter(item => kinds.has(item.name)));
      })
      .catch(() => {
        if (active) setBacklinks([]);
      });
    return () => {
      active = false;
    };
  }, [vault, file?.name, showInspector, entries, indexVersion]);

  const pending = searchState?.query !== query || searchState?.limit !== limit;
  useEffect(() => {
    setContentMatches([]);
    setSearchState(null);
    if (!vault || searchMode !== "content" || !query.trim()) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const results = await api.searchContent(vault.id, query.trim(), limit+1, searchScope(library));
        if (!active) return;
        setContentMatches(results.slice(0,limit));
        setSearchState({query,limit,more:results.length>limit});
      } catch (error) {
        if (active) setSearchState({query,limit,error:error.message});
      }
    }, 65);
    return () => {
      active = false;
      clearTimeout(timer);
      api.cancelSearch(vault.id).catch(()=>{});
    };
  }, [vault, searchMode, query, limit, indexVersion, library]);

  function chooseHit(match) {
    if (!match || pending) return;
    run(async () => {
      docReadCache.delete(vault.id+"::"+match.name);
      await openFile(match.name);
      setHit({...match,term:query.trim()});
    });
  }
  function searchKey(e) {
    if (searchMode !== "content" || !contentMatches.length || pending) return;
    if (e.key === "Enter") {
      e.preventDefault();
      chooseHit(contentMatches[resultIndex]);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = contentMatches.length;
      const next = (resultIndex + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      setResultIndex(next);
      document.querySelectorAll(".search-hit")[next]?.scrollIntoView({ block:"nearest" });
    }
  }

  function persistLibrary(next, afterDiskChange = false) {
    if (next === libraryRef.current) return;
    try {
      localStorage.setItem("solaris:books:" + scope.current.storageKey, JSON.stringify(next));
    } catch {
      const message = t("Não foi possível salvar os Books neste Mac.");
      if (!afterDiskChange) throw new Error(message);
      // The file is already on disk. Keep it visible even if preferences are full.
      notify(message);
    }
    libraryRef.current = next;
    setLibrary(next);
  }

  function registerCreated(names, id = library.active) {
    if (pane) return pane.registerCreated(names, id);
    persistLibrary(assignRoots(libraryRef.current, names, id), true);
  }

  async function refreshCreated(names) {
    registerCreated(names);
    setEntries(await api.list(vault.id));
  }

  function inBook(path) {
    const current = libraryRef.current;
    if (!path) return false;
    if (ownerOf(current, path) === current.active) return true;
    notify(t("Este arquivo pertence a outro Book."));
    return false;
  }

  function editBook(id = null) {
    setEditingBook(id);
    setFormError("");
    setModal("book");
  }

  // Flush the outgoing editor before committing the switch. Reuse the index
  // and document cache, reading at most the incoming active tab.
  const changeBooks = useAction((update, message) => {
    if (navigation.current) {
      afterNavigation.current = () => changeBooks(update, message);
      return;
    }
    run(async () => {
      const before = libraryRef.current;
      const next = update(before);
      const belongs = path => path && ownerOf(next, path) === next.active;
      const current = draft.current()?.name;
      const switching = before.active !== next.active;
      const leave = !belongs(current) && (switching || Boolean(current));
      let doc = null;
      if (leave) {
        const last = lastByBook.current[next.active];
        const target = belongs(last) && allTabs.includes(last) ? last : allTabs.findLast(belongs);
        if (target) {
          try { doc = await readDocument(target); }
          catch (error) { notify(error.message); }
        }
      }
      persistLibrary(next);
      if (split && (switching || !belongs(split.name))) unsplit();
      if (leave) load(doc, false, false);
      if (switching) bookHistories.current.set(before.active, { paths: history, index: historyIndex });
      if (switching || leave || next.roots !== before.roots) {
        const name = leave ? doc?.name : current;
        const previous = switching ? bookHistories.current.get(next.active) : { paths: history, index: historyIndex };
        const paths = previous?.paths.filter(belongs) || [];
        if (name && !paths.includes(name)) paths.push(name);
        const index = previous && paths[previous.index] === name ? previous.index : paths.lastIndexOf(name);
        setHistory(name ? { paths, index } : { paths: [], index: -1 });
      }
      if (switching || leave) {
        setSelectedFolder(null);
        setRetryTrash(null);
        setAlert(prev => prev?.success ? null : prev);
        setBacklinks([]);
        setLinkPrompt(null);
        setPaletteOpen(false);
        search("");
        setLimit(60);
        setResultIndex(0);
      }
      if (selectedFolder && !belongs(selectedFolder)) setSelectedFolder(null);
      if (companion && !belongs(companion.name)) closeCompanion();
      setModal("");
      setCtxMenu(null);
      if (message) notify(message, true);
    });
  });

  function saveBook(book, picked) {
    changeBooks(current => {
      const books = editingBook ? current.books.map(b => b.id === book.id ? book : b) : [...current.books, book];
      return assignRoots({ ...current, books, active: book.id }, picked);
    });
  }

  const selectBook = useAction(id => {
    if (id !== library.active && library.books.some(book => book.id === id))
      changeBooks(current => ({ ...current, active: id }));
  });

  function moveToBook(paths, id) {
    setDraggedEntry(null);
    setDragOverTarget(null);
    if (paths.some(parent)) {
      notify(t("Arraste a pasta principal ou mova o item para a raiz antes de trocar de Book."));
      return;
    }
    const destination = library.books.find(book => book.id === id);
    changeBooks(current => assignRoots(current, paths, id), paths.length === 1
      ? t("“{0}” movido para “{1}”.", paths[0], destination.name)
      : t("{0} itens movidos para “{1}”.", paths.length, destination.name));
  }

  useEffect(() => {
    function shortcut(event) {
      if (modal || paletteOpen || document.querySelector("dialog[open]") || !readyVault || !event.metaKey || event.altKey || event.ctrlKey || event.shiftKey ||
          !/^[1-9]$/.test(event.key)) return;
      const book = library.books[Number(event.key) - 1];
      if (!book) return;
      event.preventDefault();
      selectBook(book.id);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [modal, paletteOpen, readyVault, library.books, selectBook]);

  function defaultTargetFolder() {
    if (selectedFolder !== null) return selectedFolder;
    return parent(file?.name);
  }

  function notebookChoice(folder) {
    return { label: t("Novo notebook Jupyter (.ipynb)"), icon: NotebookPen,
      onClick: () => newItem("notebook", folder) };
  }

  function boardChoices(folder) {
    return [
      { label: t("Novo Canvas"), icon: Workflow, onClick: () => newItem("board", folder, "canvas") },
      { label: t("Novo Board"), icon: LayoutGrid, onClick: () => newItem("board", folder, "grid") },
      { label: t("Novo Scroll (Páginas)"), icon: ScrollText, onClick: () => newItem("board", folder, "pages") },
    ];
  }

  function latexItem(folder) {
    return { label: t("Novo LaTeX (.tex)"), icon: Sigma, onClick: () => newItem("latex", folder) };
  }

  function newItem(kind, targetFolder = defaultTargetFolder(), layout) {
    if (kind === "folder") {
      setName("");
      setFolder(targetFolder);
      setFormError("");
      setModal("folder");
      return;
    }
    run(async () => {
      const doc = await createDocument(targetFolder, kind, layout);
      if (layout === "canvas") patchViewState(vault.storageKey, doc.name, { navigation: true });
      search("");
      revealParents(doc.name);
      if (kind === "note") firstFocus.current = doc.name;
      load(doc, kind === "note");
    });
  }

  useLayoutEffect(() => {
    if (!busy && firstFocus.current && firstFocus.current === file?.name) {
      firstFocus.current = null;
      editorRef.current?.focus();
    }
  }, [file?.name, busy]);

  function createFolder(e) {
    e.preventDefault();
    run(async () => {
      const base = name.trim();
      if (!base || /[/\\]/.test(base) || base.startsWith("."))
        throw new Error(t("Informe um nome de pasta válido."));
      const path = folder ? folder + "/" + base : base;
      checkDestination(path);
      if (allEntries.some((entry) => entry.name === path))
        throw new Error(t("Esse nome já existe nesta pasta."));
      await api.create(vault.id, path, "folder");
      await refreshCreated([path]);
      search("");
      collapse((old) => new Set([...old].filter((dir) => !path.startsWith(dir + "/"))));
      setModal("");
    });
  }

  function renameFromTitle(value, target = file) {
    if (pane) return pane.rename(value, file);
    const base = value.trim();
    const extension = leaf(target.name).slice(fileStem(target.name).length);
    if (base === fileStem(target.name)) return;
    run(async () => {
      if (!base || /[/\\]/.test(base) || base.startsWith("."))
        throw new Error(t("Informe um nome de arquivo válido."));
      if (draft.current()?.name !== target.name && peer.current?.name() !== target.name)
        throw new Error(t("O arquivo aberto mudou. Confira o título antes de renomear."));
      const renamed = extension && base.toLowerCase().endsWith(extension.toLowerCase())
        ? base.slice(0, -extension.length) + extension
        : base + extension;
      const folder = parent(target.name);
      await applyRenameOrMove(target.name, folder ? folder + "/" + renamed : renamed);
    });
  }

  function openManageModal(entry) {
    setManageTarget(entry);
    setName(leaf(entry.name));
    setFolder(parent(entry.name));
    setFormError("");
    setModal("manage");
  }

  useEffect(() => {
    const field = renameFieldRef.current;
    if (modal !== "manage" || !field) return;
    field.focus();
    const end = manageTarget.kind === "folder" ? field.value.length : fileStem(manageTarget.name).length;
    field.setSelectionRange(0, end);
  }, [modal, manageTarget]);

  function pdfRenameItem(path) {
    return {
      label: t("Renomear pelo título"),
      icon: WandSparkles,
      disabled: busy,
      onClick: () => run(() => renamePdfByTitle(path)),
    };
  }

  async function renamePdfByTitle(path) {
    const progress = { message: t("Lendo o título do PDF…") };
    const timer = setTimeout(() => setAlert(progress), 400);
    try {
      const [{ pdfRenameProposal }, data] = await Promise.all([
        import("./readPdfTitle"),
        api.readPdfForMarkup(vault.id, path),
      ]);
      const item = await pdfRenameProposal(path, data);
      if (!item.to) return notify(item.reason, item.unchanged);
      await applyRenameOrMove(path, item.to, item.pdfRevision);
    } finally {
      clearTimeout(timer);
      setAlert(prev => prev === progress ? null : prev);
    }
  }

  async function renameFolderPdfs(folder) {
    const files = (await api.list(vault.id))
      .filter(entry => entry.kind === "pdf" && parent(entry.name) === folder)
      .map(entry => entry.name);
    if (!files.length) return notify(t("Não há PDFs diretamente nesta pasta."));
    const { scanPdfTitles } = await import("./readPdfTitle");
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const { proposals, skipped } = await scanPdfTitles(
      files, name => api.readPdfForMarkup(vault.id, name),
      index => setAlert({ message: t("Lendo PDF {0} de {1}…", index, files.length), cancel }),
      controller.signal,
    );
    if (controller.signal.aborted) return notify(t("Renomeação cancelada. Nenhum PDF foi alterado."), true);
    if (!proposals.length) return showPdfReport([], skipped);
    setAlert({ message: t("Verificando nomes e referências…") });
    const plan = await api.planPdfRenames(vault.id, folder, proposals);
    for (const { from, to } of plan.conflicts)
      skipped.push({ from, reason: t("O nome “{0}” já está em uso.", leaf(to)) });
    if (!plan.moves.length) return showPdfReport([], skipped);
    await reviewOrMove({ ...plan, skipped });
  }

  function showPdfReport(moves, skipped, id) {
    setAlert({
      message: t("PDFs renomeados ({0}/{1})", moves.length, moves.length + skipped.length),
      report: { moves, skipped },
      success: true,
      undo: id,
    });
  }

  async function applyRenameOrMove(oldPath, targetPath, pdfRevision) {
    if (targetPath === oldPath) return;
    const plan = await api.planMove(vault.id, oldPath, targetPath, pdfRevision);
    await reviewOrMove(plan);
  }

  async function reviewOrMove(plan) {
    if (plan.changes.length || plan.ambiguous) {
      if (plan.batch) setAlert(null);
      setMovePreview(plan);
      setFormError("");
      setModal("movePreview");
      return;
    }
    await finishMove(plan);
  }

  function forgetDocument(name) {
    const key = vault.id + "::" + name;
    docReadCache.delete(key);
    docReadCache.clearPrefix(key + "/");
  }

  async function finishMove({ id, skipped }, update=true, undo=false) {
    const { moves, batch, updated: modified } = await api.commitMove(vault.id,id,update,undo);
    setModal("");
    const updated = await api.list(vault.id);
    setEntries(updated);
    const remap = remapForMoves(moves);
    const targetPath = moves[0].to;
    if (split && (remap(split.name) !== split.name || modified.includes(split.name))) {
      peer.current?.relocate(remap(split.name));
      if (modified.includes(split.name)) peer.current?.load(await api.read(vault.id, remap(split.name)));
    }
    if (companion && (remap(companion.name)!==companion.name || modified.includes(companion.name)))
      closeCompanion();
    if (!batch) {
      let nextLibrary = libraryRef.current, ranks = folderOrder;
      for (const { from, to } of moves) {
        nextLibrary = relocateRoot(nextLibrary, from, to);
        ranks = relocateFolderOrder(ranks, from, to);
      }
      persistLibrary(nextLibrary, true);
      collapse(old => new Set([...old].map(remap)));
      setSelectedFolder((dir) => dir && remap(dir));
      const renamedColors = Object.fromEntries(Object.entries(folderColors).map(([path, color]) => [remap(path), color]));
      setFolderColors(renamedColors);
      saveFolderColors(vault.storageKey, renamedColors);
      const renamedHighlights = Object.fromEntries(
        Object.entries(folderHighlights).map(([path, hl]) => [remap(path), hl]),
      );
      setFolderHighlights(renamedHighlights);
      saveFolderHighlights(vault.storageKey, renamedHighlights);
      changeFolderOrder(ranks);
    }
    setOpenTabs((tabs) => tabs.map(remap));
    setHistory(prev => ({ ...prev, paths: prev.paths.map(remap) }));
    setBookmarks((prev) => {
      const next = prev.map(remap);
      if (vault) saveBookmarks(vault.storageKey, next);
      return next;
    });
    if (vault) {
      renameViewState(vault.storageKey, remap);
      for (const { from } of moves) {
        invalidatePdfCache(vault.id, from);
        forgetDocument(from);
      }
      for (const name of modified) forgetDocument(name);
    }
    const active = draft.current();
    if (active && remap(active.name) !== active.name) {
      const nextName = remap(active.name);
      draft.relocate(nextName);
      setFile((old) => ({ ...old, name: nextName }));
      collapse((old) => new Set([...old].filter((dir) => !nextName.startsWith(dir + "/"))));
    }
    if (active && modified.includes(active.name)) {
      load(await api.read(vault.id,active.name),false,false);
    }
    if (batch) {
      if (undo) return notify(t("Os PDFs voltaram aos nomes anteriores."), true);
      return showPdfReport(moves, skipped, id);
    }
    selection.clear();
    const message = moves.length > 1
      ? t("{0} itens movidos.", moves.length)
      : t("Movido/renomeado para ") + targetPath + ".";
    setAlert({ message, success: true, undo: undo ? null : id });
  }

  function submitRenameOrMove(e) {
    e.preventDefault();
    if (!manageTarget) return;
    run(async () => {
      const base = name.trim();
      if (!base || /[/\\]/.test(base) || base.startsWith("."))
        throw new Error(t("Informe um nome válido."));
      const targetPath = folder ? folder + "/" + base : base;
      setModal("");
      await applyRenameOrMove(manageTarget.name, targetPath);
    });
  }

  function openMoveSelection(paths) {
    setMoveTargets(paths);
    setFolder("");
    setFormError("");
    setModal("moveSelection");
  }

  function moveItems(paths, destination) {
    run(async () => {
      const plan = await api.planSelectionMove(vault.id, paths, destination);
      if (plan) await reviewOrMove(plan);
      else setModal("");
    });
  }

  const trashItems = useAction(paths => {
    if (navigation.current) {
      afterNavigation.current = () => trashItems(paths);
      return;
    }
    run(async () => {
      const removed = new Set(), failed = [];
      for (const name of selectionRoots(paths)) {
        try {
          await api.trash(vault.id, name);
          removed.add(name);
        } catch (error) {
          const message = error.message.replace(/^Error invoking remote method .*?: Error: /, "");
          failed.push({ name, message });
        }
      }
      setModal("");
      setRetryTrash(failed.length ? {
        names: failed.map(item => item.name), vaultId: vault.id,
        message: failed.length === 1 ? failed[0].message : t("{0} itens não foram movidos para a Lixeira.", failed.length),
      } : null);
      if (!removed.size) return;

      const gone = name => Boolean(selectedAncestor(removed, name));
      const keep = name => !gone(name);
      const filterSettings = values => Object.fromEntries(Object.entries(values).filter(([name]) => keep(name)));
      if (split && gone(split.name)) unsplit();
      if (companion && gone(companion.name)) closeCompanion();
      setEntries(await api.list(vault.id));
      const current = libraryRef.current;
      persistLibrary(assignRoots(current, [...removed], current.books[0].id), true);
      setOpenTabs(tabs => tabs.filter(keep));
      setSelectedFolder(dir => gone(dir) ? null : dir);
      collapse(old => new Set([...old].filter(keep)));
      setBookmarks(prev => {
        const next = prev.filter(keep);
        saveBookmarks(vault.storageKey, next);
        return next;
      });
      const colors = filterSettings(folderColors), highlights = filterSettings(folderHighlights);
      setFolderColors(colors);
      saveFolderColors(vault.storageKey, colors);
      setFolderHighlights(highlights);
      saveFolderHighlights(vault.storageKey, highlights);
      changeFolderOrder(filterSettings(folderOrder));
      deleteViewState(vault.storageKey, removed);
      for (const name of removed) {
        invalidatePdfCache(vault.id, name);
        forgetDocument(name);
      }
      if (gone(draft.current()?.name)) {
        const next = openTabs.findLast(keep);
        if (next) await openFile(next, false, false, null, false);
        else load(null, false, false, false);
      }
      const active = draft.current()?.name;
      setHistory(prev => {
        const paths = prev.paths.filter(keep);
        const index = prev.paths[prev.index] === active
          ? prev.paths.slice(0, prev.index + 1).filter(keep).length - 1
          : paths.lastIndexOf(active);
        return { paths, index };
      });
      notify(removed.size === 1 ? t("Movido para a Lixeira: ") + [...removed][0]
        : t("{0} itens movidos para a Lixeira.", removed.size), true);
    });
  });

  function duplicateItems(paths) {
    run(async () => {
      const copies = [];
      try {
        for (const path of paths) copies.push((await api.duplicate(vault.id, path)).name);
      } finally {
        if (copies.length) await refreshCreated(copies);
      }
      if (paths.length === 1) {
        await openFile(copies[0]);
        notify(t("Duplicado como ") + copies[0] + ".", true);
      } else notify(t("{0} arquivos duplicados.", copies.length), true);
    });
  }

  function toggleBookmark(targetName) {
    if (!vault || !targetName) return;
    setBookmarks((prev) => {
      const exists = prev.includes(targetName);
      const next = exists
        ? prev.filter((b) => b !== targetName)
        : [targetName, ...prev];
      saveBookmarks(vault.storageKey, next);
      notify(
        exists
          ? t("Removido dos favoritos: ") + leaf(targetName)
          : t("Adicionado aos favoritos: ") + leaf(targetName), true,
      );
      return next;
    });
  }

  function copyText(text, message) {
    navigator.clipboard
      ?.writeText(text)
      .then(() => notify(message, true))
      .catch(() => notify(t("Não foi possível copiar para a área de transferência.")));
  }

  function collapseFolders(hide) {
    collapse(old => {
      const next = new Set(old);
      for (const name of expandableFolders) {
        if (hide) next.add(name);
        else next.delete(name);
      }
      return next;
    });
  }

  function checkDestination(path) {
    const root = path.split("/")[0];
    if (allEntries.some(e => e.name === root) && ownerOf(library, root) !== library.active)
      throw new Error(t("Esse destino pertence a outro Book. Escolha outro nome ou pasta."));
  }

  function toggleAllFolders() {
    if (!expandableFolders.size) return;
    const allCollapsed = [...expandableFolders].every((name) => collapsed.has(name));
    collapseFolders(!allCollapsed);
  }

  function openExportModal(targetFile = file) {
    if (!targetFile || !describe(inferKind(kinds, targetFile.name), targetFile.name).export) return;
    if (inferKind(kinds, targetFile.name) === "pdf") {
      return run(async () => {
        const buildPdf = annotatedPdfExportRef.current;
        if (!buildPdf) throw new Error(t("Aguarde o PDF terminar de carregar."));
        const bytes = await buildPdf();
        const saved = await api.saveAnnotatedPdf(vault.id, targetFile.name, bytes);
        if (!saved) return;
        await refreshCreated(saved.newRoot ? [saved.name] : []);
        notify(t("Cópia anotada salva em ") + saved.name, true);
      });
    }
    const stem = title(targetFile.name);
    setName(stem);
    setFolder(parent(targetFile.name));
    setExportFormat("pdf");
    setFormError("");
    setModal("export");
  }

  function submitExport(e) {
    e.preventDefault();
    if (!file) return;
    run(async () => {
      let base = name.trim();
      if (!base || /[/\\]/.test(base) || base.startsWith("."))
        throw new Error(t("Informe um nome válido para exportação."));
      const ext = exportFormat === "pdf" ? ".pdf" : ".html";
      if (!base.toLowerCase().endsWith(ext)) base += ext;
      const cleanFolder = folder.trim().replace(/^\/+|\/+$/g, "");
      const targetPath = cleanFolder ? cleanFolder + "/" + base : base;
      checkDestination(targetPath);
      const currentKind = inferKind(kinds, file.name);
      const grid = document.querySelector(".board-bento");

      const { buildExportHtml } = await import("./exporter");
      const htmlDoc = await buildExportHtml({
        kind: currentKind,
        name: file.name,
        body: draft.materialize(),
        vault: vault.id,
        prefs,
        entries, exportName:targetPath,
        format:{pageLayout:mdLayout,textAlign:mdAlign,fontOverride:mdFont},
        gridFrame: grid && {
          boxes: measureGridBoxes(grid),
          gap: getComputedStyle(grid).gap,
          width:grid.offsetWidth, height:grid.offsetHeight,
          columns:getComputedStyle(grid).gridTemplateColumns,
          rows:getComputedStyle(grid).gridTemplateRows,
        },
      });
      const result =
        exportFormat === "pdf"
          ? await api.exportPdf(vault.id, targetPath, htmlDoc)
          : await api.exportHtml(vault.id, targetPath, htmlDoc);
      await refreshCreated([result.name.split("/")[0]]);
      setModal("");
      await openFile(result.name);
      notify(t("Exportado com sucesso em ") + result.name, true);
    });
  }

  function pinToBoard(boardPath, nodeSpec) {
    if (pane) return pane.pinToBoard(boardPath, nodeSpec);
    run(async () => {
      const [doc, { parseBoard }] = await Promise.all([api.read(vault.id, boardPath), import("./Board")]);
      const parsed = parseBoard(doc.content);
      if (!parsed) throw new Error(t("Não foi possível ler o quadro de destino."));
      if (nodeSpec.plot) {
        const response = await fetch(nodeSpec.plot);
        const saved = await api.savePastedImage(vault.id, parent(boardPath), {
          bytes: new Uint8Array(await response.arrayBuffer()),
          mime: response.headers.get("content-type"), name: nodeSpec.title,
        });
        nodeSpec = { ...nodeSpec, file: saved.name };
        await refreshCreated([saved.name]);
      }
      const size = { width: nodeSpec.plot ? 560 : 380, height: 320 };
      parsed.nodes.push({
        id: "box-" + crypto.randomUUID().slice(0, 8),
        type: nodeSpec.type,
        title: nodeSpec.title,
        file: nodeSpec.file,
        ...size,
        ...freePosition(parsed.nodes, size),
        text: "",
        scene: null,
        caption: "",
        allowScripts: false,
      });
      const pinned = await api.save(
        vault.id,
        boardPath,
        JSON.stringify(parsed, null, 2),
        doc.revision,
      );
      docReadCache.delete(vault.id + "::" + boardPath);
      if (pinned.conflict) {
        await refreshCreated([pinned.name]);
        await openFile(pinned.name);
        notify(t("O arquivo mudou no disco. Suas alterações foram salvas em ") + pinned.name);
        return;
      }
      await openFile(boardPath);
      notify(t("\"{0}\" fixado no quadro {1}.", nodeSpec.title, boardPath), true);
    });
  }

  const placeTab = useAction((name, side) => {
    if (!file || !openTabs.includes(name)) return;
    const primary = name === file.name;
    if (split && (primary || name === split.name)) {
      setSplit({ ...split, side: primary ? opposite(side) : side });
      setPeerFocused(!primary);
      return;
    }
    const other = primary
      ? history.slice(0, historyIndex).findLast(path => path !== name && openTabs.includes(path))
        ?? openTabs.findLast(path => path !== name)
      : name;
    if (!other) {
      notify(t("Abra outra aba para dividir a tela."));
      return;
    }
    run(async () => {
      const next = await readDocument(other);
      if (!next) return;
      if (split && side !== split.side) load(next);
      else showOther(next, primary ? opposite(side) : side, !primary);
    });
  });
  const drag = useTabDrag(deck, placeTab);
  const mergePanes = useAction(() => run(async () => {
    if (peerFocused && split) await openFile(split.name);
    else unsplit();
  }));
  const tabMenu = useAction((event, name) => {
    event.preventDefault();
    const items = ["left", "right"].map(side => ({
      label: splitLabel(side), icon: Columns2, onClick: () => placeTab(name, side),
    }));
    if (split) items.push({ label: t("Unir painéis"), icon: PanelLeft, onClick: mergePanes });
    if (inferKind(kinds, name) === "pdf") items.push({ type: "separator" }, pdfRenameItem(name));
    setCtxMenu({ x: event.clientX, y: event.clientY, items });
  });

  const closeTab = useAction(tabName => {
    if (pane) return pane.closeTab(tabName);
    if (navigation.current) {
      afterNavigation.current = () => closeTab(tabName);
      return;
    }
    run(async () => {
      const nextTabs = openTabs.filter((t) => t !== tabName);
      if (split?.name === tabName) unsplit();
      if (file?.name === tabName) {
        if (nextTabs.length) {
          const other = nextTabs.findLast(name => name !== split?.name);
          await openFile(other ?? nextTabs.at(-1), false, false);
        } else {
          load(null, false, false);
        }
      }
      setOpenTabs(tabs => tabs.filter(name => name !== tabName));
    });
  });

  const navigate = useAction((targetName, historyTarget = null) => {
    if (pane && targetName === pane.primary) return pane.focusMain();
    if (split && (targetName === split.name || targetName === file?.name)) {
      const secondary = targetName === split.name;
      setPeerFocused(secondary);
      if (secondary) peer.current?.focus();
      else window.focus();
      if (historyTarget != null) setHistory(prev => ({ ...prev, index: historyTarget }));
      return;
    }
    if (split && peerFocused && historyTarget === null && peer.current) {
      if (!inBook(targetName)) return;
      return run(async () => {
        const next = await readDocument(targetName);
        if (next) showOther(next, split.side, true);
      });
    }
    if (executing.current || (lock.current && !navigation.current)) {
      if (executing.current) notify(t("Aguarde a execução ou interrompa o kernel para sair do notebook."));
      return;
    }
    if (!inBook(targetName)) return;
    const inFlight = navigation.current;
    navigation.current = { targetName, historyTarget };
    if (inFlight) return;
    // A second click supersedes a pending read, never an outstanding save.
    run(async () => {
      while (navigation.current) {
        const request = navigation.current;
        if (!await openFile(request.targetName, false, request.historyTarget === null, request)) continue;
        if (request.historyTarget !== null) setHistory(prev => ({ ...prev, index: request.historyTarget }));
        navigation.current = null;
      }
    }).finally(() => { navigation.current = null; });
  });

  function goHistory(delta) {
    const nextIdx = (navigation.current?.historyTarget ?? historyIndex) + delta;
    if (nextIdx < 0 || nextIdx >= history.length) return;
    const targetName = history[nextIdx];
    if (!kinds.has(targetName)) return;
    navigate(targetName, nextIdx);
  }

  async function refreshActive(active) {
    const next = await api.openDocument(vault.id, active.name, active.revision);
    if (!next.unchanged && (next.revision !== active.revision || next.stamp !== active.stamp)) {
      if (next.kind === "pdf") {
        const known = cachedPdfRevision(vault.id, active.name);
        if (known && (await api.readPdfForMarkup(vault.id, active.name, known)).revision === known) {
          active.stamp = next.stamp;
          return;
        }
      }
      load(next, mode === "edit", false);
    }
  }

  function refresh(verify = true) {
    run(async () => {
      const [files] = await Promise.all([
        api.list(vault.id, verify),
        loadSnippets(vault.id),
      ]);
      setEntries((prev) => {
        if (
          prev.length === files.length &&
          prev.every((p, i) => p.name === files[i].name && p.kind === files[i].kind)
        ) {
          return prev;
        }
        return files;
      });
      const paths = new Set(files.map(entry => entry.name));
      setOpenTabs(tabs => tabs.every(name => paths.has(name)) ? tabs : tabs.filter(name => paths.has(name)));
      if (split) {
        if (!paths.has(split.name)) unsplit();
        else await peer.current?.refresh();
      }
      const active = draft.current();
      if (active && paths.has(active.name)) {
        await refreshActive(active);
      } else if (active) {
        forgetDocument(active.name);
        load(null, false, false, false);
        notify(t("O arquivo foi movido ou excluído no Finder."));
      }
    });
  }

  function importFiles(targetFolder = undefined, droppedFiles) {
    run(async () => {
      const dest =
        targetFolder !== undefined ? targetFolder : defaultTargetFolder();
      const { errors, copied } = droppedFiles
        ? await api.importDroppedFiles(vault.id, dest, droppedFiles)
        : await api.importFiles(vault.id, dest);
      await refreshCreated(copied);
      if (droppedFiles && droppedFiles.length > errors.length) {
        collapse(old => new Set([...old].filter(dir => dir !== dest && !dest.startsWith(dir + "/"))));
        const count = droppedFiles.length - errors.length;
        const summary = count === 1 ? t("1 item copiado") : count + t(" itens copiados");
        notify([summary + t(" para ") + (dest || t("a raiz do Book")) + ".", ...errors].join(" · "), !errors.length);
      } else if (errors.length) {
        notify(errors.join(" · "));
      }
    });
  }

  function changeFolderOrder(next) {
    if (next === folderOrder) return;
    setFolderOrder(next);
    saveFolderOrder(vault.storageKey, next);
  }

  function handleTreeDrag(e) {
    let row = e.target.closest(".entry-row");
    // The small gap between tinted rows belongs to the insertion edge,
    // never to the vault root (which would move a nested folder on disk).
    const reorder = draggedEntry?.kind === "folder" && dragPaths.length === 1 &&
      dragPaths[0] === draggedEntry.name && !query.trim();
    if (!row && reorder) {
      for (const offset of [2, -2]) {
        const near = document.elementFromPoint(e.clientX, e.clientY + offset)?.closest(".entry-row");
        if (near?.dataset.folder && e.currentTarget.contains(near) &&
            parent(near.dataset.folder) === parent(draggedEntry.name)) {
          row = near;
          break;
        }
      }
    }
    const dest = row ? row.dataset.folder : "";
    const draggedPath = draggedEntry?.name;
    const external = e.dataTransfer.types.includes("Files");
    if (busy || !vault || dest === undefined || e.target.closest(".search-hit") ||
        (!external && (!draggedPath || dragPaths.some(path => dest === path || dest.startsWith(path + "/"))))) {
      setDragOverTarget(null);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = external ? "copy" : "move";
    let position = "inside";
    if (!external && reorder && dest &&
        parent(draggedPath) === parent(dest)) {
      const { top, height } = row.getBoundingClientRect();
      const y = (e.clientY - top) / height;
      if (y < 0.3) position = "before";
      else if (y > 0.7) position = "after";
    }
    if (e.type === "dragover") {
      if (dragOverTarget?.name !== dest || dragOverTarget.position !== position)
        setDragOverTarget({ name: dest, position });
      return;
    }
    setDragOverTarget(null);
    if (external) {
      const files = Array.from(e.dataTransfer.files);
      if (files.length) importFiles(dest, files);
    } else {
      if (position === "inside") moveItems(dragPaths, dest);
      else changeFolderOrder(reorderFolders(tree, folderOrder, draggedPath, dest, position));
      setDraggedEntry(null);
    }
  }

  async function changeStorage(target, progress) {
    if (executing.current) throw new Error(t("Aguarde a execução ou interrompa o kernel para sair do notebook."));
    const unsubscribe = api.onStorageProgress(progress);
    try {
      await run(async () => {
        savePosition();
        if (flushViewState() === false) throw new Error(t("Não foi possível salvar as preferências de visualização."));
        // Only snapshot this library. Never export the Chromium profile,
        // credentials, Python trust decisions or settings of other libraries.
        const snapshot = target === "icloud" ? {
          version: 1, created: new Date().toISOString(), language, library, bookmarks,
          folderOrder, folderColors, folderHighlights, appearance: prefs,
          session: readSession(vault.storageKey),
          views: JSON.parse(localStorage.getItem("solaris:view-state:v1") || "{}")[vault.storageKey],
          sidebarWidth: localStorage.getItem("solaris:sidebar-width"),
          drawing: Object.fromEntries(["defaults.v1", "panel", "guides"].map(key => [key, localStorage.getItem("solaris.drawing." + key)])),
        } : null;
        sessionStorage.setItem("storageChanged", target);
        await api.changeStorage(vault.id, target, snapshot);
      }, false, true);
    } catch (error) {
      sessionStorage.removeItem("storageChanged");
      throw error;
    } finally {
      unsubscribe();
    }
  }

  function changeLanguage(next) {
    run(async () => {
      await api.setLanguage(next);
      setLanguage(next);
      document.documentElement.lang = next;
      setCtxMenu(null);
      notify("");
      setFormError("");
    });
  }

  function changeFolderColor(path, color) {
    if (color && !isFolderColor(color)) return;
    const next = { ...folderColors, [path]: color };
    if (!color) delete next[path];
    setFolderColors(next);
    saveFolderColors(vault.storageKey, next);
  }

  function changeFolderHighlight(path, rawHighlight) {
    const next = { ...folderHighlights };
    const normalized = normalizeFolderHighlight(rawHighlight);
    if (normalized) next[path] = normalized;
    else delete next[path];
    setFolderHighlights(next);
    saveFolderHighlights(vault.storageKey, next);
  }

  function creationItems(folder) {
    return [
      { type: "header", label: folder ? t("Criar em ") + folder : t("Criar na raiz do Book") },
      { label: t("Nova nota Markdown (.md)"), icon: FileText, onClick: () => newItem("note", folder) },
      ...boardChoices(folder),
      notebookChoice(folder),
      { label: t("Novo desenho (.excalidraw)"), icon: PenTool, onClick: () => newItem("drawing", folder) },
      latexItem(folder),
      { label: t("Novo HTML (.html)"), icon: FileCode2, onClick: () => newItem("html", folder) },
      { label: t("Nova pasta"), icon: FolderPlus, onClick: () => newItem("folder", folder) },
      { type: "separator" },
      { label: t("Importar arquivos…"), icon: Upload, onClick: () => importFiles(folder) },
    ];
  }

  function toggleCreateMenu(event) {
    if (ctxMenu?.trigger) return setCtxMenu(null);
    const trigger = event.currentTarget;
    const rect = trigger.getBoundingClientRect();
    setCtxMenu({
      trigger,
      x: rect.right,
      y: rect.bottom + 4,
      items: [
        ...creationItems(defaultTargetFolder()),
        { type: "separator" },
        { label: t("Expandir ou recolher pastas"), icon: ChevronsDownUp, onClick: toggleAllFolders },
        { label: t("Atualizar arquivos"), icon: RotateCw, onClick: refresh },
      ],
    });
  }

  function openEntryContextMenu(e, entry) {
    e.preventDefault();
    e.stopPropagation();
    const x = e.clientX || e.currentTarget.getBoundingClientRect().right;
    const y = e.clientY || e.currentTarget.getBoundingClientRect().bottom;

    if (!entry) {
      setCtxMenu({
        x,
        y,
        items: [
          ...creationItems(""),
          { type: "separator" },
          {
            label: t("Expandir todas as pastas"),
            icon: ChevronsUpDown,
            onClick: () => collapseFolders(false),
          },
          {
            label: t("Recolher todas as pastas"),
            icon: ChevronsDownUp,
            onClick: () => collapseFolders(true),
          },
        ],
      });
      return;
    }

    const selected = selection.paths.has(entry.name);
    if (!selected) selection.only(entry.name);
    const paths = selected ? selection.roots : [entry.name];
    const bookItems = paths.some(parent) ? [] : library.books
      .filter(book => book.id !== library.active)
      .map(book => ({ label: t("Mover para {0}", book.name), icon: BookOpen,
        onClick: () => moveToBook(paths, book.id) }));
    if (selected && selection.paths.size > 1) {
      const names = [...selection.paths];
      const filesOnly = names.every(name => kinds.get(name) !== "folder");
      const allBookmarked = names.every(name => bookmarks.includes(name));
      setCtxMenu({
        x, y,
        items: [
          { type: "header", label: t("{0} itens selecionados", names.length) },
          { label: t("Mover para pasta…"), icon: FolderInput, onClick: () => openMoveSelection(paths) },
          ...bookItems,
          ...(filesOnly ? [
            { label: t("Duplicar"), icon: Copy, onClick: () => duplicateItems(names) },
            { label: t(allBookmarked ? "Remover dos favoritos" : "Adicionar aos favoritos"), icon: Star, onClick: () => {
              const rest = bookmarks.filter(name => !selection.paths.has(name));
              const next = allBookmarked ? rest : [...names, ...rest];
              setBookmarks(next);
              saveBookmarks(vault.storageKey, next);
            } },
          ] : []),
          { label: t("Copiar caminhos completos"), icon: Copy, onClick: () => run(async () => {
            await api.copyPath(vault.id, names);
            notify(t("Caminhos copiados."), true);
          }) },
          { type: "separator" },
          { label: t("Mover para Lixeira"), icon: Trash2, danger: true, onClick: () => trashItems(paths) },
        ],
      });
      return;
    }
    const copyPathItem = {
      label: t("Copiar caminho completo"),
      icon: Copy,
      onClick: () => run(async () => {
        await api.copyPath(vault.id, entry.name);
        notify(t("Caminho completo copiado."), true);
      }),
    };

    if (entry.kind === "folder") {
      const isCollapsed = collapsed.has(entry.name);
      setCtxMenu({
        x,
        y,
        items: [
          ...bookItems,
          { type: "header", label: t("Criar em ") + leaf(entry.name) },
          {
            label: t("Nova nota (.md)"),
            icon: FileText,
            onClick: () => newItem("note", entry.name),
          },
          ...boardChoices(entry.name),
          notebookChoice(entry.name),
          {
            label: t("Novo desenho (.excalidraw)"),
            icon: PenTool,
            onClick: () => newItem("drawing", entry.name),
          },
          latexItem(entry.name),
          {
            label: t("Novo HTML (.html)"),
            icon: FileCode2,
            onClick: () => newItem("html", entry.name),
          },
          {
            label: t("Nova subpasta"),
            icon: FolderPlus,
            onClick: () => newItem("folder", entry.name),
          },
          {
            label: t("Importar arquivos aqui…"),
            icon: Upload,
            onClick: () => importFiles(entry.name),
          },
          { type: "separator" },
          ...(expandableFolders.has(entry.name) ? [{
            label: isCollapsed ? t("Expandir pasta") : t("Recolher pasta"),
            icon: isCollapsed ? ChevronDown : ChevronRight,
            onClick: () =>
              collapse((old) => {
                const next = new Set(old);
                if (!next.delete(entry.name)) next.add(entry.name);
                return next;
              }),
          }] : []),
          {
            label: t("Renomear / Mover…"),
            icon: FolderInput,
            onClick: () => openManageModal(entry),
          },
          {
            label: t("Renomear PDFs pelo título"),
            icon: WandSparkles,
            disabled: busy,
            onClick: () => run(() => renameFolderPdfs(entry.name)),
          },
          {
            label: t("Cor do ícone da pasta"),
            icon: Palette,
            onClick: () => {
              setManageTarget(entry);
              setModal("folder-color");
            },
          },
          copyPathItem,
          {
            label: t("Mostrar no Finder"),
            icon: FolderOpen,
            onClick: () => run(() => api.reveal(vault.id, entry.name)),
          },
          { type: "separator" },
          {
            label: t("Mover para Lixeira"),
            icon: Trash2,
            danger: true,
            onClick: () => trashItems([entry.name]),
          },
        ],
      });
      return;
    }

    const dir = parent(entry.name);
    const isFav = bookmarks.includes(entry.name);
    const descriptor = describe(entry.kind, entry.name);
    const exportable = descriptor.export && !descriptor.activeExportOnly;
    const wikiName = entry.kind === "note" ? title(entry.name) : leaf(entry.name);

    setCtxMenu({
      x,
      y,
      items: [
        {
          label: t("Abrir"),
          icon: BookOpen,
          onClick: () => navigate(entry.name),
        },
        {
          label: isFav ? t("Remover dos favoritos") : t("Adicionar aos favoritos"),
          icon: Star,
          onClick: () => toggleBookmark(entry.name),
        },
        { type: "separator" },
        ...bookItems,
        { type: "header", label: dir ? t("Criar em ") + leaf(dir) : t("Criar nesta pasta") },
        {
          label: t("Nova nota (.md)"),
          icon: FilePlus2,
          onClick: () => newItem("note", dir),
        },
        ...boardChoices(dir),
        notebookChoice(dir),
        latexItem(dir),
        {
          label: t("Novo desenho (.excalidraw)"),
          icon: PenTool,
          onClick: () => newItem("drawing", dir),
        },
        {
          label: t("Novo HTML (.html)"),
          icon: FileCode2,
          onClick: () => newItem("html", dir),
        },
        { type: "separator" },
        {
          label: t("Duplicar"),
          icon: Copy,
          onClick: () => duplicateItems([entry.name]),
        },
        {
          label: t("Renomear / Mover…"),
          icon: FolderInput,
          onClick: () => openManageModal(entry),
        },
        ...(entry.kind === "pdf" ? [pdfRenameItem(entry.name)] : []),
        copyPathItem,
        {
          label: t("Copiar wikilink"),
          hint: `[[${wikiName}]]`,
          icon: Link2,
          onClick: () => copyText(`[[${wikiName}]]`, t("Copiado: [[{0}]]", wikiName)),
        },
        ...(exportable
          ? [
              {
                label: t("Exportar PDF / HTML…"),
                icon: Download,
                onClick: () => {
                  run(async () => {
                    if (file?.name !== entry.name) await openFile(entry.name);
                    openExportModal({ name: entry.name });
                  });
                },
              },
            ]
          : []),
        {
          label: t("Mostrar no Finder"),
          icon: FolderOpen,
          onClick: () => run(() => api.reveal(vault.id, entry.name)),
        },
        { type: "separator" },
        {
          label: t("Mover para Lixeira"),
          icon: Trash2,
          danger: true,
          onClick: () => trashItems([entry.name]),
        },
      ],
    });
  }

  function edit(text, fromColumn = false) {
    if (!lock.current && !pane?.ownerLock.current && scope.current?.id === vault?.id && draft.current()?.name === file?.name) {
      if (!fromColumn && activeColumn) setActiveColumn(null);
      setHit(null);
      setPreviewUndo(null);
      draft.change(text);
      if (typeof text !== "function") setBody(text);
      if (scope.current?.id && file?.name) {
        docReadCache.delete(`${scope.current.id}::${file.name}`);
      }
      return true;
    }
  }

  function insertMarkdownSnippet(snippet, range = null) {
    const el = editorRef.current;
    if (!el && !range) {
      edit(body + "\n" + snippet);
      return;
    }
    const start = range ? range.start : (el?.selectionStart ?? body.length);
    const end = range ? range.end : (el?.selectionEnd ?? body.length);
    const next = body.slice(0, start) + snippet + body.slice(end);
    edit(next);
    setSlashMenu(null);
    requestAnimationFrame(() => {
      if (!editorRef.current) return;
      editorRef.current.focus();
      const caret = start + snippet.length;
      editorRef.current.setSelectionRange(caret, caret);
    });
  }

  function openCodeBoxModal(defaultLang = "sh", range = null) {
    const el = editorRef.current;
    const targetRange = range || {
      start: el?.selectionStart ?? body.length,
      end: el?.selectionEnd ?? body.length,
    };
    const selectedText =
      !range && targetRange.end > targetRange.start
        ? body.slice(targetRange.start, targetRange.end)
        : "";
    setCodeLang(defaultLang);
    setCodeDraft(selectedText);
    setCodeRange(targetRange);
    setSlashMenu(null);
    setModal("codebox");
  }

  function submitCodeBox(e) {
    if (e) e.preventDefault();
    const cleaned = codeDraft.replace(/\n$/, "");
    const fence = cleaned.includes("```") ? "````" : "```";
    const langTag = codeLang === "plain" ? "" : codeLang;
    const prefix =
      codeRange && codeRange.start > 0 && body[codeRange.start - 1] !== "\n"
        ? "\n"
        : "";
    const block = `${prefix}${fence}${langTag}\n${cleaned}\n${fence}\n`;
    insertMarkdownSnippet(block, codeRange);
    setModal("");
    setCodeDraft("");
    setCodeRange(null);
  }

  function detectSlashTrigger(value, caret) {
    const before = value.slice(0, caret);
    const wiki = /\[\[([^\[\]\n|#]*)$/.exec(before);
    if (wiki) {
      setSlashMenu({ wiki:true, start:caret-wiki[0].length, end:caret+(value.slice(caret,caret+2)==="]]" ? 2 : 0), query:wiki[1] });
      setSlashIndex(0);
      return;
    }
    const match = /(?:^|\s)\/([a-zA-Z]*\d*)$/.exec(before);
    if (!match) {
      setSlashMenu(null);
      return;
    }
    const queryText = match[1];
    const start = caret - queryText.length - 1;
    setSlashMenu({ start, end: caret, query: queryText });
    setSlashIndex(0);
  }

  const commands = useRef(null);
  commands.current = (cmd) => {
    if (cmd === "close") {
      if (lock.current) { closeRequested.current = true; return; }
      savePosition();
      flushViewState();
      run(async () => {
        await closeLatexPdfs();
        await api.closeReady();
      }, true);
      return;
    }
    if (cmd === "save") {
      // Do not lock the editor while an explicit save waits for the disk.
      Promise.all([draft.flush(), sideSession.current?.flush(), flushPdfAutosaves(), peer.current?.flush(true)])
        .catch(error => notify(t("Falha ao salvar: ") + error.message));
      return;
    }
    if (cmd === "palette") {
      if (!modal && vault) setPaletteOpen((v) => !v);
      return;
    }
    if (modal || lock.current || !vault) return;
    if (peerFocused && peer.current && ["note","latex","html","drawing","notebook","board","export"].includes(cmd))
      return peer.current.command(cmd);
    if (cmd === "refresh" && !executing.current) refresh();
    if (cmd === "focusRefresh" && !executing.current) refresh(false);
    if (cmd === "newBook") editBook();
    if (cmd === "note") newItem("note");
    if (cmd === "board") newItem("board");
    if (cmd === "notebook") newItem("notebook");
    if (cmd === "drawing") newItem("drawing");
    if (cmd === "latex") newItem("latex");
    if (cmd === "html") newItem("html");
    if (cmd === "export") openExportModal();
    if (cmd === "settings") setModal("settings");
    if (cmd === "search") {
      toggleFiles(true);
      requestAnimationFrame(() => input.current?.focus());
    }
  };
  useEffect(() => {
    if (!pane) return api.onCommand(cmd => commands.current(cmd));
  }, []);
  useLayoutEffect(() => {
    if (!pane) return;
    load(pane.initial, false, false);
    const activate = () => pane.activate();
    window.addEventListener("focus", activate);
    window.addEventListener("pointerdown", activate, true);
    return () => {
      window.removeEventListener("focus", activate);
      window.removeEventListener("pointerdown", activate, true);
    };
  }, []);
  useLayoutEffect(() => {
    if (pane && file) pane.changed(file.name);
  }, [file?.name]);
  React.useImperativeHandle(pane?.controller, () => ({
    name: () => draft.current()?.name,
    focus: () => window.focus(),
    command: cmd => commands.current(cmd),
    load: doc => load(doc, false, false),
    relocate(name) {
      draft.relocate(name);
      setFile(prev => ({ ...prev, name }));
    },
    async refresh() {
      const active = draft.current();
      if (active) await refreshActive(active);
    },
    async flush(allowExecution) {
      if (lock.current) throw new Error(t("Aguarde a conclusão da operação no outro painel."));
      if (!allowExecution && executing.current)
        throw new Error(t("Aguarde a execução ou interrompa o kernel para sair do notebook."));
      savePosition();
      await Promise.all([draft.flush(), sideSession.current?.flush(), flushPdfAutosaves()]);
      flushViewState();
    },
  }));
  const kind = inferKind(kinds, file?.name);
  useEffect(() => {
    const failure = () => notify(t("Não foi possível salvar as preferências de visualização."));
    window.addEventListener("solaris:view-write-error", failure);
    return () => window.removeEventListener("solaris:view-write-error", failure);
  }, [notify]);
  const changeLayout = useAction(mdLayout => {
    updateMdFormat({ mdLayout });
    // Clicking the active width again should also undo a manual PDF zoom.
    pdfFitWidthRef.current?.();
  });
  const resetZoom = useAction(() => updateMdFormat({mdZoom:1}));
  const changeStyle = useAction(updateMdFormat);
  const adjustMdZoom = useAction((delta) => {
    setMdZoom((previous) => {
      const next = clampDocumentZoom(previous + delta);
      patchViewState(vault?.storageKey, file?.name, { mdZoom: next });
      return next;
    });
  });
  useDocumentWheelZoom(noteZoomRef, adjustMdZoom, kind === "note" && Boolean(file));
  // Deferred text is valid only for an edit in the same document. Feeding a
  // previous notebook (including Base64 plots) to Markdown can block for minutes.
  const noteText = kind === "note" ? body : "";
  const currentPreview = useMemo(() => ({ id: file?.viewId, text: noteText }), [file?.viewId, noteText]);
  const deferred = useDeferredValue(currentPreview);
  const deferredBody = deferred.id === file?.viewId ? deferred.text : noteText;
  // Keep the parsed preview stable during local edits. A half-typed fence
  // must not swallow adjacent columns or unmount the live textarea.
  const previewText = activeColumn?.source ?? (mode === "read" ? noteText : deferredBody);
  useEffect(() => {
    if (!pendingBlock.current) return;
    const block = proseWrapRef.current?.querySelector(`[data-column-id="${pendingBlock.current}"]`);
    if (!block) return;
    const raf = requestAnimationFrame(() => {
      block.scrollIntoView({ block: "nearest" });
      pendingBlock.current = null;
    });
    return () => cancelAnimationFrame(raf);
  }, [previewText, mode]);
  const writeColumn = useAction((block, index, caret) => {
    if (busy || body !== block.source) return;
    setActiveColumn({ source: body, key: block.key, index, caret });
  });
  const inputColumn = useAction((previous, next) => {
    if (busy || previous !== draft.current()?.content) return false;
    return edit(next, true);
  });
  const finishColumn = useAction(active => {
    if (activeColumn !== active) return;
    setActiveColumn(null);
    if (active.source !== body) {
      setPreviewUndo({ source: active.source, next: body, label: "Desfazer edição de coluna" });
    }
  });
  const noteImages = React.useCallback(names => {
    if (scope.current?.id !== vault?.id) return;
    registerCreated(names);
    setEntries(prev => [...prev, ...names.filter(name => !prev.some(e => e.name === name))
      .map(name => ({name, kind:"attachment"}))]);
  }, [vault?.id, library.active, pane?.registerCreated]);
  const columnEditing = useMemo(() => ({
    active: activeColumn, input: inputColumn, finish: finishColumn, onImages: noteImages,
    vault: vault?.id, file: file?.name, draggedEntry, busy, notify,
  }), [activeColumn, inputColumn, finishColumn, noteImages, vault?.id, file?.name, draggedEntry, busy, notify]);
  const createColumns = useAction((count, command) => {
    const el = editorRef.current;
    if (busy || (!el && mode !== "read")) return;
    const range = command ? { ...command, command: true } :
      { start: el?.selectionStart ?? body.length, end: el?.selectionEnd ?? body.length };
    const id = crypto.randomUUID().slice(0, 12);
    const patch = insertColumns(el?.value ?? body, range, count, id);
    setSlashMenu(null);
    if (!patch) return notify(t("Selecione um trecho fora de outro bloco de colunas ou use /colunas em uma linha vazia."));
    if (el) {
      if (!replaceNoteRange(el, patch, patch.text, patch.caret)) return;
    } else if (!edit(body + patch.text)) return;
    pendingBlock.current = id;
    setColumnControls(true);
    if (mode === "split") {
      revealEditorPosition(el, patch.start + patch.caret);
    } else {
      savePosition();
      setMode("read");
      if (command || range.start === range.end)
        setActiveColumn({ source: el?.value ?? body + patch.text, key: id + ":0", index: 0, caret: 0 });
    }
    patchViewState(vault.storageKey, file.name, { columnControls: true, mdMode: mode === "split" ? "split" : "read" });
  });
  const changeColumns = useAction(patch => {
    if (busy || lock.current || pane?.ownerLock.current || patch.source !== body) return;
    const next = body.slice(0, patch.start) + patch.text + body.slice(patch.end);
    const el = editorRef.current;
    if (el) {
      const previous = document.activeElement;
      const scroll = el.scrollTop;
      const offset = pos => body.slice(0, pos).replace(/\r\n/g, "\n").length;
      const range = { source: body.replace(/\r\n/g, "\n"), start: offset(patch.start), end: offset(patch.end) };
      const text = patch.text.replace(/\r\n/g, "\n");
      const move = pos => pos <= range.start ? pos : pos < range.end ? range.start : pos + text.length - range.end + range.start;
      const selection = [move(el.selectionStart), move(el.selectionEnd)];
      if (!replaceNoteRange(el, range, text)) return;
      el.setSelectionRange(...selection);
      el.scrollTop = scroll;
      previous?.focus({ preventScroll: true });
    } else {
      edit(next);
      setPreviewUndo({ source: body, next, label: "Desfazer ajuste de colunas" });
    }
  });
  const noteColumns = useMemo(() => ({
    storageKey: vault?.storageKey, file: file?.name, controls: columnControls,
    write: writeColumn, change: changeColumns,
  }), [vault?.storageKey, file?.name, columnControls, writeColumn, changeColumns]);
  const togglePreviewTask = useAction((line, source) => {
    if (busy || source !== body) return;
    const next = toggleTask(source, line);
    if (next === source) return;
    edit(next);
    setPreviewUndo({ source, next, label: "Desfazer tarefa" });
  });
  const convertPreviewLink = useAction((range, url, title) => {
    if (busy || range.source !== body) {
      notify(t("A nota mudou. Tente criar o cartão novamente."));
      return;
    }
    const link = cardMarkdown(url, title);
    const next = body.slice(0, range.start) + link + body.slice(range.end);
    if (editorRef.current && editorRef.current.value === body) {
      if (!replaceNoteRange(editorRef.current, range, link)) return;
    } else {
      edit(next);
    }
    setPreviewUndo({ source: body, next, label: "Desfazer cartão" });
  });
  useEffect(() => {
    if (kind !== "note" || !hit || hit.name !== file?.name || deferredBody !== body) return;
    const id = requestAnimationFrame(() => revealLine(editorRef.current,proseWrapRef.current,hit,body));
    return () => { cancelAnimationFrame(id); CSS.highlights.delete("solaris-hit"); };
  },[hit,file?.viewId,mode,deferredBody,body]);
  const tree = useMemo(() => orderTree(entries, folderOrder), [entries, folderOrder]);
  const visible = useMemo(() => {
    const needle = searchMode === "name" && query.trim().toLocaleLowerCase();
    if (needle) return tree.filter(e => e.name.toLocaleLowerCase().includes(needle));
    if (!collapsed.size) return tree;
    return tree.filter(e => {
      for (let i = e.name.indexOf("/"); i >= 0; i = e.name.indexOf("/", i + 1)) {
        if (collapsed.has(e.name.slice(0, i))) return false;
      }
      return true;
    });
  }, [tree, query, searchMode, collapsed]);
  const selection = useFileSelection(visible, library.active, readyVault, query, searchMode);
  const dragPaths = draggedEntry && selection.paths.has(draggedEntry.name)
    ? selection.roots : draggedEntry ? [draggedEntry.name] : [];
  const excludedFolders = useMemo(() => new Set(moveTargets), [moveTargets]);
  const validBookmarks = useMemo(
    () => bookmarks.filter(b => kinds.has(b)),
    [bookmarks, kinds],
  );
  const boardsList = useMemo(
    () => entries.filter((e) => e.kind === "board" && /\.sboard$/i.test(e.name)),
    [entries],
  );
  const firstDrawing = useMemo(
    () => entries.find((e) => e.kind === "drawing")?.name || "Mapa.excalidraw",
    [entries],
  );
  const slashCommands = useMemo(
    () => [
      {
        id: "code",
        cmd: "/code",
        label: t("Bloco de código (com botão copiar)"),
        keywords: "codigo snippet bash js python sql",
        run: (range) => openCodeBoxModal("sh", range),
      },
      {
        id: "copy",
        cmd: "/copy",
        label: t("Box pronta para copiar (destacada)"),
        keywords: "copiar texto prompt template box",
        run: (range) => openCodeBoxModal("copy", range),
      },
      {
        id: "inline",
        cmd: "/inline",
        label: t("Trecho copiável (``texto aqui``)"),
        keywords: "crase backtick inline copiar",
        run: (range) => insertMarkdownSnippet(t("``texto aqui``"), range),
      },
      {
        id: "callout",
        cmd: "/callout",
        label: t("Callout de destaque"),
        keywords: "dica nota aviso tip",
        run: (range) =>
          insertMarkdownSnippet(t("> [!TIP]\n> Escreva sua dica aqui.\n"), range),
      },
      {
        id: "checklist",
        cmd: "/checklist",
        label: t("Lista de tarefas"),
        keywords: "todo checkbox tarefa",
        run: (range) => insertMarkdownSnippet(t("- [ ] Tarefa\n"), range),
      },
      {
        id: "mermaid",
        cmd: "/mermaid",
        label: t("Diagrama Mermaid"),
        keywords: "fluxo diagrama grafico",
        run: (range) =>
          insertMarkdownSnippet(
            t("```mermaid\nflowchart LR\n  A[Ideia] --> B[Nota]\n```\n"),
            range,
          ),
      },
      {
        id: "tabela",
        cmd: t("/tabela"),
        label: t("Tabela Markdown"),
        keywords: "table colunas linhas",
        run: (range) =>
          insertMarkdownSnippet(
            t("| Coluna 1 | Coluna 2 |\n| --- | --- |\n| Valor 1 | Valor 2 |\n"),
            range,
          ),
      },
      ...[2, 3].map(count => ({
        id: count === 2 ? "colunas" : "colunas3",
        cmd: t("/colunas") + (count === 3 ? "3" : ""),
        label: count === 2 ? t("Inserir 2 colunas") : t("Inserir 3 colunas"),
        keywords: count === 2 ? "columns colunas" : "columns3 colunas3",
        run: range => createColumns(count, range),
      })),
      {
        id: "excalidraw",
        cmd: "/excalidraw",
        label: t("Incorporar desenho Excalidraw"),
        keywords: "desenho embed diagrama",
        run: (range) => insertMarkdownSnippet(`![[${firstDrawing}]]\n`, range),
      },
      {
        id: "largura",
        cmd: t("/largura"),
        label:
          mdLayout === "full"
            ? t("Centralizar largura da página")
            : t("Expandir página para largura total"),
        keywords: "full width centralizado espaco pagina layout",
        run: (range) => {
          insertMarkdownSnippet("", range);
          updateMdFormat({
            mdLayout: mdLayout === "full" ? "centered" : "full",
          });
        },
      },
    ],
    [body, firstDrawing, mdLayout, language, createColumns],
  );
  const filteredSlashCommands = useMemo(() => {
    if (!slashMenu) return [];
    const q = slashMenu.query.toLocaleLowerCase();
    if (slashMenu.wiki) return entries.filter(e=>["note","notebook"].includes(e.kind) && e.name.toLowerCase().includes(q))
      .slice(0,8).map(({name})=>({
        id:name, cmd:"[[", label:name, run:range=>insertMarkdownSnippet("[[/"+name+"]]",range),
      }));
    return slashCommands.filter(
      (item) =>
        !q ||
        item.id.includes(q) ||
        item.label.toLocaleLowerCase().includes(q) ||
        item.keywords.includes(q),
    ).sort((a, b) => Number(b.cmd.slice(1).startsWith(q)) - Number(a.cmd.slice(1).startsWith(q)));
  }, [slashMenu, slashCommands, entries]);
  useEffect(() => {
    if (slashMenu) document.querySelector(".slash-item.active")?.scrollIntoView({block:"nearest"});
  },[slashMenu,slashIndex]);
  const narrative = useMemo(() => {
    if (!showInspector) return "";
    if (kind === "note") return deferredBody;
    if (kind !== "notebook") return "";
    return notebookCells?.filter(c => c.cell_type === "markdown")
      .map(c => sourceText(c.source)).join("\n\n") || "";
  }, [kind, deferredBody, showInspector, notebookCells]);
  const outline = useMemo(() => extractOutline(narrative), [narrative]);
  const tags = useMemo(() => extractTags(narrative), [narrative]);
  const activeSnippetsCss = useMemo(
    () =>
      snippets
        .filter((s) => prefs.enabledSnippets?.[s.name])
        .map((s) => s.css)
        .join("\n"),
    [snippets, prefs.enabledSnippets],
  );
  const wordCount = useMemo(
    () => (kind === "note" && deferredBody.trim() ? deferredBody.trim().split(/\s+/).length : 0),
    [deferredBody, kind],
  );
  const descriptor = describe(kind, file?.name);
  const legacyCanvas = descriptor.legacy;
  const canExport = file && descriptor.export;

  const paletteCommands = useMemo(
    () => [
      {
        id: "new-note",
        label: t("Nova nota Markdown (.md)"),
        keywords: "criar arquivo markdown",
        hint: "⌘N",
        icon: FileText,
        run: () => newItem("note"),
      },
      {
        id: "new-notebook",
        label: t("Novo notebook Jupyter (.ipynb)"),
        keywords: "python células kernel pandas",
        icon: NotebookPen,
        run: () => newItem("notebook"),
      },
      {
        id: "example-notebook",
        label: t("Exploração de exemplo"),
        keywords: "jupyter python pandas energia solar",
        icon: NotebookPen,
        run: () => newItem("notebook", defaultTargetFolder(), "example"),
      },
      {
        id: "new-board",
        label: t("Novo quadro modular (.sboard)"),
        keywords: "canvas board boxes excalidraw",
        hint: "⌘⇧N",
        icon: LayoutGrid,
        run: () => newItem("board"),
      },
      {
        id: "new-drawing",
        label: t("Novo desenho Excalidraw (.excalidraw)"),
        keywords: "diagrama desenho",
        icon: PenTool,
        run: () => newItem("drawing"),
      },
      {
        id: "new-latex",
        label: t("Novo LaTeX (.tex)"),
        keywords: "latex tex pdf fórmula equação",
        icon: Sigma,
        run: () => newItem("latex"),
      },
      {
        id: "new-html",
        label: t("Novo documento HTML (.html)"),
        keywords: "pagina web codigo",
        icon: FileCode2,
        run: () => newItem("html"),
      },
      {
        id: "new-folder",
        label: t("Nova pasta"),
        keywords: "diretorio folder",
        icon: FolderPlus,
        run: () => newItem("folder"),
      },
      {
        id: "import-files",
        label: t("Importar arquivos (PDF, HTML, Imagens…)"),
        keywords: "anexo upload",
        icon: Upload,
        run: () => importFiles(),
      },
      ...(canExport
        ? [
            {
              id: "export-doc",
              label: kind === "pdf" ? t("Exportar PDF anotado…") : t("Exportar arquivo atual para PDF / HTML"),
              keywords: "salvar pdf html imprimir annotacoes anotações grifos",
              hint: "⌘⇧E",
              icon: Download,
              run: () => openExportModal(),
            },
          ]
        : []),
      ...(kind === "note" && file
        ? [
            {
              id: "mode-read",
              label: t("Modo Leitura (Markdown)"),
              icon: BookOpen,
              run: () => setMode("read"),
            },
            {
              id: "mode-split",
              label: t("Modo Dividido / Split View (Markdown)"),
              icon: Columns2,
              run: () => setMode("split"),
            },
            {
              id: "mode-edit",
              label: t("Modo Edição (Markdown)"),
              icon: Pencil,
              run: () => setMode("edit"),
            },
          ]
        : []),
      ...(file ? [
        ...layouts.map(([id,label]) => ({
          id: "layout-"+id, label: t("Largura da página")+" · "+t(label),
          icon: Columns2, run: () => changeLayout(id),
        })),
        ...tools.map(({id,label,hint}) => ({
          id: "view-"+id, label:t(label), hint, icon:Maximize2, run: () => runTool(id),
        })),
      ] : []),
      {
        id: "toggle-inspector",
        label: t("Alternar painel Índice & Backlinks"),
        keywords: "outline links",
        icon: ListTree,
        run: () => setShowInspector((v) => !v),
      },
      {
        id: "toggle-sidebar",
        label: t("Alternar barra lateral"),
        icon: PanelLeft,
        run: () => toggleFiles((v) => !v),
      },
      {
        id: "toggle-theme",
        label: dark ? t("Mudar para tema Claro") : t("Mudar para tema Escuro"),
        keywords: "aparencia dark light",
        icon: Sun,
        run: () => setPrefs((p) => ({ ...p, theme: dark ? "light" : "dark" })),
      },
      {
        id: "open-settings",
        label: t("Abrir Estúdio de Aparência e CSS Snippets"),
        hint: "⌘,",
        icon: Settings2,
        run: () => setModal("settings"),
      },
      {
        id: "toggle-folders",
        label: t("Expandir / Recolher todas as pastas"),
        icon: ChevronsDownUp,
        run: toggleAllFolders,
      },
      {
        id: "new-book",
        label: t("Novo Book"),
        hint: "⌥⌘N",
        icon: BookOpen,
        run: () => editBook(),
      },
      ...library.books.map((book, index) => ({
        id: "book:" + book.id, label: "Book · " + book.name, icon: BookOpen,
        hint: index < 9 ? "⌘" + (index + 1) : "",
        run: () => selectBook(book.id),
      })),
    ],
    [canExport, kind, file, dark, expandableFolders, collapsed, language, toggleFiles, library, selectBook],
  );

  const paletteFiles = useMemo(
    () =>
      !paletteOpen ? [] : entries.map((e) => ({
        ...e,
        icon: fileIcons[e.kind] || Paperclip,
        kindLabel: t(types[e.kind] || "Arquivo"),
      })),
    [entries, language, paletteOpen],
  );

  const isBookmarked = file?.name ? bookmarks.includes(file.name) : false;
  const canvasActive = freeCanvas && kind === "board" && !legacyCanvas && !!file;
  const showVersions = () => run(async () => {
    setVersions(await api.historyList(vault.id, draft.current().name));
    setModal("versions");
  });
  const renameActive = useAction(renameFromTitle);
  const titleField = useMemo(() => file && <FileTitle key={file.name} path={file.name} disabled={busy}
    rename={renameActive} inputRef={titleRef} />, [file, busy, renameActive, language]);
  const registerInWindow = useAction(registerCreated);
  const pinInWindow = useAction(pinToBoard);
  const paneProps = useMemo(() => split && ({
    controller: peer, ownerLock: lock, initial: split.initial, vault, library,
    entryState: [allEntries, setEntries], bookmarkState: [bookmarks, setBookmarks],
    setOpenTabs, snippets, prefs, language, busy, primary: file?.name,
    activate: focusPeer, focusMain, changed: peerChanged, rename: renameActive,
    registerCreated: registerInWindow, pinToBoard: pinInWindow, setImmersed, closeTab,
  }), [split, vault, library, allEntries, bookmarks, snippets, prefs, language, busy, file?.name]);
  const tabStrip = useMemo(() => {
    function renderTab(tabName) {
      const tabKind = inferKind(kinds, tabName);
      const icon = <FileIcon kind={tabKind} />;
      const active = focusedName === tabName;
      return (
        <div
          key={tabName}
          data-side={split && (tabName === split.name ? split.side : tabName === file?.name ? opposite(split.side) : undefined)}
          data-dragging={drag.preview?.name === tabName || undefined}
          onContextMenu={event => tabMenu(event, tabName)}
          className={"tab-item" + (active ? " active" : "")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={active}
            className="tab-trigger"
            title={tabName}
            onClick={() => active && !split && !navigation.current ? titleRef.current?.focus() : navigate(tabName)}
          >
            {icon}
            <span>
              {["note", "drawing", "board", "notebook"].includes(tabKind) && !/\.canvas$/i.test(tabName)
                ? title(tabName)
                : leaf(tabName)}
            </span>
          </button>
          <button
            type="button"
            className="tab-close"
            aria-label={t("Fechar aba ") + leaf(tabName)}
            onClick={() => closeTab(tabName)}
          >
            <X size={11} />
          </button>
        </div>
      );
    }
    return <div ref={tabsRef} className="tab-strip" role="tablist" aria-label={t("Abas abertas")}>
      {openTabs.map(renderTab)}
    </div>;
  }, [openTabs, kinds, file, navigate, closeTab,
    language, split, focusedName, drag.preview?.name, tabMenu]);
  function openToolbarMenu(event, items) {
    const rect = event.currentTarget.getBoundingClientRect();
    setCtxMenu({ x: rect.left, y: rect.bottom + 4, items });
  }

  return (
    <div
      className={"app" + (pane ? " pane-window" : "") + (canvasActive ? " free-canvas" : "") + (!filesVisible ? " folded" : "") + (workspace ? " focused-"+workspace : "")}
      onPointerDownCapture={event => {
        if (selection.paths.size && !event.target.closest(".entry-row, .tree-selection-actions, .ctx-menu, dialog"))
          selection.clear();
      }}
      style={{
        "--accent": workspace==="map" ? "#9b7bff" : prefs.accent,
        "--sidebar-width": sidebarSize.width + "px",
        "--page-width": prefs.width + "px",
        "--reading-size": prefs.size + "px",
        "--reading-font": prefs.font,
        "--heading-font":
          prefs.headingFont === "sans-serif"
            ? "var(--ui)"
            : prefs.headingFont === "monospace"
              ? "ui-monospace, Menlo, monospace"
              : "Georgia, serif",
        "--box-radius": (prefs.boxRadius ?? 12) + "px",
      }}
    >
      <style>{activeSnippetsCss + "\n" + (prefs.css || "")}</style>
      {!pane && <div className="titlebar" data-split={split ? true : undefined}>
        <div className="chrome-left"><SolarisLogo size={22}/>Solaris</div>
        <div className="titlebar-right" {...drag.handlers}>
          <IconButton
            label={t("Alternar barra lateral")}
            onClick={() => toggleFiles(!filesVisible)}
          >
            <PanelLeft />
          </IconButton>

          <div className="history-nav">
            <IconButton
              label={t("Voltar no histórico")}
              disabled={historyIndex <= 0}
              onClick={() => goHistory(-1)}
            >
              <ArrowLeft />
            </IconButton>
            <IconButton
              label={t("Avançar no histórico")}
              disabled={historyIndex >= history.length - 1}
              onClick={() => goHistory(1)}
            >
              <ArrowRight />
            </IconButton>
          </div>

          {openTabs.length > 0 ? (
            tabStrip
          ) : (
            <div className="breadcrumb">
              <span>{vault?.name}</span>
              {file && (
                <>
                  <ChevronRight size={13} />
                  <strong>{file.name}</strong>
                </>
              )}
            </div>
          )}
          {split && openTabs.length > 2 && <IconButton label={t("Abas abertas")} aria-haspopup="menu"
            onClick={event => openToolbarMenu(event, openTabs.map(name => ({
              label: name, icon: fileIcons[inferKind(kinds, name)], onClick: () => navigate(name),
            })))}>
            <ChevronDown size={15} />
          </IconButton>}
          {split && <button className="merge-panes" type="button" onClick={mergePanes}
            aria-label={t("Unir painéis")} title={t("Unir painéis")}>
            <Columns2 size={15} /><span>{t("Unir painéis")}</span>
          </button>}
          <IconButton
            label={t("Paleta de comandos (⌘P)")}
            onClick={() => setPaletteOpen(true)}
          >
            <Command />
          </IconButton>
        </div>
      </div>}

      {filesVisible && (
        <aside id="vault-sidebar" className="vault-sidebar" data-vault-id={readyVault}>
          <SidebarResizeHandle {...sidebarSize} />
          <BookShelf library={library} disabled={!readyVault || (busy && !navigation.current)}
            dragged={draggedEntry} select={selectBook} create={() => editBook()} edit={editBook}
            move={(_, id) => moveToBook(dragPaths, id)} />
          <div className="search-wrap">
            <div className="search">
              <Search size={15} />
              <input
                ref={input}
                aria-label={t("Buscar arquivos")}
                placeholder={
                  searchMode === "content"
                    ? t("Buscar no texto das notas…")
                    : t("Buscar arquivos")
                }
                value={query}
                onKeyDown={searchKey}
                onChange={(e) => { search(e.target.value); setLimit(60); setResultIndex(0); }}
              />
              <kbd>⌘ K</kbd>
            </div>
            <div className="search-mode-row">
              <button
                type="button"
                className={searchMode === "name" ? "active" : ""}
                onClick={() => { setSearchMode("name"); input.current?.focus(); }}
              >
                {t("Nome")}
              </button>
              <button
                type="button"
                className={searchMode === "content" ? "active" : ""}
                onClick={() => { setSearchMode("content"); input.current?.focus(); }}
              >
                {t("Conteúdo")}
              </button>
            </div>
          </div>

          {validBookmarks.length > 0 && !query.trim() && (
            <div className="bookmarks-block">
              <div className="tree-head compact-head">
                <strong>{t("Favoritos")}</strong>
              </div>
              {validBookmarks.map((bm) => {
                const bmKind = inferKind(kinds, bm);
                return (
                  <button
                    key={"bm:" + bm}
                    type="button"
                    className={
                      "bookmark-entry kind-" + bmKind + (focusedName === bm ? " active" : "")
                    }
                    title={bm}
                    onClick={() => navigate(bm)}
                  >
                    <Star size={12} className="star-filled" />
                    <FileIcon kind={bmKind} className="sidebar-file-icon" size={13} />
                    <span>
                      {["note", "drawing", "board", "notebook"].includes(bmKind)
                        ? title(bm)
                        : leaf(bm)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="tree-head">
            <strong>{selection.paths.size > 1 ? t("{0} selecionados", selection.paths.size) : t("Arquivos")}</strong>
            {selection.paths.size > 0 && (
              <div className="tree-selection-actions">
                <IconButton label={t("Mover para pasta…")} disabled={busy}
                  onClick={() => openMoveSelection(selection.roots)}><FolderInput /></IconButton>
                <IconButton label={t("Mover seleção para a Lixeira")} disabled={busy && !navigation.current}
                  onClick={() => trashItems(selection.roots)}><Trash2 /></IconButton>
              </div>
            )}
            <IconButton className="icon create-menu-button" label={t("Criar ou importar")}
              aria-haspopup="menu" aria-expanded={!!ctxMenu?.trigger}
              disabled={busy || !vault} onClick={toggleCreateMenu}>
              <Plus />
            </IconButton>
          </div>

          <nav
            aria-label={t("Arquivos do Book")}
            className={dragOverTarget?.name === "" ? "drag-over-root" : ""}
            onContextMenu={(e) => {
              if (e.target === e.currentTarget) openEntryContextMenu(e, null);
            }}
            onDragOver={handleTreeDrag}
            onDrop={handleTreeDrag}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setDragOverTarget(null);
            }}
          >
            {searchMode === "content" && query.trim() ? (
              <div className="content-search-results">
                {pending && <p role="status" className="hint">{t("Buscando…")}</p>}
                {!pending && contentMatches.map((m,i) => {
                  return (
                    <button
                      key={m.name + ":" + m.line}
                      type="button"
                      className={"search-hit kind-" + m.kind}
                      aria-current={i === resultIndex}
                      onClick={() => chooseHit(m)}
                    >
                      <div className="search-hit-title">
                        <FileIcon kind={m.kind} className="sidebar-file-icon" size={13} />
                        <span>{m.name}</span>
                        <small>L{m.line}</small>
                      </div>
                      <div className="search-hit-snippet">{m.snippet}</div>
                    </button>
                  );
                })}
                {!pending && searchState?.more && <button className="more-results" onClick={() => setLimit(limit+60)}>
                  {t("Exibindo {0} arquivos · Carregar mais",limit)}</button>}
                {!pending && searchState?.error && <p role="alert">{searchState.error}</p>}
                {!pending && !searchState?.error && !contentMatches.length && (
                  <p className="hint">{t("Nenhum trecho encontrado neste Book.")}</p>
                )}
              </div>
            ) : (
              <>
                <FileTree key={library.active} expandableFolders={expandableFolders} visible={visible} active={focusedName} query={query.trim()} selection={selection} trash={trashItems}
                  folderColors={folderColors} folderHighlights={folderHighlights} accent={prefs.accent} dark={dark}
                  draggedPath={draggedEntry?.name} dragOverTarget={dragOverTarget} busy={busy && !navigation.current} collapsed={collapsed}
                  navigate={navigate} openEntryContextMenu={openEntryContextMenu} language={language}
                  setDraggedEntry={setDraggedEntry} setDragOverTarget={setDragOverTarget}
                  collapse={collapse} setSelectedFolder={setSelectedFolder} />
                {!visible.length && (
                  <p className="hint">
                    {query ? t("Nenhum arquivo encontrado.") : t("Book vazio.")}
                  </p>
                )}
              </>
            )}
          </nav>
          <div className="aside-foot">
            <button onClick={() => setModal("settings")}>
              <Settings2 size={17} />
              {t("Configurações")}
            </button>
            <IconButton
              label={t("Abrir pasta do Solaris no Finder")}
              onClick={() => run(() => api.reveal(vault.id))}
            >
              <FolderOpen />
            </IconButton>
          </div>
        </aside>
      )}

      <div className="editor-deck" ref={deck} data-side={split?.side}
        data-dragging={drag.preview ? true : undefined} data-immersed={immersed || undefined}
        data-focus={split ? (peerFocused ? split.side : opposite(split.side)) : undefined}
        style={{ "--ratio": ratio + "%" }}>
      <main onPointerDownCapture={focusMain} onFocusCapture={focusMain}>
        {retryTrash?.vaultId === vault?.id && retryTrash && (
          <div className="notice" role="alert">
            <span>{retryTrash.message}</span>
            <button type="button" onClick={() => trashItems(retryTrash.names)} disabled={busy}>{t("Tentar novamente")}</button>
            <IconButton label={t("Dispensar aviso")} onClick={() => setRetryTrash(null)}><X /></IconButton>
          </div>
        )}
        {linkPrompt && <div className="notice link-prompt" role="status">
          {linkPrompt.missing ? <>
            <span>{t("Nota ausente · {0}",linkPrompt.missing)}</span>
            <button className="primary" disabled={busy} onClick={() => run(async () => {
              checkDestination(linkPrompt.missing);
              const doc = await api.createLinkedNote(vault.id,linkPrompt.missing);
              await refreshCreated([doc.name.split("/")[0]]);
              search("");
              load(doc,true);
              requestAnimationFrame(()=>editorRef.current?.focus());
            })}>{t("Criar nota")}</button>
          </> : <>
            <span>{t("Escolha o destino")}</span>
            {linkPrompt.choices.map(name => <button key={name} onClick={()=>navigate(name)}>{name}</button>)}
          </>}
          <IconButton label={t("Fechar")} onClick={()=>setLinkPrompt(null)}><X /></IconButton>
        </div>}
        {notice && (
          <div className="notice" role="alert">
            <span>{notice}</span>
            {alert.report && <button disabled={busy} onClick={() => setModal("pdfReport")}>{t("Ver detalhes")}</button>}
            {alert.undo && <button disabled={busy} onClick={() => run(() => finishMove({id: alert.undo},true,true))}>{t("Desfazer mudança")}</button>}
            {alert.cancel ? <button onClick={alert.cancel}>{t("Cancelar")}</button> :
            <IconButton label={t("Dispensar aviso")} onClick={() => notify("")}>
              <X />
            </IconButton>}
          </div>
        )}
        {file ? (
          <DocumentShell vault={vault.id} identity={file.viewId} notify={notify}>
            <div className="toolbar document-toolbar" data-annotating={kind==="pdf" && pdfEditMode}>
              <UniversalToolbar layout={mdLayout} change={changeLayout}
                board={kind === "board" && !legacyCanvas}/>
              {descriptor.simpleZoom && <DocumentZoom zoom={mdZoom} onStep={adjustMdZoom} onReset={resetZoom}/>}
              {canvasActive ? <>
                <div className="type canvas-path">
                  <FileIcon kind={kind} />
                  {!filesVisible && !pane && !split && <span>{leaf(parent(file.name)) || activeBook.name} /</span>}
                  {titleField}
                  {!filesVisible && !pane && !split && <>
                    <IconButton label={t("Visualização e abas")} popovertarget="canvas-views">
                      <ChevronDown size={15}/>
                    </IconButton>
                    <div id="canvas-views" popover="auto" className="canvas-views">
                      {!workspace && <div ref={setCanvasOptions}/>}
                      <strong>{t("Abas abertas")}</strong>
                      {openTabs.map(name => <button key={name} type="button" title={name}
                        aria-current={name === file.name} onClick={e=>{
                          e.currentTarget.parentElement.hidePopover();
                          if (name !== file.name) navigate(name);
                        }}>
                        <FileIcon kind={inferKind(kinds, name)} />
                        <span>{name}</span>
                        {name === file.name && <Check size={14} />}
                      </button>)}
                    </div>
                  </>}
                </div>
                <div className="actions canvas-actions">
                  <div ref={setCanvasHeader} className="canvas-header" />
                  <button className="canvas-save" aria-label={t("Histórico local")} title={t(status)}
                    onClick={showVersions} disabled={busy}>
                    {status === "Salvo no Mac" && <Check size={16}/>}
                    {split && status === "Alterações pendentes" && <Clock className="save-pending" size={16}/>}
                    <span>{t(status === "Salvo no Mac" ? "Salvo" : status)}</span>
                  </button>
                  <IconButton label={t("Exportar")} onClick={()=>openExportModal(file)}><Upload size={18}/></IconButton>
                  <IconButton label={t("Mais opções do canvas")} onClick={e=>openToolbarMenu(e,[
                    {label:t("Título do arquivo"),icon:Pencil,onClick:()=>titleRef.current?.focus()},
                    {label:t(isBookmarked ? "Remover dos favoritos" : "Adicionar aos favoritos"),icon:Star,onClick:()=>toggleBookmark(file.name)},
                    {label:t("Alternar índice e backlinks"),icon:ListTree,onClick:()=>setShowInspector(v=>!v)},
                    {label:t("Mostrar arquivo no Finder"),icon:FolderOpen,onClick:()=>run(()=>api.reveal(vault.id,file.name))},
                    ...(pane ? [{label:t("Paleta de comandos (⌘P)"),icon:Command,onClick:()=>setPaletteOpen(true)}] : []),
                    {label:t("Fechar aba ")+leaf(file.name),icon:X,onClick:()=>closeTab(file.name)},
                  ])}><MoreHorizontal size={19}/></IconButton>
                </div>
              </> : <>
              <div className="type">
                {React.createElement(fileIcons[kind] || Paperclip, { size: 15 })}
                <span>{t(types[kind] || "Anexo")}</span>
                {titleField}
              </div>
              <div className="actions">
                {kind === "notebook" && <div ref={setNotebookTools} className="nb-slot" />}
                {kind === "pdf" && (
                  <div
                    className="pdf-mode-pill"
                    role="group"
                    aria-label={t("Modo do PDF")}
                  >
                    <button
                      type="button"
                      className={!pdfEditMode ? "active" : ""}
                      aria-label={t("Apenas leitura")}
                      title={t("Apenas leitura")}
                      aria-pressed={!pdfEditMode}
                      onClick={() => {
                        setPdfEditMode(false);
                        if (vault?.storageKey && file?.name) {
                          patchViewState(vault.storageKey, file.name, {
                            pdfEditMode: false,
                          });
                        }
                      }}
                    >
                      <Lock size={14} /><span>{t("Ler")}</span>
                    </button>
                    <button
                      type="button"
                      className={"pdf-edit-toggle" + (pdfEditMode ? " active" : "")}
                      aria-label={t("Editar PDF")}
                      title={t("Editar anotações do PDF")}
                      aria-pressed={pdfEditMode}
                      onClick={() => {
                        setPdfEditMode(true);
                        if (vault?.storageKey && file?.name) {
                          patchViewState(vault.storageKey, file.name, {
                            pdfEditMode: true,
                          });
                        }
                      }}
                    >
                      <Pencil size={14} /><span>{t("Anotar")}</span>
                    </button>
                  </div>
                )}
                {kind === "note" && (
                  <>
                    <NoteStyle key={file.viewId} {...{mdAlign,mdFont,mdSpacing}} change={changeStyle}/>
                    {mode === "read" && <IconButton label={t("Adicionar colunas ao fim da nota")}
                      onClick={e => openToolbarMenu(e, [
                        { label: t("Inserir 2 colunas"), icon: Columns2, onClick: () => createColumns(2) },
                        { label: t("Inserir 3 colunas"), icon: Columns3, onClick: () => createColumns(3) },
                      ])}><Columns3 size={16} /></IconButton>}
                    {mode !== "edit" && noteText.includes("<!-- solaris:columns ") &&
                      <button type="button" className="chip-btn note-block-toggle" aria-pressed={columnControls}
                        title={t("Mostrar ajustes de colunas")} aria-label={t("Mostrar ajustes de colunas")}
                        onClick={() => {
                          setColumnControls(!columnControls);
                          patchViewState(vault.storageKey, file.name, { columnControls: !columnControls });
                        }}>
                        <LayoutGrid size={14} /><span>{t("Blocos")}</span>
                      </button>}
                    <CardPhotos key={"photos-" + file.viewId} source={noteText} vault={vault.id} notify={notify} />
                    <div className="segment">
                      {[
                        ["read", BookOpen, t("Ler")],
                        ["split", Columns2, t("Dividido")],
                        ["edit", Pencil, t("Editar")],
                      ].map(([key, Icon, label]) => (
                        <button
                          key={key}
                          aria-pressed={mode === key}
                          title={key === "split" ? t("Markdown à esquerda e visualização à direita") : undefined}
                          onClick={() => {
                            savePosition();
                            setMode(key);
                            if (key !== "read") requestAnimationFrame(()=>editorRef.current?.focus());
                            if (vault?.storageKey && file?.name) {
                              patchViewState(vault.storageKey, file.name, {
                                mdMode: key,
                              });
                            }
                          }}
                        >
                          <Icon size={14} />
                          {label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <CompactGroup label={t("Mais opções")} icon={<MoreHorizontal size={16}/>}
                  enabled={kind === "pdf" && pdfEditMode}>
                  <div className="file-actions">
                    <IconButton
                      label={
                        isBookmarked
                          ? t("Remover dos favoritos")
                          : t("Adicionar aos favoritos")
                      }
                      aria-pressed={isBookmarked}
                      onClick={() => toggleBookmark(file.name)}
                    >
                      <Star className={isBookmarked ? "star-filled" : ""} />
                    </IconButton>
                    <IconButton
                      label={t("Alternar índice e backlinks")}
                      aria-pressed={showInspector}
                      onClick={() => setShowInspector((v) => !v)}
                    >
                      <ListTree />
                    </IconButton>
                    {canExport && (
                      <button
                        type="button"
                        className="toolbar-export-btn"
                        title={t(kind === "pdf" ? "Exportar PDF anotado…" : "Exportar")}
                        disabled={kind === "pdf" && busy}
                        onClick={() => openExportModal(file)}
                      >
                        <Download size={14} />
                        {t(kind === "pdf" ? "Exportar PDF anotado…" : "Exportar")}
                      </button>
                    )}
                    <IconButton
                      label={t("Mostrar arquivo no Finder")}
                      onClick={() => run(() => api.reveal(vault.id, file.name))}
                    >
                      <FolderOpen />
                    </IconButton>
                  </div>
                </CompactGroup>
              </div>
              </>}
            </div>

            <div className={"workspace-row" + (kind === "note" && mode === "split" ? " is-split" : "")}>
              <DocumentSurface descriptor={descriptor} kind={kind} layout={mdLayout}
                identity={file.viewId} step={adjustMdZoom}>
                {previewUndo && body === previewUndo.next && <button className="undo-task"
                  onClick={() => edit(previewUndo.source)}>{t(previewUndo.label)}</button>}
                {kind === "note" && (
                  <div
                    className={"note-split mode-" + mode}
                    ref={noteZoomRef} data-spacing={mdSpacing}
                    style={{ "--note-zoom": mdZoom }}
                  >
                    {(mode === "edit" || mode === "split") && (
                      <NoteEditor key={file.viewId} vault={vault.id} file={file.name} draggedEntry={draggedEntry}
                        editorRef={editorRef} busy={busy} notify={notify} onColumns={createColumns}
                        onImages={noteImages}
                        extras={
                        <QuickInsert key={file.name}>
                          <button
                            type="button"
                            onClick={() => openCodeBoxModal("sh")}
                            title={t("Abrir caixa para colar código copiável (ou digite /code)")}
                          >
                            {t("+ Código (/code)")}
                          </button>
                          <button
                            type="button"
                            onClick={() => openCodeBoxModal("copy")}
                            title={t("Inserir box destacada pronta para copiar (ou digite /copy)")}
                          >
                            {t("+ Copiável")}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              insertMarkdownSnippet(
                                "\n> [!TIP]\n> Escreva sua dica aqui.\n",
                              )
                            }
                          >
                            Callout
                          </button>
                          <button
                            type="button"
                            className="quick-diagram"
                            onClick={() =>
                              insertMarkdownSnippet(
                                "\n" + t("```mermaid\nflowchart LR\n  A[Ideia] --> B[Nota]\n```\n"),
                              )
                            }
                          >
                            Mermaid
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              insertMarkdownSnippet(`\n![[${firstDrawing}]]\n`)
                            }
                          >
                            + Excalidraw
                          </button>
                        </QuickInsert>}>
                        {slashMenu && filteredSlashCommands.length > 0 && (
                          <div
                            className="slash-menu"
                            role="listbox"
                            aria-label={t("Comandos rápidos")}
                          >
                            {filteredSlashCommands.map((item, idx) => (
                              <button
                                key={item.id}
                                type="button"
                                role="option"
                                aria-selected={idx === slashIndex}
                                className={
                                  "slash-item" +
                                  (idx === slashIndex ? " active" : "")
                                }
                                onMouseEnter={() => setSlashIndex(idx)}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  item.run({
                                    start: slashMenu.start,
                                    end: slashMenu.end,
                                  });
                                }}
                              >
                                <span className="slash-cmd">{item.cmd}</span>
                                <span className="slash-desc">{item.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        <textarea
                          ref={editorRef}
                          className={"editor layout-" + mdLayout}
                          aria-label={t("Editor Markdown")}
                          readOnly={busy}
                          autoFocus={mode === "edit"}
                          spellCheck={false}
                          value={body}
                          onScroll={(e) => {
                            if (vault?.storageKey && file?.name) {
                              patchViewState(vault.storageKey, file.name, {
                                editorScrollTop: Math.round(
                                  e.currentTarget.scrollTop,
                                ),
                              });
                            }
                          }}
                          onKeyDown={(e) => {
                            if (!slashMenu || !filteredSlashCommands.length)
                              return;
                            if (e.key === "ArrowDown") {
                              e.preventDefault();
                              setSlashIndex(
                                (i) => (i + 1) % filteredSlashCommands.length,
                              );
                            } else if (e.key === "ArrowUp") {
                              e.preventDefault();
                              setSlashIndex(
                                (i) =>
                                  (i - 1 + filteredSlashCommands.length) %
                                  filteredSlashCommands.length,
                              );
                            } else if (e.key === "Enter" || e.key === "Tab") {
                              e.preventDefault();
                              const item = filteredSlashCommands[slashIndex];
                              const run = e.shiftKey && item?.id === "colunas" ?
                                filteredSlashCommands.find(c => c.id === "colunas3")?.run : item?.run;
                              run?.({
                                start: slashMenu.start,
                                end: slashMenu.end,
                              });
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              setSlashMenu(null);
                            }
                          }}
                          onBlur={() => setSlashMenu(null)}
                          onChange={(e) => {
                            edit(e.target.value);
                            detectSlashTrigger(
                              e.target.value,
                              e.target.selectionStart ?? e.target.value.length,
                            );
                          }}
                        />
                      </NoteEditor>
                    )}
                    {mode === "split" && (
                      <EditorDivider key={file.viewId + "-divider"}
                        storageKey={vault.storageKey} file={file.name} field="mdRatio" initial={50}
                        label={t("Redimensionar editor e visualização")} />
                    )}
                    {(mode === "read" || mode === "split") && (
                      <div
                        className="paper"
                        key={file.name + "-" + mode}
                        ref={proseWrapRef}
                        onScroll={(e) => {
                          if (vault?.storageKey && file?.name) {
                            patchViewState(vault.storageKey, file.name, {
                              previewScrollTop: Math.round(
                                e.currentTarget.scrollTop,
                              ),
                            });
                          }
                        }}
                      >
                        <ColumnEditing.Provider value={columnEditing}>
                          <Preview
                            text={previewText}
                            noteColumns={noteColumns}
                            hit={hit}
                            onMissing={setLinkPrompt}
                            onTask={togglePreviewTask}
                            onConvertLink={convertPreviewLink}
                            file={file.name}
                            vault={vault.id}
                            entries={entries}
                            dark={dark}
                            navigate={navigate}
                            notify={notify}
                            pageLayout={mdLayout}
                            textAlign={mdAlign}
                            fontOverride={mdFont}
                          />
                        </ColumnEditing.Provider>
                      </div>
                    )}
                  </div>
                )}

                {kind === "notebook" && (
                  <Suspense fallback={<p className="hint">{t("Notebook Jupyter")}</p>}>
                    <Notebook key={file.viewId} revision={file.revision}
                      onNotebookCells={showInspector ? setNotebookCells : undefined}
                      tools={notebookTools} storageKey={vault.storageKey} initial={file.content} file={file.name}
                      layout={mdLayout}
                      vault={vault.id} entries={entries} dark={dark} notify={notify}
                      change={edit} navigate={navigate} onMissing={setLinkPrompt}
                      executing={executing} busy={busy} hit={hit}
                      zoom={mdZoom} onStep={adjustMdZoom} onReset={resetZoom}
                      boards={boardsList} pin={pinToBoard}
                      example={() => newItem("notebook", parent(file.name), "example")} />
                  </Suspense>
                )}
                {legacyCanvas && <div className="legacy-surface" style={{ zoom:mdZoom }}><CanvasReader content={file.content} busy={busy}
                  convert={(warnings) => { setConversion(warnings); setModal("convert"); }} /></div>}
                {kind === "board" && !legacyCanvas && (
                  <Suspense fallback={<p className="hint">{t("Abrindo…")}</p>}>
                    <Board
                      canvasHeader={canvasHeader} canvasOptions={canvasOptions} setFreeCanvas={setFreeCanvas}
                      setWorkspace={setWorkspace}
                      onSource={revealSource}
                      onMissing={setLinkPrompt}
                      key={file.viewId}
                      initial={file.content}
                      file={file.name}
                      vault={vault.id}
                      vaultName={vault.storageKey}
                      entries={entries}
                      draggedEntry={draggedEntry}
                      dark={dark || workspace==="map"}
                      boardBg={prefs.boardBg || "dots"}
                      change={edit}
                      navigate={navigate}
                      notify={notify}
                      onVaultChange={refreshCreated}
                    />
                  </Suspense>
                )}

                {kind === "drawing" && (
                  <div className="canvas">
                    <Suspense fallback={<p className="hint">{t("Abrindo desenho…")}</p>}>
                      <Drawing
                        documentKey={vault.storageKey} name={file.name} key={file.viewId}
                        initial={file.content}
                        dark={dark}
                        change={edit}
                      />
                    </Suspense>
                  </div>
                )}

                {kind === "pdf" && (
                  <Suspense fallback={<p className="hint">{t("Abrindo PDF…")}</p>}>
                    <PdfAnnotator
                      key={file.viewId}
                      vault={vault.id}
                      vaultName={vault.storageKey}
                      file={file.name}
                      editMode={pdfEditMode}
                      boards={boardsList}
                      onPinToBoard={pinToBoard}
                      notify={notify}
                      exportRef={annotatedPdfExportRef}
                      fitWidthRef={pdfFitWidthRef}
                      setWorkspace={setWorkspace}
                      sourceTarget={sourceTarget}
                      sideName={companion?.name}
                      openSide={openCompanion}
                      closeSide={()=>run(closeCompanion)}
                      insertSide={insertSideNode}
                    >
                      {companion && <Board companion key={companion.viewId}
                        initial={companion.content} file={companion.name} vault={vault.id}
                        vaultName={vault.storageKey} entries={entries} dark={dark}
                        boardBg={prefs.boardBg || "dots"} navigate={navigate} notify={notify}
                        onMissing={setLinkPrompt} onSource={revealSource} insertRef={insertSideNode}
                        onVaultChange={refreshCreated}
                        change={text=>{
                          const side = sideSession.current;
                          if (side?.current()?.name !== companion.name) return;
                          docReadCache.delete(vault.id + "::" + companion.name);
                          side.change(text);
                        }}/>}
                    </PdfAnnotator>
                  </Suspense>
                )}

                {kind === "latex" && (
                  <Suspense fallback={<p className="hint">LaTeX…</p>}>
                    <LatexEditor layout={mdLayout} storageKey={vault.storageKey} key={file.viewId} vault={vault.id} name={file.name}
                      source={body} change={edit} busy={busy} notify={notify} onExport={refreshCreated} />
                  </Suspense>
                )}
                {kind === "html" && (
                  <Suspense fallback={<p className="hint">{t("Abrindo…")}</p>}>
                    <HtmlViewer
                      key={file.viewId}
                      pageLayout={mdLayout}
                      revision={draft.current()?.revision}
                      vault={vault.id}
                      vaultName={vault.storageKey}
                      body={body}
                      busy={busy}
                      edit={edit}
                      file={file.name}
                      boards={boardsList}
                      onPinToBoard={pinToBoard}
                    />
                  </Suspense>
                )}

                {kind === "word" && (
                  <Suspense fallback={<p className="hint">{t("Abrindo…")}</p>}>
                    <WordViewer key={file.viewId} vault={vault.id} vaultName={vault.storageKey} file={file.name} />
                  </Suspense>
                )}

                {(kind === "attachment" || kind === "video") && <AttachmentSurface key={file.viewId}
                  vault={vault.id} storageKey={vault.storageKey} name={file.name} zoom={mdZoom} descriptor={descriptor}/>}
              </DocumentSurface>

              {showInspector && (
                <aside className="inspector" aria-label={t("Índice e Backlinks")}>
                  <button className="close-index" onClick={() => setShowInspector(false)}>{t("Fechar índice")}</button>
                  {["note","notebook"].includes(kind) && (
                    <>
                      <div className="inspector-section">
                        <h3>{t("Índice")}</h3>
                        {outline.length ? (
                          <ul className="outline-list">
                            {outline.map((h, i) => (
                              <li key={i} className={"lvl-" + h.level}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (kind === "notebook") {
                                      document.dispatchEvent(new CustomEvent("solaris:notebook-heading", { detail: i }));
                                      return;
                                    }
                                    if (kind === "note" && mode === "edit") setMode("split");
                                    requestAnimationFrame(() => {
                                      document
                                        .getElementById(h.id)
                                        ?.scrollIntoView({ behavior: "smooth" });
                                    });
                                  }}
                                >
                                  {h.text}
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="hint">
                            {t("Adicione títulos (#, ##) para gerar índice.")}
                          </p>
                        )}
                      </div>
                      <div className="inspector-section">
                        <h3>Tags</h3>
                        {tags.length ? (
                          <div className="tag-list">
                            {tags.map((t) => (
                              <span key={t} className="badge-pill">
                                {t}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="hint">{t("Use #tags no texto.")}</p>
                        )}
                      </div>
                    </>
                  )}
                  <div className="inspector-section">
                    <h3>Backlinks ({backlinks.length})</h3>
                    {backlinks.length ? (
                      <div className="backlink-list">
                        {backlinks.map((b) => {
                          const BIcon = fileIcons[b.kind] || FileText;
                          return (
                            <button
                              key={b.name}
                              type="button"
                              className="backlink-item"
                              onClick={() => navigate(b.name)}
                            >
                              <div className="backlink-name">
                                <BIcon size={12} />
                                <span>{title(b.name)}</span>
                              </div>
                              <div className="backlink-snippet">{b.snippet}</div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="hint">
                        {t("Nenhuma nota ou quadro aponta para este arquivo ainda.")}
                      </p>
                    )}
                  </div>
                </aside>
              )}
            </div>

            {!canvasActive && <footer>
              <span>
                <Check size={14} />
                {t(status)}
              </span>
              {descriptor.history &&
                <button className="versions" disabled={busy} onClick={showVersions}>{t("Histórico local")}</button>}
              <span>
                {kind === "note"
                  ? wordCount + (wordCount === 1 ? t(" palavra") : t(" palavras"))
                  : t(types[kind] || "Anexo")}
              </span>
            </footer>}
          </DocumentShell>
        ) : (
          <div className="empty">
            <SolarisLogo size={54} className="empty-logo" />
            <h1>{busy ? t("Abrindo…") : activeBook.name}</h1>
            <div className="empty-actions">
              <button className="primary" disabled={busy || !vault} onClick={() => newItem("note")}>
                {t("Nova nota")}
              </button>
              <button className="secondary-btn" disabled={busy || !vault} onClick={() => newItem("folder")}>
                <FolderPlus size={15} /> {t("Nova pasta")}
              </button>
              <button className="secondary-btn" disabled={busy || !vault} onClick={() => importFiles()}>
                <Upload size={15} /> {t("Importar arquivos")}
              </button>
              <button
                className="secondary-btn"
                disabled={busy || !vault}
                onClick={() => newItem("board")}
              >
                <LayoutGrid size={15} />{" "}{t("Criar quadro modular")}
              </button>
            </div>
          </div>
        )}
      </main>
      {split && <>
        <PaneDivider ratio={ratio} resize={setRatio} />
        <EditorFrame pane={paneProps} />
      </>}
      <DropPreview preview={drag.preview} />
      </div>

      {ctxMenu && (
        <ContextMenu
          trigger={ctxMenu.trigger}
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxMenu.items}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {paletteOpen && (
        <CommandPalette
          commands={paletteCommands}
          files={paletteFiles}
          onOpenFile={navigate}
          onClose={() => setPaletteOpen(false)}
        />
      )}

      {modal === "book" && <BookDialog Modal={Modal} editing={editingBook} library={library} entries={allEntries}
        busy={busy} error={formError} close={() => setModal("")} save={saveBook}
        remove={id => changeBooks(current => removeBook(current, id))} />}

      {modal === "settings" && (
        <AppearanceStudio
          storage={vault?.storage}
          folder={vault?.name}
          revealFolder={() => api.reveal(vault.id)}
          changeStorage={changeStorage}
          bookName={activeBook.name}
          destination={defaultTargetFolder()}
          busy={busy || !readyVault}
          importFiles={() => {
            setModal("");
            importFiles();
          }}
          language={language}
          changeLanguage={changeLanguage}
          resume={resume}
          setResume={setResume}
          claimLegacy={vault && !/^[a-f0-9]{64}$/.test(vault.name) &&
            (hasLegacyState(vault.name) || loadBookmarks(vault.name).length) ? claimLegacy : null}
          prefs={prefs}
          update={setPrefs}
          snippets={snippets}
          onSaveSnippet={async (snipName, css) => {
            await api.saveSnippet(vault.id, snipName, css);
            await loadSnippets(vault.id);
          }}
          onDeleteSnippet={async (snipName) => {
            await api.deleteSnippet(vault.id, snipName);
            await loadSnippets(vault.id);
          }}
          close={() => setModal("")}
          Modal={Modal}
        />
      )}

      {modal === "versions" && versions && <VersionHistory name={file.name} current={draft.materialize()}
        vault={vault.id} initial={versions} busy={busy} close={()=>setModal("")} Modal={Modal}
        restore={async id=>{
          const copy=await api.historyRestore(vault.id,file.name,id);
          await run(async()=>{
            await refreshCreated([copy.name]);
            await openFile(copy.name);
            setModal("");
          });
        }}/>}
      {modal === "pdfReport" && alert?.report && (
        <Modal heading={alert.message} close={() => setModal("")} wide>
          <div className="fields">
            <div className="move-changes">
              {alert.report.skipped.map(({ from, reason }) =>
                <section key={from}><strong>{leaf(from)}</strong><div>{reason}</div></section>)}
              {alert.report.moves.map(({ from, to }) =>
                <section key={from}>{leaf(from)} → <strong>{leaf(to)}</strong></section>)}
            </div>
          </div>
        </Modal>
      )}
      {modal === "movePreview" && movePreview && (
        <Modal heading={t("Revisar referências")} close={()=>setModal("")} wide>
          <div className="fields">
            <div className="move-changes">
              {movePreview.moves.map(({ from, to }) =>
                <div key={from}><strong>{from} → {to}</strong></div>)}
              {movePreview.ambiguous > 0 && <p>{t("{0} link(s) ambíguo(s) serão preservados.",movePreview.ambiguous)}</p>}
              {movePreview.changes.map(change=>
                <section key={change.name}><strong>{change.name}</strong>
                  {change.examples.map(([a,b],i)=><div key={i}>{a} → {b}</div>)}
                </section>)}
            </div>
            <button className="primary" disabled={busy}
              onClick={()=>run(()=>finishMove(movePreview))}>{t(movePreview.batch ? "Renomear e atualizar links" : "Mover e atualizar links")}</button>
            <button disabled={busy} onClick={()=>run(()=>finishMove(movePreview,false))}>{t(movePreview.batch ? "Renomear sem atualizar links" : "Mover sem atualizar")}</button>
            <button disabled={busy} onClick={()=>setModal("")}>{t("Cancelar")}</button>
            {formError && <p role="alert">{formError}</p>}
          </div>
        </Modal>
      )}
      {modal === "convert" && (
        <Modal heading={t("Criar cópia .sboard")} close={() => setModal("")}>
          <div className="fields">
            <p>{t("O original será preservado.")}</p>
            {conversion.length > 0 && <ul>{conversion.map(item => <li key={item}>{item}</li>)}</ul>}
            <button className="primary" disabled={busy} onClick={() => run(async () => {
              const copy = await api.convertCanvas(vault.id, file.name, file.revision);
              await refreshCreated([copy.name]);
              await openFile(copy.name);
              setModal("");
              notify([t("Cópia criada: {0}", copy.name), ...copy.warnings].join(" · "),true);
            })}>{t("Criar cópia")}</button>
            <button onClick={() => setModal("")}>{t("Cancelar")}</button>
            {formError && <p role="alert">{formError}</p>}
          </div>
        </Modal>
      )}

      {modal === "folder" && (
        <Modal heading={t("Nova pasta")} close={() => setModal("")}>
          <form onSubmit={createFolder} className="fields">
            <label className="stack">
              {t("Nome")}
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <label className="stack">
              {t("Pasta")}
              <select
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
              >
                <option value="">{activeBook.name}</option>
                {entries
                  .filter((e) => e.kind === "folder")
                  .map((e) => (
                    <option key={e.name}>{e.name}</option>
                  ))}
              </select>
            </label>
            {formError && <p role="alert">{formError}</p>}
            <button disabled={busy} className="primary">
              {t("Criar")}
            </button>
          </form>
        </Modal>
      )}

      {modal === "export" && file && (
        <Modal heading={t("Exportar para o Book")} close={() => setModal("")}>
          <form onSubmit={submitExport} className="fields">
            <label>
              {t("Formato")}
              <select
                aria-label={t("Formato de exportação")}
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value)}
              >
                <option value="pdf">PDF (.pdf)</option>
                {kind !== "html" && (
                  <option value="html">{t("HTML autônomo (.html)")}</option>
                )}
              </select>
            </label>
            <label className="stack">
              {t("Nome do arquivo")}
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <label className="stack">
              {t("Pasta de destino no Book")}
              <input
                list="vault-folders"
                placeholder={t("Raiz do Book ou pasta de destino")}
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
              />
              <datalist id="vault-folders">
                <option value="" />
                <option value="Exportados" />
                {entries
                  .filter((e) => e.kind === "folder")
                  .map((e) => (
                    <option key={e.name} value={e.name} />
                  ))}
              </datalist>
            </label>
            {formError && <p role="alert">{formError}</p>}
            <button disabled={busy} className="primary">
              {busy
                ? t("Exportando…")
                : t("Salvar {0} no Book", exportFormat.toUpperCase())}
            </button>
          </form>
        </Modal>
      )}

      {modal === "codebox" && (
        <Modal
          heading={
            codeLang === "copy"
              ? t("Box pronta para copiar")
              : t("Inserir bloco de código")
          }
          close={() => setModal("")}
          wide
        >
          <form onSubmit={submitCodeBox} className="fields">
            <label>
              {t("Formato / Linguagem")}
              <select
                aria-label={t("Linguagem do bloco")}
                value={codeLang}
                onChange={(e) => setCodeLang(e.target.value)}
              >
                <CodeLanguageOptions />
              </select>
            </label>
            <label className="stack">
              {t("Conteúdo (cole aqui — ⌘Enter para inserir)")}
              <textarea
                autoFocus
                rows="8"
                spellCheck={false}
                aria-label={t("Conteúdo do bloco de código")}
                placeholder={t("Cole o código, comando ou texto pronto para copiar…")}
                value={codeDraft}
                onChange={(e) => setCodeDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                    e.preventDefault();
                    submitCodeBox();
                  }
                }}
              />
            </label>
            <button type="submit" className="primary">
              {t("Inserir bloco")}
            </button>
          </form>
        </Modal>
      )}

      {modal === "folder-color" && manageTarget && (
        <Modal heading={t("Cor do ícone da pasta")} close={() => setModal("")}>
          <FolderColorControls
            name={leaf(manageTarget.name)}
            value={Object.hasOwn(folderColors, manageTarget.name) ? folderColors[manageTarget.name] : ""}
            highlight={
              Object.hasOwn(folderHighlights, manageTarget.name)
                ? folderHighlights[manageTarget.name]
                : null
            }
            dark={dark}
            accent={prefs.accent}
            onChange={(color) => changeFolderColor(manageTarget.name, color)}
            onChangeHighlight={(hl) => changeFolderHighlight(manageTarget.name, hl)}
          />
        </Modal>
      )}

      {modal === "moveSelection" && (
        <Modal heading={t("Mover para pasta")} close={() => setModal("")} wide>
          <form className="fields" onSubmit={event => {
            event.preventDefault();
            moveItems(moveTargets, folder);
          }}>
            <div className="move-changes">{moveTargets.map(path => <div key={path}>{path}</div>)}</div>
            <label className="stack">
              {t("Pasta")}
              <select value={folder} onChange={event => setFolder(event.target.value)}>
                <option value="">{activeBook.name}</option>
                {entries.filter(entry => entry.kind === "folder" && !selectedAncestor(excludedFolders, entry.name))
                  .map(entry => <option key={entry.name}>{entry.name}</option>)}
              </select>
            </label>
            {formError && <p role="alert">{formError}</p>}
            <button className="primary" disabled={busy || moveTargets.every(path => parent(path) === folder)}>{t("Mover")}</button>
          </form>
        </Modal>
      )}
      {modal === "manage" && manageTarget && (
        <Modal
          heading={t("Renomear / Mover")}
          close={() => setModal("")}
          wide
        >
          <form onSubmit={submitRenameOrMove} className="fields">
            <label className="stack">
              {t("Novo nome")}
              <textarea
                ref={renameFieldRef}
                className="rename-field"
                aria-label={t("Novo nome")}
                rows={1}
                spellCheck={false}
                value={name}
                onChange={(e) => setName(e.target.value.replace(/[\r\n]/g, ""))}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  if (!busy) e.currentTarget.form.requestSubmit();
                }}
                required
              />
            </label>
            <label className="stack">
              {t("Pasta")}
              <select
                title={folder || activeBook.name}
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
              >
                <option value="">{activeBook.name}</option>
                {entries
                  .filter(
                    (e) =>
                      e.kind === "folder" &&
                      e.name !== manageTarget.name &&
                      !e.name.startsWith(manageTarget.name + "/"),
                  )
                  .map((e) => (
                    <option key={e.name}>{e.name}</option>
                  ))}
              </select>
            </label>
            {formError && <p role="alert">{formError}</p>}
            <div className="manage-actions">
              <button disabled={busy} className="primary">
                {t("Renomear / Mover")}
              </button>
              <button
                type="button"
                className="danger-btn"
                disabled={busy}
                onClick={() => trashItems([manageTarget.name])}
              >
                <Trash2 size={14} />{" "}{t("Mover para Lixeira")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
const root = createRoot(document.getElementById("root"));
if (window === window.top) {
  root.render(<App />);
} else if (window.parent === window.top && window.frameElement?.matches("iframe.editor-frame")) {
  // Only the application's own same-origin document is mounted as an editor.
  // IPC remains confined to the trusted top-level preload.
  window.renderPane = pane => {
    if (!api) {
      const desktop = window.parent.solaris;
      api = window.solaris = {
        ...desktop,
        // pdf-lib checks the typed array constructor in the editor's own realm.
        async readPdfForMarkup(...args) {
          const result = await desktop.readPdfForMarkup(...args);
          const bytes = result.bytes;
          return bytes ? { ...result, bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) } : result;
        },
        async notebookFullscreen(...args) {
          const enabled = await desktop.notebookFullscreen(...args);
          pane.setImmersed(enabled);
          return enabled;
        },
      };
    }
    setLanguage(pane.language);
    document.documentElement.lang = pane.language;
    root.render(<App pane={pane} />);
  };
  window.addEventListener("pagehide", () => root.unmount(), { once: true });
}
