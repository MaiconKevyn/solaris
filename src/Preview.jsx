import LinkCard, { CreateCard } from "./LinkCard";
import { cardBlock } from "./boardMarkdown.mjs";
import NoteColumns from "./NoteColumns.jsx";
import { groupNoteColumns } from "./noteColumns.mjs";
import { markPreviewSource } from "./previewCaret";
import { containsImage, linkCaption, webUrl } from "./linkFormat.mjs";
import { youtubeVideo } from "../desktop/youtube.mjs";
import { useLanguage } from "./useLanguage";
import { t } from "../desktop/i18n.mjs";
import React, { memo, useEffect, useRef, useState } from "react";
import Markdown, { defaultUrlTransform } from "react-markdown";
import { attachmentUrl } from "./notebookImages.mjs";
import { resolveHref } from "../desktop/links.mjs";
import remarkGfm from "remark-gfm";
import DOMPurify from "dompurify";
import { Check, Code2, Copy, ExternalLink, GitFork, LayoutGrid, PenTool } from "lucide-react";
import ExcalidrawPreview from "./ExcalidrawPreview";
import { createLru, mermaidSvgCache } from "./renderCache";

// Raw syntax only, keyed by the exact source. All transforms (including
// links, tasks and search marks) run against a private tree on every mount.
const syntax = createLru(8, 16 * 1024 * 1024, source => source.length * 64);
function cachedSyntax() {
  const parse = this.parser;
  this.parser = (source, file) => {
    if (source.length < 4096 || source.length > 200000) return parse(source, file);
    const cached = syntax.get(source);
    if (cached) return structuredClone(cached);
    const tree = parse(source, file);
    syntax.set(source, structuredClone(tree));
    return tree;
  };
}

export function vaultMediaUrl(vaultId, filePath) {
  return (
    "solaris://vault/" +
    encodeURIComponent(vaultId) +
    "/" +
    filePath.split("/").map(encodeURIComponent).join("/")
  );
}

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

const SPACER_TOKEN = "\u2060";

