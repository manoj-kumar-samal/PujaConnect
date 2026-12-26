"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Badge } from "@/components/common/Badge";
import { SummaryCard } from "@/components/dashboard/SummaryCard";
import { useAuth } from "@/context/AuthContext";
import { expenseService } from "@/services/expenseService";
import { formatDate, formatPaise } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function ExpensesContent() {
  const { user } = useAuth();
  const { t, tUi } = useLanguage();
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (page = 1) => {
    setLoading(true); setError("");
    try {
      const [list, report] = await Promise.all([
        expenseService.list({ page, limit: 20, search, category, paymentStatus }),
        expenseService.stats()
      ]);
      setItems(list.expenses); setPagination(list.pagination); setStats(report);
    } catch (requestError) { setError(tUi(requestError.message)); }
    finally { setLoading(false); }
  }, [search, category, paymentStatus]);
  useEffect(() => { load(1); }, [load]);

  if (!["ADMIN", "SECRETARY", "TREASURER"].includes(user?.role)) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Expense records are restricted.</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Financial records")}</p><h1 className="mt-2 text-2xl font-bold">{t("dashboard.nav.expenses")}</h1></div>{["ADMIN", "TREASURER"].includes(user?.role) && <Button onClick={() => window.location.href = "/dashboard/expenses/new"}>{t("dashboard.actions.addExpense")}</Button>}</div>
      {stats && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"><SummaryCard label="Total expenses" value={formatPaise(stats.totalApprovedExpensesPaise)} tone="success" /><SummaryCard label="Total paid" value={formatPaise(stats.totalPaidAmountPaise)} /><SummaryCard label="Outstanding" value={formatPaise(stats.outstandingAmountPaise)} tone="saffron" /></div>}
      <section className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:grid-cols-3">
        <Input label={tUi("Search")} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Number, title or vendor" />
        <Input label={tUi("Category")} value={category} onChange={(event) => setCategory(event.target.value)} />
        <Select label={tUi("Payment")} value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)}><option value="">{tUi("All")}</option><option>{tUi("UNPAID")}</option><option>{tUi("PARTIALLY_PAID")}</option><option>{tUi("PAID")}</option></Select>
      </section>
      {error && <div className="rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        {loading ? <div className="p-8 text-center text-sm text-[var(--color-muted)]">{tUi("Loading expenses...")}</div> : items.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]"><tr><th className="p-4">{tUi("Expense")}</th><th className="p-4">{tUi("Category")}</th><th className="p-4">{tUi("Vendor")}</th><th className="p-4">{tUi("Amount")}</th><th className="p-4">{tUi("Date")}</th><th className="p-4">{tUi("Payment")}</th><th className="p-4">{tUi("Actions")}</th></tr></thead><tbody>{items.map((item) => <tr key={item.id} className="border-t border-[var(--color-border)]"><td className="p-4"><p className="font-semibold">{item.title}</p><p className="text-xs text-[var(--color-muted)]">{item.expenseNumber}</p></td><td className="p-4">{tUi(item.category)}</td><td className="p-4">{item.vendorId?.vendorName || "-"}</td><td className="p-4 font-bold">{formatPaise(item.amountPaise)}</td><td className="p-4">{formatDate(item.expenseDate)}</td><td className="p-4"><Badge variant={item.paymentStatus === "PAID" ? "success" : item.paymentStatus === "PARTIALLY_PAID" ? "warning" : "default"}>{tUi(item.paymentStatus)}</Badge></td><td className="p-4"><a className="font-bold text-[var(--color-primary)]" href={`/dashboard/expenses/${item.id}`}>{tUi("View")}</a></td></tr>)}</tbody></table></div> : <div className="p-8 text-center text-sm text-[var(--color-muted)]">{tUi("No expense records found.")}</div>}
        <div className="flex items-center justify-between border-t border-[var(--color-border)] p-4"><span className="text-sm text-[var(--color-muted)]">{pagination.total} {tUi("Expenses")}</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>{tUi("Previous")}</Button><Button size="sm" variant="secondary" disabled={pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1)}>{tUi("Next")}</Button></div></div>
      </section>
    </div>
  );
}

export default function ExpensesPage() { return <ProtectedRoute><DashboardLayout><ExpensesContent /></DashboardLayout></ProtectedRoute>; }
