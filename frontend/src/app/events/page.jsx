"use client";

import { useState } from "react";
import Link from "next/link";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { upcomingEvents, pastEvents } from "@/data/publicData";

export default function EventsPage() {
  const [category, setCategory] = useState("All");
  const categories = ["All", ...new Set(upcomingEvents.map((event) => event.category))];
  const visible = category === "All" ? upcomingEvents : upcomingEvents.filter((event) => event.category === category);

  return (
    <PublicLayout>
      <PageHero eyebrow="Schedule" title="Events and schedules" description="Representative upcoming and past event listings for the public interface." demo />
      <Container className="py-12">
        <div className="flex flex-wrap gap-2" aria-label="Event category filters">
          {categories.map((item) => (
            <button key={item} type="button" onClick={() => setCategory(item)} className={`rounded-[var(--radius-full)] border px-4 py-2 text-sm font-semibold ${category === item ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white" : "border-[var(--color-border)] bg-[var(--color-surface)]"}`}>
              {item}
            </button>
          ))}
        </div>
        <h2 className="mt-8 text-2xl font-bold">Upcoming</h2>
        {visible.length ? (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {visible.map((event) => (
              <Card key={event.slug} title={event.title}>
                <Badge variant="warning">{event.date}</Badge>
                <p className="mt-4">{event.time} · {event.location}</p>
                <p className="mt-2">{event.description}</p>
                <Link href={`/events/${event.slug}`} className="mt-4 inline-block font-bold text-[var(--color-primary)]">View details →</Link>
              </Card>
            ))}
          </div>
        ) : <p className="mt-5 text-[var(--color-muted)]">No events match this category.</p>}
        <h2 className="mt-12 text-2xl font-bold">Past events</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {pastEvents.map((event) => (
            <Card key={event.slug} title={event.title}>
              <Badge>{event.category}</Badge>
              <p className="mt-4">{event.date} · {event.time}</p>
              <p className="mt-2">{event.location}</p>
              <Link href={`/events/${event.slug}`} className="mt-4 inline-block font-bold text-[var(--color-primary)]">View details →</Link>
            </Card>
          ))}
        </div>
      </Container>
    </PublicLayout>
  );
}
