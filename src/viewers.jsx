import React, { lazy, Suspense } from "react";
import { Paperclip } from "lucide-react";
import { t } from "../desktop/i18n.mjs";
import { LocalImage } from "./Preview";
import { leaf } from "./FileTree";

const AttachmentPreview = lazy(() => import("./AttachmentPreview.jsx"));
export const Notebook = lazy(() => import("./Notebook"));
export const Board = lazy(() => import("./Board"));
export const HtmlViewer = lazy(() => import("./DocumentViewers").then(m => ({ default: m.HtmlViewer })));
export const WordViewer = lazy(() => import("./DocumentViewers").then(m => ({ default: m.WordViewer })));
export const Drawing = lazy(() => import("./Drawing"));
export const LatexEditor = lazy(() => import("./LatexEditor"));
export const PdfAnnotator = lazy(() => import("./PdfAnnotator"));

// Readers that only need a vault and filename can join this list without
// changing the shell, shortcuts, storage, layout or application entry point.
const readers = [
  { supports: d => d.preview, View: AttachmentPreview },
  { supports: d => d.image, View: LocalImage },
];

export function AttachmentSurface({ vault, name, zoom, descriptor }) {
  const View = readers.find(reader => reader.supports(descriptor))?.View;
  return <div className="empty attachment-surface" style={{ zoom }}>
    {View ? <Suspense fallback={<p>{t("Abrindo…")}</p>}>
      <View vault={vault} name={name}/>
    </Suspense> : <><Paperclip/><h2>{leaf(name)}</h2></>}
  </div>;
}
