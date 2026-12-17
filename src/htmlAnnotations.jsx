import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { annotationExtent, validAnnotation } from "./annotationGeometry";
import { VectorMark } from "./AnnotationLayer";

const record = /\n<!--solaris-annotations-v1:([^\s]+?)-->\n<svg\b[^>]* data-solaris-annotations=""[\s\S]*?<\/svg>\n<!--\/solaris-annotations-v1-->(?=\s*(?:<\/body>\s*)?(?:<\/html>\s*)?$)/i;

export function readHtmlMarks(body) {
  const match = record.exec(body);
  if (match) {
    try {
      const { items, pageWidth, initialZoom, expand } = JSON.parse(decodeURIComponent(match[1]));
      if (Array.isArray(items) && items.every(validAnnotation) && pageWidth > 0 && Number.isFinite(pageWidth) && initialZoom > 0 && Number.isFinite(initialZoom)) {
        return { source: body.slice(0, match.index) + body.slice(match.index + match[0].length),
          items, layout: { pageWidth, initialZoom, expand } };
      }
    } catch { /* Preserve an unrecognized record as part of the source. */ }
  }
  return { source: body, items: [] };
}

export function renderAnnotationSvg(items = []) {
  if (!items.length) return "";
  const { width, height } = annotationExtent(items);
  return renderToStaticMarkup(<svg xmlns="http://www.w3.org/2000/svg" data-solaris-annotations="" aria-hidden="true"
    style={{ position: "absolute", top: 0, left: 0, width: Math.max(1, width), height: Math.max(1, height), overflow: "visible", pointerEvents: "none", zIndex: 2147483646 }}>
    {items.map(item => item.kind === "text"
      ? <text key={item.id} x={item.x} y={item.y} fill={item.color} fontFamily="system-ui, sans-serif" fontSize="14">
          {item.text.split("\n").map((line, i) => <tspan key={i} x={item.x} dy="1.2em">{line}</tspan>)}</text>
      : <VectorMark key={item.id} item={item} />)}
  </svg>);
}

export function writeHtmlMarks(source, items, layout) {
  if (!items.length) return source;
  const svg = renderAnnotationSvg(items);
  const data = encodeURIComponent(JSON.stringify({ ...layout, items })).replaceAll("-", "%2D");
  const block = `\n<!--solaris-annotations-v1:${data}-->\n${svg}\n<!--/solaris-annotations-v1-->`;
  const end = /(?:<\/body>\s*(?:<\/html>\s*)?|<\/html>\s*)$/i.exec(source);
  const i = end?.index ?? source.length;
  return source.slice(0, i) + block + source.slice(i);
}
