import english from "./en-US.json" with { type: "json" };

export const defaultLanguage = "pt-BR";
export const languages = [defaultLanguage, "en-US"];
let language = defaultLanguage;
const listeners = new Set();

export const getLanguage = () => language;
export function subscribeLanguage(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setLanguage(next) {
  if (!languages.includes(next) || language === next) return;
  language = next;
  for (const listener of listeners) listener();
}

export function t(message, ...values) {
  const template = language === "en-US" && Object.hasOwn(english, message)
    ? english[message]
    : message;
  return values.length ? template.replace(/\{(\d+)\}/g, (_, index) => values[Number(index)]) : template;
}
