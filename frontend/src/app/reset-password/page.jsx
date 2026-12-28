"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { resetPassword } from "@/services/authService";
import { useLanguage } from "@/i18n/LanguageContext";
import { isValidPassword } from "@/utils/authValidation";

function ResetPasswordContent() {
  const { t, tUi } = useLanguage();
  const searchParams = useSearchParams();
  const [message, setMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") || "");
    if (!isValidPassword(password)) {
      setMessage("");
      setPasswordError(tUi("Use at least 8 characters."));
      return;
    }
    setPasswordError("");
    setLoading(true);
    setMessage("");
    try {
      const token = searchParams.get("token") || String(form.get("token") || "").trim();
      await resetPassword(token, password);
      setMessage(t("auth.resetSuccess"));
    } catch (error) {
      setMessage(t("auth.resetRequestError"));
    } finally {
      setLoading(false);
    }

  }

  return (
    <AuthLayout title={t("auth.resetTitle")}>
      <form onSubmit={handleSubmit} noValidate className="grid gap-5">
        {!searchParams.get("token") && <Input label={t("auth.resetToken")} id="reset-token" name="token" />}
        <Input label={t("auth.newPassword")} id="reset-password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} onChange={() => setPasswordError("")} error={passwordError} />
        <p className="text-xs text-[var(--color-muted)]">{t("auth.passwordPolicy")}</p>
        <Button type="submit" size="lg" disabled={loading}>{loading ? t("auth.resetting") : t("auth.resetTitle")}</Button>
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
