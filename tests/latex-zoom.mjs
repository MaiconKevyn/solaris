import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const source = String.raw`\documentclass[12pt]{article}
\usepackage[paperwidth=12cm,paperheight=15cm,margin=1.3cm]{geometry}
\begin{document}
\section{Teorema de Pitágoras}
Em um triângulo retângulo, os catetos $a$ e $b$ e a hipotenusa $c$ satisfazem
\[a^2 + b^2 = c^2.\]
\newpage
\section{Exemplo}
\[ 3^2 + 4^2 = 5^2. \]
\end{document}`;
  await c.write("Artigo.tex", source);
  await c.write("Base.md", "# Base");
  for (const layout of ["grid", "canvas", "pages"]) {
    const nodes = [0, 1].map(i => ({
      id: "tex-" + i, type: "latex", file: "Artigo.tex", title: i ? "Cópia" : "Artigo",
      x: 40 + i * 460, y: 55, width: 440, height: 420,
    }));
    await c.write(layout + ".sboard", JSON.stringify({ layout, nodes, edges: [] }));
  }
  const p = await c.launch();
  await c.size(1470, 890);
  const boxes = p.locator(".latex-box");
  const box = boxes.first();
  const sheet = box.locator(".tex-sheet").first();
  const canvas = sheet.locator("canvas");
  const width = () => sheet.evaluate(el => el.offsetWidth);
  const zoom = box.locator(".zoom-readout-btn");
  const plus = box.getByRole("button", { name: "Aumentar zoom do PDF" });
  const minus = box.getByRole("button", { name: "Diminuir zoom do PDF" });
  const boardZoom = p.locator(".board-zoom-hud .zoom-readout-btn");
  async function gesture(modifier) {
    const canceled = await sheet.evaluate((el, key) => {
      const r = el.closest(".tex-pages").getBoundingClientRect();
      return !el.dispatchEvent(new WheelEvent("wheel", {
        [key]: true, deltaY: -100, bubbles: true, cancelable: true,
        clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
      }));
    }, modifier);
    assert.ok(canceled);
  }
  for (const layout of ["grid", "canvas", "pages"]) {
    await c.open(layout + ".sboard");
    await canvas.waitFor({ timeout: 310000 });
    const initial = await width();
    const original = await boardZoom.innerText();
    assert.equal(await zoom.innerText(), "100%");
    await plus.click();
    assert.equal(await zoom.innerText(), "125%");
    await eventually(async () => assert.ok(Math.abs(await width() / initial - 1.25) < .01));
    await minus.click();
    assert.equal(await zoom.innerText(), "100%");
    await gesture("metaKey");
    await eventually(async () => assert.equal(await zoom.innerText(), "115%"));
    await gesture("ctrlKey");
    await eventually(async () => assert.equal(await zoom.innerText(), "130%"));
    assert.equal(await boardZoom.innerText(), original);
    assert.equal(await boxes.nth(1).locator(".zoom-readout-btn").innerText(), "100%");
    await zoom.click();
    assert.equal(await width(), initial);
    assert.equal(await box.locator(".tex-pages").evaluate(el => el.scrollLeft), 0);
    if (layout === "grid") {
      await minus.click();
      await minus.click();
      assert.equal(await zoom.innerText(), "50%");
      assert.ok(await minus.isDisabled());
      await zoom.click();
      for (let i = 0; i < 16; i++) await plus.click();
      assert.equal(await zoom.innerText(), "500%");
      assert.ok(await plus.isDisabled());
      await zoom.click();
    }
    await plus.click();
    await eventually(async () => assert.equal(JSON.parse(await c.read(layout + ".sboard")).nodes[0].latexZoom, 1.25));
    assert.equal(await p.locator(".tex-workspace").count(), 0);
    await c.shot("latex-zoom-" + layout);
    await c.open("Base.md");
    await c.open(layout + ".sboard");
    await canvas.waitFor();
    assert.equal(await zoom.innerText(), "125%");
    await sheet.click({ position: { x: 110, y: 125 } });
    await p.locator(".tex-editor .cm-content").waitFor();
    await p.locator(".tex-output canvas").first().waitFor();
    assert.equal(await p.locator(".tex-fit").innerText(), "100%");
    console.log("OK · lupas, gestos, ajuste, persistência e clique em " + layout);
  }
  assert.equal(await c.read("Artigo.tex"), source);
});
