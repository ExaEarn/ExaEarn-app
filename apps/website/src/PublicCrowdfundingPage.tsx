import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Blocks,
  BriefcaseBusiness,
  Cpu,
  GraduationCap,
  Leaf,
  Palette,
  Search,
  ShieldCheck,
  Sprout,
  Users,
  X,
} from "lucide-react";
import "./styles/public-crowdfunding.css";

type PublicCrowdfundingProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  routePath: string;
};

type Creator = {
  display_name?: string;
  country?: string;
  verification_state?: string;
};

type Campaign = {
  public_id: string;
  slug?: string;
  title: string;
  summary?: string;
  description?: string;
  category?: string;
  country?: string;
  classification?: string;
  funding_model?: string;
  asset?: string;
  funding_goal?: string | number;
  raised_amount?: string | number;
  minimum_pledge?: string | number;
  maximum_pledge?: string | number;
  ends_at?: string;
  status?: string;
  published_at?: string;
  creator?: Creator;
  milestones?: Array<{ id: number; title?: string; status?: string }>;
  updates?: Array<{ id: number; title?: string; body?: string; published_at?: string }>;
};

type PublicPayload = {
  data?: { data?: Campaign[] };
};

function money(value: string | number | undefined, asset = "USDT") {
  const amount = Number(value || 0);
  return `${amount.toLocaleString("en-US", { maximumFractionDigits: 8 })} ${asset}`;
}

function campaignStatus(status?: string) {
  const value = (status || "").toUpperCase();
  const names: Record<string, string> = {
    LIVE: "Active",
    GOAL_REACHED: "Successfully Funded",
    FUNDING_ENDED: "Ended",
    MILESTONE_EXECUTION: "Completed",
    COMPLETED: "Completed",
  };
  return names[value] || value || "Unavailable";
}

