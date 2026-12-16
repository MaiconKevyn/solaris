// Only data crosses this boundary. File resolution, watcher state and revision
// checks stay with the vault in the main process.
const { parentPort } = require("node:worker_threads");
const { documentFields } = require("./search-index.cjs");

parentPort.on("message", ({ id, kind, content }) => {
  try {
    parentPort.postMessage({ id, fields: documentFields({ kind }, content) });
  } catch {
    parentPort.postMessage({ id, invalid: true });
  }
});
