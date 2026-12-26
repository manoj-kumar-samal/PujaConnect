"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { LoadingState } from "@/components/common/LoadingState";
import { useLanguage } from "@/i18n/LanguageContext";

export function ProtectedRoute({ children, roles = [], permissions = [] }) {
  const { user, loading } = useAuth();
  const { hasPermission } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading) return <LoadingState label="Loading" />;
  if (!user) return null;
  if (roles.length && !roles.includes(user.role)) {
    return <AccessDenied />;
  }
  if (permissions.length && permissions.some((permission) => !hasPermission(permission))) return <AccessDenied />;
  return children;
}

export function AccessDenied() {
  const { t } = useLanguage();
  return (
    <div className="mx-auto max-w-lg rounded-[var(--radius-lg)] border border-[var(--color-error-soft)] bg-[var(--color-surface)] p-8 text-center">
      <h1 className="text-2xl font-bold">{t("common.error") === "ଗୋଟିଏ ତ୍ରୁଟି ଘଟିଲା।" ? "ପ୍ରବେଶ ନିଷିଦ୍ଧ" : "Access denied"}</h1>
      <p className="mt-3 text-[var(--color-muted)]">{t("dashboard.states.restricted")}</p>
    </div>
  );
}
