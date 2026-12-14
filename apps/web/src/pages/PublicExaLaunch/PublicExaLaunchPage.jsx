import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Blocks,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  ExternalLink,
  Globe2,
  LockKeyhole,
  Rocket,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { getApiBaseUrl } from "../../config/apiConfig";
import "./publicExaLaunch.css";

const API = `${getApiBaseUrl() || ""}/api/v1/public/launchpad`;
const PROVIDERS = ["DEX Screener", "Axiom", "GMGN", "Photon", "BullX", "Raydium", "Meteora", "Jupiter", "Birdeye", "GeckoTerminal", "DEXTools", "Phantom", "Solflare", "Solscan", "CoinMarketCap", "CoinGecko", "OKX DEX", "Defined"];
const FAQS = [
  ["What is ExaLaunch?", "ExaLaunch is ExaEarn's blockchain project operating platform for supported token configuration, launch workflows, market discovery, security information and external market visibility."],
  ["Can I create a token without coding?", "Supported standardized templates are designed for no-code configuration. Deployment remains disabled until the applicable backend and signing controls are approved."],
  ["Which blockchains are supported?", "Solana is the only currently registered launch network. Other networks are not yet operational."],
  ["How much does token creation cost?", "No creation fee is advertised because an approved fee configuration is not available."],
  ["What is a bonding curve?", "A bonding curve is a protocol-defined pricing and reserve model used by supported launch systems. Its exact behavior depends on the selected protocol."],
  ["What does token graduation mean?", "Graduation means a protocol-authoritative threshold has been met and the configured migration process has been verified. It is not inferred from interface activity."],
  ["Will my token appear on DEX Screener?", "DEX Screener is a read-only integration target. Token visibility is verified independently and is not guaranteed."],
  ["Can my token be traded on Axiom?", "Axiom integration is not yet operational. Token visibility must be verified through an approved provider workflow."],
  ["How does creator revenue work?", "Creator revenue depends on verified protocol configuration and actual on-chain activity. No earnings are guaranteed."],
  ["Can I lock team tokens or liquidity?", "Locking workflows are planned. A token or liquidity position is only considered locked when blockchain evidence verifies it."],
  ["What is Token Passport?", "Token Passport presents blockchain-verified identity, supply, authority, metadata, security and distribution information without conflating it with creator claims."],
  ["Can I apply for ExaEarn exchange listing?", "Eligible projects may prepare a listing application through the existing Listing Platform. Deployment or DEX graduation does not guarantee approval."],
  ["Are launched tokens guaranteed to be safe?", "No. Security findings help evaluate risk but do not guarantee that a token is safe or free from malicious behavior."],
];

function request(path) {
  return fetch(`${API}${path}`, { headers: { Accept: "application/json" } }).then(async (response) => {
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || "ExaLaunch information is temporarily unavailable.");
    return payload.data;
  });
}

function appUrl(path = "/launchpad") {
  const hostname = window.location.hostname;
  const base = hostname === "localhost" || hostname === "127.0.0.1" ? window.location.origin : "https://app.exaearn.com";
  return `${base}${path}`;
}

function routeName() {
  const segments = window.location.pathname.split("/").filter(Boolean).map((segment) => segment.toLowerCase());
  if (segments[0] !== "launchpad") return "overview";
  return segments[1] || "overview";
}

const PUBLIC_ROUTES = new Set([
  "overview", "discover", "pulse", "token", "passport", "create", "express", "pro",
  "fair-launch", "verified", "scanner", "distribution", "projects", "resources",
]);

