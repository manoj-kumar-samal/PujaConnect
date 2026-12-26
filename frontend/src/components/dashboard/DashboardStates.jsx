"use client";

import { useLanguage } from "@/i18n/LanguageContext";

export function DashboardLoading() {
  const { t } = useLanguage();
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label={t("dashboard.loading.loadingTasks")}>
      {[1, 2, 3, 4].map((item) => (
        <div key={item} className="h-28 animate-pulse rounded-[var(--radius-lg)] bg-[var(--color-border)]" />
      ))}
    </div>
  );
}

export function DashboardError({ message, onRetry }) {
  const { t } = useLanguage();
  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--color-error-soft)] bg-[var(--color-surface)] p-6">
      <p className="font-bold text-[var(--color-error)]">{t("dashboard.states.restricted")}</p>
      <p className="mt-2 text-sm text-[var(--color-muted)]">{message}</p>
      {onRetry && <button type="button" onClick={onRetry} className="mt-4 text-sm font-bold text-[var(--color-primary)]">{t("common.loading") === "Loading..." ? "Try again" : "ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ"}</button>}
    </div>
  );
}
