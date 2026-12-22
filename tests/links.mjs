import { withApp, eventually } from "./app-fixture.mjs";
import assert from "node:assert/strict";

await withApp(async (c) => {
  const { btn, open, read, write } = c;
  const source =
    "[[Pesquisa#Síntese|ler estudo]]\n\n[Veja](Dados/Pesquisa.md#parte)\n\n[[Igual|qual?]]\n\n[[Notas/Próxima|próxima]]\n\n" +
    "~~~md\n[[Pesquisa]]\n~~~\n\n" +
    "\x60[[Pesquisa]]\x60";
  await write("Origem.md", source);
  await write("Dados/Pesquisa.md", "# Pesquisa\n\n[Origem](../Origem.md)");
  await write("Dados/Igual.md", "# A");
  await write("DOIS/Igual.md", "# B");
  await write(
    "Mapa.sboard",
    JSON.stringify({
      nodes: [
        { type: "markdown", text: "[[Pesquisa]]" },
        { type: "file", file: "Dados/Pesquisa.md" },
      ],
      edges: [],
    }),
  );
  const p = await c.launch();
  const rename = async (name) => {
    const field = p.getByRole("textbox", { name: "Título do arquivo" });
    await field.fill(name);
    await field.press("Enter");
    await btn("Mover e atualizar links").waitFor();
  };
  await open("Dados/Pesquisa.md");
  await rename("Ação nova");
  await c.shot("links");
  await btn("Mover e atualizar links").click();
  await btn("Desfazer mudança").waitFor();
  assert.match(
    await read("Origem.md"),
    /\[\[\/Dados\/Ação nova#Síntese\|ler estudo\]\]/,
  );
  const nodes = JSON.parse(await read("Mapa.sboard")).nodes;
  assert.equal(nodes[1].file, "Dados/Ação nova.md");
  assert.equal(nodes[0].text, "[[/Dados/Ação nova]]");
  await btn("Desfazer mudança").click();
  await c.nav("Dados/Pesquisa.md").waitFor();
  assert.equal(await read("Origem.md"), source);
  await rename("Ação nova");
  await write("Origem.md", source + "\nexterno");
  await btn("Mover e atualizar links").click();
  await p
    .locator("dialog")
    .getByText(/mudou no disco/)
    .waitFor();
  assert.equal(await read("Origem.md"), source + "\nexterno");
  assert.ok(await read("Dados/Pesquisa.md"));
  await btn("Cancelar").click();
  await c.nav("Dados").click({ button: "right" });
  await p.getByRole("menuitem", { name: "Renomear / Mover…" }).click();
  await p.getByLabel("Novo nome", { exact: true }).fill("Material");
  await btn("Renomear / Mover").click();
  await btn("Mover e atualizar links").click();
  await c.nav("Material/Pesquisa.md").waitFor();
  assert.match(await read("Origem.md"), /Material\/Pesquisa.md#parte/);
  await rename("Ação nova");
  await btn("Mover e atualizar links").click();
  await c.nav("Material/Ação nova.md").waitFor();
  const current = await read("Origem.md");
  assert.match(current, /Material\/A%C3%A7%C3%A3o%20nova.md#parte/);
  assert.ok(
    current.includes("[[Igual|qual?]]") &&
      current.endsWith(source.slice(source.indexOf("~~~")) + "\nexterno"),
  );
  await btn("Alternar índice e backlinks").click();
  await eventually(async () =>
    assert.equal(await p.locator(".backlink-item").count(), 2),
  );
  for (const title of ["Veja", "ler estudo"]) {
    await open("Origem.md");
    await p.getByRole("link", { name: title }).click();
    await p
      .locator(".tab-item.active")
      .getByTitle("Material/Ação nova.md")
      .waitFor();
  }
  console.log(
    "12 · apelido, âncora, acento, código, pasta, quadro, backlinks, conflito e reversão",
  );
  await open("Origem.md");
  await p.getByRole("link", { name: "qual?" }).click();
  await p.locator(".link-prompt").getByText("DOIS/Igual.md").click();
  await p.getByRole("heading", { name: "B", exact: true }).waitFor();
  await open("Origem.md");
  await p.getByRole("link", { name: "próxima" }).click();
  await btn("Criar nota").click();
  await p.locator(".editor").waitFor();
  assert.equal(await read("Notas/Próxima.md"), "# Próxima\n\n");
  await p.locator(".backlink-item").filter({ hasText: "Origem" }).waitFor();
  await p.locator(".editor").press("End");
  await p.keyboard.type("[[Orig");
  await p.keyboard.press("Enter");
  await eventually(async () =>
    assert.match(await read("Notas/Próxima.md"), /\[\[\/Origem.md\]\]/),
  );
  console.log(
    "17 · caminhos ambíguos, criação direta, referência de volta e sugestão",
  );
});

await withApp(async (c) => {
  const stem = "Relatorio_" + "Indicadores_regionais_".repeat(9) + "2026";
  const original = stem + ".md";
  const folder = "Projetos/" + "Estudos da biblioteca regional ".repeat(4).trim();
  const next = "Resultados_" + "Municipios_".repeat(17) + "2027.md";
  const reference = `[[/${original}]]`;
  await c.write(original, "# Dados");
  await c.write("Origem.md", reference);
  await c.write(folder + "/Nota.md", "# Nota");
  await c.write("Projetos.2026/Estudo.v2.MD", "# Estudo");
  await c.write("LEIAME", "Texto");
  const p = await c.launch();
  await c.size(780, 540);
  const dialog = p.locator("dialog[open]");
  const name = dialog.getByRole("textbox", { name: "Novo nome" });
  async function manage(path, selected) {
    await c.nav(path).click({ button: "right" });
    await p.getByRole("menuitem", { name: "Renomear / Mover…" }).click();
    await name.waitFor();
    assert.ok(await name.evaluate((el) => el === document.activeElement));
    assert.equal(await name.evaluate((el) =>
      el.value.slice(el.selectionStart, el.selectionEnd)), selected);
  }
  async function checkControls(container) {
    const clipped = await container.evaluate((box) => {
      const bounds = box.getBoundingClientRect();
      return [...box.querySelectorAll("button, select, textarea, input")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.left < bounds.left || r.right > bounds.right ||
            r.top < bounds.top || r.bottom > bounds.bottom ||
            !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        })
        .map((el) => el.getAttribute("aria-label") || el.textContent);
    });
    assert.deepEqual(clipped, []);
    assert.ok(await container.evaluate((el) => el.scrollWidth <= el.clientWidth));
  }

  await manage(original, stem);
  assert.equal(await name.inputValue(), original);
  await checkControls(dialog);
  assert.ok(await name.evaluate((el) =>
    el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1));
  await c.shot("renomear-nome-longo");
  await name.fill("Outra\nnota.md");
  assert.equal(await name.inputValue(), "Outranota.md");
  await name.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await manage(original, stem);
  await name.fill(next);
  await dialog.getByRole("combobox").selectOption({ label: folder });
  await checkControls(dialog);
  await name.press("Enter");
  await c.btn("Mover e atualizar links").waitFor();
  await checkControls(dialog);
  await c.shot("renomear-referencias");
  await c.btn("Mover e atualizar links").click();
  await c.btn("Desfazer mudança").waitFor();
  await checkControls(p.locator(".notice"));
  assert.equal(await c.read(folder + "/" + next), "# Dados");
  assert.equal(await c.read("Origem.md"), `[[/${folder}/${next}]]`);
  await c.btn("Desfazer mudança").click();
  await c.nav(original).waitFor();
  assert.equal(await c.read("Origem.md"), reference);
  console.log("Renomeação com nomes e pastas longos, revisão de links e desfazer");

  for (const path of ["LEIAME", "Projetos.2026"]) {
    await manage(path, path);
    await p.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
  }
  await manage("Projetos.2026/Estudo.v2.MD", "Estudo.v2");
  await p.keyboard.type("Resumo");
  assert.equal(await name.inputValue(), "Resumo.MD");
  await p.keyboard.press("Enter");
  await c.nav("Projetos.2026/Resumo.MD").waitFor();
  assert.equal(await c.read("Projetos.2026/Resumo.MD"), "# Estudo");
  console.log("Seleção inicial do nome e renomeação por teclado preservando a extensão");
});
