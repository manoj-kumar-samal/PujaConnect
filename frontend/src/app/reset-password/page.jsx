"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { resetPassword } from "@/services/authService";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    try {
      const form = new FormData(event.currentTarget);
      const token = searchParams.get("token") || String(form.get("token") || "").trim();
      const password = String(form.get("password") || "");
      await resetPassword(token, password);
      setMessage("Password reset successful. You can now sign in.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Reset password">
      <form onSubmit={handleSubmit} noValidate className="grid gap-5">
        {!searchParams.get("token") && <Input label="Reset token" id="reset-token" name="token" />}
        <Input label="New password" id="reset-password" name="password" type="password" autoComplete="new-password" />
        <p className="text-xs text-[var(--color-muted)]">Use 12+ characters with uppercase, lowercase, number and symbol.</p>
        <Button type="submit" size="lg" disabled={loading}>{loading ? "Resetting..." : "Reset password"}</Button>
        {message && <p className="text-sm" role="status">{message}</p>}
      </form>
    </AuthLayout>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<AuthLayout title="Reset password"><div>Loading reset form...</div></AuthLayout>}>
      <ResetPasswordContent />
    </Suspense>
  );
}
