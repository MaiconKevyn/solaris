import React, { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import DOMPurify from "dompurify";
import { GitFork } from "lucide-react";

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
        const url = "./__wiki__/" + encodeURIComponent(target);
        const image = match[1] && /\.(png|jpe?g|gif|webp|avif)$/i.test(target);
        parts.push(
          { type: "text", value: child.value.slice(last, match.index) },
          image
            ? { type: "image", url, alt: alias || target }
            : {
                type: "link",
                url,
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

function Diagram({ source, dark }) {
  const container = useRef(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const target = container.current;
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

export function resolveLink(href, file, entries) {
  const wiki = href?.startsWith("./__wiki__/");
  const raw = wiki ? href.slice(11) : href || "";
  let target;
  try {
    target = decodeURIComponent(raw).split("#")[0];
  } catch {
    return;
  }
  if (!target || /^(?:[a-z]+:|\/\/)/i.test(target)) return;
  const folder = file.split("/").slice(0, -1);
  const path = target.startsWith("/") ? [] : [...folder];
  for (const part of target.split("/")) {
    if (part === "..") {
      if (!path.length) return;
      path.pop();
    } else if (part && part !== ".") path.push(part);
  }
  const candidates = [path.join("/"), target];
  if (wiki) candidates.push(...candidates.map((p) => p + ".md"));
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

export default function Preview({
  text,
  dark,
  file,
  vault,
  entries,
  navigate,
  notify,
}) {
  return (
    <article className="prose">
      <Markdown
        remarkPlugins={[remarkGfm, wikiLinks]}
        components={{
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
            return (
              <LocalImage
                vault={vault}
                name={resolveLink(src, file, entries)}
                alt={alt}
              />
            );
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
