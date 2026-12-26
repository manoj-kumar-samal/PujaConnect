"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Badge } from "@/components/common/Badge";
import { useAuth } from "@/context/AuthContext";
import { expenseCategoryService } from "@/services/expenseService";
import { useLanguage } from "@/i18n/LanguageContext";

function CategoryContent() {
  const { t, tUi } = useLanguage();
  const { user } = useAuth();
  const [categories, setCategories] = useState([]);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await expenseCategoryService.list();
      setCategories(data.categories);
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  if (!["ADMIN", "TREASURER"].includes(user?.role)) {
    return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Only administrators and treasurers can manage expense categories.</div>;
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    try {
      if (editingId) await expenseCategoryService.update(editingId, { name });
      else await expenseCategoryService.create({ name });
      setName("");
      setEditingId(null);
      await load();
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }

  async function changeStatus(category) {
    if (!window.confirm(t("dashboard.confirmations.changeCategoryStatus", { action: tUi(category.isActive ? "Deactivate" : "Activate"), name: category.name }))) return;
    try {
      await expenseCategoryService.status(category._id, !category.isActive);
      await load();
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Expense configuration")}</p>
        <h1 className="mt-2 text-2xl font-bold">{tUi("Expense categories")}</h1>
      </div>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <Input label={editingId ? "Edit category" : "New category"} value={name} onChange={(event) => setName(event.target.value)} required className="min-w-64 flex-1" />
        <Button type="submit">{editingId ? "Save category" : "Add category"}</Button>
        {editingId && <Button type="button" variant="secondary" onClick={() => { setEditingId(null); setName(""); }}>{tUi("Cancel")}</Button>}
      </form>
      {error && <div className="rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        {loading ? <div className="p-8 text-center text-[var(--color-muted)]">Loading categories...</div> : (
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]"><tr><th className="p-4">{tUi("Category")}</th><th className="p-4">{tUi("Status")}</th><th className="p-4">{tUi("Actions")}</th></tr></thead>
            <tbody>{categories.map((category) => (
              <tr key={category._id} className="border-t border-[var(--color-border)]">
                <td className="p-4 font-semibold">{category.name}</td>
                <td className="p-4"><Badge variant={category.isActive ? "success" : "default"}>{category.isActive ? "ACTIVE" : "INACTIVE"}</Badge></td>
                <td className="p-4">
                  <div className="flex gap-3">
                    <button type="button" className="font-bold text-[var(--color-primary)]" onClick={() => { setEditingId(category._id); setName(category.name); }}>{tUi("Edit")}</button>
                    <button type="button" className="font-bold text-[var(--color-primary)]" onClick={() => changeStatus(category)}>{category.isActive ? "Deactivate" : "Activate"}</button>
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </div>
  );
}

export default function ExpenseCategoriesPage() {
  return <ProtectedRoute><DashboardLayout><CategoryContent /></DashboardLayout></ProtectedRoute>;
}
