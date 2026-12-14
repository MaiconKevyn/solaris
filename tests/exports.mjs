import { withApp, evidence } from "./app-fixture.mjs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

await withApp(async (c) => {
  const { write, open, btn } = c;
  await write(
    "Caderno.md",
    [
      "# Caderno",
      "- [x] Concluído\n- [ ] Revisar",
      "| Etapa | Prazo |\n| --- | --- |\n| Teste | Sexta |",
      "[[Pesquisa|Estudo]] · [Site](https://example.com)",
      "![Marca](marca.svg)",
      "~~~mermaid\nflowchart LR\n  A[Ideia] --> B[Resultado]\n~~~",
    ].join("\n\n"),
  );
  await write("Pesquisa.md", "# Referência");
  await write(
    "marca.svg",
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="32"><rect width="80" height="32" fill="#38765d"/></svg>',
  );
  const layouts = ["canvas", "pages", "grid"];
  const titles = ["Primeira etapa", "Segunda etapa"];
  for (const layout of layouts)
    for (const ink of [0, 1]) {
      const marks = ink
        ? [
            {
              id: "m",
              kind: "highlighter",
              color: "#ffbc00",
              width: 14,
              opacity: 0.55,
              points: [
                [15, 95],
                [122, 95],
              ],
            },
          ]
        : [];
      const nodes = [
        {
          id: "a",
          type: "markdown",
          title: titles[0],
          x: 36,
          y: 52,
          width: 320,
          height: 230,
          text: "## Pergunta\n\nQuais são os dados?",
          annotations: marks,
          markdownZoom: 1.15,
        },
        {
          id: "b",
          type: "youtube",
          title: titles[1],
          x: 470,
          y: 110,
          width: 320,
          height: 230,
          videoUrl: "https://youtu.be/dQw4w9WgXcQ",
        },
        {
          id: "s",
          type: "sticky",
          x: 36, y: 360, width: 320, height: 220,
          title: "Post-it", file: "Pesquisa.pdf", sourcePage: 3,
          quote: "Trecho de estudo", text: "Conferir a fonte",
        },
      ];
      await write(
        layout + ink + ".sboard",
        JSON.stringify({
          nodes,
          layout,
          edges: [
            { id: "ab", fromNode: "a", toNode: "b", label: "VINCULO-X9", color: "#168759", direction: "both", dashed: true },
          ],
          [layout === "grid" ? "gridAnnotations" : "annotations"]: marks.map(
            (m) => ({
              ...m,
              points: [
                [370, 12],
                [430, 12],
              ],
            }),
          ),
        }),
      );
    }
  const p = await c.launch();
  await p.context().setOffline(true);
  const folder = evidence || c.profile;
  const samples = new Set();
  async function output(file, stem, format, mode) {
    await open(file);
    if (mode) await btn(mode).click();
    if (!mode && format === "html") {
      await p.locator(".board-box").first().waitFor();
      await c.shot("fonte-" + stem);
    }
    await btn("Exportar").click();
    await p.getByLabel("Formato de exportação").selectOption(format);
    await p.locator("dialog input").first().fill(stem);
    await p.locator("dialog .primary").click();
    await p.locator("dialog").waitFor({ state: "detached", timeout: 35000 });
    const out = stem + "." + format;
    await c.nav(out).waitFor();
    const dest = path.join(folder, out);
    await fs.copyFile(path.join(c.root, out), dest);
    if (format === "html") return fs.readFile(dest, "utf8");
    const text = execFileSync("pdftotext", [dest, "-"], { encoding: "utf8" });
    const image = execFileSync(
      "pdftoppm",
      ["-r", "75", "-png", "-singlefile", dest],
      { maxBuffer: 1e7 },
    );
    await fs.writeFile(path.join(folder, stem + ".png"), image);
    if (mode) samples.add(createHash("sha256").update(image).digest("hex"));
    return text;
  }
  for (const mode of ["Ler", "Editar", "Dividido"]) {
    const html = await output("Caderno.md", "nota-" + mode, "html", mode);
    for (const s of [
      "<table",
      'type="checkbox"',
      'checked=""',
      'href="Pesquisa.md"',
      "https://example.com",
      "data:image/svg+xml;base64",
      "<svg",
    ])
      assert.ok(html.includes(s), s);
    assert.doesNotMatch(html, /<button/);
    const pdf = await output("Caderno.md", "nota-" + mode, "pdf", mode);
    for (const s of [
      "Caderno",
      "Revisar",
      "Estudo",
      "Teste",
      "Sexta",
      "Ideia",
      "Resultado",
    ])
      assert.ok(pdf.includes(s), pdf);
    console.log("13", mode);
  }
  assert.equal(samples.size, 1, "PDFs com renderizações distintas");
  for (const layout of layouts)
    for (const ink of [0, 1]) {
      const stem = layout + ink;
      const html = await output(stem + ".sboard", stem, "html");
      assert.equal(
        html.match(/data-solaris-annotations=""/g)?.length || 0,
        2 * ink,
      );
      assert.ok(html.includes("Vídeo externo"));
      for (const text of ["Pesquisa.pdf · p. 3", "Trecho de estudo", "Conferir a fonte"]) assert.ok(html.includes(text));
      for (const value of ["VINCULO-X9", 'class="export-edge"', "#168759", "marker-start", "marker-end", "stroke-dasharray:7 5"])
        assert.ok(html.includes(value), value);
      if (layout !== "grid")
        for (const s of [
          "left:470px",
          "zoom:1.15",
        ])
          assert.ok(html.includes(s), s);
      else assert.ok(html.includes('class="export-board-grid"'));
      if (layout === "grid")
        assert.match(html, /grid-template-columns:\d+(?:\.\d+)?px/);
      const pdf = await output(stem + ".sboard", stem, "pdf");
      for (const s of [...titles, "Vídeo externo","VINCULO-X9"])
        assert.ok(pdf.includes(s), pdf);
      console.log("14", stem);
    }
});
