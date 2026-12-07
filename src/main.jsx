import React, { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Sun,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  PanelLeft,
  Paperclip,
  Pencil,
  PenTool,
  Plus,
  Search,
  Settings2,
  Upload,
  X,
  RotateCw,
} from "lucide-react";
import Preview, { LocalImage } from "./Preview";
import { documentSession } from "./document";
import "./style.css";

window.EXCALIDRAW_ASSET_PATH = "solaris://app/";
const Drawing = lazy(() => import("./Drawing"));
const api = window.solaris;
const leaf = (path) => path?.split("/").pop() || "";
const title = (path) =>
  leaf(path).replace(/\.(?:md|markdown|excalidraw)$/i, "");
const parent = (path) => path?.split("/").slice(0, -1).join("/") || "";
const defaults = {
  theme: "system",
  accent: "#b25b32",
  font: "serif",
  size: 18,
  width: 700,
  css: "",
};
function initialPrefs() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem("appearance")) };
  } catch {
    return defaults;
  }
}
const fileIcons = {
  folder: Folder,
  drawing: PenTool,
  note: FileText,
  attachment: Paperclip,
};
const types = {
  note: "Nota Markdown",
  drawing: "Desenho Excalidraw",
  attachment: "Anexo",
};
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
function Modal({ heading, close, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <header>
        <h2>{heading}</h2>
        <IconButton label="Fechar" onClick={close}>
          <X />
        </IconButton>
      </header>
      {children}
    </dialog>
  );
}
function Appearance({ prefs, update, close }) {
  const field = (key, value) => update({ ...prefs, [key]: value });
  return (
    <Modal heading="Aparência" close={close}>
      <div className="fields">
        <label>
          Tema
          <select
            aria-label="Tema"
            value={prefs.theme}
            onChange={(e) => field("theme", e.target.value)}
          >
            <option value="system">Do sistema</option>
            <option value="light">Claro</option>
            <option value="dark">Escuro</option>
          </select>
        </label>
        <label>
          Cor de destaque
          <input
            type="color"
            value={prefs.accent}
            onChange={(e) => field("accent", e.target.value)}
          />
        </label>
        <label>
          Fonte de leitura
          <select
            aria-label="Fonte de leitura"
            value={prefs.font}
            onChange={(e) => field("font", e.target.value)}
          >
            <option value="serif">Serifada</option>
            <option value="sans-serif">Sem serifa</option>
            <option value="monospace">Monoespaçada</option>
          </select>
        </label>
        <label>
          Tamanho · {prefs.size} px
          <input
            type="range"
            min="14"
            max="28"
            value={prefs.size}
            onChange={(e) => field("size", +e.target.value)}
          />
        </label>
        <label>
          Largura · {prefs.width} px
          <input
            type="range"
            min="480"
            max="1080"
            step="20"
            value={prefs.width}
            onChange={(e) => field("width", +e.target.value)}
          />
        </label>
        <label className="stack">
          CSS personalizado
          <textarea
            rows="4"
            spellCheck={false}
            placeholder=".prose h1 { font-style: italic; }"
            value={prefs.css}
            onChange={(e) => field("css", e.target.value)}
          />
        </label>
        <button onClick={() => update(defaults)}>
          Restaurar aparência padrão
        </button>
      </div>
    </Modal>
  );
}

