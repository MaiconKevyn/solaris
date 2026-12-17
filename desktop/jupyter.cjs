const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { randomUUID } = require("node:crypto");
const { t } = require("./i18n.mjs");

const { digest, notebookProject, saveState } = require("./notebook-project.cjs");
const { environmentPlan, prepare } = require("./notebook-environment.cjs");

class Kernel {
  constructor(python, { cwd, root }, helper, onExit, progress) {
    this.id = randomUUID();
    const child = (this.child = spawn(python, ["-I", "-B", "-u", "-c", helper, root], {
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
  const starting = new Map();
  async function environment() {
    const python = await fs.readFile(preference, "utf8").catch(() => standard);
    return { python, standard: python === standard };
  }
  function stop(name) {
    starting.get(name)?.abort();
    starting.delete(name);
    const kernel = sessions.get(name);
    sessions.delete(name);
    kernel?.stop();
  }
  function closeAll() {
    for (const name of starting.keys()) stop(name);
    for (const name of sessions.keys()) stop(name);
  }
  function session(name, id) {
    const kernel = sessions.get(name);
    if (!kernel || kernel.id !== id) throw new Error(t("Kernel encerrado."));
    return kernel;
  }
  handle("pythonInfo", async (name) => ({
    ...(await environment()),
    ...sessions.get(name)?.info,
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
  handle("startPython", async (name, restart, cells) => {
    if (
      typeof name !== "string" ||
      !/\.ipynb$/i.test(name) ||
      !Array.isArray(cells) ||
      !cells.every((code) => typeof code === "string")
    )
      throw new Error(t("Arquivo inválido."));
    if (starting.has(name)) throw new Error(t("Kernel ocupado."));
    const owner = getVault();
    const controller = new AbortController();
    const { signal } = controller;
    starting.set(name, controller);
    const report = (id, text) => {
      const window = getWindow();
      if (owner === getVault() && window && !window.isDestroyed())
        window.webContents.send("solaris:pythonProgress", id, text);
    };
    const progress = (text) => {
      if (!signal.aborted) report(name, text);
    };
    try {
      const file = await owner.resolve(name);
      const env = await environment();
      const current = sessions.get(name);
      const project = await notebookProject(base, app.getPath("home"), owner.root, file, cells, owner.profilePath(file));
      const { cwd, root, state, trust } = project;
      const plan = env.standard ? await environmentPlan(base, project, cells, signal) : null;
      if (!plan)
        await fs.access(env.python, fs.constants.X_OK).catch(() => {
          throw new Error(t("Selecione um ambiente Python com ipykernel e jupyter-client."));
        });
      signal.throwIfAborted();
      const key = digest([file, cwd, root, plan || env.python]);
      const signature = digest([key, cells]);
      const changed = current && current.key !== key;
      if (restart || changed || (!current && trust !== signature)) {
        const detail = [
          t("Execute apenas código confiável. O Python pode ler e alterar seus arquivos."),
          file,
          t("Pasta de execução") + " · " + cwd,
          ...(plan
            ? [
                t("O Solaris pode instalar estes pacotes em um ambiente isolado."),
                plan.specs.join(", "),
                ...plan.external,
              ]
            : [env.python]),
        ];
        const result = await dialog.showMessageBox(getWindow(), {
          type: "warning",
          message: current
            ? t("Reiniciar o kernel e perder as variáveis?")
            : t("Executar Python neste Mac?"),
          detail: detail.join("\n\n"),
          buttons: [t("Cancelar"), current ? t("Reiniciar") : t("Executar")],
          checkboxLabel: t("Lembrar enquanto o código e o ambiente forem os mesmos"),
          checkboxChecked: true,
          defaultId: 0,
          cancelId: 0,
        });
        if (result.response !== 1 || signal.aborted || owner !== getVault()) return null;
        await saveState(state, { cwd, trust: result.checkboxChecked ? signature : null });
      }
      signal.throwIfAborted();
      if (current && !restart && !changed) {
        current.sources = new Set(cells);
        return current.info;
      }
      const python = plan ? await prepare(plan, signal, progress) : env.python;
      progress(t("Iniciando…"));
      const helper = await fs.readFile(path.join(__dirname, "kernel.py"), "utf8");
      if (signal.aborted || owner !== getVault() || sessions.get(name) !== current) return null;
      current?.stop();
      const kernel = new Kernel(
        python,
        project,
        helper,
        (ended) => {
          if (sessions.get(name) === ended) sessions.delete(name);
        },
        (id, content) => {
          if (sessions.get(name)?.id === id) report(id, content);
        },
      );
      sessions.set(name, kernel);
      await kernel.ready;
      if (signal.aborted || sessions.get(name) !== kernel) return null;
      kernel.key = key;
      kernel.sources = new Set(cells);
      kernel.info = {
        id: kernel.id,
        version: kernel.version,
        python,
        cwd,
        standard: env.standard,
        specs: plan?.specs,
      };
      return kernel.info;
    } catch (error) {
      if (signal.aborted) return null;
      throw error;
    } finally {
      if (starting.get(name) === controller) starting.delete(name);
    }
  });
  handle("runPython", (name, id, code) => {
    if (typeof code !== "string") throw new TypeError("Invalid source");
    const kernel = session(name, id);
    if (!kernel.sources?.has(code)) throw new Error(t("Arquivo inválido."));
    return kernel.execute(code);
  });
  handle("interruptPython", (name, id) => session(name, id).interrupt());
  handle("stopPython", (name) => stop(name));
  return closeAll;
}

module.exports = { notebookService };
