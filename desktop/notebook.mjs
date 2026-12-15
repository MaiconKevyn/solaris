// Jupyter allows multiline strings and arrays of lines on disk.
export const sourceText = (value) =>
  Array.isArray(value) && value.every((item) => typeof item === "string")
    ? value.join("")
    : typeof value === "string"
      ? value
      : "";

export function newCell(cell_type = "code") {
  return {
    id: crypto.randomUUID(),
    cell_type,
    metadata: {},
    source: "",
    ...(cell_type === "code" && { execution_count: null, outputs: [] }),
  };
}

export function newNotebook() {
  return {
    nbformat: 4,
    nbformat_minor: 5,
    metadata: { kernelspec: { display_name: "Python 3", language: "python", name: "python3" } },
    cells: [newCell()],
  };
}

const record = (value) => value && typeof value === "object" && !Array.isArray(value);
const multiline = (value) =>
  typeof value === "string" || (Array.isArray(value) && value.every((line) => typeof line === "string"));

export function parseNotebook(text) {
  try {
    const book = JSON.parse(text.replace(/^\uFEFF/, ""));
    if (
      book.nbformat !== 4 ||
      !Number.isInteger(book.nbformat_minor) ||
      !record(book.metadata) ||
      !Array.isArray(book.cells)
    )
      return null;
    // IDs are part of the v4.5 schema. Earlier notebooks acquire them on edit.
    book.nbformat_minor = Math.max(book.nbformat_minor, 5);
    const ids = new Set();
    for (const cell of book.cells) {
      if (
        !record(cell) ||
        !record(cell.metadata) ||
        !multiline(cell.source) ||
        !["code", "markdown", "raw"].includes(cell.cell_type)
      )
        return null;
      if (
        cell.cell_type === "code" &&
        (!Array.isArray(cell.outputs) ||
          !cell.outputs.every(record) ||
          !(cell.execution_count === null || Number.isInteger(cell.execution_count)))
      )
        return null;
      if (typeof cell.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(cell.id) || ids.has(cell.id))
        cell.id = crypto.randomUUID();
      ids.add(cell.id);
    }
    return book;
  } catch {
    return null;
  }
}
