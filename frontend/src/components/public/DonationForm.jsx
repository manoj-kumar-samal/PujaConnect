"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { Card } from "@/components/common/Card";
import { useLanguage } from "@/i18n/LanguageContext";
import { donationService } from "@/services/donationService";

export function DonationForm() {
  const { tUi } = useLanguage();
  const [amountRupees, setAmountRupees] = useState("");
  const [donorName, setDonorName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [transactionReference, setTransactionReference] = useState("");
  const [purpose, setPurpose] = useState("SARASWATI_PUJA_2027");
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [bankAccount, setBankAccount] = useState(null);
  const [loadingBank, setLoadingBank] = useState(false);
  const [submitted, setSubmitted] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (paymentMethod !== "BANK_TRANSFER") return;
    let active = true;
    setLoadingBank(true);
    setError("");
    donationService.publicBankAccount()
      .then(({ bankAccount: account }) => {
        if (active) setBankAccount(account);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoadingBank(false);
      });
    return () => { active = false; };
  }, [paymentMethod]);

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
      setError(tUi("Enter a valid transaction reference."));
      return;
    }
    if (paymentMethod === "BANK_TRANSFER" && !bankAccount) {
      setError(tUi("Bank transfer details are currently unavailable."));
      return;
    }

    setSaving(true);
    try {
      const response = await donationService.publicSubmit({
        paymentMethod,
        donorName: donorName.trim(),
        donorPhone: phone.trim(),
        donorEmail: email.trim(),
        amountPaise,
        transactionReference: transactionReference.trim(),
        ...(paymentMethod === "BANK_TRANSFER" ? {
          bankAccountId: bankAccount.id,
          bankAccountUpdatedAt: bankAccount.updatedAt
        } : {}),
        purpose,
        donationDate: new Date().toISOString()
      });
      setSubmitted(response.donation);
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-5">
      {submitted ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--color-success-soft)] bg-[var(--color-surface-soft)] p-5">
          <p className="font-bold">{tUi("Donation submitted as PENDING.")}</p>
          <p className="mt-2 text-sm">{tUi("Reference")}: {submitted.donationNumber}</p>
          <p className="mt-1 text-sm">{tUi("Transaction reference")}: {submitted.transactionReference}</p>
          <p className="mt-2 text-sm">{tUi("The committee will verify the payment before issuing a receipt.")}</p>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="grid gap-4">
          <label className="grid gap-2 text-sm font-medium">
            {tUi("Payment method")}
            <select className="h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3" value={paymentMethod} onChange={(event) => {
              setPaymentMethod(event.target.value);
              setBankAccount(null);
            }}>
              <option value="UPI">{tUi("UPI")}</option>
              <option value="BANK_TRANSFER">{tUi("Bank Transfer")}</option>
            </select>
          </label>
          {paymentMethod === "UPI" ? (
            <Card title={tUi("Pay using UPI Intent")}>
              <div className="text-center">
                <p className="font-bold">{payeeName}</p>
                <p className="mt-1 text-sm">{upiId}</p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">Union Bank of India</p>
                <Button type="button" variant="secondary" size="sm" className="mt-3" onClick={copyUpiId}>
                  {copied ? tUi("Copied") : tUi("Copy UPI ID")}
                </Button>
              </div>
            </Card>
          ) : (
            <Card title={tUi("Bank transfer details")}>
              {loadingBank ? <p>{tUi("Loading bank details...")}</p> : bankAccount ? (
                <dl className="grid gap-2 text-sm">
                  <div><dt className="text-[var(--color-muted)]">{tUi("Account holder")}</dt><dd className="font-semibold">{bankAccount.accountHolderName}</dd></div>
                  <div><dt className="text-[var(--color-muted)]">{tUi("Bank")}</dt><dd className="font-semibold">{bankAccount.bankName}</dd></div>
                  <div><dt className="text-[var(--color-muted)]">{tUi("Account number")}</dt><dd className="font-semibold">{bankAccount.accountNumber}</dd></div>
                  <div><dt className="text-[var(--color-muted)]">{tUi("IFSC")}</dt><dd className="font-semibold">{bankAccount.ifscCode}</dd></div>
                  {bankAccount.branchName && <div><dt className="text-[var(--color-muted)]">{tUi("Branch")}</dt><dd className="font-semibold">{bankAccount.branchName}</dd></div>}
                </dl>
              ) : <p>{tUi("Bank transfer is not available at this time.")}</p>}
              <p className="mt-3 text-xs text-[var(--color-muted)]">{tUi("Submit the transaction reference after transferring. Payment remains pending until committee verification.")}</p>
            </Card>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[501, 1001, 2001, 5001].map((rupees) => (
              <Button key={rupees} type="button" variant={Number(amountRupees) === rupees ? "primary" : "secondary"} onClick={() => setAmountRupees(String(rupees))}>₹{rupees}</Button>
            ))}
          </div>
          <Input label={tUi("Donor name")} id="donor-name" value={donorName} onChange={(event) => setDonorName(event.target.value)} required />
          <Input label={tUi("Phone (optional)")} id="donor-phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
          <Input label={tUi("Email (optional)")} id="donor-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          <Input label={tUi("Donation amount (₹)")} id="donor-amount" type="number" min="1" step="1" value={amountRupees} onChange={(event) => setAmountRupees(event.target.value)} required />
          <Input label={tUi("Transaction reference")} id="transaction-reference" value={transactionReference} onChange={(event) => setTransactionReference(event.target.value)} required />
          <select className="h-11 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3" value={purpose} onChange={(event) => setPurpose(event.target.value)}>
            <option value="GENERAL">{tUi("General")}</option>
            <option value="SARASWATI_PUJA_2027">{tUi("Saraswati Puja 2027")}</option>
            <option value="OTHER">{tUi("Other")}</option>
          </select>
          {paymentMethod === "UPI" && upiLink && (
            <a href={upiLink} className="inline-flex h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary)] px-5 text-sm font-semibold text-white" target="_blank" rel="noreferrer">
              {tUi("Open UPI app")}
            </a>
          )}
          {error && <p className="text-sm font-semibold text-[var(--color-error)]" role="alert">{error}</p>}
          <Button type="submit" disabled={saving || loadingBank || (paymentMethod === "BANK_TRANSFER" && !bankAccount)}>{saving ? tUi("Submitting...") : tUi("Submit donation")}</Button>
        </form>
      )}
    </div>
  );
}
