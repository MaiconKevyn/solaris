import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Code2,
  Columns2,
  Eye,
  LayoutGrid,
  ShieldCheck,
} from "lucide-react";
import { vaultFileUrl } from "./Board";
import { getViewState, patchViewState } from "./viewState";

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

export function HtmlViewer({
  vault,
  vaultName,
  body,
  busy,
  edit,
  file,
  boards,
  onPinToBoard,
}) {
  const preview = useMemo(() => {
    const url = vaultFileUrl(vault, file);
    const doc = new DOMParser().parseFromString(body, "text/html");
    const base = doc.querySelector("base[href]") || doc.createElement("base");
    try {
      base.href = new URL(base.getAttribute("href") || "", url).href;
    } catch {
      base.href = url;
    }
    doc.head.prepend(base);
    const doctype = doc.doctype ? new XMLSerializer().serializeToString(doc.doctype) : "";
    return doctype + doc.documentElement.outerHTML;
  }, [vault, file, body]);
  const saved = getViewState(vaultName, file);
  const [viewMode, setViewMode] = useState(saved?.htmlViewMode || "preview");
  const [allowScripts, setAllowScripts] = useState(Boolean(saved?.allowScripts));
  const [targetBoard, setTargetBoard] = useState(boards[0]?.name || "");
  const codeRef = useRef(null);
  const iframeRef = useRef(null);
  const iframeCleanupRef = useRef(null);

  useEffect(() => {
    const s = getViewState(vaultName, file);
    if (codeRef.current && Number.isFinite(s?.codeScrollTop)) {
      codeRef.current.scrollTop = s.codeScrollTop;
    }
  }, [vaultName, file, viewMode]);

  useEffect(() => {
    patchViewState(vaultName, file, { htmlViewMode: viewMode, allowScripts });
  }, [vaultName, file, viewMode, allowScripts]);

  useEffect(() => {
    return () => {
      iframeCleanupRef.current?.();
      const patch = {};
      if (codeRef.current) patch.codeScrollTop = Math.round(codeRef.current.scrollTop);
      if (!allowScripts) {
        try {
          const y = iframeRef.current?.contentWindow?.scrollY;
          if (Number.isFinite(y)) patch.previewScrollTop = Math.round(y);
        } catch {
          // opaque sandbox
        }
      }
      if (Object.keys(patch).length) patchViewState(vaultName, file, patch);
    };
  }, [vaultName, file, allowScripts]);

  const handleIframeLoad = () => {
    iframeCleanupRef.current?.();
    iframeCleanupRef.current = null;
    if (allowScripts) return;
    try {
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      const s = getViewState(vaultName, file);
      if (Number.isFinite(s?.previewScrollTop) && s.previewScrollTop > 0) {
        win.scrollTo(0, s.previewScrollTop);
      }
      const onScroll = () => {
        patchViewState(vaultName, file, {
          previewScrollTop: Math.round(win.scrollY),
        });
      };
      win.addEventListener("scroll", onScroll, { passive: true });
      iframeCleanupRef.current = () => win.removeEventListener("scroll", onScroll);
    } catch {
      // ignore sandbox access restrictions
    }
  };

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
            ref={codeRef}
            className="html-code-editor"
            aria-label="Editor HTML"
            readOnly={busy}
            spellCheck={false}
            value={body}
            onScroll={(e) =>
              patchViewState(vaultName, file, {
                codeScrollTop: Math.round(e.currentTarget.scrollTop),
              })
            }
            onChange={(e) => edit(e.target.value)}
          />
        )}
        {(viewMode === "preview" || viewMode === "split") && (
          <div className="html-preview-pane">
            <iframe
              ref={iframeRef}
              title={file}
              className="html-iframe"
              sandbox={allowScripts ? "allow-scripts" : "allow-same-origin"}
              srcDoc={preview}
              onLoad={handleIframeLoad}
            />
          </div>
        )}
      </div>
    </div>
  );
}