function titleCase(value) {
  return String(value || "").replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function Status({ children }) {
  const value = String(children);
  const tone = ["AVAILABLE", "READ_ONLY_OPERATIONAL", "CONFIGURED", "CONNECTION_VERIFIED"].includes(value) ? "positive" : "neutral";
  return <span className={`public-launchpad-status ${tone}`}>{titleCase(value)}</span>;
}

function Header() {
  const path = routeName();
  const links = [
    ["overview", "Overview"], ["discover", "Discover Tokens"], ["pulse", "ExaPulse"], ["create", "Create Token"],
    ["projects", "Verified Projects"], ["scanner", "Token Scanner"], ["resources", "Resources"],
    ["launches", "Launches", "https://launchpad.exaearn.com/launchpad/launches"],
    ["launchpool", "Launchpool", "https://launchpad.exaearn.com/launchpad/launchpool"],
    ["calendar", "Calendar", "https://launchpad.exaearn.com/launchpad/calendar"],
    ["my-projects", "My Projects", "https://launchpad.exaearn.com/launchpad/projects"],
    ["participations", "My Participations", "https://launchpad.exaearn.com/launchpad/participations"],
    ["claims", "Claims", "https://launchpad.exaearn.com/launchpad/claims"],
    ["apply", "Apply", "https://launchpad.exaearn.com/launchpad/apply"],
  ];
  return (
    <header className="public-launchpad-header">
      <a href="/launchpad" className="public-launchpad-brand" aria-label="ExaLaunch home"><span><Rocket size={18} /></span><div><strong>ExaLaunch</strong><small>Create · Launch · Grow</small></div></a>
      <nav aria-label="ExaLaunch" className="public-launchpad-nav">
        {links.map(([key, label, href]) => <a key={key} className={path === key ? "active" : ""} href={href || `/launchpad/${key === "overview" ? "" : key}`}>{label}</a>)}
      </nav>
      <a className="public-launchpad-sign-in" href={appUrl("/login")}>Sign in</a>
    </header>
  );
}

function Footer() {
  return (
    <footer className="public-launchpad-footer">
      <div><strong>ExaLaunch</strong><p>Create on ExaEarn. Launch on-chain. Discover globally.</p></div>
      <nav aria-label="ExaLaunch footer">
        <a href="/launchpad/discover">Discover</a><a href="/launchpad/resources">Resources</a><a href="/launchpad/distribution">Distribution</a><a href="/launchpad/scanner">Security scanner</a>
      </nav>
      <p>ExaEarn · One account. One wallet. One home.</p>
    </footer>
  );
}

function PageShell({ children, wide = false }) {
  return <div className="public-launchpad-page"><Header /><main className={wide ? "public-launchpad-main wide" : "public-launchpad-main"}>{children}</main><Footer /></div>;
}

function HeroArt() {
  return (
    <div className="public-launchpad-hero-art" aria-label="Abstract blockchain launch illustration">
      <div className="public-launchpad-orbit orbit-one" /><div className="public-launchpad-orbit orbit-two" />
      <div className="public-launchpad-token-core"><Blocks size={42} /><span>EXA</span></div>
      {[["n1", "SOL"], ["n2", "DEX"], ["n3", "MARKET"], ["n4", "VERIFY"]].map(([key, label]) => <span key={key} className={`public-launchpad-node ${key}`}>{label}</span>)}
    </div>
  );
}

function LandingPage() {
  const [statistics, setStatistics] = useState(null);
  const [providers, setProviders] = useState([]);
  const [capabilities, setCapabilities] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([request("/statistics"), request("/distribution/providers"), request("/capabilities")])
      .then(([stats, providerRows, capabilityRows]) => {
        if (!active) return;
        setStatistics(stats);
        setProviders(providerRows);
        setCapabilities(capabilityRows);
      })
      .catch((exception) => active && setError(exception.message));
    return () => { active = false; };
  }, []);

  const launchModes = [
    ["Express Launch", "Standardized no-code configuration with sandbox-only availability.", "SIMULATION_ONLY", "express"],
    ["Pro Launch", "Advanced tokenomics and liquidity configuration.", "COMING_SOON", "pro"],
    ["Fair Launch", "Transparent supported distribution configurations.", "COMING_SOON", "fair-launch"],
    ["Verified Launch", "Independent project review and applicable compliance requirements.", "COMING_SOON", "verified"],
  ];

  return (
    <PageShell wide>
      <section className="public-launchpad-hero">
        <div>
          <p className="public-launchpad-kicker">CREATE. LAUNCH. GROW.</p>
          <h1>Your Vision. Your Token.<br /><span>The World’s Market.</span></h1>
          <p className="public-launchpad-lead">Create, launch and grow your blockchain project through one powerful ecosystem, from supported token configuration to global market discovery.</p>
          <div className="public-launchpad-actions"><a className="public-launchpad-primary" href="/launchpad/create">Create Your Token <ArrowRight size={16} /></a><a className="public-launchpad-secondary" href="/launchpad/discover">Explore Markets</a></div>
          <p className="public-launchpad-note"><CheckCircle2 size={14} /> No coding required for supported launch templates.</p>
        </div>
        <HeroArt />
      </section>

      {error ? <div role="alert" className="public-launchpad-error">{error}</div> : null}
      <section className="public-launchpad-stat-row" aria-label="ExaLaunch platform statistics">
        {[["Total Tokens Launched", statistics?.total_tokens_launched], ["Active Launches", statistics?.active_launches], ["Graduated Tokens", statistics?.graduated_tokens], ["Verified Trading Volume", statistics?.verified_trading_volume], ["Active Creators", statistics?.active_creators]].map(([label, value]) =>
          <article key={label}><span>{label}</span><strong>{value === null || value === undefined ? "Unavailable" : value.toLocaleString()}</strong></article>)}
      </section>

      <section className="public-launchpad-section">
        <div className="public-launchpad-section-heading"><div><p>MARKET DISCOVERY</p><h2>Discover the Next Generation of Tokens</h2><span>Explore authoritative launch records, verified markets and security information.</span></div><a href="/launchpad/discover">View all markets <ArrowRight size={15} /></a></div>
        <div className="public-launchpad-discovery-preview">
          <div><TrendingUp size={22} /><strong>No verified market rankings yet</strong><p>Market rankings are displayed only when launch and market data are available from authoritative sources.</p></div>
          <a href="/launchpad/discover">Open discovery</a>
        </div>
      </section>

      <section className="public-launchpad-section">
        <div className="public-launchpad-section-heading"><div><p>LAUNCH EXPERIENCES</p><h2>Choose the right launch workflow</h2></div></div>
        <div className="public-launchpad-card-grid">
          {launchModes.map(([name, description, state, slug]) => <article key={name}><Rocket size={22} /><h3>{name}</h3><p>{description}</p><Status>{state}</Status><a href={`/launchpad/${slug}`}>Explore <ArrowRight size={14} /></a></article>)}
        </div>
      </section>

      <section className="public-launchpad-section public-launchpad-distribution-section">
        <div className="public-launchpad-section-heading"><div><p>GLOBAL DISTRIBUTION</p><h2>Launch Here. Discover Globally.</h2><span>Provider visibility and token visibility are independent. Registration does not mean integration or approval.</span></div></div>
        <div className="public-launchpad-provider-grid">
          {PROVIDERS.map((name) => {
            const provider = providers.find((item) => item.name === name);
            return <article key={name}><Globe2 size={17} /><div><strong>{name}</strong><small>{provider ? titleCase(provider.integration_status) : "Registry unavailable"}</small></div></article>;
          })}
        </div>
        <a className="public-launchpad-text-link" href="/launchpad/distribution">Review provider capabilities <ArrowRight size={14} /></a>
      </section>

      <section className="public-launchpad-section">
        <div className="public-launchpad-section-heading"><div><p>CREATOR INFRASTRUCTURE</p><h2>Everything You Need to Build and Grow</h2></div></div>
        <div className="public-launchpad-feature-grid">
          {[
            [Blocks, "ExaFactory", "Supported token configuration and unsigned previews."],
            [TrendingUp, "ExaPulse", "Authoritative market discovery when data is available."],
            [Users, "Creator Studio", "Project and creator operations in the authenticated app."],
            [ShieldCheck, "ExaShield", "Evidence-based security review; no safety guarantee."],
            [LockKeyhole, "ExaLock", "Vesting and lock workflows awaiting verified execution."],
            [CircleDollarSign, "Global Distribution", "Read-only provider and token visibility checks."],
          ].map(([Icon, name, description]) => <article key={name}><Icon size={20} /><h3>{name}</h3><p>{description}</p></article>)}
        </div>
      </section>

      <section className="public-launchpad-section public-launchpad-security">
        <div><p>SECURITY AND TRANSPARENCY</p><h2>Build with Transparency.<br />Launch with Confidence.</h2><p>Blockchain-verifiable identity, supply, authority, liquidity and security information help users evaluate risk. They do not guarantee token safety.</p></div>
        <div><span><ShieldCheck size={18} /> Mint and authority monitoring</span><span><BookOpen size={18} /> Verifiable token metadata</span><span><CircleDollarSign size={18} /> Liquidity evidence</span><span><Sparkles size={18} /> Continuous risk review</span></div>
      </section>

      <section className="public-launchpad-section">
        <div className="public-launchpad-section-heading"><div><p>FROM LAUNCH TO LISTING</p><h2>On-chain Launch to Exchange Listing Consideration</h2><span>Verified project information can support an independent application through ExaEarn’s existing Listing Platform.</span></div></div>
        <div className="public-launchpad-actions"><a className="public-launchpad-primary" href="/listing">Explore Listing Requirements</a><a className="public-launchpad-secondary" href={appUrl("/listing")}>Apply for Listing</a></div>
      </section>

      <section className="public-launchpad-section">
        <div className="public-launchpad-section-heading"><div><p>COMMON QUESTIONS</p><h2>ExaLaunch, explained clearly</h2></div></div>
        <div className="public-launchpad-faq">{FAQS.map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={17} /></summary><p>{answer}</p></details>)}</div>
      </section>

      <section className="public-launchpad-final"><p>YOUR NEXT BIG IDEA STARTS HERE.</p><h2>Create your token, establish your project and connect with a global ecosystem.</h2><div><a href="/launchpad/create">Start Building</a><a href="/launchpad/pulse">Explore ExaPulse</a></div></section>
      <span className="public-launchpad-capability">{capabilities?.deployment === "SIGNING_BLOCKED" ? "Mainnet deployment is currently blocked." : "Deployment capability is configured."}</span>
    </PageShell>
  );
}

