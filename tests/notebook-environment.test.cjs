const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { notebookProject, rememberImport } = require("../desktop/notebook-project.cjs");
const { environmentPlan } = require("../desktop/notebook-environment.cjs");

async function fixture(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "solaris-notebook-"));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const root = path.join(base, "vault");
  const cwd = path.join(root, "analysis");
  await fs.mkdir(cwd, { recursive: true });
  return { base, root, cwd, file: path.join(cwd, "graph.ipynb") };
}

test("importação guarda a origem local sem confiar em comandos do notebook", async (t) => {
  const { base, root, cwd, file } = await fixture(t);
  const directory = path.join(base, "external");
  await fs.mkdir(directory);
  await fs.writeFile(path.join(directory, "requirements.txt"), "numpy");
  const original = path.join(directory, "graph.ipynb");
  await fs.writeFile(original, "{}");
  await rememberImport(base, file, original);
  const resolve = () => notebookProject(base, base, root, file, []);
  assert.equal((await resolve()).cwd, await fs.realpath(directory));
  assert.equal((await resolve()).trust, undefined);
  await fs.writeFile(path.join(root, "pyproject.toml"), "");
  assert.equal((await resolve()).cwd, cwd);
  assert.equal((await resolve()).root, root);
});

test("cópias antigas exigem origem única e código idêntico", async (t) => {
  const { base, root, cwd, file } = await fixture(t);
  const code = "print(Path.cwd())";
  const resolve = async (source = code) =>
    (await notebookProject(base, base, root, file, [source])).cwd;
  async function project(name) {
    const repo = path.join(base, "Projects", "group", name);
    const dir = path.join(repo, "notebooks", "example");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(repo, "pyproject.toml"), "");
    await fs.writeFile(
      path.join(dir, path.basename(file)),
      JSON.stringify({
        cells: [{ cell_type: "code", source: [code], outputs: [{}] }],
      }),
    );
    return dir;
  }
  const original = await project("one");
  assert.equal(await resolve(code + "\nprint(2)"), cwd);
  assert.equal(await resolve(), original);
  await project("two");
  assert.equal(await resolve(), cwd);
});

test("plano respeita versões, ignora pacotes locais e não executa código nem aceita flags", async (t) => {
  const { base, root, cwd } = await fixture(t);
  const marker = path.join(base, "unexpected");
  await fs.writeFile(
    path.join(root, "pyproject.toml"),
    '[project]\ndependencies = ["python-dotenv>=1"]\n[project.optional-dependencies]\ntest = ["pytest"]',
  );
  const requirements = path.join(cwd, "requirements.txt");
  await fs.writeFile(requirements, "# comment\nPyYAML==6.0.3 # pinned\n");
  await fs.writeFile(path.join(cwd, "requests.py"), "");
  const cells = [
    "%matplotlib inline\nimport yaml, os, pandas as pd, requests, internal_service\nfrom sklearn import metrics",
    "df.style.format()\nopen(" + JSON.stringify(marker) + ", 'w')",
  ];
  const plan = () => environmentPlan(base, { root, cwd }, cells, new AbortController().signal);
  const { specs, dir } = await plan();
  assert.ok(dir.startsWith(path.join(base, "jupyter-envs")));
  for (const spec of ["python-dotenv>=1", "PyYAML==6.0.3", "pandas", "scikit-learn", "Jinja2"])
    assert.ok(specs.includes(spec));
  assert.equal(specs.filter((s) => /^pyyaml/i.test(s)).length, 1);
  assert.doesNotMatch(specs.join(" "), /requests|internal_service|pytest|\bos\b/);
  await assert.rejects(fs.access(marker));
  await assert.rejects(fs.access(dir));
  for (const bad of [
    "--index-url https://example.org",
    "-r another.txt",
    "file:///tmp/x",
    "x @ https://example.org",
  ]) {
    await fs.writeFile(requirements, bad);
    await assert.rejects(plan(), /requirements.txt/);
  }
});
