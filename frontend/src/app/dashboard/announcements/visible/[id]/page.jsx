"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Badge } from "@/components/common/Badge";
import { announcementService } from "@/services/announcementNotificationService";
import { formatDate } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";
import { localizedText } from "@/i18n/localizedText";

function VisibleAnnouncementDetailContent() {
  const { language, t, tUi } = useLanguage();
  const params = useParams();
  const [item, setItem] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { if (!params?.id) return; announcementService.visibleGet(params.id).then((data) => setItem(data.announcement)).catch((requestError) => setError(tUi(requestError.message))); }, [params?.id]);
  if (error) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>;
  if (!item) return <div className="p-8 text-[var(--color-muted)]">{tUi("Loading announcement...")}</div>;
  const title = localizedText({ en: item.title, or: item.titleOr }, language);
  const summary = localizedText({ en: item.summary, or: item.summaryOr }, language);
  const content = localizedText({ en: item.content, or: item.contentOr }, language);
  return <div className="mx-auto max-w-4xl space-y-6"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{item.category}</p><h1 className="mt-2 text-2xl font-bold">{title}</h1></div><Badge variant={item.priority === "URGENT" ? "error" : item.priority === "IMPORTANT" ? "warning" : "default"}>{tUi(item.priority)}</Badge></div>{summary&&<p className="text-lg text-[var(--color-muted)]">{summary}</p>}<article className="whitespace-pre-wrap rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 leading-7">{content}</article>{language === "or" && !item.titleOr && <p className="text-xs text-[var(--color-muted)]">{t("announcements.untranslated")}</p>}<p className="text-xs text-[var(--color-muted)]">{t("announcements.published")} {formatDate(item.publishedAt, language)}</p></div>;
}
export default function VisibleAnnouncementDetailPage() { return <ProtectedRoute><DashboardLayout><VisibleAnnouncementDetailContent /></DashboardLayout></ProtectedRoute>; }
