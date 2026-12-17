import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const page = `<!doctype html><style>
    body { margin:auto; max-width:650px }
    main { width:min(520px,94%); margin:auto }
    p { max-width:300px }
    video { width:100%; aspect-ratio:16/9 }
  </style><main><p>Sample</p><video controls muted></video></main>`;
  await c.write("Static.html", page);
  await c.write("Interactive.html", page + `<script>
    const video = document.querySelector("video");
    video.ondblclick = () => video.requestFullscreen();
  </script>`);
  const p = await c.launch();
  const frame = p.frameLocator(".html-iframe");
  const video = frame.locator("video");
  const full = p.locator('[data-command="fullscreen"]');
  for (const file of ["Interactive.html", "Static.html"]) {
    await c.open(file);
    await video.waitFor();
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
  console.log("OK · HTML full width, document and embedded video fullscreen");
});
