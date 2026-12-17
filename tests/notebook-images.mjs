import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { newCell, newNotebook } from "../desktop/notebook.mjs";
import { eventually, withApp } from "./app-fixture.mjs";

const name = "Imagens.ipynb";
const diagram =
  '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="180" viewBox="0 0 720 180"><rect width="720" height="180" fill="#edf4fa"/><g fill="#204865"><rect x="40" y="50" width="172" height="80" rx="10"/><rect x="274" y="50" width="172" height="80" rx="10"/><rect x="508" y="50" width="172" height="80" rx="10"/></g><path d="M212 90H270m-10 -9 10 9 -10 9M446 90H504m-10 -9 10 9 -10 9" fill="none" stroke="#204865" stroke-width="3"/><g font-family="system-ui" font-size="20" text-anchor="middle" fill="white"><text x="126" y="97">Dados</text><text x="360" y="97">Integração</text><text x="594" y="97">Modelo</text></g></svg>';
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
async function paste(el, viaDrop = false) {
  await el.evaluate(
    (target, { diagram, viaDrop }) => {
      const data = new DataTransfer();
      data.items.add(new File([diagram], "Fluxo [SEAM].svg", { type: "image/svg+xml" }));
      data.setData("text/plain", "fallback");
      const options = { bubbles: true, cancelable: true };
      target.dispatchEvent(
        viaDrop
          ? new DragEvent("drop", { ...options, dataTransfer: data })
          : new ClipboardEvent("paste", { ...options, clipboardData: data }),
      );
    },
    { diagram, viaDrop },
  );
}
const loaded = (locator, width = 720) =>
  eventually(async () => assert.equal(await locator.evaluate((img) => img.naturalWidth), width));
