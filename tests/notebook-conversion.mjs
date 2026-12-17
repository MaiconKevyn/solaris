import assert from "node:assert/strict";
import { eventually, withApp } from "./app-fixture.mjs";

await withApp(async (c) => {
  const file = "Weather.ipynb";
  const weather = {
    id: "weather",
    cell_type: "code",
    source: ["## 2 / Weather Source\n", "\n**NOWCAST**"],
    metadata: { collapsed: true, tags: ["test"] },
    execution_count: 75,
    outputs: [{ output_type: "stream", name: "stdout", text: "old output" }],
  };
  const neighbor = { ...weather, id: "neighbor", source: "print('old output')" };
  const cells = [neighbor, weather];
  await c.write(file, JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells }));
  const page = await c.launch();
  await c.open(file);
  const cell = page.locator("#cell-weather");
  const toggle = async (name = "Converter em Markdown") => {
    await cell.hover();
    await cell.getByRole("button", { name, exact: true }).click();
  };
  const saved = (expected) => eventually(async () => {
    assert.deepEqual(JSON.parse(await c.read(file)).cells, [neighbor, expected]);
  });
  await toggle();
  await c.btn("Cancelar").click();
  await toggle();
  await c.btn("Converter esta célula").click();
  await cell.locator("h2").waitFor();
  const { execution_count, outputs, ...rest } = weather;
  const markdown = { ...rest, cell_type: "markdown" };
  await saved(markdown);
  await c.btn("Desfazer conversão").click();
  await saved(weather);
  await toggle();
  await c.btn("Converter esta célula").click();
  await toggle("Converter em código");
  await cell.locator(".cm-content").press("Meta+ArrowDown");
  await page.keyboard.insertText("!");
  await c.btn("Desfazer conversão").waitFor({ state: "detached" });
  markdown.source = weather.source.join("") + "!";
  await toggle();
  await cell.locator("h2").waitFor();
  await saved(markdown);
  await c.close();
  await c.launch();
  await c.open(file);
  assert.match(await c.page.locator("#cell-weather h2").innerText(), /Weather Source/);
});
