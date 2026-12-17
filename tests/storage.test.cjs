const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { migrate, savedStorage } = require("../desktop/storage.cjs");

async function fixture(t) {
  const profile = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "solaris-move-")));
  t.after(() => fs.rm(profile, { recursive: true, force: true }));
  const source = path.join(profile, "Meu caderno");
  const drive = path.join(profile, "iCloud Drive");
  await fs.mkdir(path.join(source, ".solaris/annotations"), { recursive: true });
  await fs.mkdir(path.join(source, "empty"));
  await fs.writeFile(path.join(source, ".solaris/annotations/1.json"), "{}");
  await fs.writeFile(path.join(source, "file.bin"), Buffer.from([1, 0, 255]));
  await fs.mkdir(drive);
  return { profile, source, drive };
}

test("verified round trip includes hidden, binary and empty entries and never merges", async t => {
  const ctx = await fixture(t);
  const { profile, drive, source } = ctx;
  await fs.mkdir(path.join(drive, "Solaris"));
  await fs.writeFile(path.join(drive, "Solaris/file.bin"), "unrelated");
  const cloud = await migrate(ctx);
  assert.equal(cloud.root, path.join(drive, "Solaris (2)"));
  assert.deepEqual(await savedStorage(profile), cloud);
  assert.equal(await fs.readFile(path.join(drive, "Solaris/file.bin"), "utf8"), "unrelated");
  assert.deepEqual(await fs.readFile(path.join(cloud.root, "file.bin")), Buffer.from([1, 0, 255]));
  assert.deepEqual(await fs.readdir(path.join(cloud.root, "empty")), []);
  await fs.writeFile(path.join(cloud.root, "file.bin"), "changed");
  const local = await migrate({ profile, source: cloud.root, identity: cloud.identity });
  assert.equal(local.storage, "local");
  assert.equal(local.identity, source);
  assert.notEqual(local.root, source);
  assert.equal(await fs.readFile(path.join(local.root, ".solaris/annotations/1.json"), "utf8"), "{}");
  assert.equal(await fs.readFile(path.join(local.root, "file.bin"), "utf8"), "changed");
  assert.deepEqual(await fs.readFile(path.join(source, "file.bin")), Buffer.from([1, 0, 255]));
  await fs.rename(local.root, local.root + "-missing");
  await assert.rejects(savedStorage(profile), /indisponível/);
});

test("missing provider, symlinks and concurrent edits abort before publishing", async t => {
  const ctx = await fixture(t);
  const { source, profile, drive } = ctx;
  await assert.rejects(migrate({ ...ctx, drive: drive + "-missing" }), /iCloud Drive/);
  await assert.rejects(migrate({ ...ctx, quota: async () => 1 }), /Espaço insuficiente no iCloud/);
  await fs.symlink(profile, path.join(source, "link"));
  await assert.rejects(migrate(ctx), /link/);
  await fs.unlink(path.join(source, "link"));
  let wrote = false;
  await assert.rejects(migrate({ ...ctx, progress() {
    if (!wrote) require("node:fs").writeFileSync(path.join(source, "new.md"), "new");
    wrote = true;
  } }), /mudaram/);
  assert.equal(await savedStorage(profile), undefined);
  assert.deepEqual(await fs.readdir(drive), []);
  assert.deepEqual((await fs.readdir(profile)).sort(), ["Meu caderno", "iCloud Drive"]);
  assert.equal(await fs.readFile(path.join(source, "new.md"), "utf8"), "new");
});

test("failed settings write leaves existing vault configuration active", async t => {
  const ctx = await fixture(t);
  const { source, profile, drive } = ctx;
  await fs.writeFile(path.join(profile, "vault.json"), JSON.stringify({ root: source }));
  await assert.rejects(migrate({ ...ctx, snapshot: { invalid: 1n } }), /BigInt/);
  assert.deepEqual(await savedStorage(profile), { root: source });
  assert.deepEqual(await fs.readdir(drive), []);
});
