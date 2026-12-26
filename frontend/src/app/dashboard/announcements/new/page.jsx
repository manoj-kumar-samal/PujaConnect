"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Textarea } from "@/components/common/Textarea";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { announcementService } from "@/services/announcementNotificationService";
import { useLanguage } from "@/i18n/LanguageContext";

function NewAnnouncementContent() {
  const { tUi } = useLanguage();
  const { user } = useAuth();
  const [form, setForm] = useState({ title: "", titleOr: "", summary: "", summaryOr: "", content: "", contentOr: "", category: "General", priority: "NORMAL", audienceType: "ALL", audienceRoles: [], audienceUsers: [], expiresAt: "" });
  const [users, setUsers] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (user?.role === "ADMIN" || user?.role === "SECRETARY") {
      fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1"}/announcements/audience-users`, { credentials: "include", cache: "no-store" })
        .then((response) => response.json()).then((payload) => setUsers(payload.data?.users || [])).catch(() => setUsers([]));
    }
  }, [user?.role]);
  if (user?.role !== "ADMIN" && user?.role !== "SECRETARY") {
    return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Only administrators and secretaries can create announcements.</div>;
  }
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await announcementService.create(form);
      window.location.href = "/dashboard/announcements";
    } catch (requestError) { setError(tUi(requestError.message)); } finally { setSaving(false); }
  }
  return (
    <div className="mx-auto max-w-3xl space-y-6"><h1 className="text-2xl font-bold">{tUi("Create announcement")}</h1><form onSubmit={submit} className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2"><Input label={tUi("English title")} value={form.title} onChange={set("title")} required/><Input label={tUi("Odia title (optional)")} value={form.titleOr} onChange={set("titleOr")}/><Input label={tUi("Category")} value={form.category} onChange={set("category")} required/><Select label={tUi("Priority")} value={form.priority} onChange={set("priority")}><option>{tUi("NORMAL")}</option><option>{tUi("IMPORTANT")}</option><option>{tUi("URGENT")}</option></Select><Select label="Audience" value={form.audienceType} onChange={set("audienceType")}><option>{tUi("ALL")}</option><option>{tUi("ROLES")}</option><option>{tUi("INDIVIDUALS")}</option></Select><Textarea label={tUi("English summary")} value={form.summary} onChange={set("summary")} className="sm:col-span-2"/><Textarea label={tUi("Odia summary (optional)")} value={form.summaryOr} onChange={set("summaryOr")} className="sm:col-span-2"/><Textarea label={tUi("English content")} value={form.content} onChange={set("content")} required className="sm:col-span-2"/><Textarea label={tUi("Odia content (optional)")} value={form.contentOr} onChange={set("contentOr")} className="sm:col-span-2"/>{form.audienceType === "ROLES" && <Select label="Audience role" value={form.audienceRoles[0] || ""} onChange={(event) => setForm((current) => ({ ...current, audienceRoles: event.target.value ? [event.target.value] : [] }))}>    <option value="">{tUi("Select role")}</option><option>{tUi("ADMIN")}</option><option>{tUi("TREASURER")}</option><option>{tUi("SECRETARY")}</option><option>{tUi("MEMBER")}</option></Select>} {form.audienceType === "INDIVIDUALS" && <Select label="Individual recipient" value={form.audienceUsers[0] || ""} onChange={(event) => setForm((current) => ({ ...current, audienceUsers: event.target.value ? [event.target.value] : [] }))}><option value="">{tUi("Select active user")}</option>{users.filter((account) => account.accountStatus === "ACTIVE").map((account) => <option key={account.id} value={account.id}>{account.fullName} · {account.role}</option>)}</Select>}<Input label="Expiry date" type="datetime-local" value={form.expiresAt} onChange={set("expiresAt")}/>{error&&<p className="sm:col-span-2 rounded-[var(--radius-md)] bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Create draft"}</Button><Button type="button" variant="secondary" onClick={() => window.location.href="/dashboard/announcements"}>{tUi("Cancel")}</Button></div></form></div>
  );
}
export default function NewAnnouncementPage() { return <ProtectedRoute><DashboardLayout><NewAnnouncementContent /></DashboardLayout></ProtectedRoute>; }
