"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { SummaryCard } from "@/components/dashboard/SummaryCard";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/i18n/LanguageContext";
import { formatPaise } from "@/utils/format";
import { financialReportService } from "@/services/financialReportService";

function FinancialReportContent() {
  const { user } = useAuth();
  const { t, language, tUi } = useLanguage();
  const [summary, setSummary] = useState(null);
  const [months, setMonths] = useState([]);
  const [categories, setCategories] = useState([]);
  const [methods, setMethods] = useState([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [year, setYear] = useState(String(new Date().getUTCFullYear()));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const permitted = ["ADMIN", "TREASURER"].includes(user?.role);

  async function load() {
    if (!permitted) return;
    setLoading(true);
    setError("");
    const params = { startDate, endDate, year: startDate || endDate ? undefined : year };
    try {
      const [summaryData, monthlyData, categoryData] = await Promise.all([
        financialReportService.summary(params),
        financialReportService.monthly(params),
        financialReportService.categories(params)
      ]);
      setSummary(summaryData.summary);
      setMonths(monthlyData.months);
      setCategories(categoryData.categories);
      if (user?.role === "ADMIN" || user?.role === "TREASURER") {
        const methodData = await financialReportService.paymentMethods(params);
        setMethods(methodData.paymentMethods);
      } else {
        setMethods([]);
      }
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user) load();
  }, [user]);

  if (!permitted) {
    return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">{t("dashboard.states.restricted")}</div>;
  }

  const odia = language === "or";
  const maxMonthly = Math.max(
    1,
    ...months.flatMap((item) => [item.incomePaise || 0, item.expenditurePaise || 0])
  );

  function download(type, format = "csv") {
    const params = { startDate, endDate, year: startDate || endDate ? undefined : year };
    window.open(financialReportService.exportUrl(type, params, format), "_blank", "noopener,noreferrer");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Financial reports")}</p>
          <h1 className="mt-2 text-2xl font-bold">{tUi("Financial analytics")}</h1>
        </div>
        {permitted && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => download("donations")}>{tUi("Donation CSV")}</Button>
            <Button variant="secondary" onClick={() => download("expenses")}>{tUi("Expense CSV")}</Button>
          </div>
        )}
      </div>

      <section className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:grid-cols-5">
        <Input label={tUi("Start date")} type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        <Input label={tUi("End date")} type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        <Input label={tUi("Year")} type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(event.target.value)} />
        <div />
        <Button onClick={load}>{tUi("Apply filters")}</Button>
      </section>

      {error && <div className="rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {loading ? (
        <div className="p-8 text-center text-[var(--color-muted)]">{t("common.loading")}</div>
      ) : (
        <>
          {summary && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <SummaryCard label={tUi("Total donations")} value={formatPaise(summary.totalDonationsPaise, language)} tone="saffron" detail={`${summary.totalDonationCount} ${tUi("transactions")}`} />
              <SummaryCard label={tUi("Verified donations")} value={formatPaise(summary.totalVerifiedDonationsPaise, language)} tone="success" detail={`${summary.verifiedDonationCount} ${tUi("transactions")}`} />
              <SummaryCard label={tUi("Total expenses")} value={formatPaise(summary.totalApprovedExpensesPaise, language)} detail={`${summary.approvedExpenseCount} ${tUi("transactions")}`} />
              <SummaryCard label={tUi("Net income")} value={formatPaise(summary.netIncomePaise, language)} tone="saffron" />
              <SummaryCard label={tUi("Outstanding expenses")} value={formatPaise(summary.totalOutstandingExpensesPaise, language)} />
            </div>
          )}

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
              <h2 className="font-bold">{tUi("Monthly income vs expenditure")}</h2>
              {months.length ? (
                <div className="mt-5 space-y-4">
                  {months.map((month) => (
                    <div key={month.key}>
                      <div className="mb-2 flex justify-between text-xs"><span className="font-semibold">{month.key}</span><span>{formatPaise(month.netPaise, language)}</span></div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="h-3 overflow-hidden rounded-full bg-[var(--color-border)]"><div className="h-full bg-[var(--color-success)]" style={{ width: `${Math.round((month.incomePaise / maxMonthly) * 100)}%` }} /></div>
                        <div className="h-3 overflow-hidden rounded-full bg-[var(--color-border)]"><div className="h-full bg-[var(--color-primary)]" style={{ width: `${Math.round((month.expenditurePaise / maxMonthly) * 100)}%` }} /></div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-5 text-sm text-[var(--color-muted)]">{tUi("No financial records.")}</p>}
            </div>

            <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
              <h2 className="font-bold">{tUi("Expense category breakdown")}</h2>
              {categories.length ? (
                <div className="mt-5 space-y-3">
                  {categories.map((item) => (
                    <div key={item.category}>
                      <div className="mb-1 flex justify-between text-xs"><span className="font-semibold">{tUi(item.category)}</span><span>{formatPaise(item.totalPaise, language)}</span></div>
                      <div className="h-2 rounded-full bg-[var(--color-border)]"><div className="h-full rounded-full bg-[var(--color-primary)]" style={{ width: `${Math.round((item.totalPaise / Math.max(...categories.map((category) => category.totalPaise), 1)) * 100)}%` }} /></div>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-5 text-sm text-[var(--color-muted)]">{tUi("No expense category data.")}</p>}
            </div>
          </section>

          {permitted && methods.length > 0 && (
            <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
              <h2 className="font-bold">{tUi("Donation payment methods")}</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {methods.map((item) => <div key={item.paymentMethod} className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-4"><p className="text-xs text-[var(--color-muted)]">{tUi(item.paymentMethod)}</p><p className="mt-1 font-bold">{formatPaise(item.totalPaise, language)}</p><p className="mt-1 text-xs">{item.count} {tUi("transactions")}</p></div>)}
              </div>
            </section>
          )}

          {summary && (
            <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
              <h2 className="font-bold">{tUi("Pending and outstanding totals")}</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <p>{tUi("Pending donations")}: <strong>{formatPaise(summary.pendingDonationsPaise, language)}</strong> ({summary.pendingDonationCount})</p>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default function FinancialReportPage() {
  return <ProtectedRoute><DashboardLayout><FinancialReportContent /></DashboardLayout></ProtectedRoute>;
}
