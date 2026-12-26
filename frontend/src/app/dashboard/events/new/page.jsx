"use client";

import { useState } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { Input } from "@/components/common/Input";
import { Select } from "@/components/common/Select";
import { Textarea } from "@/components/common/Textarea";
import { Button } from "@/components/common/Button";
import { useAuth } from "@/context/AuthContext";
import { eventService } from "@/services/eventTaskService";
import { useLanguage } from "@/i18n/LanguageContext";

function NewEventContent() {
  const { tUi } = useLanguage();
  const { user } = useAuth();
  const [form,setForm]=useState({title:"",description:"",eventType:"PUJA",startDateTime:"",endDateTime:"",venue:"",address:"",isPublic:false,status:"DRAFT",coverImageUrl:""});
  const [error,setError]=useState(""); const [saving,setSaving]=useState(false);
  if(user?.role!=="ADMIN"&&user?.role!=="SECRETARY") return <div className="rounded-[var(--radius-lg)] border border-red-200 bg-red-50 p-6 text-red-700">Only administrators and secretaries can create events.</div>;
  const set=(key)=>(e)=>setForm((c)=>({...c,[key]:key==="isPublic"?e.target.checked:e.target.value}));
  async function submit(e){e.preventDefault();setSaving(true);setError("");try{await eventService.create(form);window.location.href="/dashboard/events";}catch(e){setError(tUi(e.message));}finally{setSaving(false);}}
  return <div className="mx-auto max-w-3xl space-y-6"><h1 className="text-2xl font-bold">{tUi("Create event")}</h1><form onSubmit={submit} className="grid gap-5 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 sm:grid-cols-2"><Input label={tUi("Title")} value={form.title} onChange={set("title")} required/><Select label={tUi("Event type")} value={form.eventType} onChange={set("eventType")}><option>{tUi("PUJA")}</option><option>{tUi("CULTURAL")}</option><option>{tUi("MEETING")}</option><option>{tUi("PREPARATION")}</option><option>{tUi("OTHER")}</option></Select><Input label={tUi("Start date and time")} type="datetime-local" value={form.startDateTime} onChange={set("startDateTime")} required/><Input label={tUi("End date and time")} type="datetime-local" value={form.endDateTime} onChange={set("endDateTime")} required/><Textarea label={tUi("Description")} value={form.description} onChange={set("description")} className="sm:col-span-2"/><Input label={tUi("Venue")} value={form.venue} onChange={set("venue")}/><Input label={tUi("Address")} value={form.address} onChange={set("address")}/><Input label="Cover image URL" type="url" value={form.coverImageUrl} onChange={set("coverImageUrl")}/><Select label={tUi("Status")} value={form.status} onChange={set("status")}><option>{tUi("DRAFT")}</option><option>{tUi("PUBLISHED")}</option></Select><label className="flex h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={form.isPublic} onChange={set("isPublic")}/>{tUi("Public event")}</label>{error&&<p className="sm:col-span-2 rounded-[var(--radius-md)] bg-red-50 p-3 text-sm text-red-700">{error}</p>}<div className="flex gap-3 sm:col-span-2"><Button type="submit" disabled={saving}>{saving?"Saving...":"Create event"}</Button><Button type="button" variant="secondary" onClick={()=>window.location.href="/dashboard/events"}>{tUi("Cancel")}</Button></div></form></div>;
}
export default function NewEventPage(){return <ProtectedRoute><DashboardLayout><NewEventContent/></DashboardLayout></ProtectedRoute>}
