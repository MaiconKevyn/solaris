const appUrl = "solaris://app/index.html";

// Embeds may belong to the main editor or to its single packaged editor frame.
// A vault, srcdoc or web frame at either level is never an editor.
export function isEditorFrame(frame) {
  return frame?.url === appUrl && (!frame.parent ||
    (frame.parent.url === appUrl && !frame.parent.parent));
}
