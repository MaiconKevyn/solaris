import { cp, copyFile } from "node:fs/promises";
await cp("node_modules/@excalidraw/excalidraw/dist/prod/fonts", "dist/fonts", {
  recursive: true,
});
await copyFile(
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "dist/pdf.worker.min.mjs",
);
await copyFile(
  "node_modules/@fontsource-variable/inter/LICENSE",
  "dist/fonts/Inter-LICENSE.txt",
);
