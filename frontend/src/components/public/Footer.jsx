"use client";

import Link from "next/link";
import { Container } from "@/components/common/Container";
import { Logo } from "@/components/common/Logo";
import { useLanguage } from "@/i18n/LanguageContext";

export function Footer() {
  const { t } = useLanguage();
  return (
    <footer className="border-t border-[var(--color-border)] bg-[var(--color-text)] text-white">
      <Container className="grid gap-8 py-10 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo light />
          <p className="mt-4 max-w-sm text-sm leading-6 text-[#dcd5cc]">
            Bajaranga Puja Committee<br />Palapatana, Srirampur, Pattamundai, Kendrapara
          </p>
        </div>
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-[#e6c06a]">Explore</p>
          <div className="grid gap-2 text-sm text-[#dcd5cc]">
            <Link href="/about">{t("nav.about")}</Link>
            <Link href="/events">{t("nav.events")}</Link>
            <Link href="/programs">{t("nav.programs")}</Link>
            <Link href="/gallery">{t("nav.gallery")}</Link>
          </div>
        </div>
        <div>
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-[#e6c06a]">Committee</p>
          <div className="grid gap-2 text-sm text-[#dcd5cc]">
            <Link href="/announcements">{t("nav.announcements")}</Link>
            <Link href="/donate">{t("nav.donate")}</Link>
            <Link href="/contact">{t("nav.contact")}</Link>
          </div>
        </div>
      </Container>
      <div className="border-t border-white/10">
        <Container className="py-5 text-xs text-[#bdb4aa]">
          © {new Date().getFullYear()} Bajaranga Puja Committee. All rights reserved.
        </Container>
      </div>
    </footer>
  );
}
