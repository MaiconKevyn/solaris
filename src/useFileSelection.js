import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { selectionRoots } from "../desktop/entries.mjs";

const empty = new Set();

export function useFileSelection(visible, book, vault, query, searchMode) {
  const [paths, setPaths] = useState(empty);
  const anchor = useRef(null);
  const roots = useMemo(() => selectionRoots(paths), [paths]);

  function clear() {
    anchor.current = null;
    setPaths(empty);
  }

  useLayoutEffect(clear, [book, vault, query, searchMode]);
  useLayoutEffect(() => {
    setPaths(previous => {
      if (!previous.size) return previous;
      const current = new Set(visible.map(entry => entry.name));
      const next = [...previous].filter(name => current.has(name));
      return next.length === previous.size ? previous : new Set(next);
    });
  }, [visible]);

  function only(name) {
    anchor.current = name;
    setPaths(new Set([name]));
  }

  function click(event, name) {
    event.currentTarget.focus({ preventScroll: true });
    const toggle = event.metaKey || event.ctrlKey;
    if (event.shiftKey) {
      const from = visible.findIndex(entry => entry.name === anchor.current);
      const to = visible.findIndex(entry => entry.name === name);
      if (from < 0) only(name);
      else {
        const range = visible.slice(Math.min(from, to), Math.max(from, to) + 1);
        const selected = new Set(toggle ? paths : []);
        for (const entry of range) selected.add(entry.name);
        setPaths(selected);
      }
    } else if (toggle) {
      const selected = new Set(paths);
      if (!selected.delete(name)) selected.add(name);
      anchor.current = name;
      setPaths(selected);
    } else {
      only(name);
      return true;
    }
    return false;
  }

  // Handle keys only inside the tree. Delete in an editor, a search field or
  // a dialog must never operate on the last file that happened to be open.
  function keyDown(event, trash) {
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey ||
        event.shiftKey || !event.target.closest(".entry-row")) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a") {
      anchor.current = visible[0]?.name;
      setPaths(new Set(visible.map(entry => entry.name)));
    } else if (event.key === "Escape") {
      clear();
    } else if (event.key === "Backspace" || event.key === "Delete") {
      if (!event.repeat && roots.length) trash(roots);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return { paths, roots, clear, only, click, keyDown };
}
