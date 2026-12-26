"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Textarea } from "@/components/common/Textarea";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { memberService } from "@/services/memberService";
import { useLanguage } from "@/i18n/LanguageContext";

function EditMemberContent() {
  const { tUi } = useLanguage();
  const params = useParams();
  const { user } = useAuth();
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!params?.id) return;
    memberService.get(params.id).then((data) => setForm({
      fullName: data.member.fullName || "",
      phone: data.member.phone || "",
      email: data.member.email || "",
      address: data.member.address || "",
      joiningDate: data.member.joiningDate ? data.member.joiningDate.slice(0, 10) : "",
      emergencyContactName: data.member.emergencyContactName || "",
      emergencyContactPhone: data.member.emergencyContactPhone || "",
      profilePhotoUrl: data.member.profilePhotoUrl || ""
    })).catch((requestError) => setError(tUi(requestError.message)));
  }, [params?.id]);

  if (!form) return <div className="p-8 text-[var(--color-muted)]">{error || "Loading member..."}</div>;
  const ownRole = user?.role === "MEMBER";
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = ownRole
        ? { phone: form.phone, email: form.email, address: form.address, profilePhotoUrl: form.profilePhotoUrl }
        : { fullName: form.fullName, phone: form.phone, email: form.email, address: form.address, joiningDate: form.joiningDate, emergencyContactName: form.emergencyContactName, emergencyContactPhone: form.emergencyContactPhone, profilePhotoUrl: form.profilePhotoUrl };
      await memberService.update(params.id, body);
      window.location.href = `/dashboard/members/${params.id}`;
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setSaving(false);
    }
  }

  if (user?.role === "TREASURER") return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Treasurers cannot modify member records.</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold">{tUi("Edit member")}</h1>
      <form onSubmit={submit} className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2">
        {!ownRole && <Input id="fullName" label={tUi("Full name")} value={form.fullName} onChange={set("fullName")} required />}
        <Input id="phone" label={tUi("Phone")} value={form.phone} onChange={set("phone")} required />
        <Input id="email" label={tUi("Email")} type="email" value={form.email} onChange={set("email")} />
        <Textarea id="address" label={tUi("Address")} value={form.address} onChange={set("address")} required className="sm:col-span-2" />
        {!ownRole && <Input id="joiningDate" label={tUi("Joining date")} type="date" value={form.joiningDate} onChange={set("joiningDate")} />}
        {!ownRole && <Input id="emergencyContactName" label={tUi("Emergency contact name")} value={form.emergencyContactName} onChange={set("emergencyContactName")} />}
        {!ownRole && <Input id="emergencyContactPhone" label={tUi("Emergency contact phone")} value={form.emergencyContactPhone} onChange={set("emergencyContactPhone")} />}
        <Input id="profilePhotoUrl" label={tUi("Profile photo URL")} type="url" value={form.profilePhotoUrl} onChange={set("profilePhotoUrl")} />
        {error && <p className="sm:col-span-2 rounded-[var(--radius-md)] bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save changes"}</Button><Button type="button" variant="secondary" onClick={() => window.location.href = `/dashboard/members/${params.id}`}>{tUi("Cancel")}</Button></div>
      </form>
    </div>
  );
}

export default function EditMemberPage() { return <ProtectedRoute><DashboardLayout><EditMemberContent /></DashboardLayout></ProtectedRoute>; }
