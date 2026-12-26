"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Textarea } from "@/components/common/Textarea";
import { Badge } from "@/components/common/Badge";
import { useAuth } from "@/context/AuthContext";
import { announcementService } from "@/services/announcementNotificationService";
import { formatDate } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function AnnouncementListContent() {
  const { user } = useAuth();
  const { t, tUi } = useLanguage();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", titleOr: "", summary: "", summaryOr: "", content: "", contentOr: "", category: "General", priority: "NORMAL", audienceType: "ALL", audienceRoles: [], audienceUsers: [], expiresAt: "" });
  const [saving, setSaving] = useState(false);
  const canManage = user?.role === "ADMIN" || user?.role === "SECRETARY";
  async function load(page = 1) {
    setError("");
    try {
      const data = canManage
        ? await announcementService.list({ page, limit: 20, search, status, priority })
        : await announcementService.visible({ page, limit: 20, search });
      setItems(data.announcements);
      setPagination(data.pagination);
    } catch (requestError) { setError(tUi(requestError.message)); }
  }
  useEffect(() => { if (user) load(1); }, [search, status, priority, user?.role]);
  async function createAnnouncement(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await announcementService.create(form);
      setShowForm(false);
      setForm({ title: "", titleOr: "", summary: "", summaryOr: "", content: "", contentOr: "", category: "General", priority: "NORMAL", audienceType: "ALL", audienceRoles: [], audienceUsers: [], expiresAt: "" });
      await load(1);
    } catch (requestError) { setError(tUi(requestError.message)); } finally { setSaving(false); }
  }
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Committee communications")}</p><h1 className="mt-2 text-2xl font-bold">{t("dashboard.nav.announcements")}</h1></div>{canManage && <Button onClick={() => setShowForm((value) => !value)}>{t("dashboard.actions.createAnnouncement")}</Button>}</div>
      {canManage && showForm && (
        <form onSubmit={createAnnouncement} className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2">
          <Input label={tUi("English title")} value={form.title} onChange={set("title")} required />
          <Input label={tUi("Category")} value={form.category} onChange={set("category")} required />
          <Input label={tUi("Odia title (optional)")} value={form.titleOr} onChange={set("titleOr")} />
          <Select label={tUi("Priority")} value={form.priority} onChange={set("priority")}><option>NORMAL</option><option>IMPORTANT</option><option>URGENT</option></Select>
          <Textarea label={tUi("English content")} value={form.content} onChange={set("content")} required className="sm:col-span-2" />
          <Textarea label={tUi("Odia content (optional)")} value={form.contentOr} onChange={set("contentOr")} className="sm:col-span-2" />
          <Select label="Audience" value={form.audienceType} onChange={set("audienceType")}><option>ALL</option><option>ROLES</option><option>INDIVIDUALS</option></Select>
          {form.audienceType === "ROLES" && <Select label="Audience role" value={form.audienceRoles[0] || ""} onChange={(event) => setForm((current) => ({ ...current, audienceRoles: event.target.value ? [event.target.value] : [] }))}><option value="">Select role</option><option>ADMIN</option><option>TREASURER</option><option>SECRETARY</option><option>MEMBER</option></Select>}
          {form.audienceType === "INDIVIDUALS" && <Input label="Audience user ID" value={form.audienceUsers[0] || ""} onChange={(event) => setForm((current) => ({ ...current, audienceUsers: event.target.value ? [event.target.value] : [] }))} />}
          <div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Create draft"}</Button><Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button></div>
        </form>
      )}
      <section className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:grid-cols-3"><Input label={tUi("Search")} value={search} onChange={(event) => setSearch(event.target.value)} /><Select label={tUi("Status")} value={status} onChange={(event) => setStatus(event.target.value)}><option value="">{tUi("All")}</option><option>{tUi("DRAFT")}</option><option>{tUi("PUBLISHED")}</option><option>{tUi("ARCHIVED")}</option></Select><Select label={tUi("Priority")} value={priority} onChange={(event) => setPriority(event.target.value)}><option value="">{tUi("All")}</option><option>{tUi("NORMAL")}</option><option>{tUi("IMPORTANT")}</option><option>{tUi("URGENT")}</option></Select></section>
      {error && <div className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">{items.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]"><tr><th className="p-4">{tUi("Announcement")}</th><th className="p-4">{tUi("Category")}</th><th className="p-4">{tUi("Priority")}</th><th className="p-4">{tUi("Status")}</th><th className="p-4">{tUi("Published")}</th><th className="p-4">{tUi("Actions")}</th></tr></thead><tbody>{items.map((item) => <tr key={item.id} className="border-t border-[var(--color-border)]"><td className="p-4 font-semibold">{item.title}</td><td className="p-4">{tUi(item.category)}</td><td className="p-4"><Badge variant={item.priority === "URGENT" ? "error" : item.priority === "IMPORTANT" ? "warning" : "default"}>{tUi(item.priority)}</Badge></td><td className="p-4">{tUi(item.status)}</td><td className="p-4">{formatDate(item.publishedAt)}</td><td className="p-4"><a className="font-bold text-[var(--color-primary)]" href={`/dashboard/announcements/${item.id}`}>{tUi("View")}</a></td></tr>)}</tbody></table></div> : <div className="p-8 text-center text-[var(--color-muted)]">{tUi("No announcements found.")}</div>}<div className="flex items-center justify-between border-t border-[var(--color-border)] p-4"><span className="text-sm text-[var(--color-muted)]">{pagination.total} {tUi("Announcements")}</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>{tUi("Previous")}</Button><Button size="sm" variant="secondary" disabled={pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1)}>{tUi("Next")}</Button></div></div></section>
    </div>
  );
}

export default function AnnouncementPage() {
  return <ProtectedRoute><DashboardLayout><AnnouncementListContent /></DashboardLayout></ProtectedRoute>;
}
