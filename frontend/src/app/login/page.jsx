"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim();
    const password = String(form.get("password") || "");
    if (!email || !password) {
      setError("Enter your email and password.");
      return;
    }

    setLoading(true);
    try {
      await login(email, password);
      router.push("/");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Committee sign in">
      <form onSubmit={handleSubmit} noValidate className="grid gap-5">
        <Input label="Email address" id="login-email" name="email" type="email" autoComplete="email" />
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="login-password" className="text-sm font-semibold">Password</label>
            <button type="button" onClick={() => setShowPassword((value) => !value)} className="text-xs font-bold text-[var(--color-primary)]">
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          <Input id="login-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" />
        </div>
        {error && <p className="text-sm font-semibold text-[var(--color-error)]" role="alert">{error}</p>}
        <Button type="submit" size="lg" disabled={loading}>{loading ? "Signing in..." : "Sign in"}</Button>
        <Link href="/forgot-password" className="text-center text-sm font-bold text-[var(--color-primary)]">Forgot password?</Link>
      </form>
    </AuthLayout>
  );
}
