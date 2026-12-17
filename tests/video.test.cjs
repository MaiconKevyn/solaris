const test = require("node:test");
const assert = require("node:assert/strict");
const { videoResponse } = require("../desktop/video.cjs");
const { classify, videoMime } = require("../desktop/documentFormats.mjs");
const { describe } = require("../src/documentTools.mjs");
const { readFileSync } = require("node:fs");

test("Video attachments use a read-only player for recognized file extensions", () => {
  assert.equal(videoMime("a/b.MP4"), "video/mp4");
  for (const ext of ["mp4", "M4V", "webm", "mov", "ogv"])
    assert.ok(describe(classify("film." + ext), "film." + ext).video);
  assert.ok(!describe("attachment", "film.mp4.txt").video);
  assert.ok(!videoMime("video.mp4/file"));
});

test("Local video requests stream only the requested bytes", async () => {
  const data = readFileSync(__filename);
  const request = (range, method = "GET") => videoResponse(
    new Request("solaris://vault/test/movie.mp4", { method, headers: range ? { range } : {} }),
    __filename, data.length, "video/mp4",
  );
  const head = request(null, "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.body, null);
  assert.equal(head.headers.get("content-length"), String(data.length));
  assert.equal(head.headers.get("accept-ranges"), "bytes");
  for (const [range, start, end] of [
    ["bytes=3-11", 3, 11], ["bytes=5-", 5, data.length - 1],
    ["bytes=-8", data.length - 8, data.length - 1], ["bytes=0-999999", 0, data.length - 1],
  ]) {
    const res = request(range);
    assert.equal(res.status, 206);
    assert.equal(res.headers.get("content-range"), `bytes ${start}-${end}/${data.length}`);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), data.subarray(start, end + 1));
  }
  for (const range of ["bytes=-", "bytes=-0", "bytes=10-2", "bytes=999999-", "bytes=foo"]) {
    const res = request(range);
    assert.equal(res.status, 416);
    assert.equal(res.headers.get("content-range"), "bytes */" + data.length);
  }
});
