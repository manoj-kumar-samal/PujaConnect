"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { register, resendRegistrationOtp, verifyRegistrationOtp } from "@/services/authService";
import { useLanguage } from "@/i18n/LanguageContext";
import { validateRegistration } from "@/utils/authValidation";
import { getRegistrationOtpState } from "@/utils/registrationOtp";

const initialForm = {
  fullName: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: ""
};

export default function RegisterPage() {
  const { t, tUi } = useLanguage();
  const [form, setForm] = useState(initialForm);
  const [fieldErrors, setFieldErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState("");
  const [success, setSuccess] = useState(false);
  const [otpStep, setOtpStep] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpError, setOtpError] = useState("");
  const [otpMessage, setOtpMessage] = useState("");
  const [otpExpired, setOtpExpired] = useState(false);
  const [attemptsExhausted, setAttemptsExhausted] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => {
      setResendCooldown((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setServerError("");
    const errors = validateRegistration(form, tUi);
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    setLoading(true);
    try {
      const registration = await register(form);
      const otpState = getRegistrationOtpState(registration);
      if (registration.email) {
        setForm((current) => ({ ...current, email: registration.email }));
      }
      setOtpExpired(otpState.otpExpired);
      setAttemptsExhausted(otpState.attemptsExhausted);
      setResendCooldown(otpState.resendAfterSeconds);
      setOtpMessage(otpState.message);
      setOtpError("");
      setOtpStep(true);
    } catch (requestError) {
      if (requestError.code === "EMAIL_PROVIDER_DISABLED" || requestError.code === "EMAIL_DELIVERY_FAILED") {
        setResendCooldown(60);
        setOtpError(requestError.message);
        setOtpStep(true);
        return;
      }
      setServerError(requestError.message ? tUi(requestError.message) : t("auth.registrationError"));
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(event) {
    event.preventDefault();
    setOtpError("");
    setOtpMessage("");
    setLoading(true);
    try {
      await verifyRegistrationOtp(form.email, otp);
      setSuccess(true);
    } catch (requestError) {
      setOtpError(requestError.message || t("auth.registrationError"));
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp() {
    setOtpError("");
    setOtpMessage("");
    setLoading(true);
    try {
      const result = await resendRegistrationOtp(form.email);
      setOtpExpired(false);
      setAttemptsExhausted(false);
      setResendCooldown(Number(result.resendAfterSeconds) || 60);
      setOtpMessage("A new verification code has been sent to your email.");
    } catch (requestError) {
      setOtpError(requestError.message || t("auth.registrationError"));
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <AuthLayout title={t("auth.registrationSuccess")}>
        <div className="grid gap-5 text-center">
          <p className="text-sm leading-6 text-[var(--color-muted)]">{t("auth.registrationSuccessDetails")}</p>
          <Link href="/login" className="text-sm font-bold text-[var(--color-primary)]">{t("auth.loginNow")}</Link>
        </div>
      </AuthLayout>
    );
  }

  if (otpStep) {
    return (
      <AuthLayout title="Verify your email address">
        <form onSubmit={handleVerifyOtp} noValidate className="grid gap-5">
          <p className="text-sm leading-6 text-[var(--color-muted)]">
            Enter the 6-digit verification code sent to {form.email}. It expires after 5 minutes.
          </p>
          <Input label="Email verification code" id="register-otp" name="otp" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" required />
          {otpError && <p className="text-sm font-semibold text-[var(--color-error)]" role="alert">{otpError}</p>}
          {otpMessage && <p className="text-sm text-[var(--color-success)]" role="status">{otpMessage}</p>}
          <Button type="submit" size="lg" disabled={loading || otp.length !== 6 || otpExpired || attemptsExhausted}>{loading ? "Verifying..." : "Verify and create account"}</Button>
          {resendCooldown > 0
            ? <p className="text-center text-sm text-[var(--color-muted)]" role="status">Resend available in {resendCooldown} seconds.</p>
            : <button type="button" onClick={handleResendOtp} disabled={loading} className="text-sm font-bold text-[var(--color-primary)]">Resend OTP</button>}
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title={t("auth.registerTitle")}>
      <form onSubmit={handleSubmit} noValidate className="grid gap-5">
      <Input label={t("auth.fullName")} id="register-full-name" name="fullName" value={form.fullName} onChange={updateField} autoComplete="name" error={fieldErrors.fullName} required />
      <Input label={t("auth.emailAddress")} id="register-email" name="email" type="email" value={form.email} onChange={updateField} autoComplete="email" error={fieldErrors.email} required />
      <Input label="Mobile number (optional)" id="register-phone" name="phone" type="tel" value={form.phone} onChange={updateField} autoComplete="tel" error={fieldErrors.phone} />
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="register-password" className="text-sm font-semibold">{t("auth.password")}</label>
            <button type="button" onClick={() => setShowPassword((value) => !value)} className="text-xs font-bold text-[var(--color-primary)]">
              {showPassword ? t("auth.hide") : t("auth.show")}
            </button>
          </div>
          <Input id="register-password" name="password" type={showPassword ? "text" : "password"} value={form.password} onChange={updateField} autoComplete="new-password" minLength={8} maxLength={128} error={fieldErrors.password} />
          <p className="mt-2 text-xs text-[var(--color-muted)]">{t("auth.passwordPolicy")}</p>
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="register-confirm-password" className="text-sm font-semibold">{t("auth.confirmPassword")}</label>
            <button type="button" onClick={() => setShowConfirmPassword((value) => !value)} className="text-xs font-bold text-[var(--color-primary)]">
              {showConfirmPassword ? t("auth.hide") : t("auth.show")}
            </button>
          </div>
          <Input id="register-confirm-password" name="confirmPassword" type={showConfirmPassword ? "text" : "password"} value={form.confirmPassword} onChange={updateField} autoComplete="new-password" maxLength={128} error={fieldErrors.confirmPassword} />
        </div>
        {serverError && <p className="text-sm font-semibold text-[var(--color-error)]" role="alert">{serverError}</p>}
        <Button type="submit" size="lg" disabled={loading}>{loading ? t("auth.registering") : t("auth.register")}</Button>
        <p className="text-center text-sm text-[var(--color-muted)]">
          {t("auth.alreadyAccount")}{" "}
          <Link href="/login" className="font-bold text-[var(--color-primary)]">{t("auth.loginNow")}</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
