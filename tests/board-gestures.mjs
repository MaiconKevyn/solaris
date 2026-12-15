import { withApp, eventually, evidence } from "./app-fixture.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

const sideBySide = process.env.SOLARIS_HORIZONTAL === "1";
await withApp(async (c) => {
  const sizes = [
      [780, 540],
      [1024, 700],
      [1280, 840],
    ],
    log = [];
  const file = (w, i) => w + "-" + (i + 10) + ".sboard";
  for (const [w] of sizes)
    for (let i = 0; i < 20; i++)
      await c.write(file(w, i), '{"layout":"canvas","nodes":[],"edges":[]}');
  const p = await c.launch();
  const boxes = p.locator(".board-box");
  async function snapshot(x, y) {
    return p.evaluate(
      ([x, y]) => {
        const board = document.querySelector(".board-viewport");
        const el = document.elementFromPoint(x, y);
        return {
          scroll: [board.scrollLeft, board.scrollTop],
          pointer: [x, y],
          hit: el?.tagName + "." + el?.getAttribute("class"),
          header: !!el?.closest(".board-box-head"),
          boxes: Array.from(document.querySelectorAll(".board-box"), (e) => {
            const r = e.getBoundingClientRect();
            return {
              x: e.offsetLeft,
              y: e.offsetTop,
              w: e.offsetWidth,
              h: e.offsetHeight,
              screen: [r.left, r.top],
            };
          }),
        };
      },
      [x, y],
    );
  }
  try {
    for (const [w, h] of sizes) {
      await c.size(w, h);
      for (let i = 0; i < 20; i++) {
        if (sideBySide) await c.size(1280, 840);
        await c.open(file(w, i));
        await c.btn("+ Box Excalidraw").click();
        await p
          .locator(".board-dock")
          .getByRole("button", { name: "Markdown", exact: true })
          .click();
        if (sideBySide) await c.size(w, h);
        const md = boxes.nth(1);
        await md.scrollIntoViewIfNeeded();
        await c.btn("Aumentar texto do box Markdown").click();
        await c.btn("Visualizar box").click();
        assert.equal(
          await md
            .locator(".prose")
            .evaluate((el) => getComputedStyle(el).zoom),
          "1.05",
        );
        const head = md.locator(".board-box-head");
        await head.scrollIntoViewIfNeeded();
        const rect = await head.boundingBox(),
          x = rect.x + 9,
          y = rect.y + rect.height / 2;
        await p.mouse.move(x, y);
        const before = await snapshot(x, y);
        const [a, b] = before.boxes,
          horizontal = b.x >= a.x + a.w + 19;
        const dx = horizontal ? -100 : 0,
          dy = horizontal ? 0 : -100;
        const row = { w, i, horizontal, before };
        log.push(row);
        if (sideBySide) assert.ok(horizontal);
        assert.ok(before.header);
        await p.mouse.down();
        await p.mouse.move(x + dx, y + dy, { steps: 6 });
        await p.mouse.up();
        await eventually(async () => {
          row.after = await snapshot(x + dx, y + dy);
          const [c, d] = row.after.boxes;
          assert.deepEqual([a.x, a.y], [c.x, c.y]);
          if (horizontal) assert.equal(d.x, c.x + c.w);
          else assert.equal(d.y, c.y + c.h);
        }, 1000);
        const grip = boxes.first().locator('[data-direction="se"]');
        await grip.scrollIntoViewIfNeeded();
        const g = await grip.boundingBox();
        await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
        await p.mouse.down();
        await p.mouse.move(g.x + 100, g.y + 45, { steps: 6 });
        await p.mouse.up();
        await eventually(async () => {
          row.resize = await snapshot(g.x + 100, g.y + 45);
          const [after] = row.resize.boxes;
          assert.ok(
            horizontal
              ? after.w === a.w && after.h > a.h
              : after.h === a.h && after.w > a.w,
          );
        }, 1000);
      }
      console.log(w, "20/20");
    }
  } finally {
    if (evidence)
      await fs.writeFile(
        path.join(
          evidence,
          sideBySide ? "gestos-horizontais.json" : "gestos.json",
        ),
        JSON.stringify(log, null, 2),
      );
    if (log.length < 60) console.log(log.at(-1));
  }
});
