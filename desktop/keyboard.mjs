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
  if (event.key === "l" && target.matches?.("input:is([type=checkbox],[type=radio],[type=range],[type=button])"))
    return true;
  return !typing(target);
}

export function listenForPreviewLaser(win, activate) {
  const key = event => {
    if (event.key !== "l" || !event.isTrusted || win.document.fullscreenElement || !plainShortcut(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    activate();
  };
  win.addEventListener("keydown", key, true);
  return () => win.removeEventListener("keydown", key, true);
}
