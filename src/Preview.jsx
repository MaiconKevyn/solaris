import React, { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import DOMPurify from "dompurify";
import { ExternalLink, GitFork, LayoutGrid, PenTool } from "lucide-react";
import ExcalidrawPreview from "./ExcalidrawPreview";

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function extractOutline(markdown) {
  const items = [];
  let inCode = false;
  for (const line of String(markdown || "").split("\n")) {
    if (line.trim().startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const match = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (match) {
      const text = match[2].replace(/[*_`[\]]/g, "").trim();
      items.push({
        level: match[1].length,
        text,
        id: "h-" + slugify(text),
      });
    }
  }
  return items;
}

export function extractTags(markdown) {
  const tags = new Set();
  const stripped = String(markdown || "").replace(/```[\s\S]*?```/g, "");
  for (const match of stripped.matchAll(/(?:^|\s)#([a-zA-Z0-9À-ÿ_-]{2,32})/g)) {
    tags.add("#" + match[1]);
  }
  return [...tags];
}

function wikiLinks() {
  function walk(node) {
    if (!node.children || ["link", "linkReference"].includes(node.type)) return;
    node.children = node.children.flatMap((child) => {
      if (child.type !== "text") {
        walk(child);
        return [child];
      }
      const parts = [],
        pattern = /(!?)\[\[([^\]\n]+)\]\]/g;
      let last = 0;
      for (const match of child.value.matchAll(pattern)) {
        const [target, alias] = match[2].split("|");
        const isEmbed = Boolean(match[1]);
        const url =
          (isEmbed ? "./__embed__/" : "./__wiki__/") +
          encodeURIComponent(target);
        const isImage =
          isEmbed && /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(target);
        const isRichEmbed =
          isEmbed && /\.(excalidraw|sboard|canvas)$/i.test(target);
        parts.push(
          { type: "text", value: child.value.slice(last, match.index) },
          isImage
            ? { type: "image", url: "./__wiki__/" + encodeURIComponent(target), alt: alias || target }
            : isRichEmbed
              ? { type: "image", url, alt: alias || target }
              : {
                  type: "link",
                  url: "./__wiki__/" + encodeURIComponent(target),
                  children: [{ type: "text", value: alias || target }],
                },
        );
        last = match.index + match[0].length;
      }
      return [...parts, { type: "text", value: child.value.slice(last) }];
    });
  }
  return walk;
}

export function Diagram({ source, dark }) {
  const container = useRef(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const target = container.current;
    if (!target) return;
    target.replaceChildren();
    setError("");
    (async () => {
      const { default: mermaid } = await import("mermaid");
      if (!active) return;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        suppressErrorRendering: true,
        theme: dark ? "dark" : "neutral",
        flowchart: { htmlLabels: false },
      });
      const { svg } = await mermaid.render(
        "m" + crypto.randomUUID().replaceAll("-", ""),
        source,
      );
      if (active)
        target.innerHTML = DOMPurify.sanitize(svg, {
          ADD_TAGS: ["foreignObject"],
          USE_PROFILES: { svg: true, svgFilters: true, html: true },
        });
    })().catch((e) => {
      if (active) setError(e.message);
    });
    return () => {
      active = false;
    };
  }, [source, dark]);
  return (
    <figure className="diagram">
      <figcaption>
        <GitFork size={14} /> Mermaid
      </figcaption>
      <div ref={container} />
      {error && <pre role="alert">{error}</pre>}
    </figure>
  );
}

export function LocalImage({ vault, name, alt }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let active = true;
    setSrc(null);
    if (name)
      window.solaris
        .image(vault, name)
        .then((url) => {
          if (active) setSrc(url);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [vault, name]);
  return src ? (
    <img src={src} alt={alt || name} />
  ) : (
    <span>{alt || name || "Imagem indisponível"}</span>
  );
}

function BoardEmbedCard({ vault, name, navigate }) {
  const [info, setInfo] = useState(null);
  useEffect(() => {
    let active = true;
    if (!name) return;
    window.solaris
      .read(vault, name)
      .then((res) => {
        if (!active || !res?.content) return;
        const parsed = JSON.parse(res.content);
        const nodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
        setInfo({ count: nodes.length, titles: nodes.slice(0, 4).map((n) => n.title || n.type) });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [vault, name]);

  return (
    <figure className="embed-card">
      <figcaption>
        <span>
          <LayoutGrid size={14} /> {name}
        </span>
        <button type="button" className="mini-action-btn" onClick={() => navigate(name)}>
          <ExternalLink size={12} /> Abrir quadro
        </button>
      </figcaption>
      <div className="embed-board-summary">
        {info ? (
          <>
            <strong>{info.count} {info.count === 1 ? "box" : "boxes"} no quadro</strong>
            {info.titles.length > 0 && (
              <div className="embed-chips">
                {info.titles.map((t, i) => (
                  <span key={i} className="badge-pill">{t}</span>
                ))}
              </div>
            )}
          </>
        ) : (
          <span>Carregando resumo do quadro…</span>
        )}
      </div>
    </figure>
  );
}

export function resolveLink(href, file, entries) {
  const isEmbed = href?.startsWith("./__embed__/");
  const wiki = isEmbed || href?.startsWith("./__wiki__/");
  const raw = isEmbed ? href.slice(12) : wiki ? href.slice(11) : href || "";
  let target;
  try {
    target = decodeURIComponent(raw).split("#")[0];
  } catch {
    return;
  }
  if (!target || /^(?:[a-z]+:|\/\/)/i.test(target)) return;
  const folder = (file || "").split("/").slice(0, -1);
  const path = target.startsWith("/") ? [] : [...folder];
  for (const part of target.split("/")) {
    if (part === "..") {
      if (!path.length) return;
      path.pop();
    } else if (part && part !== ".") path.push(part);
  }
  const candidates = [path.join("/"), target];
  if (wiki) {
    candidates.push(
      ...candidates.map((p) => p + ".md"),
      ...candidates.map((p) => p + ".sboard"),
      ...candidates.map((p) => p + ".excalidraw"),
    );
  }
  const files = entries.filter((e) => e.kind !== "folder");
  for (const candidate of candidates)
    if (files.some((e) => e.name === candidate)) return candidate;
  if (wiki) {
    const matches = files.filter((e) =>
      candidates.includes(e.name.split("/").pop()),
    );
    if (matches.length === 1) return matches[0].name;
  }
}

function textFromChildren(children) {
  return React.Children.toArray(children)
    .map((c) => {
      if (typeof c === "string" || typeof c === "number") return String(c);
      if (c?.props?.children) return textFromChildren(c.props.children);
      return "";
    })
    .join("");
}

const CALLOUT_LABELS = {
  NOTE: "Nota",
  TIP: "Dica",
  IMPORTANT: "Importante",
  WARNING: "Atenção",
  CAUTION: "Cuidado",
};

export default function Preview({
  text,
  dark,
  file,
  vault,
  entries,
  navigate,
  notify,
  compact = false,
}) {
  return (
    <article className={"prose" + (compact ? " compact" : "")}>
      <Markdown
        remarkPlugins={[remarkGfm, wikiLinks]}
        components={{
          h1({ children }) {
            return <h1 id={"h-" + slugify(textFromChildren(children))}>{children}</h1>;
          },
          h2({ children }) {
            return <h2 id={"h-" + slugify(textFromChildren(children))}>{children}</h2>;
          },
          h3({ children }) {
            return <h3 id={"h-" + slugify(textFromChildren(children))}>{children}</h3>;
          },
          blockquote({ children }) {
            const raw = textFromChildren(children).trim();
            const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(raw);
            if (match) {
              const type = match[1].toUpperCase();
              return (
                <aside className={"callout callout-" + type.toLowerCase()}>
                  <div className="callout-title">{CALLOUT_LABELS[type] || type}</div>
                  <div className="callout-body">{raw.slice(match[0].length)}</div>
                </aside>
              );
            }
            return <blockquote>{children}</blockquote>;
          },
          pre({ children }) {
            const child = React.Children.toArray(children)[0];
            return child?.props?.className === "language-mermaid" ? (
              <Diagram
                source={String(child.props.children).trimEnd()}
                dark={dark}
              />
            ) : (
              <pre>{children}</pre>
            );
          },
          img({ src, alt }) {
            const resolved = resolveLink(src, file, entries);
            if (src?.startsWith("./__embed__/")) {
              if (!resolved) {
                return <span className="embed-missing">Anexo não encontrado: {alt}</span>;
              }
              if (/\.excalidraw$/i.test(resolved)) {
                return (
                  <figure className="embed-card">
                    <figcaption>
                      <span>
                        <PenTool size={14} /> {resolved}
                      </span>
                      <button
                        type="button"
                        className="mini-action-btn"
                        onClick={() => navigate(resolved)}
                      >
                        <ExternalLink size={12} /> Abrir desenho
                      </button>
                    </figcaption>
                    <div className="embed-excalidraw-box">
                      <ExcalidrawPreview vault={vault} file={resolved} dark={dark} />
                    </div>
                  </figure>
                );
              }
              if (/\.(sboard|canvas)$/i.test(resolved)) {
                return (
                  <BoardEmbedCard vault={vault} name={resolved} navigate={navigate} />
                );
              }
            }
            return <LocalImage vault={vault} name={resolved} alt={alt} />;
          },
          a({ href, children }) {
            return (
              <a
                href={href}
                onClick={(event) => {
                  event.preventDefault();
                  if (/^https?:\/\//i.test(href)) {
                    window.solaris
                      .external(vault, href)
                      .catch((e) => notify(e.message));
                    return;
                  }
                  const name = resolveLink(href, file, entries);
                  if (name) navigate(name);
                  else notify("Destino ausente ou ambíguo no cofre.");
                }}
              >
                {children}
              </a>
            );
          },
        }}
      >
        {text}
      </Markdown>
    </article>
  );
}
