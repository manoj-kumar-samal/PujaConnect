"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/i18n/LanguageContext";
import { resendRegistrationOtp, verifyRegistrationOtp } from "@/services/authService";

export default function LoginPage() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [verificationEmail, setVerificationEmail] = useState("");
  const [verificationOtp, setVerificationOtp] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationError, setVerificationError] = useState("");
  const [verificationMessage, setVerificationMessage] = useState("");
  const [verificationComplete, setVerificationComplete] = useState(false);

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
      setError(requestError.code === "EMAIL_NOT_VERIFIED"
        ? requestError.message
        : t("auth.loginError"));
      if (requestError.code === "EMAIL_NOT_VERIFIED" && identifier.includes("@")) {
        setVerificationComplete(false);
        setVerificationEmail(identifier.toLowerCase());
        setVerificationOtp("");
        setVerificationSent(false);
        setVerificationError("");
        setVerificationMessage("");
      }
    } finally {
      setLoading(false);
    }
  }

  async function sendVerificationCode() {
    setVerificationError("");
    setVerificationMessage("");
    setLoading(true);
    try {
      await resendRegistrationOtp(verificationEmail);
      setVerificationSent(true);
      setVerificationMessage("If an unverified account exists, a verification code has been sent.");
    } catch (requestError) {
      setVerificationError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  async function verifyEmailCode(event) {
    event.preventDefault();
    setVerificationError("");
    setLoading(true);
    try {
      await verifyRegistrationOtp(verificationEmail, verificationOtp);
      setVerificationSent(false);
      setVerificationOtp("");
      setVerificationEmail("");
      setVerificationComplete(true);
      setVerificationMessage("");
    } catch (requestError) {
      setVerificationError(requestError.message);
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
      {verificationComplete && <p className="mt-4 text-sm text-[var(--color-success)]" role="status">Email verified. Sign in to continue.</p>}
      {verificationEmail && (
        <form onSubmit={verifyEmailCode} className="mt-6 grid gap-4 border-t border-[var(--color-border)] pt-5">
          <p className="text-sm text-[var(--color-muted)]">Verify your email address to continue signing in.</p>
          {verificationSent && (
            <Input
              label="Email verification code"
              value={verificationOtp}
              onChange={(event) => setVerificationOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
            />
          )}
          {verificationError && <p className="text-sm font-semibold text-[var(--color-error)]" role="alert">{verificationError}</p>}
          {verificationMessage && <p className="text-sm text-[var(--color-success)]" role="status">{verificationMessage}</p>}
          {!verificationSent
            ? <Button type="button" variant="secondary" disabled={loading} onClick={sendVerificationCode}>{loading ? "Sending..." : "Send verification code"}</Button>
            : <div className="grid gap-2">
              <Button type="submit" variant="secondary" disabled={loading || verificationOtp.length !== 6}>{loading ? "Verifying..." : "Verify email"}</Button>
              <Button type="button" variant="secondary" disabled={loading} onClick={sendVerificationCode}>Resend verification code</Button>
            </div>}
        </form>
      )}
    </AuthLayout>
  );
}
