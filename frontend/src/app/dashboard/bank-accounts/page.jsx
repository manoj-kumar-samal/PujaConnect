"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { useAuth } from "@/context/AuthContext";
import { donationService } from "@/services/donationService";

const EMPTY_ACCOUNT = { accountHolderName: "", bankName: "", accountNumber: "", ifscCode: "", branchName: "" };

function BankAccountsContent() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [form, setForm] = useState(EMPTY_ACCOUNT);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await donationService.bankAccounts();
      setAccounts(result.bankAccounts);
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function create(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (editingId) await donationService.updateBankAccount(editingId, form);
      else await donationService.createBankAccount(form);
      setForm(EMPTY_ACCOUNT);
      setEditingId("");
      setMessage(editingId ? "Bank account updated." : "Bank account added inactive. Activate it when ready for public display.");
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function edit(account) {
    setEditingId(account.id);
    setForm({
      accountHolderName: account.accountHolderName,
      bankName: account.bankName,
      accountNumber: account.accountNumber,
      ifscCode: account.ifscCode,
      branchName: account.branchName || ""
    });
    setError("");
    setMessage("");
  }

  async function toggle(account) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (account.isActive) await donationService.deactivateBankAccount(account.id);
      else await donationService.activateBankAccount(account.id);
      setMessage(account.isActive ? "Bank account deactivated." : "Bank account activated for public display.");
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  if (user?.role !== "ADMIN") {
    return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Only administrators can manage committee bank details.</div>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">Finance settings</p><h1 className="mt-2 text-2xl font-bold">Committee bank accounts</h1></div>
      {message && <p className="rounded-[var(--radius-md)] bg-green-50 p-4 text-sm text-green-700" role="status">{message}</p>}
      {error && <p className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</p>}
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">{editingId ? "Edit bank account" : "Add bank account"}</h2>
        <form onSubmit={create} className="mt-4 grid gap-4 sm:grid-cols-2">
          <Input label="Account holder" value={form.accountHolderName} onChange={(event) => setForm((value) => ({ ...value, accountHolderName: event.target.value }))} required />
          <Input label="Bank name" value={form.bankName} onChange={(event) => setForm((value) => ({ ...value, bankName: event.target.value }))} required />
          <Input label="Account number" value={form.accountNumber} onChange={(event) => setForm((value) => ({ ...value, accountNumber: event.target.value }))} required />
          <Input label="IFSC" value={form.ifscCode} onChange={(event) => setForm((value) => ({ ...value, ifscCode: event.target.value.toUpperCase() }))} required />
          <Input label="Branch (optional)" value={form.branchName} onChange={(event) => setForm((value) => ({ ...value, branchName: event.target.value }))} />
          <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : editingId ? "Save bank account" : "Add bank account"}</Button>{editingId && <Button type="button" variant="secondary" disabled={saving} onClick={() => { setEditingId(""); setForm(EMPTY_ACCOUNT); }}>{ "Cancel edit" }</Button>}</div>
        </form>
      </section>
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">Configured accounts</h2>
        <div className="mt-4 grid gap-3">
          {accounts.map((account) => (
            <article key={account.id} className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4">
              <div>
                <p className="font-semibold">{account.accountHolderName} · {account.bankName}</p>
                <p className="mt-1 text-sm text-[var(--color-muted)]">Account {account.accountNumber} · IFSC {account.ifscCode}{account.branchName ? ` · ${account.branchName}` : ""}</p>
                <p className="mt-1 text-xs font-semibold">{account.isActive ? "Active — shown publicly" : "Inactive"}</p>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" size="sm" disabled={saving} onClick={() => edit(account)}>Edit</Button>
                <Button type="button" variant={account.isActive ? "secondary" : "primary"} size="sm" disabled={saving} onClick={() => toggle(account)}>
                  {account.isActive ? "Deactivate" : "Activate"}
                </Button>
              </div>
            </article>
          ))}
          {!accounts.length && <p className="text-sm text-[var(--color-muted)]">No bank accounts have been configured.</p>}
        </div>
      </section>
    </div>
  );
}

export default function BankAccountsPage() {
  return <ProtectedRoute><DashboardLayout><BankAccountsContent /></DashboardLayout></ProtectedRoute>;
}
