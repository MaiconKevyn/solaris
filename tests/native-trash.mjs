import { withApp } from "./app-fixture.mjs";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

// Explicit smoke test on a unique disposable note. Leave the Trash itself untouched.
await withApp(async (c) => {
  const file = "Solaris-QA-" + randomUUID() + ".md";
  await c.write(file, "# Teste descartável da Lixeira do Solaris");
  const p = await c.launch();
  await c.nav(file).click({ button: "right" });
  await p.getByRole("menuitem", { name: "Mover para Lixeira" }).click();
  await p
    .getByRole("alert")
    .filter({ hasText: "Movido para a Lixeira" })
    .waitFor();
  assert.equal(await c.nav(file).count(), 0);
  await assert.rejects(c.read(file), { code: "ENOENT" });
  console.log("01 · macOS confirmou shell.trashItem no perfil de teste", file);
});
