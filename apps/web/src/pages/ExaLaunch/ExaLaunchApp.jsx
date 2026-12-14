import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Blocks,
  CircleDollarSign,
  FileText,
  LayoutDashboard,
  LockKeyhole,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import Decimal from "decimal.js";
import { allocationsAreValid, LAUNCH_MODES, LAUNCHPAD_NETWORKS, validateTokenDraft } from "./exaLaunchModel";
import "./exaLaunch.css";

const NAV_SECTIONS = [
  { title: "Discovery", items: [
    ["overview", "Overview", LayoutDashboard],
    ["pulse", "ExaPulse", BarChart3],
    ["discover", "Discover Tokens", Search],
    ["watchlist", "Watchlist", StarIcon],
  ] },
  { title: "Create and Launch", items: [
    ["factory", "Token Factory", Blocks],
    ["express", "Express Launch", Rocket],
    ["sandbox", "Launch Sandbox", Sparkles],
  ] },
  { title: "Creator Tools", items: [
    ["studio", "Creator Studio", Users],
    ["shield", "ExaShield", ShieldCheck],
    ["lock", "ExaLock", LockKeyhole],
    ["distribution", "Distribution Hub", CircleDollarSign],
  ] },
  { title: "Business", items: [
    ["listing", "Listing Readiness", FileText],
    ["developers", "Developer API", Blocks],
  ] },
];

function StarIcon({ size = 18 }) {
  return <Sparkles size={size} />;
}

const DRAFT_KEY = "exaearn.launchpad.token-draft";

function readDraft() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}");
    return typeof parsed === "object" && parsed ? parsed : {};
  } catch {
    return {};
  }
}

function initialLaunchpadModule() {
  try {
    const segments = window.location.pathname.split("/").filter(Boolean).map((segment) => segment.toLowerCase());
    const module = segments.includes("launchpad") ? segments.at(-1) : "launchpad";
    if (module === "launchpad") return "overview";
    if (["create", "factory", "express", "pro", "fair", "sandbox"].includes(module)) {
      return module === "create" ? "factory" : module;
    }
    if (["discover", "pulse", "watchlist", "studio", "shield", "lock", "distribution", "listing", "developers"].includes(module)) return module;
  } catch {
    return "overview";
  }
  return "overview";
}

function launchpadRoute(module) {
  const routes = {
    overview: "/launchpad",
    factory: "/launchpad/create",
    express: "/launchpad/create/express",
    pro: "/launchpad/create/pro",
    fair: "/launchpad/create/fair",
    sandbox: "/launchpad/sandbox",
    pulse: "/launchpad/pulse",
    discover: "/launchpad/discover",
    watchlist: "/launchpad/watchlist",
    studio: "/launchpad/studio",
    shield: "/launchpad/scanner",
    lock: "/launchpad/lock",
    distribution: "/launchpad/distribution",
    listing: "/launchpad/listing",
    developers: "/launchpad/developers",
  };
  return routes[module] || "/launchpad";
}

