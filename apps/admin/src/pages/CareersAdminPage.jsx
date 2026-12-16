import { useCallback, useEffect, useState } from "react";
import { BriefcaseBusiness, RefreshCw, Search, Users } from "lucide-react";
import { GlassPanel, PageShell, Pill } from "../components/AdminPrimitives";
import { usePermission } from "../hooks/usePermission";
import { adminHttp } from "../services/http";

const tabs = ["Jobs", "Candidates", "Talent", "Analytics", "Email templates"];
const statuses = ["review", "shortlisted", "interview", "assessment", "offer", "hired", "rejected", "archived"];
const unwrap = (r) => r?.data?.data?.data ?? r?.data?.data ?? r?.data ?? [];
const errorText = (e) => e?.response?.data?.message || e?.message || "Request could not be completed.";

export function CareersAdminPage() {
  const access = usePermission();
  const [tab, setTab] = useState("Jobs");
  const [jobs, setJobs] = useState([]); const [departments, setDepartments] = useState([]);
  const [candidates, setCandidates] = useState([]); const [talent, setTalent] = useState([]);
  const [analytics, setAnalytics] = useState(null); const [templates, setTemplates] = useState([]);
  const [selected, setSelected] = useState(null); const [query, setQuery] = useState("");
  const [notice, setNotice] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const canJobs = access.can("careers.jobs.manage"); const canCandidates = access.can("careers.candidates.view");
  const load = useCallback(async () => {
    setBusy(true); setError("");
    const calls = [adminHttp.get("/v1/careers/jobs"), adminHttp.get("/v1/careers/departments"),
      ...(canCandidates ? [adminHttp.get("/v1/careers/candidates", { params: { q: query || undefined } })] : []),
      ...(access.can("careers.talent.view") ? [adminHttp.get("/v1/careers/talent")] : []),
      ...(access.can("careers.analytics.view") ? [adminHttp.get("/v1/careers/analytics")] : []),
      ...(access.can("careers.templates.manage") ? [adminHttp.get("/v1/careers/templates")] : [])];
    const results = await Promise.allSettled(calls);
    const failed = results.find((r) => r.status === "rejected");
    if (failed) setError(errorText(failed.reason));
    const fulfilled = results.filter((r) => r.status === "fulfilled").map((r) => r.value);
    setJobs(unwrap(fulfilled[0])); setDepartments(unwrap(fulfilled[1])); let i = 2;
    if (canCandidates) setCandidates(unwrap(fulfilled[i++]));
    if (access.can("careers.talent.view")) setTalent(unwrap(fulfilled[i++]));
    if (access.can("careers.analytics.view")) setAnalytics(fulfilled[i++]?.data?.data ?? null);
    if (access.can("careers.templates.manage")) setTemplates(unwrap(fulfilled[i++]));
    setBusy(false);
  }, [canCandidates, access, query]);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn, success) => { setError(""); setNotice(""); try { await fn(); setNotice(success); await load(); } catch (e) { setError(errorText(e)); } };
  const createDepartment = () => { const name = window.prompt("Department name"); if (!name) return; void run(() => adminHttp.post("/v1/careers/departments", { name }), "Department created."); };
  const createJob = () => {
    const title = window.prompt("Role title"); if (!title) return;
    const department_id = window.prompt(`Department ID (${departments.map((d) => `${d.id}: ${d.name}`).join(", ")})`); if (!department_id) return;
    const location = window.prompt("Published location (e.g. Lagos, Nigeria or Remote)"); if (!location) return;
    const work_type = window.prompt("Work arrangement (e.g. Remote, Hybrid or On-site)"); if (!work_type) return;
    const employment_type = window.prompt("Employment type (e.g. FULL_TIME, PART_TIME, CONTRACT, INTERN)"); if (!employment_type) return;
    const summary = window.prompt("Candidate-facing role summary"); if (!summary) return;
    const description = window.prompt("Full role description"); if (!description) return;
    const payload = { title, department_id: Number(department_id), location, work_type, employment_type, summary, description, status: "draft" };
    void run(() => adminHttp.post("/v1/careers/jobs", payload), "Draft role created.");
  };
  const editJob = (job) => {
    const title = window.prompt("Role title", job.title); if (!title) return;
    const summary = window.prompt("Candidate-facing summary", job.summary); if (!summary) return;
    const description = window.prompt("Full role description", job.description); if (!description) return;
    void run(() => adminHttp.put(`/v1/careers/jobs/${job.id}`, { ...job, title, summary, description, department_id: job.department_id }), "Role updated.");
  };
  const changeStatus = (candidate, status) => run(() => adminHttp.post(`/v1/careers/candidates/${candidate.id}/transition`, { status }), `Candidate moved to ${status}.`);
  const evaluateCandidate = (candidate) => {
    const stage = window.prompt("Evaluation stage: review, interview, assessment, or offer");
    if (!stage) return;
    const rating = window.prompt("Optional rating from 1 to 5");
    const feedback = window.prompt("Internal evaluation feedback");
    if (!feedback) return;
    void run(() => adminHttp.post(`/v1/careers/candidates/${candidate.id}/evaluations`, { stage, rating: rating ? Number(rating) : null, feedback }), "Evaluation saved.");
  };
  const eraseCandidate = (candidate) => {
    if (!window.confirm("Permanently delete this candidate's personal data and recruitment documents?")) return;
    void run(() => adminHttp.delete(`/v1/careers/candidates/${candidate.id}`), "Candidate personal data deleted.").then(() => setSelected(null));
  };
  const review = async (candidate) => { try { const r = await adminHttp.get(`/v1/careers/candidates/${candidate.id}`); setSelected(r?.data?.data ?? r?.data); } catch (e) { setError(errorText(e)); } };
  const body = tab === "Jobs" ? <div className="space-y-3">{canJobs ? <div className="flex gap-2"><button onClick={createDepartment} className="rounded-lg border border-white/15 px-4 py-2">Add department</button><button onClick={createJob} className="rounded-lg bg-amber-400 px-4 py-2 font-semibold text-slate-950">Create draft job</button></div> : null}{jobs.map((job) => <div key={job.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/10 p-4"><div><b>{job.title}</b><p className="text-sm text-slate-400">{job.department?.name} · {job.location} · {job.applications_count || 0} applications</p></div><div className="flex gap-2"><Pill>{job.status}</Pill><button onClick={() => editJob(job)} className="rounded border border-white/20 px-3 py-1">Edit</button>{canJobs && job.status !== "published" ? <button onClick={() => run(() => adminHttp.put(`/v1/careers/jobs/${job.id}`, { ...job, department_id: job.department_id, status: "published" }), "Role published.")} className="rounded border border-amber-400/40 px-3 py-1">Publish</button> : null}{canJobs && job.status === "published" ? <button onClick={() => run(() => adminHttp.put(`/v1/careers/jobs/${job.id}`, { ...job, department_id: job.department_id, status: "closed" }), "Role closed.")} className="rounded border border-white/20 px-3 py-1">Close</button> : null}</div></div>)}</div>
    : tab === "Candidates" ? <><label className="mb-3 flex max-w-lg items-center gap-2 rounded-lg border border-white/10 px-3 py-2"><Search size={16}/><input className="w-full bg-transparent outline-none" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name or reference"/></label>{candidates.map((candidate) => <div key={candidate.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 py-3"><button onClick={() => void review(candidate)} className="text-left"><b>{candidate.full_name}</b><span className="ml-2 text-xs text-slate-400">{candidate.reference} · {candidate.job} · {candidate.email}</span></button><div className="flex gap-2"><button onClick={() => evaluateCandidate(candidate)} className="rounded border border-white/15 px-3 py-1">Evaluate</button><Pill>{candidate.status}</Pill><select aria-label={`Update ${candidate.full_name} status`} value="" onChange={(e) => e.target.value && changeStatus(candidate, e.target.value)} className="rounded bg-slate-800 p-1"><option value="">Move to…</option>{statuses.map((s) => <option key={s}>{s}</option>)}</select></div></div>)}</>
    : tab === "Talent" ? talent.map((person) => <div key={person.id} className="border-b border-white/10 py-3"><b>{person.full_name}</b><span className="ml-3 text-sm text-slate-400">{person.email} · {person.department || "Any department"} · {person.reference}</span>{person.documents?.map((doc) => <button key={doc.id} disabled={doc.scan_status !== "clean"} onClick={() => window.open(`/api/admin/v1/careers/documents/${doc.id}`, "_blank", "noopener,noreferrer")} className="ml-3 text-xs text-amber-300">{doc.scan_status === "clean" ? "Download CV" : "CV quarantined"}</button>)}{access.can("careers.candidates.delete") ? <button onClick={async()=>{if(!window.confirm("Delete this talent profile and its private documents?"))return;await run(()=>adminHttp.delete(`/v1/careers/talent/${person.id}`),"Talent profile deleted.");}} className="ml-3 text-xs text-red-200">Delete profile</button> : null}</div>)
    : tab === "Analytics" ? <div className="grid gap-4 md:grid-cols-3">{Object.entries(analytics?.applications || {}).map(([key, value]) => <div className="rounded-xl border border-white/10 p-4" key={key}><small className="text-slate-400">{key}</small><p className="text-2xl">{value}</p></div>)}<div className="rounded-xl border border-white/10 p-4">Published roles: {analytics?.open_jobs ?? "—"}</div><div className="rounded-xl border border-white/10 p-4">Talent profiles: {analytics?.talent_profiles ?? "—"}</div></div>
    : templates.map((template) => <details key={template.event_key} className="border-b border-white/10 py-3"><summary>{template.event_key}</summary><form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); void run(() => adminHttp.put("/v1/careers/templates", { event_key: template.event_key, subject: fd.get("subject"), body: fd.get("body"), is_active: fd.has("active") }), "Email template saved."); }}><input name="subject" defaultValue={template.subject} className="rounded bg-slate-800 p-2"/><textarea name="body" defaultValue={template.body} rows={5} className="rounded bg-slate-800 p-2"/><label><input name="active" type="checkbox" defaultChecked={template.is_active}/> Active</label><button className="w-fit rounded bg-amber-400 px-3 py-1 text-slate-950">Save template</button></form></details>);
  return <PageShell eyebrow="People & Culture" title="Careers & Recruitment" description="Manage genuine job openings, candidate reviews and the talent network with permissioned access." actions={<button onClick={() => void load()} className="rounded-lg border border-white/15 px-3 py-2"><RefreshCw size={16}/></button>}>
    <div className="mb-4 flex flex-wrap gap-2">{tabs.map((name) => <button key={name} onClick={() => setTab(name)} className={`rounded-full px-4 py-2 text-sm ${tab === name ? "bg-amber-400 text-slate-950" : "border border-white/15"}`}>{name}</button>)}</div>
    {error ? <p role="alert" className="mb-3 rounded-lg bg-red-500/10 p-3 text-red-200">{error}</p> : null}{notice ? <p role="status" className="mb-3 rounded-lg bg-emerald-500/10 p-3 text-emerald-200">{notice}</p> : null}
    <GlassPanel>{busy ? <p>Loading recruitment records…</p> : body}</GlassPanel>
    {selected ? <div role="dialog" aria-modal="true" aria-label="Candidate record" className="fixed inset-0 z-50 overflow-auto bg-black/80 p-4"><div className="mx-auto my-8 max-w-3xl rounded-2xl border border-white/15 bg-[#0c1424] p-6"><div className="flex justify-between"><h2 className="text-2xl">{selected.full_name} · {selected.reference}</h2><button onClick={() => setSelected(null)}>Close</button></div><p className="mt-2 text-slate-300">{selected.email} · {selected.job} · {selected.status}</p>{access.can("careers.candidates.delete") ? <button onClick={() => eraseCandidate(selected)} className="mt-3 rounded border border-red-300/30 px-3 py-2 text-sm text-red-200">Delete candidate personal data</button> : null}<p className="mt-4 whitespace-pre-wrap">{selected.cover_letter || selected.experience || "No cover letter or experience supplied."}</p>{Object.keys(selected.screening_answers || {}).length ? <div className="mt-4 rounded-lg border border-white/10 p-3"><h3 className="mb-2 font-semibold">Screening responses</h3>{Object.entries(selected.screening_answers).map(([question, answer]) => <p key={question} className="py-1 text-sm text-slate-300"><b>{question}:</b> {String(answer)}</p>)}</div> : null}<div className="mt-4 flex flex-wrap gap-3">{selected.documents?.map((doc) => <button key={doc.id} disabled={doc.scan_status !== "clean"} onClick={() => window.open(`/api/admin/v1/careers/documents/${doc.id}`, "_blank", "noopener,noreferrer")} className="rounded border border-amber-300/40 px-3 py-2">{doc.scan_status === "clean" ? `Download ${doc.name}` : "Document quarantined pending malware scan"}</button>)}</div><form className="mt-5 grid gap-2" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); void run(() => adminHttp.post(`/v1/careers/candidates/${selected.id}/notes`, { body: fd.get("note") }), "Internal note saved."); e.currentTarget.reset(); }}><label>Internal note<textarea required name="note" className="mt-1 w-full rounded bg-slate-800 p-2"/></label><button className="w-fit rounded bg-amber-400 px-3 py-2 text-slate-950">Add note</button></form><form className="mt-5 grid gap-2 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); void run(() => adminHttp.post(`/v1/careers/candidates/${selected.id}/interviews`, { starts_at: fd.get("starts_at"), duration_minutes: Number(fd.get("duration")), format: fd.get("format"), candidate_message: fd.get("message") }), "Interview scheduled."); }}><label>Interview time<input required name="starts_at" type="datetime-local" className="block rounded bg-slate-800 p-2"/></label><label>Duration (minutes)<input required name="duration" type="number" min="15" max="240" defaultValue="45" className="block rounded bg-slate-800 p-2"/></label><label>Format<input required name="format" placeholder="Video / phone / onsite" className="block rounded bg-slate-800 p-2"/></label><label>Candidate message<input required name="message" className="block rounded bg-slate-800 p-2"/></label><button className="w-fit rounded bg-amber-400 px-3 py-2 text-slate-950">Schedule interview</button></form></div></div> : null}
  </PageShell>;
}
