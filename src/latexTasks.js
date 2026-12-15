// A board may have several active previews when the window closes.
const active = new Set();

export function trackLatexPdf(task) {
  let closing;
  function release() {
    active.delete(release);
    return closing ??= task.destroy().catch(() => {});
  }
  active.add(release);
  return release;
}

export function closeLatexPdfs() {
  return Promise.all([...active].map(release => release()));
}
