"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { eventService } from "@/services/eventTaskService";
import { useLanguage } from "@/i18n/LanguageContext";
import { localizedText } from "@/i18n/localizedText";

export default function EventDetailPage() {
  const { language, tUi } = useLanguage();
  const params = useParams();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!params?.slug) return;
    eventService.publicGet(params.slug).then((data) => setEvent(data.event)).catch((requestError) => setError(requestError.message));
  }, [params?.slug]);
  return (
    <PublicLayout>
      <Container className="py-12">
        {event ? (
          <Card className="max-w-3xl">
            <Badge variant="gold">{tUi("Published event")}</Badge>
            <h1 className="mt-5 text-3xl font-bold">{localizedText(event.title, language)}</h1>
            <p className="mt-4 font-semibold">{new Date(event.startDateTime).toLocaleString(language === "or" ? "or-IN" : "en-IN", { timeZone: "Asia/Kolkata" })}</p>
            <p className="mt-2">{localizedText(event.venue, language) || tUi("Venue to be announced")}</p>
            <p className="mt-6 leading-7">{localizedText(event.description, language)}</p>
          </Card>
        ) : <Card><h1 className="text-2xl font-bold">{error || tUi("Loading event...")}</h1></Card>}
        <Link href="/events" className="mt-6 inline-block font-bold text-[var(--color-primary)]">← {tUi("Back to events")}</Link>
      </Container>
    </PublicLayout>
  );
}
