"use client";

import { useLanguage } from "@/i18n/LanguageContext";

export function MonthlyChart({ months = [], title = null }) {
  const { t } = useLanguage();
  title = title || (t("common.loading") === "Loading..." ? "Monthly activity" : "ମାସିକ କାର୍ଯ୍ୟକଳାପ");
  const data = Array.isArray(months) ? months : [];
  if (!data.length) {
    return (
      <div className="flex h-64 items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-[var(--color-border)] text-sm text-[var(--color-muted)]">
        No monthly transaction data
      </div>
    );
  }

  const values = data.flatMap((item) => [item.donationsPaise || 0, item.expensesPaise || 0]);
  const max = Math.max(...values, 1);
  const chartHeight = 180;
  const chartWidth = Math.max(data.length * 52, 260);

  return (
    <section className="min-w-0 max-w-full rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
      <h2 className="text-base font-bold">{title}</h2>
      <div className="mt-5 max-w-full overflow-x-auto">
        <svg width={chartWidth} height={chartHeight + 36} role="img" aria-label={title} className="min-w-full">
          {data.map((item, index) => {
            const groupWidth = chartWidth / data.length;
            const x = index * groupWidth + 8;
            const donationHeight = ((item.donationsPaise || 0) / max) * chartHeight;
            const expenseHeight = ((item.expensesPaise || 0) / max) * chartHeight;
            return (
              <g key={item.key}>
                <rect x={x} y={chartHeight - donationHeight} width={Math.max(groupWidth * 0.28, 8)} height={donationHeight} rx="3" fill="var(--color-primary)" />
                <rect x={x + Math.max(groupWidth * 0.32, 10)} y={chartHeight - expenseHeight} width={Math.max(groupWidth * 0.28, 8)} height={expenseHeight} rx="3" fill="var(--color-accent)" />
                <text x={x} y={chartHeight + 20} fontSize="10" fill="var(--color-muted)">
                  {String(item.label || "").split(" ")[0]}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-3 flex gap-5 text-xs text-[var(--color-muted)]">
        <span><i className="mr-2 inline-block h-2 w-2 rounded-full bg-[var(--color-primary)]" />{t("dashboard.cards.verifiedDonations")}</span>
        <span><i className="mr-2 inline-block h-2 w-2 rounded-full bg-[var(--color-accent)]" />{t("dashboard.cards.approvedExpenses")}</span>
      </div>
    </section>
  );
}
