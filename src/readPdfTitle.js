import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import { t } from "../desktop/i18n.mjs";
import { pdfTitleStem } from "./pdfTitle.mjs";

GlobalWorkerOptions.workerSrc = "solaris://app/pdf.worker.min.mjs";

// This short-lived reader owns its bytes and worker. It does not open a tab,
// render pages, or initialize the annotation editor for a closed document.
export async function readPdfTitle(bytes) {
  const task = getDocument({ data: bytes, disableFontFace: true });
  try {
    const doc = await task.promise;
    const { info, metadata } = await doc.getMetadata().catch(() => ({}));
    const page = await doc.getPage(1);
    const { items } = await page.getTextContent().catch(() => ({ items: [] }));
    return pdfTitleStem({
      titles: [metadata?.get("dc:title"), info?.Title],
      author: info?.Author,
      items,
      viewport: page.getViewport({ scale: 1 }),
    });
  } catch (error) {
    if (error.name === "PasswordException") throw new Error(t("Este PDF exige uma senha para leitura."));
    throw new Error(t("Não foi possível abrir o PDF."));
  } finally {
    await task.destroy();
  }
}
