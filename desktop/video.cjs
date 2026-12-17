const { createReadStream } = require("node:fs");
const { Readable } = require("node:stream");

// Chromium requests a single byte range for playback and each seek.
function videoResponse(request, file, size, mime) {
  const headers = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  const range = request.headers.get("range");
  let start = 0, end = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
    if (match) {
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    }
    if (!match || start > end) {
      headers["Content-Range"] = "bytes */" + size;
      return new Response(null, { status: 416, headers });
    }
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  const body = request.method === "HEAD" || !size ? null :
    Readable.toWeb(createReadStream(file, { start, end, signal: request.signal }), {
      strategy: { highWaterMark: 2 },
    });
  return new Response(body, { status: range ? 206 : 200, headers });
}

module.exports = { videoResponse };
