const WIDTH_KEY = "solaris:sidebar-width";
export const DEFAULT_SIDEBAR_WIDTH = 262;
export const MIN_SIDEBAR_WIDTH = 224;
export const MAX_SIDEBAR_WIDTH = 560;

export function readSidebarWidth() {
  try {
    const saved = Number(localStorage.getItem(WIDTH_KEY));
    if (saved >= MIN_SIDEBAR_WIDTH && saved <= MAX_SIDEBAR_WIDTH) return saved;
  } catch {
    // The sidebar still works when local preferences are unavailable.
  }
  return DEFAULT_SIDEBAR_WIDTH;
}

export function saveSidebarWidth(width) {
  try {
    localStorage.setItem(WIDTH_KEY, String(width));
  } catch {
    // Keep the width for this session.
  }
}

const folderColorsKey = vaultKey => "solaris:folder-colors:" + vaultKey;
const folderHighlightsKey = vaultKey => "solaris:folder-highlights:" + vaultKey;
const folderOrderKey = vaultKey => "solaris:folder-order:" + vaultKey;

export function readFolderOrder(vaultKey) {
  try {
    const ranks = JSON.parse(localStorage.getItem(folderOrderKey(vaultKey)));
    return Object.fromEntries(Object.entries(ranks || {}).filter(([, rank]) =>
      Number.isSafeInteger(rank) && rank >= 0,
    ));
  } catch {
    return {};
  }
}

export function saveFolderOrder(vaultKey, ranks) {
  try {
    localStorage.setItem(folderOrderKey(vaultKey), JSON.stringify(ranks));
  } catch {
    // Keep the order for this session.
  }
}

export const isFolderColor = color => /^#[0-9a-f]{6}$/i.test(color);
export const isFolderHighlightStyle = style => style === "solid" || style === "grouped" || style === "guide";

export function hexToRgb(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
  if (!m) return { r: 178, g: 91, b: 50 };
  return {
    r: parseInt(m[1], 16),
    g: parseInt(m[2], 16),
    b: parseInt(m[3], 16),
  };
}

export function hexToRgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isLightHexColor(hex) {
  const { r, g, b } = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b > 165;
}

export function readFolderColors(vaultKey) {
  try {
    const colors = JSON.parse(localStorage.getItem(folderColorsKey(vaultKey)));
    return Object.fromEntries(Object.entries(colors || {}).filter(([, color]) => isFolderColor(color)));
  } catch {
    return {};
  }
}

export function saveFolderColors(vaultKey, colors) {
  try {
    localStorage.setItem(folderColorsKey(vaultKey), JSON.stringify(colors));
  } catch {
    // Keep the colors for this session.
  }
}

export function normalizeFolderHighlight(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!isFolderHighlightStyle(raw.style)) return null;
  const color = raw.color && isFolderColor(raw.color) ? raw.color : "";
  return { style: raw.style, color };
}

export function readFolderHighlights(vaultKey) {
  try {
    const parsed = JSON.parse(localStorage.getItem(folderHighlightsKey(vaultKey)));
    const result = {};
    for (const [folderPath, raw] of Object.entries(parsed || {})) {
      const normalized = normalizeFolderHighlight(raw);
      if (normalized) result[folderPath] = normalized;
    }
    return result;
  } catch {
    return {};
  }
}

export function saveFolderHighlights(vaultKey, highlights) {
  try {
    localStorage.setItem(folderHighlightsKey(vaultKey), JSON.stringify(highlights));
  } catch {
    // Keep the highlights for this session.
  }
}

export function resolveFolderHighlight(
  folderPath,
  folderColors = {},
  folderHighlights = {},
  fallbackAccent = "#b25b32",
) {
  if (!folderPath || !Object.hasOwn(folderHighlights, folderPath)) return null;
  const spec = normalizeFolderHighlight(folderHighlights[folderPath]);
  if (!spec) return null;
  const iconColor = Object.hasOwn(folderColors, folderPath) ? folderColors[folderPath] : "";
  const effectiveColor = spec.color || iconColor || (isFolderColor(fallbackAccent) ? fallbackAccent : "#b25b32");
  return {
    style: spec.style,
    color: effectiveColor,
    customColor: spec.color,
    foreground: spec.style === "solid" ? (isLightHexColor(effectiveColor) ? "#1d1f1b" : "#ffffff") : "",
  };
}

export function findAncestorProjectGuide(
  entryPath,
  folderColors = {},
  folderHighlights = {},
  fallbackAccent = "#b25b32",
) {
  if (!entryPath || !entryPath.includes("/")) return null;
  const parts = entryPath.split("/");
  for (let i = parts.length - 1; i >= 1; i--) {
    const ancestor = parts.slice(0, i).join("/");
    const resolved = resolveFolderHighlight(ancestor, folderColors, folderHighlights, fallbackAccent);
    if (resolved && (resolved.style === "grouped" || resolved.style === "guide")) {
      return { color: resolved.color, depth: i - 1 };
    }
  }
  return null;
}
