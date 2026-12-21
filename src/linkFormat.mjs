export function webUrl(value) {
  if (!/^https?:\/\/\S+$/i.test(value.trim())) return;
  try {
    const url = new URL(value.trim());
    if (!url.username && !url.password) return url;
  } catch {}
}

export function cardMarkdown(url, title) {
  // Titles come from untrusted pages. Keep them literal, even inside Markdown.
  const label = (title.trim() || url.hostname).replace(/\s+/g, " ")
    .replace(/[\\[\]*_`~<>&|]/g, "\\$&");
  return `[${label}](<${url.href.replaceAll("&", "&amp;")}> "solaris-card")`;
}
