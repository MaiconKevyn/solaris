import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { withApp, eventually } from "./app-fixture.mjs";

const sample = process.argv[2];
assert.ok(sample, "Pass a playable MP4 longer than 5 seconds");
await withApp(async (c) => {
  const file = "SEAM/movies/medições #1 %.MP4";
  await c.write(file, "");
  await fs.copyFile(sample, path.join(c.root, file));
  await c.write("Notes.md", "# Notes");
  await c.write("Broken.mp4", "invalid");
  const p = await c.launch();
  await c.open(file);
  const video = p.locator("video");
  await video.waitFor();
  await eventually(async () => {
    const state = await video.evaluate(v => [v.error?.message, v.duration, v.videoWidth, v.seekable.length]);
    assert.ok(!state[0] && state[1] > 5 && state[2] && state[3], JSON.stringify(state));
  });
  console.log(await video.evaluate(v => [v.duration, v.videoWidth, v.videoHeight, v.seekable.end(0)]));
  await video.click();
  await eventually(async () => assert.ok(await video.evaluate(v => !v.paused && v.currentTime > 0.4)));
  await video.evaluate(v => { v.currentTime = v.duration * 0.75; });
  await eventually(async () => assert.ok(await video.evaluate(v =>
    !v.seeking && v.currentTime > v.duration * 0.75 + 0.1 && v.getVideoPlaybackQuality().totalVideoFrames > 0)));
  await c.shot("watch");
  await video.click();
  await eventually(async () => assert.ok(await video.evaluate(v => v.paused)));
  const time = await video.evaluate(v => v.currentTime);
  console.log("Decoded audio bytes", await video.evaluate(v => v.webkitAudioDecodedByteCount));
  await video.evaluate(v => { void v.requestFullscreen(); });
  await p.waitForFunction(() => document.fullscreenElement?.tagName === "VIDEO");
  console.log("fullscreen");
  await p.waitForTimeout(1000);
  await p.evaluate(() => { void document.exitFullscreen(); });
  await p.waitForFunction(() => !document.fullscreenElement);
  console.log("exited fullscreen");
  await video.click();
  await c.open("Notes.md");
  await c.open(file);
  await eventually(async () => assert.ok(await video.evaluate((v,t) =>
    v.paused && !v.seeking && Math.abs(v.currentTime - t) < 2, time)));
  await c.open("Broken.mp4");
  await p.getByText("Não foi possível reproduzir este vídeo.", { exact: false }).waitFor();
  console.log("OK · playback, seek, pause, resume, invalid video");
});
