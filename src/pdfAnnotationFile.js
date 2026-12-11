import {
  BlendMode,
  concatTransformationMatrix,
  LineCapStyle,
  LineJoinStyle,
  PDFDocument,
  PDFArray,
  PDFDict,
  PDFName,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setLineJoin,
} from "pdf-lib";
import { pointsToSmoothPath } from "./pdfAnnotations.js";
import { highlighterOpacity } from "./pdfHighlighter.js";

import { shapePath } from "./annotationGeometry.js";

const VIEW_WIDTH = 1000;

function annotationColor(value) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : "#1c1d1a";
  return rgb(...[1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255));
}

function paintStroke(page, item, height) {
  const d = pointsToSmoothPath(item.points);
  if (!d) return;
  const highlight = item.kind === "highlighter";
  page.drawSvgPath(d, {
    x: 0,
    y: height,
    borderColor: annotationColor(item.color),
    borderWidth: item.width || (highlight ? 22 : 3.5),
    borderLineCap: LineCapStyle.Round,
    borderOpacity: highlight ? highlighterOpacity(item.opacity) : 1,
    blendMode: highlight ? BlendMode.Multiply : BlendMode.Normal,
  });
}

function paintRectangle(page, item, height) {
  const left = Math.min(item.x, item.x + item.w);
  const top = Math.min(item.y, item.y + item.h);
  const right = Math.max(item.x, item.x + item.w);
  const bottom = Math.max(item.y, item.y + item.h);
  const radius = Math.min(6, (right - left) / 2, (bottom - top) / 2);
  const d = [
    `M ${left + radius} ${top} H ${right - radius}`,
    `Q ${right} ${top} ${right} ${top + radius} V ${bottom - radius}`,
    `Q ${right} ${bottom} ${right - radius} ${bottom} H ${left + radius}`,
    `Q ${left} ${bottom} ${left} ${bottom - radius} V ${top + radius}`,
    `Q ${left} ${top} ${left + radius} ${top} Z`,
  ].join(" ");
  const color = annotationColor(item.color);
  page.drawSvgPath(d, {
    x: 0,
    y: height,
    color,
    opacity: 0.12,
    borderColor: color,
    borderWidth: item.width || 3,
  });
}

function wrapNote(ctx, text, width) {
  const lines = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const candidate = line ? line + " " + word : word;
      if (line && ctx.measureText(candidate).width > width) {
        lines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    lines.push(line);
  }
  return lines;
}

