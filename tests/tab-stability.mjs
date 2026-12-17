import assert from "node:assert/strict";
import { withApp, evidence } from "./app-fixture.mjs";
import { newNotebook } from "../desktop/notebook.mjs";

await withApp(async c => {
  const board = "Seam Data.sboard", note = "Fontes por cena.md";
  const notebook = "01_trimark.ipynb", html = "07_catalogo.html";
  await c.write(board, JSON.stringify({layout:"canvas", nodes:[], edges:[]}));
  await c.write(note, "# Fontes por cena");
  await c.write(notebook, JSON.stringify(newNotebook()));
  await c.write(html, "<h1>Catálogo</h1>");
  const p = await c.launch();
  await c.size(1580, 800);
  await p.evaluate(() => {
    localStorage.setItem("solaris:sidebar-width", "560");
    localStorage.setItem("appearance", JSON.stringify({theme:"dark", preset:"obsidian", accent:"#9b7bff"}));
  });
  await p.reload();
  await p.locator(".create-menu-button:enabled").waitFor();
  for (const name of [board, notebook, html, note]) await c.open(name);
  const tab = name => p.locator(`.tab-trigger[title="${name}"]`);
  const geometry = () => p.locator(".titlebar").evaluate(bar => {
    const box = el => {
      const {x,y,width,height} = el.getBoundingClientRect();
      return [x,y,width,height];
    };
    const brand = bar.querySelector(".chrome-left");
    return {
      logo:box(brand.querySelector("svg")), font:getComputedStyle(brand).font,
      controls:[...bar.querySelectorAll(".chrome-left,.history-nav,.tab-strip")].map(box),
      tabs:[...bar.querySelectorAll(".tab-item")].map(el => [el.querySelector(".tab-trigger").title,...box(el)]),
    };
  });
  async function select(name, expected) {
    await tab(name).click();
    await p.locator(`.tab-item.active .tab-trigger[title="${name}"]`).waitFor();
    await p.waitForFunction(() => !document.querySelector(".create-menu-button:disabled"));
    if (name === board) {
      const inFrame = await tab(name).evaluate(el => el.parentElement.dataset.side === document.querySelector(".editor-deck").dataset.side && !!el.parentElement.dataset.side);
      await (inFrame ? p.frameLocator(".editor-frame") : p).locator(".board-viewport").waitFor();
    }
    assert.deepEqual(await geometry(), expected);
  }
  async function shot(label) {
    if (!evidence) return;
    await p.mouse.move(1,1);
    await p.screenshot({path:evidence+"/"+label+".png",clip:{x:0,y:0,width:await p.evaluate(()=>innerWidth),height:188},scale:"css"});
  }
  const initial = await geometry();
  assert.equal(initial.controls[0][2],560);
  await shot("nota");
  await select(board, initial);
  await shot("canvas");
  for (const name of [html, notebook, note, board, note]) await select(name, initial);
  await c.btn("Alternar barra lateral").click();
  const folded = await geometry();
  await select(board, folded);
  await select(note, folded);
  await c.btn("Alternar barra lateral").click();
  await tab(html).click({button:"right"});
  await p.getByRole("menuitem",{name:"Dividir à direita"}).click();
  await p.frameLocator(".editor-frame").locator(".html-iframe").waitFor();
  const split = await geometry();
  assert.deepEqual(split.tabs.map(t=>t[0]), initial.tabs.map(t=>t[0]));
  assert.deepEqual(split.logo,initial.logo);
  for (const name of [note, board, html, notebook, board, note, notebook, html, board]) {
    await select(name,split);
  }
  await shot("split");
  await c.size(780,600);
  const narrow = await geometry();
  await select(note, narrow);
  await select(board, narrow);
  await shot("compacto");
  assert.equal(await p.frameLocator(".editor-frame").locator(".titlebar").count(), 0);
  await c.size(1580,800);
  await c.btn("Unir painéis").click();
  await p.locator(".editor-frame").waitFor({state:"detached"});
  assert.deepEqual(await geometry(), initial);
  console.log("OK · marca e abas estáveis com lateral larga, recolhida, dois painéis e após unir");
});
