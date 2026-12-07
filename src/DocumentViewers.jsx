import React, { useState } from "react";
import {
  Code2,
  Columns2,
  Eye,
  LayoutGrid,
  ShieldCheck,
} from "lucide-react";
import { vaultFileUrl } from "./Board";

export function PdfViewer({ vault, file, boards, onPinToBoard }) {
  const [targetBoard, setTargetBoard] = useState(boards[0]?.name || "");
  const src = vaultFileUrl(vault, file);

  return (
    <div className="doc-viewer">
      <div className="doc-subbar">
        <span className="badge-pill">
          <ShieldCheck size={13} /> PDF Local · Leitor Nativo
        </span>
        {boards.length > 0 && (
          <div className="doc-subbar-group">
            <select
              aria-label="Escolher quadro para fixar PDF"
              value={targetBoard || boards[0]?.name || ""}
              onChange={(e) => setTargetBoard(e.target.value)}
            >
              {boards.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secondary-btn"
              onClick={() =>
                onPinToBoard(targetBoard || boards[0].name, {
                  type: "pdf",
                  file,
                  title: file.split("/").pop(),
                })
              }
            >
              <LayoutGrid size={13} /> Fixar no Quadro
            </button>
          </div>
        )}
      </div>
      <div className="pdf-frame-wrap">
        <iframe
          key={src}
          title={file}
          src={src}
          className="pdf-iframe"
        />
      </div>
    </div>
  );
}

export function HtmlViewer({ body, busy, edit, file, boards, onPinToBoard }) {
  const [viewMode, setViewMode] = useState("preview");
  const [allowScripts, setAllowScripts] = useState(false);
  const [targetBoard, setTargetBoard] = useState(boards[0]?.name || "");

  return (
    <div className="doc-viewer">
      <div className="doc-subbar">
        <div className="segment">
          {[
            ["preview", Eye, "Visualizar"],
            ["split", Columns2, "Dividido"],
            ["code", Code2, "Código"],
          ].map(([key, Icon, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={viewMode === key}
              onClick={() => setViewMode(key)}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>

        <div className="doc-subbar-group">
          <span className="badge-pill">
            <ShieldCheck size={13} /> Sandbox Offline
          </span>
          <label className="mini-check">
            <input
              type="checkbox"
              checked={allowScripts}
              onChange={(e) => setAllowScripts(e.target.checked)}
            />
            Permitir JS local
          </label>
          {boards.length > 0 && (
            <>
              <select
                aria-label="Escolher quadro para fixar HTML"
                value={targetBoard || boards[0]?.name || ""}
                onChange={(e) => setTargetBoard(e.target.value)}
              >
                {boards.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="secondary-btn"
                onClick={() =>
                  onPinToBoard(targetBoard || boards[0].name, {
                    type: "html",
                    file,
                    title: file.split("/").pop(),
                  })
                }
              >
                <LayoutGrid size={13} /> Fixar no Quadro
              </button>
            </>
          )}
        </div>
      </div>

      <div className={"html-workspace mode-" + viewMode}>
        {(viewMode === "code" || viewMode === "split") && (
          <textarea
            className="html-code-editor"
            aria-label="Editor HTML"
            readOnly={busy}
            spellCheck={false}
            value={body}
            onChange={(e) => edit(e.target.value)}
          />
        )}
        {(viewMode === "preview" || viewMode === "split") && (
          <div className="html-preview-pane">
            <iframe
              title={file}
              className="html-iframe"
              sandbox={allowScripts ? "allow-scripts" : ""}
              srcDoc={body}
            />
          </div>
        )}
      </div>
    </div>
  );
}
