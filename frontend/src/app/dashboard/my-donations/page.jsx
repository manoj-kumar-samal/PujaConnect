"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Badge } from "@/components/common/Badge";
import { donationService } from "@/services/donationService";
import { formatDate, formatPaise } from "@/utils/format";

function MyDonationsContent() {
  const [donations, setDonations] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [error, setError] = useState("");

  const load = useCallback(async (page) => {
    try {
      const result = await donationService.mine({ page, limit: 20 });
      setDonations(result.donations);
      setPagination(result.pagination);
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  useEffect(() => { load(1); }, [load]);

  async function download(donation) {
    try {
      const pdf = await donationService.downloadReceipt(donation.id);
      const url = URL.createObjectURL(pdf);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${donation.receiptNumber}.pdf`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <div className="space-y-6">
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">Your account</p><h1 className="mt-2 text-2xl font-bold">My donations</h1></div>
      {error && <p className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</p>}
      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        {donations.length ? <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]"><tr><th className="p-4">Date</th><th className="p-4">Receipt</th><th className="p-4">Amount</th><th className="p-4">Method</th><th className="p-4">Status</th><th className="p-4">Receipt PDF</th></tr></thead>
          <tbody>{donations.map((donation) => <tr key={donation.id} className="border-t border-[var(--color-border)]">
            <td className="p-4">{formatDate(donation.donationDate)}</td>
            <td className="p-4 font-semibold">{donation.receiptNumber}</td>
            <td className="p-4 font-bold">{formatPaise(donation.amountPaise)}</td>
            <td className="p-4">{donation.paymentMethod}</td>
            <td className="p-4"><Badge variant={donation.paymentStatus === "VERIFIED" ? "success" : donation.paymentStatus === "PENDING" ? "warning" : "default"}>{donation.paymentStatus}</Badge></td>
            <td className="p-4">{donation.paymentStatus === "VERIFIED" ? <Button type="button" size="sm" variant="secondary" onClick={() => download(donation)}>Download PDF</Button> : "Available after verification"}</td>
          </tr>)}</tbody>
        </table></div> : <p className="p-8 text-center text-sm text-[var(--color-muted)]">No donations are linked to your account.</p>}
        {pagination.totalPages > 1 && <div className="flex items-center justify-between border-t border-[var(--color-border)] p-4"><span className="text-sm text-[var(--color-muted)]">{pagination.total} donations</span><div className="flex gap-2"><Button variant="secondary" size="sm" disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>Previous</Button><Button variant="secondary" size="sm" disabled={pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1)}>Next</Button></div></div>}
      </section>
    </div>
  );
}

export default function MyDonationsPage() {
  return <ProtectedRoute><DashboardLayout><MyDonationsContent /></DashboardLayout></ProtectedRoute>;
}