export default function ExaLaunchApp({ onBack, request }) {
  const [active, setActive] = useState(initialLaunchpadModule);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [network, setNetwork] = useState("SOL");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState(() => ({
    network: "SOL",
    mode: "express",
    name: "",
    symbol: "",
    description: "",
    supply: "1000000000",
    logo: null,
    ...readDraft(),
  }));
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState("");
  const [sandboxPreview, setSandboxPreview] = useState(null);
  const [distribution, setDistribution] = useState({ providers: [], projects: [], records: [], loading: false, error: "" });
  const [pulse, setPulse] = useState({ newly_launched: [], near_graduation: [], graduated: [], loading: false, error: "" });
  const [allocations, setAllocations] = useState([
    { name: "Community", percentage: "40" },
    { name: "Liquidity", percentage: "30" },
    { name: "Team", percentage: "20" },
    { name: "Treasury", percentage: "10" },
  ]);

  const allocationTotal = useMemo(
    () => allocations.reduce((sum, item) => sum.plus(new Decimal(item.percentage || 0)), new Decimal(0)).toString(),
    [allocations],
  );

  function updateDraft(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      setSaved("Draft saved locally.");
      window.setTimeout(() => setSaved(""), 1800);
    } catch {
      setSaved("Draft could not be saved.");
    }
  }

  async function previewSandbox() {
    const nextErrors = validateTokenDraft(draft);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    if (!allocationsAreValid(allocations, draft.supply)) {
      setErrors((current) => ({ ...current, allocations: "Allocations must reconcile to 100%." }));
      return;
    }
    if (!request) {
      setErrors((current) => ({ ...current, preview: "Authenticated ExaLaunch preview is unavailable." }));
      return;
    }
    try {
      const payload = await request("/api/exalaunch/sandbox/preview", {
        method: "POST",
        body: JSON.stringify({
          name: draft.name,
          symbol: draft.symbol,
          network: "SOLANA",
          mode: "SANDBOX",
          supply: draft.supply,
          decimals: 9,
          allocations,
        }),
      });
      setSandboxPreview(payload?.data ?? payload);
    } catch (error) {
      setErrors((current) => ({ ...current, preview: error instanceof Error ? error.message : "Sandbox preview failed." }));
    }
  }

  function navigate(module) {
    setActive(module);
    window.history.pushState({}, "", launchpadRoute(module));
  }

  useEffect(() => {
    if (active !== "distribution" || !request) return;
    let activeRequest = true;
    setDistribution((current) => ({ ...current, loading: true, error: "" }));
    Promise.all([
      request("/api/exalaunch/distribution/providers"),
      request("/api/exalaunch/projects"),
    ]).then(([providerPayload, projectPayload]) => {
      if (!activeRequest) return;
      const projects = Array.isArray(projectPayload?.data) ? projectPayload.data : [];
      setDistribution((current) => ({ ...current, providers: providerPayload?.data || [], projects, loading: false }));
      const project = projects.find((item) => item.token?.mint_address);
      if (project) {
        request(`/api/exalaunch/projects/${project.id}/distribution`).then((recordPayload) => {
          if (activeRequest) setDistribution((current) => ({ ...current, records: recordPayload?.data || [] }));
        }).catch(() => undefined);
      }
    }).catch((error) => {
      if (activeRequest) setDistribution((current) => ({ ...current, loading: false, error: error instanceof Error ? error.message : "Distribution data is unavailable." }));
    });
    return () => { activeRequest = false; };
  }, [active, request]);

  useEffect(() => {
    if (active !== "pulse" || !request) return;
    let activeRequest = true;
    setPulse((current) => ({ ...current, loading: true, error: "" }));
    request("/api/v1/public/launchpad/pulse")
      .then((payload) => {
        if (activeRequest) setPulse({ ...(payload?.data ?? payload), loading: false, error: "" });
      })
      .catch((error) => {
        if (activeRequest) setPulse((current) => ({ ...current, loading: false, error: error instanceof Error ? error.message : "ExaPulse data is unavailable." }));
      });
    return () => { activeRequest = false; };
  }, [active, request]);

  async function syncDistribution(provider) {
    const project = distribution.projects.find((item) => item.token?.mint_address);
    if (!project) return;
    setDistribution((current) => ({ ...current, loading: true, error: "" }));
    try {
      const payload = await request(`/api/exalaunch/projects/${project.id}/distribution/${provider}/sync`, { method: "POST" });
      setDistribution((current) => ({
        ...current,
        loading: false,
        records: [...current.records.filter((item) => item.provider?.code !== provider), payload.data],
      }));
    } catch (error) {
      setDistribution((current) => ({ ...current, loading: false, error: error instanceof Error ? error.message : "Provider verification failed." }));
    }
  }

  return (
    <main className="launchpad-app">
      <aside className={`launchpad-sidebar${sidebarOpen ? "" : " is-collapsed"}`}>
        <div className="launchpad-brand">
          <span className="launchpad-brand-icon"><Rocket size={19} /></span>
          {sidebarOpen && <div><strong>ExaLaunch</strong><small>Create · Launch · Grow</small></div>}
        </div>
        <nav aria-label="ExaLaunch navigation">
          {NAV_SECTIONS.map((section) => (
            <section key={section.title}>
              {sidebarOpen && <h2>{section.title}</h2>}
              {section.items.map(([id, label, Icon]) => (
                <button type="button" key={id} className={active === id ? "is-active" : ""} onClick={() => navigate(id)} title={label}>
                  <Icon size={17} /><span>{sidebarOpen ? label : ""}</span>
                </button>
              ))}
            </section>
          ))}
        </nav>
      </aside>

      <section className="launchpad-workspace">
        <header className="launchpad-header">
          <button type="button" className="launchpad-icon-button" onClick={() => setSidebarOpen((value) => !value)} aria-label="Toggle ExaLaunch navigation">
            {sidebarOpen ? <ArrowLeft size={17} /> : <ArrowRight size={17} />}
          </button>
          {onBack && <button type="button" className="launchpad-back" onClick={onBack}>ExaEarn</button>}
          <label className="launchpad-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tokens or projects" /></label>
          <select value={network} onChange={(event) => setNetwork(event.target.value)} aria-label="Network selector">
            {LAUNCHPAD_NETWORKS.map((item) => <option value={item.code} key={item.code}>{item.name} · {item.status === "PLANNED" ? "Planned" : "Available"}</option>)}
          </select>
          <button type="button" className="launchpad-gold" onClick={() => navigate("factory")}><Rocket size={15} /> Create Token</button>
        </header>

        <div className="launchpad-content">
          {active === "overview" && (
            <>
              <section className="launchpad-hero">
                <div><span>EXALAUNCH</span><h1>Your Token. Your Vision. One Platform.</h1><p>Create, launch and grow blockchain projects through the ExaEarn ecosystem.</p><div><button type="button" className="launchpad-gold" onClick={() => setActive("factory")}>Create Token</button><button type="button" className="launchpad-outline" onClick={() => setActive("pulse")}>Explore ExaPulse</button></div></div>
                <div className="launchpad-hero-art"><Blocks size={48} /><span>LAUNCH INFRASTRUCTURE</span><small>Backend not connected</small></div>
              </section>

              <section className="launchpad-metrics">
                {[["Tokens Launched","Unavailable"],["Active Launches","Unavailable"],["Graduated Tokens","Unavailable"],["Trading Volume","Unavailable"],["Creators","Unavailable"],["Active Traders","Unavailable"]].map(([label,value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}
              </section>

              <section>
                <div className="launchpad-section-heading"><div><span>LAUNCH EXPERIENCE</span><h2>Choose your launch</h2></div></div>
                <div className="launchpad-launch-grid">
                  {LAUNCH_MODES.map((mode) => (
                    <button type="button" key={mode.id} onClick={() => { updateDraft("mode", mode.id); setActive(mode.id === "sandbox" ? "sandbox" : "factory"); }}>
                      <span><Rocket size={20} /></span><strong>{mode.name}</strong><small>{mode.status === "SANDBOX_ONLY" ? "Sandbox only" : "Backend planned"}</small><em>Explore <ArrowRight size={13} /></em>
                    </button>
                  ))}
                </div>
              </section>

              <section className="launchpad-empty-panel"><BarChart3 size={24} /><div><strong>ExaPulse is waiting for authoritative data</strong><p>No token rankings, market activity or liquidity values are available until launch data services are connected.</p></div><button type="button" onClick={() => setActive("pulse")} className="launchpad-outline">Open ExaPulse</button></section>
            </>
          )}

          {(active === "factory" || active === "express" || active === "pro" || active === "fair" || active === "sandbox") && (
            <section className="launchpad-factory">
              <div className="launchpad-section-heading"><div><span>TOKEN FACTORY</span><h2>{active === "express" ? "Express Launch" : active === "sandbox" ? "Launch Sandbox" : "Token configuration preview"}</h2><p>No deployment or blockchain transaction is executed from this interface.</p></div><button type="button" className="launchpad-outline" onClick={saveDraft}>Save Draft</button></div>
              {saved && <div className="launchpad-saved" role="status">{saved}</div>}
              <div className="launchpad-factory-grid">
                <div className="launchpad-form">
                  <label><span>Launch network</span><select value={draft.network} onChange={(event) => updateDraft("network", event.target.value)}>{LAUNCHPAD_NETWORKS.map((item) => <option key={item.code} value={item.code} disabled={item.status !== "AVAILABLE"}>{item.name} · {item.status === "AVAILABLE" ? "Available" : "Planned"}</option>)}</select>{errors.network && <small>{errors.network}</small>}</label>
                  <label><span>Launch mode</span><select value={draft.mode} onChange={(event) => updateDraft("mode", event.target.value)}>{LAUNCH_MODES.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.status === "SANDBOX_ONLY" ? "Sandbox" : "Planned"}</option>)}</select></label>
                  <label><span>Token name</span><input value={draft.name} onChange={(event) => updateDraft("name", event.target.value)} placeholder="Project name" />{errors.name && <small>{errors.name}</small>}</label>
                  <label><span>Token symbol</span><input value={draft.symbol} onChange={(event) => updateDraft("symbol", event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} placeholder="EXA" />{errors.symbol && <small>{errors.symbol}</small>}</label>
                  <label><span>Description</span><textarea value={draft.description} onChange={(event) => updateDraft("description", event.target.value.slice(0, 500))} placeholder="Describe the project" /></label>
                  <label><span>Total supply</span><input value={draft.supply} onChange={(event) => updateDraft("supply", event.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" />{errors.supply && <small>{errors.supply}</small>}</label>
                  <fieldset className="launchpad-allocations"><legend>Token allocation</legend>{allocations.map((allocation, index) => <div key={allocation.name}><span>{allocation.name}</span><input inputMode="decimal" value={allocation.percentage} onChange={(event) => setAllocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, percentage: event.target.value.replace(/[^\d.]/g, "") } : item))} /><small>%</small></div>)}<div className="launchpad-allocation-total"><span>Total</span><strong className={allocationTotal === "100" ? "is-valid" : "is-invalid"}>{allocationTotal}%</strong></div>{errors.allocations && <small>{errors.allocations}</small>}</fieldset>
                  <button type="button" className="launchpad-gold launchpad-preview-button" onClick={() => void previewSandbox()}><Sparkles size={15} /> Preview Sandbox Configuration</button>
                  {errors.preview && <small>{errors.preview}</small>}
                </div>
                <aside className="launchpad-preview">
                  <div className="launchpad-token-preview"><span className="launchpad-token-logo">{draft.symbol ? draft.symbol.slice(0, 3) : "EXA"}</span><div><strong>{draft.name || "Token Name"}</strong><small>{draft.symbol || "SYMBOL"} · {draft.network}</small></div></div>
                  <div className="launchpad-preview-row"><span>Supply</span><strong>{draft.supply || "0"}</strong></div>
                  <div className="launchpad-preview-row"><span>Launch mode</span><strong>{LAUNCH_MODES.find((item) => item.id === draft.mode)?.name || "Not selected"}</strong></div>
                  <div className="launchpad-preview-row"><span>Deployment</span><strong>Disabled</strong></div>
                  {sandboxPreview && <div className="launchpad-sandbox-result" role="status"><ShieldCheck size={16} /><div><strong>Sandbox preview created</strong><p>Local simulation only. No chain address or transaction was generated.</p></div></div>}
                  <div className="launchpad-warning"><LockKeyhole size={15} /> Create Token remains disabled until an authorized launch backend is connected.</div>
                </aside>
              </div>
            </section>
          )}

          {active === "pulse" && (
            <section>
              <div className="launchpad-section-heading"><div><span>EXAPULSE</span><h2>Token discovery terminal</h2><p>Verified launch records are available. Market metrics and rankings remain unavailable.</p></div><span className="launchpad-status">{pulse.loading ? "Loading" : "Read-only"}</span></div>
              {pulse.error && <div className="launchpad-saved">{pulse.error}</div>}
              <div className="launchpad-pulse-grid">
                {[["New Launches", pulse.newly_launched], ["Near Graduation", pulse.near_graduation], ["Graduated", pulse.graduated]].map(([title, rows]) => <section key={title}><h3>{title}</h3>{rows.length ? rows.map((token) => <div key={token.mint_address} className="launchpad-pulse-row"><strong>{token.name}</strong><span>{token.symbol} · {token.network}</span></div>) : <div className="launchpad-empty"><Search size={19} /><strong>No verified tokens</strong><p>Authoritative launch data is required.</p></div>}</section>)}
              </div>
            </section>
          )}

          {active === "discover" && <ModuleEmpty title="Discover Tokens" copy="The token discovery service is not connected. Search and ranking controls remain unavailable." icon={Search} />}
          {active === "watchlist" && <ModuleEmpty title="Watchlist" copy="Saved watchlists require the ExaLaunch watchlist service." icon={Sparkles} />}
          {active === "studio" && <ModuleEmpty title="Creator Studio" copy="Creator projects require an authoritative project management backend." icon={Users} />}
          {active === "shield" && <ModuleEmpty title="ExaShield" copy="Enter a token mint address in the future security service. No security result is fabricated here." icon={ShieldCheck} />}
          {active === "lock" && <ModuleEmpty title="ExaLock" copy="Vesting and liquidity lock transactions are unavailable until audited contracts are integrated." icon={LockKeyhole} />}
          {active === "distribution" && (
            <section className="launchpad-distribution">
              <div className="launchpad-section-heading"><div><span>GLOBAL DISTRIBUTION</span><h2>External market visibility</h2><p>Provider status and token visibility are verified independently.</p></div></div>
              {distribution.error && <div className="launchpad-saved">{distribution.error}</div>}
              {!distribution.projects.some((item) => item.token?.mint_address) && <div className="launchpad-empty-panel"><CircleDollarSign size={22} /><div><strong>No verified mint address</strong><p>Distribution checks require a project token with a verified on-chain mint.</p></div></div>}
              <div className="launchpad-provider-grid">
                {distribution.providers.map((provider) => {
                  const record = distribution.records.find((item) => item.provider?.code === provider.code);
                  const canSync = ["CONFIGURED", "CONNECTION_VERIFIED"].includes(provider.integration_status);
                  return (
                    <article key={provider.code}>
                      <span>{provider.category}</span><h3>{provider.name}</h3>
                      <p>{provider.integration_status}</p>
                      <small>{record?.token_visibility_status || "NOT_CHECKED"}</small>
                      {record?.external_url && <a href={record.external_url} target="_blank" rel="noreferrer">Verified external link</a>}
                      <button type="button" className="launchpad-outline" disabled={!canSync || distribution.loading} onClick={() => void syncDistribution(provider.code)}>
                        {canSync ? "Verify visibility" : "Unavailable"}
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
          {active === "listing" && <ModuleEmpty title="Listing Readiness" copy="Listing readiness can be added only after the existing Listing Platform API is authorized." icon={FileText} />}
          {active === "developers" && <ModuleEmpty title="Developer API" copy="ExaLaunch API credentials and SDK resources are planned. Use the existing Developer Platform for available resources." icon={Blocks} />}
        </div>
      </section>
    </main>
  );
}

function ModuleEmpty({ title, copy, icon: Icon }) {
  return (
    <section className="launchpad-module-empty">
      <span><Icon size={24} /></span>
      <h1>{title}</h1>
      <p>{copy}</p>
      <button type="button" className="launchpad-outline" disabled>Unavailable</button>
    </section>
  );
}
