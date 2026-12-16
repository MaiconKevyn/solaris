import { PDFDocument, degrees } from "pdf-lib";
import { crc32, deflateSync } from "node:zlib";
import fs from "node:fs/promises";
import path from "node:path";

const files = (prefix, ext, count) =>
  Array.from({ length: count }, (_, i) => prefix + String(i).padStart(2, "0") + "." + ext);
export const notes = files("A", "md", 20);
export const long = "B.md";
export const books = files("C", "ipynb", 5);
export const pdfs = files("D", "pdf", 6);
export const boards = files("E", "sboard", 4);
export const drawings = files("F", "excalidraw", 3);
export const mixed = [...notes.slice(0, 12), ...pdfs, ...books, ...boards, ...drawings];

// Valid, reproducible images with enough entropy to exercise JSON and image handling.
function chart(width, seed) {
  function uint(n) {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32BE(n);
    return bytes;
  }
  function chunk(type, bytes) {
    const data = Buffer.concat([Buffer.from(type), bytes]);
    return Buffer.concat([uint(bytes.length), data, uint(crc32(data))]);
  }
  const height = 150;
  const pixels = Buffer.alloc((1 + 3 * width) * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (3 * width + 1) * y + 3 * x + 1;
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      pixels.writeUIntBE(seed >>> 8, i, 3);
    }
  }
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", Buffer.concat([uint(width), uint(height), Buffer.from([8, 2, 0, 0, 0])])),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", Buffer.alloc(0)),
  ]).toString("base64");
}

export function notebook(large) {
  const total = large ? 97 : 45;
  const code = large ? 56 : 21;
  const images = large ? 12 : 2;
  const tables = large ? 37 : 15;
  const rows = large ? [28, 29] : [5, 6];
  let j = 0;
  const cells = Array.from({ length: total }, (_, i) => {
    const base = { id: "bench" + i, metadata: {} };
    if (Math.floor((i * code) / total) === Math.floor(((i + 1) * code) / total))
      return { ...base, cell_type: "markdown", source: "## Seção " + i + "\n\n**Dados** para análise." };
    const outputs = [];
    const display = (data) => outputs.push({ output_type: "display_data", metadata: {}, data });
    if (j < images) display({ "image/png": chart(280, j + 1) });
    if (j < tables) {
      const row = "<tr>" + "<td>123.456</td>".repeat(10) + "</tr>";
      display({ "text/html": "<table>" + row.repeat(rows[Number(j < 4)]) + "</table>" });
    }
    if (j < (large ? 44 : 21))
      outputs.push({ output_type: "stream", name: "stdout", text: "Resultado " + j });
    j++;
    return {
      ...base,
      cell_type: "code",
      execution_count: j,
      outputs,
      source: "# Cálculo\n" + "x = sum(range(20))\n".repeat(large ? 42 : 14),
    };
  });
  return JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells });
}

export async function createNotes(root, n) {
  await fs.mkdir(root);
  for (let i = 0; i < n; i += 50) {
    const folder = path.join(root, "P" + String(i).padStart(5, "0"));
    await fs.mkdir(folder);
    await Promise.all(
      Array.from({ length: 50 }, (_, k) => {
        const stem = "A" + String(k).padStart(2, "0");
        const body = "# " + stem + "\n\n" + "Dados de referência para o ensaio.\n\n".repeat(24);
        return fs.writeFile(
          path.join(folder, stem + ".md"),
          body + (i + k === n - 1 ? "[[P00000/A00.md]] alvo-unico" : ""),
        );
      }),
    );
  }
}

export async function createMixed(root) {
  await fs.mkdir(root);
  const doc = await PDFDocument.create();
  doc.setCreationDate(new Date(0));
  doc.setModificationDate(new Date(0));
  for (let n = 1; n <= 90; n++) {
    const page = doc.addPage([550, 740]);
    if (n === 87) page.setRotation(degrees(90));
    if (n !== 5) page.drawText((n === 87 || n === 2 ? "Estudo " : "Folha ") + n, { x: 60, y: 600 });
  }
  const pdf = await doc.save();
  const nodes = Array.from({ length: 100 }, (_, i) => ({
    id: "n" + i,
    type: "markdown",
    x: 30 + (i % 10) * 420,
    y: 30 + Math.floor(i / 10) * 340,
    width: 320,
    height: 240,
    title: "Nota " + i,
    text: "### Projeto " + i,
  }));
  const board = JSON.stringify({
    layout: "canvas",
    nodes,
    edges: [{ id: "a", fromNode: "n0", toNode: "n99" }],
  });
  const drawing = JSON.stringify({
    type: "excalidraw",
    version: 2,
    elements: [],
    appState: {},
    files: {},
  });
  const big = notebook(true),
    small = notebook(false);
  const markdown =
    "# B\n\n" +
    "## Dados\n\nEste texto contém **informação** e uma lista para avaliar a velocidade de leitura.\n\n".repeat(
      420,
    );
  const write = (file, body) => fs.writeFile(path.join(root, file), body);
  await Promise.all([
    ...notes.map((f) => write(f, "# " + f.slice(0, -3) + "\n\nDados.")),
    ...pdfs.map((f) => write(f, pdf)),
    ...books.map((f, i) => write(f, i ? small : big)),
    ...boards.map((f) => write(f, board)),
    ...drawings.map((f) => write(f, drawing)),
    write(long, markdown),
  ]);
  return {
    markdown: Buffer.byteLength(markdown),
    nb97: Buffer.byteLength(big),
    nb45: Buffer.byteLength(small),
    pdf: pdf.length,
    board: Buffer.byteLength(board),
    drawing: Buffer.byteLength(drawing),
  };
}
