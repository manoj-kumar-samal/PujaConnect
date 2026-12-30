"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { donationService } from "@/services/donationService";
import { formatDate, formatPaise } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function ReceiptContent() {
  const { tUi } = useLanguage();
  const params = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!params?.id) return;
    donationService.receipt(params.id).then(setData).catch((requestError) => setError(tUi(requestError.message)));
  }, [params?.id]);
  if (error) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>;
  if (!data) return <div className="p-8 text-[var(--color-muted)]">Loading receipt...</div>;
  const receipt = data.receipt;
  async function downloadPdf() {
    try {
      const pdf = await donationService.downloadReceipt(params.id);
      const url = URL.createObjectURL(pdf);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${receipt.receiptNumber}.pdf`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }
  return (
    <div>
      <div className="mb-4 flex justify-end gap-3 print:hidden">{data.confirmed && <Button variant="secondary" onClick={downloadPdf}>{tUi("Download PDF")}</Button>}<Button disabled={!data.confirmed} onClick={() => window.print()}>{tUi("Print receipt")}</Button></div>
      <article className="mx-auto max-w-2xl rounded-[var(--radius-lg)] border-2 border-[var(--color-border)] bg-white p-8 text-black">
        <header className="text-center"><h1 className="text-2xl font-bold">{tUi("Bajaranga Puja Committee")}</h1><p className="mt-1 text-sm">Palapatana, Srirampur, Odisha</p><p className={`mt-4 inline-block rounded px-3 py-1 text-sm font-bold ${data.confirmed ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-800"}`}>{data.confirmed ? "CONFIRMED RECEIPT" : `PENDING — ${receipt.status}`}</p></header>
        <dl className="mt-8 grid gap-4 border-y border-gray-300 py-6 sm:grid-cols-2">
          <div><dt className="text-xs text-gray-500">{tUi("Receipt number")}</dt><dd className="mt-1 font-bold">{receipt.receiptNumber}</dd></div>
          <div><dt className="text-xs text-gray-500">{tUi("Donation number")}</dt><dd className="mt-1 font-bold">{receipt.donationNumber}</dd></div>
          <div><dt className="text-xs text-gray-500">{tUi("Donor name")}</dt><dd className="mt-1 font-bold">{receipt.donorName}</dd></div>
          <div><dt className="text-xs text-gray-500">{tUi("Amount")}</dt><dd className="mt-1 font-bold">{formatPaise(receipt.amountPaise)} {tUi("INR")}</dd></div>
          <div><dt className="text-xs text-gray-500">{tUi("Payment method")}</dt><dd className="mt-1 font-bold">{receipt.paymentMethod}</dd></div>
          <div><dt className="text-xs text-gray-500">{tUi("Donation date")}</dt><dd className="mt-1 font-bold">{formatDate(receipt.donationDate)}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-gray-500">{tUi("Purpose")}</dt><dd className="mt-1 font-bold">{receipt.purpose}</dd></div>
        </dl>
        {!data.confirmed && <p className="mt-6 text-sm font-semibold text-amber-800">This is not a confirmed receipt. Payment remains pending verification.</p>}
        <div className="mt-16 flex justify-end"><div className="w-56 border-t border-gray-500 pt-2 text-center text-sm">{tUi("Authorized committee signature")}</div></div>
      </article>
    </div>
  );
}

export default function DonationReceiptPage() { return <ProtectedRoute><DashboardLayout><ReceiptContent /></DashboardLayout></ProtectedRoute>; }
