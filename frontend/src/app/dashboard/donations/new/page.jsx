"use client";

import { useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Textarea } from "@/components/common/Textarea";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { donationService } from "@/services/donationService";
import { useLanguage } from "@/i18n/LanguageContext";

function NewDonationContent() {
  const { tUi } = useLanguage();
  const { user } = useAuth();
  const [form, setForm] = useState({
    donorName: "", donorPhone: "", donorEmail: "", donorAddress: "", amountRupees: "",
    paymentMethod: "CASH", donationDate: new Date().toISOString().slice(0, 10),
    purpose: "GENERAL"
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  if (!["ADMIN", "TREASURER"].includes(user?.role)) {
    return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Only administrators and treasurers can create donations.</div>;
  }
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const rupees = Number(form.amountRupees);
      if (!Number.isFinite(rupees) || rupees <= 0) throw new Error("Enter a valid positive amount");
      const paise = Math.round(rupees * 100);
      if (!Number.isSafeInteger(paise)) throw new Error("Amount is too large");
      await donationService.create({
        donorName: form.donorName,
        donorPhone: form.donorPhone,
        donorEmail: form.donorEmail,
        donorAddress: form.donorAddress,
        amountPaise: paise,
        paymentMethod: form.paymentMethod,
        donationDate: form.donationDate,
        purpose: form.purpose,
        currency: "INR"
      });
      window.location.href = "/dashboard/donations";
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Financial record")}</p><h1 className="mt-2 text-2xl font-bold">{tUi("Record donation")}</h1></div>
      <form onSubmit={submit} className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2">
        <Input id="donorName" label={tUi("Donor name")} value={form.donorName} onChange={set("donorName")} required />
        <Input id="amount" label={tUi("Amount (INR)")} type="number" min="1" step="0.01" value={form.amountRupees} onChange={set("amountRupees")} required />
        <Input id="donorPhone" label={tUi("Phone (optional)")} value={form.donorPhone} onChange={set("donorPhone")} />
        <Input id="donorEmail" label="Email (optional)" type="email" value={form.donorEmail} onChange={set("donorEmail")} />
        <Textarea id="donorAddress" label="Address (optional)" value={form.donorAddress} onChange={set("donorAddress")} className="sm:col-span-2" />
        <Select id="paymentMethod" label={tUi("Payment method")} value={form.paymentMethod} onChange={set("paymentMethod")}><option>{tUi("CASH")}</option><option>{tUi("UPI")}</option><option>{tUi("BANK_TRANSFER")}</option><option>{tUi("ONLINE")}</option></Select>
        <Input id="donationDate" label={tUi("Donation date")} type="date" value={form.donationDate} onChange={set("donationDate")} required />
        <Select id="purpose" label={tUi("Purpose")} value={form.purpose} onChange={set("purpose")}><option value="GENERAL">{tUi("General")}</option><option value="SARASWATI_PUJA_2027">{tUi("Saraswati Puja 2027")}</option><option value="OTHER">{tUi("Other")}</option></Select>
        {error && <p className="sm:col-span-2 rounded-[var(--radius-md)] bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Create donation"}</Button><Button type="button" variant="secondary" onClick={() => window.location.href = "/dashboard/donations"}>{tUi("Cancel")}</Button></div>
      </form>
    </div>
  );
}

export default function NewDonationPage() { return <ProtectedRoute><DashboardLayout><NewDonationContent /></DashboardLayout></ProtectedRoute>; }
