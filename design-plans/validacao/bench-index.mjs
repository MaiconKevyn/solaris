// Isolate the cost of validating 5,000 file identities from Electron startup.
// node design-plans/validacao/bench-index.mjs [--full]
import { Vault } from "../../desktop/vault.cjs";
import { stats } from "./bench-summary.mjs";
import { createNotes } from "./bench-fixtures.mjs";
import { strict as assert } from "node:assert";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

const full = process.argv.includes("--full");
const parent = process.env.SOLARIS_PERF_DIR || os.tmpdir();
await fs.mkdir(parent, { recursive: true });
const output = await fs.mkdtemp(path.join(parent, "solaris-index-"));
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "solaris-index-fixture-"));
const root = path.join(profile, "vault");
const samples = { withoutSnapshot: [], build: [], reuse: [], write: [] };
const metadata = {
  cpu: os.cpus()[0].model, node: process.version, os: os.version(), full,
  commit: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
};
try {
  await createNotes(root, 5000);
  for (let i = 0; i < (full ? 10 : 1); i++) {
    const order = i % 2 ? ["withoutSnapshot", "build", "reuse"] : ["build", "reuse", "withoutSnapshot"];
    for (const mode of order) {
      const vault = new Vault(root, mode === "withoutSnapshot" ? undefined : profile);
      const index = vault.index;
      try {
        if (mode === "build") await index.snapshot.clear();
        const entries = await vault.list();
        const start = performance.now();
        index.start(entries);
        const hits = await vault.searchContent("alvo-unico", 10);
        samples[mode].push(performance.now() - start);
        assert.deepEqual(hits.map(hit => hit.name), ["P04950/A49.md"]);
        assert.equal(index.reused, mode === "reuse" ? 5000 : 0);
        const links = await vault.backlinks("P00000/A00.md");
        assert.deepEqual(links.map(link => link.name), ["P04950/A49.md"]);
        if (mode === "build") {
          const writing = performance.now();
          await index.persist();
          samples.write.push(performance.now() - writing);
          metadata.bytes = (await fs.stat(index.snapshot.file)).size;
        }
      } finally {
        index.stop();
        await index.persisted;
      }
    }
  }
  const summary = Object.fromEntries(Object.entries(samples).map(([k, v]) => [k, stats(v)]));
  await fs.writeFile(path.join(output, "report.json"), JSON.stringify({ ...metadata, samples, summary }, null, 2) + "\n");
  console.log(output);
  console.table(summary);
} finally {
  await fs.rm(profile, { recursive: true, force: true });
}
