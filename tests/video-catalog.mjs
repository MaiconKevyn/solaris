import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async c => {
  const catalog = "Study/movies/Library.html";
  const page = `<!doctype html><meta charset="utf-8">
    <meta name="solaris-video-catalog" content="1">
    <output>Loading</output><script>
      addEventListener("message", e => {
        if (e.source === parent && e.origin === "solaris://app" && e.data.type === "solaris:video-catalog")
          document.querySelector("output").textContent = e.data.items.map(item => item.title).join(", ");
      });
    </script>`;
  await c.write(catalog, page);
  await c.write("Study/movies/plain.html", page.replace("solaris-video-catalog", "plain"));
  await c.write("Study/movies/01/First.mp4", "sample");
  const p = await c.launch();
  const output = p.frameLocator(".html-iframe").locator("output");
  const expect = text => eventually(async () => assert.equal(await output.textContent(), text));
  await c.open(catalog);
  await expect("First");
  const initial = await output.elementHandle();
  await c.write("Study/movies/05/New #2.MP4", "sample");
  await expect("First, New #2");
  assert.equal(await initial.textContent(), "First, New #2");
  await fs.rm(path.join(c.root, "Study/movies/01"), { recursive: true });
  await expect("New #2");
  await c.open("Study/movies/plain.html");
  await expect("Loading");
  await c.write("Study/movies/06/Last.mp4", "sample");
  await p.waitForTimeout(900);
  assert.equal(await output.textContent(), "Loading");
  await c.open(catalog);
  await expect("New #2, Last");
  assert.equal(await c.read(catalog), page);
  console.log("OK · live MP4 list, removals, opt-in and reopen");
});
