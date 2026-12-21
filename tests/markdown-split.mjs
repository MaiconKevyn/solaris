import assert from "node:assert/strict";
import { eventually, withApp } from "./app-fixture.mjs";

await withApp(async c => {
  const name = "Divisão.md";
  const source = "# Estudo\n\nEditor e **visualização**.";
  await c.write(name, source);
  await c.write("Outra.md", "# Outra");
  const p = await c.launch();
  await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await c.size(1440, 850);
  await c.open(name);
  const root = p.locator(".note-split");
  const editor = root.locator("textarea.editor");
  const handle = root.getByRole("separator", { name: "Redimensionar editor e visualização" });
  const split = async percent => eventually(async () => {
    const width = (await root.boundingBox()).width;
    const left = (await root.locator(".editor-pane").boundingBox()).width;
    const right = (await root.locator(".paper").boundingBox()).width;
    assert.ok(Math.abs(left + right + 6 - width) < 1);
    assert.equal(Math.round(100 * (left + 3) / width), percent);
    assert.equal(Number(await handle.getAttribute("aria-valuenow")), percent);
  });
  async function drag(percent) {
    const frame = await root.boundingBox();
    const box = await handle.boundingBox();
    const y = box.y + box.height / 2;
    await p.mouse.move(box.x + box.width / 2, y);
    await p.mouse.down();
    await p.mouse.move(frame.x + frame.width * percent / 100, y, { steps: 12 });
    await p.mouse.up();
    await split(percent);
  }
  await c.btn("Dividido").click();
  await split(50);
  await editor.focus();
  await editor.evaluate(el => el.setSelectionRange(el.value.length, el.value.length));
  await p.keyboard.insertText(" Novo.");
  await drag(76);
  await drag(23);
  await handle.dblclick();
  await split(50);
  await handle.press("ArrowLeft");
  await split(45);
  await handle.press("ArrowRight");
  await split(50);
  await c.btn("Aumentar zoom").click();
  await drag(36);
  assert.equal(await editor.inputValue(), source + " Novo.");
  assert.match(await root.locator(".paper").innerText(), /Novo\./);
  await c.shot("markdown-dividido");
  await c.btn("Ler").click();
  assert.equal(await handle.count(), 0);
  await c.btn("Editar").click();
  assert.equal(await handle.count(), 0);
  await c.btn("Dividido").click();
  await split(36);
  await c.size(780, 590);
  await split(36);
  await c.size(1440, 850);
  await split(36);
  await c.open("Outra.md");
  await c.btn("Dividido").click();
  await split(50);
  await c.close();
  const reopened = await c.launch();
  await c.open(name);
  const restored = reopened.locator(".note-split .pane-divider");
  await restored.waitFor();
  assert.equal(await restored.getAttribute("aria-valuenow"), "36");
  assert.equal(await c.read(name), source + " Novo.");
  assert.equal(await c.read("Outra.md"), "# Outra");
  console.log("OK · Markdown, arraste com zoom, teclado, 50/50, edição, modos e restauração por nota");
});

await withApp(async c => {
  const file = "Passeios.sboard";
  const card = name => `[${name}](<https://guia.local/passeio> "solaris-card")`;
  const text = [
    "# Viagem",
    card("Santiago") + "\n" + card("Casablanca"),
    "- Veja a " + card("distância") + " antes de reservar.",
    ...Array.from({ length: 12 }, (_, i) => `## Dia ${i + 1}\n\n${card("Passeio " + (i + 1))}`),
    "Fim do roteiro",
  ].join("\n\n");
  await c.write(file, JSON.stringify({ layout: "canvas", edges: [], nodes: [
    { type: "markdown", id: "trip", title: "Chile", x: 50, y: 105, width: 1040, height: 455, text: "Roteiro" },
  ] }));
  const p = await c.launch();
  await c.size(1480, 840);
  const box = p.locator(".board-box");
  const preview = box.locator(".box-md-preview");
  const editor = box.locator(".markdown-source textarea");
  const divider = box.locator(".pane-divider");
  const scroll = locator => locator.evaluate(el => el.scrollTop);
  const canvas = p.locator(".board-viewport");
  const readable = async () => eventually(async () => {
    const { heading, width, height, overflow } = await preview.evaluate(el => ({
      heading: el.querySelector("h1").getBoundingClientRect().height,
      width: el.clientWidth, height: el.clientHeight,
      overflow: [el.scrollWidth, el.scrollHeight],
    }));
    assert.ok(heading >= 20);
    assert.equal(overflow[0], width);
    assert.ok(overflow[1] > height * 2);
  });
  await preview.click();
  await c.btn("Dividido").click();
  await editor.press("Meta+a");
  await p.keyboard.insertText(text);
  await readable();
  assert.equal(await preview.locator(".link-card[data-inline]").count(), 1);
  assert.equal(await preview.locator(".link-card[data-inline] strong").innerText(), "distância");
  const first = await preview.locator(".link-card").first().boundingBox();
  assert.ok(first.height > 80 && first.width > (await preview.boundingBox()).width * .8);
  const top = await scroll(canvas);
  const sourceTop = await scroll(editor);
  await preview.hover();
  await p.mouse.wheel(0, 520);
  await eventually(async () => assert.ok(await scroll(preview) >= 500));
  assert.equal(await scroll(canvas), top);
  assert.equal(await scroll(editor), sourceTop);
  await editor.press("Meta+ArrowDown");
  await p.keyboard.insertText("!");
  await preview.getByText("Fim do roteiro!").waitFor();
  assert.ok(await scroll(preview) >= 500);
  await divider.press("ArrowRight");
  await readable();
  await p.locator(".canvas-format .markdown-size select").selectOption("125");
  await readable();
  assert.equal(await preview.locator(".prose").evaluate(el => Number(getComputedStyle(el).zoom)), 1.25);
  await preview.hover();
  await p.mouse.wheel(0, 10000);
  await eventually(async () => assert.ok(await preview.evaluate(el =>
    el.scrollHeight - el.scrollTop - el.clientHeight < 2)));
  assert.equal(await scroll(canvas), top);
  await editor.press("Escape");
  await divider.waitFor({ state: "detached" });
  await eventually(async () => assert.ok(await preview.evaluate(el => el.scrollHeight <= el.clientHeight)));
  await c.btn("Dividido").click();
  await readable();
  await c.close();
  const reopened = await c.launch();
  const restored = reopened.locator(".markdown-panes.mode-split .box-md-preview");
  await restored.waitFor();
  assert.ok(await restored.evaluate(el => el.scrollHeight > el.clientHeight));
  assert.equal(await reopened.locator(".markdown-source textarea").inputValue(), text + "!");
  console.log("OK · Split no board com cartões, leitura, rolagem independente, zoom, edição e reabertura.");
});
