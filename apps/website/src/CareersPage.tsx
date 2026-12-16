import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, BriefcaseBusiness, CheckCircle2, Globe2, HeartHandshake, Lightbulb, Search, ShieldCheck, Users } from "lucide-react";
import "./styles/careers.css";

type Job = { id: string; slug: string; title: string; department: string; location: string; work_type: string; employment_type?: string; summary: string; description?: string; requirements?: string[]; questions?: { id: string; label: string; required?: boolean }[]; published_at?: string; };
type CareersPageProps = { apiUrl: (path: string) => string; siteHref: (path: string) => string; routePath: string };

const defaultDepartments = ["Engineering", "Product", "Design", "Security", "Risk & Compliance", "Operations", "Customer Experience", "Marketing", "People & Culture"];
const process = ["Apply", "People review", "Conversation", "Role assessment", "Decision"];
const benefits = ["Meaningful work on connected financial technology", "Room to learn, contribute, and grow", "A thoughtful, collaborative team culture"];
const initialTalent = { full_name: "", email: "", department: "", linkedin_url: "", portfolio_url: "", cv: null as File | null, consent: false };

function ApplicationWithdrawal({ apiUrl }: { apiUrl: (path: string) => string }) {
  const [token, setToken] = useState(() => new URLSearchParams(window.location.search).get("withdrawal") || "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (!token && !message) return null;
  return <section className="careers-job-state careers-wrap" aria-labelledby="withdraw-application-title"><div><h2 id="withdraw-application-title">Application withdrawal</h2><p>Confirm if you want to withdraw this ExaEarn Careers application.</p>{message ? <p role="status">{message}</p> : null}</div>{token ? <button className="careers-button careers-button-gold" type="button" disabled={busy} onClick={async()=>{setBusy(true);try{const response=await fetch(apiUrl("/api/public/careers/applications/withdraw"),{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({token})});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.message||"We could not withdraw the application.");setMessage(result.message);setToken("");const url=new URL(window.location.href);url.searchParams.delete("withdrawal");window.history.replaceState({},"",url.toString());}catch(error){setMessage(error instanceof Error?error.message:"We could not withdraw the application.");}finally{setBusy(false);}}}>{busy?"Processing…":"Confirm withdrawal"}</button>:null}</section>;
}

function TalentWithdrawal({ apiUrl }: { apiUrl: (path: string) => string }) {
  const [token, setToken] = useState(() => new URLSearchParams(window.location.search).get("talent-withdrawal") || "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (!token && !message) return null;
  return <section className="careers-job-state careers-wrap" aria-labelledby="withdraw-talent-title"><div><h2 id="withdraw-talent-title">Talent network consent</h2><p>Confirm if you want to withdraw consent to recruitment communications.</p>{message ? <p role="status">{message}</p> : null}</div>{token ? <button className="careers-button careers-button-gold" type="button" disabled={busy} onClick={async()=>{setBusy(true);try{const response=await fetch(apiUrl("/api/public/careers/talent/withdraw"),{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({token})});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.message||"We could not withdraw consent.");setMessage(result.message);setToken("");const url=new URL(window.location.href);url.searchParams.delete("talent-withdrawal");window.history.replaceState({},"",url.toString());}catch(error){setMessage(error instanceof Error?error.message:"We could not withdraw consent.");}finally{setBusy(false);}}}>{busy?"Processing…":"Withdraw consent"}</button>:null}</section>;
}

