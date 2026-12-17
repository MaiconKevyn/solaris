import { ColorField } from "./StyleControls";
import { t } from "../desktop/i18n.mjs";
import React, { useState } from "react";
import { Cloud, HardDrive, FolderOpen, Plus, Trash2, Upload, X } from "lucide-react";

export const PRESETS = [
  { id: "paper", label: "Solaris Papel", accent: "#b25b32", swatch: "#fdfcf9" },
  { id: "obsidian", label: "Obsidian Ink", accent: "#9b7bff", swatch: "#1e1e24" },
  { id: "botanical", label: "Botânico", accent: "#2f7d57", swatch: "#f5f8f5" },
  { id: "blueprint", label: "Blueprint", accent: "#2563eb", swatch: "#f6f9fc" },
  { id: "sepia", label: "Sépia", accent: "#9c4a24", swatch: "#f6efe2" },
];

export const defaultAppearance = {
  theme: "system",
  preset: "paper",
  accent: "#b25b32",
  headingFont: "serif",
  font: "serif",
  size: 18,
  width: 700,
  boardBg: "dots",
  boxRadius: 12,
  css: "",
  enabledSnippets: {},
};

export default function AppearanceStudio({
  bookName, destination, busy, importFiles,
  storage, folder, revealFolder, changeStorage,
  language,
  changeLanguage,
  resume, setResume, claimLegacy,
  prefs,
  update,
  snippets,
  onSaveSnippet,
  onDeleteSnippet,
  close,
  Modal,
}) {
  const [tab, setTab] = useState("visual");
  const cloud = storage === "icloud";
  const [moving, setMoving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [storageError, setStorageError] = useState("");
  async function move() {
    setMoving(true);
    setProgress(0);
    setStorageError("");
    try {
      await changeStorage(cloud ? "local" : "icloud", (done, total) =>
        setProgress(total ? Math.floor(done / total * 100) : 0));
    } catch (error) {
      setStorageError(error.message.replace(/^Error invoking remote method .*?: Error: /, ""));
    } finally {
      setMoving(false);
    }
  }
  const [newSnippetName, setNewSnippetName] = useState("");
  const [editingSnippet, setEditingSnippet] = useState(null);
  const [snippetDraft, setSnippetDraft] = useState("");
  const [snippetError, setSnippetError] = useState("");

  const field = (key, value) => update({ ...prefs, [key]: value });

  const applyPreset = (preset) => {
    const patch = { preset: preset.id, accent: preset.accent };
    if (preset.id === "obsidian") patch.theme = "dark";
    update({ ...prefs, ...patch });
  };

  const toggleSnippet = (name) => {
    const next = {
      ...(prefs.enabledSnippets || {}),
      [name]: !prefs.enabledSnippets?.[name],
    };
    update({ ...prefs, enabledSnippets: next });
  };

  const handleCreateSnippet = async (e) => {
    e.preventDefault();
    setSnippetError("");
    let base = newSnippetName.trim();
    if (!base) return;
    if (!base.endsWith(".css")) base += ".css";
    try {
      const starter = `/* Snippet ${base} */\n.prose h2 { color: var(--accent); }\n`;
      await onSaveSnippet(base, starter);
      update({
        ...prefs,
        enabledSnippets: { ...(prefs.enabledSnippets || {}), [base]: true },
      });
      setNewSnippetName("");
      setEditingSnippet(base);
      setSnippetDraft(starter);
    } catch (err) {
      setSnippetError(err.message);
    }
  };

  const handleSaveEditedSnippet = async () => {
    if (!editingSnippet) return;
    setSnippetError("");
    try {
      await onSaveSnippet(editingSnippet, snippetDraft);
      setEditingSnippet(null);
    } catch (err) {
      setSnippetError(err.message);
    }
  };

  return (
    <Modal heading={t("Configurações")} close={close} wide locked={moving}>
      <div className="studio-tabs" role="tablist" inert={moving ? "" : undefined}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "visual"}
          onClick={() => setTab("visual")}
        >
          {t("Visual & Presets")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "board"}
          onClick={() => setTab("board")}
        >
          {t("Quadros & Tipografia")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "snippets"}
          onClick={() => setTab("snippets")}
        >
          CSS Snippets ({snippets.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "language"}
          onClick={() => setTab("language")}
        >
          {t("Idioma")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "import"}
          onClick={() => setTab("import")}>
          {t("Importação")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "storage"}
          onClick={() => setTab("storage")}>
          {t("Armazenamento")}
        </button>
      </div>

      {tab === "storage" && (
        <div className="fields storage-settings">
          <div className="storage-location">
            {cloud ? <Cloud /> : <HardDrive />}
            <div>
              <strong>{cloud ? "iCloud Drive" : t("Neste Mac")}</strong>
              <div>{folder}</div>
            </div>
            <button className="secondary-btn" disabled={busy || moving}
              onClick={() => revealFolder().catch(error => setStorageError(error.message))}>
              <FolderOpen size={16} /> {t("Abrir no Finder")}
            </button>
          </div>
          <p>{cloud
            ? t("O iCloud sincroniza os arquivos e as exclusões. No Finder, use Manter Downloads para trabalhar offline.")
            : t("Os arquivos ficam neste Mac. No iCloud Drive, adições, edições e exclusões serão sincronizadas.")}</p>
          <section>
            <strong>{cloud ? t("Voltar ao Mac") : t("Usar o iCloud Drive")}</strong>
            <p>{t("O Solaris vai verificar a cópia em uma nova pasta e reabrir o acervo. A pasta anterior será mantida. O histórico de versões continua neste Mac.")}</p>
            {!cloud && <p>{t("Uma cópia dos Books e ajustes atuais também será salva no iCloud.")}</p>}
            {moving ? <div role="status">
              {t("Copiando e verificando arquivos… {0}%", progress)}
              <progress max="100" value={progress} />
            </div> : <button className="primary" disabled={busy} onClick={move}>
              {cloud ? <HardDrive size={16} /> : <Cloud size={16} />}
              {cloud ? t("Copiar e usar neste Mac") : t("Copiar e usar no iCloud Drive")}
            </button>}
            {storageError && <p role="alert">{storageError}</p>}
          </section>
        </div>
      )}

      {tab === "import" && (
        <div className="fields notebook-settings">
          <section>
            <strong>{t("Pasta de destino")}</strong>
            <p>{[bookName, destination].filter(Boolean).join(" / ")}</p>
            <button type="button" disabled={busy} onClick={importFiles}>
              <Upload size={16} /> {t("Importar arquivos")}
            </button>
          </section>
        </div>
      )}

      {tab === "language" && (
        <div className="fields">
          <label>
            {t("Idioma do aplicativo")}
            <select value={language} onChange={(event) => changeLanguage(event.target.value)}>
              <option value="pt-BR" lang="pt-BR">Português (Brasil)</option>
              <option value="en-US" lang="en-US">English (US)</option>
            </select>
          </label>
        </div>
      )}

      {tab === "visual" && (
        <div className="fields">
          <label>
            {t("Retomar abas dos Books ao abrir")}
            <input type="checkbox" checked={resume} onChange={e => setResume(e.target.checked)} />
          </label>
          {claimLegacy && <button type="button" onClick={claimLegacy}>
            {t("Confirmo que os favoritos e ajustes antigos deste nome pertencem a esta pasta. Importar.")}
          </button>}
          <div className="preset-grid">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={
                  "preset-btn" + (prefs.preset === p.id ? " active" : "")
                }
                onClick={() => applyPreset(p)}
              >
                <span
                  className="preset-swatch"
                  style={{ background: p.swatch, borderColor: p.accent }}
                >
                  <span style={{ background: p.accent }} />
                </span>
                <span>{t(p.label)}</span>
              </button>
            ))}
          </div>

          <label>
            {t("Tema")}
            <select
              aria-label={t("Tema")}
              value={prefs.theme}
              onChange={(e) => field("theme", e.target.value)}
            >
              <option value="system">{t("Do sistema")}</option>
              <option value="light">{t("Claro")}</option>
              <option value="dark">{t("Escuro")}</option>
            </select>
          </label>
          <label>
            {t("Cor de destaque")}
            <ColorField value={prefs.accent}
              onChange={(e) => field("accent", e.target.value)}
            />
          </label>
          <label className="stack">
            {t("CSS personalizado")}
            <textarea
              rows="4"
              spellCheck={false}
              placeholder=".prose h1 { font-style: italic; }"
              value={prefs.css}
              onChange={(e) => field("css", e.target.value)}
            />
          </label>
          <button type="button" onClick={() => update(defaultAppearance)}>
            {t("Restaurar aparência padrão")}
          </button>
        </div>
      )}

      {tab === "board" && (
        <div className="fields">
          <label>
            {t("Fonte de títulos")}
            <select
              aria-label={t("Fonte de títulos")}
              value={prefs.headingFont || "serif"}
              onChange={(e) => field("headingFont", e.target.value)}
            >
              <option value="serif">{t("Serifada (Georgia)")}</option>
              <option value="sans-serif">{t("Sem serifa")}</option>
              <option value="monospace">{t("Monoespaçada")}</option>
            </select>
          </label>
          <label>
            {t("Fonte de leitura")}
            <select
              aria-label={t("Fonte de leitura")}
              value={prefs.font}
              onChange={(e) => field("font", e.target.value)}
            >
              <option value="serif">{t("Serifada")}</option>
              <option value="sans-serif">{t("Sem serifa")}</option>
              <option value="monospace">{t("Monoespaçada")}</option>
            </select>
          </label>
          <label>
            {t("Tamanho ·")}{" "}{prefs.size} px
            <input
              type="range"
              min="14"
              max="28"
              value={prefs.size}
              onChange={(e) => field("size", +e.target.value)}
            />
          </label>
          <label>
            {t("Largura ·")}{" "}{prefs.width} px
            <input
              type="range"
              min="480"
              max="1080"
              step="20"
              value={prefs.width}
              onChange={(e) => field("width", +e.target.value)}
            />
          </label>
          <label>
            {t("Fundo dos Quadros (.sboard)")}
            <select
              aria-label={t("Fundo dos Quadros")}
              value={prefs.boardBg || "dots"}
              onChange={(e) => field("boardBg", e.target.value)}
            >
              <option value="dots">{t("Pontilhado")}</option>
              <option value="grid">{t("Quadriculado")}</option>
              <option value="lined">{t("Pautado")}</option>
              <option value="stripes">{t("Listrado")}</option>
              <option value="diagonal">Diagonal</option>
              <option value="plain">{t("Sem nada (Liso)")}</option>
            </select>
          </label>
          <label>
            {t("Arredondamento dos boxes ·")}{" "}{prefs.boxRadius ?? 12} px
            <input
              type="range"
              min="0"
              max="24"
              value={prefs.boxRadius ?? 12}
              onChange={(e) => field("boxRadius", +e.target.value)}
            />
          </label>
        </div>
      )}

      {tab === "snippets" && (
        <div className="fields">
          <p className="hint" style={{ padding: 0, margin: 0 }}>
            {t("Snippets salvos em")}{" "}<code>.solaris/snippets/</code>{" "}{t("na pasta do Solaris. Os estilos valem para todos os Books.")}
          </p>
          <form onSubmit={handleCreateSnippet} className="snippet-create-row">
            <input
              aria-label={t("Nome do snippet CSS")}
              placeholder={t("ex: boxes-coloridos.css")}
              value={newSnippetName}
              onChange={(e) => setNewSnippetName(e.target.value)}
            />
            <button type="submit" className="primary">
              <Plus size={14} />{" "}{t("Criar")}
            </button>
          </form>
          {snippetError && <p role="alert">{snippetError}</p>}

          <div className="snippet-list">
            {snippets.map((s) => (
              <div key={s.name} className="snippet-item">
                <label className="snippet-toggle">
                  <input
                    type="checkbox"
                    checked={Boolean(prefs.enabledSnippets?.[s.name])}
                    onChange={() => toggleSnippet(s.name)}
                  />
                  <span>{s.name}</span>
                </label>
                <div className="snippet-actions">
                  <button
                    type="button"
                    className="mini-action-btn"
                    onClick={() => {
                      setEditingSnippet(s.name);
                      setSnippetDraft(s.css);
                    }}
                  >
                    {t("Editar")}
                  </button>
                  <button
                    type="button"
                    className="icon danger-icon"
                    title={t("Excluir snippet")}
                    aria-label={t("Excluir ") + s.name}
                    onClick={() => onDeleteSnippet(s.name)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
            {snippets.length === 0 && (
              <p className="hint">{t("Nenhum snippet salvo.")}</p>
            )}
          </div>

          {editingSnippet && (
            <div className="snippet-editor-box">
              <div className="snippet-editor-head">
                <strong>{t("Editando")}{" "}{editingSnippet}</strong>
                <button
                  type="button"
                  className="icon"
                  aria-label={t("Cancelar edição")}
                  onClick={() => setEditingSnippet(null)}
                >
                  <X size={14} />
                </button>
              </div>
              <textarea
                rows="5"
                spellCheck={false}
                value={snippetDraft}
                onChange={(e) => setSnippetDraft(e.target.value)}
              />
              <button
                type="button"
                className="primary"
                onClick={handleSaveEditedSnippet}
              >
                {t("Salvar snippet")}
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
