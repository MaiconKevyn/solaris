import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs/promises";
import { newNotebook } from "../desktop/notebook.mjs";
import { eventually, withApp } from "./app-fixture.mjs";

// Integration test with a real, initially empty profile and package installation.
await withApp(async (c) => {
  const name = "automatic.ipynb";
  const project = path.join(c.profile, "project");
  const book = newNotebook();
  book.cells[0].source = [
    "from my_analysis import display_value\n",
    "import yaml, dotenv, sys\n",
    "from pathlib import Path\n",
    "display_value(yaml.safe_load(Path('values.yaml').read_text())['test'])\n",
    "print(sys.executable)",
  ];
  await c.write(name, JSON.stringify(book), project);
  await c.write("src/my_analysis.py", "display_value = print", project);
  await c.write("values.yaml", "test: 12345", project);
  await c.write("requirements.txt", "python-dotenv>=1\n", project);
  let p = await c.launch();
  await c.app.evaluate(
    ({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    },
    path.join(project, name),
  );
  await c.fileAction("Importar arquivos…");
  await c.open(name);
  const watch = async () => {
    await c.app.evaluate(({ dialog }) => {
      globalThis.prompts = [];
      dialog.showMessageBox = async (_, options) => {
        globalThis.prompts.push(options.detail);
        return { response: globalThis.prompts.length === 1 ? 0 : 1, checkboxChecked: true };
      };
      dialog.showOpenDialog = async () => {
        throw new Error("Unexpected environment picker");
      };
    });
    await p.evaluate(() => {
      window.phases = [];
      window.solaris.onPythonProgress((_, phase) => window.phases.push(phase));
    });
  };
  const execute = async () => {
    await c.btn("Executar tudo").click();
    await p.waitForFunction(() => !document.querySelector(".nb-spin"), null, { timeout: 360000 });
    assert.equal(await p.locator(".nb-error").count(), 0);
  };
  const prompts = () => c.app.evaluate(() => globalThis.prompts);
  const environments = path.join(c.profile, "jupyter-envs");
  await watch();
  await assert.rejects(fs.access(environments));
  await execute();
  assert.equal((await prompts()).length, 1);
  await assert.rejects(fs.access(environments));
  assert.equal(await p.locator(".nb-output").count(), 0);
  await execute();
  assert.match((await prompts())[1], /PyYAML/);
  assert.match((await prompts())[1], /python-dotenv/);
  const output = await p.locator(".nb-output").innerText();
  assert.match(output, /12345/);
  assert.ok(output.includes("jupyter-envs"));
  assert.ok(await p.evaluate(() => window.phases.includes("Instalando pacotes…")));
  await eventually(async () =>
    assert.equal(JSON.parse(await c.read(name)).cells[0].execution_count, 1),
  );
  await c.btn("Ambiente Python").click();
  await c.shot("environment");
  await c.close();
  p = await c.launch();
  await c.open(name);
  await watch();
  await c.btn("Limpar saídas").click();
  await execute();
  assert.equal(await p.locator(".nb-output").innerText(), output);
  assert.equal((await prompts()).length, 0);
  assert.ok(!(await p.evaluate(() => window.phases.includes("Instalando pacotes…"))));
  assert.equal((await fs.readdir(environments)).length, 1);
  await c.btn("Ambiente Python").click();
  await c.btn("Encerrar kernel").click();
  await c.btn("Encerrar kernel").waitFor({ state: "detached" });
  await c.write("requirements.txt", "python-dotenv>=1\nPyYAML>=6\n", project);
  await execute();
  assert.equal((await prompts()).length, 1);
  assert.equal((await fs.readdir(environments)).length, 1);
  assert.equal(await c.read(name, project), JSON.stringify(book));
  console.log(
    "OK · importação, recusa, instalação, reabertura, reuso e nova confirmação após mudança",
  );
});
