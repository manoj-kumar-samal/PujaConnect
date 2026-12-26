"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { eventService } from "@/services/eventTaskService";
import { useLanguage } from "@/i18n/LanguageContext";
import { localizedText } from "@/i18n/localizedText";

export default function EventsPage() {
  const { language, tUi } = useLanguage();
  const [category, setCategory] = useState("All");
  const [events, setEvents] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    eventService.publicList({ limit: 100 })
      .then((data) => setEvents(data.events))
      .catch((requestError) => setError(requestError.message));
  }, []);
  const categories = [tUi("All"), ...new Set(events.map((event) => tUi(event.eventType)))];
  const visible = category === tUi("All") ? events : events.filter((event) => tUi(event.eventType) === category);

  return (
    <PublicLayout>
      <PageHero eyebrow={tUi("Schedule")} title={tUi("Events and schedules")} description={tUi("Published upcoming events from the Bajaranga Puja Committee.")} />
      <Container className="py-12">
        <div className="flex flex-wrap gap-2" aria-label="Event category filters">
          {categories.map((item) => (
            <button key={item} type="button" onClick={() => setCategory(item)} className={`rounded-[var(--radius-full)] border px-4 py-2 text-sm font-semibold ${category === item ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white" : "border-[var(--color-border)] bg-[var(--color-surface)]"}`}>
              {item}
            </button>
          ))}
        </div>
        <h2 className="mt-8 text-2xl font-bold">{tUi("Upcoming")}</h2>
        {error && <p className="mt-5 text-sm text-[var(--color-error)]">{error}</p>}
        {visible.length ? (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {visible.map((event) => (
              <Card key={event.id} title={localizedText(event.title, language)}>
                <Badge variant="warning">{new Date(event.startDateTime).toLocaleString(language === "or" ? "or-IN" : "en-IN", { timeZone: "Asia/Kolkata" })}</Badge>
                <p className="mt-4">{localizedText(event.venue, language) || tUi("Venue to be announced")}</p>
                <p className="mt-2">{localizedText(event.description, language)}</p>
                <Link href={`/events/${event.id}`} className="mt-4 inline-block font-bold text-[var(--color-primary)]">{tUi("View details")} →</Link>
              </Card>
            ))}
          </div>
        ) : <p className="mt-5 text-[var(--color-muted)]">{tUi("No published public events are available.")}</p>}
      </Container>
    </PublicLayout>
  );
}