async function paintNotes(pdf, page, notes, height) {
  if (!notes.length) return;
  // Only note labels use a bitmap so Unicode can use the system's fallback fonts.
  const canvas = document.createElement("canvas");
  const scale = Math.min(2, 4096 / height);
  canvas.width = Math.ceil(VIEW_WIDTH * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(canvas.width / VIEW_WIDTH, canvas.height / height);
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.textBaseline = "top";
  for (const item of notes) {
    const inset = 8;
    const width = 340;
    const lines = wrapNote(ctx, item.text, width - 2 * inset);
    const noteWidth = Math.min(width, 2 * inset + Math.max(...lines.map((line) => ctx.measureText(line).width)));
    const noteHeight = 2 * inset + lines.length * 24;
    const x = Math.max(0, Math.min(item.x, VIEW_WIDTH - noteWidth));
    const y = Math.max(0, Math.min(item.y, height - noteHeight));
    ctx.fillStyle = "#fffdf7e6";
    ctx.beginPath();
    ctx.roundRect(x, y, noteWidth, noteHeight, 5);
    ctx.fill();
    ctx.fillStyle = "#1c1d1a";
    if (item.color) ctx.fillStyle = item.color;
    lines.forEach((line, i) => ctx.fillText(line, x + inset, y + inset + i * 24, width - 2 * inset));
  }
  const image = await pdf.embedPng(canvas.toDataURL());
  page.drawImage(image, { x: 0, y: 0, width: VIEW_WIDTH, height });
}


const MARKUP = PDFName.of("SolarisMarkupV1");
const CONTENTS = PDFName.of("Contents");
const RESOURCES = PDFName.of("Resources");
const XOBJECTS = PDFName.of("XObject");
const STREAMS = PDFName.of("Streams");
const RESOURCE_NAME = PDFName.of("ResourceName");
const PAGES = PDFName.of("Pages");
const OBJECTS = PDFName.of("Objects");
const SIGNATURE_RANGE = PDFName.of("ByteRange");

function readOptions() {
  return { updateMetadata: false };
}

const saveOptions = { addDefaultPage: false, updateFieldAppearances: false };

function removeUnusedObjects(context, owned) {
  const pending = Object.values(context.trailerInfo);
  const reachable = new Set();
  while (pending.length > 0) {
    const object = pending.pop();
    if (!object || reachable.has(object)) continue;
    reachable.add(object);
    if (object instanceof PDFRef) pending.push(context.lookup(object));
    if (object instanceof PDFStream) pending.push(object.dict);
    if (object instanceof PDFDict) pending.push(...object.values());
    if (object instanceof PDFArray) pending.push(...object.asArray());
  }
  for (const ref of owned.asArray()) {
    if (ref instanceof PDFRef && !reachable.has(ref)) context.delete(ref);
  }
}

export async function readPdfAnnotationFile(bytes) {
  const pdf = await PDFDocument.load(bytes, readOptions());
  const { context } = pdf;
  const signed = context.enumerateIndirectObjects().some(([, object]) =>
    object instanceof PDFDict && object.get(SIGNATURE_RANGE) instanceof PDFArray,
  );
  if (signed) return { baseBytes: bytes, pages: null, writable: false };
  const record = pdf.catalog.lookupMaybe(MARKUP, PDFDict);
  if (!record) return { baseBytes: bytes, pages: null, writable: true };

  const data = record.lookup(PAGES, PDFRawStream);
  const pages = JSON.parse(new TextDecoder().decode(decodePDFRawStream(data).decode()));
  if (!pages || typeof pages !== "object" || Array.isArray(pages)) {
    throw new Error("Invalid Solaris PDF annotation data");
  }
  for (const page of pdf.getPages()) {
    const layer = page.node.lookupMaybe(MARKUP, PDFDict);
    if (!layer) continue;
    const added = new Set(layer.lookup(STREAMS, PDFArray).asArray());
    const original = page.node.lookup(CONTENTS, PDFArray).asArray().filter((ref) => !added.has(ref));
    if (original.length) page.node.set(CONTENTS, context.obj(original));
    else page.node.delete(CONTENTS);
    const resources = page.node.lookup(RESOURCES, PDFDict).clone();
    const xobjects = resources.lookup(XOBJECTS, PDFDict).clone();
    xobjects.delete(layer.lookup(RESOURCE_NAME, PDFName));
    if (xobjects.keys().length) resources.set(XOBJECTS, xobjects);
    else resources.delete(XOBJECTS);
    page.node.set(RESOURCES, resources);
    page.node.delete(MARKUP);
  }
  pdf.catalog.delete(MARKUP);
  removeUnusedObjects(context, record.lookup(OBJECTS, PDFArray));
  return { baseBytes: await pdf.save(saveOptions), pages, writable: true };
}

export function pdfAnnotationMetrics(viewport) {
  const height = Math.max(1, Math.round(VIEW_WIDTH * viewport.height / viewport.width));
  const [x, y] = viewport.convertToPdfPoint(0, viewport.height);
  const [rightX, rightY] = viewport.convertToPdfPoint(viewport.width, viewport.height);
  const [topX, topY] = viewport.convertToPdfPoint(0, 0);
  return {
    width: viewport.width,
    height: viewport.height,
    annotationHeight: height,
    annotationMatrix: [
      (rightX - x) / VIEW_WIDTH, (rightY - y) / VIEW_WIDTH,
      (topX - x) / height, (topY - y) / height, x, y,
    ],
  };
}

function attachLayer(page, form, matrix, contentGuards, editable) {
  const { node } = page;
  const { context } = node;
  const inheritedResources = context.lookup(node.getInheritableAttribute(RESOURCES), PDFDict);
  const resources = inheritedResources?.clone() || context.obj({});
  const xobjects = resources.lookupMaybe(XOBJECTS, PDFDict)?.clone() || context.obj({});
  const name = xobjects.uniqueKey("SolarisMarkup");
  xobjects.set(name, form.ref);
  resources.set(XOBJECTS, xobjects);
  node.set(RESOURCES, resources);

  const original = node.Contents();
  const refs = original instanceof PDFArray ? original.asArray() : original ? [node.get(CONTENTS)] : [];
  const overlay = context.register(context.contentStream([
    pushGraphicsState(), concatTransformationMatrix(...matrix), drawObject(name), popGraphicsState(),
  ]));
  // Isolate the document's graphics state from the overlay, without changing its streams.
  const [start, end] = contentGuards;
  node.set(CONTENTS, context.obj([start, ...refs, end, overlay]));
  if (editable) node.set(MARKUP, context.obj({ Streams: [start, end, overlay], ResourceName: name }));
}

export async function writePdfAnnotationFile(bytes, metrics, pages, { editable = true } = {}) {
  const pdf = await PDFDocument.load(bytes, readOptions());
  const { context } = pdf;
  const existing = new Set(context.enumerateIndirectObjects().map(([ref]) => ref));
  const overlayPdf = await PDFDocument.create({ updateMetadata: false });
  let contentGuards;
  for (const [index, page] of pdf.getPages().entries()) {
    const items = pages[index + 1];
    if (!Array.isArray(items) || !items.length) continue;
    const { annotationHeight: height, annotationMatrix } = metrics[index];
    const overlay = overlayPdf.addPage([VIEW_WIDTH, height]);
    overlay.pushOperators(setLineJoin(LineJoinStyle.Round));
    for (const item of items) {
      if (item.kind === "highlighter" || item.kind === "pen") paintStroke(overlay, item, height);
      if (item.kind === "rect") paintRectangle(overlay, item, height);
      if (["ellipse", "line", "arrow"].includes(item.kind)) {
        const color = annotationColor(item.color);
        overlay.drawSvgPath(shapePath(item), {
          x: 0, y: height, borderColor: color, borderWidth: item.width || 3,
          borderLineCap: LineCapStyle.Round,
          ...(item.kind === "ellipse" && { color, opacity: 0.12 }),
        });
      }
    }
    const notes = items.filter((item) => item.kind === "text" && item.text?.trim());
    await paintNotes(overlayPdf, overlay, notes, height);
    await overlayPdf.flush();
    const form = await pdf.embedPage(overlay);
    contentGuards ||= [
      context.register(context.contentStream([pushGraphicsState()])),
      context.register(context.contentStream([popGraphicsState()])),
    ];
    attachLayer(page, form, annotationMatrix, contentGuards, editable);
  }
  if (editable) {
    await pdf.flush();
    const data = context.register(context.flateStream(new TextEncoder().encode(JSON.stringify(pages))));
    const refs = context.enumerateIndirectObjects().map(([ref]) => ref).filter((ref) => !existing.has(ref));
    pdf.catalog.set(MARKUP, context.obj({ Pages: data, Objects: refs }));
  }
  return pdf.save(saveOptions);
}
