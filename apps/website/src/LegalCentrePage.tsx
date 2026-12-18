import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Download, FileText, Search, ShieldCheck } from "lucide-react";
import "./styles/legal-centre.css";

type LegalSection = { title: string; body: string };
type LegalDocument = {
  id: number; slug: string; title: string; category: string; description: string;
  version: string | null; region_code: string; status: string; effective_at: string | null;
  published_at?: string | null; is_review_draft: boolean; review_notice: string;
  content: { sections: LegalSection[] };
  history: Array<{ id: number; version: string; region_code: string; status: string; effective_at: string | null }>;
};
type Props = { apiUrl: (path: string) => string; siteHref: (path: string) => string; slug: string };

const docs = [
  ["terms", "Terms of Service", "Core terms", "/terms"], ["privacy", "Privacy Notice", "Privacy", "/privacy"],
  ["risk-disclosure", "Risk Disclosure", "Risk", "/risk-disclosure"], ["trading-rules", "Trading Rules", "Trading", "/trading-rules"],
  ["acceptable-use", "Acceptable Use", "Conduct", "/acceptable-use"], ["aml-kyc", "AML & Identity Verification", "Compliance", "/legal/aml-kyc"],
  ["fees", "Fees & Charges", "Financial services", "/legal/fees"], ["custody", "Custody & Asset Safeguards", "Custody", "/legal/custody"],
  ["withdrawals", "Withdrawals", "Financial services", "/legal/withdrawals"], ["p2p-disputes", "P2P Trading & Disputes", "P2P", "/legal/p2p-disputes"],
  ["exapay", "ExaPay Service Terms", "Payments", "/legal/exapay"], ["exacard", "ExaCard Service Terms", "Cards", "/legal/exacard"],
  ["token-creation", "Token Creation & Distribution", "Digital assets", "/legal/token-creation"], ["rewards", "Rewards & Earn Disclosure", "Rewards", "/legal/rewards"],
  ["ai-tools", "AI Tools Disclosure", "Technology", "/legal/ai-tools"], ["third-party-providers", "Third-Party Providers", "Providers", "/legal/third-party-providers"],
  ["complaints", "Complaints Procedure", "Support", "/legal/complaints"],
] as const;

const fallbackSections = [
  ["Scope and purpose", "REVIEW DRAFT — This section is an editorial outline only. Qualified counsel must confirm the applicable policy, product operation, provider roles, jurisdictional requirements and final wording before publication."],
  ["ExaEarn-specific terms", "Review draft: add verified company details and service-specific terms after product, compliance and qualified legal review. Do not treat this outline as an operative policy."],
  ["User rights and responsibilities", "Review draft: confirm the responsibilities, rights, remedies and customer contact channels that apply to the relevant service and region."],
  ["Availability, providers and changes", "Review draft: confirm regional eligibility, third-party roles, service limitations, effective-date notice and version-change procedures before publication."],
] as const;

const fallback = (slug: string): LegalDocument => {
  const item = docs.find(([key]) => key === slug) ?? docs[0];
  return { id: 0, slug: item[0], title: item[1], category: item[2], description: "Review draft requiring qualified legal approval before publication.", version: "0.1-review-draft", region_code: "GLOBAL", status: "REVIEW_DRAFT", effective_at: null, is_review_draft: true, review_notice: "Review draft only. This content has not received qualified legal approval and is not published as an operative policy.", content: { sections: fallbackSections.map(([title, body]) => ({ title, body })) }, history: [] };
};