function DiscoveryPage() {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      fetch(`${API}/tokens?per_page=24&search=${encodeURIComponent(search)}`, { signal: controller.signal, headers: { Accept: "application/json" } })
        .then(async (response) => { const payload = await response.json(); if (!response.ok) throw new Error(payload.message || "Token discovery failed."); return payload.data; })
        .then((payload) => setRows(payload.data || []))
        .catch((exception) => { if (exception.name !== "AbortError") setError(exception.message); })
        .finally(() => setLoading(false));
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [search]);

  return (
    <PageShell>
      <section className="public-launchpad-page-heading"><p>PUBLIC DISCOVERY</p><h1>Discover verified token records</h1><span>Search by name, symbol or exact Solana mint address. Identical symbols are never merged.</span></section>
      <label className="public-launchpad-search"><Search size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, symbol or exact mint address" /></label>
      {error ? <div role="alert" className="public-launchpad-error">{error}</div> : null}
      {loading ? <div className="public-launchpad-loading">Loading authoritative token records…</div> : null}
      {!loading && !rows.length ? <div className="public-launchpad-empty"><Search size={24} /><h2>No public token records found</h2><p>Tokens appear here only when a verified mint address and public project visibility are available.</p></div> : null}
      <div className="public-launchpad-token-grid">{rows.map((token) => <article key={token.mint_address}><div className="public-launchpad-token-logo">{token.symbol?.slice(0, 3) || "T"}</div><div><h2>{token.name}</h2><p>{token.symbol} · {token.network}</p></div><span className="public-launchpad-mint">{token.mint_address}</span><div className="public-launchpad-token-meta"><span>Supply<strong>{token.total_supply}</strong></span><span>Market<strong>Unavailable</strong></span></div><a href={`/launchpad/token/${token.network.toLowerCase()}/${token.mint_address}`}>View market <ArrowRight size={14} /></a></article>)}</div>
    </PageShell>
  );
}

