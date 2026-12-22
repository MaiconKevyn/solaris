import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { eventually, withApp } from "./app-fixture.mjs";

await withApp(async c => {
  const pdf = await PDFDocument.create();
  for (let i = 1; i <= 8; i++) pdf.addPage([600, 800]).drawText("Solaris " + i);
  await c.write("Artigo.pdf", await pdf.save());
  await c.write("Nota.md", "# Solaris");
  const p = await c.launch();
  await c.size(1600, 900);
  await c.open("Artigo.pdf");
  const reader = p.locator(".pdf-canvas-viewer");
  const zoom = c.btn("Redefinir zoom");
  const full = c.btn("Largura total");
  const fittedWidth = () => eventually(async () => {
    const { width, available, overflow } = await reader.evaluate(el => {
      const style = getComputedStyle(el);
      return {
        width: el.querySelector(".pdf-page-shell").offsetWidth,
        available: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        overflow: el.scrollWidth - el.clientWidth,
      };
    });
    assert.ok(Math.abs(width - available) <= 1, JSON.stringify({ width, available }));
    assert.equal(overflow, 0);
    assert.equal(await zoom.innerText(), Math.round(width / 750 * 100) + "%");
    return width;
  });

  await reader.locator(".page-text span").first().waitFor();
  assert.equal(await zoom.innerText(), "100%");
  assert.equal(await full.getAttribute("aria-pressed"), "true");
  await full.click();
  const large = await fittedWidth();
  assert.ok(large > 750);
  assert.equal(await reader.evaluate(el => el.scrollTop), 0);
  await c.btn("Centralizado").click();
  const centered = await fittedWidth();
  await c.btn("Amplo").click();
  const wide = await fittedWidth();
  assert.ok(centered < wide && wide < large);

  const sheet = reader.locator('[data-page="7"]');
  await sheet.evaluate(el => el.parentElement.scrollTop = el.offsetTop + el.offsetHeight / 4);
  await eventually(async () => assert.equal(await p.getByLabel("Ir para página").inputValue(), "7"));
  await full.click();
  assert.equal(await fittedWidth(), large);
  const checkPosition = async () => {
    const fraction = await sheet.evaluate(el => (el.parentElement.scrollTop - el.offsetTop) / el.offsetHeight);
    assert.ok(Math.abs(fraction - 0.25) < 0.01, String(fraction));
  };
  await checkPosition();
  // After shrinking, the old scrollTop is beyond the end of the document.
  await c.btn("Centralizado").click();
  assert.equal(await fittedWidth(), centered);
  await checkPosition();
  await full.click();
  assert.equal(await fittedWidth(), large);
  await checkPosition();
  await c.size(1280, 830);
  assert.ok(await fittedWidth() < large);
  await checkPosition();
  await c.open("Nota.md");
  await c.size(1600, 900);
  await c.open("Artigo.pdf");
  assert.equal(await fittedWidth(), large);
  await checkPosition();

  await zoom.click();
  assert.equal(await zoom.innerText(), "100%");
  await c.size(1280, 830);
  assert.equal(await zoom.innerText(), "100%");
  await c.btn("Aumentar zoom do PDF").click();
  assert.equal(await zoom.innerText(), "115%");
  await full.click();
  await fittedWidth();
  await c.btn("Anotações").click();
  await c.btn("Ajustar à largura").waitFor();
  await fittedWidth();
  await c.btn("Aumentar zoom do PDF").click();
  await full.click();
  await fittedWidth();
  await c.btn("Anotações").click();
  await fittedWidth();
  console.log("OK · larguras do PDF, posição de leitura, redimensionamento, reabertura, zoom manual e painel lateral");
});
