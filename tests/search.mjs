import { withApp, eventually } from "./app-fixture.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

await withApp(async (c) => {
  const { write, btn } = c;
  for (let d = 0; d < 100; d++) {
    const dir = "Pasta" + String(d).padStart(2, "0");
    await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        write(dir + "/" + i + ".md", "# Nota " + i + "\n\nRepetição"),
      ),
    );
  }
  const lines = [
    "# Pesquisa",
    "",
    ...Array(90).fill("Trecho anterior\n").join("\n").split("\n"),
    "resultado-azul",
    "",
    ...Array(20).fill("outro\n"),
  ];
  assert.equal(lines[182], "resultado-azul");
  await write("Pesquisa.md", lines.join("\n"));
  await write("Projeto.md", "resultado-azul");
  await write(
    "Tarefas.md",
    "## Tarefas\n\n\n\n- [ ] Repetida\n  - [ ] Repetida\n- [ ] Repetida\n\n~~~\n- [ ] Repetida\n~~~\n",
  );
  const p = await c.launch();
  const tree = p.locator("nav");
  assert.ok((await p.locator(".entry-row").count()) < 80);
  await c.nav("Pasta00").waitFor();
  await tree.evaluate((n) => (n.scrollTop = n.scrollHeight));
  await c.nav("Pasta99/49.md").waitFor();
  await tree.evaluate((n) => (n.scrollTop = 0));
  await c.nav("Pasta00").click();
  assert.equal(await c.nav("Pasta00/0.md").count(), 0);
  await c.nav("Pasta00").click();
  await c.nav("Pasta00/0.md").waitFor();
  await btn("Conteúdo").click();
  const input = p.locator(".search input");
  assert.ok(await input.evaluate((el) => el === document.activeElement));
  await input.fill("resultado-azul");
  await p.getByText("Buscando…").waitFor();
  assert.equal(
    await p.getByText("Nenhum trecho encontrado neste Book.").count(),
    0,
  );
  const row = p.locator(".search-hit").filter({ hasText: "L183" });
  await row.click();
  const check = async () => {
    await eventually(async () =>
      assert.ok(
        await p.evaluate(() => {
          const el = document.querySelector(".paper [data-search-line='183']");
          const r = el?.getBoundingClientRect(),
            paper = document.querySelector(".paper").getBoundingClientRect();
          return (
            r &&
            r.top >= paper.top &&
            r.bottom <= paper.bottom &&
            CSS.highlights.has("solaris-hit")
          );
        }),
      ),
    );
  };
  await check();
  await c.shot("resultado-183");
  await btn("Dividido").click();
  await p.locator(".paper").evaluate((el) => (el.scrollTop = 0));
  await input.press("ArrowDown");
  await input.press("ArrowUp");
  await input.press("Enter");
  await check();
  await eventually(async () =>
    assert.equal(
      await p
        .locator(".editor")
        .evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)),
      "resultado-azul",
    ),
  );
  await input.fill("Repetição");
  await p.locator(".more-results").waitFor();
  assert.equal(await p.locator(".search-hit").count(), 60);
  await p.locator(".more-results").click();
  await eventually(async () =>
    assert.equal(await p.locator(".search-hit").count(), 120),
  );
  const search = (q) =>
    p.evaluate(async (q) => {
      const api = window.solaris;
      return api.searchContent((await api.current()).id, q);
    }, q);
  await write("Externo.md", "Mudança em disco");
  await eventually(async () =>
    assert.equal((await search("Mudança em disco")).length, 1),
  );
  await write("Externo.md", "Conteúdo novo");
  await eventually(async () =>
    assert.equal((await search("Mudança em disco")).length, 0),
  );
  await fs.rename(
    path.join(c.root, "Externo.md"),
    path.join(c.root, "Nota externa.md"),
  );
  await eventually(async () =>
    assert.equal((await search("Conteúdo novo"))[0]?.name, "Nota externa.md"),
  );
  await fs.unlink(path.join(c.root, "Nota externa.md"));
  await eventually(async () =>
    assert.equal((await search("Conteúdo novo")).length, 0),
  );
  console.log(
    "06–09 · 5000 notas, extremos, L183, setas, paginação e alterações externas",
  );
  await input.fill("Tarefas");
  await btn("Nome").click();
  await c.open("Tarefas.md");
  const tasks = p.locator(".prose input[type=checkbox]");
  assert.equal(await tasks.count(), 3);
  const initial = await c.read("Tarefas.md");
  await tasks.nth(1).click();
  await eventually(async () =>
    assert.equal(
      await c.read("Tarefas.md"),
      initial.replace("  - [ ]", "  - [x]"),
    ),
  );
  await btn("Desfazer tarefa").click();
  await eventually(async () =>
    assert.equal(await c.read("Tarefas.md"), initial),
  );
  await btn("Dividido").click();
  await tasks.first().click();
  await btn("Desfazer tarefa").click();
  await tasks.nth(2).click();
  await input.fill("Projeto");
  await c.open("Projeto.md");
  await input.fill("Tarefas");
  await c.open("Tarefas.md");
  assert.ok(await tasks.nth(2).isChecked());
  assert.equal(
    await c.read("Tarefas.md"),
    initial.replace("- [ ] Repetida\n\n~~~", "- [x] Repetida\n\n~~~"),
  );
  console.log(
    "16 · tarefas aninhadas, repetidas, desfazer, código e reabertura",
  );
});
