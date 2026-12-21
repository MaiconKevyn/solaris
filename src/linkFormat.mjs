export function webUrl(value) {
  if (!/^https?:\/\/\S+$/i.test(value.trim())) return;
  try {
    const url = new URL(value.trim());
    if (!url.username && !url.password) return url;
  } catch {}
}

export function linkCaption(label, url) {
  const name = label.trim();
  return webUrl(name)?.href === url.href || (name.startsWith("www.") && webUrl("http://" + name)?.href === url.href)
    ? "" : name;
}

export function containsImage(node) {
  return node.tagName === "img" || node.type === "image" || node.type === "imageReference" ||
    Boolean(node.children?.some(containsImage));
}

export function cardMarkdown(url, title, photo = "") {
  // Titles come from untrusted pages. Keep them literal, even inside Markdown.
  const label = (title.trim() || url.hostname).replace(/\s+/g, " ")
    .replace(/[\\[\]*_`~<>&|]/g, "\\$&");
  const image = photo ? `![](<${photo.replaceAll("&", "&amp;").replaceAll(">", "%3E").replaceAll("<", "%3C")}>)` : "";
  return `[${image}${label}](<${url.href.replaceAll("&", "&amp;")}> "solaris-card")`;
}
