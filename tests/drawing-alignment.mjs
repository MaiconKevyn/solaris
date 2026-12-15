import { withApp, eventually, evidence } from "./app-fixture.mjs";
import assert from "node:assert/strict";

await withApp(async (c) => {
  const name = "Alinhamento.excalidraw";
  await c.write(
    name,
    JSON.stringify({ type: "excalidraw", version: 2, elements: [], appState: {}, files: {} }),
  );
  await c.write("Outra.md", "Nota");
  const p = await c.launch();
  // Keep the physical pointer from interrupting Playwright drags on macOS.
  await c.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setIgnoreMouseEvents(true),
  );
  await c.size(1580, 950);
  await c.open(name);
  const canvas = p.locator("canvas.interactive").first();
  await canvas.waitFor();
  const panel = p.locator(".drawing-inspector");
  const button = (name) => panel.getByRole("button", { name, exact: true });
  const guides = panel.getByLabel("Guias de alinhamento");
  // Wait for Excalidraw to measure the canvas before deriving drag positions.
  await eventually(async () => {
    const bounds = await canvas.boundingBox();
    assert.ok(bounds?.width > 850 && bounds?.height > 700);
    assert.ok(await guides.isChecked());
  });
  const sync = () =>
    p.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    );
  const read = async () => JSON.parse(await c.read(name)).elements.filter((e) => !e.isDeleted);
  const boxes = async () => (await read()).filter((e) => e.type === "rectangle");
  const label = async () => (await read()).find((e) => e.type === "text");
  const drag = async (x, y, u, v) => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(u, v, { steps: 15 });
    await sync();
  };
  await sync();
  const b = await canvas.boundingBox();
  const [a, m, z] = [0.2, 0.48, 0.83].map((v) => Math.round(b.x + b.width * v));
  const y = Math.round(b.y + b.height * 0.5);
  async function draw(x, y, w, h, preset) {
    await p.mouse.click(a + 105, b.y + 154);
    await button(preset).click();
    await p.keyboard.press("r");
    await drag(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
    await p.mouse.up();
    await sync();
  }
  await draw(a, y, 164, 118, "Entrada");
  await p.mouse.dblclick(a, y);
  const editor = p.locator("textarea.excalidraw-wysiwyg");
  await editor.waitFor();
  await p.keyboard.insertText("Dados");
  await p.keyboard.press("Escape");
  await editor.waitFor({ state: "detached" });
  await p.mouse.click(a, y + 28);
  await button("Direita").click();
  await button("Texto na base").click();
  await eventually(async () => {
    const [box] = await boxes(),
      text = await label();
    assert.equal(text.textAlign, "right");
    assert.equal(text.verticalAlign, "bottom");
    assert.ok(text.x > box.x + box.width / 2 && text.y > box.y + box.height / 2);
  });
  await button("Texto no topo").click();
  await button("Esquerda").click();
  await eventually(async () => {
    const [box] = await boxes(),
      text = await label();
    assert.ok(Math.abs(text.y - box.y) < 10 && Math.abs(text.x - box.x) < 10);
  });
  await button("Centro").click();
  await button("Texto no meio").click();
  const opacity = panel.getByRole("slider", { name: "Opacidade" });
  await opacity.fill("37");
  await eventually(async () => {
    assert.equal((await boxes())[0].opacity, 37);
    assert.equal((await label()).opacity, 37);
  });
  const slider = await opacity.boundingBox();
  const axis = slider.y + slider.height / 2;
  await drag(slider.x + slider.width * 0.37, axis, slider.x + slider.width * 0.8, axis);
  await p.mouse.up();
  await eventually(async () => assert.ok((await boxes())[0].opacity > 70));
  await sync();
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.equal((await boxes())[0].opacity, 37));
  await opacity.fill("100");
  await draw(m, y - 172, 186, 74, "Modelo");
  await draw(z, y + 146, 140, 96, "Saída");
  await eventually(async () => assert.equal((await boxes()).length, 3));
  const ids = (await boxes()).map((e) => e.id);
  const order = async (expected) =>
    eventually(async () =>
      assert.deepEqual(
        (await boxes()).map((e) => ids.indexOf(e.id)),
        expected,
      ),
    );
  await button("Enviar para o fundo").click();
  await order([2, 0, 1]);
  await button("Avançar uma camada").click();
  await order([0, 2, 1]);
  await button("Recuar uma camada").click();
  await order([2, 0, 1]);
  await button("Trazer para a frente").click();
  await order([0, 1, 2]);
  // Check the actual guide pixels between boxes, away from their selection handles.
  async function hasGuide(x, y, vertical = false) {
    return canvas.evaluate(
      (el, [x, y, vertical]) => {
        const scale = el.width / el.getBoundingClientRect().width;
        const data = el
          .getContext("2d")
          .getImageData(
            (x - 3) * scale,
            (y - 3) * scale,
            (vertical ? 7 : 32) * scale,
            (vertical ? 32 : 7) * scale,
          ).data;
        let hits = 0;
        for (let i = 0; i < data.length; i += 4)
          if (data[i] > 215 && data[i + 1] < 155 && data[i + 2] < 155 && data[i + 3] > 30) hits++;
        return hits > 12;
      },
      [x - b.x, y - b.y, vertical],
    );
  }
  await drag(z, y + 146, m + 2, y + 146);
  assert.ok(await hasGuide(m, y, true), "Guia vertical");
  await p.mouse.up();
  await eventually(async () => {
    const [, middle, right] = await boxes();
    assert.equal(middle.x + middle.width / 2, right.x + right.width / 2);
  });
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.ok((await boxes())[2].x > (await boxes())[1].x + 150));
  await drag(m, y - 172, m, y + 3);
  if (evidence) await p.screenshot({ path: evidence + "/centro.png", scale: "device" });
  assert.ok(await hasGuide(a + 106, y), "Guia central");
  await p.mouse.up();
  await sync();
  assert.ok(!(await hasGuide(a + 106, y)));
  await eventually(async () => {
    const [l, r] = await boxes();
    assert.equal(l.y + l.height / 2, r.y + r.height / 2);
    assert.notEqual(l.y, r.y);
  });
  await drag(m, y, m, y - 24);
  if (evidence) await p.screenshot({ path: evidence + "/borda.png", scale: "device" });
  assert.ok(await hasGuide(a + 106, y - 59), "Guia de borda");
  await p.mouse.up();
  await eventually(async () => {
    const [l, r] = await boxes();
    assert.equal(l.y, r.y);
  });
  await p.keyboard.down("Shift");
  await p.mouse.click(a, y + 27);
  await button("Alinhar ao topo").waitFor();
  assert.ok(await button("Distribuir na horizontal").isDisabled());
  await p.mouse.click(z, y + 146);
  await p.keyboard.up("Shift");
  await c.shot("alinhar");
  await button("Centralizar na vertical").click();
  await eventually(async () =>
    assert.equal(new Set((await boxes()).map((e) => e.y + e.height / 2)).size, 1),
  );
  const previousX = (await boxes())[1].x;
  await button("Distribuir na horizontal").click();
  await eventually(async () => {
    const [first, second, last] = await boxes();
    assert.ok(Math.abs(second.x - first.x - first.width - (last.x - second.x - second.width)) < 1);
    const text = await label();
    assert.equal(text.y + text.height / 2, first.y + first.height / 2);
  });
  await c.shot("distribuir");
  await p.keyboard.press("Meta+z");
  await eventually(async () => assert.equal((await boxes())[1].x, previousX));
  await guides.uncheck();
  await c.open("Outra.md");
  await c.open(name);
  await canvas.waitFor();
  await button("Entrada").waitFor();
  assert.equal(await guides.isChecked(), false);
  console.log("OK · Texto, opacidade, camadas, guias de centro e borda, alinhamento e distribuição.");
});
