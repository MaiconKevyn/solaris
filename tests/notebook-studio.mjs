import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async (c) => {
  const folder = process.env.SOLARIS_NOTEBOOK_DIR || new URL("../desktop/", import.meta.url);
  const names = (await fs.readdir(folder)).filter((name) => name.endsWith(".ipynb")).sort();
  assert.ok(names.length);
  const books = new Map();
  for (const name of names) {
    const text = await fs.readFile(
      typeof folder === "string" ? path.join(folder, name) : new URL(name, folder),
      "utf8",
    );
    books.set(name, text);
    await c.write(name, text);
  }
  const p = await c.launch(),
    button = c.btn;
  const shot = async (name) => {
    await wait(280);
    await c.shot(name);
  };
  const stage = p.locator("dialog.nb-stage");
  const image = stage.locator(".nb-stage-image img");
  const exit = async () => {
    await p.keyboard.press("Escape");
    await stage.waitFor({ state: "detached" });
  };
  const visible = async (el) => el.waitFor({ state: "visible" });
  await c.size(1450, 870);
  for (const [i, name] of names.entries()) {
    await c.open(name);
    await visible(p.locator(".nb-input").first());
    if (!i) await shot("explorar");
    await button("Ler").click();
    assert.equal(await p.locator(".nb-input:visible").count(), 0);
    assert.equal(await button("Executar tudo").count(), 0);
    if (!i) await shot("ler");
    await button("Apresentar").click();
    await visible(stage);
    const step = await stage.locator("output").innerText();
    const laser = stage.locator("canvas.board-laser-overlay.active");
    await p.keyboard.down("l");
    await visible(laser);
    await p.keyboard.down("l"); // Holding the key must not toggle it back off.
    await p.keyboard.up("l");
    assert.ok(await laser.isVisible());
    assert.equal(await stage.locator(".nb-spot").count(), 0);
    await p.keyboard.press("l");
    await laser.waitFor({ state: "detached" });
    assert.equal(await stage.locator("output").innerText(), step);
    if (!i) await shot("intro");
    // Distant outputs can be unmounted, but presentation must still include all plots.
    const count = JSON.parse(books.get(name)).cells.reduce(
      (n, c) =>
        n + (c.outputs?.filter((o) => o.data?.["image/png"] || o.data?.["image/jpeg"]).length || 0),
      0,
    );
    if (JSON.parse(books.get(name)).cells.length <= 16)
      assert.equal(await p.locator(".nb-sheet .nb-plot img").count(), count);
    assert.ok(count > 0);
    let images = 0;
    const size = +(await stage.locator("output span").innerText()).split("/")[1];
    for (let j = 0; j < size; j++) {
      if (j) await p.keyboard.press("ArrowRight");
      await eventually(async () =>
        assert.equal(parseInt(await stage.locator("output").innerText()), j + 1),
      );
      if (await image.count()) {
        await eventually(async () =>
          assert.ok(
            await image.evaluate(
              (img) =>
                img.complete && img.naturalWidth > 0 && img.clientHeight > 0 && img.clientWidth > 0,
            ),
          ),
        );
        if (!images) await shot("grafico-" + i);
        images++;
      }
    }
    assert.equal(images, count);
    await exit();
    await button("Explorar").click();
    await visible(p.locator(".nb-input").first());
    assert.equal(await c.read(name), books.get(name));
    console.log(name, size, "etapas,", images, "gráficos");
  }
  const name = names[0];
  await c.open(name);
  await button("Recolher todos os códigos").click();
  assert.equal(await p.locator(".nb-input:visible").count(), 0);
  await p.locator(".nb-fold").first().click();
  assert.equal(await p.locator(".nb-input:visible").count(), 1);
  await button("Expandir todos os códigos").click();
  await button("Ler").click();
  await button("Estilo do notebook").click();
  await shot("estilo");
  for (const label of ["Minimalista", "Noturno", "Projeção", "Científico", "Editorial"])
    await button(label).click();
  await p.getByLabel("Fonte de Títulos").selectOption("book");
  await p.getByLabel("Tamanho de Markdown").press("ArrowRight");
  await button("Concluir").click();
  assert.equal(
    await p
      .locator(".nb-cell .prose")
      .first()
      .evaluate((el) => getComputedStyle(el).fontSize),
    "19px",
  );
  await c.size(780, 540);
  await shot("compacto");
  await button("Roteiros").click();
  await button("Novo roteiro").click();
  await p.getByLabel("Nome do roteiro").fill("Apresentação curta");
  await button("Incluir célula 1").click();
  const idx =
    JSON.parse(books.get(name)).cells.findIndex((cell) =>
      cell.outputs?.some((out) => out.data?.["image/png"]),
    ) + 1;
  await button("Incluir célula " + idx).click();
  await button("Mover etapa para cima").click();
  await p.getByLabel("Título da etapa").fill("Visão geral");
  await p.getByLabel("Notas do apresentador").fill("Comparar os períodos");
  await p.getByLabel("Exibir código").check();
  await shot("roteiro-compacto");
  await c.size(1450, 870);
  await shot("roteiro");
  await button("Duplicar").click();
  await button("Excluir").click();
  await button("Confirmar exclusão").click();
  await p.getByLabel("Roteiro ativo").selectOption({ label: "Apresentação curta" });
  await button("Salvar e apresentar").click();
  await visible(stage.locator(".cm-editor"));
  await p.keyboard.press("n");
  assert.equal(await stage.locator(".nb-notes").innerText(), "Comparar os períodos");
  await p.keyboard.press("c");
  assert.equal(await stage.locator(".cm-editor").count(), 0);
  await exit();
  await p.locator(".nb-expand").first().click();
  await visible(image);
  await button("Aumentar gráfico").click();
  await button("Ajustar gráfico").click();
  await button("Alternar tela cheia").click();
  await eventually(async () =>
    assert.ok(
      await c.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].isSimpleFullScreen(),
      ),
    ),
  );
  await button("Alternar tela cheia").click();
  await c.size(1450, 870);
  await wait(300);
  await p.keyboard.press("l");
  const canvas = stage.locator("canvas.board-laser-overlay");
  await visible(canvas);
  await p.keyboard.press("s");
  await visible(stage.locator(".nb-spot"));
  await p.keyboard.press("s");
  const pt = async (x, y) => {
    const r = await image.boundingBox();
    await p.mouse.move(r.x + r.width * x, r.y + r.height * y);
  };
  await pt(0.5, 0.5);
  await p.mouse.down();
  await wait(520);
  assert.equal(await stage.locator(".nb-lens").count(), 0);
  await p.mouse.up();
  await pt(0.32, 0.52);
  await p.mouse.down();
  await pt(0.67, 0.52);
  await p.mouse.up();
  assert.equal(await stage.locator(".nb-marks").count(), 0);
  await p.keyboard.press("p");
  await pt(0.6, 0.5);
  await p.mouse.down();
  for (let k = 1; k <= 32; k++) {
    const a = (k * Math.PI) / 16;
    await pt(0.5 + 0.1 * Math.cos(a), 0.5 + 0.14 * Math.sin(a));
  }
  await p.mouse.up();
  assert.equal(await stage.locator(".nb-marks").count(), 0);
  await pt(0.2, 0.2);
  await p.mouse.down();
  await pt(0.6, 0.2);
  await pt(0.6, 0.6);
  await pt(0.2, 0.6);
  await pt(0.2, 0.2);
  await p.mouse.up();
  await wait(1150);
  assert.equal(await stage.locator(".nb-detail, .nb-marks, .nb-lens").count(), 0);
  assert.ok(
    await canvas.evaluate(
      (el) => !el.getContext("2d").getImageData(0, 0, el.width, el.height).data.some(Boolean),
    ),
  );
  await shot("laser-limpo");
  await p.keyboard.press("Escape");
  await canvas.waitFor({ state: "detached" });
  await exit();
  await c.close();
  const reopened = await c.launch();
  await c.open(name);
  await visible(reopened.locator(".nb-frame").first());
  assert.equal(await reopened.locator(".nb-marks").count(), 0);
  assert.ok(
    await reopened.evaluate(
      () =>
        !Object.values(JSON.parse(localStorage.getItem("solaris:view-state:v1"))).some((vault) =>
          Object.values(vault).some((entry) => entry.notebook?.marks?.length),
        ),
    ),
  );
  assert.equal(await button("Ler").getAttribute("aria-pressed"), "true");
  assert.equal(await reopened.locator(".notebook").getAttribute("data-theme-nb"), "editorial");
  await button("Apresentar").click();
  await visible(reopened.locator(".nb-stage .cm-editor"));
  assert.equal(await reopened.locator(".nb-stage>h2").innerText(), "Visão geral");
  await reopened.keyboard.press("n");
  assert.equal(await reopened.locator(".nb-notes").innerText(), "Comparar os períodos");
  await reopened.keyboard.press("Escape");
  for (const [file, original] of books) assert.equal(await c.read(file), original);
  console.log("OK · modos, temas, roteiros, laser temporário, tela cheia, reabertura e originais");
});
