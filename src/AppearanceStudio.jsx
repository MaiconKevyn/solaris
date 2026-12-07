import React, { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";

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
  prefs,
  update,
  snippets,
  onSaveSnippet,
  onDeleteSnippet,
  close,
  Modal,
}) {
  const [tab, setTab] = useState("visual");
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
    <Modal heading="Aparência" close={close} wide>
      <div className="studio-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "visual"}
          onClick={() => setTab("visual")}
        >
          Visual &amp; Presets
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "board"}
          onClick={() => setTab("board")}
        >
          Quadros &amp; Tipografia
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "snippets"}
          onClick={() => setTab("snippets")}
        >
          CSS Snippets ({snippets.length})
        </button>
      </div>

      {tab === "visual" && (
        <div className="fields">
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
                <span>{p.label}</span>
              </button>
            ))}
          </div>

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
          <button type="button" onClick={() => update(defaultAppearance)}>
            Restaurar aparência padrão
          </button>
        </div>
      )}

      {tab === "board" && (
        <div className="fields">
          <label>
            Fonte de títulos
            <select
              aria-label="Fonte de títulos"
              value={prefs.headingFont || "serif"}
              onChange={(e) => field("headingFont", e.target.value)}
            >
              <option value="serif">Serifada (Georgia)</option>
              <option value="sans-serif">Sem serifa</option>
              <option value="monospace">Monoespaçada</option>
            </select>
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
          <label>
            Fundo dos Quadros (.sboard)
            <select
              aria-label="Fundo dos Quadros"
              value={prefs.boardBg || "dots"}
              onChange={(e) => field("boardBg", e.target.value)}
            >
              <option value="dots">Pontilhado</option>
              <option value="grid">Quadriculado</option>
              <option value="lined">Pautado</option>
              <option value="stripes">Listrado</option>
              <option value="diagonal">Diagonal</option>
              <option value="plain">Sem nada (Liso)</option>
            </select>
          </label>
          <label>
            Arredondamento dos boxes · {prefs.boxRadius ?? 12} px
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
            Snippets salvos em <code>.solaris/snippets/</code> dentro do cofre
            atual. Ative ou desative estilos modulares como no Obsidian.
          </p>
          <form onSubmit={handleCreateSnippet} className="snippet-create-row">
            <input
              aria-label="Nome do snippet CSS"
              placeholder="ex: boxes-coloridos.css"
              value={newSnippetName}
              onChange={(e) => setNewSnippetName(e.target.value)}
            />
            <button type="submit" className="primary">
              <Plus size={14} /> Criar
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
                    Editar
                  </button>
                  <button
                    type="button"
                    className="icon danger-icon"
                    title="Excluir snippet"
                    aria-label={"Excluir " + s.name}
                    onClick={() => onDeleteSnippet(s.name)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
            {snippets.length === 0 && (
              <p className="hint">Nenhum snippet neste cofre ainda.</p>
            )}
          </div>

          {editingSnippet && (
            <div className="snippet-editor-box">
              <div className="snippet-editor-head">
                <strong>Editando {editingSnippet}</strong>
                <button
                  type="button"
                  className="icon"
                  aria-label="Cancelar edição"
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
                Salvar snippet
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