function routeFor(slug: string): string { return docs.find(([key]) => key === slug)?.[3] ?? "/legal"; }
function displayDate(value?: string | null): string { return value ? new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(value)) : "Not effective — review draft"; }
function printDocument(document: LegalDocument): void {
  const popup = window.open("", "_blank");
  if (!popup) return;
  const escape = (value: string) => value.replace(/[&<>\"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[character] ?? character);
  const sections = document.content?.sections ?? [];
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escape(document.title)} — ${escape(document.version ?? "Review draft")}</title><style>
    @page{size:A4;margin:20mm}*{box-sizing:border-box}body{font:11pt/1.65 Arial,sans-serif;color:#17202b;max-width:760px;margin:0 auto}header{border-bottom:2px solid #b99a58;padding-bottom:18px;margin-bottom:22px}header small{letter-spacing:.14em;color:#80652d;font-weight:bold;text-transform:uppercase}h1{font-size:26pt;line-height:1.15;margin:10px 0}h2{font-size:15pt;margin:24px 0 8px;break-after:avoid}p{white-space:pre-wrap;margin:0 0 12px}.metadata{display:flex;gap:22px;flex-wrap:wrap;color:#485568;font-size:9pt}.notice{padding:12px 14px;border:1px solid #b99a58;background:#fbf7ec;margin:18px 0;color:#473a1e;font-size:9pt}.notice strong{display:block;margin-bottom:3px}.section{break-inside:avoid;margin:22px 0}footer{border-top:1px solid #ccd2db;padding-top:12px;margin-top:32px;color:#5e6875;font-size:9pt}@media print{a{color:inherit;text-decoration:none}}
  </style></head><body><header><small>ExaEarn · Legal Centre</small><h1>${escape(document.title)}</h1><p>${escape(document.description)}</p><div class="metadata"><span>Version: ${escape(document.version ?? "Review draft")}</span><span>Region: ${escape(document.region_code)}</span><span>Status: ${escape(document.is_review_draft ? "Review draft" : "Published")}</span><span>Effective: ${escape(displayDate(document.effective_at))}</span></div></header>${document.is_review_draft ? `<div class="notice"><strong>Review draft — not an operative policy</strong>${escape(document.review_notice)}</div>` : ""}${sections.map((section, index) => `<section class="section"><h2>${String(index + 1).padStart(2, "0")} · ${escape(section.title)}</h2><p>${escape(section.body)}</p></section>`).join("")}<footer>ExaEarn · ${escape(document.title)} · ${escape(document.version ?? "Review draft")} · ${escape(document.region_code)}</footer><script>window.addEventListener('load',()=>window.print());</script></body></html>`;
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
}

export default function LegalCentrePage({ apiUrl, siteHref, slug }: Props) {
  const [directory, setDirectory] = useState<LegalDocument[]>(docs.map(([key]) => fallback(key)));
  const [document, setDocument] = useState<LegalDocument | null>(null);
  const [search, setSearch] = useState("");
  const [versionId, setVersionId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const overview = slug === "overview";

  useEffect(() => {
    const controller = new AbortController();
    fetch(apiUrl("/api/v1/public/legal/documents"), { headers: { Accept: "application/json" }, signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("Legal documents are temporarily unavailable.")))
      .then((payload) => { if (Array.isArray(payload.data) && payload.data.length) setDirectory(payload.data); })
      .catch((error: unknown) => { if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Legal documents are temporarily unavailable."); });
    return () => controller.abort();
  }, [apiUrl]);

  useEffect(() => {
    if (overview) { setDocument(null); setLoading(false); return; }
    const controller = new AbortController();
    const version = versionId ? `?version_id=${encodeURIComponent(versionId)}` : "";
    setLoading(true); setLoadError("");
    fetch(apiUrl(`/api/v1/public/legal/documents/${encodeURIComponent(slug)}${version}`), { headers: { Accept: "application/json" }, signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("This policy is not available in the selected region.")))
      .then((payload) => { if (payload.data) setDocument(payload.data); else setDocument(fallback(slug)); })
      .catch((error: unknown) => { if (!controller.signal.aborted) { setDocument(fallback(slug)); setLoadError(error instanceof Error ? error.message : "Legal documents are temporarily unavailable."); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [apiUrl, overview, slug, versionId]);

  const filteredDocuments = useMemo(() => directory.filter((item) => `${item.title} ${item.category} ${item.description}`.toLowerCase().includes(search.trim().toLowerCase())), [directory, search]);
  const filteredSections = useMemo(() => (document?.content?.sections ?? []).filter((section) => `${section.title} ${section.body}`.toLowerCase().includes(search.trim().toLowerCase())), [document, search]);

  return <div className="legal-centre">
    <header className="legal-hero"><div className="legal-shell"><a className="legal-back" href={siteHref("/")}><ArrowLeft size={14}/> EXAEARN</a><span className="legal-kicker"><i/> A CLEARER VIEW OF OUR POLICIES</span><h1>Legal <em>Centre.</em></h1><p>Review ExaEarn’s service policies, their versions and effective dates in one place.</p><div className="legal-hero-note"><ShieldCheck size={15}/> All documents shown below are marked as review drafts until qualified legal approval and publication.</div></div></header>

    <div className="legal-shell legal-layout">
      <aside className="legal-sidebar" aria-label="Legal documents">
        <label className="legal-search"><Search size={15}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search policies or sections" aria-label="Search policies or sections"/></label>
        <div className="legal-mobile-nav"><label htmlFor="legal-doc-select">Choose a policy</label><select id="legal-doc-select" value={overview ? "overview" : slug} onChange={(event) => { const next = event.target.value; window.location.assign(siteHref(next === "overview" ? "/legal" : routeFor(next))); }}><option value="overview">Legal Centre overview</option>{docs.map(([key,title]) => <option key={key} value={key}>{title}</option>)}</select></div>
        <nav className="legal-nav"><a className={overview ? "active" : ""} href={siteHref("/legal")}>Centre overview <ArrowRight size={13}/></a>{filteredDocuments.map((item) => <a key={item.slug} className={!overview && item.slug === slug ? "active" : ""} href={siteHref(routeFor(item.slug))}><span><small>{item.category}</small><b>{item.title}</b></span>{!item.is_review_draft ? <i aria-label="Published"/> : null}</a>)}</nav>
        <div className="legal-sidebar-note"><FileText size={15}/><p>Policies may vary by region and service. Check each document’s status and effective date.</p></div>
      </aside>

      <main className="legal-document-area">
        {overview ? <>
          <div className="legal-document-heading"><span className="legal-kicker legal-kicker-dark">EXAEARN POLICY LIBRARY</span><h2>Understand the<br/><em>services you use.</em></h2><p>Browse our general terms, privacy and risk information, alongside policies for specific ExaEarn services.</p><div className="legal-draft-banner"><ShieldCheck size={17}/><div><strong>Legal review is pending</strong><p>These pages are working review drafts—not operative terms. Qualified legal approval is required before publication.</p></div></div></div>
          <div className="legal-library">{filteredDocuments.map((item) => <a key={item.slug} href={siteHref(routeFor(item.slug))}><span>{item.category}</span><h3>{item.title}</h3><p>{item.description}</p><small>{item.version ?? "Review draft"} · {item.is_review_draft ? "Review draft" : `Effective ${displayDate(item.effective_at)}`}</small><ArrowRight size={15}/></a>)}</div>
          {filteredDocuments.length === 0 ? <div className="legal-empty">No policies match “{search}”. Try another search.</div> : null}
        </> : <>
          {loading ? <div className="legal-state">Loading the current document…</div> : null}
          {loadError ? <div className="legal-inline-error" role="status">{loadError} Showing the latest available review draft.</div> : null}
          {document ? <>
            <div className="legal-document-heading">
              <div className="legal-document-topline"><span className="legal-kicker legal-kicker-dark">{document.category}</span><span className={`legal-status ${document.is_review_draft ? "draft" : "published"}`}>{document.is_review_draft ? "Review draft" : "Published"}</span></div>
              <h2>{document.title.split(" ").slice(0, -1).join(" ")} <em>{document.title.split(" ").slice(-1)}</em></h2>
              <p>{document.description}</p>
              <div className="legal-version-bar"><span><small>VERSION</small><b>{document.version ?? "Review draft"}</b></span><span><small>REGION</small><b>{document.region_code}</b></span><span><small>EFFECTIVE DATE</small><b>{displayDate(document.effective_at)}</b></span><button type="button" onClick={() => printDocument(document)}><Download size={14}/> Save full version as PDF</button></div>
              {document.history?.length > 0 ? <label className="legal-history">Version history<select value={versionId} onChange={(event) => setVersionId(event.target.value)}><option value="">Latest version</option>{document.history.map((item) => <option key={item.id} value={item.id}>{item.version} · {item.region_code} · {item.status.replaceAll("_", " ")}</option>)}</select></label> : null}
              {document.is_review_draft ? <div className="legal-draft-banner"><ShieldCheck size={17}/><div><strong>Review draft — not an operative policy</strong><p>{document.review_notice}</p></div></div> : null}
            </div>
            <div className="legal-table-of-contents"><span>IN THIS DOCUMENT</span>{filteredSections.map((section, index) => <a key={section.title} href={`#legal-section-${index + 1}`}><b>{String(index + 1).padStart(2, "0")}</b>{section.title}<ArrowRight size={13}/></a>)}{filteredSections.length === 0 ? <small>No sections match “{search}”.</small> : null}</div>
            <article className="legal-content" aria-busy={loading}>{filteredSections.map((section, index) => <section id={`legal-section-${index + 1}`} key={section.title}><span>{String(index + 1).padStart(2, "0")}</span><div><h3>{section.title}</h3><p>{section.body}</p></div></section>)}</article>
            <footer className="legal-doc-footer"><span>Last reviewed: {document.published_at ? displayDate(document.published_at) : "Pending qualified legal review"}</span><span>Questions? <a href={siteHref("/legal/complaints")}>Contact ExaEarn support</a></span></footer>
          </> : null}
        </>}
      </main>
    </div>
  </div>;
}

