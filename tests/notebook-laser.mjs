import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { evidence, eventually, withApp } from "./app-fixture.mjs";

await withApp(async (c) => {
  const name = "Apresentação.ipynb";
  const original = await fs.readFile(
    new URL("../desktop/Energia solar.ipynb", import.meta.url),
    "utf8",
  );
  await c.write(name, original);
  await c.write("Outra.md", "# Outra");
  const p = await c.launch();
  await c.size(1450, 870);
  await c.open(name);
  const capture = (name) =>
    evidence && p.screenshot({ path: evidence + "/" + name + ".png", scale: "css" });
  const laser = c.btn("Laser");
  const overlay = p.locator(".nb-laser canvas");
  const scroll = p.locator(".nb-scroll");
  const enable = async () => {
    await overlay.waitFor();
    assert.equal(await laser.getAttribute("aria-pressed"), "true");
    assert.deepEqual(
      await overlay.boundingBox(),
      await scroll.evaluate((el) => {
        const { x, y } = el.getBoundingClientRect();
        return { x, y, width: el.clientWidth, height: el.clientHeight };
      }),
    );
  };
  const clear = async () =>
    eventually(
      async () =>
        assert.ok(
          await overlay.evaluate((canvas) => {
            const ctx = canvas.getContext("2d");
            return !ctx.getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value);
          }),
        ),
      3000,
    );
  const tipAt = (x, y) =>
    eventually(async () => {
      const rgba = await overlay.evaluate(
        (canvas, [x, y]) => {
          const d = canvas.width / canvas.clientWidth;
          return [...canvas.getContext("2d").getImageData((x + 3) * d, y * d, 1, 1).data];
        },
        [x, y],
      );
      assert.ok(rgba[0] > 220 && rgba[1] < 80 && rgba[3] > 180, JSON.stringify(rgba));
    }, 600);
  await laser.click();
  await enable();
  const { x, y } = await overlay.boundingBox();
  const point = (dx, dy) => p.mouse.move(x + dx, y + dy);
  const noMarks = async () => {
    assert.equal(await p.locator(".nb-marks, .nb-lens, .nb-detail").count(), 0);
    assert.equal(await c.btn("Fixar traço (P)").count(), 0);
  };
  // Release without moving the cursor away. The entire layer must clear.
  for (const distance of [3, 60]) {
    await point(160, 95);
    await p.mouse.down();
    await point(160 + distance, 95);
    await tipAt(160 + distance, 95);
    await p.mouse.up();
    await p.keyboard.press("p");
    await noMarks();
    await clear();
    await noMarks();
  }
  await point(200, 230);
  await tipAt(200, 230);
  await p.mouse.down();
  for (const dx of [205, 209, 249, 252, 300, 421, 432, 434, 488, 625, 766, 849])
    await point(dx, 230);
  const measure = () =>
    overlay.evaluate((canvas) => {
      const d = canvas.width / canvas.clientWidth;
      const ctx = canvas.getContext("2d");
      const { data, width, height } = ctx.getImageData(
        Math.round(225 * d),
        Math.round(220 * d),
        Math.round(600 * d),
        Math.round(20 * d),
      );
      const coverage = [];
      for (let i = 0; i < width; i++) {
        let red = 0;
        for (let j = 0; j < height; j++) {
          const k = (j * width + i) * 4;
          if (data[k] > 200 && data[k + 1] < 60 && data[k + 2] < 80) red += data[k + 3] / 255;
        }
        coverage.push(red / d);
      }
      return { min: Math.min(...coverage), max: Math.max(...coverage) };
    });
  await eventually(async () => {
    const { min, max } = await measure();
    assert.ok(min > 2 && max - min < 0.2, JSON.stringify({ min, max }));
  }, 900);
  console.log("Cobertura do traço em px", await measure());
  await capture("straight");
  await p.mouse.up();
  await noMarks();
  await p.mouse.move(10, 10);
  await clear();
  const curve = async () => {
    await point(230, 390);
    await p.mouse.down();
    for (let i = 1; i <= 32; i++)
      await point(230 + i * 19, 390 - 85 * Math.sin((i * Math.PI) / 16));
    await tipAt(838, 390);
    await capture("curve");
    await p.mouse.up();
  };
  await curve();
  await p.mouse.wheel(0, 600);
  await eventually(async () => assert.ok(await scroll.evaluate((el) => el.scrollTop > 0)));
  await enable();
  await c.btn("Largura total").click();
  await c.btn("Aumentar zoom").click();
  await enable();
  await p
    .locator(".nb-plot img")
    .first()
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await enable();
  await p.mouse.move(10, 10);
  await clear();
  await point(240, 220);
  await p.mouse.down();
  await point(440, 350);
  await point(620, 150);
  await point(880, 400);
  await tipAt(880, 400);
  await capture("plot");
  await p.keyboard.press("Escape");
  await p.mouse.up();
  await overlay.waitFor({ state: "detached" });
  assert.equal(await laser.getAttribute("aria-pressed"), "false");
  await p.keyboard.press("l");
  await enable();
  await c.size(780, 540);
  await enable();
  await capture("compact");
  await laser.click();
  await overlay.waitFor({ state: "detached" });
  await c.size(1320, 840);
  await c.btn("Redefinir zoom").click();
  assert.equal(await c.read(name), original);
  await p.locator(".nb-input").first().click();
  const editor = p.locator(".cm-content").first();
  await editor.focus();
  await editor.press("l");
  assert.equal(await overlay.count(), 0);
  await editor.press("Meta+z");
  await p.locator(".nb-markdown .prose").first().dblclick();
  const text = p.locator(".nb-text").first();
  await text.press("l");
  assert.equal(await overlay.count(), 0);
  await text.press("Meta+z");
  await text.press("Meta+Enter");
  await laser.click();
  await enable();
  await c.open("Outra.md");
  await c.open(name);
  assert.equal(await overlay.count(), 0);
  console.log(
    "OK · traços curtos, fim sem mover o mouse, curva, expiração, rolagem, zoom, apresentação, teclado e cancelamento",
  );
});
