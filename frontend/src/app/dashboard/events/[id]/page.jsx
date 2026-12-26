"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Badge } from "@/components/common/Badge";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { eventService } from "@/services/eventTaskService";
import { formatDateTime } from "@/utils/format";
import { useLanguage } from "@/i18n/LanguageContext";
import { localizedText } from "@/i18n/localizedText";

function EventDetailsContent(){
  const { t, language, tUi } = useLanguage();
 const params=useParams(); const {user}=useAuth(); const [event,setEvent]=useState(null); const [tasks,setTasks]=useState([]); const [error,setError]=useState("");
 useEffect(()=>{if(!params?.id)return;eventService.get(params.id).then(d=>setEvent(d.event)).catch(e=>setError(tUi(e.message)));eventService.tasks(params.id).then(d=>setTasks(d.tasks)).catch(()=>setTasks([]));},[params?.id]);
 async function changeStatus(status){if(!window.confirm(t("dashboard.confirmations.changeEventStatus",{status:tUi(status)})))return;try{const d=await eventService.status(params.id,status);setEvent(d.event);}catch(e){setError(tUi(e.message));}}
 if(error)return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">{error}</div>; if(!event)return <div className="p-8 text-[var(--color-muted)]">{tUi("Loading event...")}</div>;
 const canManage=user?.role==="ADMIN"||user?.role==="SECRETARY";
 return <div className="mx-auto max-w-5xl space-y-6"><div className="flex items-start justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--color-primary)]">{tUi("Committee event")}</p><h1 className="mt-2 text-2xl font-bold">{localizedText(event.title, language)}</h1><p className="mt-1 text-sm text-[var(--color-muted)]">{event.eventNumber}</p></div>{canManage&&<div className="flex gap-2"><Button variant="secondary" onClick={()=>window.location.href=`/dashboard/events/${params.id}/edit`}>{tUi("Edit")}</Button></div>}</div><section className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2 lg:grid-cols-3"><div><p className="text-xs text-[var(--color-muted)]">{tUi("Type")}</p><p className="mt-1 font-semibold">{tUi(event.eventType)}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Status")}</p><div className="mt-1"><Badge variant={event.status==="PUBLISHED"?"success":event.status==="CANCELLED"?"error":"default"}>{tUi(event.status)}</Badge></div></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Visibility")}</p><p className="mt-1 font-semibold">{tUi(event.isPublic ? "Public" : "Private")}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Start")}</p> <p className="mt-1 font-semibold">{formatDateTime(event.startDateTime)}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("End")}</p> <p className="mt-1 font-semibold">{formatDateTime(event.endDateTime)}</p></div><div><p className="text-xs text-[var(--color-muted)]">{tUi("Venue")}</p><p className="mt-1 font-semibold">{localizedText(event.venue, language)||"-"}</p></div>{event.description&&<div className="sm:col-span-3"><p className="text-xs text-[var(--color-muted)]">{tUi("Description")}</p><p className="mt-1">{localizedText(event.description, language)}</p></div>}</section>{canManage&&<section className="flex gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"><Button onClick={()=>changeStatus("PUBLISHED")} disabled={event.status==="PUBLISHED"}>{tUi("Publish")}</Button><Button variant="secondary" onClick={()=>changeStatus("CANCELLED")} disabled={event.status==="CANCELLED"}>{tUi("Cancel event")}</Button></section>}<section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"><h2 className="font-bold">{tUi("Associated tasks")}</h2>{tasks.length?<div className="mt-4 grid gap-3">{tasks.map(task=><div key={task._id||task.id} className="border-b border-[var(--color-border)] pb-3 text-sm"><p className="font-semibold">{localizedText(task.title, language)}</p><p className="mt-1 text-xs text-[var(--color-muted)]">{task.taskNumber} · {tUi(task.status)}</p></div>)}</div>:<p className="mt-4 text-sm text-[var(--color-muted)]">{tUi("No tasks associated with this event.")}</p>}</section></div>;
}
export default function EventDetailsPage(){return <ProtectedRoute><DashboardLayout><EventDetailsContent/></DashboardLayout></ProtectedRoute>}
