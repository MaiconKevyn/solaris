import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "playwright-core";

const project = fileURLToPath(new URL("../", import.meta.url));
const profile = await mkdtemp(path.join(tmpdir(), "solaris-youtube-"));
const vault = path.join(profile, "Meu caderno");
const filename = "Vídeos.sboard";
let app;
try {
  await mkdir(vault);
  await writeFile(path.join(vault, "Nota.md"), "# Nota\n");
  await writeFile(path.join(vault, filename), JSON.stringify({ nodes: [], edges: [] }));
  app = await electron.launch({
    executablePath: process.env.SOLARIS_BINARY || createRequire(import.meta.url)("electron"),
    args: process.env.SOLARIS_BINARY ? [] : [project],
    env: { ...process.env, SOLARIS_PROFILE: profile },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  await page.locator("nav").getByTitle(filename, { exact: true }).click();
  const dock = page.getByRole("toolbar", { name: "Adicionar box ao quadro" });
  await dock.getByRole("button", { name: "YouTube", exact: true }).click();
  const input = page.getByRole("textbox", { name: "Link do YouTube" });
  await input.fill("https://example.com");
  await input.press("Enter");
  await page.getByText("Insira um link de vídeo válido do YouTube.").waitFor();
  const clip = "https://youtu.be/M7lc1UVf-VE?t=10";
  await input.fill(clip);
  await input.press("Enter");
  const player = page.locator(".youtube-player");
  await player.waitFor();
  assert.equal(await player.getAttribute("src"), "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?start=10");
  if (process.env.SOLARIS_LIVE_YOUTUBE) {
    const frame = page.frameLocator(".youtube-player");
    await frame.locator("body").waitFor();
    await frame.getByRole("button", { name: /^(play|reproduzir)( video| vídeo| \(k\))?$/i }).first().click({ timeout: 20000 });
    const video = frame.locator("video");
    await video.evaluate(el => new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("Playback did not advance: " + el.currentTime + " / " + document.body.innerText.slice(0, 500))), 30000);
      el.addEventListener("timeupdate", () => {
        if (!el.paused && el.currentTime > 11) { clearTimeout(timeout); resolve(); }
      });
    }));
    console.log("YouTube playing inside the board at", await video.evaluate(el => el.currentTime));
  }
  await page.evaluate(link => {
    document.activeElement.blur();
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", link);
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, "https://youtube.com/shorts/aqz-KE-bpKQ");
  await page.locator(".youtube-player").nth(1).waitFor();
  await page.locator("nav").getByTitle("Nota.md", { exact: true }).click();
  await page.getByRole("tab", { name: "Nota", exact: true, selected: true }).waitFor();
  await page.locator("nav").getByTitle(filename, { exact: true }).click();
  await page.getByRole("tab", { name: "Vídeos", exact: true, selected: true }).waitFor();
  const saved = JSON.parse(await readFile(path.join(vault, filename), "utf8"));
  assert.deepEqual(saved.nodes.map(n => n.type), ["youtube", "youtube"]);
  assert.match(saved.nodes[0].videoUrl, /&t=10$/);
  await page.locator(".youtube-player").nth(1).waitFor();
  console.log("OK · box YouTube, validação do link, colagem direta, posição inicial e reabertura.");
} finally {
  await app?.close().catch(() => {});
  await rm(profile, { recursive: true, force: true });
}
