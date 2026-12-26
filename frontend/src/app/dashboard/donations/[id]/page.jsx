"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { donationService } from "@/services/donationService";
import { formatDate, formatPaise } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function DonationDetailsContent() {
  const { t, tUi } = useLanguage();
  const params = useParams();
  const { user } = useAuth();
  const [donation, setDonation] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!params?.id) return;
    donationService.get(params.id).then((data) => setDonation(data.donation)).catch((requestError) => setError(tUi(requestError.message)));
    donationService.history(params.id).then((data) => setHistory(data.history)).catch(() => setHistory([]));
  }, [params?.id]);

  async function verify() {
    if (!window.confirm(t("dashboard.confirmations.verifyDonation"))) return;
    try { const data = await donationService.verify(params.id); setDonation(data.donation); } catch (requestError) { setError(tUi(requestError.message)); }
  }

  async function reject() {
    const reason = window.prompt(t("dashboard.confirmations.rejectDonation"));
    if (!reason) return;
    try { const data = await donationService.reject(params.id, reason); setDonation(data.donation); } catch (requestError) { setError(tUi(requestError.message)); }
  }

  async function remove() {
    if (!window.confirm(tUi("Delete this donation?"))) return;
    try {
      await donationService.remove(params.id);
      window.location.href = "/dashboard/donations";
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }

  if (error) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>;
  if (!donation) return <div className="p-8 text-[var(--color-muted)]">{tUi("Loading donation...")}</div>;
  const authorized = ["ADMIN", "TREASURER"].includes(user?.role);
  const canManage = user?.role === "ADMIN" || user?.role === "TREASURER";
  if (!authorized) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Financial records are restricted.</div>;
  const statusVariant = donation.paymentStatus === "VERIFIED" ? "success" : donation.paymentStatus === "PENDING" ? "warning" : donation.paymentStatus === "REJECTED" ? "error" : "default";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Donation record")}</p><h1 className="mt-2 text-2xl font-bold">{donation.donorName}</h1><p className="mt-1 text-sm text-[var(--color-muted)]">{donation.donationNumber} · {donation.receiptNumber}</p></div>
        <div className="flex gap-3"><Button variant="secondary" onClick={() => window.location.href = `/dashboard/donations/${params.id}/receipt`}>{tUi("View receipt")}</Button>{canManage && <Button variant="secondary" onClick={remove}>{tUi("Delete")}</Button>}</div>
      </div>
      <section className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2 lg:grid-cols-3">
        <div><p className="text-xs text-[var(--color-muted)]">{tUi("Amount")}</p><p className="mt-1 text-xl font-bold">{formatPaise(donation.amountPaise)}</p></div>
        <div><p className="text-xs text-[var(--color-muted)]">{tUi("Payment status")}</p><div className="mt-1"><Badge variant={statusVariant}>{tUi(donation.paymentStatus)}</Badge></div></div>
        <div><p className="text-xs text-[var(--color-muted)]">{tUi("Payment method")}</p><p className="mt-1 font-semibold">{tUi(donation.paymentMethod)}</p></div>
        <div><p className="text-xs text-[var(--color-muted)]">{tUi("Donation date")}</p><p className="mt-1 font-semibold">{formatDate(donation.donationDate)}</p></div>
        <div><p className="text-xs text-[var(--color-muted)]">{tUi("Purpose")}</p><p className="mt-1 font-semibold">{donation.purpose}</p></div>
        {donation.transactionReference && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Transaction reference")}</p><p className="mt-1 font-semibold break-all">{donation.transactionReference}</p></div>}
        {donation.donorPhone && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Phone")}</p><p className="mt-1 font-semibold">{donation.donorPhone}</p></div>}
        {donation.donorEmail && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Email")}</p><p className="mt-1 font-semibold">{donation.donorEmail}</p></div>}
        {donation.donorAddress && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Address")}</p><p className="mt-1 font-semibold">{donation.donorAddress}</p></div>}
        {donation.verifiedAt && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Verified at")}</p><p className="mt-1 font-semibold">{formatDate(donation.verifiedAt)}</p></div>}
        {donation.rejectionReason && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Rejection reason")}</p><p className="mt-1 font-semibold">{donation.rejectionReason}</p></div>}
      </section>
      {canManage && donation.paymentStatus === "PENDING" && <section className="flex flex-wrap gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"><Button onClick={verify}>{tUi("Verify donation")}</Button><Button variant="secondary" onClick={reject}>{tUi("Reject donation")}</Button></section>}
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"><h2 className="font-bold">{tUi("Audit history")}</h2>{history.length ? <div className="mt-4 grid gap-3">{history.map((item) => <div key={item._id} className="border-b border-[var(--color-border)] pb-3 text-sm last:border-0">      <p className="font-semibold">{tUi(item.action.replaceAll("_", " "))}</p><p className="mt-1 text-xs text-[var(--color-muted)]">{formatDate(item.createdAt)} · {item.actorId?.fullName || tUi("System")}</p></div>)}</div> : <p className="mt-4 text-sm text-[var(--color-muted)]">{tUi("No audit history recorded.")}</p>}</section>
    </div>
  );
}

export default function DonationDetailsPage() { return <ProtectedRoute><DashboardLayout><DonationDetailsContent /></DashboardLayout></ProtectedRoute>; }
