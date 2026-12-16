import fs from "node:fs/promises";
import path from "node:path";
import { notebook, createNotes } from "./bench-fixtures.mjs";

// Collect aggregate main-thread event times only. Do not save trace arguments,
// stacks, URLs or any other payload from the browser.
async function profile(page) {
  const client = await page.context().newCDPSession(page);
  const totals = {};
  client.on("Tracing.dataCollected", ({ value }) => {
    for (const { name, dur } of value) {
      if (!dur || !["Layout", "Paint", "UpdateLayoutTree", "MinorGC", "MajorGC", "FunctionCall", "EventDispatch"].includes(name)) continue;
      const item = totals[name] ??= { count: 0, totalMs: 0, maxMs: 0 };
      item.count++;
      item.totalMs += dur / 1000;
      item.maxMs = Math.max(item.maxMs, dur / 1000);
    }
  });
  await client.send("Tracing.start", { categories: "devtools.timeline,v8", transferMode: "ReportEvents" });
  return async () => {
    const finished = new Promise(resolve => client.once("Tracing.tracingComplete", resolve));
    await client.send("Tracing.end");
    await finished;
    await client.detach();
    return totals;
  };
}

const book = "P00000/Grande.ipynb";
export async function setupScale(root, n) {
  await createNotes(root, n);
  await fs.writeFile(path.join(root, book), notebook(true));
}

export async function scale({ p, app, r, put, measure, profile: dir, full, group }) {
  const root = path.join(dir, "Meu caderno");
  const button = name => p.getByRole("button", { name, exact: true });
  await p.locator(".create-menu-button:enabled").waitFor();
  await p.locator(".paper h1").waitFor();
  const id = await p.evaluate(async () => (await window.solaris.current()).id);
  const verify = async () => {
    if (!(await p.evaluate(async id =>
      (await window.solaris.searchContent(id, "alvo-unico", 2)).length === 1, id))) throw Error("index");
  };
  await verify();
  const created = new Set();
  for (let i = full ? -3 : -1; i < (full ? 30 : 3); i++) {
    await p.evaluate(() => {
      window.start = 0;
      const off = window.solaris.onCommand(command => {
        if (command !== "note") return;
        window.start = performance.now();
        off();
      });
    });
    await measure((i < 0 ? "warm." : "") + group + ".create", async () => {
      await app.evaluate(({ Menu }) => {
        const item = Menu.getApplicationMenu().items.flatMap(x => x.submenu?.items || [])
          .find(x => x.accelerator === "CmdOrCtrl+N");
        item.click();
      });
      await p.waitForFunction(() => window.start && document.activeElement?.matches("textarea.editor:not([readonly])")
        && document.activeElement.value === "");
      const elapsed = await p.evaluate(() => performance.now() - window.start);
      await p.keyboard.press("a");
      if ((await p.locator("textarea.editor").inputValue()) !== "a") throw Error("input");
      const file = await p.locator(".tab-item.active .tab-trigger").getAttribute("title");
      if (!file?.startsWith("P00000/") || created.has(file)) throw Error("wrong-content");
      created.add(file);
      return elapsed;
    });
  }
  // Open the large file through the tree under load. Searching by name keeps
  // the row available even when the tree is virtualized.
  await p.locator(".search input").fill("Grande.ipynb");
  const row = p.locator("nav").getByTitle(book, { exact: true });
  await row.waitFor();
  const end = await profile(p);
  await p.evaluate(async id => {
    const api = window.solaris;
    await api.list(id, true);
    window.indexFinished = false;
    window.ready = api.searchContent(id, "alvo-unico", 2).then(matches => {
      window.indexFinished = true;
      return matches.length;
    });
  }, id);
  await row.click();
  const code = p.locator("#cell-bench1 .nb-code-preview");
  await code.waitFor();
  const beforeIndex = await p.evaluate(() => !window.indexFinished);
  await code.click({ position: { x: 24, y: 12 } });
  await p.locator("#cell-bench1 .cm-content").waitFor();
  await p.evaluate(() => {
    window.neighborMutations = 0;
    window.neighbor = new MutationObserver(records => { window.neighborMutations += records.length; });
    window.neighbor.observe(document.querySelector("#cell-bench0 .prose"), {
      childList: true, subtree: true, characterData: true,
    });
    window.addEventListener("input", () => { window.inputTime = performance.now(); }, true);
  });
  for (const suffix of ["visible", "hidden"]) {
    if (suffix === "hidden") await button("Alternar barra lateral").click();
    await p.locator("#cell-bench1 .cm-content").focus();
    for (let i = 0; i < (full ? 100 : 10); i++) {
      await p.keyboard.press("a");
      put(group + ".code." + suffix, await p.evaluate(async () => {
        await new Promise(done => requestAnimationFrame(done));
        return performance.now() - window.inputTime;
      }));
    }
  }
  const neighborMutations = await p.evaluate(() => {
    window.neighbor.disconnect();
    return window.neighborMutations;
  });
  if ((await p.evaluate(() => window.ready)) !== 1) throw Error("index");
  const pane = p.locator(".nb-scroll");
  await pane.hover();
  for (let i = 0; i < 12; i++) await p.mouse.wheel(0, 240);
  (r.profiles ??= {})[group] = { beforeIndex, neighborMutations, events: await end() };
  await p.locator('.tab-trigger[title="P00000/A00.md"]').click();
  await p.locator(".paper h1").waitFor();
  const saved = JSON.parse(await fs.readFile(path.join(root, book), "utf8"));
  const original = JSON.parse(notebook(true));
  const { source } = saved.cells[1];
  if (!source.includes("a".repeat(full ? 200 : 20))) throw Error("input");
  saved.cells[1].source = original.cells[1].source;
  if (JSON.stringify(saved) !== JSON.stringify(original)) throw Error("wrong-content");
  for (const name of created)
    if (await fs.readFile(path.join(root, name), "utf8") !== "a") throw Error("disk");

  // Compare a full IPC response to a verified, unchanged revision. Both
  // paths read the source and compute its hash in the main process.
  if (group === "scale.5000") {
    const probe = await p.evaluate(async ({ id, book, full }) => {
      const api = window.solaris;
      if (!api.openDocument) return null;
      const doc = await api.openDocument(id, book);
      const timings = { full: [], unchanged: [] };
      for (let i = full ? -3 : -1; i < (full ? 30 : 3); i++) {
        for (const reuse of i % 2 ? [true, false] : [false, true]) {
          const start = performance.now();
          const item = await api.openDocument(id, book, reuse ? doc.revision : undefined);
          const elapsed = performance.now() - start;
          if (item.revision !== doc.revision || (reuse ? !item.unchanged || item.content != null : item.content !== doc.content))
            throw Error("wrong-content");
          if (i >= 0) timings[reuse ? "unchanged" : "full"].push(elapsed);
        }
      }
      return timings;
    }, { id, book, full });
    for (const [key, samples] of Object.entries(probe || {}))
      for (const ms of samples) put("ipc." + key, ms);
  }
}
