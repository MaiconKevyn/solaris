import { newCell, sourceText } from "../desktop/notebook.mjs";
import { t } from "../desktop/i18n.mjs";

const extensions = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
  ["image/gif", "gif"],
  ["image/webp", "webp"],
  ["image/avif", "avif"],
  ["image/svg+xml", "svg"],
]);
export const imageTypes = [...extensions.keys()].join(",");

// Attachment references are local to one Markdown cell. Never resolve them
// against the vault or pass arbitrary MIME types to the browser.
const urls = new WeakMap();
export function attachmentUrl(attachments, ref) {
  if (!attachments || !ref?.startsWith("attachment:")) return "";
  let key = ref.slice("attachment:".length);
  if (!Object.hasOwn(attachments, key)) {
    try {
      key = decodeURIComponent(key);
    } catch {
      return "";
    }
    if (!Object.hasOwn(attachments, key)) return "";
  }
  const bundle = attachments[key];
  if (!bundle || typeof bundle !== "object") return "";
  if (urls.has(bundle)) return urls.get(bundle);
  for (const type of extensions.keys()) {
    const data = sourceText(bundle[type]);
    if (!data) continue;
    let url;
    if (type === "image/svg+xml") {
      // SVG is text in nbformat. Keep it inside an image, never in the page DOM.
      url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(data.toWellFormed());
    } else {
      const bytes = data.replace(/\s/g, "");
      if (!/^[a-zA-Z0-9+/]+={0,2}$/.test(bytes)) continue;
      url = "data:" + type + ";base64," + bytes;
    }
    urls.set(bundle, url);
    return url;
  }
  return "";
}

export function standaloneImage(cell) {
  if (cell.cell_type !== "markdown" || !cell.attachments) return null;
  const match = /^!\[([^\]\n]*)\]\((attachment:[^()\s]+)\)$/.exec(sourceText(cell.source).trim());
  const url = match && attachmentUrl(cell.attachments, match[2]);
  return url ? { url, alt: match[1] || t("Imagem") } : null;
}

export async function readNotebookImage(file) {
  const type = file.type === "image/jpg" ? "image/jpeg" : file.type;
  if (!extensions.has(type)) throw Error(t("Formato de imagem não suportado."));
  if (file.size > 24 * 1024 * 1024) throw Error(t("Imagem grande demais para salvar (> 24 MB)."));
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
  } catch {
    throw Error(t("Imagem inválida ou vazia."));
  } finally {
    URL.revokeObjectURL(src);
  }
  const data =
    type === "image/svg+xml"
      ? await file.text()
      : await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
  return { type, data, name: file.name };
}

export function emptyImageTarget(cell) {
  if (!cell || sourceText(cell.source)) return false;
  return (
    cell.cell_type === "markdown" ||
    (cell.cell_type === "code" && !cell.outputs.length && cell.execution_count == null)
  );
}

export function imageCell(original, images, selection) {
  const cell = original || newCell("markdown");
  const attachments = { ...cell.attachments };
  const links = images.map(({ name, type, data }) => {
    const stem =
      name
        .replace(/\.[^.]+$/, "")
        .replace(/[^\p{L}\p{N}-]+/gu, " ")
        .trim()
        .slice(0, 80) || t("Imagem");
    const base = stem.replace(/\s+/g, "-");
    const ext = extensions.get(type);
    let key = base + "." + ext;
    for (let i = 2; Object.hasOwn(attachments, key); i++) key = base + "-" + i + "." + ext;
    attachments[key] = { [type]: data };
    return "![" + stem + "](attachment:" + key + ")";
  });
  const text = sourceText(cell.source);
  const before = text.slice(0, selection?.start ?? text.length);
  const after = text.slice(selection?.end ?? text.length);
  const source = [before, ...links, after].filter(Boolean).join("\n\n");
  if (cell.cell_type === "markdown") return { ...cell, source, attachments };
  return { cell_type: "markdown", id: cell.id, metadata: cell.metadata, source, attachments };
}
