import assert from "node:assert/strict";
import { newNotebook } from "../desktop/notebook.mjs";
import { eventually, withApp } from "./app-fixture.mjs";

const name = "Resultados.ipynb";
const book = newNotebook();
book.cells[0].source = "display(report)";
book.cells[0].outputs = [
  {
    output_type: "display_data",
    metadata: {},
    data: {
      "text/plain": "<IPython.core.display.Markdown object>",
      "text/markdown": [
        "**Dados** e `SQL`\n\n",
        "| Banco | Pessoas |\n|---|---:|\n| [Exemplo](https://example.org/) | 4 |\n\n",
        "![remota](https://example.org/img.png) [local](file:///private) <img src='bad'>",
      ],
    },
  },
  {
    output_type: "execute_result",
    execution_count: 1,
    metadata: {},
    data: {
      "text/plain": "<IPython.core.display.HTML object>",
      "text/html": [
        '<div style="background:#f1f6fa;color:#163149;padding:12px 16px;border-left:4px solid #07695f;position:fixed;background-image:url(https://example.org/bad)" onclick="window.pwned=true">',
        '<strong>Pessoas · 4</strong><pre>SELECT 4\nFROM exemplo</pre></div>',
        '<a href="javascript:alert(1)">bloqueado</a><a href="https://example.org/sql">Fonte</a>',
        '<script>window.pwned=true</script><style>body{display:none}</style><iframe></iframe>',
        '<table><tr><td colspan="2">Total</td></tr></table>',
      ],
    },
  },
  {
    output_type: "display_data",
    metadata: {},
    data: { "text/html": "<script>bad()</script>", "text/plain": "Alternativa" },
  },
];
const source = JSON.stringify(book);
await withApp(async (c) => {
  await c.write(name, source);
  const p = await c.launch();
  await c.app.evaluate(({ shell }) => {
    globalThis.links = [];
    shell.openExternal = async (url) => { globalThis.links.push(url); };
  });
  await c.open(name);
  const panel = p.locator(".nb-sheet .nb-output");
  const md = panel.locator('[data-nb-text="0"]');
  const html = panel.locator('[data-nb-text="1"]');
  assert.equal(await md.locator("strong").innerText(), "Dados");
  assert.equal(await md.locator("code").innerText(), "SQL");
  assert.equal(await md.locator("tbody td").last().innerText(), "4");
  assert.equal(await html.locator("pre").innerText(), "SELECT 4\nFROM exemplo");
  assert.equal(await html.locator("td").getAttribute("colspan"), "2");
  assert.equal(await panel.locator('[data-nb-text="2"]').innerText(), "Alternativa");
  assert.equal(await panel.locator("img,script,style,iframe,[onclick]").count(), 0);
  assert.doesNotMatch(await panel.innerText(), /IPython/);
  const style = await html.locator("div").getAttribute("style");
  assert.match(style, /background-color: rgb\(241, 246, 250\)/);
  assert.match(style, /border-left: 4px solid/);
  assert.doesNotMatch(style, /url|position/);
  assert.equal(await panel.locator("a[href]").count(), 2);
  await md.locator("a[href]").click();
  await html.locator("a[href]").click();
  await eventually(async () => assert.deepEqual(await c.app.evaluate(() => globalThis.links),
    ["https://example.org/", "https://example.org/sql"]));
  await c.btn("Apresentar").click();
  await p.locator(".nb-stage .nb-rich-markdown table").waitFor();
  assert.equal(await p.locator(".nb-stage .nb-rich pre").innerText(), "SELECT 4\nFROM exemplo");
  await p.keyboard.press("Escape");
  await c.btn("Exportar").click();
  await p.getByLabel("Formato de exportação").selectOption("html");
  await p.locator("dialog input").first().fill("Relatório");
  await p.locator("dialog .primary").click();
  await c.nav("Relatório.html").waitFor();
  const result = await c.read("Relatório.html");
  assert.match(result, /<strong>Dados<\/strong>/);
  assert.match(result, /<pre>SELECT 4\nFROM exemplo<\/pre>/);
  assert.doesNotMatch(result, /IPython|window.pwned|javascript:alert|example.org\/bad/);
  assert.equal(await c.read(name), source);
  console.log("OK · saídas Markdown e HTML, filtros, links, apresentação e exportação");
});
