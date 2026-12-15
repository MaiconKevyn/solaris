// Keep hue families in columns, from light to dark. The first column is neutral.
export const fills = [
  "transparent", "#fff0f3", "#fff2e4", "#fff9dc", "#f4fbd6", "#e7fbe1", "#e2fcf5", "#e0f9ff", "#ebf5ff", "#eeefff", "#f7edff", "#ffecfa",
  "#ffffff", "#ffd6df", "#ffdfbf", "#fff0af", "#e3f6a7", "#c7f6bf", "#b9f5e6", "#acecf7", "#cfe7ff", "#d7d8ff", "#e6ceff", "#ffc4ef",
  "#cbd1db", "#ff999d", "#ffb27d", "#ffe074", "#c9ec68", "#79e3a6", "#70dfcf", "#70dfdf", "#86c4ff", "#a5adff", "#ce99fc", "#ff90da",
  "#788392", "#fa4343", "#ff7327", "#efb619", "#86c723", "#11b967", "#00afa8", "#02aecb", "#168ce9", "#5268f0", "#954ee4", "#e640a0",
  "#394454", "#b82235", "#bd481a", "#a16b00", "#507e0d", "#087747", "#007165", "#087589", "#16599f", "#3744a8", "#6824a8", "#a21c69",
  "#171b25", "#62172a", "#6e2e19", "#624414", "#324911", "#08452e", "#07463f", "#0a4250", "#10335c", "#262859", "#411e61", "#571d43",
];

export const borders = [
  "#20242b", "#df2835", "#c75a15", "#c68a04", "#12813b", "#008883",
  "#1557da", "#4854ba", "#8435be", "#c51b81", "#94a3b8", "#ffffff",
];
export const inks = [
  "#13171d", "#545861", "#808994", "#354a65", "#113d8b", "#005c36",
  "#51642c", "#754519", "#911e3b", "#5a1a68", "#d9e1ee", "#ffffff",
];

// Named presets stay independent of the palette layout.
export const favorites = [
  ["#c7f6bf", "#12813b", "#005c36"],
  ["#cfe7ff", "#1557da", "#113d8b"],
  ["#ffdfbf", "#c75a15", "#754519"],
  ["#e6ceff", "#8435be", "#5a1a68"],
  ["#fff0af", "#c68a04", "#754519"],
  ["#ffd6df", "#df2835", "#911e3b"],
].map(([backgroundColor, strokeColor, ink]) => ({ backgroundColor, strokeColor, ink, fillStyle: "solid" }));

// Include the five original canvas papers, plus saturated and dark options.
export const papers = [
  "#ffffff", "#f8f9fa", "#fdf8f6", "#fffce8", "#ecfaef", "#e7fcfa", "#f5faff", "#f7f0ff",
  "#dde2ea", "#ffd6df", "#ffdfbf", "#fff0af", "#c7f6bf", "#b9f5e6", "#cfe7ff", "#e6ceff",
  "#a5aebc", "#ff999d", "#ffb27d", "#ffe074", "#79e3a6", "#70dfdf", "#86c4ff", "#ce99fc",
  "#596477", "#d54865", "#d95725", "#bf8810", "#18975c", "#008883", "#236fcb", "#8354ce",
  "#2c3340", "#682438", "#703620", "#5e491a", "#154b32", "#104b50", "#183962", "#422862",
  "#121212", "#23171c", "#201a17", "#1d1a0d", "#111f18", "#101f23", "#101928", "#1e182b",
];

export function luminance(color) {
  const [r, g, b] = color.slice(1).match(/../g).map((hex) => {
    const c = parseInt(hex, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function checkColor(color) {
  if (color === "transparent") return "currentColor";
  return luminance(color) > 0.179 ? "#000000" : "#ffffff";
}
