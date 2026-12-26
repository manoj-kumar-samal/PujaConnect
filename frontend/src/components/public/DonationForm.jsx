"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { useLanguage } from "@/i18n/LanguageContext";

export function DonationForm() {
  const { language, tUi } = useLanguage();
  const [amountRupees, setAmountRupees] = useState("");
  const [donorName, setDonorName] = useState("");
  const [phone, setPhone] = useState("");
  const [transactionReference, setTransactionReference] = useState("");
  const [purpose, setPurpose] = useState("SARASWATI_PUJA_2027");
  const [submitted, setSubmitted] = useState(null);
  const [error, setError] = useState("");
  const [qrMissing, setQrMissing] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/images/committee-upi-qr.png", { method: "HEAD", cache: "no-store" })
      .then((response) => {
        if (!response.ok) setQrMissing(true);
      })
      .catch(() => setQrMissing(true));
  }, []);

  const upiId = "7205086229-2@ibl";
  const payeeName = "MANOJ KUMAR SAHOO";
  const amountNumber = Number(amountRupees);
  const referenceHint = `PUJA-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8).toUpperCase() : Date.now().toString(36).toUpperCase()}`;
  const upiLink = Number.isFinite(amountNumber) && amountNumber > 0
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payeeName)}&am=${amountNumber.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`PujaConnect donation ${referenceHint}`)}`
    : null;

  async function copyUpiId() {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(tUi("Unable to copy UPI ID."));
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitted(null);
    const rupees = Number(amountRupees);
    const amountPaise = Math.round(rupees * 100);
    if (!donorName.trim() || !Number.isSafeInteger(amountPaise) || amountPaise < 100) {
      setError(tUi("Enter a donor name and an amount of at least ₹1."));
      return;
    }
    if (!/^[A-Za-z0-9._-]{6,100}$/.test(transactionReference.trim())) {
      setError(tUi("Enter a valid UPI transaction reference."));
      return;
    }

    try {
      const csrfCookie = document.cookie.split("; ").find((item) => item.startsWith("pujaconnect_csrf="));
      const csrfToken = csrfCookie ? decodeURIComponent(csrfCookie.split("=")[1]) : "";
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1"}/donations/public/upi`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({
          donorName: donorName.trim(),
          donorPhone: phone.trim(),
          amountPaise,
          transactionReference: transactionReference.trim(),
          purpose,
          donationDate: new Date().toISOString()
        })
      });
      const payload = await response.json().catch(() => ({ success: false, message: "Invalid server response" }));
      if (!response.ok) throw new Error(payload.message || "Unable to submit donation");
      setSubmitted(payload.data.donation);
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }

  return (
    <div className="grid gap-5">
      <Card title={tUi("Treasurer-authorized UPI QR")}>
        <div className="flex flex-col items-center">
          {!qrMissing ? (
            <img
              src="/images/committee-upi-qr.png"
              alt={tUi("Bajaranga Puja Committee UPI QR code")}
              className="h-52 w-52 rounded-[var(--radius-md)] border border-[var(--color-border)] object-contain p-2"
              onError={() => setQrMissing(true)}
            />
          ) : (
            <div className="flex h-52 w-52 items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--color-border)] p-4 text-center text-sm text-[var(--color-muted)]">
              {tUi("QR image is not configured. Place the authorized committee QR image at frontend/public/images/committee-upi-qr.png.")}
            </div>
          )}
          <p className="mt-3 font-bold">{payeeName}</p>
          <p className="mt-1 text-sm">{upiId}</p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">Union Bank of India</p>
          <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={copyUpiId}>
            {copied ? (tUi("Copied")) : (tUi("Copy UPI ID"))}
          </Button>
        </div>
      </Card>

      <div className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-soft)] p-4 text-sm leading-6">
        {tUi("Scan the QR with any UPI application, confirm the amount, complete the payment, and return to submit the UPI transaction reference. Submission alone does not mean the payment is verified.")}
      </div>

      {submitted ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--color-success-soft)] bg-[var(--color-surface-soft)] p-5">
          <p className="font-bold">{tUi("Donation submitted as PENDING.")}</p>
          <p className="mt-2 text-sm">{tUi("Reference")}: {submitted.donationNumber}</p>
          <p className="mt-1 text-sm">{tUi("UPI transaction reference")}: {submitted.transactionReference}</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="grid gap-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[501, 1001, 2001, 5001].map((rupees) => (
              <Button key={rupees} type="button" variant={Number(amountRupees) === rupees ? "primary" : "secondary"} onClick={() => setAmountRupees(String(rupees))}>₹{rupees}</Button>
            ))}
          </div>
          <Input label={tUi("Donor name")} id="donor-name" value={donorName} onChange={(event) => setDonorName(event.target.value)} required />
          <Input label={tUi("Phone (optional)")} id="donor-phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
          <Input label={tUi("Donation amount (₹)")} id="donor-amount" type="number" min="1" step="1" value={amountRupees} onChange={(event) => setAmountRupees(event.target.value)} required />
          <Input label={tUi("UPI transaction reference")} id="transaction-reference" value={transactionReference} onChange={(event) => setTransactionReference(event.target.value)} required />
          <select className="h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3" value={purpose} onChange={(event) => setPurpose(event.target.value)}>
            <option value="GENERAL">{tUi("General")}</option>
            <option value="SARASWATI_PUJA_2027">{tUi("Saraswati Puja 2027")}</option>
            <option value="OTHER">{tUi("Other")}</option>
          </select>
          {upiLink && (
            <a href={upiLink} className="inline-flex h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary)] px-5 text-sm font-semibold text-white" target="_blank" rel="noreferrer">
              {tUi("Open UPI app")}
            </a>
          )}
          {error && <p className="text-sm font-semibold text-[var(--color-error)]" role="alert">{error}</p>}
          <Button type="submit">{tUi("Submit UPI donation")}</Button>
        </form>
      )}
    </div>
  );
}
