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
import { announcementService } from "@/services/announcementNotificationService";
import { useLanguage } from "@/i18n/LanguageContext";

function EditAnnouncementContent() {
  const { tUi } = useLanguage();
  const params = useParams();
  const { user } = useAuth();
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!params?.id) return;
    announcementService.get(params.id).then((data) => {
      const item = data.announcement;
      setForm({ title: item.title || "", titleOr: item.titleOr || "", summary: item.summary || "", summaryOr: item.summaryOr || "", content: item.content || "", contentOr: item.contentOr || "", category: item.category || "General", priority: item.priority || "NORMAL", audienceType: item.audienceType || "ALL", audienceRoles: item.audienceRoles || [], audienceUsers: (item.audienceUsers || []).map((id) => id.toString()), expiresAt: item.expiresAt ? item.expiresAt.slice(0, 16) : "" });
    }).catch((requestError) => setError(tUi(requestError.message)));
  }, [params?.id]);
  if (user?.role !== "ADMIN" && user?.role !== "SECRETARY") return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Announcement editing is restricted.</div>;
  if (!form) return <div className="p-8 text-[var(--color-muted)]">{error || "Loading announcement..."}</div>;
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  async function submit(event) {
    event.preventDefault();
    setError("");
    try { await announcementService.update(params.id, form); window.location.href = `/dashboard/announcements/${params.id}`; } catch (requestError) { setError(tUi(requestError.message)); }
  }
  return <div className="mx-auto max-w-3xl space-y-6"><h1 className="text-2xl font-bold">{tUi("Edit announcement")}</h1><form onSubmit={submit} className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2"><Input label={tUi("English title")} value={form.title} onChange={set("title")} required/><Input label={tUi("Odia title (optional)")} value={form.titleOr} onChange={set("titleOr")}/><Input label={tUi("Category")} value={form.category} onChange={set("category")} required/><Select label={tUi("Priority")} value={form.priority} onChange={set("priority")}><option>{tUi("NORMAL")}</option><option>{tUi("IMPORTANT")}</option><option>{tUi("URGENT")}</option></Select><Select label="Audience" value={form.audienceType} onChange={set("audienceType")}><option>{tUi("ALL")}</option><option>{tUi("ROLES")}</option><option>{tUi("INDIVIDUALS")}</option></Select><Textarea label={tUi("English summary")} value={form.summary} onChange={set("summary")} className="sm:col-span-2"/><Textarea label={tUi("Odia summary (optional)")} value={form.summaryOr} onChange={set("summaryOr")} className="sm:col-span-2"/><Textarea label={tUi("English content")} value={form.content} onChange={set("content")} required className="sm:col-span-2"/><Textarea label={tUi("Odia content (optional)")} value={form.contentOr} onChange={set("contentOr")} className="sm:col-span-2"/><Input label="Expiry date" type="datetime-local" value={form.expiresAt} onChange={set("expiresAt")}/>{error&&<p className="sm:col-span-2 rounded-[var(--radius-md)] bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="flex gap-3 sm:col-span-2"><Button type="submit">{tUi("Save changes")}</Button><Button type="button" variant="secondary" onClick={() => window.location.href=`/dashboard/announcements/${params.id}`}>{tUi("Cancel")}</Button></div></form></div>;
}
export default function EditAnnouncementPage() { return <ProtectedRoute><DashboardLayout><EditAnnouncementContent /></DashboardLayout></ProtectedRoute>; }