function preserveExtraBlankLines(raw, sourceLines) {
  const lines = String(raw || "").split(/\r?\n/);
  const out = [];
  let fenceChar = null;
  let fenceLen = 0;
  let blankRun = 0;

  const flushBlanks = (hasMoreContent) => {
    if (blankRun === 0) return;
    if (blankRun === 1) {
      out.push("");
    } else {
      out.push("");
      if (hasMoreContent) {
        const extra = Math.min(blankRun - 1, 12);
        for (let i = 0; i < extra; i++) {
          out.push(SPACER_TOKEN);
          out.push("");
        }
      }
    }
    blankRun = 0;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (!fenceChar && fenceMatch) {
      flushBlanks(true);
      fenceChar = fenceMatch[1][0];
      fenceLen = fenceMatch[1].length;
      sourceLines[out.length + 1] = i + 1;
      out.push(line);
      continue;
    }
    if (fenceChar) {
      sourceLines[out.length + 1] = i + 1;
      out.push(line);
      const closeMatch = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`).exec(line);
      if (closeMatch) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }
    if (line.trim() === "") {
      if (out.length > 0) blankRun++;
    } else {
      flushBlanks(true);
      sourceLines[out.length + 1] = i + 1;
      out.push(line);
    }
  }
  flushBlanks(false);
  return out.join("\n");
}

function softLineBreaks() {
  function walk(node) {
    if (!node.children || node.type === "code" || node.type === "inlineCode")
      return;
    node.children = node.children.flatMap((child) => {
      if (child.type !== "text") {
        walk(child);
        return [child];
      }
      if (!child.value.includes("\n")) return [child];
      const segments = child.value.split("\n");
      const out = [];
      for (let i = 0; i < segments.length; i++) {
        if (segments[i]) out.push({ type: "text", value: segments[i] });
        if (i < segments.length - 1) out.push({ type: "break" });
      }
      return out;
    });
  }
  return walk;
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

export const Diagram = memo(function Diagram({ source, dark }) {
  const container = useRef(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const target = container.current;
    if (!target) return;
    setError("");
    const cacheKey = `${dark ? "d" : "l"}:${source}`;
    const cached = mermaidSvgCache.get(cacheKey);
    if (cached) {
      target.innerHTML = cached;
      return;
    }
    target.replaceChildren();
    (async () => {
      const { default: mermaid } = await import("mermaid");
      if (!active) return;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        suppressErrorRendering: true,
        theme: dark ? "dark" : "neutral",
        htmlLabels: false,
      });
      const { svg } = await mermaid.render(
        "m" + crypto.randomUUID().replaceAll("-", ""),
        source,
      );
      if (active) {
        const clean = DOMPurify.sanitize(svg, {
          ADD_TAGS: ["foreignObject"],
          USE_PROFILES: { svg: true, svgFilters: true, html: true },
        });
        mermaidSvgCache.set(cacheKey, clean);
        target.innerHTML = clean;
      }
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
});

export const LocalImage = memo(function LocalImage({ vault, name, alt, width }) {
  useLanguage();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [vault, name]);
  if (!name || failed) {
    return <span>{alt || name || t("Imagem indisponível")}</span>;
  }
  return (
    <img
      style={width ? {width} : undefined}
      data-local-image={name}
      src={vaultMediaUrl(vault, name)}
      alt={alt || name}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
});

function BoardEmbedCard({ vault, name, navigate }) {
  const [info, setInfo] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    if (!name) return;
    window.solaris
      .read(vault, name)
      .then((res) => {
        if (!active) return;
        if (!res?.content) { setFailed(true); return; }
        const parsed = JSON.parse(res.content);
        const nodes = Array.isArray(parsed.nodes) ? parsed.nodes : [];
        setInfo({ count: nodes.length, titles: nodes.slice(0, 4).map((n) => n.title || n.type) });
      })
      .catch(() => { if(active) setFailed(true); });
    return () => {
      active = false;
    };
  }, [vault, name]);

  return (
    failed ? <p role="alert">{t("Quadro inválido.")}</p> : <figure className="embed-card">
      <figcaption>
        <span>
          <LayoutGrid size={14} /> {name}
        </span>
        <button type="button" className="mini-action-btn" onClick={() => navigate(name)}>
          <ExternalLink size={12} />{" "}{t("Abrir quadro")}
        </button>
      </figcaption>
      <div className="embed-board-summary" data-embed-loading={!info || undefined}>
        {info ? (
          <>
            <strong>{info.count} {info.count === 1 ? "box" : "boxes"}{" "}{t("no quadro")}</strong>
            {info.titles.length > 0 && (
              <div className="embed-chips">
                {info.titles.map((t, i) => (
                  <span key={i} className="badge-pill">{t}</span>
                ))}
              </div>
            )}
          </>
        ) : (
          <span>{t("Carregando resumo do quadro…")}</span>
        )}
      </div>
    </figure>
  );
}

export function resolveLink(href, file, entries) {
  return resolveHref(href,file,entries).name;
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

const CODE_KEYWORDS = new Set([
  "const", "let", "var", "function", "return", "if", "else", "for", "while",
  "async", "await", "import", "from", "export", "default", "class", "new",
  "try", "catch", "finally", "throw", "true", "false", "null", "undefined",
  "def", "elif", "None", "True", "False", "lambda", "with", "as", "pass",
  "SELECT", "FROM", "WHERE", "INSERT", "INTO", "UPDATE", "DELETE", "JOIN",
  "GROUP", "ORDER", "BY", "LIMIT", "CREATE", "TABLE", "AND", "OR", "NOT",
  "select", "from", "where", "insert", "into", "update", "delete", "join",
  "sudo", "npm", "npx", "git", "curl", "docker", "cd", "ls", "cp", "rm", "open",
  "echo", "export", "type", "interface", "enum", "struct", "fn", "pub", "match",
]);

function copyToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand("copy");
  } finally {
    document.body.removeChild(ta);
  }
}

function highlightCode(source, lang) {
  if (!source || lang === "copy" || lang === "text" || lang === "txt" || lang === "plain") {
    return source;
  }
  const tokenRe =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|--?[a-zA-Z][\w-]*|\b[A-Za-z_]\w*\b)/g;
  const parts = [];
  let last = 0;
  let idx = 0;
  for (const m of source.matchAll(tokenRe)) {
    if (m.index > last) {
      parts.push(source.slice(last, m.index));
    }
    const tok = m[0];
    let cls = "";
    if (tok.startsWith("//") || tok.startsWith("/*") || tok.startsWith("#")) {
      cls = "tok-comment";
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith("`")) {
      cls = "tok-string";
    } else if (/^\d/.test(tok)) {
      cls = "tok-number";
    } else if (tok.startsWith("-")) {
      cls = "tok-flag";
    } else if (CODE_KEYWORDS.has(tok)) {
      cls = "tok-keyword";
    }
    parts.push(cls ? <span key={idx++} className={cls}>{tok}</span> : tok);
    last = m.index + tok.length;
  }
  if (last < source.length) parts.push(source.slice(last));
  return parts;
}

