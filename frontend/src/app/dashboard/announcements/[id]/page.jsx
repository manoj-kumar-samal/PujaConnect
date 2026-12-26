"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { announcementService } from "@/services/announcementNotificationService";
import { formatDate } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function AnnouncementDetailContent() {
  const { t, tUi } = useLanguage();
  const params = useParams();
  const { user } = useAuth();
  const [announcement, setAnnouncement] = useState(null);
  const [stats, setStats] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!params?.id) return;
    const canManage = user?.role === "ADMIN" || user?.role === "SECRETARY";
    const load = canManage ? announcementService.get(params.id) : announcementService.visibleGet(params.id);
    load.then((data) => setAnnouncement(data.announcement)).catch((requestError) => setError(tUi(requestError.message)));
    if (canManage) {
      announcementService.statistics(params.id).then((data) => setStats(data)).catch(() => setStats(null));
      announcementService.history(params.id).then((data) => setHistory(data.history)).catch(() => setHistory([]));
    }
  }, [params?.id, user?.role]);

  async function publish() {
    if (!window.confirm(t("dashboard.confirmations.publishAnnouncement"))) return;
    try { const data = await announcementService.publish(params.id); setAnnouncement(data.announcement); setStats(data.notifications); } catch (requestError) { setError(tUi(requestError.message)); }
  }
  async function archive() {
    if (!window.confirm(t("dashboard.confirmations.archiveAnnouncement"))) return;
    try { const data = await announcementService.archive(params.id); setAnnouncement(data.announcement); } catch (requestError) { setError(tUi(requestError.message)); }
  }
  if (error) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>;
  if (!announcement) return <div className="p-8 text-[var(--color-muted)]">{tUi("Loading announcement...")}</div>;
  const canManage = user?.role === "ADMIN" || user?.role === "SECRETARY";
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{announcement.category}</p><h1 className="mt-2 text-2xl font-bold">{announcement.title}</h1></div><Badge variant={announcement.priority === "URGENT" ? "error" : announcement.priority === "IMPORTANT" ? "warning" : "default"}>{tUi(announcement.priority)}</Badge></div>
      {announcement.summary && <p className="text-lg text-[var(--color-muted)]">{announcement.summary}</p>}
      <article className="whitespace-pre-wrap rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 leading-7">{announcement.content}</article>
      <section className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-3"><div><p className="text-xs text-[var(--color-muted)]">{tUi("Status")}</p><p className="mt-1 font-semibold">{tUi(announcement.status)}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Published")}</p><p className="mt-1 font-semibold">{formatDate(announcement.publishedAt)}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Expires")}</p><p className="mt-1 font-semibold">{formatDate(announcement.expiresAt)}</p></div></section>
      {canManage && <><div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => window.location.href = `/dashboard/announcements/${params.id}/edit`}>{tUi("Edit")}</Button>{announcement.status !== "PUBLISHED" && announcement.status !== "ARCHIVED" && <Button onClick={publish}>{tUi("Publish & notify")}</Button>}{announcement.status !== "ARCHIVED" && <Button variant="secondary" onClick={archive}>{tUi("Archive")}</Button>}</div>{stats && <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"><h2 className="font-bold">{tUi("Delivery statistics")}</h2><div className="mt-3 grid gap-3 sm:grid-cols-3"><p>Eligible: {stats.eligibleRecipients ?? stats.eligibleRecipients ?? "-"}</p><p>Created: {stats.notificationsCreated ?? "-"}</p>{typeof stats.readCount === "number" && <p>Read: {stats.readCount} · Unread: {stats.unreadCount}</p>}</div></section>}<section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"><h2 className="font-bold">{tUi("History")}</h2>{history.length ? <div className="mt-4 grid gap-3">{history.map((item) => <div key={item._id} className="border-b border-[var(--color-border)] pb-3 text-sm">      <p className="font-semibold">{tUi(item.action.replaceAll("_", " "))}</p><p className="mt-1 text-xs text-[var(--color-muted)]">{formatDate(item.createdAt)} · {item.actorId?.fullName || tUi("System")}</p></div>)}</div> : <p className="mt-4 text-sm text-[var(--color-muted)]">{tUi("No history recorded.")}</p>}</section></>}
    </div>
  );
}
export default function AnnouncementDetailPage() { return <ProtectedRoute><DashboardLayout><AnnouncementDetailContent /></DashboardLayout></ProtectedRoute>; }
