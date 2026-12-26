"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Button } from "@/components/common/Button";
import { Badge } from "@/components/common/Badge";
import { listAccounts, listAuditLogs, updateAccount } from "@/services/authService";
import { formatDate } from "@/utils/format";
import { getRoleOptions } from "@/utils/accountRoles";
import { useLanguage } from "@/i18n/LanguageContext";

function UserManagementContent() {
  const { t, tUi } = useLanguage();
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingId, setSavingId] = useState("");
  const [success, setSuccess] = useState("");
  const [pendingRoles, setPendingRoles] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [accounts, auditLogs] = await Promise.all([listAccounts(search), listAuditLogs()]);
      setUsers(accounts);
      setPendingRoles((current) => {
        const next = {};
        accounts.forEach((account) => {
          next[account.id] = account.role;
        });
        return next;
      });
      setLogs(auditLogs);
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  function selectRole(userId, selectedRole) {
    setPendingRoles((current) => ({ ...current, [userId]: selectedRole }));
  }

  async function saveRole(user) {
    const selectedRole = pendingRoles[user.id];
    if (!selectedRole || selectedRole === user.role) return;
    const loginUserId = user.id;
    if (!loginUserId) {
      setError("This user account is missing its login User ID.");
      return;
    }
    if (!window.confirm(t("dashboard.confirmations.changeRole", { fullName: user.fullName, from: user.role, to: selectedRole }))) return;
    setSavingId(user.id);
    setError("");
    setSuccess("");
    try {
      const updated = await updateAccount(loginUserId, { role: selectedRole });
      setUsers((current) => current.map((item) => item.id === updated.id ? updated : item));
      setPendingRoles((current) => ({ ...current, [updated.id]: updated.role }));
      setSuccess(`${user.fullName}'s role changed to ${updated.role}.`);
      await load();
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setSavingId("");
    }
  }

  async function changeStatus(user) {
    const accountStatus = user.accountStatus === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    if (!window.confirm(t("dashboard.confirmations.changeAccountStatus", { action: tUi(accountStatus === "ACTIVE" ? "Activate" : "Deactivate"), fullName: user.fullName }))) return;
    setSavingId(user.id);
    setError("");
    try {
      const updated = await updateAccount(user.id, { accountStatus });
      setUsers((current) => current.map((item) => item.id === updated.id ? updated : item));
      await load();
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setSavingId("");
    }
  }

  const roleHistory = logs.filter((log) => log.action === "USER_ACCOUNT_UPDATED" && log.details?.changes?.role);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Administration")}</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{tUi("User Management")}</h1>
        <p className="mt-2 text-sm text-[var(--color-muted)]">Manage account roles and activation status.</p>
      </div>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <Input label="Search users" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or email" />
      </section>

      {error && <p className="rounded-[var(--radius-md)] bg-red-50 p-4 text-sm text-red-700" role="alert">{error}</p>}
      {success && <p className="rounded-[var(--radius-md)] bg-green-50 p-4 text-sm text-green-700" role="status">{success}</p>}

      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        {loading ? (
          <p className="p-8 text-center text-[var(--color-muted)]">{tUi("Loading users...")}</p>
        ) : users.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]">
                <tr>
                  <th className="p-4">{tUi("User")}</th>
                  <th className="p-4">{tUi("Phone")}</th>
                  <th className="p-4">{tUi("Role")}</th>
                  <th className="p-4">{tUi("Status")}</th>
                  <th className="p-4">{tUi("Created")}</th>
                  <th className="p-4">{tUi("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-t border-[var(--color-border)]">
                    <td className="p-4">
                      <p className="font-semibold">{user.fullName}</p>
                      <p className="mt-1 text-xs text-[var(--color-muted)]">{user.email}</p>
                    </td>
                    <td className="p-4">{user.phone || "-"}</td>
                    <td className="p-4">
                      {user.role === "ADMIN" ? (
                        <Badge variant="success">{tUi("ADMIN")}</Badge>
                      ) : (
                        <Select aria-label={`Role for ${user.fullName}`} value={pendingRoles[user.id] || user.role} disabled={savingId === user.id} onChange={(event) => selectRole(user.id, event.target.value)}>
                          {getRoleOptions(user.role).map((role) => <option key={role} value={role}>{role}</option>)}
                        </Select>
                      )}
                    </td>
                    <td className="p-4"><Badge variant={user.accountStatus === "ACTIVE" ? "success" : "default"}>{user.accountStatus}</Badge></td>
                    <td className="p-4">{formatDate(user.createdAt)}</td>
                    <td className="p-4">
                      <div className="flex flex-wrap gap-2">
                        {user.role !== "ADMIN" && <Button size="sm" disabled={savingId === user.id || (pendingRoles[user.id] || user.role) === user.role} onClick={() => saveRole(user)}>Save role</Button>}
                        <Button size="sm" variant="secondary" disabled={savingId === user.id || user.role === "ADMIN"} onClick={() => changeStatus(user)}>
                          {user.accountStatus === "ACTIVE" ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-8 text-center text-[var(--color-muted)]">{tUi("No users found.")}</p>
        )}
      </section>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <h2 className="font-bold">{tUi("Role change history")}</h2>
        {roleHistory.length ? (
          <div className="mt-4 grid gap-3">
            {roleHistory.map((log) => (
              <div key={log._id} className="border-b border-[var(--color-border)] pb-3 text-sm last:border-0">
                <p className="font-semibold">{log.targetId?.fullName || "User"}: {log.details.before?.role || "Unknown"} → {log.details.after?.role || log.details.changes?.role}</p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">{formatDate(log.createdAt)} · {log.actorId?.fullName || "Administrator"}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-[var(--color-muted)]">No role changes recorded.</p>
        )}
      </section>
    </div>
  );
}

export default function UserManagementPage() {
  return (
    <ProtectedRoute roles={["ADMIN"]}>
      <DashboardLayout>
        <UserManagementContent />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
