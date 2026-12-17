import { isEditorFrame } from "./editorFrame.mjs";

// Note sites are direct children of an editor. The frame sandbox disables scripts,
// forms, popups and top navigation. Only same-origin static assets may follow.
export function allowNoteSite({
  url,
  frame,
  initiatorOrigin,
  resourceType,
  method,
}) {
  if (
    method !== "GET" ||
    !isEditorFrame(frame?.parent)
  )
    return false;
  const target = new URL(url);
  if (
    target.protocol !== "https:" ||
    target.username ||
    target.password ||
    target.port
  )
    return false;
  if (resourceType === "subFrame") return initiatorOrigin === "solaris://app";
  return (
    target.origin === initiatorOrigin &&
    frame.url.startsWith(target.origin + "/") &&
    ["stylesheet", "image", "font"].includes(resourceType)
  );
}

// Only the main renderer can issue an explicit, short-lived preview request.
const pending = new Map();
function documentUrl(value) {
  const url = new URL(value);
  url.hash = "";
  return url.href;
}

export function requestNoteSite(href) {
  const key = documentUrl(href);
  const timeout = setTimeout(() => pending.delete(key), 15000);
  clearTimeout(pending.get(key));
  pending.set(key, timeout);
}

export function consumeNoteRequest(details) {
  if (!allowNoteSite(details)) return false;
  if (details.resourceType !== "subFrame") return true;
  const key = documentUrl(details.url);
  clearTimeout(pending.get(key));
  return pending.delete(key);
}
