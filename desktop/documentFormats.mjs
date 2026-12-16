// Shared by the vault and the renderer. Only the vault may inspect file contents.
export const isNote = (name) => /\.(md|markdown)$/i.test(name);
export const isNotebook = (name) => /\.ipynb$/i.test(name);
export const isLatex = (name) => /\.tex$/i.test(name);
export const isDrawing = (name) => /\.excalidraw$/i.test(name);
export const isBoard = (name) => /\.(sboard|canvas)$/i.test(name);
export const isHtml = (name) => /\.html?$/i.test(name);
export const isPdf = (name) => /\.pdf$/i.test(name);
export const isWord = (name) => /\.docx?$/i.test(name);
export const isTextPreview = name => /\.(csv|json|txt)$/i.test(name);

export function classify(name) {
  if (isNote(name)) return "note";
  if (isNotebook(name)) return "notebook";
  if (isLatex(name)) return "latex";
  if (isDrawing(name)) return "drawing";
  if (isBoard(name)) return "board";
  if (isHtml(name)) return "html";
  if (isPdf(name)) return "pdf";
  if (isWord(name)) return "word";
  return "attachment";
}
