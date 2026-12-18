import { useCallback, useEffect, useState } from "react";
import { Activity, CalendarClock, CircleAlert, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { GlassPanel, PageShell, Pill } from "../components/AdminPrimitives";
import { usePermission } from "../hooks/usePermission";
import { adminHttp } from "../services/http";

const components = ["website", "web_app", "mobile_api", "authentication", "wallets", "deposits", "withdrawals", "trading", "p2p", "gift_cards", "exapay", "notifications", "developer_api"];
const names = { website: "Website", web_app: "Web App", mobile_api: "Mobile API", authentication: "Authentication", wallets: "Wallets", deposits: "Deposits", withdrawals: "Withdrawals", trading: "Trading", p2p: "P2P", gift_cards: "Gift Cards", exapay: "ExaPay", notifications: "Notifications", developer_api: "Developer API" };
const emptyIncident = { title: "", summary: "", severity: "MEDIUM", status: "INVESTIGATING", components: [], started_at: new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16), update: "", publish: true };
const emptyMaintenance = { title: "", summary: "", components: [], starts_at: "", ends_at: "" };
const payloadOf = (response) => response?.data?.data ?? response?.data ?? {};
const errorText = (error) => error?.response?.data?.message || error?.message || "Request could not be completed.";
const localDateTime = (value) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "";

