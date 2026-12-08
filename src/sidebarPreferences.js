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
export const isFolderColor = color => /^#[0-9a-f]{6}$/i.test(color);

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
