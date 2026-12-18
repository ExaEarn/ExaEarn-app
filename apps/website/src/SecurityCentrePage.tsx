import { useEffect, useState, type FormEvent } from "react";
import { Activity, ArrowRight, Bell, CheckCircle2, ChevronDown, CircleHelp, Clock3, ExternalLink, Fingerprint, KeyRound, LockKeyhole, Mail, MonitorSmartphone, RefreshCw, Shield, ShieldAlert, ShieldCheck, Smartphone, Wifi, XCircle } from "lucide-react";
import "./styles/security-centre.css";

type Props = { apiUrl: (path: string) => string; siteHref: (path: string) => string; appUrl: (path: string) => string };
type Advisory = { id: number; slug: string; title: string; summary?: string; category?: string | { name?: string }; updated_at?: string; published_at?: string };
const controls = [
  { icon: LockKeyhole, title: "Password-based sign-in", status: "Implemented", copy: "Account sign-in uses password verification. Choose a unique password and never reuse one from another service." },
  { icon: Fingerprint, title: "Two-factor authentication", status: "Available in account settings", copy: "Accounts can enable authenticator-code verification. It is not automatically enabled for every account." },
  { icon: MonitorSmartphone, title: "Sessions and devices", status: "Implemented", copy: "The authenticated Security Center lists account sessions and login-device records and supports server-side session revocation." },
  { icon: Activity, title: "Security activity", status: "Implemented", copy: "The account Security Center can display security events recorded by the account API." },
  { icon: ShieldCheck, title: "Sensitive-action reauthentication", status: "Implemented for supported actions", copy: "Session revocation and other sensitive account actions require password reauthentication; MFA is checked when enabled." },
  { icon: Bell, title: "Login alerts and withdrawal allowlisting", status: "Not available in this web client", copy: "The current web client does not expose configurable login-alert delivery or withdrawal-address allowlisting." },
];
const faqs = [
  ["I think my account has been compromised. What should I do?", "Open the ExaEarn app from the official site, change your password, review and revoke unfamiliar sessions in Settings → Security Center, and contact Support. If you cannot sign in, use the official account recovery flow. Never share an OTP, password, PIN, private key or recovery phrase."],
  ["What should I do about a transaction I do not recognize?", "Contact ExaEarn Support promptly through the official Help Center or your authenticated support area. Include the transaction reference if available. Do not post account or transaction details publicly, and do not send funds to anyone offering recovery services."],
  ["How can I tell whether a message is really from ExaEarn?", "Check the domain carefully and navigate to the website directly instead of following unexpected links. ExaEarn Support will not ask for your password, one-time code, PIN, private key or recovery phrase. Treat urgent requests to transfer funds as suspicious."],
  ["I lost a device that was signed in. What can I do?", "From a trusted device, open Settings → Security Center, review active sessions and revoke the missing device session. Change your password if the device may have been unlocked or compromised, and contact Support if you cannot access the account."],
  ["How do I report a security vulnerability?", "Use the private disclosure form below. Do not include passwords, authentication codes, private keys, recovery phrases, personal account records or data belonging to other people. ExaEarn does not publish incoming reports."],
] as const;

