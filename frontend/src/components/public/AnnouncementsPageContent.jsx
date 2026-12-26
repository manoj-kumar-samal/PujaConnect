"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { useLanguage } from "@/i18n/LanguageContext";
import { localizedText } from "@/i18n/localizedText";
import { announcementService } from "@/services/announcementNotificationService";
import { formatDate } from "@/utils/format";

export function AnnouncementsPageContent() {
  const { t, language, tUi } = useLanguage();
  const [announcements, setAnnouncements] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    announcementService.publicList({ limit: 100 })
      .then((data) => setAnnouncements(data.announcements))
      .catch((requestError) => setError(tUi(requestError.message)));
  }, []);
  return (
    <PublicLayout>
      <PageHero eyebrow={t("public.announcementsEyebrow")} title={t("nav.announcements")} description={t("public.announcementDemoDescription")} />
      <Container className="grid gap-4 py-12 md:grid-cols-2">
        {error && <p className="text-sm text-[var(--color-error)]">{error}</p>}
        {announcements.map((notice) => (
          <Card key={notice.id} title={localizedText({ en: notice.title, or: notice.titleOr }, language)}>
            <div className="flex gap-2"><Badge>{tUi(notice.category)}</Badge><Badge variant="warning">{formatDate(notice.publishedAt, language)}</Badge></div>
            <p className="mt-4">{localizedText({ en: notice.summary, or: notice.summaryOr }, language)}</p>
            <Link href={`/announcements/${notice.id}`} className="mt-4 inline-block font-bold text-[var(--color-primary)]">{t("common.viewDetails")} →</Link>
          </Card>
        ))}
        {!error && announcements.length === 0 && <p className="text-[var(--color-muted)]">{t("announcements.noVisible")}</p>}
      </Container>
    </PublicLayout>
  );
}
