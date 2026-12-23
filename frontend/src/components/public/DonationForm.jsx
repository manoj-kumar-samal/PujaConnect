"use client";

import { useState } from "react";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { Badge } from "@/components/common/Badge";

export function DonationForm() {
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const amount = Number(form.get("amount"));
    if (!name || !amount || amount < 1) {
      setError("Please enter a donor name and a valid amount.");
      return;
    }
    setError("");
    setSubmitted(true);
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Badge variant="warning">Frontend preview only</Badge>
      {submitted ? (
        <div className="mt-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-soft)] p-5">
          <p className="font-bold">Details captured for interface preview.</p>
          <p className="mt-2 text-sm text-[var(--color-muted)]">No payment was processed and no donation is claimed successful.</p>
        </div>
      ) : (
        <div className="mt-5 grid gap-4">
          <Input label="Donor name" id="donor-name" name="name" placeholder="Enter name" />
          <Input label="Amount (₹)" id="donor-amount" name="amount" type="number" min="1" placeholder="Enter amount" />
          <Input label="Phone or email (optional)" id="donor-contact" name="contact" placeholder="Optional contact" />
          {error && <p className="text-sm font-semibold text-[var(--color-error)]" role="alert">{error}</p>}
          <Button type="submit">Continue — preview only</Button>
        </div>
      )}
      <p className="mt-5 text-xs leading-5 text-[var(--color-muted)]">
        Privacy notice: demo submission is local to this interface and is not transmitted to a payment provider or saved to a financial system.
      </p>
    </form>
  );
}