function TokenPage() {
  const segments = window.location.pathname.split("/").filter(Boolean);
  const network = segments[2] || "solana";
  const address = segments[3] || "";
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    request(`/tokens/${encodeURIComponent(network)}/${encodeURIComponent(address)}`)
      .then((value) => active && setPayload(value))
      .catch((exception) => active && setError(exception.message));
    return () => { active = false; };
  }, [network, address]);

  const token = payload?.token;
  return (
    <PageShell>
      {error ? <div role="alert" className="public-launchpad-error">{error}</div> : null}
      {!token && !error ? <div className="public-launchpad-loading">Loading token information…</div> : null}
      {token ? <>
        <section className="public-launchpad-token-heading"><div className="public-launchpad-token-logo large">{token.symbol?.slice(0, 3)}</div><div><p>{token.network} · {token.standard}</p><h1>{token.name} <span>{token.symbol}</span></h1><code>{token.mint_address}</code></div><div className="public-launchpad-actions"><a className="public-launchpad-primary" href={appUrl(`/launchpad/token/${network}/${address}`)}>Trade in ExaEarn</a><a className="public-launchpad-secondary" href={`/launchpad/passport/${network}/${address}`}>View Passport</a></div></section>
        <section className="public-launchpad-market-grid">
          {[["Current price", "Unavailable"], ["Market capitalization", "Unavailable"], ["FDV", "Unavailable"], ["24h volume", "Unavailable"], ["Liquidity", "Unavailable"], ["Holder count", "Unavailable"]].map(([label, value]) => <article key={label}><span>{label}</span><strong>{value}</strong></article>)}
        </section>
        <section className="public-launchpad-detail-grid"><article><h2>Market information</h2><p>Market values are withheld until an authoritative market source provides exact-mint data.</p></article><article><h2>External visibility</h2>{payload.distribution?.length ? payload.distribution.map((item) => <div key={item.provider_code}><span>{item.provider}</span><Status>{item.token_visibility_status}</Status></div>) : <p>No provider visibility records are available.</p>}</article></section>
      </> : null}
    </PageShell>
  );
}

