import { getDocument, GlobalWorkerOptions, PDFWorker } from "pdfjs-dist";
import { t } from "../desktop/i18n.mjs";
import { pdfTitleStem } from "./pdfTitle.mjs";

GlobalWorkerOptions.workerSrc = "solaris://app/pdf.worker.min.mjs";

// Read without opening a tab or initializing the annotation editor.
export async function pdfRenameProposal(from, { bytes, revision }, worker) {
  const task = getDocument({ data: bytes, disableFontFace: true, worker });
  try {
    const doc = await task.promise;
    const { info, metadata } = await doc.getMetadata().catch(() => ({}));
    const page = await doc.getPage(1);
    const { items } = await page.getTextContent().catch(() => ({ items: [] }));
    const stem = pdfTitleStem({
      titles: [metadata?.get("dc:title"), info?.Title],
      author: info?.Author,
      items,
      viewport: page.getViewport({ scale: 1 }),
    });
    if (!stem) return { from, reason: t("Não foi possível identificar o título com segurança. O nome foi mantido.") };
    const to = from.slice(0, from.lastIndexOf("/") + 1) + stem + from.slice(-4);
    if (to.normalize("NFC") === from.normalize("NFC"))
      return { from, reason: t("O arquivo já tem o título do PDF."), unchanged: true };
    return { from, to, pdfRevision: revision };
  } catch (error) {
    if (error.name === "PasswordException") throw new Error(t("Este PDF exige uma senha para leitura."));
    throw new Error(t("Não foi possível abrir o PDF."));
  } finally {
    await task.destroy();
  }
}

// Reuse one worker and release each document before reading the next one.
// The plan retains names and revisions only. No files change during the scan.
export async function scanPdfTitles(files, read, progress, signal) {
  const worker = PDFWorker.create();
  const proposals = [], skipped = [];
  try {
    for (const from of files) {
      if (signal.aborted) break;
      progress(proposals.length + skipped.length + 1);
      try {
        const item = await pdfRenameProposal(from, await read(from), worker);
        if (item.to) proposals.push(item);
        else skipped.push(item);
      } catch (error) {
        skipped.push({ from, reason: error.message.replace(/^Error invoking remote method .*?: Error: /, "") });
      }
    }
    return { proposals, skipped };
  } finally {
    worker.destroy();
  }
}
