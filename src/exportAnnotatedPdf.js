import { pdfAnnotationMetrics, writePdfAnnotationFile } from "./pdfAnnotationFile";

export async function exportAnnotatedPdf(source, annotations) {
  const metrics = await Promise.all(Array.from({ length: source.numPages }, async (_, index) => {
    const page = await source.getPage(index + 1);
    return pdfAnnotationMetrics(page.getViewport({ scale: 1 }));
  }));
  return writePdfAnnotationFile(await source.getData(), metrics, annotations, { editable: false });
}
