"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { useAuth } from "@/context/AuthContext";
import { donationService } from "@/services/donationService";

const EMPTY_SETTINGS = { upiId: "", payeeName: "" };

function UpiSettingsContent() {
  const { user } = useAuth();
  const [settings, setSettings] = useState([]);
  const [form, setForm] = useState(EMPTY_SETTINGS);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await donationService.upiSettings();
      setSettings(result.upiSettings);
    } catch (requestError) {
      setError(requestError.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (editingId) await donationService.updateUpiSettings(editingId, form);
      else await donationService.createUpiSettings(form);
      setForm(EMPTY_SETTINGS);
      setEditingId("");
      setMessage(editingId ? "UPI settings updated." : "UPI settings added inactive. Activate them when ready for public use.");
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function edit(item) {
    setEditingId(item.id);
    setForm({ upiId: item.upiId, payeeName: item.payeeName });
    setError("");
    setMessage("");
  }

  async function toggle(item) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (item.isActive) await donationService.deactivateUpiSettings(item.id);
      else await donationService.activateUpiSettings(item.id);
      setMessage(item.isActive ? "UPI settings deactivated." : "UPI settings activated for public donations.");
      await load();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  if (user?.role !== "ADMIN") {
    return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Only administrators can manage UPI settings.</div>;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">Finance settings</p><h1 className="mt-2 text-2xl font-bold">UPI settings</h1></div>
      {message && <p className="rounded-[var(--radius-md)] bg-green-50 p-4 text-sm text-green-700" role="status">{message}</p>}
      {error && <p className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</p>}
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">{editingId ? "Edit UPI settings" : "Add UPI settings"}</h2>
        <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2">
          <Input label="UPI ID" value={form.upiId} onChange={(event) => setForm((value) => ({ ...value, upiId: event.target.value }))} required />
          <Input label="Payee name" value={form.payeeName} onChange={(event) => setForm((value) => ({ ...value, payeeName: event.target.value }))} required />
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={saving}>{saving ? "Saving..." : editingId ? "Save UPI settings" : "Add UPI settings"}</Button>
            {editingId && <Button type="button" variant="secondary" disabled={saving} onClick={() => { setEditingId(""); setForm(EMPTY_SETTINGS); }}>Cancel edit</Button>}
          </div>
        </form>
      </section>
      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">Configured UPI settings</h2>
        <div className="mt-4 grid gap-3">
          {settings.map((item) => (
            <article key={item.id} className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4">
              <div>
                <p className="font-semibold">{item.payeeName}</p>
                <p className="mt-1 text-sm text-[var(--color-muted)]">{item.upiId}</p>
                <p className="mt-1 text-xs font-semibold">{item.isActive ? "Active — shown on the public donation page" : "Inactive"}</p>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="secondary" size="sm" disabled={saving} onClick={() => edit(item)}>Edit</Button>
                <Button type="button" variant={item.isActive ? "secondary" : "primary"} size="sm" disabled={saving} onClick={() => toggle(item)}>
                  {item.isActive ? "Deactivate" : "Activate"}
                </Button>
              </div>
            </article>
          ))}
          {!settings.length && <p className="text-sm text-[var(--color-muted)]">No UPI settings have been configured.</p>}
        </div>
      </section>
    </div>
  );
}

export default function UpiSettingsPage() {
  return <ProtectedRoute><DashboardLayout><UpiSettingsContent /></DashboardLayout></ProtectedRoute>;
}
