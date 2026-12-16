import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { notes, long, books, pdfs, boards, drawings, mixed } from "./bench-fixtures.mjs";

// All clocks for interactions use the renderer's own time origin. Real pointer and
// keyboard input come from Playwright. A visibility-only locator is not readiness.
function install(trackObservers) {
  const find = (sel) => document.querySelector(sel);
  const active = () => find(".tab-item.active .tab-trigger")?.title;
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const state = (window.probe = {
    long: [],
    contamination: 0,
    async until(predicate) {
      const start = performance.now();
      while (!predicate()) {
        if (performance.now() - start > 15000) throw Error("watchdog");
        await frame();
      }
      await frame();
      return performance.now();
    },
    async load(target) {
      const ready = () => {
        if (active() !== target || find(".create-menu-button")?.disabled) return false;
        if (target.endsWith(".md")) return find(".paper h1")?.textContent === target.slice(0, -3);
        if (target.endsWith(".pdf")) {
          const canvas = find(".pdf-page-shell canvas");
          if (!canvas || canvas.width <= 300 || canvas.getBoundingClientRect().width <= 100) return false;
          // The shell sizes the canvas before PDF.js paints. Require actual ink in the "Folha 1" region.
          const scale = canvas.width / 550;
          const pixels = canvas
            .getContext("2d")
            .getImageData(55 * scale, 110 * scale, 100 * scale, 40 * scale).data;
          for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] && pixels[i] < 128) return true;
          return false;
        }
        if (target.endsWith(".ipynb")) return !!find(".nb-cell h2") && !!find(".nb-scroll")?.clientHeight;
        if (target.endsWith(".sboard")) return !!find(".board-box .prose");
        return !!find("canvas.interactive")?.clientWidth;
      };
      return (await state.until(ready)) - state.click;
    },
  });
  // Count active subscriptions created by the heavy viewers. Track targets
  // weakly so a diagnostic never keeps an element or observer alive.
  state.subscriptions = {};
  for (const name of trackObservers ? ["ResizeObserver", "IntersectionObserver"] : []) {
    const Observer = window[name];
    state.subscriptions[name] = 0;
    window[name] = class extends Observer {
      tracked = new WeakSet();
      total = 0;
      observe(element, ...options) {
        super.observe(element, ...options);
        if (this.tracked.has(element)) return;
        this.tracked.add(element);
        this.total++;
        state.subscriptions[name]++;
      }
      unobserve(element) {
        super.unobserve(element);
        if (!this.tracked.delete(element)) return;
        this.total--;
        state.subscriptions[name]--;
      }
      disconnect() {
        super.disconnect();
        this.tracked = new WeakSet();
        state.subscriptions[name] -= this.total;
        this.total = 0;
      }
    };
  }
  for (const name of ["click", "keydown", "input", "pointerdown", "pointermove", "pointerup", "wheel"]) {
    window.addEventListener(
      name,
      (e) => {
        state[name] = performance.now();
        state[name + "Delay"] = state[name] - e.timeStamp;
      },
      true,
    );
  }
  new PerformanceObserver((list) =>
    state.long.push(...list.getEntries().map((e) => Math.round(e.duration))),
  ).observe({ type: "longtask" });
  // Catch transient cross-document rendering even when the stale markup
  // disappears before Playwright observes the final, correct heading.
  new MutationObserver(() => {
    const file = active();
    if (!file?.endsWith(".md")) return;
    const article = find(".paper .prose");
    if (!article?.childElementCount) return;
    const heading = article.querySelector("h1");
    if (
      (heading && /^(A\d\d|B)$/.test(heading.textContent) && heading.textContent !== file.slice(0, -3)) ||
      (!heading && article.textContent.includes('"nbformat"'))
    )
      state.contamination++;
  }).observe(document.querySelector("main").parentElement, { childList: true, subtree: true });
}

async function snapshot({ app, p, r, group }, tag) {
  const memory = await app.evaluate(({ app }) =>
    app.getAppMetrics().map((m) => ({
      type: m.type,
      pid: m.pid,
      KiB: m.memory.workingSetSize,
      cpu: m.cpu.percentCPUUsage,
      seconds: m.cpu.cumulativeCPUUsage,
    })),
  );
  const ui = await p.evaluate(() => ({
    subscriptions: window.probe.subscriptions,
    nodes: document.querySelectorAll("*").length,
    editors: document.querySelectorAll(".cm-editor").length,
    cells: document.querySelectorAll(".nb-cell").length,
    tabs: document.querySelectorAll(".tab-item").length,
  }));
  (r.resources ??= []).push({ group, tag, memory, ui });
  return memory;
}

