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

function DashboardContent() {
  const { user } = useAuth();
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
      if (role === "ADMIN" || role === "SECRETARY" || role === "MEMBER" || role === "VOLUNTEER") {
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
      if (role === "ADMIN" || role === "SECRETARY" || role === "MEMBER" || role === "VOLUNTEER") {
        setTasks(results[index]?.tasks || []);
      }
    } catch (requestError) {
      setError(requestError.message);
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
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{user?.role || "Committee"} dashboard</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Welcome, {user?.fullName || "Committee member"}</h1>
      </div>

      {financialRole && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Verified donations" value={formatPaise(summary?.financial?.totalVerifiedDonationsPaise ?? summary?.totalVerifiedDonationsPaise)} tone="success" />
          <SummaryCard label="Approved expenses" value={formatPaise(summary?.financial?.totalApprovedExpensesPaise ?? summary?.totalApprovedExpensesPaise)} />
          <SummaryCard label="Available balance" value={formatPaise(summary?.financial?.availableBalancePaise ?? summary?.availableBalancePaise)} tone="saffron" />
          <SummaryCard label="Pending verification" value={summary?.pendingVerificationItems ?? 0} detail="Donations and expenses" />
        </div>
      )}

      {user?.role === "ADMIN" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <SummaryCard label="Registered members" value={summary?.registeredMembers ?? 0} />
          <SummaryCard label="Upcoming events" value={summary?.upcomingEvents ?? 0} />
          <SummaryCard label="Registered volunteers" value={summary?.registeredVolunteers ?? 0} />
        </div>
      )}

      {user?.role === "SECRETARY" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <SummaryCard label="Registered members" value={summary?.registeredMembers ?? 0} />
          <SummaryCard label="Upcoming events" value={summary?.upcomingEvents ?? 0} />
        </div>
      )}

      {financialRole && (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <MonthlyChart months={monthly} />
          <DistributionChart items={financial?.paymentMethodDistribution || []} />
        </div>
      )}

      {financialRole && (
        <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
          <div className="flex items-center justify-between border-b border-[var(--color-border)] p-5">
            <h2 className="font-bold">Recent transactions</h2>
            <span className="text-xs text-[var(--color-muted)]">Actual database records</span>
          </div>
          {transactions?.items?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]">
                  <tr><th className="p-4">Reference</th><th className="p-4">Name</th><th className="p-4">Type</th><th className="p-4">Amount</th><th className="p-4">Date</th><th className="p-4">Status</th></tr>
                </thead>
                <tbody>
                  {transactions.items.map((item) => (
                    <tr key={`${item.type}-${item.id}`} className="border-t border-[var(--color-border)]">
                      <td className="p-4 font-semibold">{item.reference}</td>
                      <td className="p-4">{item.name || "Not available"}</td>
                      <td className="p-4">{item.type}</td>
                      <td className="p-4 font-bold">{formatPaise(item.amountPaise)}</td>
                      <td className="p-4">{formatDate(item.date)}</td>
                      <td className="p-4">{item.status}</td>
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
          <h2 className="font-bold">Upcoming activities</h2>
          {events.length ? (
            <div className="mt-4 grid gap-3">
              {events.map((event) => (
                <div key={event._id?.toString()} className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-4">
                  <p className="font-semibold">{event.title?.en || event.title?.or || event.title || "Untitled event"}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">{formatDate(event.startDate)} · {event.location || "Location unavailable"}</p>
                </div>
              ))}
            </div>
          ) : <p className="mt-4 text-sm text-[var(--color-muted)]">No upcoming events are available.</p>}
        </section>

        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="font-bold">Announcements</h2>
          {announcements.length ? (
            <div className="mt-4 grid gap-3">
              {announcements.map((announcement) => (
                <div key={announcement._id?.toString()} className="border-b border-[var(--color-border)] pb-3 last:border-0">
                  <p className="font-semibold">{announcement.title?.en || announcement.title?.or || announcement.title || "Untitled notice"}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">{formatDate(announcement.publishedAt || announcement.createdAt)}</p>
                </div>
              ))}
            </div>
          ) : <p className="mt-4 text-sm text-[var(--color-muted)]">No recent announcements are available.</p>}
        </section>
      </div>

      {(user?.role === "ADMIN" || user?.role === "SECRETARY" || user?.role === "MEMBER" || user?.role === "VOLUNTEER") && (
        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="font-bold">My tasks</h2>
          {tasks.length ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {tasks.map((task) => (
                <div key={task._id?.toString()} className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-4">
                  <p className="font-semibold">{task.title || "Untitled task"}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">Status: {task.status || "UNKNOWN"} · Due: {formatDate(task.dueDate)}</p>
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
    <ProtectedRoute>
      <DashboardLayout>
        <DashboardContent />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