export function StatusManagementAdminPage() {
  const permission = usePermission();
  const [data, setData] = useState({ incidents: [], maintenance: [], latest_checks: [] });
  const [incidentForm, setIncidentForm] = useState(emptyIncident);
  const [maintenanceForm, setMaintenanceForm] = useState(emptyMaintenance);
  const [maintenanceEditingId, setMaintenanceEditingId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canManage = permission.can("operations.config.manage");

  const load = useCallback(async () => {
    setBusy(true); setError("");
    try { setData(payloadOf(await adminHttp.get("/v1/status-management"))); }
    catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const toggle = (key, current, setter) => setter({ ...current, components: current.components.includes(key) ? current.components.filter((value) => value !== key) : [...current.components, key] });
  const createIncident = async (event) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const body = { ...incidentForm, started_at: new Date(incidentForm.started_at).toISOString() };
      await adminHttp.post("/v1/status-management/incidents", body);
      setIncidentForm(emptyIncident); setNotice("Incident saved. The incident state and any updates are recorded in the operations audit trail."); await load();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };
  const updateIncident = async (incident, status) => {
    const update = window.prompt(`${status} update (minimum 8 characters)`);
    if (!update || update.trim().length < 8) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await adminHttp.patch(`/v1/status-management/incidents/${incident.id}`, { status, update: update.trim(), publish: true });
      setNotice(`Incident update published: ${status}.`); await load();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };
  const createMaintenance = async (event) => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const values = { ...maintenanceForm, starts_at: new Date(maintenanceForm.starts_at).toISOString(), ends_at: new Date(maintenanceForm.ends_at).toISOString() };
      if (maintenanceEditingId) await adminHttp.patch(`/v1/status-management/maintenance/${encodeURIComponent(maintenanceEditingId)}`, values);
      else await adminHttp.post("/v1/status-management/maintenance", values);
      setMaintenanceForm(emptyMaintenance); setMaintenanceEditingId(""); setNotice(maintenanceEditingId ? "Maintenance notice updated." : "Maintenance notice published."); await load();
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  const editMaintenance = (item) => {
    setMaintenanceEditingId(item.maintenance_uuid);
    setMaintenanceForm({ title: item.title, summary: item.summary, components: item.components || [], starts_at: localDateTime(item.starts_at), ends_at: localDateTime(item.ends_at) });
  };
  const cancelMaintenance = async (item) => {
    if (!window.confirm(`Cancel maintenance notice “${item.title}”?`)) return;
    setBusy(true); setError(""); setNotice("");
    try { await adminHttp.patch(`/v1/status-management/maintenance/${encodeURIComponent(item.maintenance_uuid)}`, { cancel: true }); setNotice("Maintenance notice cancelled."); await load(); }
    catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  };

  return <PageShell eyebrow="OPERATIONS" title="System Status" description="Publish incident updates and planned maintenance. Component health is populated only by authenticated monitoring samples." actions={<button type="button" onClick={() => void load()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3 py-2 text-sm"><RefreshCw size={15}/> Refresh</button>}>
    {error && <p role="alert" className="rounded-lg border border-red-300/20 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}{notice && <p role="status" className="rounded-lg border border-emerald-300/20 bg-emerald-500/10 p-3 text-sm text-emerald-200">{notice}</p>}
    <GlassPanel><div className="flex flex-wrap items-center gap-3"><Activity className="text-amber-200"/><div><h2 className="font-semibold">Monitoring coverage</h2><p className="text-xs text-slate-400">Unmonitored means no fresh authenticated check is present. No component is marked operational by default.</p></div></div>
      <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{components.map((key) => { const sample = data.latest_checks.find((item) => item.component_key === key); const status = sample?.is_fresh ? sample.status : "UNMONITORED"; return <div key={key} className="flex items-center justify-between rounded-lg border border-white/10 p-3"><span className="text-xs">{names[key]}</span><Pill tone={status === "OPERATIONAL" ? "success" : status === "UNMONITORED" ? "default" : "warning"}>{status}</Pill></div>; })}</div>
    </GlassPanel>
    <div className="grid gap-6 xl:grid-cols-2"><GlassPanel><div className="mb-4 flex items-center gap-3"><CircleAlert className="text-amber-200"/><div><h2 className="font-semibold">Create incident</h2><p className="text-xs text-slate-400">Use a factual user-facing summary and timestamped update.</p></div></div>
      <form onSubmit={(event) => void createIncident(event)} className="grid gap-3"><input required maxLength={180} value={incidentForm.title} onChange={(event) => setIncidentForm({ ...incidentForm, title: event.target.value })} className="admin-fee-input" placeholder="Incident title"/><textarea required maxLength={4000} minLength={8} value={incidentForm.summary} onChange={(event) => setIncidentForm({ ...incidentForm, summary: event.target.value })} className="admin-fee-input" placeholder="Public summary" rows={3}/><div className="grid gap-3 sm:grid-cols-2"><select value={incidentForm.severity} onChange={(event) => setIncidentForm({ ...incidentForm, severity: event.target.value })} className="admin-fee-input">{["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((value) => <option key={value}>{value}</option>)}</select><select value={incidentForm.status} onChange={(event) => setIncidentForm({ ...incidentForm, status: event.target.value })} className="admin-fee-input">{["INVESTIGATING", "IDENTIFIED", "MONITORING", "RESOLVED"].map((value) => <option key={value}>{value}</option>)}</select></div><label className="text-xs text-slate-300">Incident start time (local)<input required type="datetime-local" value={incidentForm.started_at} onChange={(event) => setIncidentForm({ ...incidentForm, started_at: event.target.value })} className="admin-fee-input mt-1"/></label><fieldset className="rounded-lg border border-white/10 p-3"><legend className="px-1 text-xs text-slate-300">Affected components</legend><div className="grid grid-cols-2 gap-2">{components.map((key) => <label key={key} className="flex items-center gap-2 text-[11px] text-slate-300"><input type="checkbox" checked={incidentForm.components.includes(key)} onChange={() => toggle(key, incidentForm, setIncidentForm)}/>{names[key]}</label>)}</div></fieldset><textarea required minLength={8} maxLength={4000} value={incidentForm.update} onChange={(event) => setIncidentForm({ ...incidentForm, update: event.target.value })} className="admin-fee-input" placeholder="First public update" rows={3}/><label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={incidentForm.publish} onChange={(event) => setIncidentForm({ ...incidentForm, publish: event.target.checked })}/> Publish immediately</label><button disabled={!canManage || busy || !incidentForm.components.length} className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-300 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"><Send size={14}/> Save incident</button>{!canManage && <p className="text-xs text-amber-100/70">Read-only role. Incident changes require operations.config.manage.</p>}</form>
    </GlassPanel><GlassPanel><div className="mb-4 flex items-center gap-3"><CalendarClock className="text-amber-200"/><div><h2 className="font-semibold">{maintenanceEditingId ? "Edit maintenance" : "Schedule maintenance"}</h2><p className="text-xs text-slate-400">Published notices are visible on the public status page immediately.</p></div></div><form onSubmit={(event) => void createMaintenance(event)} className="grid gap-3"><input required maxLength={180} value={maintenanceForm.title} onChange={(event) => setMaintenanceForm({ ...maintenanceForm, title: event.target.value })} className="admin-fee-input" placeholder="Maintenance title"/><textarea required minLength={8} maxLength={4000} value={maintenanceForm.summary} onChange={(event) => setMaintenanceForm({ ...maintenanceForm, summary: event.target.value })} className="admin-fee-input" rows={3} placeholder="Describe expected impact"/><label className="text-xs text-slate-300">Starts<input required type="datetime-local" value={maintenanceForm.starts_at} onChange={(event) => setMaintenanceForm({ ...maintenanceForm, starts_at: event.target.value })} className="admin-fee-input mt-1"/></label><label className="text-xs text-slate-300">Ends<input required type="datetime-local" value={maintenanceForm.ends_at} onChange={(event) => setMaintenanceForm({ ...maintenanceForm, ends_at: event.target.value })} className="admin-fee-input mt-1"/></label><fieldset className="rounded-lg border border-white/10 p-3"><legend className="px-1 text-xs text-slate-300">Affected components</legend><div className="grid grid-cols-2 gap-2">{components.map((key) => <label key={key} className="flex items-center gap-2 text-[11px] text-slate-300"><input type="checkbox" checked={maintenanceForm.components.includes(key)} onChange={() => toggle(key, maintenanceForm, setMaintenanceForm)}/>{names[key]}</label>)}</div></fieldset><div className="flex gap-2"><button disabled={!canManage || busy || !maintenanceForm.components.length} className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-300 px-4 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"><CalendarClock size={14}/>{maintenanceEditingId ? "Save maintenance" : "Publish maintenance"}</button>{maintenanceEditingId && <button type="button" onClick={() => { setMaintenanceEditingId(""); setMaintenanceForm(emptyMaintenance); }} className="rounded-lg border border-white/15 px-4 py-2 text-xs">Cancel edit</button>}</div></form></GlassPanel></div>
    <GlassPanel><div className="mb-4 flex items-center gap-3"><CalendarClock className="text-amber-200"/><div><h2 className="font-semibold">Maintenance notices</h2><p className="text-xs text-slate-400">Published notices can be rescheduled, edited or cancelled.</p></div></div><div className="grid gap-3 md:grid-cols-2">{data.maintenance.map((item) => <article key={item.maintenance_uuid} className="rounded-lg border border-white/10 p-4"><div className="flex items-center justify-between gap-3"><b className="text-sm">{item.title}</b><Pill tone={item.cancelled_at ? "danger" : "default"}>{item.cancelled_at ? "CANCELLED" : "SCHEDULED"}</Pill></div><p className="mt-2 text-xs text-slate-400">{item.summary}</p><p className="mt-2 text-[10px] text-slate-500">{(item.components || []).map((key) => names[key] || key).join(", ")}</p><p className="mt-1 text-[10px] text-slate-500">{item.starts_at} — {item.ends_at}</p><div className="mt-3 flex gap-2"><button type="button" disabled={!canManage || busy || item.cancelled_at} onClick={() => editMaintenance(item)} className="rounded border border-white/15 px-3 py-1.5 text-[10px] disabled:opacity-50">Edit</button><button type="button" disabled={!canManage || busy || item.cancelled_at} onClick={() => void cancelMaintenance(item)} className="rounded border border-rose-300/20 px-3 py-1.5 text-[10px] text-rose-200 disabled:opacity-50">Cancel notice</button></div></article>)}{!data.maintenance.length && <p className="rounded-lg border border-dashed border-white/15 p-5 text-sm text-slate-400">No scheduled maintenance.</p>}</div></GlassPanel>
    <GlassPanel><div className="mb-4 flex items-center gap-3"><ShieldCheck className="text-amber-200"/><div><h2 className="font-semibold">Incident history & follow-up</h2><p className="text-xs text-slate-400">Every update is recorded and visible to the public once published.</p></div></div><div className="space-y-3">{data.incidents.map((incident) => <article key={incident.id} className="rounded-lg border border-white/10 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><b>{incident.title}</b><p className="mt-1 text-xs text-slate-400">{incident.severity} · {incident.components.map((key) => names[key] || key).join(", ")} · {incident.published_at ? "Published" : "Draft"}</p></div><Pill tone={incident.status === "RESOLVED" ? "success" : "warning"}>{incident.status}</Pill></div><div className="mt-3 flex flex-wrap gap-2">{["INVESTIGATING", "IDENTIFIED", "MONITORING", "RESOLVED"].filter((status) => status !== incident.status).map((status) => <button key={status} disabled={!canManage || busy} onClick={() => void updateIncident(incident, status)} className="rounded border border-white/15 px-3 py-1.5 text-[10px] disabled:opacity-50">{status === "RESOLVED" ? "Resolve" : `Set ${status.toLowerCase()}`}</button>)}</div></article>)}{!data.incidents.length && <p className="rounded-lg border border-dashed border-white/15 p-5 text-sm text-slate-400">No incidents have been entered.</p>}</div></GlassPanel>
  </PageShell>;
}

