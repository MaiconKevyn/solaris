const { allowNoteSite, consumeNoteRequest, requestNoteSite } = require("./noteSite.mjs");
const { getLanguage, languages, setLanguage, t } = require("./i18n.mjs");
const {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  net,
  protocol,
  session,
  shell,
} = require("electron");
const fs = require("node:fs/promises");
const { videoMime } = require("./documentFormats.mjs");
const { videoResponse } = require("./video.cjs");
const { videoCatalog } = require("./videoCatalog.cjs");
const { setPreviewWidth } = require("./htmlPreview.mjs");
const { typing, plainShortcut, listenForPreviewLaser } = require("./keyboard.mjs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { createHash, randomUUID } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { isBoardPlayerRequest, allowVideoRequest } = require("./youtube.mjs");
const { Vault } = require("./vault.cjs");
const execFileAsync = promisify(execFile);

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
      stream: true,
      corsEnabled: true,
    },
  },
]);
let closeKernels;
let vault,
  win,
  allowClose = false;
const { History } = require("./history.cjs");
const { cloudDrive, cloudQuota, savedStorage, migrate } = require("./storage.cjs");
let migrating = false;
function drivePath() {
  // Isolated profiles never touch the user's account.
  if (process.env.SOLARIS_PROFILE) return path.join(app.getPath("userData"), "iCloud Drive");
  return cloudDrive(app.getPath("home"));
}
function openNotebook({ root, identity = root, storage = "local" }) {
  const notebook = new Vault(root, app.getPath("userData"));
  notebook.identity = identity;
  notebook.storage = storage;
  notebook.history = new History(app.getPath("userData"), identity);
  notebook.index.onChange = names => {
    if (win && !win.isDestroyed() && notebook === vault) win.webContents.send("solaris:index",notebook.id,names);
  };
  return notebook;
}
const languagePath = () => path.join(app.getPath("userData"), "language");
const descriptor = () => ({
  id: vault.id,
  name: path.basename(vault.root),
  language: getLanguage(),
  storage: vault.storage,
  storageKey: createHash("sha256").update(vault.identity).digest("hex"),
});
const send = (command) => win?.webContents.send("solaris:command", command);

