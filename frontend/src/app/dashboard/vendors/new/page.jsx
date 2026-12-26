"use client";

import { useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Input } from "@/components/common/Input";
import { Textarea } from "@/components/common/Textarea";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { vendorService } from "@/services/expenseService";
import { useLanguage } from "@/i18n/LanguageContext";

function NewVendorContent() {
  const { tUi } = useLanguage();
  const { user } = useAuth();
  const [form, setForm] = useState({ vendorName: "", contactPerson: "", phoneNumber: "", email: "", address: "", businessType: "", notes: "" });
  const [error, setError] = useState(""); const [saving, setSaving] = useState(false);
  if (user?.role !== "ADMIN" && user?.role !== "TREASURER") return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Only administrators and treasurers can manage vendors.</div>;
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  async function submit(event) { event.preventDefault(); setSaving(true); setError(""); try { await vendorService.create(form); window.location.href = "/dashboard/vendors"; } catch (e) { setError(tUi(e.message)); } finally { setSaving(false); } }
  return <div className="mx-auto max-w-3xl space-y-6"><h1 className="text-2xl font-bold">{tUi("Add vendor")}</h1><form onSubmit={submit} className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2"><Input label={tUi("Vendor name")} value={form.vendorName} onChange={set("vendorName")} required /><Input label={tUi("Contact person")} value={form.contactPerson} onChange={set("contactPerson")} /><Input label={tUi("Phone")} value={form.phoneNumber} onChange={set("phoneNumber")} /><Input label={tUi("Email")} type="email" value={form.email} onChange={set("email")} /><Input label={tUi("Business type")} value={form.businessType} onChange={set("businessType")} /><Textarea label={tUi("Address")} value={form.address} onChange={set("address")} className="sm:col-span-2" /><Textarea label={tUi("Notes")} value={form.notes} onChange={set("notes")} className="sm:col-span-2" />{error && <p className="sm:col-span-2 rounded-[var(--radius-md)] bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Create vendor"}</Button><Button type="button" variant="secondary" onClick={() => window.location.href = "/dashboard/vendors"}>{tUi("Cancel")}</Button></div></form></div>;
}
export default function NewVendorPage() { return <ProtectedRoute><DashboardLayout><NewVendorContent /></DashboardLayout></ProtectedRoute>; }
