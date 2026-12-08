import { useSyncExternalStore } from "react";
import { getLanguage, subscribeLanguage } from "../desktop/i18n.mjs";

export function useLanguage() {
  return useSyncExternalStore(subscribeLanguage, getLanguage);
}
