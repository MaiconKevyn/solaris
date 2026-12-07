const { contextBridge, ipcRenderer } = require("electron");
const api = {};
for (const action of [
  "current",
  "choose",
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
  "listSnippets",
  "saveSnippet",
  "deleteSnippet",
  "readPdfBytes",
  "readAnnotations",
  "saveAnnotations",
  "importFiles",
  "reveal",
  "image",
  "external",
  "closeReady",
]) {
  api[action] = (...args) => ipcRenderer.invoke("solaris:" + action, ...args);
}
api.onCommand = (callback) => {
  const listener = (_, command) => callback(command);
  ipcRenderer.on("solaris:command", listener);
  return () => ipcRenderer.removeListener("solaris:command", listener);
};
contextBridge.exposeInMainWorld("solaris", api);