export function CodeLanguageOptions() {
  return (
    <>
      <option value="sh">Terminal / Bash (sh)</option>
      <option value="copy">{t("Pronto para copiar (box destacada)")}</option>
      <option value="js">JavaScript (js)</option>
      <option value="ts">TypeScript (ts)</option>
      <option value="python">Python (python)</option>
      <option value="sql">SQL (sql)</option>
      <option value="json">JSON (json)</option>
      <option value="html">HTML (html)</option>
      <option value="css">CSS (css)</option>
      <option value="yaml">YAML (yaml)</option>
      <option value="plain">{t("Texto simples")}</option>
    </>
  );
}

export const CodeContent = memo(function CodeContent({ code, language }) {
  return <pre className="code-box-pre"><code>{highlightCode(code, language)}</code></pre>;
});

export const CodeBox = memo(function CodeBox({ code, language, onLanguage, sizeControl, children }) {
  useLanguage();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const lang = (language || "").toLowerCase();
  const isCopyCard = lang === "copy" || lang === "snippet";
  const label = isCopyCard
    ? t("Pronto para copiar")
    : lang
      ? lang.toUpperCase()
      : t("Código");

  const handleCopy = () => {
    copyToClipboard(code).then(() => {
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className={"code-box" + (isCopyCard ? " copy-card" : "")}>
      <div className="code-box-head">
        <span className="code-box-lang">
          <Code2 size={13} />
          {onLanguage ? (
            <select aria-label={t("Linguagem do bloco")} value={lang}
              onChange={e => onLanguage(e.target.value)}>
              <option value="">{t("Código")}</option>
              <CodeLanguageOptions />
            </select>
          ) : label}
        </span>
        {sizeControl}
        <button
          type="button"
          className={"code-copy-btn" + (copied ? " copied" : "")}
          aria-label={t("Copiar código")}
          title={t("Copiar conteúdo")}
          onClick={handleCopy}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          <span>{copied ? t("Copiado!") : t("Copiar")}</span>
        </button>
      </div>
      {children ?? <CodeContent code={code} language={lang} />}
    </div>
  );
});

const InlineCopyCode = memo(function InlineCopyCode({ text }) {
  useLanguage();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleCopy = (e) => {
    e.stopPropagation();
    copyToClipboard(text).then(() => {
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <span className={"inline-copy-code" + (copied ? " copied" : "")}>
      <code>{text}</code>
      <button
        type="button"
        className="inline-copy-btn"
        aria-label={t("Copiar {0}", text)}
        title={copied ? t("Copiado!") : t("Copiar trecho")}
        onClick={handleCopy}
      >
        {copied ? <Check size={11} /> : <Copy size={11} />}
      </button>
    </span>
  );
});

const CALLOUT_LABELS = {
  NOTE: "Nota",
  TIP: "Dica",
  IMPORTANT: "Importante",
  WARNING: "Atenção",
  CAUTION: "Cuidado",
};

const LinkContext = React.createContext(null);

// Stable component identities keep the player alive while the note changes.
function Paragraph({ children, node }) {
  if (textFromChildren(children) === SPACER_TOKEN)
    return <div className="md-spacer" aria-hidden="true" />;
  return <p {...node.properties}>{children}</p>;
}

function NoteLink({ href, children, title, node }) {
  const { vault, file, entries, notify, navigate, onMissing, compact, convertLink, editCard, sourceRange } = React.useContext(LinkContext);
  const [loaded, setLoaded] = useState("");
  const external = /^https?:\/\//i.test(href);
  if (navigate && external && title === "solaris-card") {
    const url = webUrl(href);
    if (url) {
      const photo = node.children[0]?.tagName === "img" && node.children[0].properties.src;
      const parts = React.Children.toArray(children);
      const label = textFromChildren(children);
      const range = (compact || editCard) && node.position && sourceRange(node.position);
      // Consecutive cards may share a paragraph but each have their own line.
      const inline = compact ? range && !cardBlock(range.source, range).line : !node.properties["data-standalone"];
      return <LinkCard key={href} vault={vault} url={url} notify={notify}
        photo={photo && parts.shift()}
        range={range}
        edit={editCard && node.position && (() => editCard(node.position, { url, label, photo }))}
        inline={inline}>{parts}</LinkCard>;
    }
  }
  const video = external && youtubeVideo(href);
  const standalone = !title && node.properties["data-standalone"] && textFromChildren(children) === href;
  const target = external && URL.canParse(href) ? new URL(href) : null;
  const site = (title === "embed" || standalone) && target?.protocol === "https:" &&
    !target.port && !target.username && !target.password && !video;
  const anchor = <a href={href} title={title === "embed" ? href : title} onClick={event => {
    event.preventDefault();
    if (external) {
      window.solaris.external(vault, href).catch(e => notify(e.message));
      return;
    }
    const dest = resolveHref(href, file, entries);
    if (dest.name) navigate(dest.name);
    else if (onMissing && (dest.choices || dest.missing)) onMissing(dest);
    else notify(t("Destino ausente ou ambíguo neste Book."));
  }}>{children}</a>;
  const media = !compact && navigate && (site || video && (title === "embed" || standalone));
  const url = convertLink && external && node.position && !containsImage(node)
    && webUrl(href);
  const label = url && textFromChildren(children).trim();
  const action = url && <CreateCard key={href} url={url} vault={vault} notify={notify}
    iconOnly={!media} previewLabel={label || href}
    insert={title => convertLink(node.position, url, linkCaption(label, url) || title)} />;
  if (!media) return action ? <span className="convertible-link">{anchor}{action}</span> : anchor;
  const active = loaded === href;
  return <span className="note-media">
    <span className="note-media-head">
      <ExternalLink size={14}/>{anchor}
      {action}
      {site && <button type="button" onClick={async () => {
        if (active) return setLoaded("");
        try {
          await window.solaris.requestNoteSite(vault, href);
          setLoaded(href);
        } catch (error) { notify(error.message); }
      }}>
        {active ? t("Ocultar site") : t("Carregar site")}
      </button>}
    </span>
    {video ? <iframe title="YouTube" src={video.embed} loading="lazy"
      sandbox="allow-scripts allow-same-origin allow-presentation"
      allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen/> :
      <>
        <small>{target.hostname} · {t("Se a prévia não abrir, use o link acima.")}</small>
        {active && <iframe className="note-site" title={href} src={href}
          sandbox="allow-same-origin" referrerPolicy="no-referrer"/>}
      </>}
  </span>;
}

function highlights() {
  function walk(node) {
    if (!node.children || node.type === "link") return;
    node.children = node.children.flatMap(child => {
      if (child.type !== "text") { walk(child); return [child]; }
      const parts = child.value.split(/==([^=\n]+)==/g);
      if (parts.length === 1) return [child];
      return parts.map((value, i) => i % 2 ?
        { type:"highlight", data:{ hName:"mark" }, children:[{type:"text",value}] } :
        { type:"text",value });
    });
  }
  return walk;
}

// Preserve the click target when selecting a board box re-renders the preview.
function Heading({ node, children }) {
  const Tag = node.tagName;
  return <Tag {...node.properties} id={"h-" + slugify(textFromChildren(children))}>{children}</Tag>;
}

function notebookUrl(url, key, node) {
  if (node.tagName === "img" && key === "src" && url.startsWith("attachment:")) return url;
  return defaultUrlTransform(url);
}

const Preview = memo(function Preview({
  text,
  dark,
  file,
  vault,
  entries,
  navigate,
  notify,
  onTask, onMissing, onConvertLink, onEditCard, hit, decorate, attachments, noteColumns,
  compact = false,
  pageLayout = "centered",
  textAlign = "left",
  fontOverride = "",
}) {
  useLanguage();
  const sourceLines = [];
  const preparedText = preserveExtraBlankLines(text, sourceLines);
  // Extra blank lines in the reading view can shift every subsequent offset.
  // Translate both Markdown positions back to the original note only on demand.
  const starts = [0];
  function sourceRange(position) {
    const offset = point => {
      const line = sourceLines[point.line];
      if (!line) return -1;
      while (starts.length < line) starts.push(text.indexOf("\n", starts.at(-1)) + 1);
      return starts[line - 1] + point.column - 1;
    };
    const start = offset(position.start), end = offset(position.end);
    if (start >= 0 && end > start && end <= text.length) return { source: text, start, end };
  }
  const withSourceRange = action => action && ((position, ...args) => {
    const range = sourceRange(position);
    if (range) action(range, ...args);
  });
  function annotate() {
    return root => {
      function visit(node, taskLine) {
        if (node.tagName === "p" && node.children.length === 1 && node.children[0].tagName === "a")
          node.children[0].properties["data-standalone"] = true;
        if (node.tagName === "li") taskLine = sourceLines[node.position?.start.line];
        if (node.tagName === "input" && node.properties.type === "checkbox" && taskLine)
          node.properties["data-task-line"] = taskLine;
        let matched = false;
        for (const child of node.children || []) if (visit(child, taskLine)) matched = true;
        if (!matched && hit && node.type === "element" && node.position &&
            /^(?:p|li|pre|blockquote|td|th|h[1-6])$/.test(node.tagName) &&
            sourceLines[node.position.start.line] <= hit.line &&
            sourceLines[node.position.end.line] >= hit.line) {
          node.properties["data-search-line"] = hit.line;
          return true;
        }
        return matched;
      }
      visit(root);
      decorate?.(root, sourceLines);
      if (noteColumns && text.includes("<!-- solaris:columns ")) {
        if (!noteColumns.exporting) markPreviewSource(root, sourceLines);
        groupNoteColumns(root, sourceRange, noteColumns);
      }
    };
  }
  const articleStyle = {};
  if (textAlign && textAlign !== "left") articleStyle.textAlign = textAlign;
  if (fontOverride) {
    articleStyle.fontFamily =
      fontOverride === "sans-serif"
        ? "var(--ui)"
        : fontOverride === "monospace"
          ? "ui-monospace, Menlo, monospace"
          : 'Georgia, "Times New Roman", serif';
  }
  return (
    <article
      className={
        "prose" +
        (compact ? " compact" : " layout-" + (pageLayout || "centered"))
      }
      style={articleStyle}
    >
      <LinkContext.Provider value={{ vault, file, entries, notify, navigate, onMissing, compact,
        sourceRange, convertLink: withSourceRange(onConvertLink), editCard: withSourceRange(onEditCard) }}>
      <Markdown
        urlTransform={attachments ? notebookUrl : defaultUrlTransform}
        remarkPlugins={[remarkGfm, cachedSyntax, wikiLinks, highlights, softLineBreaks]}
        rehypePlugins={[annotate]}
        components={{
          "solaris-columns": NoteColumns,
          input({node, checked, ...props}) {
            const line = node.properties["data-task-line"];
            const enabled = Boolean(onTask && line && props.type === "checkbox");
            return <input {...props} checked={Boolean(checked)} disabled={!enabled}
              aria-label={t("Tarefa na linha {0}",line)}
              onChange={enabled ? () => onTask(line, text) : undefined} />;
          },
          p: Paragraph,
          h1: Heading,
          h2: Heading,
          h3: Heading,
          blockquote({ children }) {
            const raw = textFromChildren(children).trim();
            const match = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(raw);
            if (match) {
              const type = match[1].toUpperCase();
              return (
                <aside className={"callout callout-" + type.toLowerCase()}>
                  <div className="callout-title">{t(CALLOUT_LABELS[type] || type)}</div>
                  <div className="callout-body">{raw.slice(match[0].length)}</div>
                </aside>
              );
            }
            return <blockquote>{children}</blockquote>;
          },
          pre({ children,node }) {
            const child = React.Children.toArray(children)[0];
            const className = child?.props?.className || "";
            const rawCode = String(child?.props?.children ?? "").replace(/\n$/, "");
            if (className === "language-mermaid") {
              return <div {...node.properties}><Diagram source={rawCode} dark={dark} /></div>;
            }
            const langMatch = /language-([^\s]+)/.exec(className);
            return <div {...node.properties}><CodeBox code={rawCode} language={langMatch?.[1] || ""} /></div>;
          },
          code({ className, children }) {
            if (className && className.startsWith("language-")) {
              return <code className={className}>{children}</code>;
            }
            const raw = textFromChildren(children);
            return <InlineCopyCode text={raw} />;
          },
          img({ src, alt, title }) {
            if (src?.startsWith("attachment:")) {
              const url = attachmentUrl(attachments, src);
              return url ? <img src={url} alt={alt || t("Imagem")} title={title} decoding="async" />
                : <span>{t("Anexo não encontrado:")} {alt}</span>;
            }
            const resolved = resolveLink(src, file, entries);
            if (src?.startsWith("./__embed__/")) {
              if (!resolved) {
                return <span className="embed-missing">{t("Anexo não encontrado:")}{" "}{alt}</span>;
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
                        <ExternalLink size={12} />{" "}{t("Abrir desenho")}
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
            const width = /^width=([1-9]\d?%|100%)$/.exec(title)?.[1];
            return <LocalImage vault={vault} name={resolved} alt={alt} width={width} />;
          },
          a: NoteLink,
        }}
      >
        {preparedText}
      </Markdown>
      </LinkContext.Provider>
    </article>
  );
});
export default Preview;
