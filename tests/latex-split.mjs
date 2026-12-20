import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const name = "Artigo.tex";
  const source = String.raw`\documentclass{article}
\begin{document}
\section{Introdução}
Primeira página.
\newpage Segunda página.
\newpage Terceira página.
\newpage Quarta página.
\end{document}`;
  await c.write(name, source);
  await c.write("Outro.tex", source);
  const p = await c.launch();
  await p.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await c.size(1420, 860);
  await c.open(name);
  const panes = p.locator(".tex-panes");
  const divider = panes.getByRole("separator", { name: "Redimensionar código e PDF" });
  const field = panes.locator(".cm-content");
  const pages = panes.locator(".tex-pages");
  const width = async locator => (await locator.boundingBox()).width;
  const checkSplit = async expected => eventually(async () => {
    const fraction = (await width(panes.locator(".tex-source")) + 3) / await width(panes);
    assert.ok(Math.abs(fraction - expected) < 0.01, String(fraction));
    assert.equal(Number(await divider.getAttribute("aria-valuenow")), Math.round(expected * 100));
  });
  async function drag(fraction) {
    const box = await panes.boundingBox();
    const handle = await divider.boundingBox();
    const y = handle.y + handle.height / 2;
    await p.mouse.move(handle.x + handle.width / 2, y);
    await p.mouse.down();
    await p.mouse.move(box.x + box.width * fraction, y, { steps: 14 });
    await p.mouse.up();
    await checkSplit(fraction);
  }
  await pages.locator("canvas").first().or(p.locator(".tex-error")).waitFor({ timeout: 310000 });
  assert.equal(await p.locator(".tex-error").count(), 0);
  await checkSplit(.46);
  await drag(.77);
  await drag(.24);
  await divider.dblclick();
  await checkSplit(.5);
  await divider.press("ArrowRight");
  await checkSplit(.55);
  await divider.press("ArrowLeft");
  await checkSplit(.5);
  await drag(.36);
  await p.mouse.move(4, 4);
  await c.shot("tex-dividido");
  await pages.evaluate(el => new Promise(resolve => {
    el.addEventListener("scroll", () => resolve(), { once: true });
    el.scrollTop = el.children[1].offsetTop + 60;
  }));
  const checkPage = () => eventually(async () => {
    const offset = await pages.evaluate(el => (el.scrollTop - el.children[1].offsetTop) / el.children[1].offsetWidth);
    assert.ok(offset > .05 && offset < .13, String(offset));
  });
  await checkPage();
  await pages.evaluate(el => el.dispatchEvent(new WheelEvent("wheel", {
    metaKey: true, deltaY: -100, bubbles: true, cancelable: true,
  })));
  const zoom = p.locator(".universal-tools [data-command=reset]");
  await eventually(async () => assert.equal(await zoom.innerText(), "115%"));
  await c.btn("PDF").click();
  assert.ok(await field.isHidden());
  assert.equal(await divider.count(), 0);
  assert.equal(await width(pages), await width(panes));
  await pages.locator(".tex-sheet").nth(1).locator("canvas").waitFor();
  await checkPage();
  const checkWidth = () => eventually(async () => {
    assert.equal(await zoom.innerText(), "100%");
    assert.ok(await pages.evaluate(el => el.scrollWidth === el.clientWidth && !el.scrollLeft));
  });
  await checkWidth();
  await c.shot("tex-pdf");
  for (const layout of ["Amplo", "Centralizado", "Largura total"]) {
    await c.btn("Aumentar zoom").click();
    await eventually(async () => assert.ok(await pages.evaluate(el => el.scrollWidth > el.clientWidth)));
    await c.btn(layout).click();
    await checkWidth();
  }
  await c.btn("Ajustar à página").click();
  const checkWholePage = () => eventually(async () => {
    assert.ok(await pages.evaluate(el => {
      const page = el.children[1];
      const y = page.offsetTop - el.scrollTop;
      return y >= -1 && y + page.offsetHeight <= el.clientHeight + 1 && el.scrollWidth === el.clientWidth;
    }));
  });
  await checkWholePage();
  await c.size(1280, 680);
  await checkWholePage();
  await c.size(1420, 860);
  await c.btn("Ajustar à largura").click();
  await checkWidth();
  await c.btn("Código").click();
  assert.equal(await c.btn("Aumentar zoom").count(), 0);
  assert.ok(await pages.isHidden());
  assert.equal(await width(panes.locator(".tex-source")), await width(panes));
  await p.keyboard.press("Meta+End");
  await p.keyboard.insertText("% teste");
  assert.match(await field.innerText(), /% teste/);
  await c.btn("PDF").click();
  await c.btn("Dividido").click();
  await p.keyboard.press("Meta+z");
  assert.equal(await field.innerText(), source);
  await checkSplit(.36);
  await c.size(780, 600);
  assert.ok(await p.locator(".tex-tools").evaluate(el => el.scrollWidth <= el.clientWidth));
  await c.size(1420, 860);
  await checkSplit(.36);
  await c.btn("PDF").click();
  await c.open("Outro.tex");
  await checkSplit(.46);
  await c.close();
  const reopened = await c.launch();
  await c.open(name);
  await reopened.locator(".tex-output canvas").first().waitFor();
  assert.equal(await c.btn("PDF").getAttribute("aria-pressed"), "true");
  await c.btn("Dividido").click();
  assert.equal(await reopened.locator(".tex-panes .pane-divider").getAttribute("aria-valuenow"), "36");
  assert.equal(await c.read(name), source);
  console.log("OK · divisória LaTeX, teclado, PDF, código, desfazer e restauração por arquivo");
});
