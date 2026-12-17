import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { PDFDocument } from "pdf-lib";
import { withApp, eventually } from "./app-fixture.mjs";
import { layouts } from "../src/documentTools.mjs";

await withApp(async c => {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Solaris");
  const samples = {
    "A.md": "# Solaris",
    "B.ipynb": JSON.stringify({nbformat:4,nbformat_minor:5,metadata:{},
      cells:[{id:"a",cell_type:"markdown",metadata:{},source:"# Solaris"}]}),
    "C.pdf": await pdf.save(),
    "D.html": "<p>Solaris</p>",
    "E.tex": "\\documentclass{article}\\begin{document}Solaris\\end{document}",
    "F.excalidraw": JSON.stringify({type:"excalidraw",version:2,elements:[],files:{},appState:{}}),
    "G.canvas": '{"nodes":[],"edges":[]}',
    "H.csv": 'a,b\n"<script>1</script>",=2',
    "I.json": '{"n":9007199254740993}',
    "J.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="90"><circle r="30"/></svg>',
    "K.txt": "Solaris",
    "L.xyz": "unsupported",
  };
  for (const layout of ["canvas","pages","grid"]) samples[layout+".sboard"] =
    JSON.stringify({layout,nodes:[{id:"a",type:"markdown",text:"Solaris",x:40,y:40,width:300,height:250}],edges:[]});
  for (const [name,data] of Object.entries(samples)) await c.write(name,data);
  const names = Object.keys(samples);
  for (const ext of ["doc","docx"]) {
    execFileSync("textutil",["-convert",ext,c.root+"/K.txt"]);
    names.push("K."+ext);
  }
  await c.write("large.csv","a,b\n".repeat(80000));
  await c.write("bad.json","{");
  const p = await c.launch();
  const bar = p.locator(".universal-tools");
  const plus = bar.locator('[data-command="zoom-in"]');
  const reset = bar.locator('[data-command="reset"]');
  const pointer = bar.locator('[data-command="laser"]');
  const full = bar.locator('[data-command="fullscreen"]');
  const open = async name => {
    if (!(await c.nav(name).isVisible())) await c.btn("Alternar barra lateral").click();
    await c.open(name);
    await plus.waitFor();
    await pointer.waitFor();
    if (name.endsWith("excalidraw")) await p.locator("canvas.interactive").first().waitFor();
  };
  const positions = new Map();
  const check = async (width, name) => {
    const result = await bar.evaluate(el => [...el.querySelectorAll("button")].map(b => {
      const {x,y,width,height} = b.getBoundingClientRect();
      return { name:b.ariaLabel, x, y, width, height,
        reachable:b.contains(document.elementFromPoint(x+width/2,y+height/2)), command:b.dataset.command };
    }));
    for (const b of result) {
      assert.ok(b.name && b.reachable && b.width>=32 && b.height>=32, JSON.stringify({name,width,b}));
    }
    const coords = result.filter(b => b.command).map(b=>[b.x,b.y]);
    assert.equal(coords.length,5);
    if (!positions.has(width)) positions.set(width,coords);
    const base = positions.get(width);
    assert.ok(coords.every(([x,y],i)=>Math.abs(x-base[i][0])<=2 && Math.abs(y-base[i][1])<=2),
      JSON.stringify({width,name,coords,base}));
  };
  for (const [w,h] of [[1280,840],[780,540],[1024,768],[1440,900],[1920,1080]]) {
    await c.size(w,h);
    for (const name of names) {
      console.log(w,name);
      await open(name);
      await check(w,name);
      if (w===780 && name==="C.pdf") {
        await c.shot("compact-pdf");
        const reader = await p.locator(".pdf-canvas-viewer").boundingBox();
        assert.ok(reader.height>=360,JSON.stringify(reader));
        await c.btn("Estilo da anotação").click();
        await c.btn("Fino").waitFor();
        await p.keyboard.press("Escape");
        await c.btn("Mais opções").click();
        await c.btn("Mostrar arquivo no Finder").waitFor();
        await p.keyboard.press("Escape");
      }
      if (w!==1280) continue;
      if (name==="C.pdf") { await c.btn("Editar PDF").click(); await check(w,name); }
      for (const [,label] of layouts) {
        await bar.getByRole("button",{name:label,exact:true}).click();
        assert.equal(await c.btn(label).getAttribute("aria-pressed"),"true");
        if (process.env.SOLARIS_FULL_QA) {
          await full.click();
          await p.locator('[data-full="true"]').waitFor();
          await p.keyboard.press("Escape");
          await p.locator('[data-full="false"]').waitFor();
          assert.equal(await c.btn(label).getAttribute("aria-pressed"),"true");
        }
      }
      const before = await reset.innerText();
      await plus.click();
      await eventually(async()=>assert.notEqual(await reset.innerText(),before));
      await reset.click();
      await eventually(async()=>assert.equal(await reset.innerText(),"100%"));
      await pointer.click();
      const canvas = p.locator("canvas.board-laser-overlay.active");
      await canvas.waitFor();
      const rect = await canvas.boundingBox();
      await p.mouse.move(rect.x+20,rect.y+25);
      await p.mouse.down();
      await p.mouse.move(rect.x+120,rect.y+100,{steps:4});
      await p.mouse.up();
      await p.keyboard.press("s");
      await p.locator(".nb-spot").waitFor();
      await p.keyboard.press("Escape");
      await canvas.waitFor({state:"detached"});
      await p.keyboard.press("l");
      await canvas.waitFor();
      await p.keyboard.press("Escape");
      await canvas.waitFor({state:"detached"});
      if (name === "K.docx" || name === "K.doc") {
        await p.frameLocator(".word-iframe").getByText("Solaris").first().click();
        await p.keyboard.press("l");
        await canvas.waitFor();
        await p.keyboard.press("l");
        await canvas.waitFor({ state: "detached" });
      }
      if (name==="H.csv") assert.equal(await p.locator(".text-preview td").last().innerText(),"=2");
      if (name==="I.json") assert.equal(await p.locator(".text-preview pre").innerText(),samples[name]);
    }
  }
  await c.size(1280,840);
  await open("large.csv");
  await p.getByText(/Prévia limitada/).waitFor();
  assert.equal(await p.locator(".text-preview tr").count(),200);
  await open("bad.json");
  await p.getByText(/Verifique o formato/).waitFor();
  await open("A.md");
  await c.btn("Formato da página").click();
  await c.btn("Arejado").click();
  await c.shot("style");
  await p.keyboard.press("Escape");
  await open("B.ipynb");
  await open("A.md");
  await p.locator('[data-spacing="relaxed"]').waitFor();
  await full.click();
  await p.locator('[data-full="true"]').waitFor();
  assert.equal(await c.nav("A.md").isVisible(),false);
  await pointer.click();
  await p.keyboard.press("Escape");
  assert.equal(await full.getAttribute("aria-pressed"),"true");
  await p.keyboard.press("Escape");
  await p.locator('[data-full="false"]').waitFor();
  for (const name of ["A.md","B.ipynb","D.html","G.canvas","I.json","H.csv","E.tex","L.xyz"])
    assert.equal(await c.read(name),samples[name]);
  for (const [name,mode,reader,field] of [
    ["A.md", "Editar", "Ler", "Editor Markdown"],
    ["D.html", "Código", "Visualizar", "Editor HTML"],
  ]) {
    await open(name);
    await c.btn(mode).click();
    const editor = p.getByRole("textbox", { name: field, exact: true });
    await editor.click();
    await p.keyboard.press("Meta+ArrowDown");
    await p.keyboard.press("l");
    await p.keyboard.press("Enter");
    await p.keyboard.press("l");
    assert.equal(await editor.inputValue(), samples[name] + "l\nl");
    assert.equal(await pointer.getAttribute("aria-pressed"), "false");
    await reset.focus();
    await p.keyboard.press("l");
    assert.equal(await pointer.getAttribute("aria-pressed"), "true");
    await p.keyboard.press("l");
    assert.equal(await pointer.getAttribute("aria-pressed"), "false");
    await c.btn(reader).click();
    for (const pressed of ["true", "false"]) {
      await p.keyboard.press("l");
      assert.equal(await pointer.getAttribute("aria-pressed"), pressed);
    }
  }
  if (process.env.SOLARIS_FULL_QA) {
    for (let cycle=0;cycle<100;cycle++) {
      for (const name of ["A.md","B.ipynb","C.pdf","D.html","K.docx","E.tex","F.excalidraw","grid.sboard","H.csv","I.json"]) {
        await open(name);
        assert.equal(await pointer.getAttribute("aria-pressed"),"false");
        assert.equal(await bar.locator(".zoom-group").count(),1);
        assert.equal(await bar.getByRole("button",{name:"Largura total",exact:true}).getAttribute("aria-pressed"),"true");
      }
      if (cycle%10===9) console.log("cycles",cycle+1);
    }
  }
  console.log("OK · 17 amostras × 5 tamanhos, controles, laser, escalas, imersão e integridade");
});
