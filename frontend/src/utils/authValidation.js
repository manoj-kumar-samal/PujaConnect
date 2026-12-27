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
  if (!isStrongPassword(password)) {
    errors.password = tUi("Use 12+ characters with uppercase, lowercase, number and symbol.");
  }
  if (!confirmPassword || confirmPassword !== password) {
    errors.confirmPassword = tUi("Passwords do not match.");
  }

  return errors;
}

export function isStrongPassword(password) {
  return String(password).length >= 12
    && /[a-z]/.test(password)
    && /[A-Z]/.test(password)
    && /\d/.test(password)
    && /[^A-Za-z0-9]/.test(password);
}
