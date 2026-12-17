import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { newNotebook } from "../desktop/notebook.mjs";
import { withApp } from "./app-fixture.mjs";

await withApp(async (c) => {
  const branch = "Projeto/dados/chuvas";
  const deep = branch + "/a/b/c/d/e/f/g/h";
  const file = deep + "/Previsão acumulada por município.md";
  await c.write(file, "# Previsão");
  await c.write("Projeto/dados/Resumo.md", "# Resumo");
  await mkdir(path.join(c.root, "Projeto/dados/Vazia"));
  await c.write("Projeto/Notas.md", "# Notas");
  const page = await c.launch();
  const tree = page.locator(".vault-sidebar nav");
  const icon = name => c.nav(name).locator(".sidebar-file-icon");
  const bounds = name => icon(name).boundingBox();
  await page.locator(".sidebar-resize-handle").press("Home");
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await c.nav("Projeto").evaluate(el =>
    getComputedStyle(el).fontFamily.startsWith('"Inter Variable"') &&
    getComputedStyle(el).fontSize === "13px" &&
    [...document.fonts].some(font => font.family.includes("Inter") && font.status === "loaded")
  ));
  assert.deepEqual(await icon("Projeto").evaluate(el => {
    const style = getComputedStyle(el);
    return [style.fill, style.stroke];
  }), ["rgb(67, 68, 75)", "rgb(195, 198, 203)"]);

  const root = await bounds("Projeto");
  const child = await bounds("Projeto/dados");
  assert.equal(child.y - root.y, 24);
  assert.equal(child.x - root.x, 19);
  assert.equal((await bounds("Projeto/Notas.md")).x, child.x);
  for (const name of [branch, "Projeto/dados/Vazia", "Projeto/dados/Resumo.md"])
    assert.equal((await bounds(name)).x, child.x + 19);
  assert.equal(await c.nav("Projeto/dados/Vazia").getAttribute("aria-expanded"), null);
  assert.equal((await bounds(file)).x - (await bounds(deep)).x, 19);
  assert.equal((await bounds(file)).x - root.x, 19 * (file.split("/").length - 1));

  await c.nav(branch).locator(".entry-chevron").click();
  assert.equal(await c.nav(branch).getAttribute("aria-expanded"), "false");
  assert.equal(await c.nav(file).count(), 0);
  await c.nav("Projeto/dados/Resumo.md").waitFor();
  await c.nav("Projeto").click();
  await c.nav("Projeto").click();
  assert.equal(await c.nav(branch).getAttribute("aria-expanded"), "false");
  await c.nav(branch).click();
  assert.equal(await c.nav(branch).getAttribute("aria-expanded"), "true");
  await tree.evaluate(el => el.scrollLeft = el.scrollWidth);
  assert.ok(await c.nav(file).locator(".entry-content > span").evaluate(el =>
    el.scrollWidth === el.clientWidth &&
    el.getBoundingClientRect().right <= el.closest("nav").getBoundingClientRect().right
  ));
  assert.equal((await bounds("Projeto")).x, root.x);
  assert.ok((await bounds("Projeto/dados")).x > root.x);
  await c.shot("sidebar-profunda");
  const search = page.locator(".search input");
  await search.fill("município");
  assert.equal((await bounds(file)).x, root.x);
  assert.equal(await c.nav(file).innerText(), file);
  await search.fill("");
  await c.open("Projeto/Notas.md");
  console.log("OK · Inter local, ícone preenchido, alinhamento, pastas vazias, 11 níveis, busca e rolagem");
});

await withApp(async (c) => {
  await c.write("Projeto/Análise.ipynb", JSON.stringify(newNotebook()));
  await c.write("Projeto/Fluxo.sboard", JSON.stringify({ layout: "grid", nodes: [] }));
  const page = await c.launch();
  async function checkIcons(selector, boardColor, notebookColor = "rgb(243, 119, 38)") {
    const icons = page.locator(selector);
    const notebook = icons.locator('svg[data-file-kind="notebook"]');
    const board = icons.locator('svg[data-file-kind="board"]');
    assert.equal(await notebook.evaluate(el => getComputedStyle(el).fill), notebookColor);
    assert.equal(await board.evaluate(el => getComputedStyle(el).stroke), boardColor);
  }
  for (const name of ["Projeto/Análise.ipynb", "Projeto/Fluxo.sboard"]) {
    await c.open(name);
    await c.btn("Adicionar aos favoritos").click();
  }
  const search = page.locator(".search input");
  for (const [colorScheme, purple] of [
    ["light", "rgb(124, 58, 237)"],
    ["dark", "rgb(178, 138, 252)"],
  ]) {
    await page.emulateMedia({ colorScheme });
    await page.locator(`html[data-theme="${colorScheme}"]`).waitFor();
    await checkIcons(".bookmarks-block", purple);
    await checkIcons(".vault-sidebar nav", purple);
    const white = "rgb(255, 255, 255)";
    await checkIcons(".tab-strip", white);
    await c.open("Projeto/Análise.ipynb");
    await checkIcons(".tab-strip", purple, white);
    const active = page.locator(".tab-item.active");
    await active.locator(".tab-trigger").hover();
    assert.deepEqual(await active.evaluate(el => [
      getComputedStyle(el).backgroundColor,
      getComputedStyle(el.querySelector(".tab-trigger")).backgroundColor,
      getComputedStyle(el.querySelector(".tab-trigger")).color,
      getComputedStyle(el.querySelector(".tab-close")).color,
    ]), ["rgb(178, 91, 50)", "rgba(0, 0, 0, 0)", white, white]);
    await search.fill("Projeto");
    await checkIcons(".file-results", purple);
    await search.fill("");
    await c.open("Projeto/Fluxo.sboard");
  }
  console.log("OK · contraste na aba ativa e cores originais nas demais abas, árvore, favoritos e busca nos dois temas");
});
