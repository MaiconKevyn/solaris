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
