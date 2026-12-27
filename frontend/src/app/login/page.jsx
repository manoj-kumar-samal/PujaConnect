"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/i18n/LanguageContext";

export default function LoginPage() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const identifier = String(form.get("identifier") || "").trim();
    const password = String(form.get("password") || "");
    if (!identifier || !password) {
      setError(t("auth.enterCredentials"));
      return;
    }

    setLoading(true);
    try {
      await login(identifier, password);
      router.replace("/");
    } catch (requestError) {
      setError(t("auth.loginError"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title={t("auth.signInTitle")}>
      <form onSubmit={handleSubmit} noValidate className="grid gap-5">
        <Input label="Email or mobile number" id="login-identifier" name="identifier" type="text" autoComplete="username" />
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="login-password" className="text-sm font-semibold">{t("auth.password")}</label>
            <button type="button" onClick={() => setShowPassword((value) => !value)} className="text-xs font-bold text-[var(--color-primary)]">
              {showPassword ? t("auth.hide") : t("auth.show")}
            </button>
          </div>
          <Input id="login-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" />
        </div>
        {error && <p className="text-sm font-semibold text-[var(--color-error)]" role="alert">{error}</p>}
        <Button type="submit" size="lg" disabled={loading}>{loading ? t("auth.signingIn") : t("auth.signIn")}</Button>
        <Link href="/forgot-password" className="text-center text-sm font-bold text-[var(--color-primary)]">{t("auth.forgotPassword")}</Link>
        <p className="text-center text-sm text-[var(--color-muted)]">
          {t("auth.noAccount")}{" "}
          <Link href="/register" className="font-bold text-[var(--color-primary)]">{t("auth.registerNow")}</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
