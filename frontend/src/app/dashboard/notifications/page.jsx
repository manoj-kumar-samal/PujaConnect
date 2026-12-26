"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import {Badge} from "@/components/common/Badge"
import { notificationService } from "@/services/announcementNotificationService";
import { formatDate } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function NotificationsContent() {
  const { language, t, tUi } = useLanguage();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [error, setError] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);

  async function load(page = 1) {
    setError("");
    try {
      const data = await notificationService.list({ page, limit: 20, unreadOnly: unreadOnly ? "true" : "false", language });
      setNotifications(data.notifications);
      setPagination(data.pagination);
      const count = await notificationService.unreadCount();
      setUnreadCount(count.unreadCount);
    } catch (requestError) { setError(tUi(requestError.message)); }
  }
  useEffect(() => { load(1); }, [unreadOnly]);

  async function markRead(notification) {
    try {
      const data = await notificationService.read(notification.id);
      setUnreadCount(data.unreadCount);
      await load(pagination.page);
    } catch (requestError) { setError(tUi(requestError.message)); }
  }
  async function openNotification(notification) {
    try {
      if (!notification.isRead) await markRead(notification);
    } finally {
      if (notification.actionUrl) window.location.href = notification.actionUrl;
    }
  }
  async function readAll() {
    try {
      const data = await notificationService.readAll();
      setUnreadCount(data.unreadCount);
      await load(pagination.page);
    } catch (requestError) { setError(tUi(requestError.message)); }
  }
  const localizedTitle = (notification) => notification.localizedTitle || (notification.type === "ANNOUNCEMENT_PUBLISHED" ? t("notifications.announcementPublished") : notification.type === "TASK_REASSIGNED" ? t("notifications.taskReassigned") : notification.type === "TASK_ASSIGNED" ? t("notifications.taskAssigned") : notification.title);
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">In-app notifications</p><h1 className="mt-2 text-2xl font-bold">{t("dashboard.nav.notifications")}</h1></div><div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setUnreadOnly((value) => !value)}>{unreadOnly ? "Show all" : "Unread only"}</Button><Button size="sm" onClick={readAll} disabled={unreadCount === 0}>{tUi("Mark all read")}</Button></div></div>
      {error && <div className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">{notifications.length ? <div className="divide-y divide-[var(--color-border)]">{notifications.map((notification) => <button type="button" key={notification.id} onClick={() => openNotification(notification)} className={`w-full p-5 text-left transition-colors ${notification.isRead ? "" : "bg-[var(--color-primary-light)]"}`}><div className="flex items-start justify-between gap-4"><div>      <p className="font-bold">{localizedTitle(notification)}</p><p className="mt-1 text-sm text-[var(--color-muted)]">{notification.message}</p><p className="mt-2 text-xs text-[var(--color-muted)]">{formatDate(notification.createdAt)}</p></div><Badge variant={notification.isRead ? "default" : "warning"}>{tUi(notification.isRead ? "READ" : "UNREAD")}</Badge></div></button>)}</div> : <div className="p-8 text-center text-[var(--color-muted)]">{tUi("No notifications found.")}</div>}<div className="flex items-center justify-between border-t border-[var(--color-border)] p-4"><span className="text-sm text-[var(--color-muted)]">{unreadCount} {tUi("Unread")}</span><div className="flex gap-2"><Button size="sm" variant="secondary" disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>{tUi("Previous")}</Button><Button size="sm" variant="secondary" disabled={pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1)}>{tUi("Next")}</Button></div></div></section>
    </div>
  );
}
export default function NotificationsPage() { return <ProtectedRoute><DashboardLayout><NotificationsContent /></DashboardLayout></ProtectedRoute>; }
