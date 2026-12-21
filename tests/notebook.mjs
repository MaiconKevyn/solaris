import assert from "node:assert/strict";
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { evidence, eventually, withApp } from "./app-fixture.mjs";

const python =
  process.env.SOLARIS_PYTHON ||
  path.join(os.homedir(), "Library/Application Support/Solaris/jupyter/bin/python");
const validate = (file) =>
  execFileSync(python, [
    "-I",
    "-c",
    "import sys,nbformat as n; n.validate(n.read(sys.argv[1],as_version=4))",
    file,
  ]);
await withApp(async (c) => {
  await fs.access(python);
  await c.write("Notas.md", "# Visão");
  await c.write("Canvas.sboard", '{"layout":"canvas","nodes":[],"edges":[]}');
  await c.write("Inválido.ipynb", "{oops");
  await c.write(
    "Importado.ipynb",
    JSON.stringify({
      nbformat: 4,
      nbformat_minor: 5,
      metadata: { custom: "keep" },
      cells: [
        {
          id: "import",
          cell_type: "code",
          metadata: {},
          source: ["print(10)"],
          execution_count: 1,
          outputs: [
            {
              output_type: "display_data",
              metadata: {},
              data: {
                "text/html":
                  '<script>window.pwned=true</script><table onclick="window.pwned=true"><tr><td>Valor</td></tr></table><img src="bad">',
              },
            },
          ],
        },
      ],
    }),
    c.profile,
  );
  const p = await c.launch();
  await p.context().setOffline(true);
  await c.app.evaluate(({ dialog }) => {
    globalThis.prompts = 0;
    dialog.showMessageBox = async () => ({ response: ++globalThis.prompts === 1 ? 0 : 1 });
  });
  await c.app.evaluate(
    ({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    },
    path.join(c.profile, "Importado.ipynb"),
  );
  await c.fileAction("Importar arquivos…");
  await c.open("Importado.ipynb");
  await p.locator(".nb-table td").click();
  assert.equal(await p.locator(".nb-table :is(script,img),.nb-table [onclick]").count(), 0);
  assert.equal(await p.evaluate(() => window.pwned), undefined);
  assert.equal(await c.app.evaluate(() => globalThis.prompts), 0);
  await c.open("Inválido.ipynb");
  await p.getByText("Notebook inválido ou incompatível.").waitFor();
  await c.fileAction("Novo notebook Jupyter (.ipynb)");
  const { btn } = c;
  const name = "Energia solar.ipynb";
  const cell = p.locator(".nb-code");
  const ready = async () =>
    p.waitForFunction(() => !document.querySelector(".nb-spin"), null, { timeout: 45000 });
  await p.locator(".cm-content").waitFor();
  await c.shot("blank");
  await cell.first().hover();
  await btn("Converter em Markdown").click();
  await p.locator(".nb-text").waitFor();
  await p.locator(".nb-markdown").hover();
  await btn("Converter em código").click();
  await p.locator(".cm-content").waitFor();
  await btn("Ambiente Python").click();
  await c.app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, python);
  await btn("Selecionar executável Python").click();
  await eventually(async () => assert.equal(await c.read("jupyter-python", c.profile), python));
  await btn("Exploração de exemplo").click();
  await p.locator(".nb-table").first().waitFor();
  assert.equal(await c.app.evaluate(() => globalThis.prompts), 0);
  assert.equal(await p.locator(".nb-plot img").count(), 2);
  await c.shot("example");
  await btn("Limpar saídas").click();
  await btn("Executar tudo").click();
  await ready();
  assert.equal(await p.locator(".nb-output").count(), 0);
  await btn("Executar tudo").click();
  await ready();
  assert.equal(await p.locator(".nb-error").count(), 0);
  assert.equal(await p.locator(".nb-table table").count(), 2);
  assert.match(await p.locator(".nb-table").last().innerText(), /1545.91/);
  assert.match(
    await p
      .locator(".nb-output")
      .allInnerTexts()
      .then((s) => s.join("")),
    /168.02/,
  );
  await eventually(async () => {
    const book = JSON.parse(await c.read(name));
    assert.deepEqual(
      book.cells.filter((c) => c.cell_type === "code").map((c) => c.execution_count),
      [1, 2, 3, 4],
    );
  });
  validate(path.join(c.root, name));
  if (evidence) await fs.copyFile(path.join(c.root, name), path.join(evidence, "executed.ipynb"));
  for (const i of [0, 1]) {
    const plot = p.locator(".nb-plot img").nth(i);
    assert.ok(
      await plot.evaluate(async (img) => {
        await img.decode();
        return img.naturalWidth > 600;
      }),
    );
    await plot.evaluate((img) => img.scrollIntoView({ block: "center" }));
    await c.shot("plot-" + i);
  }
  console.log("OK · consentimento, execução, nbformat, Pandas e Matplotlib");
  await btn("Alternar índice e backlinks").click();
  await p.locator(".outline-list").getByText("Geração solar em junho").click();
  if (await p.locator(".inspector").isVisible()) await btn("Alternar índice e backlinks").click();
  await btn("Aumentar zoom").click();
  await btn("Redefinir zoom").click();
  await c.app.evaluate(({ clipboard }) => {
    clipboard.writeImage = (image) => {
      globalThis.plotWidth = image.getSize().width;
    };
  });
  await btn("Copiar gráfico").first().click();
  await eventually(async () => assert.ok(await c.app.evaluate(() => globalThis.plotWidth > 600)));
  await p.locator(".nb-plot select").first().selectOption("Canvas.sboard");
  await p.locator(".board-root").waitFor();
  const node = JSON.parse(await c.read("Canvas.sboard")).nodes[0];
  assert.equal(node.type, "image");
  assert.ok((await fs.stat(path.join(c.root, node.file))).size > 5000);
  await c.open(name);
  for (const format of ["html", "pdf"]) {
    await btn("Exportar").click();
    await p.getByLabel("Formato de exportação").selectOption(format);
    await p.locator("dialog input").first().fill("Exploração");
    await p.locator("dialog .primary").click();
    const output = "Exploração." + format;
    await c.nav(output).waitFor();
    const result = await c.read(output);
    if (format === "html") {
      assert.equal(result.match(/data:image\/png/g)?.length, 2);
      assert.match(result, /1545.91/);
    } else {
      assert.ok(result.startsWith("%PDF") && result.length > 20000);
    }
    if (evidence) await fs.copyFile(path.join(c.root, output), path.join(evidence, output));
    await c.open(name);
  }
  await c.size(780, 540);
  await c.shot("compact");
  await c.open("Sem título.ipynb");
  const input = (i) => cell.nth(i).locator(".cm-content");
  const enter = async (i, value, shortcut = "Meta+Enter") => {
    await cell.nth(i).locator(".nb-input").click();
    await input(i).waitFor();
    await p.keyboard.press("Meta+a");
    await p.keyboard.insertText(value);
    await p.keyboard.press(shortcut);
    await ready();
  };
  await enter(0, "a = 21\nprint(a)", "Shift+Enter");
  await input(1).waitFor();
  await enter(1, "a * 2");
  assert.equal(await cell.nth(1).locator(".nb-output").innerText(), "42");
  await c.open("Notas.md");
  await c.open("Sem título.ipynb");
  await enter(1, "a * 3");
  assert.equal(await cell.nth(1).locator(".nb-output").innerText(), "63");
  await enter(1, "1 / 0");
  assert.match(await p.locator(".nb-error").innerText(), /ZeroDivisionError/);
  await input(1).click();
  await p.keyboard.press("Meta+a");
  await p.keyboard.insertText("import time; print('Preparando', flush=True); time.sleep(60)");
  await p.keyboard.press("Meta+Enter");
  await p.locator(".nb-progress").getByText("Preparando").waitFor();
  await btn("Interromper").click();
  await ready();
  assert.match(await p.locator(".nb-error").innerText(), /KeyboardInterrupt/);
  await btn("Reiniciar kernel").click();
  await ready();
  await input(1).click();
  await p.keyboard.press("Meta+a");
  await p.keyboard.insertText("a");
  const completions = cell.nth(1).locator(".cm-tooltip-autocomplete");
  await completions.waitFor();
  await p.keyboard.press("Meta+Enter");
  await ready();
  assert.match(await p.locator(".nb-error").innerText(), /NameError/);
  assert.equal(await completions.count(), 0);
  assert.equal(await input(1).innerText(), "a");
  await enter(1, "import os; os._exit(5)");
  await p.locator(".nb-message.nb-error").waitFor();
  await p.locator(".nb-message.nb-error").getByTitle("Fechar").click();
  await btn("Ambiente Python").click();
  await enter(1, "3 + 4");
  assert.equal(await cell.nth(1).locator(".nb-output").innerText(), "7");
  await btn("Adicionar Markdown").click();
  await p.locator(".nb-text").fill("# Hipótese\n\n[[Notas]]");
  await p.locator(".nb-text").press("Meta+Enter");
  await p.locator(".nb-markdown h1").waitFor();
  await p.locator(".nb-markdown").hover();
  await p.locator(".nb-markdown").getByTitle("Mover célula para cima").click();
  await p.locator(".nb-markdown").hover();
  await p.locator(".nb-markdown").getByTitle("Duplicar célula").click();
  await p.locator(".nb-markdown").last().hover();
  await p.locator(".nb-markdown").last().getByTitle("Remover célula").click();
  await p.locator(".nb-message").getByTitle("Fechar").click();
  await p.locator(".file-title").fill("Sessão");
  await p.locator(".file-title").press("Enter");
  await c.nav("Sessão.ipynb").waitFor();
  validate(path.join(c.root, "Sessão.ipynb"));
  assert.equal(JSON.parse(await c.read("Sessão.ipynb")).cells[1].cell_type, "markdown");
  await c.open(name);
  await btn("Histórico local").click();
  await btn("Restaurar como cópia").click();
  await c.nav("Energia solar (restaurada).ipynb").waitFor();
  await c.open(name);
  await p.evaluate(() =>
    localStorage.setItem(
      "appearance",
      JSON.stringify({
        preset: "obsidian",
        theme: "dark",
        accent: "#9b7bff",
        font: "sans-serif",
        width: 800,
      }),
    ),
  );
  await c.close();
  await c.write("language", "en-US", c.profile);
  const next = await c.launch();
  await next.locator(".nb-table").first().waitFor();
  assert.equal(await next.locator(".nb-plot img").count(), 2);
  await next.getByRole("button", { name: "Run all", exact: true }).waitFor();
  await c.shot("dark");
  assert.equal(await c.read("Inválido.ipynb"), "{oops");
  console.log(
    "OK · Canvas, PDF, HTML, atalhos, estado, erro, interrupção, reinício, edição, histórico e reabertura",
  );
});
