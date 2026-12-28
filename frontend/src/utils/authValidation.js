export function validateRegistration(form, tUi = (text) => text) {
  const errors = {};
  const fullName = String(form.fullName || "").trim();
  const email = String(form.email || "").trim();
  const phone = String(form.phone || "").trim();
  const password = String(form.password || "");
  const confirmPassword = String(form.confirmPassword || "");

  if (fullName.length < 2) errors.fullName = tUi("Enter your full name.");
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = tUi("Enter a valid email address.");
  }
  if (phone && (!/^\+?[0-9][0-9\s()-]*$/.test(phone) || phone.replace(/\D/g, "").length < 10 || phone.length > 20)) {
    errors.phone = tUi("Enter a valid phone number.");
  }
  if (!isValidPassword(password)) {
    errors.password = tUi("Use at least 8 characters.");
  }
  if (!confirmPassword || confirmPassword !== password) {
    errors.confirmPassword = tUi("Passwords do not match.");
  }

  return errors;
}

export function isValidPassword(password) {
  return typeof password === "string" && password.length >= 8 && password.length <= 128;
}
