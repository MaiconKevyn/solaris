import { fromMarkdown } from "mdast-util-from-markdown";

// Source ranges, in UTF-16 offsets. Never scan code, HTML, or a link label as a wikilink.
export function references(text) {
  if (!text.includes("[")) return [];
  const refs = [];
  function visit(node) {
    const start = node.position?.start.offset,
      end = node.position?.end.offset;
    const raw = text.slice(start, end);
    if (node.type === "text") {
      for (const match of raw.matchAll(
        /(?<!\\)\[\[([^\]\n|#]+)(?:[|#][^\]\n]*)?\]\]/g,
      )) {
        const at = start + match.index + 2;
        refs.push({
          start: at,
          end: at + match[1].length,
          raw: match[1],
          style: "wiki",
        });
      }
    } else if (["link", "image", "definition"].includes(node.type)) {
      const anchor = node.url.split("#")[0];
      if (!anchor || /^(?:\w+:|\/\/)/.test(anchor)) return;
      const labelEnd = node.children?.at(-1)?.position?.end.offset;
      const pos =
        node.type === "definition"
          ? raw.indexOf("]:")
          : raw.indexOf("](", labelEnd ? labelEnd - start : 0);
      if (pos < 0) return;
      const at = pos + 2 + /^\s*<?/.exec(raw.slice(pos + 2))[0].length;
      const size = raw.slice(at).startsWith(anchor)
        ? anchor.length
        : raw
            .slice(at)
            .match(/^(?:\\.|[^\s#>])+/)?.[0]
            .replace(/\)$/, "").length;
      if (size)
        refs.push({
          start: start + at,
          end: start + at + size,
          raw: anchor,
          style: "markdown",
        });
    } else if (
      node.children &&
      !["linkReference", "imageReference"].includes(node.type)
    ) {
      for (const child of node.children) visit(child);
    }
  }
  visit(fromMarkdown(text));
  return refs;
}
