export function formatDate(value, language = "en") {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale(language), {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}

export function formatDateTime(value, language = "en") {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale(language), {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

export function formatNumber(value, language = "en") {
  return new Intl.NumberFormat(locale(language)).format(value);
}

export function formatCurrencyPaise(paise, language = "en") {
  return new Intl.NumberFormat(locale(language), {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2
  }).format((paise || 0) / 100);
}
function locale(language) {
  return language === "or" ? "or-IN" : "en-IN";
}

