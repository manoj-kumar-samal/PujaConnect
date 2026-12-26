"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Badge } from "@/components/common/Badge";
import { useAuth } from "@/context/AuthContext";
import { vendorService } from "@/services/expenseService";
import { useLanguage } from "@/i18n/LanguageContext";

function VendorsContent() {
  const { user } = useAuth();
  const { t, tUi } = useLanguage();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async (page = 1) => { setLoading(true); setError(""); try { const data = await vendorService.list({ page, limit: 20, search, status }); setItems(data.vendors); setPagination(data.pagination); } catch (e) { setError(tUi(e.message)); } finally { setLoading(false); } }, [search, status]);
  useEffect(() => { load(1); }, [load]);
  if (user?.role !== "ADMIN" && user?.role !== "TREASURER") return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Vendor records are restricted.</div>;
  return <div className="space-y-6"><div className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Expense directory")}</p><h1 className="mt-2 text-2xl font-bold">{t("dashboard.nav.vendors")}</h1></div><Button onClick={() => window.location.href = "/dashboard/vendors/new"}>{t("dashboard.actions.addVendor")}</Button></div><section className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:grid-cols-2"><Input label={tUi("Search")} value={search} onChange={(e) => setSearch(e.target.value)} /><Select label={tUi("Status")} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{tUi("All")}</option><option value="ACTIVE">{tUi("Active")}</option><option value="INACTIVE">{tUi("Inactive")}</option></Select></section>{error && <div className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700">{error}</div>}<section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">{loading ? <div className="p-8 text-center text-[var(--color-muted)]">{tUi("Loading vendors...")}</div> : items.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]"><tr><th className="p-4">{tUi("Vendor")}</th><th className="p-4">{tUi("Contact person")}</th><th className="p-4">{tUi("Phone")}</th><th className="p-4">{tUi("Business type")}</th><th className="p-4">{tUi("Status")}</th><th className="p-4">{tUi("Actions")}</th></tr></thead><tbody>{items.map((item) => <tr key={item.id || item._id} className="border-t border-[var(--color-border)]"><td className="p-4 font-semibold">{item.vendorName}</td><td className="p-4">{item.contactPerson || "-"}</td><td className="p-4">{item.phoneNumber || "-"}</td><td className="p-4">{item.businessType || "-"}</td><td className="p-4"><Badge variant={item.isActive ? "success" : "default"}>{tUi(item.isActive ? "ACTIVE" : "INACTIVE")}</Badge></td><td className="p-4"><a className="font-bold text-[var(--color-primary)]" href={`/dashboard/vendors/${item.id || item._id}`}>{tUi("View")}</a></td></tr>)}</tbody></table></div> : <div className="p-8 text-center text-[var(--color-muted)]">{tUi("No vendors found.")}</div>}<div className="flex items-center justify-between border-t border-[var(--color-border)] p-4"><span className="text-sm text-[var(--color-muted)]">{pagination.total} {tUi("Vendors")}</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>{tUi("Previous")}</Button><Button size="sm" variant="secondary" disabled={pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1)}>{tUi("Next")}</Button></div></div></section></div>;
}
export default function VendorsPage() { return <ProtectedRoute><DashboardLayout><VendorsContent /></DashboardLayout></ProtectedRoute>; }
