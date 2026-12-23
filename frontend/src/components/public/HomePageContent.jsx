"use client";

import Link from "next/link";
import { useLanguage } from "@/i18n/LanguageContext";
import { upcomingEvents, programs, announcements, galleryItems, committee } from "@/data/publicData";
import { Container } from "@/components/common/Container";
import { SectionHeading } from "@/components/common/SectionHeading";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";

export function HomePageContent() {
  const { t } = useLanguage();
  return (
    <div>
      <section className="overflow-hidden border-b border-[var(--color-border)] bg-[var(--color-surface-soft)]">
        <Container className="grid items-center gap-10 py-14 md:py-20 lg:grid-cols-[1fr_28rem]">
          <div>
            <Badge variant="gold">{t("hero.eyebrow")}</Badge>
            <h1 className="mt-5 max-w-3xl text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">
              {t("hero.title")}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--color-muted)] sm:text-lg">
              {t("hero.description")}
            </p>
            <p className="mt-4 text-sm font-semibold text-[var(--color-primary-dark)]">
              {committee.name} · {committee.location}, {committee.state}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/events"><Button size="lg">{t("common.exploreEvents")}</Button></Link>
              <Link href="/donate"><Button size="lg" variant="secondary">{t("common.donate")}</Button></Link>
            </div>
          </div>
          <div className="relative mx-auto flex h-72 w-full max-w-md items-center justify-center rounded-[var(--radius-xl)] border border-[var(--color-primary-light)] bg-[var(--color-surface)] shadow-[var(--shadow-md)] sm:h-80">
            <div className="absolute inset-8 rounded-full border border-[var(--color-accent)]/40" />
            <svg viewBox="0 0 260 260" className="h-52 w-52" role="img" aria-label="Saraswati Puja inspired lotus and veena symbol">
              <circle cx="130" cy="130" r="118" fill="#fffaf0" stroke="#b89b50" />
              <path d="M130 188c-38-18-55-49-55-91 32 4 49 21 55 50 6-29 23-46 55-50 0 42-17 73-55 91Z" fill="#c45b12" />
              <path d="M130 209c-28-15-44-37-49-67 22 8 38 21 49 42 11-21 27-34 49-42-5 30-21 52-49 67Z" fill="#b89b50" />
              <path d="M78 130c-12-34 2-69 35-88 5 37-7 67-35 88Zm104 0c12-34-2-69-35-88-5 37 7 67 35 88Z" fill="#f6dfb4" />
              <circle cx="130" cy="72" r="12" fill="#30271f" />
            </svg>
          </div>
        </Container>
      </section>

      <section className="py-14 sm:py-18">
        <Container className="grid gap-8 md:grid-cols-[1fr_1fr]">
          <SectionHeading eyebrow="About" title="A community-led celebration" description="Bajaranga Puja Committee brings local participation, cultural activities and Saraswati Puja preparations together. Detailed committee history can be added when officially approved." />
          <Card className="flex items-end">
            <div>
              <p className="leading-7">Our purpose is to support learning, cultural participation and community coordination through transparent and respectful committee work.</p>
              <Link href="/about" className="mt-5 inline-block font-bold text-[var(--color-primary)]">{t("common.readMore")} →</Link>
            </div>
          </Card>
        </Container>
      </section>

      <section className="border-y border-[var(--color-border)] bg-[var(--color-surface)] py-14">
        <Container>
          <SectionHeading eyebrow="Events" title="Upcoming events" description="Demo schedule — replace with committee-approved event information." />
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {upcomingEvents.map((event) => (
              <Card key={event.slug} title={event.title}>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge>{event.category}</Badge><Badge variant="warning">{event.date}</Badge>
                </div>
                <p className="mt-4">{event.time} · {event.location}</p>
                <Link href={`/events/${event.slug}`} className="mt-4 inline-block font-bold text-[var(--color-primary)]">{t("common.viewDetails")} →</Link>
              </Card>
            ))}
          </div>
        </Container>
      </section>

      <section className="py-14">
        <Container>
          <SectionHeading eyebrow="Culture" title="Cultural programs" description="Representative listings for planning and interface preview." />
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {programs.map((program) => (
              <Card key={program.slug} title={program.title}>
                <Badge variant="gold">{program.category}</Badge>
                <p className="mt-4">{program.time}</p>
              </Card>
            ))}
          </div>
        </Container>
      </section>

      <section className="bg-[var(--color-primary)] py-12 text-white">
        <Container className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary-light)]">Community contribution</p>
            <h2 className="mt-2 text-2xl font-bold sm:text-3xl">Support the Saraswati Puja celebration</h2>
            <p className="mt-2 text-sm text-white/80">{t("common.pendingIntegration")}</p>
          </div>
          <Link href="/donate"><Button variant="secondary" size="lg">{t("common.donate")}</Button></Link>
        </Container>
      </section>

      <section className="py-14">
        <Container>
          <div className="flex items-end justify-between gap-4">
            <SectionHeading eyebrow="Gallery" title="Festival gallery" description="Sample placeholders only — not actual committee photographs." />
            <Link href="/gallery" className="hidden font-bold text-[var(--color-primary)] sm:block">{t("common.viewGallery")} →</Link>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            {galleryItems.map((item) => (
              <div key={item.id} className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
                <img src={item.src} alt={item.title} className="aspect-[4/3] w-full object-cover" />
                <p className="p-3 text-xs font-semibold text-[var(--color-muted)]">{item.category}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      <section className="border-t border-[var(--color-border)] bg-[var(--color-surface)] py-14">
        <Container>
          <SectionHeading eyebrow="Announcements" title="Recent notices" description="Clearly marked demonstration notices." />
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {announcements.map((notice) => (
              <Card key={notice.slug} title={notice.title}>
                <p>{notice.date} · {notice.category}</p>
                <p className="mt-3">{notice.summary}</p>
                <Link href={`/announcements/${notice.slug}`} className="mt-4 inline-block font-bold text-[var(--color-primary)]">{t("common.viewDetails")} →</Link>
              </Card>
            ))}
          </div>
        </Container>
      </section>
    </div>
  );
}
