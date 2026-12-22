const { contextBridge, ipcRenderer, webUtils } = require("electron");
const api = {};
for (const action of [
  "current", "changeStorage",
  "pythonInfo", "choosePython", "startPython", "runPython",
  "interruptPython", "stopPython", "copyPlot", "notebookFullscreen",
  "setLanguage",
  "list",
  "read",
  "openDocument", "previewText",
  "videoCatalog",
  "createDocument",
  "save",
  "create",
  "createUntitled",
  "historyList", "historyRead", "historyRestore",
  "planMove", "planSelectionMove", "planPdfRenames", "commitMove", "createLinkedNote",
  "rename",
  "convertCanvas",
  "duplicate",
  "searchContent",
  "cancelSearch",
  "backlinks",
  "trash",
  "exportHtml",
  "exportPdf",
  "compileLatex",
  "saveLatexPdf",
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
  "notebookClipboardImage",
  "saveDroppedHtml",
  "copyPath",
  "reveal",
  "image",
  "createLinkPreview", "readThumbnail",
  "requestNoteSite",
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
api.onStorageProgress = callback => {
  const listener = (_, done, total) => callback(done, total);
  ipcRenderer.on("solaris:storageProgress", listener);
  return () => ipcRenderer.removeListener("solaris:storageProgress", listener);
};
api.onPythonProgress = callback => {
  const listener = (_, id, text) => callback(id, text);
  ipcRenderer.on("solaris:pythonProgress", listener);
  return () => ipcRenderer.removeListener("solaris:pythonProgress", listener);
};
api.onFilesChanged = callback => {
  const listener = (_, id, names) => callback(id,names);
  ipcRenderer.on("solaris:index",listener);
  return () => ipcRenderer.removeListener("solaris:index",listener);
};
api.onCommand = (callback) => {
  const listener = (_, command) => callback(command);
  ipcRenderer.on("solaris:command", listener);
  return () => ipcRenderer.removeListener("solaris:command", listener);
};
contextBridge.exposeInMainWorld("solaris", api);
