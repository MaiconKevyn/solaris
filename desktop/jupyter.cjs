const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { randomUUID } = require("node:crypto");
const { t } = require("./i18n.mjs");

class Kernel {
  constructor(python, cwd, helper, onExit, progress) {
    this.id = randomUUID();
    const child = (this.child = spawn(python, ["-I", "-u", "-c", helper], {
      cwd,
      env: { ...process.env, PATH: path.dirname(python) + path.delimiter + process.env.PATH },
      stdio: ["pipe", "pipe", "pipe"],
    }));
    let diagnostics = "";
    child.stderr.setEncoding("utf8").on("data", (data) => {
      diagnostics = (diagnostics + data).slice(-1200);
    });
    const fail = (error) => {
      this.pending?.reject(error);
      this.pending = null;
      onExit(this);
    };
    child.once("error", fail);
    child.stdin.on("error", fail);
    child.once("close", () => fail(new Error(diagnostics.trim() || t("Kernel encerrado."))));
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        const value = JSON.parse(line);
        if (typeof value.progress === "string") return progress(this.id, value.progress);
        if (value.ready) this.version = value.ready;
        this.pending?.resolve(value);
        this.pending = null;
      } catch (error) {
        fail(error);
        this.stop();
      }
    });
    this.ready = this.receive();
    const timeout = setTimeout(() => {
      fail(new Error(t("Tempo esgotado ao iniciar o Python.")));
      this.stop();
    }, 45000);
    this.ready.then(
      () => clearTimeout(timeout),
      () => clearTimeout(timeout),
    );
  }

  receive() {
    if (this.pending) throw new Error(t("Kernel ocupado."));
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
    });
  }

  execute(code) {
    const reply = this.receive();
    this.child.stdin.write(JSON.stringify({ code }) + "\n");
    return reply;
  }

  interrupt() {
    if (this.pending && this.version) this.child.stdin.write('{"interrupt":true}\n');
  }

  stop() {
    this.child.stdin.end();
    const timer = setTimeout(() => this.child.kill("SIGKILL"), 4000);
    this.child.once("close", () => clearTimeout(timer));
    timer.unref();
  }
}

function notebookService({ app, dialog, getWindow, getVault, handle }) {
  const sessions = new Map();
  const base = app.getPath("userData");
  const standard = path.join(base, "jupyter", "bin", "python");
  const preference = path.join(base, "jupyter-python");
  let epoch = 0;
  async function environment() {
    const python = await fs.readFile(preference, "utf8").catch(() => standard);
    const available = await fs.access(python, fs.constants.X_OK).then(
      () => true,
      () => false,
    );
    return { python, available, standard: python === standard };
  }
  function stop(name) {
    epoch++;
    const kernel = sessions.get(name);
    sessions.delete(name);
    kernel?.stop();
  }
  function closeAll() {
    epoch++;
    for (const name of sessions.keys()) stop(name);
  }
  function session(name, id) {
    const kernel = sessions.get(name);
    if (!kernel || kernel.id !== id) throw new Error(t("Kernel encerrado."));
    return kernel;
  }
  handle("pythonInfo", async (name) => ({
    ...(await environment()),
    version: sessions.get(name)?.version,
  }));
  handle("choosePython", async (reset) => {
    if (reset) {
      await fs.rm(preference, { force: true });
    } else {
      const pick = await dialog.showOpenDialog(getWindow(), {
        title: t("Selecionar executável Python"),
        properties: ["openFile", "showHiddenFiles", "noResolveAliases"],
      });
      if (pick.canceled) return null;
      const python = pick.filePaths[0];
      if (!/^python(?:[0-9.]+)?t?$/i.test(path.basename(python)))
        throw new Error(t("Selecione o executável python ou python3 do ambiente."));
      await fs.access(python, fs.constants.X_OK);
      await fs.writeFile(preference, python, { mode: 0o600 });
    }
    closeAll();
    return environment();
  });
  handle("startPython", async (name, restart = false) => {
    if (typeof name !== "string" || !/\.ipynb$/i.test(name)) throw new Error(t("Arquivo inválido."));
    const owner = getVault();
    const generation = epoch;
    const file = await owner.resolve(name);
    const { python, available } = await environment();
    if (generation !== epoch || owner !== getVault()) return null;
    if (!available) throw new Error(t("Selecione um ambiente Python com ipykernel e jupyter-client."));
    const current = sessions.get(name);
    if (!current || restart) {
      const result = await dialog.showMessageBox(getWindow(), {
        type: "warning",
        message: current
          ? t("Reiniciar o kernel e perder as variáveis?")
          : t("Executar Python neste Mac?"),
        detail:
          t("Execute apenas código confiável. O Python pode ler e alterar seus arquivos.") +
          "\n\n" +
          file +
          "\n" +
          python,
        buttons: [t("Cancelar"), current ? t("Reiniciar") : t("Executar")],
        defaultId: 0,
        cancelId: 0,
      });
      if (result.response !== 1 || owner !== getVault() || generation !== epoch) return null;
      const helper = await fs.readFile(path.join(__dirname, "kernel.py"), "utf8");
      if (generation !== epoch || sessions.get(name) !== current) return null;
      if (current) stop(name);
      const kernel = new Kernel(
        python,
        path.dirname(file),
        helper,
        (ended) => {
          if (sessions.get(name) === ended) sessions.delete(name);
        },
        (id, content) => {
          const window = getWindow();
          if (owner === getVault() && window && !window.isDestroyed() && sessions.get(name)?.id === id)
            window.webContents.send("solaris:pythonProgress", id, content);
        },
      );
      sessions.set(name, kernel);
      await kernel.ready;
    }
    const kernel = sessions.get(name);
    return kernel?.version ? { id: kernel.id, version: kernel.version } : null;
  });
  handle("runPython", (name, id, code) => {
    if (typeof code !== "string") throw new TypeError("Invalid source");
    return session(name, id).execute(code);
  });
  handle("interruptPython", (name, id) => session(name, id).interrupt());
  handle("stopPython", (name) => stop(name));
  return closeAll;
}

module.exports = { notebookService };
