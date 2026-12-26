"use client";

import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageHero } from "@/components/public/PageHero";
import { Container } from "@/components/common/Container";
import { Card } from "@/components/common/Card";
import { ContactForm } from "@/components/public/ContactForm";
import { useLanguage } from "@/i18n/LanguageContext";

export function ContactPageContent() {
  const { t, language, tUi } = useLanguage();
  return (
    <PublicLayout>
      <PageHero eyebrow={t("nav.contact")} title={t("public.contactTitle")} description={t("public.contactDescription")} />
      <Container className="grid gap-6 py-12 lg:grid-cols-[1fr_28rem]">
        <div className="grid gap-6">
          <Card title={t("public.committee")}><p>Bajaranga Puja Committee</p><p className="mt-2">Palapatana, Odisha 754217, India</p></Card>
          <Card title={t("public.locationPreview")}>
            <div className="grid gap-3">
              <div className="relative h-[280px] w-full min-w-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-soft)] sm:h-[320px] lg:h-[300px]">
                <iframe
                  src="https://www.openstreetmap.org/export/embed.html?bbox=86.618470%2C20.602169%2C86.628470%2C20.612169&amp;layer=mapnik&amp;marker=20.607169%2C86.623470"
                  title="OpenStreetMap preview for Palapatana, Odisha"
                  className="block h-full w-full border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              </div>
              <p className="text-sm">Palapatana, Odisha 754217, India</p>
              <a
                href="https://www.google.com/maps/dir/?api=1&amp;destination=20.607169%2C86.623470"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-dark)] sm:w-fit"
              >
                {tUi("Get directions")}
              </a>
            </div>
          </Card>
        </div>
        <Card title={t("public.contactForm")}><ContactForm /></Card>
      </Container>
    </PublicLayout>
  );
}
