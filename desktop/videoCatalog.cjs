const fs = require("node:fs/promises");
const path = require("node:path").posix;
const { createHash } = require("node:crypto");

const key = name => name.normalize("NFC").toLowerCase();
const vtt = text => "WEBVTT\n\n" + text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
  .replace(/^(\d+:\d{2}:\d{2}),(\d{3})\s+-->\s+(\d+:\d{2}:\d{2}),(\d{3})/gm, "$1.$2 --> $3.$4");

// The host supplies the open document name. Never accept a search path from a frame.
async function videoCatalog(vault, document, previous) {
  const folder = path.dirname(document);
  if (key(path.basename(folder)) !== "movies" || !/\.html?$/i.test(document)) return null;
  const files = await vault.list(folder);
  const videos = files.filter(f => f.kind === "video" && /\.mp4$/i.test(f.name));
  const subs = new Map();
  const counts = new Map();
  for (const { name } of videos) {
    const dir = path.dirname(name);
    counts.set(dir, (counts.get(dir) || 0) + 1);
  }
  for (const { name, kind } of files) {
    if (kind !== "attachment" || !/\.srt$/i.test(name)) continue;
    const dir = path.dirname(name);
    if (!subs.has(dir)) subs.set(dir, []);
    subs.get(dir).push(name);
  }
  videos.sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true }));
  const rows = [];
  const hash = createHash("sha256");
  for (const { name } of videos) {
    const dir = path.dirname(name);
    const candidates = subs.get(dir) || [];
    const sub = candidates.find(s => key(s.slice(0, -4)) === key(name.slice(0, -4))) ||
      (counts.get(dir) === 1 && candidates.length === 1 ? candidates[0] : null);
    const stamp = createHash("sha256").update(await vault.fileStamp(name)).digest("hex");
    const subStamp = sub && await vault.fileStamp(sub);
    hash.update(JSON.stringify([name, stamp, sub, subStamp]));
    const relative = name.slice(folder.length + 1);
    rows.push({ src: relative.split("/").map(encodeURIComponent).join("/"),
      title: path.basename(relative).slice(0, -4), stamp, sub });
  }
  const revision = hash.digest("hex");
  if (revision === previous) return null;
  const items = [];
  for (const { sub, ...video } of rows) {
    if (sub) {
      try {
        const file = await vault.resolve(sub);
        const stat = await fs.lstat(file);
        if (stat.isFile() && stat.size <= 2 * 1024 * 1024)
          video.cc = vtt(await fs.readFile(file, "utf8"));
      } catch { /* Missing or unreadable subtitles must not block playback. */ }
    }
    items.push(video);
  }
  return { revision, items };
}

module.exports = { videoCatalog };
