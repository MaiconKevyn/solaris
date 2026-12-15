const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { t } = require("./i18n.mjs");
const { digest } = require("./notebook-project.cjs");

const executable = (file) =>
  fs.access(file, fs.constants.X_OK).then(
    () => true,
    () => false,
  );

function run(python, args, signal, input = "", timeout = 30000) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = execFile(
      python,
      ["-I", "-B", ...args],
      {
        signal,
        timeout,
        cwd: "/",
        maxBuffer: 1024 * 1024,
      },
      (error, stdout, stderr) => {
        if (error) reject(new Error(stderr.trim().slice(-900) || error.code || error.name));
        else resolve(stdout);
      },
    );
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

async function inspect(python, data, signal) {
  const code = await fs.readFile(path.join(__dirname, "notebook_env.py"), "utf8");
  const args = data.cells ? ["-S", "-c", code] : ["-c", code];
  return JSON.parse(await run(python, args, signal, JSON.stringify(data)));
}

async function bootstrap(standard, signal) {
  for (const file of [
    standard,
    "/usr/local/bin/python3",
    "/opt/homebrew/bin/python3",
    "/Library/Frameworks/Python.framework/Versions/Current/bin/python3",
    "/usr/bin/python3",
  ]) {
    if (!(await executable(file))) continue;
    try {
      await run(file, ["-S", "-c", "import tomllib, venv"], signal);
      return file;
    } catch {
      signal.throwIfAborted();
    }
  }
  throw new Error(t("O modo automático requer Python 3.11 ou superior no Mac."));
}

async function environmentPlan(base, project, cells, signal) {
  const { root, cwd } = project;
  const standard = path.join(base, "jupyter", "bin", "python");
  const python = await bootstrap(standard, signal);
  const { declared, inferred, invalid } = await inspect(python, { root, cwd, cells }, signal);
  if (invalid !== undefined)
    throw new Error(
      t(
        "Dependências inválidas ou não suportadas em {0}. Use nomes e versões de pacotes.",
        invalid,
      ),
    );
  const specs = [
    ...new Set(["ipykernel>=6.29,<8", "jupyter-client>=8.6,<9", ...declared, ...inferred]),
  ];
  const dir = path.join(base, "jupyter-envs", digest([root, declared]).slice(0, 24));
  const managed = path.join(dir, "bin", "python");
  const external = [];
  for (const name of [".venv", ".conda"]) {
    const file = path.join(root, name, "bin", "python");
    if (await executable(file)) external.push(file);
  }
  if (python === standard) external.push(standard);
  return { specs, python, managed, dir, external };
}

async function prepare(plan, signal, progress) {
  const { specs, python, managed, dir, external } = plan;
  const ready = async (file) =>
    (await executable(file)) && (await inspect(file, { specs }, signal).catch(() => false));
  // Never install into an existing project interpreter or the user's default Python.
  for (const file of [managed, ...external]) {
    if (await ready(file)) return file;
    signal.throwIfAborted();
  }
  if (
    !(await executable(managed)) ||
    !(await run(managed, ["-c", "import pip"], signal).then(
      () => true,
      () => false,
    ))
  ) {
    progress(t("Criando ambiente…"));
    await run(python, ["-m", "venv", dir], signal, "", 90000);
  }
  progress(t("Instalando pacotes…"));
  try {
    await run(
      managed,
      [
        "-m",
        "pip",
        "--isolated",
        "--disable-pip-version-check",
        "--no-input",
        "install",
        "--only-binary=:all:",
        "--quiet",
        ...specs,
      ],
      signal,
      "",
      300000,
    );
    if (!(await ready(managed))) throw new Error(t("Verifique as versões solicitadas."));
  } catch (error) {
    throw new Error(t("Não foi possível preparar as dependências.") + "\n" + error.message);
  }
  return managed;
}

module.exports = { environmentPlan, prepare };
