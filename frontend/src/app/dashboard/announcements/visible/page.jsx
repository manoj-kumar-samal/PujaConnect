"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Input } from "@/components/common/Input";
import { Badge } from "@/components/common/Badge";
import { announcementService } from "@/services/announcementNotificationService";
import { formatDate } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";
import { localizedText } from "@/i18n/localizedText";

function VisibleAnnouncementsContent() {
  const { language, t, tUi } = useLanguage();
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    announcementService.visible({ search, limit: 100 }).then((data) => setItems(data.announcements)).catch((requestError) => setError(tUi(requestError.message)));
  }, [search]);
  const visibleTitle = (item) => localizedText({ en: item.title, or: item.titleOr }, language);
  const visibleSummary = (item) => localizedText({ en: item.summary, or: item.summaryOr }, language);
  return <div className="space-y-6"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{t("public.committee")}</p><h1 className="mt-2 text-2xl font-bold">{t("announcements.title")}</h1></div><Input label={t("common.search")} value={search} onChange={(event) => setSearch(event.target.value)} />{error&&<div className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700">{error}</div>}<div className="grid gap-4 md:grid-cols-2">{items.length ? items.map((item) => <article key={item.id} className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-[var(--color-muted)]">{item.category}</p><h2 className="mt-1 font-bold">{visibleTitle(item)}</h2></div><Badge variant={item.priority === "URGENT" ? "error" : item.priority === "IMPORTANT" ? "warning" : "default"}>{tUi(item.priority)}</Badge></div>{visibleSummary(item)&&<p className="mt-3 text-sm text-[var(--color-muted)]">{visibleSummary(item)}</p>}<p className="mt-3 text-xs text-[var(--color-muted)]">{formatDate(item.publishedAt, language)}</p><a className="mt-4 inline-block font-bold text-[var(--color-primary)]" href={`/dashboard/announcements/visible/${item.id}`}>{t("common.viewDetails")}</a></article>) : <div className="md:col-span-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] p-8 text-center text-[var(--color-muted)]">{t("announcements.noVisible")}</div>}</div></div>;
}
export default function VisibleAnnouncementsPage() { return <ProtectedRoute><DashboardLayout><VisibleAnnouncementsContent /></DashboardLayout></ProtectedRoute>; }
