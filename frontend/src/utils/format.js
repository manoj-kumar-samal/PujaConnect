import { translations } from "@/i18n/translations";

function resolveLanguage(language) {
  if (language === "en" || language === "or") return language;
  if (typeof document !== "undefined" && document.documentElement.lang === "or") return "or";
  return "en";
}

function locale(language) {
  return language === "or" ? "or-IN" : "en-IN";
}

function noDate(language) {
  return translations[language]?.ui?.["No date"] || translations.en?.ui?.["No date"] || "";
}

export function formatPaise(paise = 0, language) {
  language = resolveLanguage(language);
  return new Intl.NumberFormat(locale(language), {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  }).format((paise || 0) / 100);
}

export function formatDate(value, language) {
  language = resolveLanguage(language);
  if (!value) return noDate(language);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return noDate(language);
  return new Intl.DateTimeFormat(locale(language), {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}

export function formatDateTime(value, language) {
  language = resolveLanguage(language);
  if (!value) return noDate(language);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return noDate(language);
  return new Intl.DateTimeFormat(locale(language), {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

export function formatNumber(value, language) {
  language = resolveLanguage(language);
  return new Intl.NumberFormat(locale(language)).format(value);
}
