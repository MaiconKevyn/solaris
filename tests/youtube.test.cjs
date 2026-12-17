const assert = require("node:assert/strict");
const { test } = require("node:test");

test("links de vídeo e início da reprodução", async () => {
  const { youtubeVideo } = await import("../desktop/youtube.mjs");
  const id = "a_BcD-12345";
  for (const link of [`https://youtu.be/${id}?t=1m2s`, `www.youtube.com/watch?v=${id}&t=62`,
    `https://m.youtube.com/shorts/${id}#t=62`, `https://www.youtube.com/live/${id}?t=62s`,
    `https://www.youtube-nocookie.com/embed/${id}?start=62`]) {
    assert.equal(youtubeVideo(link).embed, `https://www.youtube-nocookie.com/embed/${id}?start=62`);
  }
  for (const link of ["https://www.youtube.com/playlist?list=ED", "https://youtu.be/invalid", `https://notyoutube.com/watch?v=${id}`,
    `Texto com https://youtu.be/${id}`, `https://youtu.be:8000/${id}`]) assert.equal(youtubeVideo(link), null);
});

test("somente o player do quadro acessa os recursos de vídeo", async () => {
  const { allowVideoRequest } = await import("../desktop/youtube.mjs");
  const embed = { url: "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE", initiatorOrigin: "solaris://app",
    frame: { parent: { url: "solaris://app/index.html" } }, resourceType: "subFrame" };
  assert.equal(allowVideoRequest(embed), true);
  const editor = embed.frame.parent;
  const peer = { ...editor, parent: editor };
  assert.equal(allowVideoRequest({ ...embed, frame: { parent: peer } }), true);
  for (const parent of [peer, { url: "about:srcdoc" }, { url: "solaris://vault/abc/file.html" }])
    assert.equal(allowVideoRequest({ ...embed, frame: { parent: { ...editor, parent } } }), false);
  assert.equal(allowVideoRequest({ ...embed, frame: { parent: { url: "about:srcdoc" } } }), false);
  const media = { url: "https://r2.googlevideo.com/videoplayback", initiatorOrigin: "https://www.youtube-nocookie.com", resourceType: "media" };
  assert.equal(allowVideoRequest(media), true);
  assert.equal(allowVideoRequest({ ...media, initiatorOrigin: "solaris://vault" }), false);
  assert.equal(allowVideoRequest({ ...media, url: "https://googlevideo.com.example.org/media" }), false);
});
