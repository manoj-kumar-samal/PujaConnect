"use client";

import Link from "next/link";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { useLanguage } from "@/i18n/LanguageContext";
import { localizedText } from "@/i18n/localizedText";

export function AnnouncementDetailContent({ notice }) {
  const { language, t, tUi } = useLanguage();
  return (
    <Container className="py-12">
      {notice ? (
        <Card className="max-w-3xl">
          <Badge variant="gold">{t("public.committee")}</Badge>
          <h1 className="mt-5 text-3xl font-bold">{localizedText({ en: notice.title, or: notice.titleOr }, language)}</h1>
          <p className="mt-3 text-sm text-[var(--color-muted)]">{tUi(notice.category)} · {new Date(notice.publishedAt).toLocaleDateString(language === "or" ? "or-IN" : "en-IN", { timeZone: "Asia/Kolkata" })}</p>
          {notice.summary && <p className="mt-5 text-lg text-[var(--color-muted)]">{localizedText({ en: notice.summary, or: notice.summaryOr }, language)}</p>}
          <p className="mt-6 leading-7">{localizedText({ en: notice.content, or: notice.contentOr }, language)}</p>
        </Card>
      ) : <Card><h1 className="text-2xl font-bold">{tUi("Announcement not found")}</h1></Card>}
      <Link href="/announcements" className="mt-6 inline-block font-bold text-[var(--color-primary)]">← {tUi("Back to announcements")}</Link>
    </Container>
  );
}