// Synchronize the sandboxed preview’s scroll position with its annotation layer.
const htmlZoomBridge = `<style>svg[data-solaris-annotations]{display:none!important}</style><script>
(() => {
const setPreviewWidth = ${setPreviewWidth};
const typing = ${typing};
const plainShortcut = ${plainShortcut};
const listenForPreviewLaser = ${listenForPreviewLaser};
let laserActive = false;
listenForPreviewLaser(window, key => {
  // Reserve Escape immediately, even before the parent acknowledges the toggle.
  if (key === "l") laserActive = !laserActive;
  if (key === "escape") laserActive = false;
  window.parent.postMessage({ type: "solaris:preview-laser", key }, "*");
}, () => laserActive);
window.addEventListener("keydown", event => {
  if (event.key === "Escape" && !event.defaultPrevented && !event.repeat && !event.isComposing)
    window.parent.postMessage({ type: "solaris:preview-escape" }, "*");
});
const reportScroll = () => window.parent.postMessage({
  type: "solaris:document-scroll", x: window.scrollX, y: window.scrollY
}, "*");
window.addEventListener("scroll", reportScroll, {passive: true});
window.addEventListener("message", (event) => {
  if (event.source !== window.parent) return;
  if (event.data?.type === "solaris:laser-state") laserActive = event.data.active === true;
  if (event.data?.type === "solaris:preview-width") setPreviewWidth(document, event.data.expand === true);
  if (event.data?.type === "solaris:read-scroll") reportScroll();
  if (event.data?.type === "solaris:scroll-by" && Number.isFinite(event.data.x) && Number.isFinite(event.data.y)) {
    window.scrollBy(event.data.x, event.data.y);
  }
});
window.addEventListener("wheel", (event) => {
  if (!(event.metaKey || event.ctrlKey) || !event.deltaY || !event.cancelable || event.defaultPrevented) return;
  event.preventDefault();
  window.parent.postMessage({
    type: "solaris:document-wheel-zoom",
    deltaY: event.deltaY,
    deltaMode: event.deltaMode,
  }, "*");
}, {capture: true, passive: false});
})();
</script>`;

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
  const saved = await savedStorage(app.getPath("userData"));
  if (saved) return openNotebook(saved);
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
  return openNotebook({ root: await fs.realpath(root) });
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
  const pending = new Set();
  function handle(action, fn, scoped = true) {
    ipcMain.handle("solaris:" + action, async (event, ...args) => {
      if (
        event.senderFrame !== win?.webContents.mainFrame ||
        event.senderFrame.url !== "solaris://app/index.html"
      )
        throw new Error(t("Janela inválida."));
      if (scoped && args.shift() !== vault.id)
        throw new Error(t("Sessão encerrada."));
      if (migrating) throw new Error(t("Aguarde a conclusão da cópia."));
      if (action === "changeStorage") return fn(...args);
      const task = Promise.resolve(fn(...args));
      pending.add(task);
      try {
        return await task;
      } finally {
        pending.delete(task);
      }
    });
  }
  closeKernels = require("./jupyter.cjs").notebookService({
    app, dialog, getWindow: () => win, getVault: () => vault, handle,
  });
  const owners = new Set();
  let presenting = null;
  handle("notebookFullscreen", (enabled, target) => {
    const owner = target === "document" ? "document" : "stage";
    if (enabled) {
      if (presenting !== win) owners.clear();
      if (!win.isFullScreen() && !win.isSimpleFullScreen()) {
        presenting = win;
        win.setSimpleFullScreen(true);
      }
      owners.add(owner);
    } else {
      owners.delete(owner);
      if (!owners.size && presenting === win) {
        win.setSimpleFullScreen(false);
        presenting = null;
      }
    }
    return owners.has(owner);
  });
  handle("copyPlot", data => {
    if (typeof data !== "string" || !/^data:image\/(png|jpeg);base64,/.test(data))
      throw new Error(t("Imagem inválida."));
    const image = nativeImage.createFromDataURL(data);
    if (image.isEmpty()) throw new Error(t("Imagem inválida."));
    clipboard.writeImage(image);
  });
  handle("current", descriptor, false);
  handle("changeStorage", async (target, snapshot) => {
    if (target !== (vault.storage === "icloud" ? "local" : "icloud"))
      throw new Error(t("Sessão encerrada."));
    migrating = true;
    try {
      await Promise.all([...pending]);
      await vault.queue;
      const drive = target === "icloud" ? await drivePath() : null;
      const config = await migrate({
        profile: app.getPath("userData"), source: vault.root, identity: vault.identity,
        drive, snapshot, quota: process.env.SOLARIS_PROFILE ? null : cloudQuota,
        progress(done, total) {
          if (!win.isDestroyed()) win.webContents.send("solaris:storageProgress", done, total);
        },
      });
      vault.index.stop();
      closeKernels();
      vault = openNotebook(config);
      // Renderer-initiated navigations are blocked. Recreate both panes from
      // the committed session so no editor retains the previous vault id.
      win.webContents.reload();
    } finally {
      migrating = false;
    }
  });
  handle("setLanguage", async (language) => {
    if (!languages.includes(language)) throw new Error(t("Idioma inválido."));
    const settings = languagePath();
    await fs.writeFile(settings + ".tmp", language);
    await fs.rename(settings + ".tmp", settings);
    setLanguage(language);
    updateMenu();
  }, false);
  handle("list", async (verify = false) => {
    const owner = vault;
    const entries = await owner.list();
    owner.index.start(entries, verify === true);
    return entries;
  });
  handle("read", (name) => vault.read(name));
  handle("previewText", name => vault.previewText(name));
  handle("videoCatalog", (name, revision) => videoCatalog(vault, name, revision));
  handle("openDocument", (name, knownRevision) => vault.openDocument(name, knownRevision));
  handle("createDocument", (folder, kind, layout) => vault.createDocument(folder, kind, layout));
  handle("save", (...args) => vault.save(...args));
  handle("create", (...args) => vault.create(...args));
  handle("createUntitled", (folder, kind, layout) => vault.createUntitled(folder, kind, layout));
  const { planMove, planSelectionMove, planPdfRenames, commitMove } = require("./moves.cjs");
  function serialized(action) {
    return (...args) => {
      const owner=vault;
      const task=owner.queue.then(()=>action(owner,...args));
      owner.queue=task.catch(()=>{});
      return task;
    };
  }
  handle("historyList",serialized((v,name,opts)=>v.history.list(name,opts)));
  handle("historyRead",serialized((v,name,id)=>v.history.read(name,id)));
  handle("historyRestore",serialized(async(v,name,id)=>{
    const content = await v.history.read(name,id);
    const parts=path.parse(name);
    return v.createCopy(path.join(parts.dir,parts.name+t(" (restaurada)")+parts.ext),content);
  }));
  handle("planMove", (from, to, pdfRevision) => planMove(vault, from, to, pdfRevision));
  handle("planSelectionMove", (names, folder) => planSelectionMove(vault, names, folder));
  handle("planPdfRenames", (folder, proposals) => planPdfRenames(vault, folder, proposals));
  handle("commitMove", serialized(commitMove));
  handle("createLinkedNote", name => vault.createLinkedNote(name));
  handle("rename", (oldName, newName) => vault.rename(oldName, newName));
  handle("convertCanvas", (name, base) => vault.convertCanvas(name, base));
  handle("duplicate", (name) => vault.duplicate(name));
  handle("searchContent", (query, limit, scope) => vault.searchContent(query, limit, scope));
  handle("cancelSearch", () => { vault.index.version++; });
  handle("backlinks", (name) => vault.backlinks(name));
  handle("trash", async (name) => {
    const target = await vault.resolve(name);
    try {
      await shell.trashItem(target);
      vault.index.changed(name);
    } catch {
      throw new Error(t("Não foi possível mover {0} para a Lixeira. O Solaris cancelou a exclusão.", name));
    }
  });
  handle("exportHtml", async (targetPath, htmlDocument) => {
    if (typeof htmlDocument !== "string")
      throw new Error(t("Conteúdo HTML inválido."));
    return vault.writeExport(targetPath, htmlDocument);
  });
  handle("exportPdf", async (targetPath, htmlDocument) => {
    if (typeof htmlDocument !== "string")
      throw new Error(t("Conteúdo HTML inválido para gerar PDF."));
    const pdfBuffer = await renderHtmlToPdfBuffer(htmlDocument);
    return vault.writeExport(targetPath, pdfBuffer);
  });
  const { compileLatex } = require("./latex.cjs");
  handle("compileLatex", (name, source, revision) => compileLatex(vault, name, source, revision));
  handle("saveLatexPdf", (name, bytes) => savePdfCopy(name, bytes, true));
  handle("saveAnnotatedPdf", (name, bytes) => savePdfCopy(name, bytes, false));
  async function savePdfCopy(name, bytes, latex) {
    if (path.extname(name).toLowerCase() !== (latex ? ".tex" : ".pdf") ||
        !(bytes instanceof Uint8Array) ||
        Buffer.from(bytes.subarray(0, 5)).toString() !== "%PDF-") {
      throw new Error(t("Arquivo PDF inválido."));
    }
    const source = await vault.resolve(name);
    const sourceStat = await fs.stat(source);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: latex ? t("Exportar PDF") : t("Exportar PDF anotado…"),
      defaultPath: path.join(path.dirname(source), path.parse(source).name + (latex ? ".pdf" : t(" (anotado).pdf"))),
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    });
    if (canceled || !filePath) return null;
    if (path.extname(filePath).toLowerCase() !== ".pdf") {
      throw new Error(t("Escolha um nome terminado em .pdf."));
    }
    const targetStat = await fs.stat(filePath).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (path.resolve(filePath) === source ||
        (targetStat?.dev === sourceStat.dev && targetStat.ino === sourceStat.ino)) {
      throw new Error(t("Escolha outro nome para preservar o PDF original."));
    }
    const staged = path.join(path.dirname(filePath), ".solaris-" + randomUUID());
    try {
      await fs.writeFile(staged, bytes, { flag: "wx", mode: 0o600 });
      await fs.rename(staged, filePath);
    } finally {
      await fs.rm(staged, { force: true });
    }
    return { name: path.basename(filePath), newRoot: !targetStat && path.dirname(filePath) === vault.root };
  }
  handle("listSnippets", () => vault.listSnippets());
  handle("saveSnippet", (name, css) => vault.saveSnippet(name, css));
  handle("deleteSnippet", (name) => vault.deleteSnippet(name));
  handle("readPdfForMarkup", (name, knownRevision) => vault.readPdfForMarkup(name, knownRevision));
  handle("savePdfOriginal", (name, bytes, base) => vault.savePdfOriginal(name, bytes, base));
  handle("readWordPreview", async (name) => {
    if (typeof name !== "string" || !/\.docx?$/i.test(name)) {
      throw new Error(t("Não foi possível visualizar o documento do Word."));
    }
    const file = await vault.resolve(name);
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > 40 * 1024 * 1024) {
      throw new Error(t("Não foi possível visualizar o documento do Word."));
    }
    try {
      const { stdout } = await execFileAsync(
        "/usr/bin/textutil",
        ["-convert", "html", "-stdout", "-noload", "-nostore", "-strip", "--", file],
        { timeout: 15000, maxBuffer: 12 * 1024 * 1024 },
      );
      if (stdout.includes("<html")) return stdout;
    } catch {
      // A malformed document or failed conversion has no preview.
    }
    throw new Error(t("Não foi possível visualizar o documento do Word."));
  });
  handle("readAnnotations", (name) => vault.readAnnotations(name));
  handle("saveAnnotations", (name, data) => vault.saveAnnotations(name, data));
  handle("copyPath", async (names) => {
    const paths = [];
    for (const name of Array.isArray(names) ? names : [names]) paths.push(await vault.resolve(name));
    clipboard.writeText(paths.join("\n"));
  });
  handle("reveal", async (name) => {
    if (name) shell.showItemInFolder(await vault.resolve(name));
    else {
      const error = await shell.openPath(vault.root);
      if (error) throw new Error(error);
    }
  });
  const rememberNotebook = (target, source) =>
    require("./notebook-project.cjs").rememberImport(app.getPath("userData"), vault.profilePath(target), source);
  async function importItems(folder, sources) {
    const copied = [];
    const errors = await vault.importFiles(folder, sources, rememberNotebook, copied);
    return { copied, errors };
  }
  handle("importDroppedFiles", importItems);
  handle("savePastedImage", async (folder, payload) => {
    const mimeToExt = {
      "image/png": ".png",
      "image/jpeg": ".jpg",
      "image/jpg": ".jpg",
      "image/webp": ".webp",
      "image/gif": ".gif",
      "image/avif": ".avif",
      "image/svg+xml": ".svg",
    };
    const mime = String(payload?.mime || "").toLowerCase();
    const extFromName = path.extname(String(payload?.name || "")).toLowerCase();
    const extension = mimeToExt[mime] || extFromName || ".png";
    const name = await vault.savePastedImage(folder, payload?.bytes, {
      extension,
      suggestedName: payload?.name || "",
    });
    return { name };
  });
  handle("saveDroppedHtml", async (folder, payload) => {
    const name = await vault.saveDroppedHtml(folder, payload?.content, payload?.name || "");
    return { name };
  });
  async function clipboardImage() {
    const mimeToExt = {
      "image/png": ".png",
      "image/jpeg": ".jpg",
      "image/jpg": ".jpg",
      "image/webp": ".webp",
      "image/gif": ".gif",
      "image/avif": ".avif",
      "image/svg+xml": ".svg",
    };
    const items = typeof clipboard.read === "function" ? await clipboard.read() : [];
    for (const item of items) {
      const types = Array.isArray(item?.types) ? item.types.map((m) => String(m).toLowerCase()) : [];
      const supportedMime =
        types.find((m) => m === "image/png") ||
        types.find((m) => Object.hasOwn(mimeToExt, m));
      if (supportedMime) {
        const blob = await item.getType(supportedMime);
        const bytes = Buffer.from(await blob.arrayBuffer());
        if (!bytes.byteLength) continue;
        return { bytes, type: supportedMime, extension: mimeToExt[supportedMime] };
      }
      const otherImageMime = types.find((m) => m.startsWith("image/"));
      if (otherImageMime) {
        const blob = await item.getType(otherImageMime);
        const raw = Buffer.from(await blob.arrayBuffer());
        const img = nativeImage.createFromBuffer(raw);
        if (!img.isEmpty()) {
          const png = img.toPNG();
          if (png.byteLength) {
            return { bytes: png, type: "image/png", extension: ".png" };
          }
        }
      }
    }
    return null;
  }
  handle("notebookClipboardImage", clipboardImage);
  handle("saveClipboardImage", async (folder) => {
    const image = await clipboardImage();
    if (!image) return null;
    const { bytes, extension } = image;
    const img = nativeImage.createFromBuffer(bytes);
    const { width, height } = img.isEmpty() ? { width: 0, height: 0 } : img.getSize();
    const name = await vault.savePastedImage(folder, bytes, { extension });
    return { name, width, height };
  });
  handle("importFiles", async (folder) => {
    const selected = await dialog.showOpenDialog(win, {
      properties: ["openFile", "openDirectory", "multiSelections"],
      title: t("Importar arquivos"),
    });
    return importItems(folder, selected.filePaths);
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
      throw new Error(t("Imagem grande demais para pré-visualização."));
    return (
      "data:image/" +
      mime +
      ";base64," +
      (await fs.readFile(file)).toString("base64")
    );
  });
  const { createLinkPreview, readThumbnail } = require("./linkPreview.mjs");
  handle("createLinkPreview", href => createLinkPreview(app.getPath("userData"), href, nativeImage));
  handle("readThumbnail", href => readThumbnail(app.getPath("userData"), href));
  handle("requestNoteSite", requestNoteSite);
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

function updateMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "Solaris",
        role: "appMenu",
        submenu: [
          { role: "about", label: t("Sobre o Solaris") },
          { type: "separator" },
          { role: "services", label: t("Serviços") },
          { type: "separator" },
          { role: "hide", label: t("Ocultar Solaris") },
          { role: "hideOthers", label: t("Ocultar outros") },
          { role: "unhide", label: t("Mostrar tudo") },
          { type: "separator" },
          { role: "quit", label: t("Sair do Solaris") },
        ],
      },
      {
        label: t("Arquivo"),
        submenu: [
          {
            label: t("Nova nota"),
            accelerator: "CmdOrCtrl+N",
            click: () => send("note"),
          },
          {
            label: t("Novo quadro"),
            accelerator: "CmdOrCtrl+Shift+N",
            click: () => send("board"),
          },
          {
            label: t("Novo notebook Jupyter (.ipynb)"),
            click: () => send("notebook"),
          },
          {
            label: t("Novo desenho"),
            click: () => send("drawing"),
          },
          {
            label: t("Novo LaTeX (.tex)"),
            click: () => send("latex"),
          },
          {
            label: t("Novo HTML"),
            click: () => send("html"),
          },
          { type: "separator" },
          {
            label: t("Novo Book"),
            accelerator: "CmdOrCtrl+Alt+N",
            click: () => send("newBook"),
          },
          {
            label: t("Salvar"),
            accelerator: "CmdOrCtrl+S",
            click: () => send("save"),
          },
          {
            label: t("Exportar PDF / HTML…"),
            accelerator: "CmdOrCtrl+Shift+E",
            click: () => send("export"),
          },
          { type: "separator" },
          { role: "close", label: t("Fechar janela") },
        ],
      },
      {
        label: t("Editar"),
        submenu: [
          { role: "undo", label: t("Desfazer") },
          { role: "redo", label: t("Refazer") },
          { type: "separator" },
          { role: "cut", label: t("Recortar") },
          { role: "copy", label: t("Copiar") },
          { role: "paste", label: t("Colar") },
          { role: "pasteAndMatchStyle", label: t("Colar e combinar estilo") },
          { role: "delete", label: t("Excluir") },
          { role: "selectAll", label: t("Selecionar tudo") },
        ],
      },
      {
        label: t("Visualização"),
        submenu: [
          {
            label: t("Paleta de comandos"),
            accelerator: "CmdOrCtrl+P",
            click: () => send("palette"),
          },
          {
            label: t("Buscar arquivos"),
            accelerator: "CmdOrCtrl+K",
            click: () => send("search"),
          },
          {
            label: t("Configurações"),
            accelerator: "CmdOrCtrl+,",
            click: () => send("settings"),
          },
          { role: "togglefullscreen", label: t("Alternar tela cheia") },
        ],
      },
      {
        role: "windowMenu",
        label: t("Janela"),
        submenu: [
          { role: "minimize", label: t("Minimizar") },
          { role: "zoom", label: "Zoom" },
          { type: "separator" },
          { role: "front", label: t("Trazer tudo para frente") },
        ],
      },
    ]),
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
  // Returning from a player iframe is still inside the same native window.
  // Only refresh from disk when the application window actually regains focus.
  let lastFocusRefresh = 0;
  win.on("focus", () => {
    const now = Date.now();
    if (now - lastFocusRefresh < 3000) return;
    lastFocusRefresh = now;
    send("focusRefresh");
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  win.on("close", (event) => {
    if (migrating) return event.preventDefault();
    if (
      !allowClose &&
      !win.webContents.isCrashed() &&
      win.webContents.getURL()
    ) {
      event.preventDefault();
      send("close");
    }
  });
  win.webContents.on("render-process-gone", closeKernels);
  win.on("closed", () => {
    vault.index.stop();
    closeKernels();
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
        if (request.initiatorOrigin?.startsWith("https://") || request.initiatorOrigin?.startsWith("http://")) {
          return new Response(null, { status: 403 });
        }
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
            const video = videoMime(relPath);
            if (video) return videoResponse(request, file, stat.size, video);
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
              if (url.searchParams.get("documentZoom") === "1") {
                const html = await upstream.text();
                const doctype = /^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype\s+[^>]*>/i.exec(html);
                const index = doctype?.[0].length || 0;
                headers.delete("Content-Length");
                return new Response(html.slice(0, index) + htmlZoomBridge + html.slice(index), { headers });
              }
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
        (wc, permission, callback, details) => callback(permission === "fullscreen" &&
          wc === win?.webContents && (details.isMainFrame
            ? details.requestingUrl === "solaris://app/index.html"
            : details.requestingUrl.startsWith("https://www.youtube-nocookie.com/embed/") ||
              details.requestingUrl === "about:srcdoc" ||
              (details.requestingUrl.startsWith(`solaris://vault/${vault.id}/`) &&
                new URL(details.requestingUrl).searchParams.get("documentZoom") === "1"))),
      );
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: ["http://*/*", "https://*/*"] },
        (details, callback) => callback({ cancel: details.webContentsId !== win?.webContents.id || !(allowVideoRequest(details) || consumeNoteRequest(details)) }),
      );
      session.defaultSession.webRequest.onBeforeSendHeaders(
        { urls: ["https://*/*"] },
        (details, callback) => {
          const headers = details.requestHeaders;
          if (isBoardPlayerRequest(details)) headers.Referer = "https://com.maiconkevyn.solaris/";
          else if (allowNoteSite(details)) {
            for (const key of Object.keys(headers))
              if (/^(cookie|authorization|referer)$/i.test(key)) delete headers[key];
          }
          callback({ requestHeaders: headers });
        },
      );
      session.defaultSession.webRequest.onHeadersReceived(
        { urls: ["https://*/*"] },
        (details, callback) => {
          if (!allowNoteSite(details) || isBoardPlayerRequest(details)) return callback({});
          const headers = details.responseHeaders || {};
          for (const key of Object.keys(headers))
            if (/^set-cookie$/i.test(key)) delete headers[key];
          callback({ responseHeaders: headers });
        },
      );
      vault = await startVault();
      registerIPC();
      setLanguage(await fs.readFile(languagePath(), "utf8").catch(error => {
        if (error.code !== "ENOENT") throw error;
        return "";
      }));
      updateMenu();
      if (process.platform === "darwin" && !app.isPackaged && app.dock) {
        const devIcon = nativeImage.createFromPath(
          path.join(__dirname, "../build/icon.png"),
        );
        if (!devIcon.isEmpty()) app.dock.setIcon(devIcon);
      }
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
