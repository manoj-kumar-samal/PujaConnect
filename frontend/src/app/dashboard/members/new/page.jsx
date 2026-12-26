"use client";

import { useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Textarea } from "@/components/common/Textarea";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { memberService } from "@/services/memberService";
import { useLanguage } from "@/i18n/LanguageContext";

function NewMemberContent() {
  const { tUi } = useLanguage();
  const { user } = useAuth();
  const [form, setForm] = useState({ fullName: "", phone: "", email: "", address: "", joiningDate: new Date().toISOString().slice(0, 10), emergencyContactName: "", emergencyContactPhone: "", profilePhotoUrl: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  if (user?.role !== "ADMIN" && user?.role !== "SECRETARY") {
    return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">You do not have permission to create members.</div>;
  }
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await memberService.create(form);
      window.location.href = "/dashboard/members";
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Member management")}</p><h1 className="mt-2 text-2xl font-bold">{tUi("Add member")}</h1></div>
      <form onSubmit={submit} className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2">
        <Input id="fullName" label={tUi("Full name")} value={form.fullName} onChange={set("fullName")} required />
        <Input id="phone" label={tUi("Phone")} value={form.phone} onChange={set("phone")} required />
        <Input id="email" label="Email (optional)" type="email" value={form.email} onChange={set("email")} />
        <Input id="joiningDate" label={tUi("Joining date")} type="date" value={form.joiningDate} onChange={set("joiningDate")} required />
        <Textarea id="address" label={tUi("Address")} value={form.address} onChange={set("address")} required className="sm:col-span-2" />
        <Input id="profilePhotoUrl" label="Profile photo URL (optional)" type="url" value={form.profilePhotoUrl} onChange={set("profilePhotoUrl")} />
        <Input id="emergencyContactName" label={tUi("Emergency contact name")} value={form.emergencyContactName} onChange={set("emergencyContactName")} />
        <Input id="emergencyContactPhone" label={tUi("Emergency contact phone")} value={form.emergencyContactPhone} onChange={set("emergencyContactPhone")} />
        {error && <p className="sm:col-span-2 rounded-[var(--radius-md)] bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Create member"}</Button><Button type="button" variant="secondary" onClick={() => window.location.href = "/dashboard/members"}>{tUi("Cancel")}</Button></div>
      </form>
    </div>
  );
}

export default function NewMemberPage() { return <ProtectedRoute><DashboardLayout><NewMemberContent /></DashboardLayout></ProtectedRoute>; }
