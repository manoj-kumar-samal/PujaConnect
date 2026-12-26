"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";
import { Logo } from "@/components/common/Logo";
import { Container } from "@/components/common/Container";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { usePathname } from "next/navigation";

const links = [
  ["home", "/"], ["about", "/about"], ["events", "/events"],
  ["gallery", "/gallery"], ["announcements", "/announcements"], ["contact", "/contact"]
];

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const { language, setLanguage, t, tUi } = useLanguage();
  const { user, logout } = useAuth();
  const isDashboard = pathname?.startsWith("/dashboard");
  const dashboardPublicLinkKeys = new Set(["events", "gallery", "announcements"]);
  const headerLinks = links
    .filter(([key]) => !isDashboard || !dashboardPublicLinkKeys.has(key))
    .map(([key, href]) => ({ key, href, translation: `nav.${key}` }));

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-surface)]/95 backdrop-blur">
      <Container className="flex min-h-20 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3" onClick={() => setOpen(false)}>
          <Logo />
          {/* <span className="hidden max-w-48 text-xs font-semibold leading-4 text-[var(--color-muted)] lg:block">
            Bajaranga Puja Committee
            <br />Palapatana, Srirampur
          </span> */}
        </Link>

        <nav className="hidden items-center gap-5 xl:flex" aria-label="Primary navigation">
          {headerLinks.map(({ key, href, translation }) => (
            <Link key={key} href={href} className="text-sm font-semibold text-[var(--color-muted)] hover:text-[var(--color-primary)]">
              {t(translation)}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <button
            type="button"
            onClick={() => setLanguage(language === "en" ? "or" : "en")}
            className="rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-xs font-bold"
            aria-label={t("common.switchLanguage")}
          >
            {language === "en" ? "ଓଡ଼ିଆ" : "English"}
          </button>
          <Link href="/donate">
            <Button size="sm">{t("nav.donate")}</Button>
          </Link>
          {user ? (
            <>
              {user.profilePhotoUrl ? (
                <img src={user.profilePhotoUrl.startsWith("/") ? `${process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/v1$/, "") || "http://localhost:5000"}${user.profilePhotoUrl}` : user.profilePhotoUrl} alt={user.fullName} className="h-9 w-9 rounded-full object-cover" />
              ) : (
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-primary-light)] text-xs font-bold text-[var(--color-primary-dark)]">{user.fullName?.charAt(0)?.toUpperCase() || "U"}</span>
              )}
              {!isDashboard && <Link href="/dashboard"><Button size="sm" variant="secondary">{tUi("Dashboard")}</Button></Link>}
              <Button size="sm" variant="secondary" onClick={() => logout()}>{t("nav.logout")}</Button>
            </>
          ) : (
            <Link href="/login"><Button size="sm" variant="secondary">{t("nav.login")}</Button></Link>
          )}
        </div>

        <button
          type="button"
          className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] lg:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="public-mobile-navigation"
          aria-label={open ? t("a11y.closeNavigation") : t("a11y.openNavigation")}
        >
          <span className="text-xl">{open ? "×" : "≡"}</span>
        </button>
      </Container>

      {open && (
        <nav id="public-mobile-navigation" className="max-h-[calc(100vh-5rem)] overflow-y-auto border-t border-[var(--color-border)] bg-[var(--color-surface)] lg:hidden" aria-label="Mobile navigation">
          <Container className="flex flex-col py-4">
            {headerLinks.map(({ key, href, translation }) => (
              <Link key={key} href={href} onClick={() => setOpen(false)} className="flex min-h-11 items-center py-3 text-sm font-semibold">
                {t(translation)}
              </Link>
            ))}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setLanguage(language === "en" ? "or" : "en")}>
                {language === "en" ? "ଓଡ଼ିଆ" : "English"}
              </Button>
              <Link href="/donate" onClick={() => setOpen(false)}>
                <Button>{t("nav.donate")}</Button>
              </Link>
              {user ? (
                <>
                  {!isDashboard && <Link href="/dashboard" onClick={() => setOpen(false)}><Button variant="secondary">{tUi("Dashboard")}</Button></Link>}
                  <Button variant="secondary" onClick={() => { logout(); setOpen(false); }}>{t("nav.logout")} · {t(`dashboard.roleLabels.${user.role}`)}</Button>
                </>
              ) : (
                <Link href="/login" onClick={() => setOpen(false)}><Button variant="secondary">{t("nav.login")}</Button></Link>
              )}
            </div>
          </Container>
        </nav>
      )}
    </header>
  );
}
