const { test } = require("node:test");
const assert = require("node:assert/strict");

test("paletas de caixas e canvas mantêm tons únicos do claro ao escuro", async () => {
  const { fills, borders, inks, papers, favorites, luminance } = await import(
    "../src/drawingColors.mjs"
  );
  assert.equal(fills[0], "transparent");
  assert.equal(borders.length, 12);
  assert.equal(inks.length, 12);
  for (const [palette, columns] of [
    [fills, 12],
    [papers, 8],
  ]) {
    assert.equal(palette.length, columns * 6);
    assert.equal(new Set(palette).size, palette.length);
    palette.forEach((color, i) => {
      if (color === "transparent") return;
      assert.match(color, /^#[0-9a-f]{6}$/);
      const above = palette[i - columns];
      if (above && above !== "transparent") assert.ok(luminance(above) > luminance(color), color);
    });
  }
  for (const preset of favorites) {
    assert.ok(fills.includes(preset.backgroundColor));
    assert.ok(borders.includes(preset.strokeColor));
    assert.ok(inks.includes(preset.ink));
  }
});