export default function CareersPage({ apiUrl, siteHref, routePath }: CareersPageProps) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [departmentOptions, setDepartmentOptions] = useState(defaultDepartments);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [talent, setTalent] = useState(initialTalent);
  const [talentStatus, setTalentStatus] = useState("");
  const [talentWithdrawalToken, setTalentWithdrawalToken] = useState("");
  const [talentBusy, setTalentBusy] = useState(false);
  const selectedSlug = routePath.match(/^\/careers\/jobs\/([^/]+)$/)?.[1];
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [applicationStatus, setApplicationStatus] = useState("");
  const [applicationBusy, setApplicationBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch(apiUrl("/api/v1/public/careers/departments"), { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error("Departments unavailable"); return response.json(); })
      .then((payload) => { const names = Array.isArray(payload.data) ? payload.data.map((item: { name: string }) => item.name) : []; if (names.length) setDepartmentOptions(names); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [apiUrl]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(apiUrl("/api/v1/public/careers/jobs"), { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error("Open roles are temporarily unavailable."); return response.json(); })
      .then((payload) => setJobs(Array.isArray(payload.data?.jobs) ? payload.data.jobs : []))
      .catch((error: unknown) => { if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Open roles are temporarily unavailable."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [apiUrl]);

  useEffect(() => {
    if (!selectedSlug) { setSelectedJob(null); setDetailLoading(false); return; }
    const controller = new AbortController();
    setDetailLoading(true); setLoadError("");
    fetch(apiUrl(`/api/v1/public/careers/jobs/${encodeURIComponent(decodeURIComponent(selectedSlug))}`), { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => { if (!response.ok) throw new Error("This role is no longer available."); return response.json(); })
      .then((payload) => setSelectedJob(payload.data?.job || null))
      .catch((error: unknown) => { if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "This role is no longer available."); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [apiUrl, selectedSlug]);

  useEffect(() => {
    if (!selectedJob) return;
    const previousTitle = document.title;
    const descriptionMeta = document.querySelector('meta[name="description"]');
    const ogTitleMeta = document.querySelector('meta[property="og:title"]');
    const ogDescriptionMeta = document.querySelector('meta[property="og:description"]');
    const ogUrlMeta = document.querySelector('meta[property="og:url"]');
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    const previousMeta = [descriptionMeta, ogTitleMeta, ogDescriptionMeta, ogUrlMeta, canonicalLink].map((meta) => meta?.getAttribute("content") ?? meta?.getAttribute("href") ?? null);
    const title = `${selectedJob.title} | Careers at ExaEarn`;
    const description = selectedJob.summary.slice(0, 300);
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:title"]')?.setAttribute("content", title);
    document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
    document.querySelector('meta[property="og:url"]')?.setAttribute("content", `https://exaearn.com/careers/jobs/${selectedJob.slug}`);
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", `https://exaearn.com/careers/jobs/${selectedJob.slug}`);
    const script = document.createElement("script"); script.type = "application/ld+json"; script.dataset.careerJobPosting = "true";
    script.textContent = JSON.stringify({ "@context":"https://schema.org","@type":"JobPosting","title":selectedJob.title,"description":selectedJob.description || selectedJob.summary,"datePosted":selectedJob.published_at,"employmentType":selectedJob.employment_type?.toUpperCase(),"hiringOrganization":{"@type":"Organization","name":"ExaEarn","sameAs":"https://exaearn.com","logo":"https://exaearn.com/exaearn-logo.png"},"jobLocation":{"@type":"Place","address":{"@type":"PostalAddress","addressLocality":selectedJob.location}},"directApply":true,"identifier":{"@type":"PropertyValue","name":"ExaEarn","value":selectedJob.id} });
    document.head.appendChild(script);
    return () => {
      script.remove(); document.title = previousTitle;
      descriptionMeta?.setAttribute("content", previousMeta[0] || "");
      ogTitleMeta?.setAttribute("content", previousMeta[1] || "");
      ogDescriptionMeta?.setAttribute("content", previousMeta[2] || "");
      ogUrlMeta?.setAttribute("content", previousMeta[3] || "");
      canonicalLink?.setAttribute("href", previousMeta[4] || "");
    };
  }, [selectedJob]);

  const filteredJobs = useMemo(() => jobs.filter((job) =>
    (!department || job.department === department) &&
    (!query.trim() || `${job.title} ${job.department} ${job.location} ${job.summary}`.toLowerCase().includes(query.trim().toLowerCase()))), [jobs, department, query]);

  async function registerTalent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setTalentBusy(true); setTalentStatus("");
    try {
      const body = new FormData();
      Object.entries(talent).forEach(([key, value]) => { if (value !== null && key !== "consent") body.append(key, value instanceof File ? value : String(value)); });
      body.append("consent", talent.consent ? "1" : "0");
      const response = await fetch(apiUrl("/api/public/careers/talent"), { method: "POST", body, headers: { Accept: "application/json" } });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "We could not register your interest. Please review the form and try again.");
      setTalentStatus(`Your talent network reference is ${payload.data?.reference || "recorded"}. Save your consent withdrawal code: ${payload.data?.consent_withdrawal_token || ""}`);
      setTalentWithdrawalToken(payload.data?.consent_withdrawal_token || "");
      setTalent(initialTalent);
    } catch (error) { setTalentStatus(error instanceof Error ? error.message : "We could not register your interest. Please try again."); }
    finally { setTalentBusy(false); }
  }

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedJob) return; setApplicationBusy(true); setApplicationStatus("");
    try {
      const form=event.currentTarget;const data=new FormData(form);data.set("privacy_consent",String(form.querySelector<HTMLInputElement>('input[name="privacy_consent"]')?.checked||false));
      const response=await fetch(apiUrl(`/api/v1/public/careers/jobs/${encodeURIComponent(selectedJob.slug)}/applications`),{method:"POST",body:data,headers:{Accept:"application/json"}});const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.message||"We could not submit your application.");setApplicationStatus(`Application received. Reference: ${payload.data?.reference}. Withdrawal code: ${payload.data?.withdrawal_token || "contact Support"}`);form.reset();
    } catch(error){setApplicationStatus(error instanceof Error?error.message:"We could not submit your application.");}finally{setApplicationBusy(false);}
  }

  return <div className="careers-page"><ApplicationWithdrawal apiUrl={apiUrl}/><TalentWithdrawal apiUrl={apiUrl}/>
    {selectedSlug ? detailLoading ? <section className="careers-job-state careers-wrap" role="status">Loading role details…</section> : loadError || !selectedJob ? <section className="careers-job-state careers-wrap careers-error" role="alert"><h1>Role unavailable</h1><p>{loadError || "This role is no longer available."}</p><a className="careers-button careers-button-gold" href={siteHref("/careers#open-roles")}>Browse open roles</a></section> : <section className="careers-role-detail careers-wrap"><a className="careers-inline" href={siteHref("/careers#open-roles")}><ArrowDown size={15}/> All open roles</a><div className="careers-role-grid"><article><div className="careers-section-mark"><span>EXAEARN CAREERS</span><i/> {selectedJob.department}</div><h1>{selectedJob.title}</h1><p className="careers-lead">{selectedJob.summary}</p><div className="careers-role-meta"><span>{selectedJob.location}</span><span>{selectedJob.work_type}</span><span>{selectedJob.employment_type || "Employment"}</span></div><h2>About this role</h2><p>{selectedJob.description || selectedJob.summary}</p>{selectedJob.requirements?.length ? <><h2>What we’re looking for</h2><ul>{selectedJob.requirements.map((item)=><li key={item}>{item}</li>)}</ul></> : null}</article><form onSubmit={apply} className="careers-form careers-application-form"><h2>Apply for this role</h2><p>You can apply without an ExaEarn account.</p><label>Full name<input name="full_name" required maxLength={120}/></label><label>Email address<input name="email" type="email" required maxLength={254}/></label><label>Phone (optional)<input name="phone" type="tel" maxLength={40}/></label><label>Professional experience<textarea name="experience" rows={4} maxLength={5000} placeholder="Relevant experience and skills"/></label><div className="careers-form-row"><label>LinkedIn<input name="linkedin_url" type="url" placeholder="https://linkedin.com/in/…"/></label><label>GitHub or portfolio<input name="portfolio_url" type="url" placeholder="https://…"/></label></div><label>CV (PDF, DOC or DOCX, up to 10 MB)<input name="cv" type="file" required accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"/></label><label>Cover letter<textarea name="cover_letter" rows={5} maxLength={10000}/></label>{selectedJob.questions?.map((question)=><label key={question.id}>{question.label}<textarea name={`screening_answers[${question.id}]`} required={question.required} rows={3}/></label>)}<label className="careers-consent"><input name="privacy_consent" type="checkbox" required/><span>I have read the <a href={siteHref("/privacy")}>Privacy notice</a> and consent to processing this application.</span></label><button className="careers-button careers-button-gold" disabled={applicationBusy}>{applicationBusy?"Submitting…":"Submit application"}<ArrowRight size={16}/></button>{applicationStatus?<div role="status" className="careers-form-status">{applicationStatus}</div>:null}</form></div></section> : <>

    <section className="careers-intro careers-wrap" id="culture"><div className="careers-section-mark"><span>01</span><i/> OUR CULTURE</div><div className="careers-intro-grid"><h2>Ambitious ideas.<br/>Grounded in people.</h2><div><p className="careers-lead">We bring different disciplines together to solve meaningful problems with care, curiosity and accountability.</p><p>At ExaEarn, we are building a connected financial technology ecosystem. We value clear thinking, open collaboration, responsible experimentation and a willingness to keep learning as our products and our team evolve.</p><a href={siteHref("/about")} className="careers-inline">Get to know ExaEarn <ArrowUpRight size={15}/></a></div></div></section>

    <section className="careers-values"><div className="careers-wrap"><div className="careers-section-heading"><div className="careers-section-mark"><span>02</span><i/> HOW WE WORK</div><h2>Principles that guide our work.</h2></div><div className="careers-value-list"><article><Lightbulb/><span>01</span><div><h3>Innovation with purpose</h3><p>Explore new ideas in service of real needs and responsible outcomes.</p></div></article><article><ShieldCheck/><span>02</span><div><h3>Integrity in every decision</h3><p>Be honest about what we know, what we are building and what needs care.</p></div></article><article><Globe2/><span>03</span><div><h3>Access through thoughtful design</h3><p>Make our products and the way we work more understandable and inclusive.</p></div></article><article><HeartHandshake/><span>04</span><div><h3>One team, shared ownership</h3><p>Work across boundaries, follow through and help each other do excellent work.</p></div></article></div></div></section>

    <section className="careers-benefits careers-wrap"><div><div className="careers-section-mark"><span>03</span><i/> THE EXPERIENCE</div><h2>Space to do your best work.</h2><p>We are shaping a team where care, clear expectations and meaningful contribution come first.</p></div><div className="careers-benefit-lines">{benefits.map((item) => <div key={item}><CheckCircle2/><span>{item}</span></div>)}</div></section>

    <section className="careers-departments"><div className="careers-wrap"><div className="careers-section-heading"><div className="careers-section-mark"><span>04</span><i/> TEAMS & DEPARTMENTS</div><h2>Many disciplines. A shared direction.</h2><p>Department listings help you find your place. Roles appear only when a verified opening is published.</p></div><div className="careers-department-grid">{departmentOptions.map((item,index)=><div key={item}><small>0{index+1}</small><strong>{item}</strong><ArrowUpRight/></div>)}</div></div></section>

    <section className="careers-openings careers-wrap" id="open-roles"><div className="careers-section-heading"><div className="careers-section-mark"><span>05</span><i/> OPEN POSITIONS</div><h2>Find your next challenge.</h2><p>Only currently published vacancies are listed here. No vacancies or internships are assumed.</p></div><div className="careers-job-tools"><label><Search size={17}/><input value={query} onChange={(event)=>setQuery(event.target.value)} placeholder="Search roles, teams or locations" aria-label="Search open roles"/></label><select value={department} onChange={(event)=>setDepartment(event.target.value)} aria-label="Filter roles by department"><option value="">All departments</option>{departmentOptions.map((item)=><option key={item}>{item}</option>)}</select></div>{loading ? <div className="careers-job-state" role="status">Checking published openings…</div> : loadError ? <div className="careers-job-state careers-error" role="alert">{loadError}</div> : filteredJobs.length ? <div className="careers-job-list">{filteredJobs.map((job)=><a href={siteHref(`/careers/jobs/${encodeURIComponent(job.slug)}`)} key={job.id}><span><small>{job.department} · {job.location} · {job.work_type}</small><strong>{job.title}</strong><em>{job.summary}</em></span><ArrowUpRight/></a>)}</div> : <div className="careers-job-state"><BriefcaseBusiness/><strong>{jobs.length ? "No roles match those filters." : "No open roles right now."}</strong><span>{jobs.length ? "Try another search or department." : "You can still introduce yourself through our talent network below."}</span></div>}</section>

    <section className="careers-internship"><div className="careers-wrap careers-internship-inner"><div><div className="careers-section-mark"><span>06</span><i/> EARLY CAREERS</div><h2>Internships & early careers.</h2><p>We do not advertise internship placements until a programme is approved and open. Join the talent network to share your interests for future opportunities.</p><a href="#talent-network" className="careers-inline">Register your interest <ArrowRight size={15}/></a></div><div className="careers-internship-stamp"><span>LEARN</span><i/><span>CONTRIBUTE</span><i/><span>GROW</span></div></div></section>

    <section className="careers-process careers-wrap"><div className="careers-section-heading"><div className="careers-section-mark"><span>07</span><i/> RECRUITMENT PROCESS</div><h2>A clear, considered process.</h2></div><div className="careers-process-list">{process.map((item,index)=><article key={item}><span>0{index+1}</span><div><strong>{item}</strong><p>{["Tell us about your experience and what interests you.","Our team reviews your application against the published role.","Meet the people you would work with and talk about the work.","Where relevant, complete a role-related exercise with clear guidance.","We share an update and next steps directly with you."][index]}</p></div></article>)}</div></section>

    <section className="careers-faq"><div className="careers-wrap careers-faq-grid"><div><div className="careers-section-mark"><span>08</span><i/> GOOD TO KNOW</div><h2>Questions, answered.</h2><p>We aim to make every step clear and respectful.</p></div><div className="careers-faq-list"><details><summary>Do I need an ExaEarn account to apply?<span>+</span></summary><p>No. Applications and talent network registration are independent of an ExaEarn financial account.</p></details><details><summary>Are remote roles available?<span>+</span></summary><p>Work location and arrangements are stated on each published opening. Please check the role details.</p></details><details><summary>Can I apply for an internship?<span>+</span></summary><p>Only if a specific internship appears among the open positions. We do not promise placements.</p></details><details><summary>How long does the process take?<span>+</span></summary><p>Timing varies by role and stage. The recruitment team will share updates with applicants.</p></details><details><summary>Can I withdraw my application or talent profile?<span>+</span></summary><p>Yes. Use the withdrawal link in your confirmation email or contact recruitment support to request deletion.</p></details></div></div></section>

    <section className="careers-ethics careers-wrap"><ShieldCheck/><div><div className="careers-section-mark"><span>09</span><i/> FAIRNESS & SAFETY</div><h2>Respect, opportunity and transparency.</h2><p>ExaEarn welcomes applicants across backgrounds and abilities. Hiring decisions are based on role requirements, skills and experience. If an accommodation would help you participate, contact the recruitment team through Support.</p><p><strong>Recruitment safety:</strong> Only trust roles published on this page and messages using an official ExaEarn domain. We do not request payment, crypto transfers, passwords or verification codes during recruitment. Report suspicious messages through <a href={siteHref("/support")}>ExaEarn Support</a>.</p></div></section>

    <section className="careers-talent" id="talent-network"><div className="careers-wrap careers-talent-grid"><div><div className="careers-section-mark"><span>10</span><i/> TALENT NETWORK</div><h2>Not seeing your role yet?</h2><p>Share your interests so our recruitment team can consider your profile for future opportunities. Your profile is optional, private and subject to your communication consent.</p><div className="careers-privacy-note"><ShieldCheck/><span>Your documents are stored privately. Recruitment updates are sent only where configured and permitted.</span></div></div><form onSubmit={registerTalent} className="careers-form"><label>Full name<input required maxLength={120} value={talent.full_name} onChange={(e)=>setTalent({...talent,full_name:e.target.value})}/></label><label>Email address<input required type="email" maxLength={254} value={talent.email} onChange={(e)=>setTalent({...talent,email:e.target.value})}/></label><label>Area of interest<select value={talent.department} onChange={(e)=>setTalent({...talent,department:e.target.value})}><option value="">Choose a department</option>{departmentOptions.map((item)=><option key={item}>{item}</option>)}</select></label><div className="careers-form-row"><label>LinkedIn profile<input type="url" value={talent.linkedin_url} onChange={(e)=>setTalent({...talent,linkedin_url:e.target.value})} placeholder="https://linkedin.com/in/…"/></label><label>Portfolio or GitHub<input type="url" value={talent.portfolio_url} onChange={(e)=>setTalent({...talent,portfolio_url:e.target.value})} placeholder="https://…"/></label></div><label className="careers-file">CV (PDF, DOC or DOCX, up to 10 MB)<input type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e)=>setTalent({...talent,cv:e.target.files?.[0]||null})}/></label><label className="careers-consent"><input type="checkbox" required checked={talent.consent} onChange={(e)=>setTalent({...talent,consent:e.target.checked})}/><span>I consent to ExaEarn keeping my profile and contacting me about relevant roles. I can withdraw consent at any time. <a href={siteHref("/privacy")}>Privacy notice</a>.</span></label><button className="careers-button careers-button-gold" disabled={talentBusy}>{talentBusy?"Submitting…":"Join the talent network"}<ArrowRight size={16}/></button>{talentStatus?<div className="careers-form-status" role="status">{talentStatus}{talentWithdrawalToken?<button type="button" className="careers-inline careers-withdraw" onClick={async()=>{const response=await fetch(apiUrl("/api/public/careers/talent/withdraw"),{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({token:talentWithdrawalToken})});const payload=await response.json().catch(()=>({}));setTalentStatus(response.ok?payload.message:payload.message||"Withdrawal could not be completed.");setTalentWithdrawalToken("");}}>Withdraw consent</button>:null}</div>:null}</form></div></section>

    <section className="careers-final"><div className="careers-wrap"><span className="careers-kicker">YOUR NEXT CHAPTER</span><h2>Bring your perspective to ExaEarn.</h2><p>Explore genuine openings, or introduce yourself for a future opportunity.</p><div><a className="careers-button careers-button-gold" href="#open-roles">Explore open roles <ArrowRight size={15}/></a><a className="careers-link" href="#talent-network">Join the talent network <ArrowDown size={14}/></a></div></div></section>
  </>}
  </div>;
}