function App() {
  const [vault, setVault] = useState(null),
    [entries, setEntries] = useState([]);
  const [file, setFile] = useState(null),
    [body, setBody] = useState(""),
    [mode, setMode] = useState("read");
  const [status, setStatus] = useState("Salvo no Mac"),
    [notice, notify] = useState("");
  const [collapsed, collapse] = useState(new Set()),
    [query, search] = useState(""),
    [sidebar, showSidebar] = useState(true);
  const [modal, setModal] = useState(""),
    [name, setName] = useState(""),
    [folder, setFolder] = useState("");
  const [formError, setFormError] = useState(""),
    [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState(initialPrefs),
    [systemDark, setSystemDark] = useState(
      matchMedia("(prefers-color-scheme: dark)").matches,
    );
  const dark =
    prefs.theme === "dark" || (prefs.theme === "system" && systemDark);
  const lock = useRef(false),
    scope = useRef(null),
    input = useRef(null),
    session = useRef(null);
  if (!session.current)
    session.current = documentSession(
      (...args) => api.save(scope.current.id, ...args),
      setStatus,
      (newName) => {
        setFile((old) => ({ ...old, name: newName }));
        notify(
          "O arquivo mudou no disco. Suas alterações foram salvas em " +
            newName +
            ".",
        );
        api
          .list(scope.current.id)
          .then(setEntries)
          .catch((e) => notify(e.message));
      },
    );
  const draft = session.current;
  async function run(action) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await draft.flush();
      await action();
    } catch (error) {
      notify(error.message);
      setFormError(error.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function load(next, edit = false) {
    draft.open(next);
    setFile(next && { ...next, viewId: crypto.randomUUID() });
    setBody(next?.content ?? "");
    setMode(edit ? "edit" : "read");
    setStatus("Salvo no Mac");
  }
  async function openFile(name, edit = false) {
    const next = await api.read(scope.current.id, name);
    load(next, edit);
    collapse(
      (old) => new Set([...old].filter((dir) => !name.startsWith(dir + "/"))),
    );
  }
  async function openVault(next) {
    scope.current = next;
    setVault(next);
    setEntries([]);
    search("");
    collapse(new Set());
    load(null);
    const files = await api.list(next.id);
    setEntries(files);
    const first =
      files.find((e) => e.name === "Primeiros passos.md") ||
      files.find((e) => e.kind === "note") ||
      files.find((e) => e.kind !== "folder");
    if (first) await openFile(first.name);
  }
  useEffect(() => {
    run(async () => openVault(await api.current()));
  }, []);
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const listen = (e) => setSystemDark(e.matches);
    media.addEventListener("change", listen);
    return () => media.removeEventListener("change", listen);
  }, []);
  useEffect(() => {
    localStorage.setItem("appearance", JSON.stringify(prefs));
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [prefs, dark]);
  function choose() {
    run(async () => {
      const next = await api.choose(vault.id);
      if (next) await openVault(next);
    });
  }
  function newItem(kind) {
    setName("");
    setFolder(parent(file?.name));
    setFormError("");
    setModal(kind);
  }
  function create(e) {
    e.preventDefault();
    run(async () => {
      let base = name.trim();
      if (!base || /[/\\]/.test(base) || base.startsWith("."))
        throw new Error("Informe um nome de arquivo válido.");
      if (modal === "note" && !/\.(md|markdown)$/i.test(base)) base += ".md";
      if (modal === "drawing" && !/\.excalidraw$/i.test(base))
        base += ".excalidraw";
      const path = folder ? folder + "/" + base : base;
      if (entries.some((entry) => entry.name === path))
        throw new Error("Esse nome já existe nesta pasta.");
      await api.create(vault.id, path, modal);
      setEntries(await api.list(vault.id));
      search("");
      if (modal !== "folder") await openFile(path, true);
      else
        collapse(
          (old) =>
            new Set([...old].filter((dir) => !path.startsWith(dir + "/"))),
        );
      setModal("");
    });
  }
  function navigate(name) {
    run(() => openFile(name));
  }
  function refresh() {
    run(async () => {
      const files = await api.list(vault.id);
      setEntries(files);
      const active = draft.current();
      if (active && files.some((entry) => entry.name === active.name)) {
        const next = await api.read(vault.id, active.name);
        if (next.revision !== active.revision) load(next, mode === "edit");
      } else if (active) {
        load(null);
        notify("O arquivo foi movido ou excluído no Finder.");
      }
    });
  }
  function importFiles() {
    run(async () => {
      const errors = await api.importFiles(vault.id, parent(file?.name));
      setEntries(await api.list(vault.id));
      if (errors.length) notify(errors.join(" · "));
    });
  }
  function edit(text) {
    if (!lock.current) {
      draft.change(text);
      setBody(text);
    }
  }
  const commands = useRef(null);
  commands.current = (cmd) => {
    if (cmd === "close") {
      run(() => api.closeReady());
      return;
    }
    if (cmd === "save") {
      run(async () => {});
      return;
    }
    if (modal || lock.current || !vault) return;
    if (cmd === "refresh") refresh();
    if (cmd === "choose") choose();
    if (cmd === "note") newItem("note");
    if (cmd === "settings") setModal("settings");
    if (cmd === "search") {
      showSidebar(true);
      requestAnimationFrame(() => input.current?.focus());
    }
  };
  useEffect(() => api.onCommand((cmd) => commands.current(cmd)), []);
  useEffect(() => {
    const refreshOnFocus = () => commands.current("refresh");
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, []);
  const kind =
    entries.find((e) => e.name === file?.name)?.kind ||
    (file?.name.endsWith(".excalidraw") ? "drawing" : "note");
  const visible = entries.filter((e) =>
    query.trim()
      ? e.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
      : ![...collapsed].some((dir) => e.name.startsWith(dir + "/")),
  );
  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
  return (
    <div
      className={"app" + (!sidebar ? " folded" : "")}
      style={{
        "--accent": prefs.accent,
        "--page-width": prefs.width + "px",
        "--reading-size": prefs.size + "px",
        "--reading-font": prefs.font,
      }}
    >
      <style>{prefs.css}</style>
      <div className="titlebar">
        <div className="chrome-left">Solaris</div>
        <div className="breadcrumb">
          <IconButton
            label="Alternar barra lateral"
            onClick={() => showSidebar(!sidebar)}
          >
            <PanelLeft />
          </IconButton>
          <span>{vault?.name}</span>
          {file && (
            <>
              <ChevronRight size={13} />
              <strong>{file.name}</strong>
            </>
          )}
        </div>
      </div>
      {sidebar && (
        <aside>
          <div className="brand">
            <span className="sun">
              <Sun size={21} />
            </span>
            Solaris
          </div>
          <button className="vault" onClick={choose} disabled={busy || !vault}>
            <BookOpen />
            <span>{vault?.name || "Abrindo cofre"}</span>
            <ChevronsUpDown />
          </button>
          <div className="search">
            <Search size={16} />
            <input
              ref={input}
              aria-label="Buscar arquivos"
              placeholder="Buscar arquivos"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <kbd>⌘ K</kbd>
          </div>
          <button
            className="primary new-note"
            disabled={busy || !vault}
            onClick={() => newItem("note")}
          >
            <Plus />
            Nova nota
          </button>
          <div className="tree-head">
            <strong>Arquivos</strong>
            <div>
              <IconButton
                label="Novo desenho"
                onClick={() => newItem("drawing")}
              >
                <PenTool />
              </IconButton>
              <IconButton label="Nova pasta" onClick={() => newItem("folder")}>
                <FolderPlus />
              </IconButton>
              <IconButton label="Importar arquivos" onClick={importFiles}>
                <Upload />
              </IconButton>
              <IconButton label="Atualizar cofre" onClick={refresh}>
                <RotateCw />
              </IconButton>
            </div>
          </div>
          <nav aria-label="Arquivos do cofre">
            {visible.map((entry) => {
              const Icon = fileIcons[entry.kind],
                dir = entry.kind === "folder";
              return (
                <button
                  key={entry.name}
                  disabled={busy}
                  title={entry.name}
                  className={
                    "entry" + (file?.name === entry.name ? " active" : "")
                  }
                  style={{
                    paddingLeft:
                      10 +
                      (query
                        ? 0
                        : Math.min(8, entry.name.split("/").length - 1)) *
                        12,
                  }}
                  onClick={() => {
                    if (dir)
                      collapse((old) => {
                        const next = new Set(old);
                        if (!next.delete(entry.name)) next.add(entry.name);
                        return next;
                      });
                    else navigate(entry.name);
                  }}
                >
                  {dir &&
                    (collapsed.has(entry.name) ? (
                      <ChevronRight size={12} />
                    ) : (
                      <ChevronDown size={12} />
                    ))}
                  <Icon size={15} />
                  <span>
                    {query
                      ? entry.name
                      : dir || entry.kind === "attachment"
                        ? leaf(entry.name)
                        : title(entry.name)}
                  </span>
                </button>
              );
            })}
            {!visible.length && (
              <p className="hint">
                {query ? "Nenhum arquivo encontrado." : "Cofre vazio."}
              </p>
            )}
          </nav>
          <div className="aside-foot">
            <button onClick={() => setModal("settings")}>
              <Settings2 size={17} />
              Aparência
            </button>
            <IconButton
              label="Abrir cofre no Finder"
              onClick={() => run(() => api.reveal(vault.id))}
            >
              <FolderOpen />
            </IconButton>
          </div>
        </aside>
      )}
      <main>
        {notice && (
          <div className="notice" role="alert">
            <span>{notice}</span>
            <IconButton label="Dispensar aviso" onClick={() => notify("")}>
              <X />
            </IconButton>
          </div>
        )}
        {file ? (
          <>
            <div className="toolbar">
              <div className="type">
                {kind === "note" ? (
                  <FileText />
                ) : kind === "drawing" ? (
                  <PenTool />
                ) : (
                  <Paperclip />
                )}
                {types[kind]}
              </div>
              <div className="actions">
                {kind === "note" && (
                  <div className="segment">
                    {[
                      ["read", BookOpen, "Ler"],
                      ["edit", Pencil, "Editar"],
                    ].map(([key, Icon, label]) => (
                      <button
                        key={key}
                        aria-pressed={mode === key}
                        onClick={() => setMode(key)}
                      >
                        <Icon size={14} />
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                <IconButton
                  label="Mostrar arquivo no Finder"
                  onClick={() => run(() => api.reveal(vault.id, file.name))}
                >
                  <FolderOpen />
                </IconButton>
              </div>
            </div>
            {kind === "note" &&
              (mode === "edit" ? (
                <textarea
                  className="editor"
                  aria-label="Editor Markdown"
                  readOnly={busy}
                  autoFocus
                  spellCheck={false}
                  value={body}
                  onChange={(e) => edit(e.target.value)}
                />
              ) : (
                <div className="paper" key={file.name}>
                  <Preview
                    text={body}
                    file={file.name}
                    vault={vault.id}
                    entries={entries}
                    dark={dark}
                    navigate={navigate}
                    notify={notify}
                  />
                </div>
              ))}
            {kind === "drawing" && (
              <div className="canvas">
                <Suspense fallback={<p className="hint">Abrindo desenho…</p>}>
                  <Drawing
                    key={file.viewId}
                    initial={file.content}
                    dark={dark}
                    change={edit}
                  />
                </Suspense>
              </div>
            )}
            {kind === "attachment" && (
              <div className="empty">
                <Paperclip />
                <h2>{leaf(file.name)}</h2>
                {/\.(png|jpe?g|webp|gif|avif)$/i.test(file.name) && (
                  <LocalImage vault={vault.id} name={file.name} />
                )}
                <button
                  onClick={() => run(() => api.reveal(vault.id, file.name))}
                >
                  Mostrar no Finder
                </button>
              </div>
            )}
            <footer>
              <span>
                <Check size={14} />
                {status}
              </span>
              <span>
                {kind === "note"
                  ? wordCount + (wordCount === 1 ? " palavra" : " palavras")
                  : types[kind]}
              </span>
            </footer>
          </>
        ) : (
          <div className="empty">
            <Sun size={32} />
            <h1>{busy ? "Abrindo caderno…" : "Seu caderno"}</h1>
            <button
              className="primary"
              disabled={busy || !vault}
              onClick={() => newItem("note")}
            >
              Criar primeira nota
            </button>
          </div>
        )}
      </main>
      {modal === "settings" && (
        <Appearance
          prefs={prefs}
          update={setPrefs}
          close={() => setModal("")}
        />
      )}
      {["note", "drawing", "folder"].includes(modal) && (
        <Modal
          heading={
            {
              note: "Nova nota",
              drawing: "Novo desenho",
              folder: "Nova pasta",
            }[modal]
          }
          close={() => setModal("")}
        >
          <form onSubmit={create} className="fields">
            <label className="stack">
              Nome
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <label className="stack">
              Pasta
              <select
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
              >
                <option value="">{vault.name}</option>
                {entries
                  .filter((e) => e.kind === "folder")
                  .map((e) => (
                    <option key={e.name}>{e.name}</option>
                  ))}
              </select>
            </label>
            {formError && <p role="alert">{formError}</p>}
            <button disabled={busy} className="primary">
              Criar
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
