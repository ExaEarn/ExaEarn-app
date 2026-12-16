import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Blocks,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  FileText,
  Landmark,
  Leaf,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sprout,
  Truck,
  Users,
  Warehouse,
  X,
} from "lucide-react";
import "./styles/public-agriculture.css";

type PublicAgricultureProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  routePath: string;
};

type Share = {
  total_shares?: number;
  shares_available?: number;
  price_per_share?: string | number;
  token_symbol?: string;
  ownership_model?: string;
};

type Project = {
  id: number;
  project_name: string;
  location?: string;
  crop_type?: string;
  farm_size?: string | number;
  farm_size_unit?: string;
  investment_target?: string | number;
  currency?: string;
  duration?: number;
  duration_unit?: string;
  status?: string;
  verification_status?: string;
  legal_status?: string;
  public_funding_enabled?: boolean;
  economic_type?: string;
  product_type?: string;
  expected_yield?: string | number;
  yield_unit?: string;
  funding_deadline?: string;
  verification_documents?: unknown;
  risk_disclosures?: unknown;
  share?: Share;
  produce_updates?: Array<{ id: number; growth_stage?: string; update_description?: string; recorded_at?: string; verification_status?: string }>;
};

type ProjectsPayload = {
  data?: { data?: Project[] };
};

function normalizedProjects(payload: ProjectsPayload): Project[] {
  return Array.isArray(payload.data?.data) ? payload.data.data : [];
}

function formatNumber(value: string | number | undefined) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number.toLocaleString("en-US", { maximumFractionDigits: 8 }) : "Not published";
}

function projectStatus(project: Project) {
  const status = (project.status || "draft").toUpperCase();
  const map: Record<string, string> = {
    OPEN: "Open",
    FUNDED: "Fully Funded",
    ACTIVE: "In Progress",
    HARVEST_PENDING: "In Progress",
    HARVESTED: "In Progress",
    CLOSED: "Completed",
    CANCELLED: "Suspended",
  };
  if (status === "DRAFT") return "Upcoming";
  return map[status] || status;
}

