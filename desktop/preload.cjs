const { contextBridge, ipcRenderer, webUtils } = require("electron");
const api = {};
for (const action of [
  "current",
  "choose",
  "setLanguage",
  "list",
  "read",
  "save",
  "create",
  "createUntitled",
  "rename",
  "duplicate",
  "searchContent",
  "backlinks",
  "trash",
  "exportHtml",
  "exportPdf",
  "saveAnnotatedPdf",
  "listSnippets",
  "saveSnippet",
  "deleteSnippet",
  "readPdfForMarkup",
  "savePdfOriginal",
  "readWordPreview",
  "readAnnotations",
  "saveAnnotations",
  "importFiles",
  "savePastedImage",
  "saveClipboardImage",
  "saveDroppedHtml",
  "copyPath",
  "reveal",
  "image",
  "external",
  "closeReady",
]) {
  api[action] = (...args) => ipcRenderer.invoke("solaris:" + action, ...args);
}
// Resolve native File objects here so the renderer never receives source paths.
api.importDroppedFiles = (vaultId, folder, files) => {
  const paths = Array.from(files, file => webUtils.getPathForFile(file));
  return ipcRenderer.invoke("solaris:importDroppedFiles", vaultId, folder, paths);
};
api.onCommand = (callback) => {
  const listener = (_, command) => callback(command);
  ipcRenderer.on("solaris:command", listener);
  return () => ipcRenderer.removeListener("solaris:command", listener);
};
contextBridge.exposeInMainWorld("solaris", api);
