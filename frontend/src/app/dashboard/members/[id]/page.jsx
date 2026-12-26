"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Button } from "@/components/common/Button";
import { Badge } from "@/components/common/Badge";
import { useAuth } from "@/context/AuthContext";
import { memberService } from "@/services/memberService";
import { formatDate } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";

function MemberDetailsContent() {
  const { t, tUi } = useLanguage();
  const params = useParams();
  const { user } = useAuth();
  const [member, setMember] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!params?.id) return;
    memberService.get(params.id).then((data) => setMember(data.member)).catch((requestError) => setError(tUi(requestError.message)));
    if (user?.role === "ADMIN" || user?.role === "SECRETARY") {
      memberService.history(params.id).then((data) => setHistory(data.history)).catch(() => setHistory([]));
    }
  }, [params?.id, user?.role]);

  async function changeStatus(status) {
    if (!window.confirm(t("dashboard.confirmations.changeStatus", { status: tUi(status) }))) return;
    try {
      const data = await memberService.changeStatus(params.id, status);
      setMember(data.member);
    } catch (requestError) {
      setError(tUi(requestError.message));
    }
  }

  if (error) return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>;
  if (!member) return <div className="p-8 text-[var(--color-muted)]">{tUi("Loading member...")}</div>;
  const canManage = user?.role === "ADMIN" || user?.role === "SECRETARY";
  const canUpdate = canManage || user?.role === "MEMBER";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Member profile")}</p><h1 className="mt-2 text-2xl font-bold">{member.fullName}</h1><p className="mt-1 text-sm text-[var(--color-muted)]">{member.membershipNumber}</p></div>
        {canUpdate && <Button variant="secondary" onClick={() => window.location.href = `/dashboard/members/${params.id}/edit`}>{tUi("Edit profile")}</Button>}
      </div>

      <section className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2 lg:grid-cols-3">
        <div><p className="text-xs text-[var(--color-muted)]">{tUi("Phone")}</p><p className="mt-1 font-semibold">{member.phone || "-"}</p></div>
        {member.email && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Email")}</p><p className="mt-1 font-semibold">{member.email}</p></div>}
        {member.linkedAccount?.role && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Role")}</p><p className="mt-1 font-semibold">{tUi(member.linkedAccount.role)}</p></div>}
        {member.linkedAccount?.accountStatus && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Account status")}</p><p className="mt-1 font-semibold">{tUi(member.linkedAccount.accountStatus)}</p></div>}
        {member.address && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Address")}</p><p className="mt-1 font-semibold">{member.address}</p></div>}
        <div><p className="text-xs text-[var(--color-muted)]">{tUi("Joining date")}</p><p className="mt-1 font-semibold">{formatDate(member.joiningDate)}</p></div>
        <div><p className="text-xs text-[var(--color-muted)]">{tUi("Status")}</p><div className="mt-1"><Badge variant={member.status === "ACTIVE" ? "success" : member.status === "INACTIVE" ? "warning" : "default"}>{tUi(member.status)}</Badge></div></div>
        {member.emergencyContactName && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Emergency contact")}</p><p className="mt-1 font-semibold">{member.emergencyContactName} · {member.emergencyContactPhone || "-"}</p></div>}
        {member.linkedAccount && <div><p className="text-xs text-[var(--color-muted)]">{tUi("Linked account")}</p><p className="mt-1 font-semibold">{member.linkedAccount.linked ? "Linked" : "No linked login"}</p></div>}
      </section>

      {canManage && (
        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="font-bold">{tUi("Membership status")}</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            {["ACTIVE", "INACTIVE", "ARCHIVED"].map((status) => <Button key={status} size="sm" variant={member.status === status ? "secondary" : "primary"} disabled={member.status === status} onClick={() => changeStatus(status)}>{status}</Button>)}
          </div>
        </section>
      )}

      {(user?.role === "ADMIN" || user?.role === "SECRETARY") && (
        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
          <h2 className="font-bold">{tUi("History")}</h2>
          {history.length ? <div className="mt-4 grid gap-3">{history.map((item) => <div key={item._id} className="border-b border-[var(--color-border)] pb-3 text-sm last:border-0">          <p className="font-semibold">{tUi(item.action.replaceAll("_", " "))}</p><p className="mt-1 text-xs text-[var(--color-muted)]">{formatDate(item.createdAt)} · {item.actorId?.fullName || tUi("System")}</p></div>)}</div> : <p className="mt-4 text-sm text-[var(--color-muted)]">No member history recorded.</p>}
        </section>
      )}
    </div>
  );
}

export default function MemberDetailsPage() { return <ProtectedRoute><DashboardLayout><MemberDetailsContent /></DashboardLayout></ProtectedRoute>; }