async function scroll(c) {
  const { p, r, group } = c;
  const area = p.locator(".nb-scroll");
  await area.hover();
  await p.evaluate(() => {
    const st = window.probe;
    st.frames = [];
    st.tracking = true;
    function tick(t) {
      if (st.tracking) {
        st.frames.push(t);
        requestAnimationFrame(tick);
      }
    }
    requestAnimationFrame(tick);
  });
  for (let j = 0; j < 60; j++) {
    await p.mouse.wheel(0, 140);
    await delay(12);
  }
  const { frames, top } = await p.evaluate(() => {
    window.probe.tracking = false;
    return { frames: window.probe.frames, top: document.querySelector(".nb-scroll").scrollTop };
  });
  if (!top || frames.length < 2) throw Error("position");
  (r.frames ??= []).push({
    group,
    frames,
    fps: (1000 * (frames.length - 1)) / (frames.at(-1) - frames[0]),
  });
  await area.evaluate((el) => (el.scrollTop = 0));
}

async function drag(c, selector, tag, dx, dy) {
  const { p, measure } = c;
  const box = p.locator('[data-node-id="n0"]');
  const handle = box.locator(selector);
  await handle.scrollIntoViewIfNeeded();
  const old = await box.boundingBox();
  const rect = await handle.boundingBox();
  if (!old || !rect) throw Error("button");
  const resize = selector.startsWith("[");
  const x = rect.x + (resize ? rect.width / 2 : 44),
    y = rect.y + rect.height / 2;
  await measure(tag, async () => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 6 });
    await p.mouse.up();
    return await p.evaluate(
      async ({ old, dx, dy, resize }) => {
        const end = await window.probe.until(() => {
          const b = document.querySelector('[data-node-id="n0"]').getBoundingClientRect();
          const a = resize ? "width" : "x",
            d = resize ? "height" : "y";
          return Math.abs(b[a] - old[a] - dx) < 2 && Math.abs(b[d] - old[d] - dy) < 2;
        });
        return end - window.probe.pointerup;
      },
      { old, dx, dy, resize },
    );
  });
}

