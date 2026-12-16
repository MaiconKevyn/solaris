import { withApp, eventually } from "./app-fixture.mjs";
import assert from "node:assert/strict";
import path from "node:path";
await withApp(async (c) => {
  const { btn, read, write, open } = c;
  const B = path.join(c.profile, "outra", "Meu caderno");
  await write("Agenda.md", "# Agenda\n\nTexto anterior");
  await write("Agenda.md", "# Vazia", B);
  await write("Quadro.sboard", '{"nodes":[],"edges":[]}');
  let p = await c.launch();
  await p.context().setOffline(true);
  await btn("Editar").click();
  await p.locator(".editor").fill("# Agenda\n\nCorreção de hoje");
  await btn("Histórico local").click();
  await p.locator(".history-compare mark").first().waitFor();
  assert.deepEqual(await p.locator(".history-compare mark").allTextContents(), [
    "Texto anterior",
    "Correção de hoje",
  ]);
  await c.shot("historico");
  await btn("Restaurar como cópia").click();
  await c.nav("Agenda (restaurada).md").waitFor();
  assert.equal(await read("Agenda.md"), "# Agenda\n\nCorreção de hoje");
  assert.equal(
    await read("Agenda (restaurada).md"),
    "# Agenda\n\nTexto anterior",
  );
  await open("Quadro.sboard");
  await btn("+ Box Markdown").click();
  await btn("Histórico local").click();
  await btn("Restaurar como cópia").click();
  await c.nav("Quadro (restaurada).sboard").waitFor();
  assert.equal(JSON.parse(await read("Quadro.sboard")).nodes.length, 1);
  assert.equal(
    JSON.parse(await read("Quadro (restaurada).sboard")).nodes.length,
    0,
  );
  await p.evaluate(async () => {
    const api = window.solaris,
      { id } = await api.current();
    let doc = await api.read(id, "Agenda.md");
    for (const word of ["A", "B", "C"])
      doc = await api.save(id, "Agenda.md", word.repeat(700000), doc.revision);
  });
  await btn("Histórico local").click();
  await p.locator("summary").click();
  await p.locator('[name="mb"]').fill("1");
  await p.locator('[name="days"]').fill("7");
  await btn("Aplicar limites").click();
  const stats = () =>
    p.evaluate(async () => {
      const api = window.solaris;
      return api.historyList((await api.current()).id, "Agenda.md");
    });
  await eventually(async () => {
    const s = await stats();
    assert.equal(s.versions.length, 1);
    assert.equal(s.used, 700000);
    assert.equal(s.options.days, 7);
  });
  await btn("Fechar").click();
  p = await c.launchLegacy(B);
  assert.equal((await stats()).versions.length, 0);
  p = await c.launchLegacy(c.root);
  assert.equal((await stats()).versions.length, 1);
  console.log(
    "19 · sem rede, nota e quadro, cópias, retenção, cota e isolamento",
  );
});
