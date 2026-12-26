"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";
import { committee } from "@/data/publicData";
import { Container } from "@/components/common/Container";
import { SectionHeading } from "@/components/common/SectionHeading";
import { Card } from "@/components/common/Card";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { localizedText } from "@/i18n/localizedText";
import { eventService } from "@/services/eventTaskService";
import { announcementService } from "@/services/announcementNotificationService";
import { galleryService, galleryMediaUrl } from "@/services/galleryService";
import { memberService } from "@/services/memberService";
import { formatDate } from "@/utils/format";

export function HomePageContent() {
  const { t, language, tUi } = useLanguage();
  const [events, setEvents] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [gallery, setGallery] = useState([]);
  const [members, setMembers] = useState([]);
  const [error, setError] = useState("");
  const carouselRef = useRef(null);
  const [memberPage, setMemberPage] = useState(0);
  const [memberPages, setMemberPages] = useState(1);
  const [visibleMembers, setVisibleMembers] = useState(1);

  function memberPhotoUrl(member) {
    if (!member.profilePhotoUrl) return null;
    if (/^https?:\/\//i.test(member.profilePhotoUrl)) return member.profilePhotoUrl;
    const apiOrigin = process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/v1$/, "") || "http://localhost:5000";
    return `${apiOrigin}${member.profilePhotoUrl}`;
  }

  function scrollMemberPage(page) {
    const carousel = carouselRef.current;
    if (!carousel) return;
    const firstCard = carousel.querySelector("[data-member-card]");
    if (!firstCard) return;
    const gap = Number.parseFloat(getComputedStyle(carousel).columnGap) || 0;
    const step = firstCard.getBoundingClientRect().width + gap;
    carousel.scrollTo({ left: page * step * visibleMembers, behavior: "smooth" });
  }

  useEffect(() => {
    const carousel = carouselRef.current;
    if (!carousel) return;

    function updateCarousel() {
      const width = carousel.clientWidth;
      const visible = width >= 1024 ? 4 : width >= 768 ? 3 : width >= 360 ? 2 : 1;
      setVisibleMembers(visible);
      setMemberPages(Math.max(1, Math.ceil(members.length / visible)));
      setMemberPage((current) => Math.min(current, Math.max(0, Math.ceil(members.length / visible) - 1)));
    }

    updateCarousel();
    const observer = new ResizeObserver(updateCarousel);
    observer.observe(carousel);
    return () => observer.disconnect();
  }, [members.length]);

  useEffect(() => {
    const carousel = carouselRef.current;
    if (!carousel) return;

    function updatePage() {
      const firstCard = carousel.querySelector("[data-member-card]");
      if (!firstCard) return;
      const gap = Number.parseFloat(getComputedStyle(carousel).columnGap) || 0;
      const step = firstCard.getBoundingClientRect().width + gap;
      setMemberPage(Math.round(carousel.scrollLeft / (step * visibleMembers)));
    }

    carousel.addEventListener("scroll", updatePage, { passive: true });
    return () => carousel.removeEventListener("scroll", updatePage);
  }, [visibleMembers]);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      eventService.publicList({ limit: 4 }),
      announcementService.publicList({ limit: 4 }),
      galleryService.publicList(),
      memberService.publicList()
    ]).then(([eventResult, announcementResult, galleryResult, memberResult]) => {
      if (!active) return;
      if (eventResult.status === "fulfilled") setEvents(eventResult.value.events);
      if (announcementResult.status === "fulfilled") setAnnouncements(announcementResult.value.announcements);
      if (galleryResult.status === "fulfilled") setGallery(galleryResult.value.uploads);
      if (memberResult.status === "fulfilled") {
        setMembers(memberResult.value.members.filter((member) =>
          ["SECRETARY", "TREASURER", "MEMBER"].includes(member.role)
        ));
      }
      if ([eventResult, announcementResult, galleryResult, memberResult].some((result) => result.status === "rejected")) {
        setError(t("common.error"));
      }
    });
    return () => { active = false; };
  }, []);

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
              {committee.name} · {committee.location}, {committee.dist}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/events"><Button size="lg">{t("common.exploreEvents")}</Button></Link>
              <Link href="/donate"><Button size="lg" variant="secondary">{t("common.donate")}</Button></Link>
            </div>
          </div>
          <div className="relative mx-auto flex h-72 w-full max-w-md items-center justify-center rounded-[var(--radius-xl)] border border-[var(--color-primary-light)] bg-[var(--color-surface)] shadow-[var(--shadow-md)] sm:h-80">
            <div className="absolute inset-8 rounded-full border border-[var(--color-accent)]/40" />
            <svg viewBox="0 0 260 260" className="h-52 w-52" role="img" aria-label={tUi("Saraswati Puja inspired lotus and veena symbol")}>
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
          <SectionHeading eyebrow={t("nav.about")} title={tUi("A community-led celebration")} description={tUi("Bajaranga Puja Committee brings local participation, cultural activities and Saraswati Puja preparations together.")} />
          <Card className="flex items-end">
            <div>
              <p className="leading-7">{tUi("Our purpose is to support learning, cultural participation and community coordination through transparent and respectful committee work.")}</p>
              <Link href="/about" className="mt-5 inline-block font-bold text-[var(--color-primary)]">{t("common.readMore")} →</Link>
            </div>
          </Card>
        </Container>
      </section>

      <section className="border-y border-[var(--color-border)] bg-[var(--color-surface)] py-14">
        <Container>
          <div className="flex items-end justify-between gap-4">
            <SectionHeading eyebrow={tUi("Committee")} title={tUi("Committee members")} description={tUi("Active committee members and their roles.")} />
            {members.length > visibleMembers && (
              <div className="hidden gap-2 sm:flex">
                <button
                  type="button"
                  onClick={() => scrollMemberPage(Math.max(0, memberPage - 1))}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] text-xl text-[var(--color-text)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--color-surface-soft)]"
                  aria-label={tUi("Previous members")}
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={() => scrollMemberPage(Math.min(memberPages - 1, memberPage + 1))}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] text-xl text-[var(--color-text)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--color-surface-soft)]"
                  aria-label={tUi("Next members")}
                >
                  ›
                </button>
              </div>
            )}
          </div>

          {members.length ? (
            <>
              <div
                ref={carouselRef}
                className="mt-8 flex w-full max-w-full snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-smooth touch-pan-x [-webkit-overflow-scrolling:touch] pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-4"
              >
                {members.map((member) => {
                  const photoUrl = memberPhotoUrl(member);
                  const initials = member.fullName?.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "M";
                  return (
                    <article
                      data-member-card
                      key={member.id}
                      className="w-full shrink-0 snap-start overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] text-center shadow-[var(--shadow-sm)] min-[360px]:w-[calc((100%-0.75rem)/2)] sm:w-[calc((100%-1rem)/2)] md:w-[calc((100%-2rem)/3)] lg:w-[calc((100%-3rem)/4)]"
                    >
                      <div className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-[var(--color-surface-soft)]">
                        {photoUrl
                          ? <img src={photoUrl} alt={member.fullName} className="h-full w-full object-cover" loading="lazy" />
                          : <div className="flex h-32 w-32 items-center justify-center rounded-full border border-[var(--color-primary-light)] bg-[var(--color-primary-light)] text-3xl font-bold text-[var(--color-primary-dark)]" aria-label={`${member.fullName} avatar`}>{initials}</div>}
                      </div>
                      <div className="h-24 px-4 py-4">
                        <h3 className="line-clamp-2 font-bold text-[var(--color-text)]">{member.fullName}</h3>
                        <p className="mt-1 text-sm font-semibold text-[var(--color-primary)]">{tUi(member.role)}</p>
                      </div>
                    </article>
                  );
                })}
              </div>
              {memberPages > 1 && (
                <div className="mt-4 flex justify-center gap-2" aria-label={tUi("Member carousel pages")}>
                  {Array.from({ length: memberPages }, (_, page) => (
                    <button
                      type="button"
                      key={page}
                      onClick={() => scrollMemberPage(page)}
                      className={`h-2.5 rounded-full transition-all ${memberPage === page ? "w-6 bg-[var(--color-primary)]" : "w-2.5 bg-[var(--color-border)]"}`}
                      aria-label={`${tUi("Member carousel page")} ${page + 1}`}
                      aria-current={memberPage === page ? "true" : undefined}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            !error && <p className="mt-8 text-[var(--color-muted)]">{tUi("No active committee members")}</p>
          )}
        </Container>
      </section>

      <section className="border-y border-[var(--color-border)] bg-[var(--color-surface)] py-14">
        <Container>
          <SectionHeading eyebrow={tUi("Events")} title={tUi("Upcoming events")} description={tUi("Published upcoming events from the Bajaranga Puja Committee.")} />
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {events.map((event) => (
              <Card key={event.id} title={localizedText(event.title, language)}>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge>{tUi(event.eventType)}</Badge><Badge variant="warning">{formatDate(event.startDateTime, language)}</Badge>
                </div>
                <p className="mt-4">{localizedText(event.venue, language)}</p>
                <Link href={`/events/${event.id}`} className="mt-4 inline-block font-bold text-[var(--color-primary)]">{t("common.viewDetails")} →</Link>
              </Card>
            ))}
          </div>
          {!error && events.length === 0 && <p className="mt-8 text-[var(--color-muted)]">{tUi("No published public events are available.")}</p>}
        </Container>
      </section>

      <section className="bg-[var(--color-primary)] py-12 text-white">
        <Container className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary-light)]">{tUi("Community contribution")}</p>
            <h2 className="mt-2 text-2xl font-bold sm:text-3xl">{tUi("Support the Saraswati Puja celebration")}</h2>
          </div>
          <Link href="/donate"><Button variant="secondary" size="lg">{t("common.donate")}</Button></Link>
        </Container>
      </section>

      <section className="py-14">
        <Container>
          <div className="flex items-end justify-between gap-4">
            <SectionHeading eyebrow={tUi("Gallery")} title={tUi("Festival gallery")} description={t("public.galleryDescription")} />
            <Link href="/gallery" className="hidden font-bold text-[var(--color-primary)] sm:block">{t("common.viewGallery")} →</Link>
          </div>
          <div className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            {gallery.map((item) => (
              <div key={item.id} className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
                {item.mediaType === "VIDEO"
                  ? <video src={galleryMediaUrl(item.fileUrl)} muted className="aspect-[4/3] w-full object-cover" />
                  : <img src={galleryMediaUrl(item.fileUrl)} alt={item.fileName} className="aspect-[4/3] w-full object-cover" />}
                <p className="p-3 text-xs font-semibold text-[var(--color-muted)]">{item.fileName}</p>
              </div>
            ))}
          </div>
          {!error && gallery.length === 0 && <p className="mt-8 text-[var(--color-muted)]">{tUi("No gallery images")}</p>}
        </Container>
      </section>

      <section className="border-t border-[var(--color-border)] bg-[var(--color-surface)] py-14">
        <Container>
          <SectionHeading eyebrow={tUi("Announcements")} title={tUi("Recent notices")} description={tUi("Published public announcements.")} />
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {announcements.map((notice) => (
              <Card key={notice.id} title={localizedText({ en: notice.title, or: notice.titleOr }, language)}>
                <p>{formatDate(notice.publishedAt, language)} · {tUi(notice.category)}</p>
                <p className="mt-3">{localizedText({ en: notice.summary, or: notice.summaryOr }, language)}</p>
                <Link href={`/announcements/${notice.id}`} className="mt-4 inline-block font-bold text-[var(--color-primary)]">{t("common.viewDetails")} →</Link>
              </Card>
            ))}
          </div>
          {!error && announcements.length === 0 && <p className="mt-8 text-[var(--color-muted)]">{t("announcements.noVisible")}</p>}
        </Container>
      </section>
      {error && <p className="mx-auto max-w-7xl px-4 pb-8 text-sm text-[var(--color-error)]">{error}</p>}
    </div>
  );
}
