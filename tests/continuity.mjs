import { withApp, eventually } from "./app-fixture.mjs";
import assert from "node:assert/strict";

await withApp(async (c) => {
  const { nav, btn, write, read } = c;
  await write("A/Documento.md", "# Teste");
  await write("Z/Fim.md", "# Fim");
  for (let d = 0; d < 100; d++)
    await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        write("Notas" + d + "/" + i + ".md", "# Texto"),
      ),
    );
  const nodes = Array.from({ length: 100 }, (_, i) => ({
    id: "a" + i,
    type: "markdown",
    x: 30 + (i % 10) * 340,
    y: 30 + Math.floor(i / 10) * 260,
    width: 320,
    height: 240,
    text: "### Bloco " + i,
  }));
  nodes[0] = {
    ...nodes[0],
    type: "youtube",
    videoUrl: "https://youtu.be/dQw4w9WgXcQ",
  };
  await write(
    "Quadro.sboard",
    JSON.stringify({
      nodes,
      layout: "canvas",
      edges: [{ id: "e", fromNode: "a1", toNode: "a99" }],
    }),
  );
  const p = await c.launch();
  await p.context().setOffline(true);
  const tree = p.locator("nav");
  await nav("A").click({ button: "right" });
  await p
    .getByRole("menuitem", { name: "Cor do ícone da pasta", exact: true })
    .click();
  const menu = p
    .getByRole("dialog")
    .filter({ has: p.getByRole("heading", { name: "Cor do ícone da pasta" }) });
  await menu.getByRole("button", { name: "Verde", exact: true }).click();
  await menu.getByRole("button", { name: "Fechar", exact: true }).click();
  const color = () =>
    nav("A")
      .locator(".sidebar-file-icon")
      .evaluate((el) => getComputedStyle(el).color);
  assert.equal(await color(), "rgb(38, 155, 106)");
  await nav("A/Documento.md").focus();
  await tree.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await nav("Z").waitFor();
  assert.ok(
    await nav("A/Documento.md").evaluate((el) => el === document.activeElement),
  );
  await tree.evaluate((el) => (el.scrollTop = 0));
  await nav("A").waitFor();
  assert.equal(await color(), "rgb(38, 155, 106)");
  const transfer = await p.evaluateHandle(() => new DataTransfer());
  const row = p.locator('.entry-row[data-path="A/Documento.md"]');
  await row.dispatchEvent("dragstart", { dataTransfer: transfer });
  await nav("A").focus();
  await tree.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await nav("Z").waitFor();
  assert.equal(await row.count(), 1);
  await nav("Z").dispatchEvent("dragover", { dataTransfer: transfer });
  await nav("Z").dispatchEvent("drop", { dataTransfer: transfer });
  await eventually(async () =>
    assert.equal(await read("Z/Documento.md"), "# Teste"),
  );
  await c.fileAction("Atualizar arquivos");
  await tree.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await c.open("Quadro.sboard");
  const frame = p.locator(".youtube-player");
  await frame.waitFor();
  const original = await frame.elementHandle();
  const viewport = p.locator(".board-viewport");
  const scroll = async (x, y) =>
    viewport.evaluate((el, [x, y]) => el.scrollTo(x, y), [x, y]);
  await scroll(2510, 2060);
  await p.locator('[data-node-id="a99"] .prose').waitFor();
  assert.ok(await frame.evaluate((el, previous) => el === previous, original));
  assert.equal(await p.locator(".board-edge-line").count(), 1);
  await p.locator('[data-node-id="a99"] .box-md-preview').dblclick();
  const textarea = p.locator('[data-node-id="a99"] textarea');
  await textarea.fill("Último bloco em edição");
  await scroll(0, 0);
  await p.locator('[data-node-id="a1"] .prose').waitFor();
  assert.equal(await textarea.inputValue(), "Último bloco em edição");
  await c.close();
  assert.equal(
    JSON.parse(await read("Quadro.sboard")).nodes[99].text,
    "Último bloco em edição",
  );
  console.log(
    "08/11 · árvore de 5000 notas com foco, cor e arrasto, iframe persistente offline, edição e ligação fora da tela",
  );
});
