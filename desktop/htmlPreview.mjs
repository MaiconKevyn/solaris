// Also runs inside the opaque preview frame. Keep this function self-contained.
export function setPreviewWidth(doc, expand) {
  if (!doc.head || !doc.body) return;
  const attr = "data-solaris-fluid";
  const previous = doc.head.querySelector("style[" + attr + "]");
  if (Boolean(previous) === expand) return;
  if (!expand) {
    previous.remove();
    for (const node of doc.querySelectorAll("[" + attr + "]")) node.removeAttribute(attr);
    return;
  }

  // Only relax centered page wrappers. Keep columns, figures and reading widths
  // inside the page intact, including when the author used width: min(...).
  for (const node of doc.querySelectorAll("body, body > main, body > article:only-of-type, body > div:only-of-type")) {
    const style = node.computedStyleMap();
    if (style.get("margin-left").value === "auto" && style.get("margin-right").value === "auto")
      node.setAttribute(attr, "");
  }
  const sheet = doc.createElement("style");
  sheet.setAttribute(attr, "");
  sheet.textContent = `
    body[${attr}], body > [${attr}] {
      box-sizing: border-box !important;
      width: auto !important;
      max-width: calc(100% - min(3vw, 48px)) !important;
    }
    :where(video[controls]:not(:fullscreen)) { max-height: 90vh; object-fit: contain; }
  `;
  doc.head.append(sheet);
}