export async function exercise(c) {
  const { app, p, r, put, measure, full, profile, group, deadline } = c;
  const button = (name) => p.getByRole("button", { name, exact: true });
  await p.locator(".create-menu-button:enabled").waitFor();
  await p.locator(".paper h1").waitFor();
  await p.evaluate(install, group === "idle" || group === "cold");
  const iterations = full ? 30 : 3;
  const warm = full ? 3 : 1;
  const repeat = async (fn) => {
    for (let i = -warm; i < iterations; i++) await fn(i, i < 0 ? "warm." : "");
  };
  const open = async (target) => {
    const tab = p.locator('.tab-trigger[title="' + target + '"]');
    const nav = p.locator('nav .entry[title="' + target + '"]');
    if (!(await tab.isVisible()) && !(await nav.isVisible()))
      await button("Alternar barra lateral").click();
    await ((await tab.isVisible()) ? tab : nav).click();
    return await p.evaluate((name) => window.probe.load(name), target);
  };
  const visit = (key, target) => measure(key, () => open(target));
  const go = (target) => deadline(open(target));
  const checkTabs = async (n) => {
    if ((await p.locator(".tab-item").count()) !== n) throw Error("tabs");
  };
  const side = async () => {
    await button("Lado a lado").click();
    await p.locator(".study-board .board-box .prose").first().waitFor();
    return await p.evaluate(() => performance.now() - window.probe.click);
  };
  const refocus = async () => {
    // Cross the same focus boundary as returning from Finder, without changing
    // the foreground user's files or sending commands to another application.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].blur());
    await delay(full ? 3100 : 300);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus());
    await p.waitForFunction(() => document.hasFocus());
  };
  const type = async (key) => {
    await measure(key, async () => {
      const editor = p.locator("textarea.editor");
      const old = await editor.inputValue();
      await editor.press("a");
      const result = await p.evaluate(async () => {
        const { input, keydown, keydownDelay } = window.probe;
        await new Promise((ok) => requestAnimationFrame(ok));
        return { input: performance.now() - input, keydown: performance.now() - keydown, keydownDelay };
      });
      if ((await editor.inputValue()).length !== old.length + 1) throw Error("input");
      put(key + ".delay", result.keydownDelay);
      put(key + ".keydown", result.keydown);
      return result.input;
    });
  };
  if (group === "cold") {
    await snapshot(c, "before-cold");
    await visit("cold.pdf", pdfs[0]);
    await snapshot(c, "document-cold");
    await go(notes[0]);
    await snapshot(c, "returned-cold");
    // Profile a compact scroll only on the first launch. Other launches
    // are dedicated to the cold PDF so the timings are independent.
    if (r.samples["cold.pdf"].length === 1) {
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(800, 600));
      await p.waitForFunction(() => innerWidth === 800 && innerHeight === 600);
      await visit("cold.notebook", books[1]);
      await scroll(c);
    }
  } else if (group === "notes") {
    for (const count of [2, 20]) {
      for (const file of notes.slice(count === 2 ? 1 : 2, count)) await go(file);
      await checkTabs(count);
      await repeat(async (i, s) => {
        await visit(s + "switch." + count, notes[0]);
        await go(notes[1]);
      });
    }
    await repeat(async (i, s) => {
      await visit(s + "long", long);
      await visit(s + "fromLong", notes[0]);
    });
    await button("Editar").click();
    await p.locator("textarea.editor").focus();
    await p.keyboard.press("Meta+ArrowDown");
    for (const suffix of ["visible", "hidden"]) {
      await repeat((i, s) => type(s + "type." + suffix));
      await button("Alternar barra lateral").click();
    }
    await p.locator("textarea.editor").focus();
    for (let i = 0; i < 100; i++) await type("type.burst");
    await delay(800);
    await button("Ler").click();
    await repeat(async (i, s) => {
      await p.locator(".create-menu-button").click();
      await measure(s + "create", async () => {
        await p.getByRole("menuitem", { name: "Nova nota Markdown (.md)", exact: true }).click();
        const elapsed = await p.evaluate(
          async () =>
            (await window.probe.until(() => {
              const el = document.querySelector("textarea.editor");
              return el && !el.readOnly && document.activeElement === el;
            })) - window.probe.click,
        );
        await p.keyboard.press("a");
        if ((await p.locator("textarea.editor").inputValue()) !== "a") throw Error("input");
        return elapsed;
      });
      const file = await p.locator(".tab-item.active .tab-trigger").getAttribute("title");
      await measure(s + "autosave", async () => {
        const until = performance.now() + 5000;
        while ((await fs.readFile(path.join(profile, "Meu caderno", file), "utf8")) !== "a") {
          if (performance.now() > until) throw Error("disk");
          await delay(5);
        }
        return p.evaluate(() => performance.now() - window.probe.input);
      });
      await p.keyboard.press("b");
      await measure(s + "manualSave", async () => {
        const t = performance.now();
        // CDP key presses bypass macOS menu accelerators. Dispatch the exact
        // Cmd+S menu handler so this timer cannot be satisfied by autosave.
        await app.evaluate(({ Menu }) => {
          const item = Menu.getApplicationMenu()
            .items.flatMap((i) => i.submenu?.items || [])
            .find((i) => i.accelerator === "CmdOrCtrl+S");
          if (!item) throw Error("button");
          item.click();
        });
        while ((await fs.readFile(path.join(profile, "Meu caderno", file), "utf8")) !== "ab") {
          if (performance.now() - t > 5000) throw Error("disk");
          await delay(2);
        }
        return performance.now() - t;
      });
    });
  } else if (group === "mixed") {
    const types = {
      note: notes[1],
      pdf: pdfs[0],
      board: boards[0],
      drawing: drawings[0],
      book: books[2],
    };
    const transitions = async (key) => {
      await checkTabs(key === "few" ? 7 : 30);
      await repeat(async (i, s) => {
        for (const [kind, target] of Object.entries(types)) {
          await visit(s + key + "." + kind, target);
        }
        await go(pdfs[1]);
      });
    };
    for (const target of [...Object.values(types), pdfs[1]]) await go(target);
    // A00.md is already open. Use the same starting tab for each cycle.
    await transitions("few");
    for (const file of mixed.filter(
      (f) => f !== notes[0] && f !== pdfs[1] && !Object.values(types).includes(f),
    ))
      await go(file);
    await go(pdfs[1]);
    await transitions("mixed");
    let nextPdf = 0;
    await repeat(async (i, s) => {
      await measure(s + "side", side);
      await visit(s + "fromSide", pdfs[nextPdf]);
      nextPdf = 1 - nextPdf;
    });
    await refocus();
    await visit("afterFocus", notes[0]);
    await snapshot(c, "all");
  } else if (group === "heavy" || group === "small") {
    const target = books[group === "heavy" ? 0 : 1];
    await repeat(async (i, s) => {
      await visit(s + group + ".book", target);
      if (i === 0) {
        await snapshot(c, "visible");
        await deadline(scroll(c));
      }
      await visit(s + group + ".return", notes[0]);
    });
    await visit(group + ".final", target);
    await p.locator(".create-menu-button").click();
    await p.getByRole("menuitem", { name: "Nova nota Markdown (.md)", exact: true }).click();
    await p.waitForFunction(() => document.activeElement?.matches("textarea.editor:not([readonly])"));
    await p.keyboard.press("a");
    if ((await p.locator("textarea.editor").inputValue()) !== "a") throw Error("input");
  } else if (group === "gestures") {
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setIgnoreMouseEvents(true),
    );
    await visit("pdfCold", pdfs[0]);
    await repeat(async (i, s) => {
      await go(notes[1]);
      await visit(s + "pdfWarm", pdfs[0]);
    });
    for (const [w, h] of [
      [1280, 840],
      [800, 600],
    ]) {
      await app.evaluate(
        ({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size),
        [w, h],
      );
      await p.waitForFunction((w) => innerWidth === w, w);
      await go(pdfs[1]);
      await repeat(async (i, s) => {
        await measure(s + "menu." + w, async () => {
          await p.locator(".create-menu-button").click();
          return p.evaluate(
            async () =>
              (await window.probe.until(() => document.querySelector("[role=menuitem]"))) -
              window.probe.click,
          );
        });
        await p.keyboard.press("Escape");
        await measure(s + "shortcut." + w, async () => {
          await p.keyboard.press("Meta+f");
          await p.getByRole("searchbox").waitFor();
          return p.evaluate(() => performance.now() - window.probe.keydown);
        });
        await p.keyboard.press("Escape");
        await p.getByRole("searchbox").waitFor({ state: "detached" });
      });
      await go(boards[w === 1280 ? 0 : 1]);
      await repeat(async (i, s) => {
        const direction = (i + warm) % 2 ? -1 : 1;
        await drag(c, ".board-box-head", s + "drag." + w, direction * 30, direction * 18);
        await drag(c, '[data-direction="se"]', s + "resize." + w, direction * 26, direction * 14);
        await measure(s + "zoom." + w, async () => {
          const old = await p.locator('[data-node-id="n0"]').boundingBox();
          await button("Aumentar zoom").click();
          return p.evaluate(
            async (width) =>
              (await window.probe.until(
                () => document.querySelector('[data-node-id="n0"]').getBoundingClientRect().width > width,
              )) - window.probe.click,
            old.width,
          );
        });
        await button("Diminuir zoom").click();
        await p.evaluate(() => new Promise((ok) => requestAnimationFrame(ok)));
      });
    }
  } else if (group === "idle") {
    await snapshot(c, "before");
    for (let i = 0; i < (full ? 10 : 1); i++) {
      for (const f of mixed.slice(1)) await go(f);
      await checkTabs(30);
      await go(notes[0]);
      for (let j = 0; j < 29; j++) {
        await p.locator(".tab-item:not(.active) .tab-close").last().click();
        await p.waitForFunction((n) => document.querySelectorAll(".tab-item").length === n, 29 - j);
      }
      await checkTabs(1);
      await delay(500);
      await snapshot(c, "closed-" + i);
    }
    await delay(2500);
    let previous = await snapshot(c, "stabilized"),
      start = performance.now();
    const idle = full ? 60 : 3;
    for (let i = 0; i < idle; i++) {
      await delay(1000);
      const processes = await snapshot(c, "idle-" + i);
      const end = performance.now();
      const tabs = processes.filter((m) => m.type === "Tab");
      if (!tabs.length) throw Error("count");
      put(
        "idle.cpu",
        tabs.reduce((sum, m) => {
          const before = previous.find((item) => item.pid === m.pid);
          const seconds = m.seconds - before?.seconds;
          return sum + (Number.isFinite(seconds) ? (seconds * 100000) / (end - start) : m.cpu);
        }, 0),
      );
      previous = processes;
      start = end;
    }
  }
  const { contamination, longTasks } = await p.evaluate(() => ({
    contamination: window.probe.contamination,
    longTasks: window.probe.long,
  }));
  const key = group === "cold" ? group + "." + r.samples["cold.pdf"].length : group;
  (r.diagnostics ??= {})[key] = { contamination, longTasks };
  if (contamination) r.errors.push({ group, code: "stale", count: contamination });
}
