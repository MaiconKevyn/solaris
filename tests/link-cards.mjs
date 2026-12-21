import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

function paste(target, value) {
  return target.evaluate((element, text) => {
    document.activeElement.blur();
    element.focus();
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, value);
}

await withApp(async c => {
  const note = "Pesquisa.md", board = "Coleção.sboard";
  const live = process.env.SOLARIS_LIVE_CARD;
  const url = live ? "https://github.com/" : "https://example.local/guia?x=1&y=2#inicio";
  await c.write(note, "# Referências\n\n");
  await c.write("Outra.md", "");
  await c.write(board, JSON.stringify({ layout: "canvas", nodes: [], edges: [] }));
  const p = await c.launch();
  await c.open(note);
  await c.btn("Dividido").click();
  const editor = p.locator("textarea.editor");
  const create = c.btn("Criar cartão");
  const card = p.locator(".prose .link-card");
  const checkCard = async () => {
    await card.waitFor();
    assert.equal(await card.getAttribute("href"), url);
    if (live) {
      assert.match(await card.locator("strong").innerText(), /GitHub/i);
      await eventually(async () => assert.ok(await card.locator("img").evaluate(img => img.naturalWidth > 0, null, { timeout: 500 })));
    } else {
      assert.equal(await card.locator("strong").innerText(), "example.local");
      assert.equal(await card.locator("img").count(), 0);
    }
  };
  await editor.press("Meta+ArrowDown");
  await paste(editor, url);
  await create.waitFor();
  assert.equal(await editor.inputValue(), "# Referências\n\n" + url);
  await c.shot("colar");
  await editor.press("Escape");
  assert.equal(await create.count(), 0);
  await editor.press("Meta+z");
  assert.equal(await editor.inputValue(), "# Referências\n\n");
  await paste(editor, url);
  await create.click();
  await checkCard();
  await c.shot("cartao");
  assert.match(await editor.inputValue(), /"solaris-card"/);
  await editor.press("Meta+z");
  assert.equal(await editor.inputValue(), "# Referências\n\n" + url);
  await editor.press("Meta+Shift+z");
  await checkCard();
  await c.open(board);
  assert.match(await c.read(note), /"solaris-card"/);
  await p.locator(".board-viewport").waitFor();
  await paste(p.locator("body"), url);
  await create.waitFor();
  await c.shot("colar-quadro");
  await create.click();
  await checkCard();
  await c.shot("quadro");
  await p.keyboard.press("Meta+z");
  await card.waitFor({ state: "detached" });
  await p.keyboard.press("Meta+Shift+z");
  await checkCard();
  await c.open(note);
  const saved = JSON.parse(await c.read(board)).nodes;
  assert.equal(saved.length, 1);
  assert.match(saved[0].text, /"solaris-card"/);
  await checkCard();
  await c.open(board);
  await checkCard();
  if (live) {
    await paste(p.locator("body"), "https://youtu.be/M7lc1UVf-VE?t=10");
    await p.locator(".youtube-player").waitFor();
    await create.click();
    const video = p.locator('.board-box.selected .link-card');
    await video.locator("img").waitFor();
    assert.match(await video.locator("strong").innerText(), /YouTube Developers/i);
    assert.match(await video.getAttribute("href"), /M7lc1UVf-VE&t=10$/);
    assert.equal(await p.locator(".canvas-format .markdown-size select").inputValue(), "100");
    await c.shot("video-card");
  }

  await c.open("Outra.md");
  await c.btn("Editar").click();
  await c.btn("Inserir link").click();
  const dialog = p.locator("dialog.note-link");
  await dialog.locator("input").first().fill("https://example.local/docs");
  await dialog.locator("input").last().fill("Manual [2026] & guia");
  await create.click();
  await p.locator(".editor-pane > .link-card").waitFor();
  await c.btn("Ler").click();
  assert.equal(await card.locator("strong").innerText(), "Manual [2026] & guia");
  assert.equal(await card.getAttribute("href"), "https://example.local/docs");
  console.log("OK · Cartões, link simples, desfazer, refazer e reabertura de nota e quadro.");
});

await withApp(async c => {
  const note = "Favoritos.md";
  const address = process.env.SOLARIS_LIVE_CARD ? "https://github.com/" : "https://guia.local/abc";
  const named = `[Leia o guia](<${address}>)`;
  const source = [
    "# Favoritos", "", "", "", "🔖 Veja " + named + " ou " + named + ".",
    "", address, "", "Outros recursos", "", "- [Documentação][docs]",
    "", "[docs]: https://example.local/api", "", "`https://code.local` e [[Outra]]",
    "", "~~~", address, "~~~",
  ].join("\n");
  await c.write(note, source);
  await c.write("Outra.md", "https://guia.local/inicio");
  const p = await c.launch();
  await c.open(note);
  await c.btn("Ler").click();
  const card = p.locator(".paper .link-card");
  const undo = c.btn("Desfazer cartão");
  const actions = p.locator(".paper .create-card");
  await actions.first().waitFor();
  assert.equal(await actions.count(), 4);
  await c.shot("existentes");
  await c.btn("Criar cartão de Leia o guia").nth(1).click();
  await undo.waitFor();
  assert.equal(await card.locator("strong").innerText(), "Leia o guia");
  assert.equal(await p.locator(".convertible-link a").first().innerText(), "Leia o guia");
  await undo.click();
  await card.waitFor({ state: "detached" });
  await c.btn("Dividido").click();
  const editor = p.locator("textarea.editor");
  assert.equal(await editor.inputValue(), source);
  await c.btn("Criar cartão de Documentação").click();
  await card.waitFor();
  assert.equal(await editor.inputValue(), source.replace("[Documentação][docs]",
    '[Documentação](<https://example.local/api> "solaris-card")'));
  await editor.press("Meta+z");
  assert.equal(await editor.inputValue(), source);
  await c.btn("Editar").click();
  const second = source.lastIndexOf(named);
  await editor.evaluate(async (el, pos) => {
    // The mode switch restores the previous caret on its first frame.
    await new Promise(resolve => requestAnimationFrame(resolve));
    el.focus();
    el.setSelectionRange(pos, pos);
  }, second + 2);
  await editor.press("ArrowRight");
  await c.btn("Criar cartão").click();
  const changed = source.slice(0, second) + `[Leia o guia](<${address}> "solaris-card")` + source.slice(second + named.length);
  await eventually(async () => assert.equal(await editor.inputValue(), changed));
  await c.open("Outra.md");
  assert.equal(await c.read(note), changed);
  await c.open(note);
  await c.btn("Ler").click();
  await card.waitFor();
  await p.locator(".note-media .create-card").click();
  await card.nth(1).waitFor();
  if (process.env.SOLARIS_LIVE_CARD) {
    await card.nth(1).locator("img").waitFor();
    assert.match(await card.nth(1).locator("strong").innerText(), /GitHub/i);
  }
  await c.shot("convertidos");
  await c.open("Outra.md");
  const saved = await c.read(note);
  assert.equal(saved.match(/"solaris-card"/g).length, 2);
  assert.ok(saved.endsWith("~~~\n" + address + "\n~~~"));
  await c.btn("Editar").click();
  const position = await editor.evaluate(el => {
    const style = getComputedStyle(el);
    return { x: parseFloat(style.paddingLeft) + 35, y: parseFloat(style.paddingTop) + 8 };
  });
  await editor.click({ position });
  await c.btn("Criar cartão").click();
  await eventually(async () => assert.equal(await editor.inputValue(),
    '[guia.local](<https://guia.local/inicio> "solaris-card")'));
  await editor.press("Meta+z");
  assert.equal(await editor.inputValue(), "https://guia.local/inicio");
  console.log("OK · Links existentes, ocorrências repetidas, referências, código, três modos e desfazer.");
});

await withApp(async c => {
  const note = "Destinos.md", board = "Viagem.sboard";
  const card = '[Ilha](<https://guia.invalid/ilha> "solaris-card")';
  const text = ["# Chile", card, "Voltar para " + card, "[Fonte](https://guia.invalid/ref)",
    '[![](foto.png)Parque](<https://guia.invalid/parque> "solaris-card")'].join("\n\n");
  const { readFile } = await import("node:fs/promises");
  await c.write("foto.png", await readFile("build/icon.png"));
  await c.write(note, text);
  await c.write(board, JSON.stringify({ layout: "canvas", edges: [], nodes: [
    { id: "travel", type: "markdown", title: "Chile", text, x: 45, y: 100, width: 1060, height: 560 },
  ] }));
  const p = await c.launch();
  await c.size(1520, 890);
  // Use the real Electron image decoder and thumbnail directory with a
  // deterministic website. The first image is stale, the second works.
  await c.app.evaluate(({ nativeImage }, path) => {
    const https = process.getBuiltinModule("node:https");
    const { Readable } = process.getBuiltinModule("node:stream");
    const original = https.get;
    const photo = nativeImage.createFromPath(path).resize({ width: 350 }).toJPEG(90);
    globalThis.requests = [];
    https.get = (url, options, callback) => {
      if (url.hostname !== "guia.invalid") return original(url, options, callback);
      globalThis.requests.push(url.pathname);
      const page = '<meta property="og:image" content="/old.jpg"><meta name="twitter:image" content="/new.jpg">';
      const response = Readable.from([url.pathname === "/ilha" ? Buffer.from(page) : photo]);
      response.headers = { "content-type": url.pathname === "/ilha" ? "text/html" : "image/jpeg" };
      response.statusCode = url.pathname === "/old.jpg" ? 404 : 200;
      queueMicrotask(() => callback(response));
      return response;
    };
  }, c.root + "/foto.png");
  const requests = () => c.app.evaluate(() => globalThis.requests);
  await c.open(board);
  const preview = p.locator(".box-md-preview");
  await preview.locator("h1").click();
  await c.btn("Dividido").click();
  await preview.locator("img[data-local-image]").waitFor();
  const photos = preview.locator('a[href$="/ilha"] img');
  assert.equal(await photos.count(), 0);
  assert.deepEqual(await requests(), []);
  await c.btn("Buscar fotos").click();
  await eventually(async () => assert.deepEqual(await photos.evaluateAll(els =>
    els.map(el => el.naturalWidth)), [350, 350]));
  assert.deepEqual(await requests(), ["/ilha", "/old.jpg", "/new.jpg"]);
  await preview.locator(".editable-card").first().hover();
  await c.btn("Editar cartão").first().click();
  await p.locator(".card-dialog .card-photo img").waitFor();
  await c.btn("Buscar foto do site").click();
  await c.btn("Cancelar").click();
  assert.equal((await requests()).length, 6);
  await c.open(note);
  await c.btn("Ler").click();
  await p.locator('.paper a[href$="/ilha"] img').nth(1).waitFor();
  await c.btn("Buscar fotos").click();
  await eventually(async () => assert.ok(await c.btn("Buscar fotos").isEnabled()));
  assert.equal((await requests()).length, 6);
  await c.close();
  assert.equal(JSON.parse(await c.read(board)).nodes[0].text, text);
  assert.equal(await c.read(note), text);
  const reopened = await c.launch();
  await c.open(board);
  await reopened.locator('.box-md-preview a[href$="/ilha"] img').nth(1).waitFor();
  console.log("OK · Fotos do site, alternativa, cache, atualização e fotos locais preservadas no board e na nota.");
});
