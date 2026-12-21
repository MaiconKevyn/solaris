import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { toString } from "mdast-util-to-string";
import { gfm } from "micromark-extension-gfm";
import { containsImage, linkCaption, webUrl } from "./linkFormat.mjs";

const options = { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] };

// Use the same Markdown grammar as the preview so punctuation, code, images
// and the destinations of named links never become separate candidates.
export function noteWebLinks(source, { cardsOnly = false } = {}) {
  const tree = fromMarkdown(source, options);
  const definitions = new Map();
  const links = [];
  function visit(node) {
    if (node.type === "definition" && !definitions.has(node.identifier))
      definitions.set(node.identifier, node);
    if (node.type === "link" || node.type === "linkReference") links.push(node);
    else node.children?.forEach(visit);
  }
  visit(tree);
  return links.flatMap(node => {
    const target = node.type === "link" ? node : definitions.get(node.identifier);
    if (!target || (target.title === "solaris-card") !== cardsOnly || !node.position || containsImage(node)) return [];
    const url = webUrl(target.url);
    if (!url) return [];
    const { start, end } = node.position;
    return [{
      url, caption: linkCaption(toString(node), url),
      range: { start: start.offset, end: end.offset, source },
    }];
  });
}
