import { _electron as electron } from "playwright-core";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";

const project = fileURLToPath(new URL("../", import.meta.url));
const profile = await mkdtemp(path.join(tmpdir(), "solaris-desktop-"));
const vault = path.join(profile, "Meu caderno");
let app;
const failures = [];
async function launch() {
  app = await electron.launch({
    args: process.env.SOLARIS_BINARY ? [] : [project],
    executablePath:
      process.env.SOLARIS_BINARY || createRequire(import.meta.url)("electron"),
    env: { ...process.env, SOLARIS_PROFILE: profile },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => {
    failures.push(e.message);
    console.error(e);
  });
  return page;
}
async function eventually(check) {
  let error;
  for (let i = 0; i < 75; i++) {
    try {
      await check();
      return;
    } catch (e) {
      error = e;
      await wait(100);
    }
  }
  throw error;
}
try {
  let page = await launch();
  await page
    .getByRole("heading", { name: "Primeiros passos", exact: true })
    .waitFor();
  await page.locator("figure svg[role], figure div svg").first().waitFor();
  await page.getByRole("link", { name: "Primeiros passos" }).click();
  await page.getByRole("button", { name: "Nova nota", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Nome", exact: true })
    .fill("Teste local");
  await page.getByRole("button", { name: "Criar", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Editor Markdown" });
  await editor.fill("# Texto salvo\n\nOlá, Solaris.");
  await page.getByRole("button", { name: "Ler", exact: true }).click();
  await page.getByRole("heading", { name: "Texto salvo" }).waitFor();
  await eventually(async () =>
    assert.match(
      await readFile(path.join(vault, "Teste local.md"), "utf8"),
      /Olá, Solaris/,
    ),
  );
  await writeFile(path.join(vault, "Teste local.md"), "Alteração externa");
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await editor.fill("Minha cópia local");
  await page.getByRole("alert").filter({ hasText: "conflito" }).waitFor();
  assert.equal(
    await readFile(path.join(vault, "Teste local.md"), "utf8"),
    "Alteração externa",
  );
  await page.getByRole("button", { name: "Dispensar aviso" }).click();
  await page.getByRole("button", { name: "Aparência", exact: true }).click();
  await page.getByLabel("Tema", { exact: true }).selectOption("dark");
  await page.getByRole("button", { name: "Fechar", exact: true }).click();
  await page.getByRole("button", { name: "Novo desenho", exact: true }).click();
  await page.getByRole("textbox", { name: "Nome", exact: true }).fill("Mapa");
  await page.getByRole("button", { name: "Criar", exact: true }).click();
  const canvas = page.locator("canvas.interactive");
  await canvas.waitFor();
  await page
    .locator("label")
    .filter({ has: page.getByTestId("toolbar-rectangle") })
    .click();
  const bounds = await canvas.boundingBox();
  await page.mouse.move(
    bounds.x + bounds.width * 0.4,
    bounds.y + bounds.height * 0.4,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width * 0.6,
    bounds.y + bounds.height * 0.6,
    { steps: 8 },
  );
  await page.mouse.up();
  const drawing = path.join(vault, "Mapa.excalidraw");
  await eventually(async () =>
    assert.equal(
      JSON.parse(await readFile(drawing, "utf8")).elements[0]?.type,
      "rectangle",
    ),
  );
  await page.getByRole("button", { name: "Teste local", exact: true }).click();
  await page.getByRole("button", { name: "Mapa", exact: true }).click();
  await canvas.waitFor();
  await page.getByRole("button", { name: "Teste local", exact: true }).click();
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await editor.fill("Última edição antes de fechar");
  await Promise.all([
    app.waitForEvent("close", { timeout: 10000 }),
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].close(),
    ),
  ]);
  assert.equal(
    await readFile(path.join(vault, "Teste local.md"), "utf8"),
    "Última edição antes de fechar",
  );
  page = await launch();
  await page.getByRole("button", { name: "Teste local", exact: true }).click();
  await page
    .getByText("Última edição antes de fechar", { exact: true })
    .waitFor();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  const existing = path.join(profile, "Cofre existente");
  await mkdir(path.join(existing, ".obsidian"), { recursive: true });
  await writeFile(path.join(existing, ".obsidian", "app.json"), "{}");
  await writeFile(path.join(existing, "Índice.md"), "# Meu índice");
  const image = path.join(profile, "Foto.png");
  await writeFile(
    image,
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFMkAAAAASUVORK5CYII=",
      "base64",
    ),
  );
  // Only replace the OS picker. The actual buttons, IPC and disk operations run normally.
  await app.evaluate(
    ({ dialog }, [directory, source]) => {
      dialog.showOpenDialog = async (_window, options) => ({
        canceled: false,
        filePaths: [
          options.properties.includes("openDirectory") ? directory : source,
        ],
      });
    },
    [existing, image],
  );
  await page.locator("button.vault").click();
  await page.getByRole("heading", { name: "Meu índice" }).waitFor();
  await page.getByRole("button", { name: "Importar arquivos" }).click();
  await page.getByRole("button", { name: "Foto.png", exact: true }).click();
  await page.getByRole("img", { name: "Foto.png" }).waitFor();
  await page.getByRole("button", { name: "Nova pasta" }).click();
  await page
    .getByRole("textbox", { name: "Nome", exact: true })
    .fill("Projetos");
  await page.getByRole("button", { name: "Criar", exact: true }).click();
  await page.getByRole("button", { name: "Projetos", exact: true }).waitFor();
  assert.equal(
    await readFile(path.join(existing, ".obsidian/app.json"), "utf8"),
    "{}",
  );
  assert.equal(
    JSON.parse(await readFile(path.join(profile, "vault.json"), "utf8")).root,
    await (await import("node:fs/promises")).realpath(existing),
  );
  assert.deepEqual(failures, []);
  console.log(
    "OK · Markdown, Mermaid, wikilink, autosave, conflito, Excalidraw, preferências e reabertura.",
  );
} finally {
  if (app) await app.close().catch(() => {});
  await rm(profile, { recursive: true, force: true });
}