export default function SecurityCentrePage({ apiUrl, siteHref, appUrl }: Props) {
  const [updates, setUpdates] = useState<Advisory[]>([]);
  const [updatesLoading, setUpdatesLoading] = useState(true);
  const [updatesError, setUpdatesError] = useState("");
  const [form, setForm] = useState({ name: "", email: "", affected_url: "", component: "", severity: "UNSURE", description: "", website: "" });
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState("");
  const [reference, setReference] = useState("");

  const loadUpdates = async () => {
    setUpdatesLoading(true); setUpdatesError("");
    try {
      const response = await fetch(apiUrl("/api/v1/support/knowledge-base?q=security&locale=en"), { headers: { Accept: "application/json" }, credentials: "omit" });
      if (!response.ok) throw new Error("Published security guidance is temporarily unavailable.");
      const payload = await response.json();
      const list = Array.isArray(payload?.data?.data) ? payload.data.data : Array.isArray(payload?.data) ? payload.data : [];
      setUpdates(list.filter((item: Advisory) => String(typeof item.category === "string" ? item.category : item.category?.name || "").toLowerCase() === "security"));
    } catch (cause) { setUpdatesError(cause instanceof Error ? cause.message : "Published security guidance is temporarily unavailable."); setUpdates([]); }
    finally { setUpdatesLoading(false); }
  };

  useEffect(() => { void loadUpdates(); }, [apiUrl]);
  const setField = (field: keyof typeof form, value: string) => setForm((previous) => ({ ...previous, [field]: value }));
  const submitReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setFormError(""); setReference("");
    if (!form.email.trim() || (!form.affected_url.trim() && !form.component.trim()) || form.description.trim().length < 40) {
      setFormError("Enter a contact email, an affected URL or component, and at least 40 characters describing the issue."); return;
    }
    if (form.affected_url && !/^https:\/\//i.test(form.affected_url)) { setFormError("Use an https:// URL, or describe the affected component instead."); return; }
    setSending(true);
    try {
      const response = await fetch(apiUrl("/api/v1/security/disclosures"), { method: "POST", credentials: "omit", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "The report could not be submitted. Please try again or contact Support.");
      setReference(payload?.data?.reference || "Received");
      setForm({ name: "", email: "", affected_url: "", component: "", severity: "UNSURE", description: "", website: "" });
    } catch (cause) { setFormError(cause instanceof Error ? cause.message : "The report could not be submitted. Please try again or contact Support."); }
    finally { setSending(false); }
  };

  return <div className="security-centre">
    <section className="sc-hero"><div className="sc-wrap"><span className="sc-eyebrow"><i/> EXAEARN SECURITY CENTRE</span><h1>Your assets. Your data.<br/><em>Our commitment.</em></h1><p>We work to protect accounts, transactions and personal information through access controls, account safeguards and responsible handling of reports. Security is a shared responsibility, and no online service can remove every risk.</p><div className="sc-hero-actions"><a href="#account-protection">Protect your account <ArrowRight size={15}/></a><a className="sc-text-link" href="#disclosure">Report a vulnerability</a></div><div className="sc-status-note"><ShieldCheck size={16}/> Capability descriptions below distinguish current app controls from unavailable features.</div></div><div className="sc-hero-art" aria-hidden="true"><div className="sc-orbit sc-orbit-a"/><div className="sc-orbit sc-orbit-b"/><div className="sc-shield"><Shield size={88} strokeWidth={1}/><LockKeyhole size={26}/></div><span className="sc-orbit-label">ACCOUNT · ACCESS · CONTROL</span></div></section>

    <section className="sc-section sc-wrap" id="infrastructure"><div className="sc-heading"><span className="sc-eyebrow">01 / SECURITY INFRASTRUCTURE</span><h2>Clear about what is<br/><em>in place today.</em></h2><p>We describe only controls supported by the current application and API. Details that are not verified here are not presented as deployed capabilities.</p></div><div className="sc-control-grid">{[
      ["Authentication", "Password verification and optional authenticator-based two-factor authentication are implemented in the account API."],
      ["Access controls", "Protected account and administrative actions use authenticated routes and authorization checks."],
      ["Session controls", "Authenticated users can review and revoke active sessions through the account Security Center."],
      ["API protections", "Sensitive API routes use authentication, validation and route-level throttling where configured."],
      ["Monitoring", "Security events and risk signals are recorded by backend services; operational review is access controlled."],
      ["Encryption & infrastructure", "Encryption scope, independent assessments, certifications and infrastructure controls are not detailed here without current verification."],
    ].map(([title,copy],index)=><article key={title}><span className="sc-control-index">0{index+1}</span><ShieldCheck size={18}/><h3>{title}</h3><p>{copy}</p><small>{index<5?"Implemented control":"Public details not verified"}</small></article>)}</div></section>

    <section className="sc-band" id="account-protection"><div className="sc-wrap sc-band-inner"><div><span className="sc-eyebrow">02 / ACCOUNT PROTECTION</span><h2>Keep control of<br/><em>your sign-in.</em></h2><p>Enable two-factor authentication and review your active sessions in the authenticated app. The app’s security controls require you to sign in.</p><a className="sc-button" href={appUrl("/")}>Open ExaEarn app <ExternalLink size={14}/></a><small>In the app, open Settings → Security Center.</small></div><div className="sc-account-list">{controls.map(({icon:Icon,title,status,copy})=><article key={title}><Icon size={18}/><div><h3>{title}</h3><p>{copy}</p><small className={status.startsWith("Not")?"sc-unavailable":""}>{status}</small></div></article>)}</div></div></section>

    <section className="sc-section sc-wrap"><div className="sc-heading"><span className="sc-eyebrow">03 / ASSETS & TRANSACTIONS</span><h2>Confirm every<br/><em>important action.</em></h2><p>Use the transaction details shown in your authenticated flow and verify the destination, asset and network before confirming.</p></div><div className="sc-transaction-grid">{[[KeyRound,"Sensitive actions","Password reauthentication is required for supported session-security actions. Some financial actions may require an enabled second factor."],[Wifi,"Transfers & networks","Blockchain transfers can be irreversible. Verify the destination address and selected network; confirmation depends on the relevant blockchain and service."],[ShieldAlert,"Risk review","Backend services include withdrawal security checks and risk-review controls. Exact checks and processing times may vary by transaction."],[XCircle,"No unsupported guarantees","We do not claim insurance, proof of reserves, cold-storage percentages, custody guarantees or independent security audits here."]].map(([Icon,title,copy])=><article key={String(title)}><Icon size={19}/><h3>{String(title)}</h3><p>{String(copy)}</p></article>)}</div></section>

    <section className="sc-privacy"><div className="sc-wrap"><div><span className="sc-eyebrow">04 / PRIVACY & DATA</span><h2>Personal information<br/>deserves care.</h2><p>Account, verification, transaction and support information is handled under the applicable privacy documentation and service controls. Review the Privacy Notice for the current document status and data-rights information.</p><a href={siteHref("/privacy")}>Read the Privacy Notice <ArrowRight size={15}/></a></div><div className="sc-privacy-mark"><LockKeyhole size={30}/><span>ACCESS<br/>LIMITED BY ROLE</span></div></div></section>

    <section className="sc-section sc-wrap" id="disclosure"><div className="sc-heading"><span className="sc-eyebrow">05 / RESPONSIBLE DISCLOSURE</span><h2>Help us investigate<br/><em>a security issue.</em></h2><p>Submit a private report for ExaEarn’s security-operations queue. We do not publish reports. Do not include account passwords, one-time codes, private keys, recovery phrases or other people’s personal data. No response or resolution timeline is promised.</p></div><form className="sc-report-form" onSubmit={submitReport}>
      <div className="sc-form-top"><Shield size={20}/><div><strong>Private vulnerability report</strong><small>Encrypted report details · restricted security-operations access</small></div></div>
      <div className="sc-form-grid"><label>Name <span>(optional)</span><input value={form.name} onChange={(event)=>setField("name",event.target.value)} maxLength={120} autoComplete="name"/></label><label>Email for follow-up<input type="email" value={form.email} onChange={(event)=>setField("email",event.target.value)} maxLength={254} required autoComplete="email"/></label><label>Affected URL<input type="url" placeholder="https://exaearn.com/..." value={form.affected_url} onChange={(event)=>setField("affected_url",event.target.value)} maxLength={2048}/></label><label>Or component<input value={form.component} onChange={(event)=>setField("component",event.target.value)} maxLength={300} placeholder="Page, feature or API area"/></label><label>Estimated severity<select value={form.severity} onChange={(event)=>setField("severity",event.target.value)}><option value="UNSURE">I’m not sure</option><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option></select></label><label className="sc-honeypot" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={(event)=>setField("website",event.target.value)}/></label><label className="sc-wide">Detailed description<textarea value={form.description} onChange={(event)=>setField("description",event.target.value)} minLength={40} maxLength={10000} required rows={6} placeholder="Describe the behavior, impact and safe reproduction steps. Do not include secrets or personal account data."/><small>{form.description.length}/10000 characters</small></label></div>
      <p className="sc-report-privacy">By submitting, you authorize ExaEarn to use this information to assess and respond to your report. Contact details and report content are encrypted at rest in the disclosure record and visible only through the restricted security-operations API. See the <a href={siteHref("/privacy")}>Privacy Notice</a>.</p>
      {formError?<p className="sc-form-error" role="alert">{formError}</p>:null}{reference?<p className="sc-form-success" role="status"><CheckCircle2 size={17}/> Report received. Reference: <strong>{reference}</strong>. Keep this reference for follow-up.</p>:null}
      <button className="sc-submit" disabled={sending}>{sending?"Submitting securely…":"Submit private report"}<ArrowRight size={15}/></button>
    </form></section>

    <section className="sc-best-practices"><div className="sc-wrap"><div className="sc-heading"><span className="sc-eyebrow">06 / SECURITY BEST PRACTICES</span><h2>Small habits make<br/><em>a meaningful difference.</em></h2></div><div className="sc-practice-list">{[["Use a unique password","Use a long, unique password and a password manager. Never reuse a password from another site."],["Enable MFA","Enable authenticator-based two-factor authentication in your signed-in Security Center where available."],["Stop and verify","Open ExaEarn by typing the official domain yourself. Check spelling and do not trust urgent messages or sponsored links automatically."],["Protect recovery details","Never share a password, one-time code, PIN, private key or recovery phrase with anyone claiming to be support."],["Review sessions","Periodically review devices and sessions; revoke any you do not recognize, then change your password from a trusted device."],["Beware of recovery scams","No one can guarantee recovery of a transfer. Do not pay strangers or share remote access to your device."]].map(([title,copy],index)=><article key={title}><span>0{index+1}</span><div><h3>{title}</h3><p>{copy}</p></div></article>)}</div></div></section>

    <section className="sc-section sc-wrap" id="updates"><div className="sc-updates-heading"><div><span className="sc-eyebrow">07 / SECURITY UPDATES</span><h2>Published security guidance.</h2><p>Items below come from ExaEarn’s published Help Center articles in the Security category. They are guidance, not incident advisories.</p></div><button onClick={()=>void loadUpdates()} disabled={updatesLoading} aria-label="Refresh published security guidance"><RefreshCw size={15}/></button></div>
      {updatesLoading?<div className="sc-updates-state" role="status"><Clock3 size={16}/> Loading published security guidance…</div>:null}
      {updatesError?<div className="sc-updates-state sc-update-error" role="alert">{updatesError}<button onClick={()=>void loadUpdates()}>Retry</button></div>:null}
      {!updatesLoading&&!updatesError&&!updates.length?<div className="sc-updates-state"><Bell size={17}/><span><strong>No published security updates are available.</strong><small>When ExaEarn publishes Security-category guidance in the Help Center, it will appear here.</small></span></div>:null}
      {updates.length?<div className="sc-update-list">{updates.map((item)=><a key={item.id} href={siteHref(`/support/articles/${encodeURIComponent(item.slug)}`)}><span><small>{typeof item.category === "string" ? item.category : item.category?.name || "Security guidance"}</small><strong>{item.title}</strong><p>{item.summary||"Open the published Help Center article for details."}</p></span><span className="sc-update-date">{item.updated_at?new Date(item.updated_at).toLocaleDateString():item.published_at?new Date(item.published_at).toLocaleDateString():"Published"}<ArrowRight size={14}/></span></a>)}</div>:null}
    </section>

    <section className="sc-faq"><div className="sc-wrap sc-faq-inner"><div><span className="sc-eyebrow">08 / SECURITY FAQ</span><h2>When something<br/><em>doesn’t feel right.</em></h2><a href={siteHref("/support")}>Visit official Help Center <ArrowRight size={15}/></a></div><div className="sc-faq-list">{faqs.map(([question,answer])=><details key={question}><summary>{question}<ChevronDown size={16}/></summary><p>{answer}</p></details>)}</div></div></section>

    <section className="sc-contact sc-wrap"><div><Mail size={20}/><div><span className="sc-eyebrow">OFFICIAL HELP & CONTACT</span><h2>Need account-specific help?</h2><p>Use the official Help Center for account access, suspicious activity and support requests.</p></div></div><a href={siteHref("/support")}>Open Help Center <ArrowRight size={15}/></a></section>
    <footer className="sc-footnote"><CircleHelp size={14}/> Security practices evolve. This page does not disclose sensitive technical controls or guarantee that every threat can be prevented.</footer>
  </div>;
}

