import { isEditorFrame } from "./editorFrame.mjs";

const playerOrigin = "https://www.youtube-nocookie.com";
const videoId = /^[A-Za-z0-9_-]{11}$/;

export function youtubeVideo(link) {
  if (typeof link !== "string" || !link.trim() || /\s/.test(link.trim())) return null;
  const input = link.trim();
  let url;
  try { url = new URL(input.includes("://") ? input : "https://" + input); }
  catch { return null; }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return null;
  const parts = url.pathname.split("/").slice(1);
  let id;
  if (url.hostname === "youtu.be" && parts.length === 1) id = parts[0];
  else if (["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com"].includes(url.hostname)) {
    if (url.pathname === "/watch") id = url.searchParams.get("v");
    else if (parts.length === 2 && ["shorts", "embed", "live"].includes(parts[0])) id = parts[1];
  }
  if (!id || !videoId.test(id)) return null;
  const time = url.searchParams.get("t") || url.searchParams.get("start") || url.hash.replace(/^#t=/, "");
  const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(time);
  const seconds = hms ? Number(hms[1] || 0) * 3600 + Number(hms[2] || 0) * 60 + Number(hms[3] || 0)
    : /^\d+$/.test(time) ? Number(time) : 0;
  const start = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0;
  return {
    link: "https://www.youtube.com/watch?v=" + id + (start ? "&t=" + start : ""),
    embed: playerOrigin + "/embed/" + id + (start ? "?start=" + start : ""),
  };
}

export function isBoardPlayerRequest({ resourceType, initiatorOrigin, frame, url }) {
  return resourceType === "subFrame" && initiatorOrigin === "solaris://app" &&
    isEditorFrame(frame?.parent) &&
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}(?:\?start=\d+)?$/.test(url);
}

export function allowVideoRequest(details) {
  if (isBoardPlayerRequest(details)) return true;
  if (details.initiatorOrigin !== playerOrigin || ["mainFrame", "subFrame"].includes(details.resourceType)) return false;
  const url = new URL(details.url);
  if (url.origin === "https://www.google.com" && url.pathname.startsWith("/js/th/") && details.resourceType === "script") return true;
  return url.protocol === "https:" && !url.port &&
    /(^|\.)(youtube-nocookie\.com|youtube\.com|googlevideo\.com|ytimg\.com|gstatic\.com|ggpht\.com|(?:youtubei|jnn-pa)\.googleapis\.com)$/.test(url.hostname);
}
