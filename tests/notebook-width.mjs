import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { withApp } from "./app-fixture.mjs";

await withApp(async (c) => {
  const name = "Análise.ipynb";
  const source = await fs.readFile(new URL("../desktop/Energia solar.ipynb", import.meta.url), "utf8");
  await c.write(name, source);
  await c.write("Outra.ipynb", source);
  const p = await c.launch();
  await c.size(1500, 880);
  await c.open(name);
  const sizes = async () => {
    if (!(await p.locator(".nb-input .cm-editor").count()))
      await p.locator(".nb-input").first().click();
    await p.locator(".nb-input .cm-editor").first().waitFor();
    return p.evaluate(() => {
      const bounds = (selector) => document.querySelector(selector).getBoundingClientRect();
      const pane = document.querySelector(".nb-scroll");
      const input = bounds(".nb-input");
      return {
        input: input.width,
        markdown: bounds(".nb-markdown .prose").width,
        output: bounds(".nb-output").width,
        pane: pane.clientWidth,
        overflow: pane.scrollWidth - pane.clientWidth,
        left: bounds(".nb-gutter").left - bounds(".nb-scroll").left,
        font: getComputedStyle(document.querySelector(".cm-editor")).fontSize,
      };
    });
  };
  const check = async (label) => {
    assert.equal(await c.btn(label).getAttribute("aria-pressed"), "true");
    const size = await sizes();
    assert.equal(size.input, size.markdown);
    assert.equal(size.input, size.output);
    assert.ok(size.left >= 0);
    assert.equal(size.overflow, 0);
    return size;
  };
  const centered = await check("Centralizado");
  await c.shot("centered");
  await c.btn("Amplo").click();
  const wide = await check("Amplo");
  await c.shot("wide");
  await c.btn("Largura total").click();
  const full = await check("Largura total");
  await c.shot("full");
  console.log("Larguras em px", centered.input, wide.input, full.input, "Painel", full.pane);
  assert.ok(centered.input < wide.input && wide.input < full.input);
  assert.ok(full.input >= full.pane - 72);
  assert.equal(centered.font, full.font);
  await c.btn("Aumentar zoom").click();
  await check("Largura total");
  await c.btn("Redefinir zoom").click();
  await c.open("Outra.ipynb");
  await check("Centralizado");
  await c.open(name);
  await check("Largura total");
  await c.size(780, 540);
  await c.btn("Amplo").click();
  await check("Amplo");
  await c.shot("compact");
  await c.close();
  await c.write("language", "en-US", c.profile);
  await c.launch();
  await c.open(name);
  assert.equal(await c.btn("Wide").getAttribute("aria-pressed"), "true");
  await c.btn("Full width").click();
  assert.equal(await c.btn("Full width").getAttribute("aria-pressed"), "true");
  assert.equal(await c.read(name), source);
  console.log("OK · Markdown, código, resultados, zoom, largura por arquivo e reabertura");
});
