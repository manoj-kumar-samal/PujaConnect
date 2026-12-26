"use client";

import { AuthLayout } from "@/components/layout/AuthLayout";
import { useLanguage } from "@/i18n/LanguageContext";

export function AccessDeniedContent() {
  const { t } = useLanguage();
  return (
    <AuthLayout title={t("auth.accessDenied")}>
      <p className="text-[var(--color-muted)]">{t("auth.permissionDenied")}</p>
    </AuthLayout>
  );
}
