import "./drawingFonts.css";
import { FONT_FAMILY, ROUNDNESS } from "@excalidraw/excalidraw";

// Normal Arial uses Excalidraw's portable sans-serif slot. Its type model
// has no weight/style properties, so use separate local faces for variants.
export const arialFaces = [FONT_FAMILY.Helvetica, 101, 102, 103];
Object.assign(FONT_FAMILY, { SolarisBold: 101, SolarisItalic: 102, SolarisBoldItalic: 103 });
export * from "@excalidraw/excalidraw";

// Keep files readable by other Excalidraw clients. Only the live editor uses
// the additional face IDs, and the decoration travels as optional metadata.
export function displayElement(e) {
  // Older automatic connectors have a half-unit binding offset. Give
  // straight ones native curves without restyling existing bends or elbows.
  if (
    e.type === "arrow" && !e.elbowed && !e.roundness && e.startBinding && e.endBinding &&
    e.strokeColor === "#505764" && e.roughness === 0 && e.points?.length === 2 &&
    e.points[0].some((n) => Math.abs(n) === 0.5) &&
    e.points[0].every((n) => n === 0 || Math.abs(n) === 0.5)
  ) return { ...e, roundness: { type: ROUNDNESS.PROPORTIONAL_RADIUS } };
  const face = e.customData?.solarisArial;
  if (e.type !== "text" || e.fontFamily !== FONT_FAMILY.Helvetica || ![1, 2, 3].includes(face)) return e;
  const { solarisArial, ...other } = e.customData;
  return {
    ...e,
    fontFamily: arialFaces[face],
    customData: Object.keys(other).length ? other : undefined,
  };
}

export function portableElement(e) {
  if (e.type !== "text") return e;
  const face = arialFaces.indexOf(e.fontFamily);
  if (face <= 0) return e;
  return {
    ...e,
    fontFamily: FONT_FAMILY.Helvetica,
    customData: { ...e.customData, solarisArial: face },
  };
}