let saved;
await withApp(async (c) => {
  const book = newNotebook();
  book.cells[0].source = "print(1)";
  book.cells[0].outputs = [
    { output_type: "display_data", data: { "image/png": png }, metadata: {} },
  ];
  book.cells.unshift({ ...newCell("markdown"), source: "# Integração" });
  await c.write(name, JSON.stringify(book));
  const p = await c.launch();
  await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await c.size(1460, 920);
  await c.open(name);
  const images = p.locator(".nb-sheet .nb-image img");
  await c.btn("Adicionar Markdown").click();
  await paste(p.locator("textarea.nb-text"));
  await loaded(images.first());
  await c.shot("imagem-inserida");
  const cells = async () => JSON.parse(await c.read(name)).cells;
  await eventually(async () => {
    const result = await cells();
    assert.equal(result.length, 3);
    assert.equal(result[1].source, "![Fluxo SEAM](attachment:Fluxo-SEAM.svg)");
    assert.equal(result[1].attachments["Fluxo-SEAM.svg"]["image/svg+xml"], diagram);
  });
  await c.btn("Ler").click();
  await loaded(images.first());
  await c.shot("imagem-leitura");
  await images.first().click();
  await loaded(p.locator(".nb-stage-image img"));
  await p.keyboard.press("Escape");
  await c.btn("Apresentar").click();
  await p.locator(".nb-stage").waitFor();
  await p.keyboard.press("ArrowRight");
  await loaded(p.locator(".nb-stage-image img"));
  await p.keyboard.press("ArrowRight");
  await loaded(p.locator(".nb-stage-image img"), 1);
  await p.keyboard.press("Escape");
  await c.btn("Explorar").click();
  await p.locator(".nb-input").click();
  await paste(p.locator(".cm-content"));
  await eventually(async () => assert.equal(await images.count(), 2));
  await eventually(async () => {
    const result = await cells();
    assert.deepEqual(result[2], book.cells[1]);
    assert.equal(result[3].cell_type, "markdown");
  });
  await c.btn("Adicionar código").click();
  await paste(p.locator(".nb-input").last(), true);
  await eventually(async () => assert.equal(await images.count(), 3));
  await c.btn("Adicionar Markdown").click();
  const editor = p.locator("textarea.nb-text");
  await editor.fill("AntesDepois");
  await editor.evaluate((el) => el.setSelectionRange(5, 5));
  await paste(editor);
  await loaded(p.locator(".nb-sheet .prose img"));
  assert.equal(
    await p
      .locator(".nb-markdown")
      .last()
      .locator(".prose")
      .innerText()
      .then((s) => s.replace(/\s/g, "")),
    "AntesDepois",
  );
  await c.btn("Inserir imagem").click();
  await c.shot("imagem-vazia");
  const choose = p.waitForEvent("filechooser");
  await c.btn("Importar imagem").click();
  await (
    await choose
  ).setFiles({ name: "foto.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await eventually(async () => assert.equal(await images.count(), 4));
  await loaded(images.last(), 1);
  await eventually(async () => {
    const result = await cells();
    assert.equal(result.length, 7);
    assert.equal(result.at(-1).attachments["foto.png"]["image/png"], png);
  });
  saved = await c.read(name);
  const python =
    process.env.SOLARIS_PYTHON ||
    path.join(os.homedir(), "Library/Application Support/Solaris/jupyter/bin/python");
  execFileSync(python, [
    "-I",
    "-c",
    "import sys,nbformat as n; n.validate(n.read(sys.argv[1],as_version=4))",
    path.join(c.root, name),
  ]);
  if (process.env.SOLARIS_EVIDENCE)
    await fs.writeFile(path.join(process.env.SOLARIS_EVIDENCE, name), saved);
  assert.equal((await fs.readdir(c.root)).filter((f) => /\.(png|svg)$/.test(f)).length, 0);
});
await withApp(async (c) => {
  await c.write(name, saved);
  const p = await c.launch();
  await c.open(name);
  await c.btn("Ler").click();
  const images = p.locator(".nb-image img");
  await loaded(images.first());
  await loaded(images.last(), 1);
  await loaded(p.locator(".nb-sheet .prose img"));
  await paste(images.first());
  assert.equal(await images.count(), 4);
  await c.btn("Explorar").click();
  await c.btn("Adicionar Markdown").click();
  const editor = p.locator("textarea.nb-text");
  await editor.focus();
  const pasted = await editor.evaluate((el, png) => {
    const data = new DataTransfer();
    data.setData("text/plain", "sample");
    const send = () =>
      el.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
    const text = send();
    data.items.add(
      new File([Uint8Array.from(atob(png), (x) => x.charCodeAt(0))], "image.png", {
        type: "image/png",
      }),
    );
    return [text, send()];
  }, png);
  assert.deepEqual(pasted, [true, false]);
  await eventually(async () => assert.equal(await images.count(), 5));
  await eventually(async () =>
    assert.equal(
      JSON.parse(await c.read(name)).cells[1].attachments["image.png"]["image/png"],
      png,
    ),
  );
});
await withApp(async (c) => {
  const book = newNotebook();
  book.cells[0].source = "x = 1";
  book.cells.push({ ...newCell("markdown"), source: "## End" });
  await c.write(name, JSON.stringify(book));
  await c.launch();
  await c.open(name);
  await c.btn("Inserir imagem").click();
  const cells = async () => JSON.parse(await c.read(name)).cells;
  await eventually(async () => {
    const result = await cells();
    assert.equal(result.length, 3);
    assert.equal(result[1].metadata.solaris_image, true);
    assert.equal(result[1].source, "");
  });
  const id = (await cells())[1].id;
  await c.close();
  const p = await c.launch();
  await c.open(name);
  const slot = p.locator("#cell-" + id);
  await c.app.evaluate(({ clipboard }, png) => {
    clipboard.read = async () => [{
      types: ["image/png"],
      getType: async () => new Blob([Buffer.from(png, "base64")], { type: "image/png" }),
    }];
  }, png);
  await c.btn("Colar imagem").click();
  await loaded(slot.locator("img"), 1);
  await eventually(async () => {
    const result = await cells();
    assert.equal(result.length, 3);
    assert.equal(result[1].id, id);
    assert.equal(Object.values(result[1].attachments)[0]["image/png"], png);
    assert.deepEqual([result[0], result[2]], book.cells);
  });
  await c.btn("Inserir imagem").click();
  await eventually(async () => assert.equal(await p.locator(".nb-cell.active:focus").count(), 1));
  await paste(p.locator(".nb-cell.active"));
  await loaded(p.locator(".nb-image img").last());
  assert.equal((await fs.readdir(c.root)).filter((f) => /\.(png|svg)$/.test(f)).length, 0);
});
console.log(
  "OK · imagens, colagem, arrastar, arquivo, ampliação, apresentação e cópia em outro perfil",
);
