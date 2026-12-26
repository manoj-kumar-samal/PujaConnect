import { PublicLayout } from "@/components/layout/PublicLayout";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { getDashboardNavigation } from "@/utils/dashboardNavigation";
import { Container } from "@/components/common/Container";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { notificationService } from "@/services/announcementNotificationService";

export function DashboardLayout({ children }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const items = getDashboardNavigation(user);
  const navRef = useRef(null);
  const tabRefs = useRef([]);
  const [indicator, setIndicator] = useState({ left: 0, width: 0, opacity: 0 });
  const [unreadCount, setUnreadCount] = useState(0);
  const navigationKey = items.map((item) => `${item.label}:${item.href}`).join("|");

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function loadUnreadCount() {
      try {
        const data = await notificationService.unreadCount();
        if (active) setUnreadCount(data.unreadCount);
      } catch {
        if (active) setUnreadCount(0);
      }
    }
    loadUnreadCount();
    const interval = window.setInterval(loadUnreadCount, 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [user]);

  useLayoutEffect(() => {
    const activeIndex = items.findIndex((item) => {
      const [baseHref, query] = item.href.split("?");
      if (baseHref === "/dashboard") return pathname === "/dashboard";
      if (baseHref === "/dashboard/donations" && query === "tab=upi") {
        return pathname === "/dashboard/donations" && searchParams?.get("tab") === "upi";
      }
      if (baseHref === "/dashboard/donations") {
        return (pathname === "/dashboard/donations" || pathname.startsWith("/dashboard/donations/"))
          && searchParams?.get("tab") !== "upi";
      }
      return pathname === baseHref || pathname.startsWith(`${baseHref}/`);
    });
    const activeTab = activeIndex >= 0 ? tabRefs.current[activeIndex] : null;
    const nav = navRef.current;
    if (!activeTab || !nav) {
      setIndicator((current) => ({ ...current, opacity: 0 }));
      return;
    }

    const updateIndicator = () => {
      setIndicator({
        left: activeTab.offsetLeft,
        width: activeTab.offsetWidth,
        opacity: 1
      });
    };
    updateIndicator();

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const navRect = nav.getBoundingClientRect();
    const tabRect = activeTab.getBoundingClientRect();
    if (tabRect.left < navRect.left || tabRect.right > navRect.right) {
      nav.scrollTo({
        left: activeTab.offsetLeft - 16,
        behavior: reducedMotion ? "auto" : "smooth"
      });
    }

    window.addEventListener("resize", updateIndicator);
    return () => window.removeEventListener("resize", updateIndicator);
  }, [pathname, searchParams?.toString(), navigationKey]);
  return (
    <PublicLayout>
      {items.length > 0 && (
        <nav className="border-b border-[var(--color-border)] bg-[var(--color-surface)]" aria-label="Dashboard navigation">
          <Container ref={navRef} className="relative flex min-h-14 items-center gap-1 overflow-x-auto py-2">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-2 rounded-[var(--radius-md)] bg-[var(--color-primary-light)] motion-reduce:transition-none"
              style={{
                left: indicator.left,
                width: indicator.width,
                opacity: indicator.opacity,
                transition: "left 280ms cubic-bezier(0.22, 1, 0.36, 1), width 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 140ms ease"
              }}
            />
            {items.map((item) => {
              const baseHref = item.href.split("?")[0];
              const active = (() => {
                if (baseHref === "/dashboard") return pathname === "/dashboard";
                if (baseHref === "/dashboard/donations" && item.href.includes("tab=upi")) {
                  return pathname === "/dashboard/donations" && searchParams?.get("tab") === "upi";
                }
                if (baseHref === "/dashboard/donations") {
                  return (pathname === "/dashboard/donations" || pathname.startsWith("/dashboard/donations/"))
                    && searchParams?.get("tab") !== "upi";
                }
                return pathname === baseHref || pathname.startsWith(`${baseHref}/`);
              })();
              const itemIndex = items.findIndex((entry) => entry.href === item.href);
              return (
                <Link
                  key={`${item.label}-${item.href}`}
                  ref={(element) => { tabRefs.current[itemIndex] = element; }}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative z-10 whitespace-nowrap rounded-[var(--radius-md)] px-3 py-2 text-sm font-semibold ${active ? "text-[var(--color-primary-dark)]" : "text-[var(--color-muted)] hover:text-[var(--color-primary)]"}`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/dashboard/notifications"
              aria-label={`${unreadCount} unread notifications`}
              className="relative z-10 ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-lg text-[var(--color-muted)] hover:bg-[var(--color-surface-soft)] hover:text-[var(--color-primary)]"
            >
              <span aria-hidden="true">🔔</span>
              {unreadCount > 0 && (
                <span className="absolute right-0 top-0 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-error)] px-1 text-[10px] font-bold text-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </Link>
          </Container>
        </nav>
      )}
      <div className="min-h-screen bg-[var(--color-background)]">
        <div className="p-4 sm:p-6 lg:p-8">{children}</div>
      </div>
    </PublicLayout>
  );
}
