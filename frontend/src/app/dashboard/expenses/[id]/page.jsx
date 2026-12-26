"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { useAuth } from "@/context/AuthContext";
import { expenseService } from "@/services/expenseService";
import { formatDate, formatPaise } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function ExpenseDetailsContent() {
  const { t, tUi } = useLanguage();
  const params = useParams();
  const { user } = useAuth();
  const [expense, setExpense] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [payment, setPayment] = useState({ amountRupees: "", paymentMethod: "CASH", paymentDate: new Date().toISOString().slice(0, 10), transactionReference: "", idempotencyKey: "" });
  useEffect(() => { if (!params?.id) return; expenseService.get(params.id).then((data) => setExpense(data.expense)).catch((e) => setError(tUi(e.message))); expenseService.history(params.id).then((data) => setHistory(data.history)).catch(() => setHistory([])); }, [params?.id]);
  async function recordPayment(event) {
    event.preventDefault();
    try {
      const amountPaise = Math.round(Number(payment.amountRupees) * 100);
      if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) throw new Error("Enter a valid positive payment amount");
      const data = await expenseService.payment(params.id, { amountPaise, paymentMethod: payment.paymentMethod, paymentDate: payment.paymentDate, transactionReference: payment.transactionReference, idempotencyKey: payment.idempotencyKey || `pay-${crypto.randomUUID()}` });
      setExpense(data.expense);
    } catch (e) { setError(tUi(e.message)); }
  }

  async function remove() {
    if (!window.confirm(tUi("Delete this expense?"))) return;
    try {
      await expenseService.remove(params.id);
      window.location.href = "/dashboard/expenses";
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }
  if (error) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>;
  if (!expense) return <div className="p-8 text-[var(--color-muted)]">{tUi("Loading expense...")}</div>;
  if (!["ADMIN", "SECRETARY", "TREASURER"].includes(user?.role)) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Expense records are restricted.</div>;
  const canManage = user?.role === "ADMIN" || user?.role === "TREASURER";
  return <div className="mx-auto max-w-5xl space-y-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Expense record")}</p><h1 className="mt-2 text-2xl font-bold">{expense.title}</h1><p className="mt-1 text-sm text-[var(--color-muted)]">{expense.expenseNumber}</p></div>{canManage && <div className="flex gap-2"><Button variant="secondary" onClick={() => window.location.href = `/dashboard/expenses/${params.id}/edit`}>{tUi("Edit")}</Button><Button variant="secondary" onClick={remove}>{tUi("Delete")}</Button></div>}</div>
    <section className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2 lg:grid-cols-3"><div><p className="text-xs text-[var(--color-muted)]">{tUi("Amount")}</p><p className="mt-1 text-xl font-bold">{formatPaise(expense.amountPaise)}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Payment")}</p><div className="mt-1"><Badge variant={expense.paymentStatus === "PAID" ? "success" : expense.paymentStatus === "PARTIALLY_PAID" ? "warning" : "default"}>{tUi(expense.paymentStatus)}</Badge></div></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Paid amount")}</p><p className="mt-1 font-semibold">{formatPaise(expense.paidAmountPaise)}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Category")}</p><p className="mt-1 font-semibold">{tUi(expense.category)}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Expense date")}</p><p className="mt-1 font-semibold">{formatDate(expense.expenseDate)}</p></div>{expense.vendorId && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Vendor")}</p><p className="mt-1 font-semibold">{expense.vendorId.vendorName || "-"}</p></div>}</section>
    {canManage && expense.paymentStatus !== "PAID" && <form onSubmit={recordPayment} className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:grid-cols-4"><h2 className="font-bold md:col-span-4">{tUi("Record payment")}</h2><Input label={tUi("Amount (INR)")} type="number" min="0.01" step="0.01" value={payment.amountRupees} onChange={(e) => setPayment({ ...payment, amountRupees: e.target.value })} required /><Select label={tUi("Method")} value={payment.paymentMethod} onChange={(e) => setPayment({ ...payment, paymentMethod: e.target.value })}><option>{tUi("CASH")}</option><option>{tUi("UPI")}</option><option>{tUi("BANK_TRANSFER")}</option><option>{tUi("ONLINE")}</option></Select><Input label={tUi("Payment date")} type="date" value={payment.paymentDate} onChange={(e) => setPayment({ ...payment, paymentDate: e.target.value })} required /><Button type="submit">{tUi("Record payment")}</Button></form>}
    <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"><h2 className="font-bold">{tUi("Audit history")}</h2>{history.length ? <div className="mt-4 grid gap-3">{history.map((item) => <div key={item._id} className="border-b border-[var(--color-border)] pb-3 text-sm">    <p className="font-semibold">{tUi(item.action.replaceAll("_", " "))}</p><p className="mt-1 text-xs text-[var(--color-muted)]">{formatDate(item.createdAt)} · {item.actorId?.fullName || tUi("System")}</p></div>)}</div> : <p className="mt-4 text-sm text-[var(--color-muted)]">{tUi("No audit history recorded.")}</p>}</section>
  </div>;
}
export default function ExpenseDetailsPage() { return <ProtectedRoute><DashboardLayout><ExpenseDetailsContent /></DashboardLayout></ProtectedRoute>; }
