"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { resetPassword } from "@/services/authService";
import { useLanguage } from "@/i18n/LanguageContext";
import { isValidPassword } from "@/utils/authValidation";

function ResetPasswordContent() {
  const { t, tUi } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [message, setMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetSucceeded, setResetSucceeded] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const submissionLocked = useRef(false);

  useEffect(() => {
    if (!redirecting) return undefined;
    const timer = setTimeout(() => router.replace("/login"), 2000);
    return () => clearTimeout(timer);
  }, [redirecting, router]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submissionLocked.current || resetSucceeded) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") || "");
    const confirmPassword = String(form.get("confirmPassword") || "");
    if (!isValidPassword(password)) {
      setMessage("");
      setPasswordError(tUi("Use at least 8 characters."));
      return;
    }
    setPasswordError("");
    if (password !== confirmPassword) {
      setMessage("");
      setConfirmPasswordError(tUi("Passwords do not match."));
      return;
    }
    setConfirmPasswordError("");
    submissionLocked.current = true;
    setLoading(true);
    setMessage("");
    try {
      const token = searchParams.get("token") || String(form.get("token") || "").trim();
      await resetPassword(token, password);
      setResetSucceeded(true);
      setMessage(t("auth.resetSuccess"));
      setRedirecting(true);
    } catch (error) {
      setMessage(error.message || t("auth.resetRequestError"));
    } finally {
      submissionLocked.current = false;
      setLoading(false);
    }
  }

  return (
    <AuthLayout title={t("auth.resetTitle")}>
      <form onSubmit={handleSubmit} noValidate className="grid gap-5">
        {!searchParams.get("token") && <Input label={t("auth.resetToken")} id="reset-token" name="token" />}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="reset-password" className="text-sm font-semibold">{t("auth.newPassword")}</label>
            <button type="button" onClick={() => setShowPassword((value) => !value)} className="text-xs font-bold text-[var(--color-primary)]">
              {showPassword ? t("auth.hide") : t("auth.show")}
            </button>
          </div>
          <Input id="reset-password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} maxLength={128} onChange={() => setPasswordError("")} error={passwordError} required />
        </div>
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="confirm-reset-password" className="text-sm font-semibold">{t("auth.confirmNewPassword")}</label>
            <button type="button" onClick={() => setShowConfirmPassword((value) => !value)} className="text-xs font-bold text-[var(--color-primary)]">
              {showConfirmPassword ? t("auth.hide") : t("auth.show")}
            </button>
          </div>
          <Input id="confirm-reset-password" name="confirmPassword" type={showConfirmPassword ? "text" : "password"} autoComplete="new-password" minLength={8} maxLength={128} onChange={() => setConfirmPasswordError("")} error={confirmPasswordError} required />
        </div>
        <p className="text-xs text-[var(--color-muted)]">{t("auth.passwordPolicy")}</p>
        <Button type="submit" size="lg" disabled={loading || resetSucceeded}>{loading ? t("auth.resetting") : t("auth.resetTitle")}</Button>
        {message && <p className="text-sm" role="status">{message}</p>}
      </form>
    </AuthLayout>
  );
}

function ResetPasswordSuspenseFallback() {
  const { t } = useLanguage();
  return <AuthLayout title={t("auth.resetTitle")}><div>{t("auth.loadingResetForm")}</div></AuthLayout>;
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordSuspenseFallback />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