function PassportPage() {
  const segments = window.location.pathname.split("/").filter(Boolean);
  const network = segments[2];
  const address = segments[3];
  const [passport, setPassport] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    request(`/tokens/${encodeURIComponent(network)}/${encodeURIComponent(address)}/passport`).then((value) => active && setPassport(value)).catch((exception) => active && setError(exception.message));
    return () => { active = false; };
  }, [network, address]);
  return <PageShell><section className="public-launchpad-page-heading"><p>TOKEN PASSPORT</p><h1>Verifiable token identity</h1><span>Blockchain-verified fields are separated from creator statements and third-party observations.</span></section>{error ? <div role="alert" className="public-launchpad-error">{error}</div> : null}{passport ? <div className="public-launchpad-passport"><dl>{Object.entries(passport).filter(([key]) => !["authorities", "metadata"].includes(key)).map(([key, value]) => <div key={key}><dt>{titleCase(key)}</dt><dd>{value === null || value === undefined ? "Unknown" : String(value)}</dd></div>)}</dl><article><h2>Authorities</h2><pre>{JSON.stringify(passport.authorities ?? {}, null, 2)}</pre></article><article><h2>Metadata</h2><pre>{JSON.stringify(passport.metadata ?? {}, null, 2)}</pre></article></div> : !error ? <div className="public-launchpad-loading">Loading passport…</div> : null}</PageShell>;
}