export default function PublicAgriculturePage({ apiBaseUrl, appUrl, routePath }: PublicAgricultureProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("recent");
  const [selected, setSelected] = useState<Project | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const loadProjects = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ per_page: "50" });
      if (category) params.set("crop_type", category);
      if (location) params.set("location", location);
      if (status) params.set("status", status);
      const response = await fetch(`${apiBaseUrl}/api/agriculture/projects?${params}`, {
        headers: { Accept: "application/json" },
        signal,
      });
      if (!response.ok) throw new Error(`Project registry request failed (${response.status})`);
      const payload = await response.json() as ProjectsPayload;
      setProjects(normalizedProjects(payload));
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === "AbortError") return;
      setError(loadError instanceof Error ? loadError.message : "The project registry is unavailable.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBaseUrl, category, location, status]);

  useEffect(() => {
    const controller = new AbortController();
    void loadProjects(controller.signal);
    return () => controller.abort();
  }, [loadProjects]);

  useEffect(() => {
    const match = routePath.match(/^\/agriculture\/(\d+)$/);
    if (!match) {
      setSelected(null);
      return;
    }
    const projectId = Number(match[1]);
    const matchProject = projects.find((project) => project.id === projectId);
    if (matchProject) setSelected(matchProject);
  }, [projects, routePath]);

  const categories = useMemo(() => {
    return Array.from(new Set(projects.map((project) => project.crop_type).filter((value): value is string => Boolean(value)))).sort();
  }, [projects]);

  const locations = useMemo(() => {
    return Array.from(new Set(projects.map((project) => project.location).filter((value): value is string => Boolean(value)))).sort();
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = projects.filter((project) =>
      (!term || `${project.project_name} ${project.location || ""} ${project.crop_type || ""}`.toLowerCase().includes(term)),
    );
    return [...filtered].sort((left, right) => {
      if (sort === "duration") return (left.duration || 0) - (right.duration || 0);
      if (sort === "target") return Number(left.investment_target || 0) - Number(right.investment_target || 0);
      return right.id - left.id;
    });
  }, [projects, search, sort]);

  function openProject(project: Project) {
    window.history.pushState({}, "", `/agriculture/${project.id}`);
    setSelected(project);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeProject() {
    window.history.pushState({}, "", "/agriculture");
    setSelected(null);
  }

  const authUrl = appUrl(`/login?${new URLSearchParams({ returnTo: "/agriculture" }).toString()}`);
  const dashboardUrl = appUrl("/agriculture");

  if (selected) {
    const share = selected.share;
    const totalShares = Number(share?.total_shares || 0);
    const availableShares = Number(share?.shares_available || 0);
    const funded = totalShares > 0 ? Math.max(0, Math.min(100, ((totalShares - availableShares) / totalShares) * 100)) : 0;
    const participateUrl = appUrl(`/login?${new URLSearchParams({ returnTo: "/agriculture/project", projectId: String(selected.id), mode: "agritech" }).toString()}`);
    return (
      <div className="agri-public">
        <section className="agri-detail">
          <div className="agri-container">
            <button type="button" className="agri-back" onClick={closeProject}><X size={15} /> Back to projects</button>
            <div className="agri-detail-grid">
              <div>
                <div className="agri-eyebrow">{selected.crop_type || "AGRICULTURAL PROJECT"} · {selected.location || "Location not published"}</div>
                <h1>{selected.project_name}</h1>
                <div className="agri-detail-hero"><Sprout size={38} /><span>Project image and supporting field records are displayed only when published.</span></div>
                <div className="agri-detail-meta">
                  <span><MapPin size={14} /> {selected.location || "Location not published"}</span>
                  <span><ShieldCheck size={14} /> Verification: {selected.verification_status || "Unverified"}</span>
                  <span><ChartNoAxesCombined size={14} /> Status: {projectStatus(selected)}</span>
                </div>
                <div className="agri-detail-section">
                  <h2>Project overview</h2>
                  <p>Project objectives, agricultural activity and operator information must be verified through the ExaEarn project registry before participation.</p>
                </div>
                <div className="agri-detail-section">
                  <h2>Published progress</h2>
                  {selected.produce_updates?.length ? (
                    <div className="agri-timeline">
                      {selected.produce_updates.map((update) => (
                        <article key={update.id}><span>{update.growth_stage || "Update"}</span><strong>{update.update_description || "No description published"}</strong><small>{update.recorded_at || "Date not published"} · {update.verification_status || "Status not published"}</small></article>
                      ))}
                    </div>
                  ) : <p>No verified project updates are published.</p>}
                </div>
              </div>
              <aside className="agri-participation-card">
                <div className="agri-participation-head"><span>Project participation</span><small>NOT A GUARANTEED RETURN</small></div>
                <div className="agri-participation-row"><span>Funding target</span><strong>{formatNumber(selected.investment_target)} {selected.currency || "USDT"}</strong></div>
                <div className="agri-participation-row"><span>Available shares</span><strong>{availableShares > 0 ? formatNumber(availableShares) : "Not published"}</strong></div>
                <div className="agri-participation-row"><span>Price per share</span><strong>{share?.price_per_share ? `${formatNumber(share.price_per_share)} ${selected.currency || "USDT"}` : "Not published"}</strong></div>
                <div className="agri-participation-row"><span>Duration</span><strong>{selected.duration ? `${selected.duration} ${selected.duration_unit || "months"}` : "Not published"}</strong></div>
                <div className="agri-progress-label"><span>Funding progress</span><strong>{funded.toFixed(1)}%</strong></div>
                <div className="agri-progress"><i style={{ width: `${funded}%` }} /></div>
                <div className="agri-participation-alert"><CircleHelp size={14} /> Participation requires verification, legal approval and explicit confirmation.</div>
                <a className="agri-button agri-button--gold" href={participateUrl}>View Participation Options <ArrowRight size={16} /></a>
                <p>Sign-in does not create a commitment or deduct funds.</p>
              </aside>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const faqs = [
    ["What is ExaEarn AgriTech?", "ExaEarn AgriTech is an agricultural project and asset-structuring infrastructure with evidence review, controlled participation and settlement safeguards."],
    ["What is agricultural tokenization?", "It is the use of a documented blockchain structure to represent approved agricultural asset rights. The exact legal rights depend on the project terms."],
    ["How are projects verified?", "Projects require configured identity, land, evidence and administrative review controls. Public funding remains fail-closed."],
    ["Does token ownership mean I own farmland?", "No. A token or share does not imply farmland, crop or profit ownership unless the enforceable project documents explicitly provide that right."],
    ["Can agricultural tokens be transferred?", "Transfer eligibility depends on the project, legal structure and configured blockchain restrictions."],
    ["What happens if a project fails?", "Losses, refunds and distributions depend on project terms and verified settlement records. Agricultural projects carry potential loss of capital."],
    ["Can I withdraw before completion?", "No withdrawal or liquidity right is guaranteed. Terms and restrictions must be reviewed for the selected project."],
  ];

  return (
    <div className="agri-public">
      <nav className="agri-product-nav" aria-label="AgriTech navigation">
        <div className="agri-container agri-product-nav__inner">
          <a className="is-active" href="#overview">Overview</a>
          <a href="#projects">Explore Projects</a>
          <a href="#assets">Tokenized Assets</a>
          <a href="#how-it-works">How It Works</a>
          <a href="#partners">Agricultural Partners</a>
          <a href="#transparency">Transparency</a>
          <a href="#faqs">FAQs</a>
        </div>
      </nav>

      <section className="agri-hero" id="overview">
        <div className="agri-container agri-hero-grid">
          <div>
            <div className="agri-eyebrow"><span /> EXAEARN AGRITECH — REAL-WORLD ASSETS</div>
            <h1>Connecting Agriculture to the <em>Digital Economy.</em></h1>
            <p>Discover how agricultural innovation and blockchain technology can create transparent, accessible and connected opportunities across the agricultural value chain.</p>
            <div className="agri-hero-actions">
              <a className="agri-button agri-button--gold" href="#projects">Explore Agricultural Projects <ArrowRight size={16} /></a>
              <a className="agri-button agri-button--outline" href="#partners">Become an Agricultural Partner</a>
            </div>
          </div>
          <div className="agri-hero-visual" role="img" aria-label="Illustrative agricultural real-world asset visualization">
            <div className="agri-field"><i /><i /><i /><i /><i /></div>
            <div className="agri-asset-card"><span>PROJECT REGISTRY</span><strong>Evidence-led projects</strong><div><ShieldCheck size={14} /><small>Illustrative monitoring view</small></div></div>
            <div className="agri-network-dot agri-network-dot--one" /><div className="agri-network-dot agri-network-dot--two" />
          </div>
        </div>
      </section>

      <section className="agri-stats">
        <div className="agri-container agri-stats-grid">
          <div><Leaf size={16} /><span><strong>Verified projects</strong><small>{loading ? "Checking…" : "Available in the live registry"}</small></span></div>
          <div><Users size={16} /><span><strong>Partners</strong><small>Public statistics unavailable</small></span></div>
          <div><Blocks size={16} /><span><strong>Tokenized assets</strong><small>Tokenization not publicly enabled</small></span></div>
          <div><Landmark size={16} /><span><strong>Completed projects</strong><small>Public statistics unavailable</small></span></div>
        </div>
      </section>

      <section className="agri-section" id="projects">
        <div className="agri-container">
          <div className="agri-section-heading"><div><span>AGRICULTURAL MARKETPLACE</span><h2>Discover Agricultural Projects</h2><p>Search and filter published project records. Participation remains disabled until project and account eligibility are verified.</p></div><button type="button" className="agri-refresh" onClick={() => void loadProjects()}><RefreshCw size={14} /> Refresh</button></div>
          {error && <div className="agri-error" role="alert">{error} <button type="button" onClick={() => void loadProjects()}>Try again</button></div>}
          <div className="agri-toolbar">
            <label><span>Search</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Project, crop or location" /></label>
            <label><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label><span>Location</span><select value={location} onChange={(event) => setLocation(event.target.value)}><option value="">All locations</option>{locations.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{["draft","open","funded","active","harvested","closed","cancelled"].map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
            <label><span>Sort</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Recently Added</option><option value="duration">Project Duration</option><option value="target">Funding Target</option></select></label>
          </div>
          {loading ? <div className="agri-project-grid">{[1,2,3].map((item) => <div className="agri-skeleton" key={item} />)}</div> : filteredProjects.length ? (
            <div className="agri-project-grid">
              {filteredProjects.map((project) => {
                const totalShares = Number(project.share?.total_shares || 0);
                const availableShares = Number(project.share?.shares_available || 0);
                const progress = totalShares > 0 ? Math.max(0, Math.min(100, ((totalShares - availableShares) / totalShares) * 100)) : 0;
                const canParticipate = Boolean(project.public_funding_enabled) && project.verification_status === "VERIFIED" && project.legal_status === "APPROVED";
                return (
                  <article className="agri-project-card" key={project.id}>
                    <button type="button" className="agri-project-image" onClick={() => openProject(project)}><Sprout size={28} /><span>Verified project record</span></button>
                    <div className="agri-project-body">
                      <div className="agri-project-tags"><small>{project.crop_type || "Category not published"}</small><span className={canParticipate ? "is-live" : ""}>{canParticipate ? "Participation Available" : projectStatus(project)}</span></div>
                      <h3>{project.project_name}</h3>
                      <p className="agri-project-location"><MapPin size={12} /> {project.location || "Location not published"}</p>
                      <div className="agri-project-facts"><div><span>Funding target</span><strong>{formatNumber(project.investment_target)} {project.currency || "USDT"}</strong></div><div><span>Duration</span><strong>{project.duration ? `${project.duration} ${project.duration_unit || "months"}` : "Not published"}</strong></div></div>
                      <div className="agri-progress-label"><span>Funding progress</span><strong>{progress.toFixed(1)}%</strong></div>
                      <div className="agri-progress"><i style={{ width: `${progress}%` }} /></div>
                      <div className="agri-project-foot"><span><BadgeCheck size={12} /> {project.verification_status || "UNVERIFIED"}</span><button type="button" onClick={() => openProject(project)}>View Project <ArrowRight size={13} /></button></div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : <div className="agri-empty">{loading ? "Checking project availability…" : "No published agricultural projects match the selected filters."}</div>}
        </div>
      </section>

      <section className="agri-section" id="assets">
        <div className="agri-container agri-assets-grid">
          <div><div className="agri-section-heading"><div><span>TOKENIZED AGRICULTURAL ASSETS</span><h2>Real-World Agriculture. Digital Asset Innovation.</h2><p>Asset representation is not publicly enabled unless a project is legally approved and tokenization is configured.</p></div></div></div>
          <div className="agri-assets-card"><Blocks size={22} /><h3>No verified tokenized assets</h3><p>There is no public token contract, legal structure or asset backing record displayed without verification.</p><small>Public tokenization is disabled by default.</small></div>
        </div>
      </section>

      <section className="agri-section agri-how" id="how-it-works">
        <div className="agri-container">
          <div className="agri-section-heading agri-section-heading--center"><div><span>HOW AGRITECH WORKS</span><h2>From Verified Projects to Controlled Settlement</h2></div></div>
          <div className="agri-steps">
            {[
              ["01","Project Verification","Operators submit evidence for independent review."],
              ["02","Asset Structuring","Approved rights and obligations are documented."],
              ["03","Tokenization","Eligible structures may use approved blockchain infrastructure."],
              ["04","Participation","Qualified users review terms and explicit risks."],
              ["05","Monitoring","Progress, distributions and settlement remain traceable."],
            ].map(([number,title,copy]) => <article key={number}><span>{number}</span><h3>{title}</h3><p>{copy}</p></article>)}
          </div>
        </div>
      </section>

      <section className="agri-section" id="partners">
        <div className="agri-container agri-partner-grid">
          <div><div className="agri-section-heading"><div><span>AGRICULTURAL PARTNERS</span><h2>Empowering Farmers and Agricultural Businesses</h2><p>Partner onboarding requires authentication, operator verification and administrative approval. Funding is not guaranteed.</p></div></div><a className="agri-button agri-button--gold" href={authUrl}>Become an Agricultural Partner <ArrowRight size={16} /></a></div>
          <div className="agri-partner-benefits">{["Project visibility","Digital project management","Agricultural reporting","Evidence-backed funding review","Approved ecosystem services"].map((item) => <div key={item}><BadgeCheck size={15} /><span>{item}</span></div>)}</div>
        </div>
      </section>

      <section className="agri-section" id="transparency">
        <div className="agri-container agri-transparency-grid">
          <div><div className="agri-section-heading"><div><span>TRANSPARENCY</span><h2>Transparency From the Field to the Blockchain</h2><p>Verification controls exist at operator, project, evidence and settlement levels.</p></div></div></div>
          <div className="agri-transparency-list">{["Operator and business registration review","Land and identity verification","Project documentation and due diligence","Published production milestone evidence","Canonical ledger and settlement reconciliation","Independent assessments where published"].map((item) => <div key={item}><ShieldCheck size={15} /><span>{item}</span></div>)}</div>
        </div>
      </section>

      <section className="agri-risk">
        <div className="agri-container agri-risk-grid">
          <div><span>RISK DISCLOSURE</span><h2>Agricultural Risk is Real</h2><p>Agricultural participation can involve capital loss and illiquidity. Performance is not guaranteed.</p></div>
          <div>{["Weather and crop failure","Livestock disease","Commodity price volatility","Operational delays","Regulatory restrictions","Smart-contract vulnerabilities","Limited liquidity","Potential loss of capital"].map((item) => <span key={item}><X size={12} /> {item}</span>)}</div>
        </div>
      </section>

      <section className="agri-section" id="faqs">
        <div className="agri-container agri-faq-grid">
          <div className="agri-section-heading"><div><span>FREQUENTLY ASKED QUESTIONS</span><h2>AgriTech Questions</h2></div></div>
          <div className="agri-faq-list">
            {faqs.map(([question,answer], index) => (
              <article className={openFaq === index ? "is-open" : ""} key={question}>
                <button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}><span>{question}</span>{openFaq === index ? <X size={15} /> : <ChevronDown size={15} />}</button>
                {openFaq === index && <p>{answer}</p>}
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="agri-final">
        <div className="agri-container agri-final-inner"><div><span>EXAEARN AGRITECH</span><h2>Building the Future of Agriculture Through Technology.</h2><p>Discover a connected ecosystem where agriculture, blockchain and digital financial innovation come together.</p></div><div><a className="agri-button agri-button--gold" href="#projects">Explore Agricultural Projects <ArrowRight size={16} /></a><a className="agri-button agri-button--outline" href="#partners">Become an Agricultural Partner</a></div></div>
      </section>
    </div>
  );
}