export default function PublicCrowdfundingPage({ apiBaseUrl, appUrl, routePath }: PublicCrowdfundingProps) {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selected, setSelected] = useState<Campaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [country, setCountry] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("recent");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contribution, setContribution] = useState("");

  const loadCampaigns = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ per_page: "50" });
      if (category) params.set("category", category);
      if (country) params.set("country", country);
      if (status) params.set("status", status);
      const response = await fetch(`${apiBaseUrl}/api/v1/public/crowdfunding/campaigns?${params}`, {
        headers: { Accept: "application/json" },
        signal,
      });
      if (!response.ok) throw new Error(`Campaign catalogue request failed (${response.status})`);
      const payload = await response.json() as PublicPayload;
      setCampaigns(Array.isArray(payload.data?.data) ? payload.data.data : []);
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === "AbortError") return;
      setError(loadError instanceof Error ? loadError.message : "Campaign catalogue is unavailable.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBaseUrl, category, country, status]);

  useEffect(() => {
    const controller = new AbortController();
    void loadCampaigns(controller.signal);
    return () => controller.abort();
  }, [loadCampaigns]);

  useEffect(() => {
    const match = routePath.match(/^\/crowdfunding\/([^/?]+)$/);
    if (!match) {
      setSelected(null);
      return;
    }
    const key = decodeURIComponent(match[1]);
    const local = campaigns.find((campaign) => campaign.public_id === key || campaign.slug === key);
    if (local) {
      setSelected(local);
      return;
    }
    const controller = new AbortController();
    fetch(`${apiBaseUrl}/api/v1/public/crowdfunding/campaigns/${encodeURIComponent(key)}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw new Error("Campaign is unavailable.");
      const payload = await response.json();
      setSelected(payload.data as Campaign);
    }).catch(() => setSelected(null));
    return () => controller.abort();
  }, [apiBaseUrl, campaigns, routePath]);

  const categories = useMemo(
    () => Array.from(new Set(campaigns.map((campaign) => campaign.category).filter((value): value is string => Boolean(value)))).sort(),
    [campaigns],
  );
  const countries = useMemo(
    () => Array.from(new Set(campaigns.map((campaign) => campaign.country).filter((value): value is string => Boolean(value)))).sort(),
    [campaigns],
  );
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = campaigns.filter((campaign) =>
      !term || `${campaign.title} ${campaign.summary || ""} ${campaign.description || ""} ${campaign.creator?.display_name || ""}`.toLowerCase().includes(term),
    );
    return [...rows].sort((left, right) => {
      if (sort === "progress") {
        const leftProgress = Number(left.raised_amount || 0) / Math.max(Number(left.funding_goal || 1), 1);
        const rightProgress = Number(right.raised_amount || 0) / Math.max(Number(right.funding_goal || 1), 1);
        return rightProgress - leftProgress;
      }
      if (sort === "ending") return new Date(left.ends_at || 0).getTime() - new Date(right.ends_at || 0).getTime();
      return new Date(right.published_at || 0).getTime() - new Date(left.published_at || 0).getTime();
    });
  }, [campaigns, search, sort]);

  function openCampaign(campaign: Campaign) {
    const key = campaign.slug || campaign.public_id;
    window.history.pushState({}, "", `/crowdfunding/${encodeURIComponent(key)}`);
    setSelected(campaign);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeCampaign() {
    window.history.pushState({}, "", "/crowdfunding");
    setSelected(null);
  }

  const authParams = new URLSearchParams({ returnTo: "/crowdfunding", mode: "crowdfunding" });
  const authUrl = appUrl(`/login?${authParams.toString()}`);
  const dashboardUrl = authUrl;

  if (selected) {
    const goal = Number(selected.funding_goal || 0);
    const raised = Number(selected.raised_amount || 0);
    const progress = goal > 0 ? Math.max(0, Math.min(100, (raised / goal) * 100)) : 0;
    const supportParams = new URLSearchParams({ returnTo: "/crowdfunding/support", campaignId: selected.public_id, mode: "crowdfunding" });
    const supportUrl = appUrl(`/login?${supportParams.toString()}`);
    return (
      <div className="crowd-public">
        <section className="crowd-detail">
          <div className="crowd-container">
            <button type="button" className="crowd-back" onClick={closeCampaign}><X size={15} /> Back to projects</button>
            <div className="crowd-detail-grid">
              <div>
                <div className="crowd-eyebrow">{selected.category || "PROJECT"} · {selected.country || "Country not published"}</div>
                <h1>{selected.title}</h1>
                <p className="crowd-detail-description">{selected.description || selected.summary || "Project description not published."}</p>
                <div className="crowd-detail-media"><Palette size={34} /><span>{selected.category || "Campaign"} · Public campaign preview</span></div>
                <div className="crowd-detail-panel"><h2>Campaign story</h2><p>{selected.summary || "No approved public campaign summary is published."}</p></div>
                <div className="crowd-detail-panel"><h2>Project updates</h2>{selected.updates?.length ? selected.updates.map((update) => <article className="crowd-update" key={update.id}><strong>{update.title || "Campaign update"}</strong><p>{update.body || "Update details not published."}</p></article>) : <p>No public campaign updates are published.</p>}</div>
              </div>
              <aside className="crowd-support-card">
                <div className="crowd-support-head"><span>Campaign funding</span><small>{campaignStatus(selected.status)}</small></div>
                <div className="crowd-support-amount"><strong>{money(selected.raised_amount, selected.asset)}</strong><span>raised</span></div>
                <div className="crowd-progress-label"><span>{progress.toFixed(1)}% funded</span><strong>{money(selected.funding_goal, selected.asset)} target</strong></div>
                <div className="crowd-progress"><i style={{ width: `${progress}%` }} /></div>
                <div className="crowd-support-row"><span>Minimum pledge</span><strong>{money(selected.minimum_pledge, selected.asset)}</strong></div>
                <div className="crowd-support-row"><span>Funding model</span><strong>{selected.funding_model || "Not published"}</strong></div>
                <div className="crowd-support-row"><span>Creator</span><strong>{selected.creator?.display_name || "Not published"}</strong></div>
                <label className="crowd-contribution"><span>Contribution amount</span><div><span>{selected.asset || "USDT"}</span><input inputMode="decimal" value={contribution} onChange={(event) => setContribution(event.target.value.replace(/[^\d.]/g, ""))} placeholder="Enter amount" /></div></label>
                <a className="crowd-button crowd-button--gold" href={supportUrl}>Sign In to Support <ArrowRight size={16} /></a>
                <p>Public selection does not deduct funds or create a pledge.</p>
              </aside>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const faqs = [
    ["What is ExaEarn Crowdfunding?", "It is an account-protected crowdfunding workflow with campaign review, pledge escrow, milestones, refunds and reconciliation."],
    ["Can I contribute using cryptocurrency?", "The backend supports a configured campaign asset, currently displayed only from published campaign records."],
    ["How do I start a campaign?", "Sign in, open the authenticated Crowdfunding dashboard and submit a campaign for required review."],
    ["What happens if a campaign fails?", "Campaign terms and refund handling depend on its configured funding model and approved operations."],
    ["Are crowdfunding projects guaranteed to succeed?", "No. Campaign approval is not a guarantee of project success, delivery or financial return."],
  ];

  return (
    <div className="crowd-public">
      <nav className="crowd-product-nav" aria-label="Crowdfunding navigation">
        <div className="crowd-container crowd-product-nav__inner">
          <a className="is-active" href="#overview">Overview</a>
          <a href="#projects">Discover Projects</a>
          <a href="#categories">Categories</a>
          <a href="#start">Start a Campaign</a>
          <a href="#how">How It Works</a>
          <a href="#stories">Success Stories</a>
          <a href="#faqs">FAQs</a>
        </div>
      </nav>

      <section className="crowd-hero" id="overview">
        <div className="crowd-container crowd-hero-grid">
          <div>
            <div className="crowd-eyebrow"><span /> EXAEARN CROWDFUNDING</div>
            <h1>Great Ideas Deserve a <em>Greater Opportunity.</em></h1>
            <p>Discover innovative projects, support meaningful initiatives and connect ambitious ideas with eligible funding opportunities through ExaEarn.</p>
            <div className="crowd-hero-actions"><a className="crowd-button crowd-button--gold" href="#projects">Discover Projects <ArrowRight size={16} /></a><a className="crowd-button crowd-button--outline" href="#start">Start a Campaign</a></div>
            <label className="crowd-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search projects, innovations and campaigns" /></label>
          </div>
          <div className="crowd-hero-visual" role="img" aria-label="Illustrative crowdfunding project artwork">
            <div className="crowd-visual-grid"><span><Cpu size={24} /></span><span><BriefcaseBusiness size={24} /></span><span><Users size={24} /></span><span><Leaf size={24} /></span></div>
            <div className="crowd-floating-card"><span>PROJECT PROGRESS</span><strong>Live campaign data</strong><div><i /></div><small>Illustrative interface</small></div>
          </div>
        </div>
      </section>

      <section className="crowd-stats">
        <div className="crowd-container crowd-stats-grid">
          <div><span>Published Campaigns</span><strong>{loading ? "Checking…" : campaigns.length}</strong></div>
          <div><span>Successfully Funded</span><strong>Unavailable</strong></div>
          <div><span>Funds Raised</span><strong>Unavailable</strong></div>
          <div><span>Active Supporters</span><strong>Unavailable</strong></div>
        </div>
      </section>

      <section className="crowd-section" id="categories">
        <div className="crowd-container">
          <div className="crowd-section-heading"><div><span>CATEGORIES</span><h2>Discover Ideas That Make a Difference</h2><p>Categories are derived only from published campaign records.</p></div></div>
          {categories.length ? <div className="crowd-category-grid">{categories.map((item) => <button type="button" key={item} onClick={() => { setCategory(item); document.getElementById("projects")?.scrollIntoView({ behavior: "smooth" }); }}><span className="crowd-card-icon">{item.toLowerCase().includes("tech") ? <Cpu size={20} /> : item.toLowerCase().includes("agri") ? <Sprout size={20} /> : item.toLowerCase().includes("education") ? <GraduationCap size={20} /> : item.toLowerCase().includes("web") || item.toLowerCase().includes("block") ? <Blocks size={20} /> : <BriefcaseBusiness size={20} />}</span><strong>{item}</strong><small>Explore campaigns <ArrowRight size={13} /></small></button>)}</div> : <div className="crowd-empty">No published campaign categories are available.</div>}
        </div>
      </section>

      <section className="crowd-section crowd-marketplace" id="projects">
        <div className="crowd-container">
          <div className="crowd-section-heading"><div><span>CAMPAIGN MARKETPLACE</span><h2>Discover Projects Worth Supporting</h2><p>Browse approved public campaigns and review server-backed funding data.</p></div><button type="button" className="crowd-refresh" onClick={() => void loadCampaigns()}>Refresh</button></div>
          {error && <div className="crowd-error" role="alert">{error}</div>}
          <div className="crowd-toolbar">
            <label><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search campaigns" /></label>
            <label><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
            <label><span>Country</span><select value={country} onChange={(event) => setCountry(event.target.value)}><option value="">All countries</option>{countries.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
            <label><span>Status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{["LIVE","GOAL_REACHED","FUNDING_ENDED","COMPLETED"].map((item) => <option value={item} key={item}>{campaignStatus(item)}</option>)}</select></label>
            <label><span>Sort</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Recently Launched</option><option value="progress">Funding Progress</option><option value="ending">Ending Soon</option></select></label>
          </div>
          {loading ? <div className="crowd-project-grid">{[1,2,3].map((item) => <div className="crowd-skeleton" key={item} />)}</div> : filtered.length ? (
            <div className="crowd-project-grid">{filtered.map((campaign) => {
              const goal = Number(campaign.funding_goal || 0);
              const raised = Number(campaign.raised_amount || 0);
              const progress = goal > 0 ? Math.max(0, Math.min(100, (raised / goal) * 100)) : 0;
              return (
                <article className="crowd-project-card" key={campaign.public_id}>
                  <button type="button" className="crowd-project-media" onClick={() => openCampaign(campaign)}><Palette size={28} /><span>Campaign artwork</span></button>
                  <div className="crowd-project-body"><div className="crowd-project-tags"><small>{campaign.category || "General"}</small><span>{campaignStatus(campaign.status)}</span></div><h3>{campaign.title}</h3><p>{campaign.summary || "Campaign summary not published."}</p><div className="crowd-project-creator">By {campaign.creator?.display_name || "Creator not published"} · {campaign.country || "Country not published"}</div><div className="crowd-progress-label"><span>{progress.toFixed(1)}% funded</span><strong>{money(campaign.raised_amount, campaign.asset)} raised</strong></div><div className="crowd-progress"><i style={{ width: `${progress}%` }} /></div><div className="crowd-project-foot"><span>Target {money(campaign.funding_goal, campaign.asset)}</span><button type="button" onClick={() => openCampaign(campaign)}>View Campaign <ArrowRight size={13} /></button></div></div>
                </article>
              );
            })}</div>
          ) : <div className="crowd-empty">No published campaigns match the selected filters.</div>}
        </div>
      </section>

      <section className="crowd-section" id="start">
        <div className="crowd-container crowd-start-grid">
          <div><div className="crowd-section-heading"><div><span>START A CAMPAIGN</span><h2>Turn Your Vision Into Reality</h2><p>Present a project, define funding terms and submit supporting documents for required review.</p></div></div><a className="crowd-button crowd-button--gold" href={appUrl(`/login?${new URLSearchParams({ returnTo: "/crowdfunding/create" })}`)} >Start Your Campaign <ArrowRight size={16} /></a></div>
          <div className="crowd-dashboard-preview"><div><span>Campaign overview</span><small>DEMONSTRATION</small></div><div className="crowd-dashboard-metrics"><span><strong>—</strong><small>Raised</small></span><span><strong>—</strong><small>Supporters</small></span><span><strong>—</strong><small>Progress</small></span></div><div className="crowd-dashboard-line" /></div>
        </div>
      </section>

      <section className="crowd-section crowd-how" id="how">
        <div className="crowd-container">
          <div className="crowd-section-heading crowd-section-heading--center"><div><span>HOW IT WORKS</span><h2>Support Projects or Launch Your Own</h2></div></div>
          <div className="crowd-how-grid"><div><h3>For Project Supporters</h3>{["Discover verified campaigns","Review funding terms and risks","Support through ExaEarn","Follow approved updates"].map((item,index) => <article key={item}><span>{index + 1}</span><p>{item}</p></article>)}</div><div><h3>For Campaign Creators</h3>{["Prepare a campaign","Submit for review","Launch when approved","Manage milestones and settlement"].map((item,index) => <article key={item}><span>{index + 1}</span><p>{item}</p></article>)}</div></div>
        </div>
      </section>

      <section className="crowd-section crowd-trust">
        <div className="crowd-container crowd-trust-grid">
          <div><div className="crowd-section-heading"><div><span>TRUST AND SAFETY</span><h2>Built for Responsible Crowdfunding</h2><p>Campaign approval does not guarantee project success or delivery.</p></div></div></div>
          <div>{["Campaign creator verification","Campaign moderation","Document review","Contribution authorization","Transaction tracking","Refund and settlement controls"].map((item) => <span key={item}><ShieldCheck size={15} /> {item}</span>)}</div>
        </div>
      </section>

      <section className="crowd-section" id="stories"><div className="crowd-container"><div className="crowd-section-heading"><div><span>SUCCESS STORIES</span><h2>Ideas That Became Reality</h2><p>Verified completed campaigns are shown only when available.</p></div></div><div className="crowd-empty">No verified success stories are published.</div></div></section>

      <section className="crowd-section" id="faqs">
        <div className="crowd-container crowd-faq-grid"><div className="crowd-section-heading"><div><span>FAQ</span><h2>Frequently Asked Questions</h2></div></div><div className="crowd-faq-list">{faqs.map(([question, answer], index) => <article className={openFaq === index ? "is-open" : ""} key={question}><button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}><span>{question}</span>{openFaq === index ? <X size={15} /> : <ShieldCheck size={15} />}</button>{openFaq === index && <p>{answer}</p>}</article>)}</div></div>
      </section>

      <section className="crowd-final"><div className="crowd-container crowd-final-inner"><div><span>EXAEARN CROWDFUNDING</span><h2>Turn Ideas Into Meaningful Progress</h2><p>Discover approved projects or submit a campaign for responsible review.</p></div><div><a className="crowd-button crowd-button--gold" href="#projects">Discover Projects <ArrowRight size={16} /></a><a className="crowd-button crowd-button--outline" href={appUrl(`/register?${new URLSearchParams({ returnTo: "/crowdfunding" })}`)}>Create an Account</a></div></div></section>
    </div>
  );
}
