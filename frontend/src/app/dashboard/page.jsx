"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { SummaryCard } from "@/components/dashboard/SummaryCard";
import { MonthlyChart } from "@/components/dashboard/MonthlyChart";
import { DistributionChart } from "@/components/dashboard/DistributionChart";
import { DashboardLoading, DashboardError } from "@/components/dashboard/DashboardStates";
import { useAuth } from "@/context/AuthContext";
import { dashboardService } from "@/services/dashboardService";
import { formatPaise, formatDate } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";
import { DASHBOARD_ROLES } from "@/utils/dashboardRoutes";
import { localizedText } from "@/i18n/localizedText";

function DashboardContent() {
  const { user } = useAuth();
  const { t, language, tUi } = useLanguage();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState(null);
  const [financial, setFinancial] = useState(null);
  const [monthly, setMonthly] = useState([]);
  const [transactions, setTransactions] = useState(null);
  const [events, setEvents] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [tasks, setTasks] = useState([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const role = user?.role;
      const requests = [
        dashboardService.summary(),
        dashboardService.upcomingEvents(),
        dashboardService.announcements()
      ];
      if (role === "ADMIN" || role === "TREASURER") {
        requests.push(dashboardService.financial(), dashboardService.monthly(), dashboardService.recentTransactions());
      }
      if (role === "ADMIN" || role === "SECRETARY" || role === "MEMBER") {
        requests.push(dashboardService.tasks());
      }

      const results = await Promise.all(requests);
      setSummary(results[0]);
      setEvents(results[1].events || []);
      setAnnouncements(results[2].announcements || []);

      let index = 3;
      if (role === "ADMIN" || role === "TREASURER") {
        setFinancial(results[index]);
        setMonthly(results[index + 1].months || []);
        setTransactions(results[index + 2]);
        index += 3;
      }
      if (role === "ADMIN" || role === "SECRETARY" || role === "MEMBER") {
        setTasks(results[index]?.tasks || []);
      }
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  if (loading) return <DashboardLoading />;
  if (error) return <DashboardError message={error} onRetry={load} />;

  const financialRole = user?.role === "ADMIN" || user?.role === "TREASURER";
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{t(`dashboard.roleLabels.${user?.role || "MEMBER"}`)} · {t("dashboard.dashboard")}</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{t("dashboard.welcome")}, {user?.fullName || (tUi("Committee member"))}</h1>
      </div>

      {financialRole && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label={t("dashboard.cards.verifiedDonations")} value={formatPaise(summary?.financial?.totalVerifiedDonationsPaise ?? summary?.totalVerifiedDonationsPaise)} tone="success" />
          <SummaryCard label="Today's verified donations" value={formatPaise(summary?.todayVerifiedDonationsPaise)} />
          <SummaryCard label="Pending donations" value={summary?.pendingDonationCount ?? 0} tone="saffron" />
          <SummaryCard label="Number of donors" value={summary?.numberOfDonors ?? 0} />
        </div>
      )}

      {(user?.role === "ADMIN" || user?.role === "SECRETARY") && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <SummaryCard label={tUi("Upcoming events")} value={summary?.upcomingEvents ?? 0} />
          <SummaryCard label="Active tasks" value={summary?.activeTasks ?? 0} />
          <SummaryCard label="Pending tasks" value={summary?.pendingTasks ?? 0} tone="saffron" />
          <SummaryCard label="In progress" value={summary?.inProgressTasks ?? 0} />
          <SummaryCard label="Overdue tasks" value={summary?.overdueTasks ?? 0} tone="warning" />
        </div>
      )}

      {user?.role === "MEMBER" && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="My active tasks" value={summary?.activeTasks ?? 0} />
          <SummaryCard label="My pending tasks" value={summary?.pendingTasks ?? 0} />
          <SummaryCard label="My in-progress tasks" value={summary?.inProgressTasks ?? 0} />
          <SummaryCard label="My overdue tasks" value={summary?.overdueTasks ?? 0} tone="warning" />
        </div>
      )}

      {financialRole && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Paid expenses" value={formatPaise(summary?.totalPaidExpenseAmountPaise)} />
          <SummaryCard label="Outstanding expenses" value={formatPaise(summary?.outstandingExpenseAmountPaise)} tone="saffron" />
          <SummaryCard label={t("dashboard.cards.availableBalance")} value={formatPaise(summary?.financial?.availableBalancePaise ?? summary?.availableBalancePaise)} tone="saffron" />
          <SummaryCard label="Pending verification" value={summary?.pendingVerificationItems ?? 0} detail="Donations" />
        </div>
      )}

      {user?.role === "ADMIN" && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <SummaryCard label="Total members" value={summary?.totalMembers ?? summary?.registeredMembers ?? 0} />
          <SummaryCard label="Active members" value={summary?.activeMembers ?? 0} tone="success" />
          <SummaryCard label="Inactive members" value={summary?.inactiveMembers ?? 0} />
          <SummaryCard label="Newly joined" value={summary?.newlyJoinedMembers ?? 0} detail="Last 30 days" />
          <SummaryCard label={tUi("Upcoming events")} value={summary?.upcomingEvents ?? 0} />
        </div>
      )}

      {user?.role === "SECRETARY" && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Total members" value={summary?.totalMembers ?? summary?.registeredMembers ?? 0} />
          <SummaryCard label="Active members" value={summary?.activeMembers ?? 0} />
          <SummaryCard label="Inactive members" value={summary?.inactiveMembers ?? 0} />
          <SummaryCard label={tUi("Upcoming events")} value={summary?.upcomingEvents ?? 0} />
        </div>
      )}

      {financialRole && (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <MonthlyChart months={monthly} />
          <DistributionChart items={financial?.paymentMethodDistribution || []} />
        </div>
      )}

      {financialRole && (
        <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
          <div className="flex items-center justify-between border-b border-[var(--color-border)] p-5">
            <h2 className="font-bold">{tUi("Recent transactions")}</h2>
            <span className="text-xs text-[var(--color-muted)]">{tUi("Actual database records")}</span>
          </div>
          {transactions?.items?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]">
                  <tr><th className="p-4">{tUi("Reference")}</th><th className="p-4">{tUi("Name")}</th><th className="p-4">{tUi("Type")}</th><th className="p-4">{tUi("Amount")}</th><th className="p-4">{tUi("Date")}</th><th className="p-4">{tUi("Status")}</th></tr>
                </thead>
                <tbody>
                  {transactions.items.map((item) => (
                    <tr key={`${item.type}-${item.id}`} className="border-t border-[var(--color-border)]">
                      <td className="p-4 font-semibold">{item.reference}</td>
                      <td className="p-4">{item.name || tUi("Not available")}</td>
                      <td className="p-4">{item.type}</td>
                      <td className="p-4 font-bold">{formatPaise(item.amountPaise)}</td>
                      <td className="p-4">{formatDate(item.date)}</td>
                      <td className="p-4">{tUi(item.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center text-sm text-[var(--color-muted)]">No transaction records are available.</div>
          )}
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="font-bold">{tUi("Upcoming activities")}</h2>
          {events.length ? (
            <div className="mt-4 grid gap-3">
              {events.map((event) => (
                <div key={event._id?.toString()} className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-4">
                  <p className="font-semibold">{localizedText(event.title, language) || tUi("Untitled event")}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">{formatDate(event.startDate)} · {event.location || "Location unavailable"}</p>
                </div>
              ))}
            </div>
          ) : <p className="mt-4 text-sm text-[var(--color-muted)]">No upcoming events are available.</p>}
        </section>

        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="font-bold">{tUi("Announcements")}</h2>
          {announcements.length ? (
            <div className="mt-4 grid gap-3">
              {announcements.map((announcement) => (
                <div key={announcement._id?.toString()} className="border-b border-[var(--color-border)] pb-3 last:border-0">
                  <p className="font-semibold">{localizedText(announcement.title, language) || tUi("Untitled notice")}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">{formatDate(announcement.publishedAt || announcement.createdAt)}</p>
                </div>
              ))}
            </div>
          ) : <p className="mt-4 text-sm text-[var(--color-muted)]">No recent announcements are available.</p>}
        </section>
      </div>

      {(user?.role === "ADMIN" || user?.role === "SECRETARY" || user?.role === "MEMBER") && (
        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="font-bold">{tUi("My tasks")}</h2>
          {tasks.length ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {tasks.map((task) => (
                <div key={task._id?.toString()} className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-4">
                  <p className="font-semibold">{task.title || "Untitled task"}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">{tUi("Status")}: {tUi(task.status || "UNKNOWN")} · {tUi("Due")}: {formatDate(task.dueDate)}</p>
                </div>
              ))}
            </div>
          ) : <p className="mt-4 text-sm text-[var(--color-muted)]">No assigned tasks are available.</p>}
        </section>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <ProtectedRoute roles={DASHBOARD_ROLES}>
      <DashboardLayout>
        <DashboardContent />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
