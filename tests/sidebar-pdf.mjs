import assert from "node:assert/strict";
import { PDFDocument, rgb } from "pdf-lib";
import { eventually, withApp } from "./app-fixture.mjs";

await withApp(async (c) => {
  for (const folder of ["A/X", "A/Y", "B", "C"])
    await c.write(folder + "/Nota.md", "# " + folder);
  const pdf = await PDFDocument.create();
  const sheet = pdf.addPage([600, 800]);
  sheet.drawRectangle({ x: 275, y: 380, width: 50, height: 40, color: rgb(0.1, 0.4, 0.6) });
  sheet.drawText("Solaris", { x: 285, y: 395, size: 10, color: rgb(1, 1, 1) });
  await c.write("Leitura.pdf", await pdf.save());

  let page = await c.launch();
  const row = (path) => page.locator(`nav [data-path="${path}"]`);
  const order = (...expected) => eventually(async () => {
    const actual = await page.locator("nav [data-folder]").evaluateAll(
      (rows) => rows.map((el) => el.dataset.folder),
    );
    assert.deepEqual(actual, expected);
  });
  async function drag(from, to, fraction) {
    const { height } = await c.nav(to).boundingBox();
    await c.nav(from).dragTo(c.nav(to), { targetPosition: { x: 40, y: height * fraction } });
  }
  await drag("C", "A", 0.1);
  await order("C", "A", "A/X", "A/Y", "B");
  await drag("A/X", "A/Y", 0.9);
  await order("C", "A", "A/Y", "A/X", "B");
  await c.nav("A").click();
  await drag("A", "B", 0.9);
  await order("C", "B", "A");
  await c.nav("A").click();
  await order("C", "B", "A", "A/Y", "A/X");
  assert.equal(await c.read("A/X/Nota.md"), "# A/X");
  assert.equal(await c.read("C/Nota.md"), "# C");

  await c.nav("A").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Cor do ícone da pasta" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: /Destacar pasta/ }).check();
  await c.btn("Cor própria").click();
  await c.btn("Destaque Amarelo").click();
  await c.btn("Apenas guia").click();
  await c.shot("apenas-guia");
  await dialog.getByRole("button", { name: "Fechar" }).click();
  async function checkGuide() {
    await page.mouse.move(3, 3);
    assert.equal(await row("A").getAttribute("data-folder-highlight"), "guide");
    const [bg, shadow] = await row("A").evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.backgroundColor, style.boxShadow];
    });
    assert.equal(bg, "rgba(0, 0, 0, 0)");
    assert.match(shadow, /rgb\(191, 154, 36\)/);
    assert.equal(await row("A/Y/Nota.md").getAttribute("data-project-guide"), "true");
  }
  await checkGuide();
  await c.open("Leitura.pdf");
  const reader = () => page.locator(".pdf-canvas-viewer");
  const zoomIn = () => c.btn("Aumentar zoom do PDF");
  const zoom = () => page.locator(".universal-tools .zoom-readout-btn");
  await reader().locator(".page-text span").first().waitFor();
  for (let i = 0; i < 7; i++) await zoomIn().click();
  assert.equal(await zoom().innerText(), "205%");
  await reader().hover();
  await page.keyboard.down("Meta");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Meta");
  await eventually(async () => assert.equal(await zoom().innerText(), "220%"));
  for (let i = 0; i < 19; i++) await zoomIn().click();
  assert.equal(await zoom().innerText(), "500%");
  assert.ok(await zoomIn().isDisabled());
  await reader().evaluate((el) => el.scrollTo(
    (el.scrollWidth - el.clientWidth) / 2, (el.scrollHeight - el.clientHeight) / 2,
  ));
  await eventually(async () => {
    const canvas = reader().locator("canvas");
    const size = await canvas.evaluate((el) => {
      const ctx = el.getContext("2d");
      const pixel = ctx.getImageData(el.width * 0.47, el.height / 2, 1, 1).data;
      return [el.clientWidth, el.clientHeight, pixel[2], el.width * el.height];
    });
    assert.deepEqual(size.slice(0, 2), [3750, 5000]);
    assert.ok(Math.abs(size[2] - 153) <= 1);
    assert.ok(size[3] <= 20 * 1024 * 1024);
  });
  await reader().getByText("Solaris").waitFor();
  await c.shot("pdf-500");
  await c.close();
  page = await c.launch();
  await order("C", "B", "A", "A/Y", "A/X");
  await checkGuide();
  await reader().locator(".page-text span").first().waitFor();
  assert.equal(await zoom().innerText(), "500%");
  assert.ok(await reader().evaluate((el) => el.scrollLeft > 500 && el.scrollTop > 500));
  await zoom().click();
  assert.equal(await zoom().innerText(), "100%");
  await c.btn("Anotações").click();
  await c.btn("Ajustar à largura").waitFor();
  for (let i = 0; i < 13; i++) await zoomIn().click();
  assert.ok(parseInt(await zoom().innerText()) > 200);
  await zoom().click();
  assert.ok(parseInt(await zoom().innerText()) <= 100);
  await c.btn("Anotações").click();
  await drag("B", "C", 0.5);
  await c.nav("C/B/Nota.md").waitFor();
  assert.equal(await c.read("C/B/Nota.md"), "# B");
  console.log("OK · ordenar e mover pastas, guia sem fundo, PDF a 500%, reabertura e leitura dividida");
});
