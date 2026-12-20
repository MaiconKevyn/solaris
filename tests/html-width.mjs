import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const page = `<!doctype html><style>
    body { margin:auto; max-width:650px }
    main { width:min(520px,94%); margin:auto }
    p { max-width:300px }
    video { width:100%; aspect-ratio:16/9 }
  </style><main><p>Sample</p><video controls muted></video></main>
    <aside style="position:fixed;top:0;right:0;width:200px">
      <input><textarea></textarea><div contenteditable="true">Edit</div>
    </aside>`;
  await c.write("Static.html", page);
  await c.write("Interactive.html", page + `<script>
    const video = document.querySelector("video");
    video.ondblclick = () => video.requestFullscreen();
    document.addEventListener("keydown", event => {
      if (event.key === "ArrowRight") document.querySelector("p").textContent += ">";
      if (event.key === "Escape") document.querySelector("p").textContent = "Exited";
    });
  </script>`);
  const p = await c.launch();
  await c.size(1400, 850);
  const workspace = p.locator(".html-workspace");
  const divider = workspace.getByRole("separator", { name: "Redimensionar editor e visualização" });
  const code = workspace.locator(".html-code-editor");
  const pane = workspace.locator(".html-preview-pane");
  const checkSplit = percent => eventually(async () => {
    const total = (await workspace.boundingBox()).width;
    const left = (await code.boundingBox()).width;
    const right = (await pane.boundingBox()).width;
    assert.ok(Math.abs(left + right + 6 - total) < 2, JSON.stringify({ total, left, right }));
    assert.equal(Math.round(100 * (left + 3) / total), percent);
    assert.equal(Number(await divider.getAttribute("aria-valuenow")), percent);
  });
  async function drag(percent) {
    const box = await workspace.boundingBox();
    const handle = await divider.boundingBox();
    const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
    assert.ok(await divider.evaluate((el, [x, y]) => document.elementFromPoint(x, y) === el, [x, y]));
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(box.x + box.width * percent / 100, y, { steps: 12 });
    await p.mouse.up();
    await checkSplit(percent);
  }
  const frame = p.frameLocator(".html-iframe");
  const video = frame.locator("video");
  const full = p.locator('[data-command="fullscreen"]');
  const laser = p.locator(".surface-laser canvas.active");
  const toggleInsidePage = async (off = "l") => {
    await frame.locator("p").click();
    await p.keyboard.press("l");
    await laser.waitFor();
    assert.equal(await p.locator(".nb-spot").count(), 0);
    await p.keyboard.press(off);
    await laser.waitFor({ state: "detached" });
  };
  for (const file of ["Interactive.html", "Static.html"]) {
    await c.open(file);
    await video.waitFor();
    await toggleInsidePage();
    const slide = frame.locator("p");
    await p.keyboard.press("L"); // Caps Lock produces an uppercase key without Shift.
    await laser.waitFor();
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("L");
    await laser.waitFor({ state: "detached" });
    await p.keyboard.press("ArrowRight");
    assert.ok(await slide.evaluate(() => document.hasFocus()));
    if (file === "Interactive.html") assert.equal(await slide.innerText(), "Sample>>");
    for (const selector of ["input", "textarea", "[contenteditable]"]) {
      const field = frame.locator(selector);
      await field.click();
      await p.keyboard.press("l");
      await p.keyboard.press("Enter");
      await p.keyboard.press("L");
      assert.match(await field.evaluate(el => el.value ?? el.innerText), /l\s*L$/);
      assert.equal(await laser.count(), 0);
    }
    await c.btn("Dividido").click();
    await checkSplit(50);
    const saved = await c.read(file);
    const input = frame.locator("input");
    await input.fill("Preservar durante o arraste");
    await drag(74);
    await drag(28);
    await divider.dblclick();
    await checkSplit(50);
    await divider.press("ArrowRight");
    await checkSplit(55);
    await c.btn("Aumentar zoom").click();
    await drag(file === "Interactive.html" ? 36 : 62);
    assert.equal(await input.inputValue(), "Preservar durante o arraste");
    assert.equal(await code.inputValue(), saved);
    await c.shot("split-" + file);
    await c.btn("Redefinir zoom").click();
    await toggleInsidePage();
    await c.btn("Visualizar").click();
    assert.equal(await divider.count(), 0);
    assert.equal(await c.read(file), saved);
    const width = () => video.evaluate(v => v.clientWidth);
    const expanded = () => eventually(async () => assert.ok(await video.evaluate(v =>
      v.clientWidth >= innerWidth * .93 && document.querySelector("p").clientWidth === 300)));
    await expanded();
    const original = await video.elementHandle();
    await c.btn("Centralizado").click();
    await eventually(async () => assert.equal(await width(), 520));
    await full.click();
    await p.locator('[data-full="true"]').waitFor();
    await expanded();
    await toggleInsidePage("Escape");
    if (file === "Interactive.html") assert.equal(await slide.innerText(), "Sample>>");
    assert.equal(await full.getAttribute("aria-pressed"), "true");
    if (file === "Interactive.html") await video.dblclick();
    else {
      await video.focus();
      await video.evaluate(v => v.requestFullscreen());
    }
    await p.waitForFunction(() => document.fullscreenElement?.matches(".html-iframe"));
    await eventually(async () => assert.ok(await video.evaluate(v => document.fullscreenElement === v)));
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.fullscreenElement);
    await p.locator('[data-full="true"]').waitFor();
    await p.keyboard.press("Escape");
    await p.locator('[data-full="false"]').waitFor();
    await eventually(async () => assert.equal(await width(), 520));
    await c.btn("Largura total").click();
    await expanded();
    assert.ok(await original.evaluate(v => v.isConnected));
  }
  await c.open("Interactive.html");
  await c.btn("Dividido").click();
  await checkSplit(36);
  await c.btn("Código").click();
  assert.equal(await divider.count(), 0);
  await c.btn("Dividido").click();
  await checkSplit(36);
  await c.size(780, 580);
  await checkSplit(36);
  await c.close();
  const reopened = await c.launch();
  await c.open("Interactive.html");
  assert.equal(await reopened.locator(".html-workspace .pane-divider").getAttribute("aria-valuenow"), "36");
  console.log("OK · divisória HTML, arraste sobre a prévia, zoom, teclado, estado e proporção por arquivo");
  console.log("OK · HTML laser, text fields, split view, full width, document and embedded video fullscreen");
});
