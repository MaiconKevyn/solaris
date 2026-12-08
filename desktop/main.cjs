const {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  net,
  protocol,
  session,
  shell,
} = require("electron");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { Vault } = require("./vault.cjs");

app.setName("Solaris");
if (process.env.SOLARIS_PROFILE)
  app.setPath("userData", process.env.SOLARIS_PROFILE);
protocol.registerSchemesAsPrivileged([
  {
    scheme: "solaris",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);
let vault,
  win,
  allowClose = false;
const configPath = () => path.join(app.getPath("userData"), "vault.json");
const descriptor = () => ({ id: vault.id, name: path.basename(vault.root) });
const send = (command) => win?.webContents.send("solaris:command", command);

const MIME_TYPES = {
  ".pdf": "application/pdf",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};

async function startVault() {
  let saved;
  try {
    saved = JSON.parse(await fs.readFile(configPath(), "utf8")).root;
    if ((await fs.stat(saved)).isDirectory())
      return new Vault(await fs.realpath(saved));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const root = path.join(app.getPath("userData"), "Meu caderno");
  try {
    await fs.mkdir(root);
    await fs.copyFile(
      path.join(__dirname, "Primeiros-passos.md"),
      path.join(root, "Primeiros passos.md"),
      fs.constants.COPYFILE_EXCL,
    );
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
  }
  return new Vault(root);
}

async function renderHtmlToPdfBuffer(htmlDocument) {
  const tempFile = path.join(os.tmpdir(), `solaris-export-${randomUUID()}.html`);
  let printWin;
  try {
    await fs.writeFile(tempFile, htmlDocument, "utf8");
    printWin = new BrowserWindow({
      show: false,
      width: 1024,
      height: 1200,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: false,
      },
    });
    await printWin.loadFile(tempFile);
    return await printWin.webContents.printToPDF({
      printBackground: true,
      pageSize: "A4",
      margins: { top: 0.45, bottom: 0.45, left: 0.45, right: 0.45 },
    });
  } finally {
    if (printWin && !printWin.isDestroyed()) printWin.destroy();
    await fs.rm(tempFile, { force: true }).catch(() => {});
  }
}

function registerIPC() {
  function handle(action, fn, scoped = true) {
    ipcMain.handle("solaris:" + action, async (event, ...args) => {
      if (
        event.senderFrame !== win?.webContents.mainFrame ||
        event.senderFrame.url !== "solaris://app/index.html"
      )
        throw new Error("Janela inválida.");
      if (scoped && args.shift() !== vault.id)
        throw new Error("Este cofre já foi fechado.");
      return fn(...args);
    });
  }
  handle("current", descriptor, false);
  handle("choose", async () => {
    const pick = await dialog.showOpenDialog(win, {
      title: "Abrir cofre",
      properties: ["openDirectory", "createDirectory"],
    });
    if (pick.canceled) return null;
    const root = await fs.realpath(pick.filePaths[0]);
    await fs.readdir(root);
    await fs.writeFile(configPath() + ".tmp", JSON.stringify({ root }));
    await fs.rename(configPath() + ".tmp", configPath());
    vault = new Vault(root);
    return descriptor();
  });
  handle("list", () => vault.list());
  handle("read", (name) => vault.read(name));
  handle("save", (...args) => vault.save(...args));
  handle("create", (...args) => vault.create(...args));
  handle("createUntitled", (folder, kind) => vault.createUntitled(folder, kind));
  handle("rename", (oldName, newName) => vault.rename(oldName, newName));
  handle("duplicate", (name) => vault.duplicate(name));
  handle("searchContent", (query) => vault.searchContent(query));
  handle("backlinks", (name) => vault.backlinks(name));
  handle("trash", async (name) => {
    const target = await vault.resolve(name);
    try {
      await shell.trashItem(target);
    } catch {
      await vault.remove(name);
    }
  });
  handle("exportHtml", async (targetPath, htmlDocument) => {
    if (typeof htmlDocument !== "string")
      throw new Error("Conteúdo HTML inválido.");
    return vault.writeExport(targetPath, htmlDocument);
  });
  handle("exportPdf", async (targetPath, htmlDocument) => {
    if (typeof htmlDocument !== "string")
      throw new Error("Conteúdo HTML inválido para gerar PDF.");
    const pdfBuffer = await renderHtmlToPdfBuffer(htmlDocument);
    return vault.writeExport(targetPath, pdfBuffer);
  });
  handle("listSnippets", () => vault.listSnippets());
  handle("saveSnippet", (name, css) => vault.saveSnippet(name, css));
  handle("deleteSnippet", (name) => vault.deleteSnippet(name));
  handle("readPdfBytes", async (name) => {
    const file = await vault.resolve(name);
    const stat = await fs.stat(file);
    if (!stat.isFile()) throw new Error("Arquivo PDF inválido.");
    if (stat.size > 80 * 1024 * 1024)
      throw new Error("PDF grande demais para abrir no editor (> 80 MB).");
    return new Uint8Array(await fs.readFile(file));
  });
  handle("readAnnotations", (name) => vault.readAnnotations(name));
  handle("saveAnnotations", (name, data) => vault.saveAnnotations(name, data));
  handle("copyPath", async (name) => {
    clipboard.writeText(await vault.resolve(name));
  });
  handle("reveal", async (name) => {
    if (name) shell.showItemInFolder(await vault.resolve(name));
    else {
      const error = await shell.openPath(vault.root);
      if (error) throw new Error(error);
    }
  });
  handle("importDroppedFiles", (folder, sources) => vault.importFiles(folder, sources));
  handle("importFiles", async (folder) => {
    const destination = vault;
    const selected = await dialog.showOpenDialog(win, {
      properties: ["openFile", "multiSelections"],
      title: "Importar arquivos",
    });
    return destination.importFiles(folder, selected.filePaths);
  });
  handle("image", async (name) => {
    const mime = {
      ".png": "png",
      ".jpg": "jpeg",
      ".jpeg": "jpeg",
      ".webp": "webp",
      ".gif": "gif",
      ".avif": "avif",
      ".svg": "svg+xml",
    }[path.extname(name).toLowerCase()];
    if (!mime) return null;
    const file = await vault.resolve(name);
    if ((await fs.stat(file)).size > 24 * 1024 * 1024)
      throw new Error("Imagem grande demais para pré-visualização.");
    return (
      "data:image/" +
      mime +
      ";base64," +
      (await fs.readFile(file)).toString("base64")
    );
  });
  handle("external", async (url) => {
    if (["https:", "http:"].includes(new URL(url).protocol))
      await shell.openExternal(url);
  });
  handle(
    "closeReady",
    () => {
      allowClose = true;
      win.close();
    },
    false,
  );
}

function createWindow() {
  allowClose = false;
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 780,
    minHeight: 540,
    title: "Solaris",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 19 },
    backgroundColor: "#faf9f5",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      plugins: true,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.on("close", (event) => {
    if (
      !allowClose &&
      !win.webContents.isCrashed() &&
      win.webContents.getURL()
    ) {
      event.preventDefault();
      send("close");
    }
  });
  win.on("closed", () => {
    win = null;
  });
  win.loadURL("solaris://app/index.html");
}

if (!app.requestSingleInstanceLock()) app.quit();
else
  app
    .whenReady()
    .then(async () => {
      const dist = path.join(__dirname, "../dist");
      protocol.handle("solaris", async (request) => {
        const url = new URL(request.url);
        if (url.host === "app") {
          const file = path.resolve(
            dist,
            "." + decodeURIComponent(url.pathname),
          );
          if (!file.startsWith(dist + path.sep))
            return new Response(null, { status: 403 });
          return net.fetch(pathToFileURL(file).href);
        }
        if (url.host === "vault" && vault) {
          try {
            const segments = url.pathname.replace(/^\/+/, "").split("/");
            const id = segments.shift();
            if (id !== vault.id || !segments.length)
              return new Response(null, { status: 403 });
            const relPath = segments.map(decodeURIComponent).join("/");
            const file = await vault.resolve(relPath);
            const stat = await fs.stat(file);
            if (!stat.isFile()) return new Response(null, { status: 404 });
            const mime =
              MIME_TYPES[path.extname(file).toLowerCase()] ||
              (await vault.fileKind(relPath) === "html" ? "text/html; charset=utf-8" : "application/octet-stream");
            const upstream = await net.fetch(pathToFileURL(file).href);
            const headers = new Headers(upstream.headers);
            headers.set("Content-Type", mime);
            headers.set("Cache-Control", "private, max-age=60");
            headers.set("X-Content-Type-Options", "nosniff");
            if (mime.startsWith("text/html")) {
              headers.set("Cache-Control", "no-store");
              headers.set("Content-Security-Policy", [
                "sandbox allow-scripts", "default-src 'none'",
                "script-src 'unsafe-inline' solaris://vault",
                "style-src 'unsafe-inline' solaris://vault",
                "img-src data: blob: solaris://vault", "font-src data: solaris://vault",
                "media-src data: blob: solaris://vault", "base-uri solaris://vault",
                "form-action 'none'", "frame-ancestors solaris://app",
              ].join("; "));
            }
            if (mime.startsWith("font/")) headers.set("Access-Control-Allow-Origin", "*");
            return new Response(upstream.body, {
              status: upstream.status,
              headers,
            });
          } catch {
            return new Response(null, { status: 404 });
          }
        }
        return new Response(null, { status: 403 });
      });
      session.defaultSession.setPermissionRequestHandler(
        (_wc, _permission, callback) => callback(false),
      );
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: ["http://*/*", "https://*/*"] },
        (_details, callback) => callback({ cancel: true }),
      );
      vault = await startVault();
      registerIPC();
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          { role: "appMenu" },
          {
            label: "Arquivo",
            submenu: [
              {
                label: "Nova nota",
                accelerator: "CmdOrCtrl+N",
                click: () => send("note"),
              },
              {
                label: "Novo quadro",
                accelerator: "CmdOrCtrl+Shift+N",
                click: () => send("board"),
              },
              {
                label: "Novo desenho",
                click: () => send("drawing"),
              },
              {
                label: "Novo HTML",
                click: () => send("html"),
              },
              { type: "separator" },
              {
                label: "Abrir cofre…",
                accelerator: "CmdOrCtrl+O",
                click: () => send("choose"),
              },
              {
                label: "Salvar",
                accelerator: "CmdOrCtrl+S",
                click: () => send("save"),
              },
              {
                label: "Exportar PDF / HTML…",
                accelerator: "CmdOrCtrl+Shift+E",
                click: () => send("export"),
              },
              { type: "separator" },
              { role: "close" },
            ],
          },
          { role: "editMenu" },
          {
            label: "Visualização",
            submenu: [
              {
                label: "Paleta de comandos",
                accelerator: "CmdOrCtrl+P",
                click: () => send("palette"),
              },
              {
                label: "Buscar arquivos",
                accelerator: "CmdOrCtrl+K",
                click: () => send("search"),
              },
              {
                label: "Aparência",
                accelerator: "CmdOrCtrl+,",
                click: () => send("settings"),
              },
              { role: "togglefullscreen" },
            ],
          },
          { role: "windowMenu" },
        ]),
      );
      createWindow();
    })
    .catch((error) => {
      dialog.showErrorBox("Solaris", error.message);
      app.quit();
    });
app.on("second-instance", () => {
  win?.show();
  win?.focus();
});
app.on("window-all-closed", () => app.quit());
