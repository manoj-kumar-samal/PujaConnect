"use client";

import { useCallback, useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Badge } from "@/components/common/Badge";
import { useAuth } from "@/context/AuthContext";
import { memberService } from "@/services/memberService";
import { formatDate } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function MembersContent() {
  const { user } = useAuth();
  const { t, language, tUi } = useLanguage();
  const [members, setMembers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("-createdAt");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (page = pagination.page) => {
    setLoading(true);
    setError("");
    try {
      const data = await memberService.list({ page, limit: 20, search, status, sort });
      setMembers(data.members);
      setPagination(data.pagination);
    } catch (requestError) {
      setError(tUi(requestError.message));
    } finally {
      setLoading(false);
    }
  }, [search, status, sort, pagination.page]);

  useEffect(() => { load(1); }, [load]);

  const canManage = user?.role === "ADMIN" || user?.role === "SECRETARY";
  const statusVariant = (value) => value === "ACTIVE" ? "success" : value === "INACTIVE" ? "warning" : "default";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Committee directory")}</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{user?.role === "MEMBER" ? (tUi("My member profile")) : t("dashboard.nav.members")}</h1>
        </div>
        {canManage && <Button onClick={() => window.location.href = "/dashboard/members/new"}>{t("dashboard.actions.addMember")}</Button>}
      </div>

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
        <div className="grid gap-4 md:grid-cols-3">
          <Input label={tUi("Search")} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, number or phone" />
          <Select label={tUi("Status")} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">{tUi("All statuses")}</option><option value="ACTIVE">{tUi("Active")}</option><option value="INACTIVE">{tUi("Inactive")}</option><option value="ARCHIVED">{tUi("Archived")}</option>
          </Select>
          <Select label="Sort" value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="-createdAt">{tUi("Newest")}</option><option value="createdAt">{tUi("Oldest")}</option><option value="fullName">{tUi("Name A-Z")}</option><option value="-fullName">{tUi("Name Z-A")}</option><option value="joiningDate">{tUi("Joining date")}</option>
          </Select>
        </div>
      </section>

      {error && <div className="rounded-[var(--radius-md)] border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        {loading ? (
          <div className="p-8 text-center text-sm text-[var(--color-muted)]">{t("dashboard.states.loadingMember")}</div>
        ) : members.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[var(--color-surface-soft)] text-xs text-[var(--color-muted)]">
                <tr><th className="p-4">{tUi("Member")}</th><th className="p-4">{tUi("Membership no.")}</th><th className="p-4">{tUi("Phone")}</th><th className="p-4">{tUi("Role")}</th><th className="p-4">{tUi("Status")}</th><th className="p-4">{tUi("Joined")}</th><th className="p-4">{tUi("Actions")}</th></tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id} className="border-t border-[var(--color-border)]">
                    <td className="p-4 font-semibold">{member.fullName}</td>
                    <td className="p-4">{member.membershipNumber}</td>
                    <td className="p-4">{member.phone || "-"}</td>
                    <td className="p-4">{member.role ? tUi(member.role) : "-"}</td>
                    <td className="p-4"><Badge variant={statusVariant(member.status)}>{tUi(member.status)}</Badge></td>
                    <td className="p-4">{formatDate(member.joiningDate)}</td>
                    <td className="p-4"><a className="font-bold text-[var(--color-primary)]" href={`/dashboard/members/${member.id}`}>{tUi("View")}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="p-8 text-center text-sm text-[var(--color-muted)]">{t("dashboard.states.noMembers")}</div>}
        <div className="flex items-center justify-between border-t border-[var(--color-border)] p-4">
          <span className="text-sm text-[var(--color-muted)]">{pagination.total} {tUi("Members")}</span>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={pagination.page <= 1} onClick={() => load(pagination.page - 1)}>{tUi("Previous")}</Button>
            <Button variant="secondary" size="sm" disabled={pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1)}>{tUi("Next")}</Button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function MembersPage() {
  return <ProtectedRoute><DashboardLayout><MembersContent /></DashboardLayout></ProtectedRoute>;
}
