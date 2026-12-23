import { Logo } from "@/components/common/Logo";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Container } from "@/components/common/Container";

const navigation = {
  ADMIN: [
    ["Dashboard", "/dashboard", true], ["Members", null, false], ["Donations", null, false],
    ["Expenses", null, false], ["Events", null, false], ["Announcements", null, false],
    ["Tasks", null, false], ["Reports", null, false], ["User Management", null, false], ["Settings", null, false]
  ],
  TREASURER: [["Dashboard", "/dashboard", true], ["Donations", null, false], ["Expenses", null, false], ["Reports", null, false]],
  SECRETARY: [["Dashboard", "/dashboard", true], ["Members", null, false], ["Events", null, false], ["Announcements", null, false], ["Tasks", null, false]],
  MEMBER: [["Dashboard", "/dashboard", true], ["My Profile", null, false], ["My Tasks", null, false], ["Events", null, false], ["Announcements", null, false]],
  VOLUNTEER: [["Dashboard", "/dashboard", true], ["My Tasks", null, false], ["Events", null, false], ["Announcements", null, false]]
};

export function DashboardLayout({ children }) {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const items = navigation[user?.role] || navigation.MEMBER;

  return (
    <div className="min-h-screen bg-[var(--color-background)] lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className={`${open ? "block" : "hidden"} fixed inset-y-0 left-0 z-50 w-72 border-r border-[var(--color-border)] bg-[var(--color-surface)] p-4 lg:block lg:w-auto lg:static`}>
        <div className="flex items-center justify-between">
          <Logo />
          <button type="button" className="h-10 w-10 rounded-[var(--radius-md)] border lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation">×</button>
        </div>
        <p className="mt-3 text-xs leading-5 text-[var(--color-muted)]">Bajaranga Puja Committee<br />Palapatana, Srirampur</p>
        <nav className="mt-6 grid gap-1" aria-label="Dashboard navigation">
          {items.map(([label, href, available]) => available ? (
            <a key={label} href={href} className="rounded-[var(--radius-md)] bg-[var(--color-primary)] px-4 py-3 text-sm font-bold text-white">{label}</a>
          ) : (
            <span key={label} title="Available in a future phase" className="cursor-not-allowed rounded-[var(--radius-md)] px-4 py-3 text-sm font-semibold text-[var(--color-muted)] opacity-60">{label}</span>
          ))}
        </nav>
        {user && (
          <div className="mt-6 border-t border-[var(--color-border)] pt-4">
            <p className="text-sm font-bold">{user.fullName}</p>
            <p className="mt-1 text-xs text-[var(--color-muted)]">{user.role}</p>
            <button type="button" onClick={() => logout()} className="mt-4 text-sm font-bold text-[var(--color-primary)]">Logout</button>
          </div>
        )}
      </aside>
      {open && <button type="button" className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation overlay" />}
      <main className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-surface)]/95">
          <Container className="flex h-16 items-center justify-between" size="xl">
            <button type="button" className="h-10 w-10 rounded-[var(--radius-md)] border lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">≡</button>
            <p className="hidden text-sm font-semibold text-[var(--color-muted)] sm:block">
              {new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date())}
            </p>
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-full)] border border-[var(--color-border)]" aria-label="Notifications">•</span>
              {user && <span className="text-xs font-bold text-[var(--color-primary)]">{user.role}</span>}
            </div>
          </Container>
        </header>
        <div className="p-4 sm:p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}
