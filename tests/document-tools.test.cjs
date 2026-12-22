const test = require("node:test");
const assert = require("node:assert/strict");
const { remapForMoves } = require("../desktop/links.mjs");
const { describe, layouts, tools, resolveLayout } = require("../src/documentTools.mjs");
test("Comandos e capacidades por formato e subtipo", () => {
  assert.equal(new Set(tools.map(x => x.id)).size, tools.length);
  for (const format of ["note","notebook","drawing","html","board","pdf"]) {
    assert.equal(describe(format,"a").export,true);
  }
  assert.ok(!describe("board","A.CANVAS").export);
  for (const ext of ["csv","JSON","txt"]) assert.ok(describe("attachment","a."+ext).preview);
  assert.ok(describe("attachment","a.svg").image);
  for (const kind of ["note","notebook","pdf","word","latex","board","attachment","unknown"]) {
    const descriptor = describe(kind,"a");
    for (const [id] of layouts) assert.equal(resolveLayout(id,descriptor),id);
    assert.equal(resolveLayout("bad",descriptor),descriptor.flow?"centered":"full");
  }
});
const { preview, csvPreview } = require("../src/parsePreview.mjs");
test("A prévia é inerte, preserva dados e limita trabalho", () => {
  assert.deepEqual(csvPreview('x;y\r\n"a;b";"c""d"\r\n"e\nf";=1').rows,
    [["x","y"],["a;b",'c"d'],["e\nf","=1"]]);
  assert.ok(csvPreview('a,b\n"x,y').invalid);
  assert.ok(csvPreview('a,b\n'.repeat(5000)).clipped);
  assert.equal(csvPreview(','.repeat(999)).rows[0].length,32);
  assert.ok(preview("bad.json",'{"a":',false).invalid);
  const source='{"n":9007199254740993,"payload":"<script>1</script>"}';
  assert.equal(preview("ok.json",source,false).text,source);
  assert.ok(preview("deep.json","[".repeat(500)+"1"+"]".repeat(500),false).clipped);
});

test("Preferências preservam patches de outra janela, renomeação e falha de quota", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  let stored = null, fail = false;
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{
    getItem: () => stored,
    setItem: (_,value) => { if (fail) throw Error("quota"); stored=value; },
  }});
  const a = await import("../src/viewState.js?window=a");
  const b = await import("../src/viewState.js?window=b");
  try {
    a.patchViewState("v","x/a.md",{mdZoom:1.3});
    b.patchViewState("v","x/a.md",{mdLayout:"wide"},true);
    a.flushViewState();
    assert.equal(a.getViewState("v","x/a.md").mdLayout,"wide");
    assert.equal(JSON.parse(stored).v["x/a.md"].mdZoom,1.3);
    a.patchViewState("v","x/a.md",{mdFont:"serif"});
    a.renameViewState("v", remapForMoves([{ from: "x", to: "y" }]));
    assert.equal(a.getViewState("v","y/a.md").mdFont,"serif");
    fail=true;
    assert.equal(a.patchViewState("v","y/a.md",{mdZoom:2},true),false);
    fail=false;
    assert.equal(a.getViewState("v","y/a.md").mdZoom,1.3);
    a.deleteViewState("v","y");
    assert.deepEqual(JSON.parse(stored).v,{});
  } finally {
    if (previous) Object.defineProperty(globalThis,"localStorage",previous);
    else delete globalThis.localStorage;
  }
});

test("O catálogo usa o classificador do cofre e respeita tipos confirmados", () => {
  const { inferKind } = require("../src/documentTools.mjs");
  const kinds = new Map([["sem-extensao","html"]]);
  for (const [kind, extensions] of Object.entries({
    note:["md","markdown"], board:["sboard","canvas"], drawing:["excalidraw"],
    notebook:["ipynb"], html:["htm","html"], word:["doc","docx"],
    latex:["tex"], pdf:["pdf"], attachment:["csv","json","txt","svg","xyz"],
  })) for (const ext of extensions) assert.equal(inferKind(kinds,"pasta/NOME."+ext.toUpperCase()),kind);
  assert.equal(inferKind(kinds,"sem-extensao"),"html");
  assert.ok(!describe("board","legacy.canvas").history);
});
