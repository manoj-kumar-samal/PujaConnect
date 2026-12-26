"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Textarea } from "@/components/common/Textarea";
import { Badge } from "@/components/common/Badge";
import { useAuth } from "@/context/AuthContext";
import { eventService } from "@/services/eventTaskService";
import { formatDateTime } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function EventsContent() {
  const { user } = useAuth();
  const { t, tUi } = useLanguage();
  const [events, setEvents] = useState([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", eventType: "PUJA", startDateTime: "", endDateTime: "", venue: "", address: "", isPublic: false, status: "DRAFT", coverImageUrl: "" });
  const [saving, setSaving] = useState(false);
  const load = useCallback(async (page = 1) => {
    setLoading(true); setError("");
    try { const data = await eventService.list({ page, limit: 20, search, status }); setEvents(data.events); setPagination(data.pagination); } catch (e) { setError(tUi(e.message)); } finally { setLoading(false); }
  }, [search, status]);
  useEffect(() => { load(1); }, [load]);
  const canManage = user?.role === "ADMIN" || user?.role === "SECRETARY";
  async function createEvent(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await eventService.create(form);
      setShowForm(false);
      setForm({ title: "", description: "", eventType: "PUJA", startDateTime: "", endDateTime: "", venue: "", address: "", isPublic: false, status: "DRAFT", coverImageUrl: "" });
      await load(1);
    } catch (requestError) { setError(tUi(requestError.message)); } finally { setSaving(false); }
  }
  const setFormValue = (key) => (event) => setForm((current) => ({ ...current, [key]: key === "isPublic" ? event.target.checked : event.target.value }));
  return <div className="space-y-6">
    <div className="flex items-center justify-between">
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Committee schedule")}</p><h1 className="mt-2 text-2xl font-bold">{t("dashboard.nav.events")}</h1></div>
      {canManage && <Button onClick={() => setShowForm((value) => !value)}>{t("dashboard.actions.createEvent")}</Button>}
    </div>
    {canManage && showForm && (
      <form onSubmit={createEvent} className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2">
        <Input label={tUi("Title")} value={form.title} onChange={setFormValue("title")} required />
        <Select label={tUi("Event type")} value={form.eventType} onChange={setFormValue("eventType")}><option>PUJA</option><option>CULTURAL</option><option>MEETING</option><option>PREPARATION</option><option>OTHER</option></Select>
        <Input label={tUi("Start date and time")} type="datetime-local" value={form.startDateTime} onChange={setFormValue("startDateTime")} required />
        <Input label={tUi("End date and time")} type="datetime-local" value={form.endDateTime} onChange={setFormValue("endDateTime")} required />
        <Textarea label={tUi("Description")} value={form.description} onChange={setFormValue("description")} className="sm:col-span-2" />
        <Input label={tUi("Venue")} value={form.venue} onChange={setFormValue("venue")} />
        <Input label={tUi("Address")} value={form.address} onChange={setFormValue("address")} />
        <Select label={tUi("Status")} value={form.status} onChange={setFormValue("status")}><option>DRAFT</option><option>PUBLISHED</option></Select>
        <label className="flex h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={form.isPublic} onChange={setFormValue("isPublic")} />{tUi("Public event")}</label>
        <div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Create event"}</Button><Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button></div>
      </form>
    )}
    <section className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 md:grid-cols-2"><Input label={tUi("Search")} value={search} onChange={(e) => setSearch(e.target.value)} /><Select label={tUi("Status")} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">{tUi("All")}</option><option>{tUi("DRAFT")}</option><option>{tUi("PUBLISHED")}</option><option>{tUi("COMPLETED")}</option><option>{tUi("CANCELLED")}</option></Select></section>{error && <div className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700">{error}</div>}    <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">{loading ? <div className="p-8 text-center text-[var(--color-muted)]">{tUi("Loading events...")}</div> : events.length ? <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]"><tr><th className="p-4">{tUi("Event")}</th><th className="p-4">{tUi("Type")}</th><th className="p-4">{tUi("Start")}</th><th className="p-4">{tUi("Venue")}</th><th className="p-4">{tUi("Status")}</th><th className="p-4">{tUi("Actions")}</th></tr></thead><tbody>{events.map((event) => <tr key={event.id} className="border-t border-[var(--color-border)]"><td className="p-4"><p className="font-semibold">{event.title}</p><p className="text-xs text-[var(--color-muted)]">{event.eventNumber}</p></td><td className="p-4">{tUi(event.eventType)}</td><td className="p-4">{formatDateTime(event.startDateTime)}</td><td className="p-4">{event.venue || "-"}</td><td className="p-4"><Badge variant={event.status==="PUBLISHED"?"success":event.status==="CANCELLED"?"error":"default"}>{tUi(event.status)}</Badge></td><td className="p-4"><a className="font-bold text-[var(--color-primary)]" href={`/dashboard/events/${event.id}`}>{tUi("View")}</a></td></tr>)}</tbody></table></div> : <div className="p-8 text-center text-[var(--color-muted)]">{tUi("No events found.")}</div>}<div className="flex items-center justify-between border-t border-[var(--color-border)] p-4"><span className="text-sm text-[var(--color-muted)]">{pagination.total} {tUi("Events")}</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={pagination.page<=1} onClick={()=>load(pagination.page-1)}>{tUi("Previous")}</Button><Button size="sm" variant="secondary" disabled={pagination.page>=pagination.totalPages} onClick={()=>load(pagination.page+1)}>{tUi("Next")}</Button></div></div></section></div>;
}
export default function EventsPage() { return <ProtectedRoute><DashboardLayout><EventsContent /></DashboardLayout></ProtectedRoute>; }
