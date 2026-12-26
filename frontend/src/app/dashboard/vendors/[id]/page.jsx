"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { vendorService } from "@/services/expenseService";
import { useLanguage } from "@/i18n/LanguageContext";

function VendorDetailsContent() {
  const { t, tUi } = useLanguage();
  const params = useParams();
  const { user } = useAuth();
  const [vendor, setVendor] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { if (!params?.id) return; vendorService.get(params.id).then((data) => setVendor(data.vendor)).catch((e) => setError(tUi(e.message))); }, [params?.id]);
  async function changeStatus(isActive) { if (!window.confirm(t("dashboard.confirmations.changeVendorStatus", { action: tUi(isActive ? "Activate" : "Deactivate") }))) return; try { const data = await vendorService.status(params.id, isActive); setVendor(data.vendor); } catch (e) { setError(tUi(e.message)); } }
  if (error) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>;
  if (!vendor) return <div className="p-8 text-[var(--color-muted)]">{tUi("Loading vendor...")}</div>;
  if (user?.role !== "ADMIN" && user?.role !== "TREASURER") return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Vendor records are restricted.</div>;
  return <div className="mx-auto max-w-4xl space-y-6"><div className="flex items-start justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Vendor profile")}</p><h1 className="mt-2 text-2xl font-bold">{vendor.vendorName}</h1></div><Badge variant={vendor.isActive ? "success" : "default"}>{vendor.isActive ? "ACTIVE" : "INACTIVE"}</Badge></div><section className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2"><div><p className="text-xs text-[var(--color-muted)]">{tUi("Contact person")}</p><p className="mt-1 font-semibold">{vendor.contactPerson || "-"}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Phone")}</p><p className="mt-1 font-semibold">{vendor.phoneNumber || "-"}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Email")}</p><p className="mt-1 font-semibold">{vendor.email || "-"}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Business type")}</p><p className="mt-1 font-semibold">{vendor.businessType || "-"}</p></div><div className="sm:col-span-2"><p className="text-xs text-[var(--color-muted)]">{tUi("Address")}</p><p className="mt-1 font-semibold">{vendor.address || "-"}</p></div></section><div><Button variant="secondary" onClick={() => changeStatus(!vendor.isActive)}>{vendor.isActive ? "Deactivate vendor" : "Activate vendor"}</Button></div></div>;
}
export default function VendorDetailsPage() { return <ProtectedRoute><DashboardLayout><VendorDetailsContent /></DashboardLayout></ProtectedRoute>; }
