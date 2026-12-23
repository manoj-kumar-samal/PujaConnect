"use client";

import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/i18n/LanguageContext";
import { Logo } from "@/components/common/Logo";
import { Container } from "@/components/common/Container";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";

const links = [
  ["home", "/"], ["about", "/about"], ["events", "/events"], ["programs", "/programs"],
  ["gallery", "/gallery"], ["announcements", "/announcements"], ["contact", "/contact"]
];

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  const { language, setLanguage, t } = useLanguage();
  const { user, logout } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-surface)]/95 backdrop-blur">
      <Container className="flex min-h-20 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-3" onClick={() => setOpen(false)}>
          <Logo />
          <span className="hidden max-w-48 text-xs font-semibold leading-4 text-[var(--color-muted)] lg:block">
            Bajaranga Puja Committee
            <br />Palapatana, Srirampur
          </span>
        </Link>

        <nav className="hidden items-center gap-5 xl:flex" aria-label="Primary navigation">
          {links.map(([key, href]) => (
            <Link key={key} href={href} className="text-sm font-semibold text-[var(--color-muted)] hover:text-[var(--color-primary)]">
              {t(`nav.${key}`)}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <button
            type="button"
            onClick={() => setLanguage(language === "en" ? "or" : "en")}
            className="rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 py-2 text-xs font-bold"
            aria-label="Switch language"
          >
            {language === "en" ? "ଓଡ଼ିଆ" : "English"}
          </button>
          <Link href="/donate">
            <Button size="sm">{t("nav.donate")}</Button>
          </Link>
          {user ? (
            <>
              <span className="rounded-[var(--radius-full)] bg-[var(--color-primary-light)] px-3 py-2 text-xs font-bold text-[var(--color-primary-dark)]">{user.role}</span>
              <Button size="sm" variant="secondary" onClick={() => logout()}>Logout</Button>
            </>
          ) : (
            <Link href="/login"><Button size="sm" variant="secondary">Login</Button></Link>
          )}
        </div>

        <button
          type="button"
          className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] md:hidden"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label="Toggle navigation"
        >
          <span className="text-xl">{open ? "×" : "≡"}</span>
        </button>
      </Container>

      {open && (
        <nav className="border-t border-[var(--color-border)] bg-[var(--color-surface)] md:hidden" aria-label="Mobile navigation">
          <Container className="flex flex-col py-4">
            {links.map(([key, href]) => (
              <Link key={key} href={href} onClick={() => setOpen(false)} className="py-3 text-sm font-semibold">
                {t(`nav.${key}`)}
              </Link>
            ))}
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" onClick={() => setLanguage(language === "en" ? "or" : "en")}>
                {language === "en" ? "ଓଡ଼ିଆ" : "English"}
              </Button>
              <Link href="/donate" onClick={() => setOpen(false)}>
                <Button>{t("nav.donate")}</Button>
              </Link>
              {user ? (
                <Button variant="secondary" onClick={() => { logout(); setOpen(false); }}>Logout · {user.role}</Button>
              ) : (
                <Link href="/login" onClick={() => setOpen(false)}><Button variant="secondary">Login</Button></Link>
              )}
            </div>
          </Container>
        </nav>
      )}
    </header>
  );
}
