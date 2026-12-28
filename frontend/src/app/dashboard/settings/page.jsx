"use client";

import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { useAuth } from "@/context/AuthContext";
import { apiMediaUrl } from "@/services/apiClient";
import { changePassword, updateMyEmail, resendEmailVerification } from "@/services/authService";
import { Input } from "@/components/common/Input";
import { Button } from "@/components/common/Button";
import { isValidPassword } from "@/utils/authValidation";

function SettingsContent() {
  const { user, saveProfile, saveProfilePhoto, clearProfilePhoto } = useAuth();
  const [profile, setProfile] = useState({ fullName: "", phone: "" });
  const [photoFile, setPhotoFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [password, setPassword] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [email, setEmail] = useState("");

  useEffect(() => {
    if (user) {
      setProfile({ fullName: user.fullName || "", phone: user.phone || "" });
      setEmail(user.email || "");
    }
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

  async function saveEmail(event) {
    event.preventDefault();
    setSaving(true); setError(""); setMessage("");
    try {
      const result = await updateMyEmail(email);
      setMessage(result.developmentVerificationToken
        ? `Verification link token (development): ${result.developmentVerificationToken}`
        : "Verification email requested.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function resendEmail() {
    setSaving(true); setError(""); setMessage("");
    try {
      const result = await resendEmailVerification();
      setMessage(result.developmentVerificationToken
        ? `Verification link token (development): ${result.developmentVerificationToken}`
        : "Verification email requested.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    setError(""); setMessage("");
    if (password.newPassword !== password.confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    if (!isValidPassword(password.newPassword)) {
      setError("Use at least 8 characters.");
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
    ? apiMediaUrl(user.profilePhotoUrl)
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
          <div className="sm:col-span-2"><Button type="submit" disabled={saving}>Save profile</Button></div>
        </form>
      </section>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">Email verification</h2>
        <form onSubmit={saveEmail} className="mt-4 grid gap-4">
          <Input label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <p className="text-xs text-[var(--color-muted)]">
            Status: {user?.emailStatus || "NOT_PROVIDED"} {user?.emailVerified ? "(verified)" : ""}
          </p>
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={saving}>Save email</Button>
            {email && !user?.emailVerified && <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={resendEmail}>Resend verification</Button>}
          </div>
        </form>
      </section>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">Change password</h2>
        <form onSubmit={savePassword} className="mt-4 grid gap-4">
          <Input label="Current password" type="password" value={password.currentPassword} onChange={(event) => setPassword((current) => ({ ...current, currentPassword: event.target.value }))} required />
          <Input label="New password" type="password" value={password.newPassword} onChange={(event) => setPassword((current) => ({ ...current, newPassword: event.target.value }))} minLength={8} maxLength={128} required />
          <Input label="Confirm new password" type="password" value={password.confirmPassword} onChange={(event) => setPassword((current) => ({ ...current, confirmPassword: event.target.value }))} required />
          <p className="text-xs text-[var(--color-muted)]">Use at least 8 characters.</p>
          <div><Button type="submit" disabled={saving}>Change password</Button></div>
        </form>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return <ProtectedRoute><DashboardLayout><SettingsContent /></DashboardLayout></ProtectedRoute>;
}
