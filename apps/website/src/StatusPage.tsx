import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Activity, AlertCircle, ArrowLeft, ArrowUpRight, Bell, Check, Clock3, RefreshCw, ShieldCheck } from "lucide-react";
import "./styles/status.css";

type StatusValue = "OPERATIONAL" | "DEGRADED" | "PARTIAL_OUTAGE" | "MAJOR_OUTAGE" | "MAINTENANCE" | "UNMONITORED";
type ComponentRow = { id: string; name: string; status: StatusValue; checked_at: string | null; uptime: Record<string, number | null>; history: Array<{ at: string; response_time_ms: number | null; samples: number }> };
type Incident = { id: string; slug: string; title: string; summary: string; severity: string; status: string; components: string[]; started_at: string; resolved_at: string | null; duration_seconds: number; updates: Array<{ status: string; message: string; created_at: string }> };
type Maintenance = { id: string; title: string; summary: string; components: string[]; starts_at: string; ends_at: string };
type Payload = { overall_status: StatusValue; monitoring_notice: string | null; as_of: string; components: ComponentRow[]; incidents: Incident[]; maintenance: Maintenance[] };

type Props = { apiUrl: (path: string) => string; siteHref: (path: string) => string; incidentSlug?: string };

const componentNames: Record<string, string> = {
  website: "Website", web_app: "Web App", mobile_api: "Mobile API", authentication: "Authentication", wallets: "Wallets",
  deposits: "Deposits", withdrawals: "Withdrawals", trading: "Trading", p2p: "P2P", gift_cards: "Gift Cards",
  exapay: "ExaPay", notifications: "Notifications", developer_api: "Developer API",
};
const labels: Record<StatusValue, string> = {
  OPERATIONAL: "Operational", DEGRADED: "Degraded performance", PARTIAL_OUTAGE: "Partial outage",
  MAJOR_OUTAGE: "Major outage", MAINTENANCE: "Maintenance", UNMONITORED: "Unmonitored",
};
const periods = ["24h", "7d", "30d"] as const;

function dateTime(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC", timeZoneName: "short" }).format(date);
}
function duration(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  return remaining ? `${hours}h ${remaining}m` : `${hours}h`;
}