function ScannerPage() {
  const [address, setAddress] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const scan = async (event) => {
    event.preventDefault();
    setBusy(true); setError(""); setResult(null);
    try { setResult(await request(`/tokens/solana/${encodeURIComponent(address.trim())}/security`)); }
    catch (exception) { setError(exception.message); }
    finally { setBusy(false); }
  };
  return <PageShell><section className="public-launchpad-page-heading"><p>EXASHIELD SCANNER</p><h1>Review available token security evidence</h1><span>Unknown findings are not passed checks. This scanner does not certify a token as safe.</span></section><form className="public-launchpad-scanner" onSubmit={scan}><label htmlFor="mint">Solana mint address</label><div><input id="mint" value={address} onChange={(event) => setAddress(event.target.value)} required pattern="[1-9A-HJ-NP-Za-km-z]{32,44}" placeholder="Enter exact mint address" /><button disabled={busy}>{busy ? "Checking…" : "Scan token"}</button></div></form>{error ? <div role="alert" className="public-launchpad-error">{error}</div> : null}{result ? <div className="public-launchpad-security-result"><ShieldCheck size={24} /><div><h2>Security state: {titleCase(result.state)}</h2><p>{result.disclaimer}</p></div></div> : null}</PageShell>;
}

function DistributionPage() {
  const [providers, setProviders] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => { let active = true; request("/distribution/providers").then((value) => active && setProviders(value)).catch((exception) => active && setError(exception.message)); return () => { active = false; }; }, []);
  return <PageShell><section className="public-launchpad-page-heading"><p>GLOBAL DISTRIBUTION</p><h1>External market visibility, verified independently</h1><span>Provider connection status is separate from token visibility. No external listing or partnership is implied.</span></section>{error ? <div role="alert" className="public-launchpad-error">{error}</div> : null}<div className="public-launchpad-provider-table">{providers.map((provider) => <article key={provider.code}><div><strong>{provider.name}</strong><span>{titleCase(provider.category)}</span></div><Status>{provider.integration_status}</Status><span>{provider.verification_mode === "MANUAL" ? "Manual verification" : "Automated"}</span><small>{provider.last_checked_at ? `Checked ${new Date(provider.last_checked_at).toLocaleString()}` : "Never checked"}</small></article>)}</div></PageShell>;
}

function PulsePage() {
  const [pulse, setPulse] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    request("/pulse").then((value) => active && setPulse(value)).catch((exception) => active && setError(exception.message));
    return () => { active = false; };
  }, []);
  const columns = [
    ["New launches", pulse?.newly_launched ?? []],
    ["Near graduation", pulse?.near_graduation ?? []],
    ["Graduated", pulse?.graduated ?? []],
  ];
  return (
    <PageShell>
      <section className="public-launchpad-page-heading"><p>EXAPULSE</p><h1>Read-only token discovery</h1><span>Records are sourced from the ExaLaunch database. Market metrics and rankings remain unavailable until protocol-authoritative data is connected.</span></section>
      {error ? <div role="alert" className="public-launchpad-error">{error}</div> : null}
      {!pulse && !error ? <div className="public-launchpad-loading">Loading ExaPulse…</div> : null}
      {pulse ? <>
        <div className="public-launchpad-pulse-grid">{columns.map(([title, rows]) => <section key={title}><h2>{title}</h2>{rows.length ? rows.map((token) => <article key={token.mint_address}><strong>{token.name}</strong><span>{token.symbol} · {token.network}</span><a href={`/launchpad/token/${token.network.toLowerCase()}/${token.mint_address}`}>View token</a></article>) : <p>No verified records.</p>}</section>)}</div>
        <div className="public-launchpad-error">Observed {pulse.freshness?.observed_at ? new Date(pulse.freshness.observed_at).toLocaleString() : "unknown"}. Prices, volume, liquidity, rankings and graduation progress are not available.</div>
      </> : null}
    </PageShell>
  );
}

