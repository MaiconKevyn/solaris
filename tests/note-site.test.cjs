const { test } = require("node:test");
const assert = require("node:assert/strict");

test("prévia HTTPS exige pedido explícito e só permite recursos estáticos da mesma origem", async () => {
  const { consumeNoteRequest, requestNoteSite } = await import(
    "../desktop/noteSite.mjs"
  );
  const frame = {
    parent: { url: "solaris://app/index.html" },
    url: "https://example.com/",
  };
  const request = {
    url: frame.url,
    method: "GET",
    frame,
    initiatorOrigin: "solaris://app",
    resourceType: "subFrame",
  };
  assert.equal(consumeNoteRequest(request), false);
  requestNoteSite(request.url + "#intro");
  assert.equal(
    consumeNoteRequest({ ...request, initiatorOrigin: "solaris://vault" }),
    false,
  );
  assert.equal(consumeNoteRequest({ ...request, method: "POST" }), false);
  assert.equal(
    consumeNoteRequest({ ...request, url: "https://example.org/" }),
    false,
  );
  assert.equal(consumeNoteRequest(request), true);
  assert.equal(consumeNoteRequest(request), false);
  const pane = { ...frame.parent, parent: frame.parent };
  requestNoteSite(request.url);
  assert.equal(consumeNoteRequest({ ...request, frame: { ...frame, parent: pane } }), true);
  const asset = {
    ...request,
    resourceType: "image",
    initiatorOrigin: "https://example.com",
  };
  assert.equal(consumeNoteRequest(asset), true);
  assert.equal(consumeNoteRequest({ ...asset, resourceType: "script" }), false);
  assert.equal(
    consumeNoteRequest({ ...asset, url: "https://thirdparty.example.com/x" }),
    false,
  );
  assert.equal(
    consumeNoteRequest({ ...asset, frame: { parent: frame } }),
    false,
  );
});
