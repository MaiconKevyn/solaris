const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  net,
  protocol,
  session,
  shell,
} = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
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
  handle("reveal", async (name) => {
    if (name) shell.showItemInFolder(await vault.resolve(name));
    else {
      const error = await shell.openPath(vault.root);
      if (error) throw new Error(error);
    }
  });
  handle("importFiles", async (folder) => {
    const selected = await dialog.showOpenDialog(win, {
      properties: ["openFile", "multiSelections"],
      title: "Importar arquivos",
    });
    const errors = [];
    for (const source of selected.filePaths) {
      const name = path.posix.join(folder, path.basename(source));
      try {
        await fs.copyFile(
          source,
          await vault.resolve(name, true),
          fs.constants.COPYFILE_EXCL,
        );
      } catch (error) {
        errors.push(
          name +
            (error.code === "EEXIST" ? " já existe" : " — " + error.message),
        );
      }
    }
    return errors;
  });
  handle("image", async (name) => {
    const mime = {
      ".png": "png",
      ".jpg": "jpeg",
      ".jpeg": "jpeg",
      ".webp": "webp",
      ".gif": "gif",
      ".avif": "avif",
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
    width: 1180,
    height: 800,
    minWidth: 760,
    minHeight: 510,
    title: "Solaris",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 18, y: 19 },
    backgroundColor: "#faf9f5",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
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
      protocol.handle("solaris", (request) => {
        const url = new URL(request.url);
        const file = path.resolve(dist, "." + decodeURIComponent(url.pathname));
        if (url.host !== "app" || !file.startsWith(dist + path.sep))
          return new Response(null, { status: 403 });
        return net.fetch(pathToFileURL(file).href);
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
                label: "Abrir cofre…",
                accelerator: "CmdOrCtrl+O",
                click: () => send("choose"),
              },
              {
                label: "Salvar",
                accelerator: "CmdOrCtrl+S",
                click: () => send("save"),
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
