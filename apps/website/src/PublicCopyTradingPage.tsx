import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { tx } from "./i18n";
import "./styles/copy-trading.css";

type PublicCopyTradingPageProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  traderId?: string;
};

type Trader = {
  id: number;
  lead_trader_uuid?: string;
  display_name?: string | null;
  bio?: string | null;
  status?: string;
  supported_products?: string[];
  performance_score?: number | string | null;
  risk_score?: number | string | null;
  followers_count?: number | string | null;
  copy_aum?: number | string | null;
  profit_share_rate?: number | string | null;
  approved_at?: string | null;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function extractLeaders(payload: unknown): Trader[] {
  if (!payload || typeof payload !== "object") return [];
  const root = asRecord(payload);
  if (Array.isArray(root.data)) return root.data as Trader[];
  const data = asRecord(root.data);
  if (Array.isArray(data.data)) return data.data as Trader[];
  return [];
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function toText(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function traderName(trader: Trader): string {
  return toText(trader.display_name, `Lead trader #${trader.id}`);
}

function formatMetric(value: unknown): string {
  const number = toNumber(value);
  return number === null
    ? "—"
    : number.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatAum(value: unknown): string {
  const number = toNumber(value);
  return number === null
    ? "—"
    : `${number.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT`;
}

function formatProfitShare(value: unknown): string {
  const number = toNumber(value);
  return number === null
    ? "—"
    : `${(number * 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
}

function SectionHeading({
  eyebrow,
  title,
  copy,
  action,
}: {
  eyebrow: string;
  title: string;
  copy: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="copy-section-heading">
      <div>
        <span>{tx(eyebrow)}</span>
        <h2>{tx(title)}</h2>
        <p>{tx(copy)}</p>
      </div>
      {action}
    </div>
  );
}

function PerformanceSparkline({ score }: { score: unknown }) {
  const value = toNumber(score);
  if (value === null) return <div className="copy-sparkline unavailable">Performance score unavailable</div>;
  const bounded = Math.max(0, Math.min(100, value));
  const y = 38 - bounded * 0.28;
  const color = bounded >= 50 ? "#22c55e" : "#ef4444";
  return (
    <svg className="copy-sparkline" viewBox="0 0 180 48" role="img" aria-label={`Performance score ${bounded.toFixed(2)} out of 100`}>
      <line x1="0" y1="12" x2="180" y2="12" stroke="#253247" strokeWidth="1"/>
      <line x1="0" y1="36" x2="180" y2="36" stroke="#253247" strokeWidth="1"/>
      <path d={`M2 40 C35 ${y + 6},58 ${y - 3},86 ${y + 2} S145 ${y - 5},178 ${y}`} fill="none" stroke={color} strokeWidth="2"/>
      <circle cx="178" cy={y} r="3" fill={color}/>
    </svg>
  );
}

function EcosystemIllustration() {
  return (
    <div className="copy-ecosystem" aria-label="Copy Trading ecosystem illustration">
      <div className="copy-chart-grid"/>
      <svg viewBox="0 0 520 300" role="img" aria-label="Lead trader connected to followers">
        <g fill="none" stroke="#6f8faf" strokeOpacity=".55">
          <path d="M260 150L122 74M260 150L398 70M260 150L126 226M260 150L398 230"/>
        </g>
        <g fill="#e8b94f">
          <circle cx="260" cy="150" r="4"/><circle cx="122" cy="74" r="3"/>
          <circle cx="398" cy="70" r="3"/><circle cx="126" cy="226" r="3"/>
          <circle cx="398" cy="230" r="3"/>
        </g>
        <path d="M44 242C100 230 132 210 178 218C230 227 258 190 302 198C360 208 408 168 476 184" fill="none" stroke="#253247" strokeWidth="2"/>
      </svg>
      <div className="copy-central"><span>LEAD</span></div>
      <div className="copy-follower copy-follower-one">F1</div>
      <div className="copy-follower copy-follower-two">F2</div>
      <div className="copy-follower copy-follower-three">F3</div>
      <div className="copy-follower copy-follower-four">F4</div>
    </div>
  );
}

function TraderCard({
  trader,
  onView,
  onCopy,
}: {
  trader: Trader;
  onView: (trader: Trader) => void;
  onCopy: (trader: Trader) => void;
}) {
  const products = (trader.supported_products || []).map((item) => item.toUpperCase());
  const available = products.length > 0 && trader.status === "active";
  return (
    <article>
      <div className="copy-trader-header">
        <div className="copy-avatar"><Users size={17}/></div>
        <div>
          <h3>{traderName(trader)}</h3>
          <small>{trader.approved_at ? "Verified lead trader" : "Approved lead trader"}</small>
        </div>
      </div>
      <div className="copy-featured-performance">
        <small>Performance score</small>
        <strong className={toNumber(trader.performance_score) !== null && toNumber(trader.performance_score)! < 0 ? "negative" : "positive"}>
          {formatMetric(trader.performance_score)}
        </strong>
      </div>
      <PerformanceSparkline score={trader.performance_score}/>
      <dl>
        <div><dt>Market</dt><dd>{products.length ? products.join(" / ") : "—"}</dd></div>
        <div><dt>Copiers</dt><dd>{formatMetric(trader.followers_count)}</dd></div>
        <div><dt>Copy AUM</dt><dd>{formatAum(trader.copy_aum)}</dd></div>
        <div><dt>Profit share</dt><dd>{formatProfitShare(trader.profit_share_rate)}</dd></div>
        <div><dt>Risk score</dt><dd>{formatMetric(trader.risk_score)}</dd></div>
        <div><dt>Status</dt><dd>{trader.status === "active" ? "Available" : "Unavailable"}</dd></div>
      </dl>
      <div className="copy-card-actions">
        <button type="button" onClick={() => onView(trader)}>View Profile</button>
        <button type="button" className="primary" disabled={!available} onClick={() => onCopy(trader)}>Copy</button>
      </div>
    </article>
  );
}

export default function PublicCopyTradingPage({
  apiBaseUrl,
  appUrl,
  traderId,
}: PublicCopyTradingPageProps) {
  const [traders, setTraders] = useState<Trader[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [market, setMarket] = useState("all");
  const [category, setCategory] = useState("top");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("performance");
  const [selectedTrader, setSelectedTrader] = useState<Trader | null>(null);
  const [copyTrader, setCopyTrader] = useState<Trader | null>(null);
  const [investment, setInvestment] = useState("");
  const [copyMode, setCopyMode] = useState("Fixed amount per trade");

  const apiUrl = (path: string) => `${apiBaseUrl.replace(/\/+$/, "")}${path}`;
  const loginUrl = appUrl(`/login?returnTo=${encodeURIComponent("/copy-trading")}`);
  const registerUrl = appUrl(`/register?returnTo=${encodeURIComponent("/copy-trading")}`);
  const copyUrl = (trader: Trader) => appUrl(
    `/login?returnTo=${encodeURIComponent(`/copy-trading?traderId=${encodeURIComponent(String(trader.id))}`)}`,
  );

  useEffect(() => {
    document.title = "Copy Trading — Discover Lead Traders | ExaEarn";
    let description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!description) {
      description = document.createElement("meta");
      description.name = "description";
      document.head.appendChild(description);
    }
    description.content = "Discover approved ExaEarn lead traders and review published performance and risk information.";
    const canonicalUrl = `${window.location.origin}/copy-trading`;
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;
    const setOpenGraph = (property: string, content: string) => {
      let element = document.querySelector<HTMLMetaElement>(`meta[property="${property}"]`);
      if (!element) {
        element = document.createElement("meta");
        element.setAttribute("property", property);
        document.head.appendChild(element);
      }
      element.content = content;
    };
    setOpenGraph("og:title", "Copy Trading — Discover Lead Traders | ExaEarn");
    setOpenGraph("og:description", "Discover approved lead traders and review published performance and risk information.");
    setOpenGraph("og:url", canonicalUrl);
    setOpenGraph("og:type", "website");
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    void (async () => {
      try {
        const response = await fetch(
          apiUrl(`/api/v1/public/copy-trading/leaders?product=${encodeURIComponent(market)}&category=${encodeURIComponent(category)}&per_page=30`),
          { headers: { Accept: "application/json" }, signal: controller.signal },
        );
        if (!response.ok) {
          throw new Error(response.status === 503
            ? "Public Copy Trading discovery is temporarily unavailable."
            : "Lead trader information is temporarily unavailable.");
        }
        const payload = await response.json();
        if (active) setTraders(extractLeaders(payload));
      } catch (loadError) {
        if (active && !(loadError instanceof DOMException && loadError.name === "AbortError")) {
          setTraders([]);
          setError(loadError instanceof Error ? loadError.message : "Lead trader information is temporarily unavailable.");
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [apiBaseUrl, market, category]);

  useEffect(() => {
    if (!traderId) return;
    let active = true;
    void (async () => {
      try {
        const response = await fetch(apiUrl(`/api/v1/public/copy-trading/leaders/${encodeURIComponent(traderId)}`), {
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error("Trader profile unavailable");
        const payload = await response.json();
        if (active) setSelectedTrader(asRecord(payload.data) as unknown as Trader);
      } catch {
        if (active) setSelectedTrader(null);
      }
    })();
    return () => { active = false; };
  }, [apiBaseUrl, traderId]);

  useEffect(() => {
    if (!selectedTrader && !copyTrader) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedTrader(null);
        setCopyTrader(null);
      }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selectedTrader, copyTrader]);

  const filteredTraders = useMemo(() => {
    const term = query.trim().toLowerCase();
    const rows = traders.filter((trader) => {
      if (term) {
        const searchable = `${traderName(trader)} ${trader.bio || ""} ${(trader.supported_products || []).join(" ")}`.toLowerCase();
        if (!searchable.includes(term)) return false;
      }
      if (market !== "all" && !(trader.supported_products || []).map((item) => item.toLowerCase()).includes(market)) return false;
      return true;
    });
    return [...rows].sort((left, right) => {
      if (sort === "copiers") return (toNumber(right.followers_count) || 0) - (toNumber(left.followers_count) || 0);
      if (sort === "risk") return (toNumber(left.risk_score) || 0) - (toNumber(right.risk_score) || 0);
      if (sort === "aum") return (toNumber(right.copy_aum) || 0) - (toNumber(left.copy_aum) || 0);
      return (toNumber(right.performance_score) || 0) - (toNumber(left.performance_score) || 0);
    });
  }, [traders, query, market, sort]);

  const featured = filteredTraders.slice(0, 4);
  const totalCopiers = traders.reduce((sum, trader) => sum + (toNumber(trader.followers_count) || 0), 0);
  const totalAum = traders.reduce((sum, trader) => sum + (toNumber(trader.copy_aum) || 0), 0);

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const navItems = [
    ["Overview", "overview"],
    ["Spot Copy Trading", "copy-marketplace"],
    ["Futures Copy Trading", "copy-marketplace"],
    ["Lead Traders", "copy-marketplace"],
    ["Leaderboard", "copy-leaderboard"],
    ["Become a Lead Trader", "copy-become"],
    ["FAQs", "copy-faq"],
  ];

  return (
    <div className="copy-page">
      <nav className="copy-product-nav" aria-label="Copy Trading products">
        {navItems.map(([label, id], index) => (
          <button type="button" key={label} className={index === 0 ? "active" : ""} onClick={() => scrollTo(id)}>
            {tx(label)}
          </button>
        ))}
      </nav>

      <section className="copy-hero" id="overview">
        <div>
          <span>{tx("EXAEARN COPY TRADING")}</span>
          <h1>{tx("Follow Experience. Trade With Confidence.")}</h1>
          <p>{tx("Discover experienced traders, explore their published strategies and review eligible Copy Trading opportunities through the ExaEarn ecosystem.")}</p>
          <div>
            <button type="button" onClick={() => scrollTo("copy-marketplace")}>{tx("Start Copy Trading")}<ArrowRight size={16}/></button>
            <button type="button" onClick={() => scrollTo("copy-become")}>{tx("Become a Lead Trader")}</button>
          </div>
          <small>{tx("Copy Trading involves financial risk. Historical performance does not guarantee future results.")}</small>
        </div>
        <EcosystemIllustration/>
      </section>

      <section className="copy-stats" aria-label="Copy Trading statistics">
        <article><strong>{loading ? "—" : traders.length ? traders.length.toLocaleString() : "—"}</strong><span>{tx("Lead Traders")}</span></article>
        <article><strong>{loading ? "—" : traders.length ? totalCopiers.toLocaleString() : "—"}</strong><span>{tx("Active Copiers")}</span></article>
        <article><strong>{loading ? "—" : traders.length ? formatAum(totalAum) : "—"}</strong><span>{tx("Copy AUM")}</span></article>
        <article><strong>—</strong><span>{tx("Trading Volume")}</span></article>
      </section>

      <section className="copy-featured" id="copy-featured">
        <SectionHeading eyebrow="FEATURED LEAD TRADERS" title="Discover Featured Traders" copy="Published profiles from approved and active lead traders." action={
          <button type="button" className="copy-view-all" onClick={() => scrollTo("copy-marketplace")}>View All Traders <ArrowRight size={14}/></button>
        }/>
        {error ? <div className="copy-state is-error" role="status">{tx(error)}</div> : null}
        {loading ? (
          <div className="copy-state">{tx("Loading lead traders")}</div>
        ) : featured.length ? (
          <div className="copy-featured-grid">
            {featured.map((trader) => (
              <TraderCard key={trader.id} trader={trader} onView={setSelectedTrader} onCopy={setCopyTrader}/>
            ))}
          </div>
        ) : (
          <div className="copy-state">{tx("No published lead traders are currently available.")}</div>
        )}
      </section>

      <section className="copy-marketplace" id="copy-marketplace">
        <SectionHeading eyebrow="LEAD TRADER MARKETPLACE" title="Find Your Next Lead Trader" copy="Search and compare published lead-trader profiles."/>
        <div className="copy-category-nav" role="tablist" aria-label="Trader categories">
          {[
            ["top", "All Traders"],
            ["trending", "Trending"],
            ["most_copied", "Most Followed"],
            ["low_risk", "Low Risk"],
            ["new", "New Traders"],
          ].map(([value, label]) => (
            <button type="button" key={value} className={category === value ? "active" : ""} aria-selected={category === value} onClick={() => setCategory(value)}>
              {tx(label)}
            </button>
          ))}
        </div>
        <div className="copy-toolbar">
          <label><Search size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tx("Search traders")}/></label>
          <select value={market} onChange={(event) => setMarket(event.target.value)} aria-label="Trading market">
            <option value="all">All Markets</option>
            <option value="spot">Spot</option>
            <option value="futures">Futures</option>
          </select>
          <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort traders">
            <option value="performance">Performance Score</option>
            <option value="copiers">Most Copiers</option>
            <option value="risk">Lowest Risk</option>
            <option value="aum">Highest Copy AUM</option>
          </select>
          <select defaultValue="all" aria-label="Performance period">
            <option value="all">All Time</option>
            <option value="7" disabled>7 Days — unavailable</option>
            <option value="30" disabled>30 Days — unavailable</option>
            <option value="90" disabled>90 Days — unavailable</option>
          </select>
        </div>
        {loading ? (
          <div className="copy-state">{tx("Loading marketplace")}</div>
        ) : filteredTraders.length ? (
          <div className="copy-market-grid">
            {filteredTraders.map((trader) => (
              <TraderCard key={trader.id} trader={trader} onView={setSelectedTrader} onCopy={setCopyTrader}/>
            ))}
          </div>
        ) : (
          <div className="copy-state">{error || tx("No lead traders match the selected filters.")}</div>
        )}
      </section>

      <section className="copy-config" id="copy-config">
        <SectionHeading eyebrow="COPY SETTINGS" title="Copy Trading, Your Way" copy="Preview supported copy controls. Authentication and server-side validation are required before activation."/>
        <div>
          <aside>
            <h3>{copyTrader ? traderName(copyTrader) : "Selected lead trader"}</h3>
            <strong>{copyTrader ? "Copy setup preview" : "Choose a published trader"}</strong>
            <dl>
              <div><dt>Market</dt><dd>{copyTrader?.supported_products?.join(" / ").toUpperCase() || "Published product scope"}</dd></div>
              <div><dt>Minimum investment</dt><dd>—</dd></div>
              <div><dt>Profit sharing</dt><dd>{copyTrader ? formatProfitShare(copyTrader.profit_share_rate) : "—"}</dd></div>
              <div><dt>Follower capacity</dt><dd>Server verified</dd></div>
            </dl>
          </aside>
          <article>
            <label><span>Copy investment amount</span><input type="number" min="0" step="0.01" value={investment} onChange={(event) => setInvestment(event.target.value)} placeholder="USDT"/></label>
            <label><span>Investment currency</span><select defaultValue="USDT"><option value="USDT">USDT</option></select></label>
            <label><span>Copy mode</span><select value={copyMode} onChange={(event) => setCopyMode(event.target.value)}><option>Fixed amount per trade</option><option>Proportional copy</option></select></label>
            <label><span>Maximum position amount</span><input type="number" min="0" step="0.01" placeholder="Server limits apply"/></label>
            <label><span>Total investment limit</span><input type="number" min="0" step="0.01" value={investment} onChange={(event) => setInvestment(event.target.value)} placeholder="USDT"/></label>
            <label><span>Stop-loss setting</span><select defaultValue="none"><option value="none">No unsupported preset</option></select></label>
            <p>Configuration preview only. Fees, limits, wallet eligibility and market access are revalidated after sign-in.</p>
            <a className="copy-sign-in" href={copyTrader ? copyUrl(copyTrader) : loginUrl}>Sign In to Copy</a>
          </article>
        </div>
      </section>

      <section className="copy-leaderboard" id="copy-leaderboard">
        <SectionHeading eyebrow="PERFORMANCE LEADERBOARD" title="Leading Traders" copy="Rankings use published backend scores and account activity. Historical performance does not guarantee future results."/>
        <div className="copy-periods" aria-label="Leaderboard period">
          <button type="button" className="active">All Time</button>
          <button type="button" disabled>7 Days unavailable</button>
          <button type="button" disabled>30 Days unavailable</button>
          <button type="button" disabled>90 Days unavailable</button>
        </div>
        <div className="copy-table-wrap">
          <table>
            <thead><tr><th>Rank</th><th>Trader</th><th>Market</th><th>Performance</th><th>Risk</th><th>Trading Days</th><th>Copiers</th><th>Action</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={8}>Loading…</td></tr> : filteredTraders.map((trader, index) => (
                <tr key={trader.id}>
                  <td>{index + 1}</td><td>{traderName(trader)}</td>
                  <td>{trader.supported_products?.join(" / ").toUpperCase() || "—"}</td>
                  <td>{formatMetric(trader.performance_score)}</td><td>{formatMetric(trader.risk_score)}</td>
                  <td>—</td><td>{formatMetric(trader.followers_count)}</td>
                  <td><button type="button" onClick={() => setSelectedTrader(trader)}>View</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="copy-disclosure">Historical performance does not guarantee future results.</p>
      </section>

      <section className="copy-become" id="copy-become">
        <SectionHeading eyebrow="LEAD TRADER PROGRAM" title="Share Your Strategy. Build a Trading Community." copy="Apply for the existing lead-trader programme and publish only through approved backend controls."/>
        <div>
          <aside>
            <h3>Programme overview</h3>
            {[
              ["Eligible profit sharing", "Only where approved and configured by ExaEarn."],
              ["Public trader profile", "Publish an approved display name and strategy information."],
              ["Follower management", "Manage eligible followers through authenticated controls."],
              ["Performance analytics", "Review server-published performance and risk data."],
            ].map(([title, copy]) => (
              <div key={title}><CheckCircle2 size={16}/><span><strong>{title}</strong><small>{copy}</small></span></div>
            ))}
          </aside>
          <article>
            <small>ILLUSTRATIVE DASHBOARD DEMONSTRATION — NO LIVE VALUES</small>
            <div className="copy-demo-grid">
              <div><span>Active copiers</span><strong>—</strong></div>
              <div><span>Published performance</span><strong>—</strong></div>
              <div><span>Profit sharing</span><strong>Configured</strong></div>
              <div><span>Follower activity</span><strong>—</strong></div>
            </div>
            <div className="copy-become-actions">
              <a className="primary" href={registerUrl}>Become a Lead Trader</a>
              <button type="button" onClick={() => scrollTo("copy-faq")}>View Requirements</button>
            </div>
          </article>
        </div>
      </section>

      <section className="copy-how" id="copy-how">
        <SectionHeading eyebrow="HOW IT WORKS" title="Start Copy Trading in Four Steps" copy="Discover, configure, confirm and monitor within an authenticated ExaEarn account."/>
        <div>
          {[
            ["01", "Discover Traders", "Browse approved lead-trader profiles and review published metrics."],
            ["02", "Configure Copy Settings", "Set eligible amounts and risk parameters after sign-in."],
            ["03", "Start Copying", "Confirm only after server-side account, market and risk checks."],
            ["04", "Monitor and Manage", "Review copied positions and manage relationships in your dashboard."],
          ].map(([step, title, copy]) => (
            <article key={step}><span>{step}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>
          ))}
        </div>
      </section>

      <section className="copy-risk">
        <SectionHeading eyebrow="RISK MANAGEMENT" title="Stay in Control of Your Trading" copy="Only controls implemented and validated by the backend should be relied upon."/>
        <div className="copy-risk-grid">
          {[
            ["Maximum copy investment", "Allocation limits are verified by the server."],
            ["Position limits", "Per-trade amounts can be restricted by approved configuration."],
            ["Stop copying", "Pausing stops new copied trades; existing positions remain open unless separately managed."],
            ["Leverage restrictions", "Futures copying follows account and jurisdiction limits."],
            ["Exposure monitoring", "Review active relationships, positions and P&L from authenticated controls."],
            ["Slippage controls", "Only backend-supported execution controls are applied."],
            ["Pause copying", "Pause future copied trades without implying automatic liquidation."],
            ["Risk disclosure", "Delays, volatility, fees and slippage can affect outcomes."],
          ].map(([title, copy]) => (
            <article key={title}><ShieldCheck size={17}/><div><h3>{tx(title)}</h3><p>{tx(copy)}</p></div></article>
          ))}
        </div>
        <p className="copy-risk-note">Copy Trading involves financial risk. Stopping Copy Trading does not automatically close existing positions unless a separately supported close or detach action is explicitly selected.</p>
      </section>

      <section className="copy-benefits">
        <SectionHeading eyebrow="WHY EXAEARN" title="A Transparent Copy Trading Ecosystem" copy="Discovery is separated from activation and protected by server-side controls."/>
        <div>
          {[
            [<Users size={20}/>, "Trader Discovery", "Explore published lead-trader profiles and approved product scopes."],
            [<BarChart3 size={20}/>, "Performance Transparency", "Review server-published performance and risk indicators."],
            [<ShieldCheck size={20}/>, "Configurable Risk Controls", "Copy activation remains gated by account, market and risk validation."],
            [<Wallet size={20}/>, "Unified Trading Account", "Manage supported trading activity through ExaEarn."],
          ].map(([icon, title, copy]) => (
            <article key={toText(title)}><span>{icon}</span><h3>{tx(toText(title))}</h3><p>{tx(toText(copy))}</p></article>
          ))}
        </div>
      </section>

      <section className="copy-fees">
        <SectionHeading eyebrow="FEES AND PROFIT SHARING" title="Understand Copy Trading Costs" copy="Exact rates, minimums and settlement terms come only from published backend configuration."/>
        <div>
          {[
            ["Trading fees", "Published market and execution terms apply"],
            ["Copy Trading fee", "No public fee is assumed"],
            ["Profit sharing", copyTrader ? formatProfitShare(copyTrader.profit_share_rate) : "Published trader terms apply"],
            ["Minimum investment", "Server eligibility is authoritative"],
            ["Funding fees", "Only for supported Futures positions"],
            ["Settlement schedule", "Defined by approved programme terms"],
            ["Restrictions", "Verified after authentication"],
            ["Risk terms", "Disclosed before confirmation"],
          ].map(([label, value]) => <div key={label}><span>{tx(label)}</span><strong>{tx(value)}</strong></div>)}
        </div>
      </section>

      <section className="copy-faq" id="copy-faq">
        <SectionHeading eyebrow="FAQ" title="Copy Trading Questions" copy="Public answers for discovery, activation and risk review."/>
        <div>
          {[
            ["What is ExaEarn Copy Trading?", "Copy Trading links an eligible follower account to an approved lead trader under server-controlled settings. It remains subject to market and execution conditions."],
            ["How does Copy Trading work?", "Review a trader, authenticate, configure the relationship and confirm it after the server verifies eligibility and limits."],
            ["How do I choose a lead trader?", "Compare published markets, performance and risk indicators. Historical performance does not guarantee future results."],
            ["Spot versus Futures Copy Trading?", "Spot follows spot product rules. Futures adds supported leverage and jurisdiction limits."],
            ["What is the minimum copy investment?", "No public minimum is fabricated here. The backend eligibility and programme configuration are authoritative."],
            ["How is historical ROI calculated?", "The public page does not invent or infer period-based ROI. It shows only values returned by the backend."],
            ["What is maximum drawdown?", "It is a historical risk indicator in approved trader data. It is not automatically a live loss limit."],
            ["How does profit sharing work?", "Eligible profit sharing follows the trader and programme terms returned or approved by ExaEarn."],
            ["Can I stop copying?", "Authenticated controls can pause new copied trades or stop a relationship, subject to backend rules."],
            ["What happens to open positions?", "Pausing stops new trades. Existing positions remain unless a supported close or detach action is selected."],
            ["Can I copy multiple traders?", "This depends on server-side relationship and account limits."],
            ["How do I become a lead trader?", "Authenticate and submit the existing lead-trader application flow. Approval and publication are controlled separately."],
            ["Does Copy Trading guarantee profit?", "No. It can lose capital because of market, execution and counterparty conditions."],
            ["What risks should I consider?", "Consider volatility, slippage, fees, leverage, liquidity, execution delay and outcome differences."],
          ].map(([question, answer]) => (
            <details key={question}><summary>{tx(question)}<ChevronDown size={15}/></summary><p>{tx(answer)}</p></details>
          ))}
        </div>
      </section>

      <section className="copy-final">
        <div>
          <span>{tx("DISCOVER COPY TRADING")}</span>
          <h2>{tx("Discover Your Next Trading Opportunity")}</h2>
          <p>{tx("Explore approved trader profiles and review published risk controls before authentication.")}</p>
          <small>{tx("Copy Trading involves risk. Past performance does not guarantee future results.")}</small>
        </div>
        <div>
          <a className="primary" href={registerUrl}>Start Copy Trading<ArrowRight size={15}/></a>
          <a href={loginUrl}>Sign In</a>
        </div>
      </section>

      {selectedTrader ? (
        <div className="copy-modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setSelectedTrader(null)}>
          <section role="dialog" aria-modal="true" aria-label={`${traderName(selectedTrader)} profile`}>
            <button type="button" onClick={() => setSelectedTrader(null)} aria-label="Close profile"><X size={18}/></button>
            <span className="copy-modal-eyebrow">APPROVED LEAD TRADER</span>
            <h2>{traderName(selectedTrader)}</h2>
            <p>{toText(selectedTrader.bio, "This approved lead trader has not published a public biography.")}</p>
            <dl>
              <div><dt>Supported markets</dt><dd>{selectedTrader.supported_products?.join(" / ").toUpperCase() || "—"}</dd></div>
              <div><dt>Performance score</dt><dd>{formatMetric(selectedTrader.performance_score)}</dd></div>
              <div><dt>Risk score</dt><dd>{formatMetric(selectedTrader.risk_score)}</dd></div>
              <div><dt>Current copiers</dt><dd>{formatMetric(selectedTrader.followers_count)}</dd></div>
              <div><dt>Copy AUM</dt><dd>{formatAum(selectedTrader.copy_aum)}</dd></div>
              <div><dt>Profit sharing</dt><dd>{formatProfitShare(selectedTrader.profit_share_rate)}</dd></div>
              <div><dt>Trading history</dt><dd>Available in authenticated controls</dd></div>
              <div><dt>Risk classification</dt><dd>{toNumber(selectedTrader.risk_score) === null ? "Not published" : "Published risk score"}</dd></div>
            </dl>
            <div className="copy-modal-actions">
              <a className="primary" href={copyUrl(selectedTrader)}>Copy This Trader<ArrowRight size={15}/></a>
              <a href={loginUrl}>View Trading History</a>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
