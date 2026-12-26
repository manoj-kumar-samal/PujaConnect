"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { forgotPassword } from "@/services/authService";
import { useLanguage } from "@/i18n/LanguageContext";

export default function ForgotPasswordPage() {
  const { t } = useLanguage();
  const [message, setMessage] = useState("");
  const [developmentToken, setDevelopmentToken] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    setDevelopmentToken("");
    try {
      const form = new FormData(event.currentTarget);
      const payload = await forgotPassword(String(form.get("email") || "").trim());
      setMessage(payload.message);
      if (payload.developmentResetToken) setDevelopmentToken(payload.developmentResetToken);
    } catch (error) {
      setMessage(t("auth.resetRequestError"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title={t("auth.forgotTitle")}>
      <form onSubmit={handleSubmit} noValidate className="grid gap-5">
        <Input label={t("auth.emailAddress")} id="forgot-email" name="email" type="email" autoComplete="email" />
        <Button type="submit" size="lg" disabled={loading}>{loading ? t("auth.submitting") : t("auth.requestReset")}</Button>
        {message && <p className="text-sm text-[var(--color-muted)]" role="status">{message}</p>}
        {developmentToken && (
          <p className="break-all text-xs text-[var(--color-warning)]">
            {t("auth.developmentResetToken")}: <code>{developmentToken}</code>
          </p>
        )}
        <Link href="/login" className="text-center text-sm font-bold text-[var(--color-primary)]">{t("auth.backToSignIn")}</Link>
      </form>
    </AuthLayout>
  );
}
