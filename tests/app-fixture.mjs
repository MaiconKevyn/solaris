import { _electron } from "playwright-core";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

export const project = fileURLToPath(new URL("../", import.meta.url));
export const evidence = process.env.SOLARIS_EVIDENCE;
export async function eventually(fn, timeout = 9000) {
  const limit = Date.now() + timeout;
  for (;;) {
    try {
      return await fn();
    } catch (e) {
      if (Date.now() >= limit) throw e;
    }
    await wait(50);
  }
}
export async function withApp(test) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "solaris-qa-"));
  const root = path.join(profile, "Meu caderno");
  await fs.mkdir(root);
  if (evidence) await fs.mkdir(evidence, { recursive: true });
  const errors = [];
  const ctx = {
    profile,
    root,
    async write(file, content, dir = root) {
      const target = path.join(dir, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, content);
    },
    read: (file, dir = root) => fs.readFile(path.join(dir, file), "utf8"),
    async launch() {
      const binary = process.env.SOLARIS_BINARY;
      ctx.app = await _electron.launch({
        args: binary ? [] : [project],
        executablePath: binary || createRequire(import.meta.url)("electron"),
        env: { ...process.env, SOLARIS_PROFILE: profile },
      });
      assert.equal(
        await ctx.app.evaluate(({ app }) => app.getPath("userData")),
        profile,
      );
      const p = (ctx.page = await ctx.app.firstWindow());
      p.setDefaultTimeout(10000);
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.error(e);
      });
      await p.locator(".create-menu-button:enabled").waitFor();
      return p;
    },
    async close() {
      if (!ctx.app) return;
      const app = ctx.app;
      await Promise.all([
        app.waitForEvent("close", { timeout: 15000 }),
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].close(),
        ),
      ]);
      ctx.app = null;
    },
    btn: (name) => ctx.page.getByRole("button", { name, exact: true }),
    nav: (name) => ctx.page.locator("nav").getByTitle(name, { exact: true }),
    async open(name) {
      await ctx.nav(name).click();
      await ctx.page.waitForFunction(
        (n) =>
          document.querySelector(".tab-item.active .tab-trigger")?.title ===
            n && !document.querySelector(".create-menu-button")?.disabled,
        name,
      );
    },
    async fileAction(name) {
      await ctx.btn("Criar ou importar").click();
      await ctx.page.getByRole("menuitem", { name, exact: true }).click();
    },
    async choose(dir) {
      await ctx.app.evaluate(({ dialog }, folder) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [folder],
        });
      }, dir);
      const old = await ctx.page.evaluate(
        async () => (await window.solaris.current()).id,
      );
      await ctx.btn("Configurações").click();
      await ctx.page.getByRole("tab", { name: "Importação" }).click();
      await ctx.btn("Abrir outro caderno").click();
      await ctx.page.waitForFunction(
        (id) =>
          document.querySelector(".vault-sidebar")?.dataset.vaultId &&
          document.querySelector(".vault-sidebar").dataset.vaultId !== id &&
          !document.querySelector(".create-menu-button").disabled,
        old,
      );
    },
    async size(width, height) {
      await ctx.app.evaluate(
        ({ BrowserWindow }, wh) =>
          BrowserWindow.getAllWindows()[0].setSize(...wh),
        [width, height],
      );
      await ctx.page.waitForFunction(
        ([w, h]) => innerWidth === w && innerHeight === h,
        [width, height],
      );
      await ctx.page.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => done())),
          ),
      );
    },
    async shot(name) {
      if (!evidence) return;
      await ctx.page.mouse.move(3, 3);
      await ctx.page.screenshot({
        path: path.join(evidence, name + ".png"),
        scale: "css",
      });
    },
  };
  try {
    await test(ctx);
    await ctx.close();
    assert.deepEqual(errors, []);
  } catch (err) {
    console.error(
      "Último estado",
      await ctx.page
        ?.locator("body")
        .innerText({ timeout: 1500 })
        .then((s) => s.slice(0, 750))
        .catch(() => ""),
    );
    await ctx.shot("falha").catch(() => {});
    throw err;
  } finally {
    await ctx.app?.close().catch(() => {});
    await fs.rm(profile, { recursive: true, force: true });
  }
}
