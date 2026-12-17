// Send snapshots only to the open sandbox. The frame cannot request paths or IPC.
export function watchVideoCatalog(frame, vault, file) {
  const folder = file.slice(0, file.lastIndexOf("/") + 1);
  let revision, pending, stopped = false, reading = false;
  const schedule = delay => {
    clearTimeout(pending);
    pending = setTimeout(refresh, delay);
  };
  async function refresh() {
    if (stopped || !frame.isConnected) return;
    if (reading) return schedule(300);
    reading = true;
    try {
      const update = await window.solaris.videoCatalog(vault, file, revision);
      if (update && !stopped && frame.isConnected) {
        frame.contentWindow.postMessage({ type: "solaris:video-catalog", items: update.items }, "*");
        revision = update.revision;
      }
    } catch {
      // A folder can move mid-scan. Keep the playing video and retry.
      if (!stopped) schedule(2000);
    } finally {
      reading = false;
    }
  }
  const unsubscribe = window.solaris.onFilesChanged((id, names) => {
    if (id === vault && names.some(name => name === "*" || name.startsWith(folder)))
      schedule(350);
  });
  // Reconcile dropped filesystem events, including copies during app startup.
  const fallback = setInterval(refresh, 30000);
  refresh();
  return () => {
    stopped = true;
    unsubscribe();
    clearInterval(fallback);
    clearTimeout(pending);
  };
}
