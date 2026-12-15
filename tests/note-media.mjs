import assert from "node:assert/strict";
import { withApp, eventually } from "./app-fixture.mjs";

await withApp(async (c) => {
  const note = "Notas/Pesquisa.md";
  await c.write(note, "Solaris");
  await c.write("Outra.md", "# Outra");
  const p = await c.launch();
  await c.open(note);
  await c.btn("Dividido").click();
  const editor = p.locator("textarea.editor");
  await editor.evaluate((el) => {
    el.focus();
    el.select();
  });
  assert.equal(await editor.inputValue(), "Solaris");
  await editor.press("Meta+b");
  assert.equal(await editor.inputValue(), "**Solaris**");
  await editor.press("Meta+z");
  assert.equal(await editor.inputValue(), "Solaris");
  await editor.evaluate((el) => {
    el.focus();
    el.select();
  });
  await c.btn("Destacar").click();
  await p.locator(".prose mark").waitFor();
  await editor.press("Meta+ArrowDown");
  await editor.press("Enter");
  await p.getByLabel("Largura das novas imagens").selectOption("50");
  await editor.evaluate((el) => {
    const clipboardData = new DataTransfer();
    const bytes = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      ),
      (c) => c.charCodeAt(0),
    );
    clipboardData.items.add(
      new File([bytes], "Minha [foto] #1.png", { type: "image/png" }),
    );
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  const img = p.locator(".prose img");
  await img.waitFor();
  await eventually(async () =>
    assert.equal(await img.evaluate((el) => el.naturalWidth), 1),
  );
  assert.equal(await img.evaluate((el) => el.style.width), "50%");
  await c.btn("Incorporar vídeo ou site").click();
  const url = p.locator(".note-link input").first();
  await url.fill("javascript:alert(1)");
  assert.ok(await c.btn("Inserir").isDisabled());
  await url.fill("https://example.com/");
  await c.btn("Inserir").click();
  assert.equal(await p.locator(".note-site").count(), 0);
  await c.btn("Carregar site").click();
  await p.locator(".note-site").waitFor();
  if (process.env.SOLARIS_LIVE_SITE)
    await p
      .frameLocator(".note-site")
      .getByText(/documentation examples/)
      .first()
      .waitFor();
  await c.shot("site");
  await c.btn("Ocultar site").click();
  await editor.press("Meta+ArrowDown");
  await editor.pressSequentially("https://youtu.be/M7lc1UVf-VE?t=10");
  const player = p.locator('.prose iframe[title="YouTube"]');
  await player.waitFor();
  assert.equal(
    await player.getAttribute("src"),
    "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?start=10",
  );
  if (process.env.SOLARIS_LIVE_YOUTUBE) {
    const frame = p.frameLocator('.prose iframe[title="YouTube"]');
    await frame
      .getByRole("button", {
        name: /^(play|reproduzir)( video| vídeo| \(k\))?$/i,
      })
      .first()
      .click({ timeout: 20000 });
    await eventually(
      async () =>
        assert.ok(
          await frame
            .locator("video")
            .first()
            .evaluate((el) => !el.paused && el.currentTime > 11),
        ),
      30000,
    );
  }
  await c.shot("nota");
  await c.open("Outra.md");
  const saved = await c.read(note);
  assert.match(saved, /Minha%20%5Bfoto%5D%20%231.png/);
  assert.match(saved, /"embed"/);
  await c.open(note);
  await img.waitFor();
  await player.waitFor();
  await c.btn("Carregar site").waitFor();
  await c.open("Outra.md");
  await c.btn("Dividido").click();
  await editor.fill("https://example.org/");
  await c.btn("Carregar site").waitFor();
  await editor.fill("Pesquisa");
  await editor.evaluate((el) => {
    el.select();
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "https://example.org/search?q=test");
    el.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await p
    .locator('.prose a[href="https://example.org/search?q=test"]')
    .waitFor();
  assert.equal(await c.btn("Carregar site").count(), 0);
  await editor.fill("Um\nDois");
  await editor.evaluate((el) => el.select());
  await c.btn("Lista numerada").click();
  assert.equal(await editor.inputValue(), "1. Um\n2. Dois");
  await editor.press("Meta+ArrowDown");
  await editor.press("Enter");
  await c.nav("Notas/Minha [foto] #1.png").dragTo(editor);
  await img.waitFor();
  assert.match(
    await editor.inputValue(),
    /Notas\/Minha%20%5Bfoto%5D%20%231.png/,
  );
  console.log("OK · Formatação, desfazer, imagem, site, YouTube e reabertura.");
});
