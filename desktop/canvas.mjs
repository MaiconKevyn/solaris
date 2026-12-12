import { t } from "./i18n.mjs";

export function canvasPreview(content) {
  const raw = JSON.parse(content);
  if (!Array.isArray(raw?.nodes) || !Array.isArray(raw.edges ?? []))
    throw new Error(t("Arquivo Canvas inválido."));
  const warnings = new Set();
  const nodes = raw.nodes.map((node, i) => {
    const { type, id, x, y, width, height } = node;
    const file = String(node.file || "");
    const base = { id: id || "box-" + i, x, y, width, height };
    if (node.color || node.background) warnings.add(t("Cores e fundos"));
    if (type === "text" || type === "markdown")
      return { ...base, type: "markdown", text: node.text || "" };
    if (
      type === "file" &&
      /\.(pdf|html?|excalidraw|png|jpe?g|gif|webp|avif|svg)$/i.test(file)
    )
      return { ...base, type: "file", file };
    if (type === "group") warnings.add(t("Grupos viram cartões de texto"));
    else if (type === "link") warnings.add(t("Links viram cartões de texto"));
    else if (type === "file")
      warnings.add(t("Outros arquivos viram wikilinks"));
    else warnings.add(t("Tipo não convertido: {0}", type));
    const text =
      type === "file"
        ? "[[" + file + "]]"
        : node.url || node.label || node.text || JSON.stringify(node);
    return {
      ...base,
      type: "markdown",
      title: node.label || node.url || file || type,
      text,
    };
  });
  const edges = (raw.edges || []).map(
    ({ id, fromNode, toNode, label, ...rest }) => {
      if (Object.keys(rest).length)
        warnings.add(t("Estilo e lados das conexões"));
      return { id, fromNode, toNode, label };
    },
  );
  return {
    board: {
      version: 1,
      type: "solaris-board",
      layout: "canvas",
      nodes,
      edges,
    },
    warnings: [...warnings],
  };
}