export default function StatusPage({ apiUrl, siteHref, incidentSlug }: Props) {
  const [data, setData] = useState<Payload | null>(null);
  const [incident, setIncident] = useState<Incident | null>(null);
  const [period, setPeriod] = useState<(typeof periods)[number]>("24h");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingLink, setPendingLink] = useState<{ action: "verify" | "unsubscribe"; token: string } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    try {
      const path = incidentSlug
        ? `/api/v1/public/status/incidents/${encodeURIComponent(incidentSlug)}`
        : `/api/v1/public/status?period=${period}`;
      const response = await fetch(apiUrl(path), { headers: { Accept: "application/json" }, signal, credentials: "omit" });
      if (!response.ok) throw new Error("Status information is temporarily unavailable.");
      const payload = await response.json();
      if (incidentSlug) setIncident(payload.data as Incident);
      else setData(payload.data as Payload);
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") return;
      setError(caught instanceof Error ? caught.message : "Status information is temporarily unavailable.");
    } finally {
      setLoading(false);
    }
  }, [apiUrl, incidentSlug, period]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    if (incidentSlug) return () => controller.abort();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load, incidentSlug]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verify = params.get("verify");
    const unsubscribe = params.get("unsubscribe");
    const token = verify || unsubscribe;
    if (!token) return;
    params.delete("verify"); params.delete("unsubscribe"); const remainingQuery = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${remainingQuery ? `?${remainingQuery}` : ""}`);
    setPendingLink({ action: verify ? "verify" : "unsubscribe", token });
  }, [apiUrl]);

  const sortedComponents = useMemo(() => data?.components ?? [], [data]);
  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setNotice("");
    try {
      const response = await fetch(apiUrl("/api/v1/public/status/subscriptions"), {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email, consent }), credentials: "omit",
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "We could not save your subscription.");
      setEmail(""); setConsent(false); setNotice("If this address can receive alerts, a confirmation email is on its way.");
    } catch (caught) { setNotice(caught instanceof Error ? caught.message : "We could not save your subscription."); }
    finally { setBusy(false); }
  }
  async function confirmSubscriptionLink() {
    if (!pendingLink) return;
    setBusy(true);
    try {
      const response = await fetch(apiUrl(`/api/v1/public/status/subscriptions/${pendingLink.action}`), {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ token: pendingLink.token }), credentials: "omit",
      });
      if (!response.ok) throw new Error("This link is invalid or has already been used.");
      setPendingLink(null);
      setNotice(pendingLink.action === "verify" ? "Your status alert subscription is confirmed." : "You have been unsubscribed from status alerts.");
    } catch (caught) { setNotice(caught instanceof Error ? caught.message : "We could not process that link."); }
    finally { setBusy(false); }
  }

  if (incidentSlug) return <main className="status-page"><div className="status-wrap status-incident-detail">
    <a className="status-back" href={siteHref("/status")}><ArrowLeft size={15}/> Back to system status</a>
    {loading ? <div className="status-loading" role="status">Loading incident…</div> : error ? <div className="status-error" role="alert">{error}<button onClick={() => { setLoading(true); void load(); }}><RefreshCw size={14}/> Retry</button></div> : incident ? <>
      <span className={`status-pill status-${incident.status.toLowerCase()}`}><span/> {incident.status}</span>
      <p className="status-eyebrow">{incident.severity} INCIDENT · {incident.components.map((key) => componentNames[key] || key).join(", ")}</p>
      <h1>{incident.title}</h1><p className="status-lede">{incident.summary}</p>
      <div className="status-incident-meta"><span>Started <time dateTime={incident.started_at}>{dateTime(incident.started_at)}</time></span>{incident.resolved_at && <span>Duration {duration(incident.duration_seconds)}</span>}</div>
      <section className="status-timeline"><h2>Updates</h2>{incident.updates.map((update, index) => <article key={`${update.created_at}-${index}`}><i aria-hidden="true"/><div><time dateTime={update.created_at}>{dateTime(update.created_at)}</time><h3>{update.status}</h3><p>{update.message}</p></div></article>)}</section>
    </> : <div className="status-empty">This incident could not be found.</div>}
  </div></main>;

  return <main className="status-page"><div className="status-wrap">
    <header className="status-hero"><div><span className="status-eyebrow"><Activity size={14}/> EXAEARN SYSTEM STATUS</span><h1>Service status,<br/><span>clearly communicated.</span></h1><p>Current platform health, incident updates and planned maintenance from ExaEarn Technologies Ltd.</p></div>
      <div className={`status-overall status-${(data?.overall_status ?? "UNMONITORED").toLowerCase()}`} aria-live="polite"><span className="status-indicator"/><div><small>PLATFORM STATUS</small><strong>{labels[data?.overall_status ?? "UNMONITORED"]}</strong><time>{data?.as_of ? `Updated ${dateTime(data.as_of)}` : "Awaiting status data"}</time></div></div>
    </header>
    {data?.monitoring_notice && <div className="status-monitoring-note"><AlertCircle size={17}/><span>{data.monitoring_notice} No uptime or response-time figures are shown without monitoring samples.</span></div>}
    {pendingLink && <div className="status-notice" role="group" aria-label="Confirm status alert preference"><span>Confirm that you want to {pendingLink.action === "verify" ? "subscribe to" : "unsubscribe from"} status alerts.</span><button disabled={busy} onClick={() => void confirmSubscriptionLink()}>{busy ? "Processing…" : "Confirm"}</button></div>}
    {notice && <div className="status-notice" role="status"><Check size={16}/>{notice}<button aria-label="Dismiss notification" onClick={() => setNotice("")}>×</button></div>}
    {error && <div className="status-error" role="alert">{error}<button onClick={() => { setLoading(true); void load(); }}><RefreshCw size={14}/> Retry</button></div>}
    <section className="status-section"><div className="status-section-heading"><div><span className="status-eyebrow">LIVE COMPONENTS</span><h2>Platform services</h2><p>Service states are based on fresh, timestamped monitoring samples.</p></div><button className="status-refresh" onClick={() => { setLoading(true); void load(); }} disabled={loading}><RefreshCw size={15} className={loading ? "status-spinning" : ""}/> Refresh</button></div>
      {loading && !data ? <div className="status-loading" role="status">Loading verified status data…</div> : <div className="status-components">{sortedComponents.map((item) => <article key={item.id} className="status-component"><div className={`status-dot status-dot-${item.status.toLowerCase()}`} aria-hidden="true"/><div className="status-component-main"><strong>{item.name}</strong><span className={`status-text status-text-${item.status.toLowerCase()}`}>{labels[item.status]}</span></div><span className="status-component-time">{item.checked_at ? `Checked ${dateTime(item.checked_at)}` : "No recent monitoring sample"}</span></article>)}</div>}
    </section>
    <section className="status-section status-history-section"><div className="status-section-heading"><div><span className="status-eyebrow">SERVICE HISTORY</span><h2>Uptime & response time</h2><p>Calculated from collected checks. Missing intervals are not counted as operational.</p></div><div className="status-periods" aria-label="History period">{periods.map((item) => <button key={item} className={period === item ? "active" : ""} aria-pressed={period === item} onClick={() => setPeriod(item)}>{item}</button>)}</div></div>
      {loading && !data ? <div className="status-loading">Loading service history…</div> : <div className="status-history-grid">{sortedComponents.map((item) => <article className="status-history-row" key={item.id}><div className="status-history-name"><strong>{item.name}</strong><span>{item.uptime[period] == null ? "No history available" : `${item.uptime[period]?.toFixed(3)}% sampled uptime`}</span></div><div className="status-bars" aria-label={`${item.name} response time history`}>
          {item.history.map((bucket, index) => <span key={`${bucket.at}-${index}`} title={`${dateTime(bucket.at)} · ${bucket.samples ? `${bucket.response_time_ms ?? "—"} ms average response` : "No sample"}`} className={bucket.samples ? "has-sample" : "no-sample"} style={bucket.samples && bucket.response_time_ms !== null ? { height: `${Math.max(18, Math.min(100, 100 - bucket.response_time_ms / 20))}%` } : undefined}/>)}</div><small>Response time (ms) · blank means no sample</small></article>)}</div>}
    </section>
    {data?.maintenance.length ? <section className="status-section"><div className="status-section-heading"><div><span className="status-eyebrow">PLANNED WORK</span><h2>Scheduled maintenance</h2></div></div><div className="status-notice-list">{data.maintenance.map((item) => <article key={item.id}><Clock3 size={18}/><div><h3>{item.title}</h3><p>{item.summary}</p><span>{item.components.map((key) => componentNames[key] || key).join(" · ")}</span><time>{dateTime(item.starts_at)} — {dateTime(item.ends_at)}</time></div></article>)}</div></section> : null}
    <section className="status-section"><div className="status-section-heading"><div><span className="status-eyebrow">TRANSPARENCY</span><h2>Incident history</h2><p>Updates are published by authorized ExaEarn operations staff.</p></div></div>
      {!data?.incidents.length && !loading ? <div className="status-empty"><ShieldCheck size={20}/><span>No published incidents in the current history.</span></div> : <div className="status-incidents">{data?.incidents.map((item) => <article key={item.id} className="status-incident"><div className="status-incident-top"><span className={`status-pill status-${item.status.toLowerCase()}`}><span/>{item.status}</span><small>{item.severity} · {item.components.map((key) => componentNames[key] || key).join(", ")}</small></div><h3><a href={siteHref(`/status/incidents/${encodeURIComponent(item.slug)}`)}>{item.title}<ArrowUpRight size={15}/></a></h3><p>{item.summary}</p><div><time dateTime={item.started_at}>Started {dateTime(item.started_at)}</time>{item.resolved_at && <span>Duration {duration(item.duration_seconds)}</span>}</div>{item.updates.length > 0 && <blockquote>{item.updates[item.updates.length - 1].message}<small>{dateTime(item.updates[item.updates.length - 1].created_at)}</small></blockquote>}</article>)}</div>}
    </section>
    <section className="status-subscribe"><div className="status-subscribe-copy"><span className="status-eyebrow"><Bell size={14}/> STATUS ALERTS</span><h2>Get incident updates by email.</h2><p>Subscribe for incident and scheduled maintenance notifications. Confirm your address before alerts begin; unsubscribe at any time.</p></div>
      <form onSubmit={subscribe}><label htmlFor="status-email">Email address</label><div className="status-email-row"><input id="status-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com"/><button disabled={busy || !consent}>{busy ? "Sending…" : "Subscribe"}</button></div><label className="status-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)}/><span>I agree to receive ExaEarn incident and maintenance emails. I can unsubscribe at any time.</span></label></form>
    </section>
    <footer className="status-footnote">Status information is based on monitoring samples and published operational updates. It may not reflect every user or third-party provider experience.<nav><a href={siteHref("/security")}>Security Centre</a><a href={siteHref("/support")}>Help & Support</a></nav></footer>
  </div></main>;
}

