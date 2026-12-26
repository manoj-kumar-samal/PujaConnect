"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/context/AuthContext";
import { changePassword } from "@/services/authService";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";

function SettingsContent() {
  const { user, saveProfile, saveProfilePhoto, clearProfilePhoto } = useAuth();
  const [profile, setProfile] = useState({ fullName: "", phone: "" });
  const [photoFile, setPhotoFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [password, setPassword] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) setProfile({ fullName: user.fullName || "", phone: user.phone || "" });
  }, [user]);

  function selectPhoto(event) {
    const file = event.target.files?.[0] || null;
    setPhotoFile(file);
    setPreview(file ? URL.createObjectURL(file) : "");
  }

  async function saveProfileDetails(event) {
    event.preventDefault();
    setSaving(true); setError(""); setMessage("");
    try {
      await saveProfile({ fullName: profile.fullName, phone: profile.phone || null });
      setMessage("Profile updated successfully.");
    } catch (requestError) {
      setError(requestError.message);
    } finally { setSaving(false); }
  }

  async function savePhoto(event) {
    event.preventDefault();
    if (!photoFile) return;
    setSaving(true); setError(""); setMessage("");
    try {
      await saveProfilePhoto(photoFile);
      setPhotoFile(null); setPreview("");
      setMessage("Profile photo updated successfully.");
    } catch (requestError) { setError(requestError.message); } finally { setSaving(false); }
  }

  async function removePhoto() {
    setSaving(true); setError(""); setMessage("");
    try {
      await clearProfilePhoto();
      setPreview("");
      setMessage("Profile photo removed.");
    } catch (requestError) { setError(requestError.message); } finally { setSaving(false); }
  }

  async function savePassword(event) {
    event.preventDefault();
    setError(""); setMessage("");
    if (password.newPassword !== password.confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    setSaving(true);
    try {
      await changePassword(password.currentPassword, password.newPassword, password.confirmPassword);
      setPassword({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setMessage("Password changed. Please sign in again.");
    } catch (requestError) { setError(requestError.message); } finally { setSaving(false); }
  }

  const photoUrl = preview || (user?.profilePhotoUrl
    ? (user.profilePhotoUrl.startsWith("/") ? `${process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/v1$/, "") || "http://localhost:5000"}${user.profilePhotoUrl}` : user.profilePhotoUrl)
    : "");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">Account</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Settings</h1>
      </div>
      {message && <p className="rounded-[var(--radius-md)] bg-green-50 p-4 text-sm text-green-700" role="status">{message}</p>}
      {error && <p className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</p>}

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">Profile photo</h2>
        <div className="mt-4 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
          {photoUrl
            ? <img src={photoUrl} alt="Profile preview" className="h-24 w-24 rounded-full object-cover" />
            : <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[var(--color-primary-light)] text-2xl font-bold text-[var(--color-primary-dark)]">{user?.fullName?.charAt(0)?.toUpperCase() || "U"}</div>}
          <div className="grid gap-3">
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={selectPhoto} className="text-sm" />
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={!photoFile || saving} onClick={savePhoto}>Save photo</Button>
              {user?.profilePhotoUrl && <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={removePhoto}>Remove photo</Button>}
            </div>
            <p className="text-xs text-[var(--color-muted)]">JPEG, PNG or WebP. Maximum 5 MB.</p>
          </div>
        </div>
      </section>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">Profile details</h2>
        <form onSubmit={saveProfileDetails} className="mt-4 grid gap-4 sm:grid-cols-2">
          <Input label="Full name" value={profile.fullName} onChange={(event) => setProfile((current) => ({ ...current, fullName: event.target.value }))} required />
          <Input label="Phone" value={profile.phone} onChange={(event) => setProfile((current) => ({ ...current, phone: event.target.value }))} />
          <div className="sm:col-span-2"><Input label="Email" value={user?.email || ""} readOnly /></div>
          <div className="sm:col-span-2"><Button type="submit" disabled={saving}>Save profile</Button></div>
        </form>
      </section>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">Change password</h2>
        <form onSubmit={savePassword} className="mt-4 grid gap-4">
          <Input label="Current password" type="password" value={password.currentPassword} onChange={(event) => setPassword((current) => ({ ...current, currentPassword: event.target.value }))} required />
          <Input label="New password" type="password" value={password.newPassword} onChange={(event) => setPassword((current) => ({ ...current, newPassword: event.target.value }))} required />
          <Input label="Confirm new password" type="password" value={password.confirmPassword} onChange={(event) => setPassword((current) => ({ ...current, confirmPassword: event.target.value }))} required />
          <p className="text-xs text-[var(--color-muted)]">Use 12 or more characters with uppercase, lowercase, number and symbol.</p>
          <div><Button type="submit" disabled={saving}>Change password</Button></div>
        </form>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return <ProtectedRoute><DashboardLayout><SettingsContent /></DashboardLayout></ProtectedRoute>;
}
