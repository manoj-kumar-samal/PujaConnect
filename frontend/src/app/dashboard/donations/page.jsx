"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Badge } from "@/components/common/Badge";
import { SummaryCard } from "@/components/dashboard/SummaryCard";
import { useAuth } from "@/context/AuthContext";
import { donationService } from "@/services/donationService";
import { formatDate, formatPaise } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function DonationsContent() {
  const { user } = useAuth();
  const { t, tUi } = useLanguage();
  const [donations, setDonations] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [stats, setStats] = useState(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [method, setMethod] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState("-donationDate");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    setError("");
    try {
      const [list, statsData] = await Promise.all([
        donationService.list({ page, limit: 20, search, paymentStatus: status, paymentMethod: method, dateFrom, dateTo, sort }),
        donationService.stats()
      ]);
      setDonations(list.donations);
      setPagination(list.pagination);
      setStats(statsData);
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setLoading(false);
    }
  }, [search, status, method, dateFrom, dateTo, sort]);

  useEffect(() => { load(1); }, [load]);

  if (!["ADMIN", "TREASURER", "SECRETARY"].includes(user?.role)) {
    return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Committee donation records are restricted.</div>;
  }

  const statusVariant = (value) => value === "VERIFIED" ? "success" : value === "PENDING" ? "warning" : value === "REJECTED" ? "error" : "default";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Financial records")}</p><h1 className="mt-2 text-2xl font-bold">{tUi("Donations")}</h1></div>
        {["ADMIN", "TREASURER"].includes(user?.role) && <Button onClick={() => window.location.href = "/dashboard/donations/new"}>{t("dashboard.actions.addDonation")}</Button>}
      </div>
      {stats && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Verified donations" value={formatPaise(stats.totalVerifiedDonationsPaise)} tone="success" />
          <SummaryCard label="Today's donations" value={formatPaise(stats.todayVerifiedDonationsPaise)} />
          <SummaryCard label="Pending donations" value={stats.pendingDonations} tone="saffron" />
          <SummaryCard label="Number of donors" value={stats.numberOfDonors} />
        </div>
      )}
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-6">
          <Input label={tUi("Search")} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, phone or receipt" />
          <Select label={tUi("Status")} value={status} onChange={(event) => setStatus(event.target.value)}><option value="">{tUi("All")}</option><option>{tUi("PENDING")}</option><option>{tUi("VERIFIED")}</option><option>{tUi("REJECTED")}</option><option>{tUi("REFUNDED")}</option></Select>
          <Select label={tUi("Method")} value={method} onChange={(event) => setMethod(event.target.value)}><option value="">{tUi("All")}</option><option>{tUi("CASH")}</option><option>{tUi("UPI")}</option><option>{tUi("BANK_TRANSFER")}</option><option>{tUi("ONLINE")}</option></Select>
          <Input label="From" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
          <Input label="To" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
          <Select label="Sort" value={sort} onChange={(event) => setSort(event.target.value)}><option value="-donationDate">{tUi("Newest")}</option><option value="donationDate">{tUi("Oldest")}</option><option value="-amountPaise">{tUi("Amount high")}</option><option value="amountPaise">{tUi("Amount low")}</option></Select>
        </div>
      </section>
      {error && <div className="rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        {loading ? <div className="p-8 text-center text-sm text-[var(--color-muted)]">{tUi("Loading donations...")}</div> : donations.length ? (
          <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]"><tr><th className="p-4">{tUi("Donor")}</th><th className="p-4">{tUi("Receipt")}</th><th className="p-4">{tUi("Amount")}</th><th className="p-4">{tUi("Method")}</th><th className="p-4">{tUi("Date")}</th><th className="p-4">{tUi("Status")}</th><th className="p-4">{tUi("Actions")}</th></tr></thead>
            <tbody>{donations.map((donation) => <tr key={donation.id} className="border-t border-[var(--color-border)]"><td className="p-4 font-semibold">{donation.donorName}</td><td className="p-4">{donation.receiptNumber}</td><td className="p-4 font-bold">{formatPaise(donation.amountPaise)}</td><td className="p-4">{tUi(donation.paymentMethod)}</td><td className="p-4">{formatDate(donation.donationDate)}</td><td className="p-4"><Badge variant={statusVariant(donation.paymentStatus)}>{tUi(donation.paymentStatus)}</Badge></td><td className="p-4"><a className="font-bold text-[var(--color-primary)]" href={`/dashboard/donations/${donation.id}`}>{tUi("View")}</a></td></tr>)}</tbody>
          </table></div>
        ) : <div className="p-8 text-center text-sm text-[var(--color-muted)]">{tUi("No donation records found.")}</div>}
        <div className="flex items-center justify-between border-t border-[var(--color-border)] p-4"><span className="text-sm text-[var(--color-muted)]">{pagination.total} {tUi("Donations")}</span><div className="flex gap-2"><Button variant="secondary" size="sm" disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>{tUi("Previous")}</Button><Button variant="secondary" size="sm" disabled={pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1)}>{tUi("Next")}</Button></div></div>
      </section>
    </div>
  );
}

export default function DonationsPage() { return <ProtectedRoute><DashboardLayout><DonationsContent /></DashboardLayout></ProtectedRoute>; }
