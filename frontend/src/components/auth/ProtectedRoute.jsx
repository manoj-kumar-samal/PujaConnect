"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { LoadingState } from "@/components/common/LoadingState";

export function ProtectedRoute({ children, roles = [], permissions = [] }) {
  const { user, loading } = useAuth();
  const { hasPermission } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading) return <LoadingState label="Checking session" />;
  if (!user) return null;
  if (roles.length && !roles.includes(user.role)) {
    return <AccessDenied />;
  }
  if (permissions.length && permissions.some((permission) => !hasPermission(permission))) return <AccessDenied />;
  return children;
}

export function AccessDenied() {
  return (
    <div className="mx-auto max-w-lg rounded-[var(--radius-lg)] border border-[var(--color-error-soft)] bg-[var(--color-surface)] p-8 text-center">
      <h1 className="text-2xl font-bold">Access denied</h1>
      <p className="mt-3 text-[var(--color-muted)]">You do not have permission to view this area.</p>
    </div>
  );
}
