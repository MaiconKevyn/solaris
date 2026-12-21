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
