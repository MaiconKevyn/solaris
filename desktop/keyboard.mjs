// Also embedded in the sandboxed HTML preview. Keep these helpers self-contained.
export function typing(target) {
  return target.isContentEditable || target.closest?.(
    "input,textarea,select,[role=textbox],[role=searchbox],dialog:not(.nb-stage),[role=dialog],[role=menu]",
  );
}

export function plainShortcut(event) {
  if (event.defaultPrevented || event.repeat || event.isComposing ||
      event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
  const target = event.composedPath()[0] || event.target;
  if (event.key.toLowerCase() === "l" && target.matches?.("input:is([type=checkbox],[type=radio],[type=range],[type=button])"))
    return true;
  return !typing(target);
}

export function listenForPreviewLaser(win, handle, isActive) {
  // Keep keyboard focus in the page so its own slide controls still receive arrows.
  const key = event => {
    const name = event.key.toLowerCase();
    if (name !== "l" && !((name === "escape" || name === "s") && isActive())) return;
    if (!event.isTrusted || win.document.fullscreenElement || !plainShortcut(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    handle(name);
  };
  win.addEventListener("keydown", key, true);
  return () => win.removeEventListener("keydown", key, true);
}
