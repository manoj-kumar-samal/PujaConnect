export function normalizeIndianMobile(value) {
  const digits = String(value || "").replace(/\D/g, "");
  const national = digits.length === 10 ? digits : digits.startsWith("91") && digits.length === 12 ? digits.slice(2) : "";
  if (!/^[6-9]\d{9}$/.test(national)) return null;
  return `+91${national}`;
}