function SimplePage({ route }) {
  const copy = {
    create: ["Create a token configuration", "Explore a supported template, save a draft and continue to the authenticated ExaLaunch application. No token is deployed from this page.", "Start configuration", "/launchpad/create"],
    express: ["Express Launch", "A standardized, no-code launch workflow for supported templates. Current availability is simulation-only.", "Preview configuration", "/launchpad/create"],
    pro: ["Pro Launch", "Advanced tokenomics and liquidity configuration is planned and not yet operational.", "View available workflows", "/launchpad"],
    "fair-launch": ["Fair Launch", "Transparent distribution workflows remain subject to approved protocol and compliance controls.", "View available workflows", "/launchpad"],
    verified: ["Verified Launch", "Structured project applications require independent review and applicable compliance requirements.", "View project directory", "/launchpad/projects"],
    pulse: ["ExaPulse", "Read-only market discovery is unavailable until authoritative launch and market records are connected.", "Explore token records", "/launchpad/discover"],
    projects: ["Verified projects", "No approved public projects are currently available.", "Discover tokens", "/launchpad/discover"],
    resources: ["ExaLaunch resources", "Learn about token configuration, authorities, bonding curves, liquidity, security and listing readiness.", "Open security scanner", "/launchpad/scanner"],
  };
  const [title, description, action, href] = copy[route] || ["ExaLaunch", "This public experience is not yet available.", "Return to ExaLaunch", "/launchpad"];
  return <PageShell><section className="public-launchpad-simple"><p>EXALAUNCH</p><h1>{title}</h1><span>{description}</span><div className="public-launchpad-actions">{route === "create" ? <a className="public-launchpad-primary" href={appUrl("/launchpad/create")}>{action}</a> : <a className="public-launchpad-primary" href={href}>{action}</a>}<a className="public-launchpad-secondary" href="/launchpad">Overview</a></div></section></PageShell>;
}

export default function PublicExaLaunchPage() {
  const route = routeName();
  useEffect(() => {
    const metadata = {
      overview: ["ExaLaunch — Create, Launch and Grow Blockchain Tokens | ExaEarn", "Create, launch and grow blockchain projects with supported token configuration, market discovery, security analytics and global visibility."],
      discover: ["Discover Tokens | ExaLaunch", "Explore authoritative ExaLaunch token records and verified mint addresses."],
      pulse: ["ExaPulse | ExaLaunch", "Read-only blockchain project and market discovery from ExaLaunch."],
      scanner: ["ExaShield Token Scanner | ExaLaunch", "Review available blockchain token security evidence without assuming safety."],
      distribution: ["Global Distribution | ExaLaunch", "Inspect actual ExaLaunch provider integration and token visibility states."],
      create: ["Create a Token | ExaLaunch", "Preview supported token configuration and continue securely to the authenticated ExaLaunch application."],
    };
    const [title, description] = metadata[route] || ["ExaLaunch | ExaEarn", "Create, launch and grow blockchain projects on ExaEarn."];
    document.title = title;
    let tag = document.querySelector('meta[name="description"]');
    if (!tag) { tag = document.createElement("meta"); tag.name = "description"; document.head.append(tag); }
    tag.content = description;
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) { canonical = document.createElement("link"); canonical.rel = "canonical"; document.head.append(canonical); }
    canonical.href = `${window.location.origin}${window.location.pathname}`;
  }, [route]);

  const content = useMemo(() => {
    if (!PUBLIC_ROUTES.has(route)) {
      return <PageShell><section className="public-launchpad-simple"><p>404</p><h1>ExaLaunch page not found</h1><span>The requested public route does not exist.</span><div className="public-launchpad-actions"><a className="public-launchpad-primary" href="/launchpad">Return to ExaLaunch</a></div></section></PageShell>;
    }
    if (route === "overview") return <LandingPage />;
    if (route === "discover") return <DiscoveryPage />;
    if (route === "token") return <TokenPage />;
    if (route === "passport") return <PassportPage />;
    if (route === "scanner") return <ScannerPage />;
    if (route === "distribution") return <DistributionPage />;
    if (route === "pulse") return <PulsePage />;
    return <SimplePage route={route} />;
  }, [route]);
  return content;
}
