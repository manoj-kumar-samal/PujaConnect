import { translations } from "./translations.js";

export function localizedText(value, language = "en") {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const preferred = value[language];
    if (typeof preferred === "string" && preferred.trim()) return preferred;
    const fallbackLanguage = language === "or" ? "en" : "or";
    const fallback = value[fallbackLanguage];
    if (typeof fallback === "string" && fallback.trim()) return fallback;
    return "";
  }

  if (typeof value !== "string" || !value.trim()) return "";
  if (language === "en") return value;
  if (/[\u0B00-\u0B7F]/.test(value)) return value;
  return translations.or?.ui?.[value] || value;
}
