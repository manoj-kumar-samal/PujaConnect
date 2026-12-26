"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Textarea } from "@/components/common/Textarea";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { expenseService, vendorService } from "@/services/expenseService";
import { useLanguage } from "@/i18n/LanguageContext";

function EditExpenseContent() {
  const { tUi } = useLanguage();
  const { user } = useAuth();
  const params = useParams();
  const [form, setForm] = useState({ title: "", description: "", category: "Miscellaneous", amountRupees: "", paymentMethod: "CASH", expenseDate: "" });
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!params?.id) return;
    Promise.all([expenseService.get(params.id), vendorService.categories()])
      .then(([expenseData, categoryData]) => {
        const expense = expenseData.expense;
        setForm({
          title: expense.title || "",
          description: expense.description || "",
          category: expense.category || "Miscellaneous",
          amountRupees: (expense.amountPaise / 100).toFixed(2),
          paymentMethod: expense.paymentMethod || "CASH",
          expenseDate: expense.expenseDate ? new Date(expense.expenseDate).toISOString().slice(0, 10) : ""
        });
        setCategories(categoryData.categories);
      })
      .catch((requestError) => setError(tUi(requestError.message)));
  }, [params?.id, tUi]);

  if (!["ADMIN", "TREASURER"].includes(user?.role)) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Only administrators and treasurers can edit expenses.</div>;

  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const rupees = Number(form.amountRupees);
      if (!Number.isFinite(rupees) || rupees <= 0) throw new Error("Enter a valid positive amount");
      const amountPaise = Math.round(rupees * 100);
      await expenseService.update(params.id, {
        title: form.title,
        description: form.description,
        category: form.category,
        amountPaise,
        paymentMethod: form.paymentMethod,
        expenseDate: form.expenseDate
      });
      window.location.href = `/dashboard/expenses/${params.id}`;
    } catch (requestError) { setError(tUi(requestError.message)); } finally { setSaving(false); }
  }

  return <div className="mx-auto max-w-3xl space-y-6"><h1 className="text-2xl font-bold">{tUi("Edit expense")}</h1><form onSubmit={submit} className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2">
    <Input id="title" label={tUi("Title")} value={form.title} onChange={set("title")} required />
    <Input id="amount" label={tUi("Amount (INR)")} type="number" min="1" step="0.01" value={form.amountRupees} onChange={set("amountRupees")} required />
    <Textarea id="description" label={tUi("Description")} value={form.description} onChange={set("description")} className="sm:col-span-2" />
    <Select id="category" label={tUi("Category")} value={form.category} onChange={set("category")}>{categories.length ? categories.map((item) => <option key={item._id || item.name}>{item.name}</option>) : <><option>{tUi("Miscellaneous")}</option></>}</Select>
    <Select id="paymentMethod" label={tUi("Payment method")} value={form.paymentMethod} onChange={set("paymentMethod")}><option>{tUi("CASH")}</option><option>{tUi("UPI")}</option><option>{tUi("BANK_TRANSFER")}</option><option>{tUi("ONLINE")}</option></Select>
    <Input id="expenseDate" label={tUi("Expense date")} type="date" value={form.expenseDate} onChange={set("expenseDate")} required />
    {error && <p className="sm:col-span-2 rounded-[var(--radius-md)] bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : tUi("Save")}</Button><Button type="button" variant="secondary" onClick={() => window.location.href = `/dashboard/expenses/${params.id}`}>{tUi("Cancel")}</Button></div>
  </form></div>;
}

export default function EditExpensePage() { return <ProtectedRoute><DashboardLayout><EditExpenseContent /></DashboardLayout></ProtectedRoute>; }
