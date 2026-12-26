import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { eventually, withApp } from "./app-fixture.mjs";

await withApp(async c => {
  const file = "Roteiro.md";
  const part = label => [
    "## " + label, "- [ ] Tarefa " + label,
    ...Array.from({ length: 20 }, (_, i) => `${label} trecho ${i + 1}`),
    "Fim" + label,
  ].join("\n\n");
  const sections = ["Centro", "Praia", "Vale"].map(part).join("\n\n");
  const initial = "# Chile\n\n" + sections + "\n\nDepois";
  await c.write(file, initial);
  await c.write("Outra.md", "# Outra\n\nNada aqui.");
  async function launch() {
    const page = await c.launch();
    // Keep physical mouse moves on the Mac out of Playwright's drag gestures.
    await c.app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.webContents.setBackgroundThrottling(false);
      win.hide();
    });
    return page;
  }
  let p = await launch();
  await p.emulateMedia({ colorScheme: "dark" });
  await c.size(1470, 890);
  await c.open(file);
  const mode = async label => c.btn(label).click();
  const editor = () => p.locator("textarea.editor");
  const row = () => p.locator(".note-columns").first();
  const cells = () => row().locator(".note-column-scroll");
  const divider = () => row().locator(".note-column-rule").first();
  const offsets = () => cells().evaluateAll(list => list.map(el => el.scrollTop));
  const outer = () => p.locator(".paper").evaluate(el => el.scrollTop);
  const value = el => el.getAttribute("aria-valuenow").then(Number);
  const assertValue = (el, n) => eventually(async () => assert.equal(await value(el), n));
  const drag = async (el, dx, dy, cancel = false) => {
    const r = await el.boundingBox();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    assert.ok(await el.evaluate((el, pt) => document.elementFromPoint(...pt) === el, [x,y]));
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 8 });
    if (cancel) await p.keyboard.press("Escape");
    await p.mouse.up();
  };
  await mode("Editar");
  await editor().evaluate(el => {
    el.focus();
    el.setSelectionRange(el.value.indexOf("## Centro"), el.value.indexOf("\n\nDepois"));
  });
  await c.btn("Inserir 3 colunas").click();
  await eventually(async () => assert.equal(await cells().count(), 3));
  const created = await editor().inputValue();
  assert.match(created, /<!-- solaris:columns 34 33 33 id=/);
  await editor().press("Meta+z");
  await eventually(async () => assert.equal(await editor().inputValue(), initial));
  await editor().press("Meta+Shift+z");
  await eventually(async () => assert.equal(await editor().inputValue(), created));
  await mode("Ler");
  await c.btn("Amplo").click();
  await eventually(async () => assert.equal(await cells().count(), 3));
  assert.equal(await p.locator(".paper").getByText(/solaris:column/).count(), 0);
  const frame = () => row().locator(".note-column-frame");
  const height = () => row().locator(".note-column-height");
  const width = () => row().locator(".note-column-width");
  const w = (await frame().boundingBox()).width;
  await drag(divider(), w * .06, 0, true);
  await assertValue(divider(), 34);
  await drag(divider(), w * .06, 0);
  await assertValue(divider(), 40);
  await drag(height(), 0, 70);
  await assertValue(height(), 390);
  await drag(width(), -w * .1, 0);
  await assertValue(width(), 90);
  await c.btn("Desfazer ajuste de colunas").click();
  await assertValue(width(), 100);
  await drag(width(), -w * .1, 0);
  await assertValue(width(), 90);
  await height().press("ArrowUp");
  await assertValue(height(), 380);
  await c.btn("Aumentar zoom").click();
  const zoom = (await cells().first().boundingBox()).height / 380;
  assert.ok(zoom > 1);
  await drag(height(), 0, 30 * zoom);
  await assertValue(height(), 410);
  await c.btn("Redefinir zoom").click();
  await assertValue(height(), 410);
  assert.equal(await cells().nth(0).evaluate(el => el.clientHeight), 410);

  await cells().nth(1).getByRole("checkbox").click();
  await eventually(async () => assert.match(await c.read(file), /- \[x\] Tarefa Praia/));
  const content = await c.read(file);
  assert.match(content, /40 27 33 w=90 h=410/);
  assert.match(content, /- \[ \] Tarefa Centro/);
  const parentTop = await outer();
  for (let i = 0; i < 3; i++) {
    const r = await cells().nth(i).boundingBox();
    const before = await offsets();
    await p.mouse.move(r.x + r.width/2, r.y + r.height/2);
    await p.mouse.wheel(0, 100 + 40 * i);
    await eventually(async () => assert.ok((await offsets())[i] > before[i]));
    await p.waitForTimeout(320);
    const after = await offsets();
    assert.deepEqual(after.filter((_,j) => i !== j), before.filter((_,j) => i !== j));
    assert.equal(await outer(), parentTop);
  }
  await c.shot("colunas-tripla");
  await cells().last().evaluate(el => { el.scrollTop = el.scrollHeight; });
  await p.mouse.wheel(0, 900);
  await p.waitForTimeout(350);
  assert.equal(await outer(), parentTop);
  await cells().last().evaluate(el => { el.scrollTop = 180; });
  const saved = await offsets();
  await c.btn("Mostrar ajustes de colunas").click();
  assert.equal(await divider().count(), 0);
  assert.deepEqual(await offsets(), saved);
  await c.btn("Mostrar ajustes de colunas").click();
  await c.open("Outra.md");
  assert.equal(await row().count(), 0);
  await c.close();
  p = await launch();
  await c.size(1470, 890);
  await c.open(file);
  await mode("Ler");
  await assertValue(divider(), 40);
  await assertValue(height(), 410);
  await assertValue(width(), 90);
  await eventually(async () => assert.deepEqual(await offsets(), saved));
  assert.equal(await c.read(file), content);
  await divider().dblclick();
  await assertValue(divider(), 34);
  await width().dblclick();
  await assertValue(width(), 100);
  await height().dblclick();
  await assertValue(height(), 320);
  await row().getByRole("button", {name:"2 colunas"}).click();
  await eventually(async () => assert.equal(await cells().count(), 2));
  assert.match(await cells().nth(1).innerText(), /FimPraia[\s\S]+FimVale/);
  await c.shot("colunas-dupla");
  await mode("Dividido");
  await divider().press("ArrowRight");
  await assertValue(divider(), 51);
  await editor().press("Meta+z");
  await assertValue(divider(), 50);
  await c.size(785, 710);
  await eventually(async () => {
    const a = await cells().first().boundingBox(), b = await cells().last().boundingBox();
    assert.ok(b.y > a.y + a.height - 1 && Math.abs(b.x - a.x) < 1);
  });
  await c.size(1470, 890);
  await mode("Ler");
  for (const format of ["html", "pdf"]) {
    const stem = "Completo-" + format;
    await c.btn("Exportar").click();
    await p.getByLabel("Formato de exportação").selectOption(format);
    await p.locator("dialog input").first().fill(stem);
    await p.locator("dialog .primary").click();
    const out = stem + "." + format;
    await c.nav(out).waitFor({timeout:30000});
    const result = format === "html" ? await c.read(out) :
      execFileSync("pdftotext", [path.join(c.root, out), "-"], {encoding:"utf8"});
    for (const label of ["FimCentro","FimPraia","FimVale","Depois"]) assert.ok(result.includes(label), label);
    assert.doesNotMatch(result, /solaris:column|note-column-tools|<button/);
    if (format === "html") assert.match(result, /class="export-note-columns"/);
    await c.open(file);
  }
  await row().getByRole("button", {name:"1 coluna"}).click();
  await eventually(async () => assert.equal(await c.read(file), initial.replace("[ ] Tarefa Praia","[x] Tarefa Praia")));
  await c.open("Outra.md");
  await mode("Editar");
  await editor().fill("# Outra\n\n/colunas");
  await editor().press("Enter");
  await eventually(async () => assert.equal(await cells().count(), 2));
  await editor().pressSequentially("Esquerda");
  await cells().last().getByRole("button", {name:"Escrever nesta coluna"}).click();
  await p.keyboard.insertText("Direita");
  await eventually(async () => {
    assert.equal(await cells().first().innerText(), "Esquerda");
    assert.equal(await cells().last().innerText(), "Direita");
  });
  await editor().press("Meta+ArrowDown");
  await p.keyboard.insertText("\n\n/colunas");
  await editor().press("Shift+Enter");
  await eventually(async () => assert.equal(await p.locator(".note-column-scroll").count(), 5));
  console.log("OK · Colunas Markdown, edição, rolagem isolada, dimensões, tarefas, restauração, layout estreito e HTML/PDF.");
});
