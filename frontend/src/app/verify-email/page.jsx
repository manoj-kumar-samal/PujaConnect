"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { verifyEmail } from "@/services/authService";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const [message, setMessage] = useState("Verifying...");
  const [error, setError] = useState("");

  useEffect(() => {
    const token = searchParams.get("token");
    if (!token) {
      setError("Verification token is missing.");
      setMessage("");
      return;
    }
    verifyEmail(token)
      .then(() => setMessage("Email verified successfully."))
      .catch((requestError) => {
        setMessage("");
        setError(requestError.message);
      });
  }, [searchParams]);

  return (
    <AuthLayout title="Verify email">
      {message && <p className="text-sm text-[var(--color-success)]">{message}</p>}
      {error && <p className="text-sm text-[var(--color-error)]" role="alert">{error}</p>}
    </AuthLayout>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<AuthLayout title="Verify email"><p className="text-sm">Verifying...</p></AuthLayout>}>
      <VerifyEmailContent />
    </Suspense>
  );
}
