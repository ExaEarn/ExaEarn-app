import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  ChevronDown,
  Clock3,
  Info,
  Radar,
  RefreshCw,
  Repeat,
  Scale,
  Search,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";
import { tx } from "./i18n";
import "./styles/exaai.css";

type PublicExaAiPageProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  siteHref: (path: string) => string;
  routePath?: string;
};

type Strategy = {
  id: number;
  code: string;
  name: string;
  risk_level?: string;
  description?: string;
  supports_spot?: boolean;
  supports_futures?: boolean;
  allowed_plan_codes?: string[];
  default_constraints?: Record<string, unknown>;
};

type Plan = {
  id: number;
  code: string;
  name: string;
  description?: string;
  price?: string;
  annual_price?: string | null;
  settlement_asset?: string;
  capital_limit?: string;
  execution_tier?: string;
  strategy_access?: string[];
};

type Marketplace = {
  plans?: Plan[];
  strategies?: Strategy[];
  stats?: {
    active_strategies?: number;
    active_sessions?: number;
    active_traders?: number;
    trading_volume?: string;
  };
};

function extractMarketplace(payload: unknown): Marketplace | null {
  if (!payload || typeof payload !== "object") return null;
  const data = (payload as { data?: unknown }).data;
  return data && typeof data === "object" ? data as Marketplace : null;
}

function formatNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString(undefined, { maximumFractionDigits: 2 })
    : "--";
}

function formatMoney(value: unknown, asset = "USDT") {
  const number = Number(value);
  return Number.isFinite(number)
    ? `${number.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${asset}`
    : "--";
}

function FeatureCard({ icon, title, copy, status, onExplore }: {
  icon: ReactNode;
  title: string;
  copy: string;
  status: "available" | "coming";
  onExplore?: () => void;
}) {
  return (
    <article>
      <span>{icon}</span>
      <h3>{tx(title)}</h3>
      <p>{tx(copy)}</p>
      <small className={status === "available" ? "is-available" : ""}>{status === "available" ? tx("Available") : tx("Coming Soon")}</small>
      <button type="button" disabled={status !== "available"} onClick={onExplore}>{tx("Explore")}<ArrowRight size={14}/></button>
    </article>
  );
}

function SectionHeading({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return <div className="exaai-section-heading"><span>{tx(eyebrow)}</span><h2>{tx(title)}</h2><p>{tx(copy)}</p></div>;
}

function StrategyModal({
  strategy,
  authUrl,
  onClose,
}: {
  strategy: Strategy;
  authUrl: (page: "login" | "register") => string;
  onClose: () => void;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return (
    <div className="exaai-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="exaai-modal" role="dialog" aria-modal="true" aria-labelledby="exaai-strategy-title" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div><small>{tx("STRATEGY DETAILS")}</small><h2 id="exaai-strategy-title">{strategy.name}</h2></div>
          <button type="button" onClick={onClose} aria-label={tx("Close strategy details")}><X size={18}/></button>
        </header>
        <div className="exaai-modal-summary">
          <span><BrainCircuit size={22}/></span>
          <div><strong>{strategy.code}</strong><small>{strategy.risk_level || tx("Risk level unavailable")}</small></div>
          <p>{strategy.description || tx("Strategy description is unavailable.")}</p>
        </div>
        <div className="exaai-modal-grid">
          <div><span>{tx("Spot support")}</span><strong>{strategy.supports_spot ? tx("Supported") : tx("Unavailable")}</strong></div>
          <div><span>{tx("Futures support")}</span><strong>{strategy.supports_futures ? tx("Supported") : tx("Unavailable")}</strong></div>
          <div><span>{tx("Plan access")}</span><strong>{strategy.allowed_plan_codes?.length ? strategy.allowed_plan_codes.join(", ") : tx("Unavailable")}</strong></div>
          <div><span>{tx("Performance")}</span><strong>{tx("No verified public performance data")}</strong></div>
        </div>
        <div className="exaai-risk-note">
          <Info size={16}/>
          <p>{tx("Automated trading can generate losses. Historical performance does not guarantee future results.")}</p>
        </div>
        <div className="exaai-modal-actions">
          <a href={authUrl("login")}>{tx("Sign In to Activate")}<ArrowRight size={15}/></a>
          <a href={authUrl("register")}>{tx("Create an Account")}</a>
        </div>
      </section>
    </div>
  );
}

export default function PublicExaAiPage({ apiBaseUrl, appUrl, siteHref, routePath = "/exaai" }: PublicExaAiPageProps) {
  const [marketplace, setMarketplace] = useState<Marketplace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [risk, setRisk] = useState("all");
  const [sort, setSort] = useState("name");
  const [selectedStrategy, setSelectedStrategy] = useState<Strategy | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const apiUrl = (path: string) => `${apiBaseUrl.replace(/\/+$/, "")}${path}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(apiUrl("/api/v1/exaai/marketplace"), {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("ExaAI marketplace unavailable");
        const data = extractMarketplace(await response.json());
        if (active) setMarketplace(data);
      } catch (loadError) {
        if (active && !(loadError instanceof DOMException && loadError.name === "AbortError")) {
          setMarketplace(null);
          setError("ExaAI marketplace data is temporarily unavailable.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [apiBaseUrl, refreshVersion]);

  useEffect(() => {
    if (!routePath.startsWith("/exaai/strategies/") || !marketplace?.strategies?.length) return;
    const code = decodeURIComponent(routePath.split("/").pop() || "");
    const strategy = marketplace.strategies.find((item) => item.code === code || String(item.id) === code);
    if (strategy) setSelectedStrategy(strategy);
  }, [marketplace, routePath]);

  const strategies = marketplace?.strategies || [];
  const plans = marketplace?.plans || [];
  const filteredStrategies = useMemo(() => {
    const term = query.trim().toLowerCase();
    return [...strategies]
      .filter((strategy) => {
        if (term && !`${strategy.name} ${strategy.code} ${strategy.description || ""}`.toLowerCase().includes(term)) return false;
        if (filter === "Spot" && !strategy.supports_spot) return false;
        if (filter === "Futures" && !strategy.supports_futures) return false;
        if (["Sideways", "Bullish", "Bearish"].includes(filter)) return false;
        if (risk !== "all" && String(strategy.risk_level || "").toLowerCase() !== risk) return false;
        return true;
      })
      .sort((left, right) => {
        if (sort === "risk") return String(left.risk_level || "").localeCompare(String(right.risk_level || ""));
        return left.name.localeCompare(right.name);
      });
  }, [filter, query, risk, sort, strategies]);

  const stats = marketplace?.stats;
  const spotAvailable = strategies.some((strategy) => strategy.supports_spot);
  const futuresAvailable = strategies.some((strategy) => strategy.supports_futures);
  const activeStrategies = stats?.active_strategies;
  const activeSessions = stats?.active_sessions;
  const activeTraders = stats?.active_traders;
  const tradingVolume = stats?.trading_volume;

  const authUrl = (strategy: Strategy | null, page: "login" | "register") => {
    const params = new URLSearchParams({ returnTo: "/exaai" });
    if (strategy) params.set("strategy", strategy.code);
    return appUrl(`/${page}?${params.toString()}`);
  };

  const persistStrategy = (strategy: Strategy) => {
    try {
      window.localStorage.setItem("exaearn_exaai_preset", JSON.stringify({ strategyCode: strategy.code }));
    } catch {
      // URL parameters preserve the selection.
    }
  };

  const scrollToMarketplace = () => {
    document.getElementById("exaai-marketplace")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="exaai-page">
      <nav className="exaai-product-nav" aria-label={tx("ExaAI products")}>
        <a className="active" href={siteHref("/exaai")}>{tx("Overview")}</a>
        <a href={siteHref("/exaai/strategies")}>{tx("AI Trading")}</a>
        <a href={siteHref("/exaai/trading-bots")}>{tx("Trading Bots")}</a>
        <a href={siteHref("/exaai/marketplace")}>{tx("Marketplace")}</a>
        <a href={siteHref("/exaai/leaderboard")}>{tx("Leaderboard")}</a>
      </nav>

      <section className="exaai-hero">
        <div>
          <span>{tx("INTELLIGENT TRADING")}</span>
          <h1>{tx("Trade Smarter with ExaAI")}</h1>
          <p>{tx("Discover AI-powered strategies, automated execution and intelligent market insights through one unified trading ecosystem.")}</p>
          <div>
            <a href={appUrl(`/login?${new URLSearchParams({ returnTo: "/exaai" }).toString()}`)}>{tx("Start AI Trading")}<ArrowRight size={16}/></a>
            <button type="button" onClick={scrollToMarketplace}>{tx("Explore Strategies")}</button>
          </div>
        </div>
        <div className="exaai-illustration" aria-hidden="true">
          <span className="exaai-core"><BrainCircuit size={42}/></span>
          <i className="exaai-node node-one"/>
          <i className="exaai-node node-two"/>
          <i className="exaai-node node-three"/>
          <i className="exaai-node node-four"/>
          <span className="exaai-chart-line"/>
        </div>
      </section>

      <section className="exaai-stats">
        <div><strong>{activeStrategies === undefined ? "--" : formatNumber(activeStrategies)}</strong><span>{tx("Active Strategies")}</span></div>
        <div><strong>{tradingVolume === undefined ? "--" : formatMoney(tradingVolume)}</strong><span>{tx("Trading Volume")}</span></div>
        <div><strong>{activeTraders === undefined ? "--" : formatNumber(activeTraders)}</strong><span>{tx("Active Traders")}</span></div>
        <div><strong>{activeSessions === undefined ? "--" : formatNumber(activeSessions)}</strong><span>{tx("Deployed Trading Bots")}</span></div>
      </section>

      <section className="exaai-solutions">
        <SectionHeading eyebrow="TRADING SOLUTIONS" title="Explore AI Trading Solutions" copy="Explore server-governed trading products supported by the current ExaAI infrastructure."/>
        <div className="exaai-filter-tabs">
          {["All", "AI Strategies", "Sideways", "Bullish", "Bearish"].map((item) => (
            <button type="button" className={filter === item ? "active" : ""} onClick={() => setFilter(item)} key={item}>{tx(item)}</button>
          ))}
        </div>
        <div className="exaai-solution-grid">
          <FeatureCard icon={<BrainCircuit size={20}/>} title="ExaAI Smart Trading" copy="AI-assisted market analysis and intelligent strategy selection." status={strategies.length ? "available" : "coming"} onExplore={scrollToMarketplace}/>
          <FeatureCard icon={<TrendingUp size={20}/>} title="Spot Grid" copy="Automate spot trading within configured price ranges." status={spotAvailable ? "available" : "coming"} onExplore={scrollToMarketplace}/>
          <FeatureCard icon={<Activity size={20}/>} title="Futures Grid" copy="Explore automated long and short grid strategies." status={futuresAvailable ? "available" : "coming"} onExplore={scrollToMarketplace}/>
          <FeatureCard icon={<Repeat size={20}/>} title="DCA Bot" copy="Automate recurring cryptocurrency purchases." status="coming"/>
          <FeatureCard icon={<Scale size={20}/>} title="Smart Rebalance" copy="Maintain your configured portfolio allocation automatically." status="coming"/>
          <FeatureCard icon={<Radar size={20}/>} title="AI Signal Trading" copy="Discover data-driven market signals and trading insights." status="coming"/>
        </div>
      </section>

      <section className="exaai-marketplace" id="exaai-marketplace">
        <div className="exaai-marketplace-head">
          <SectionHeading eyebrow="MARKETPLACE" title="AI Strategy Marketplace" copy="Browse verified ExaAI strategy definitions and their documented support."/>
          <a href={siteHref("/exaai/strategies")}>{tx("View All")}<ArrowRight size={14}/></a>
        </div>
        <div className="exaai-toolbar">
          <label><Search size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tx("Search strategies")} /></label>
          <select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label={tx("Strategy type")}><option value="All">{tx("All Markets")}</option><option value="Spot">{tx("Spot")}</option><option value="Futures">{tx("Futures")}</option></select>
          <select value={risk} onChange={(event) => setRisk(event.target.value)} aria-label={tx("Risk level")}><option value="all">{tx("Risk Level")}</option>{[...new Set(strategies.map((item) => item.risk_level).filter(Boolean))].map((item) => <option value={String(item).toLowerCase()} key={item}>{item}</option>)}</select>
          <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label={tx("Sort strategies")}><option value="name">{tx("Sort By")}</option><option value="risk">{tx("Risk Level")}</option></select>
        </div>
        {error ? <div className="exaai-state-error" role="status">{tx(error)}</div> : null}
        {loading ? (
          <div className="exaai-skeleton" aria-label={tx("Loading ExaAI strategies")}><i/><i/><i/></div>
        ) : filteredStrategies.length ? (
          <div className="exaai-strategy-grid">
            {filteredStrategies.map((strategy) => (
              <article key={strategy.id}>
                <div><span><BrainCircuit size={20}/></span><span><strong>{strategy.name}</strong><small>{strategy.code}</small></span></div>
                <p>{strategy.description || tx("Strategy description unavailable.")}</p>
                <div className="exaai-strategy-metrics">
                  <span><small>{tx("Historical ROI")}</small><strong>{tx("Unavailable")}</strong></span>
                  <span><small>{tx("Runtime")}</small><strong>{tx("Unavailable")}</strong></span>
                  <span><small>{tx("Maximum Drawdown")}</small><strong>{tx("Unavailable")}</strong></span>
                </div>
                <button type="button" onClick={() => setSelectedStrategy(strategy)}>{tx("View Strategy")}<ArrowRight size={14}/></button>
              </article>
            ))}
          </div>
        ) : (
          <div className="exaai-empty">{tx("No ExaAI strategies are currently available.")}</div>
        )}
      </section>

      <section className="exaai-plans">
        <SectionHeading eyebrow="ACTIVATION PLANS" title="ExaAI trading plans" copy="Review actual backend plan pricing and entitlements."/>
        <div>
          {plans.map((plan) => (
            <article key={plan.id}>
              <span>{plan.code}</span>
              <h3>{plan.name}</h3>
              <p>{plan.description}</p>
              <strong>{formatMoney(plan.price, plan.settlement_asset || "USDT")}<small>{tx("Monthly")}</small></strong>
              <div><span>{tx("Capital limit")}</span><b>{formatMoney(plan.capital_limit, plan.settlement_asset || "USDT")}</b></div>
              <div><span>{tx("Execution tier")}</span><b>{plan.execution_tier || "--"}</b></div>
              <a href={appUrl(`/login?returnTo=/exaai&plan=${encodeURIComponent(plan.code)}`)}>{tx("Sign In to Activate")}<ArrowRight size={14}/></a>
            </article>
          ))}
          {!plans.length ? <div className="exaai-empty">{tx("No ExaAI plans are currently available.")}</div> : null}
        </div>
      </section>

      <section className="exaai-leaderboard">
        <SectionHeading eyebrow="LEADERBOARD" title="Top Performing Strategies" copy="Rankings are unavailable until verified performance records are published."/>
        <div className="exaai-periods">
          {["7 Days", "30 Days", "90 Days", "All Time"].map((period) => <button type="button" key={period}>{tx(period)}</button>)}
        </div>
        <div className="exaai-leaderboard-table">
          <div><span>{tx("Rank")}</span><span>{tx("Strategy")}</span><span>{tx("Historical ROI")}</span><span>{tx("Maximum Drawdown")}</span><span>{tx("Risk")}</span><span/></div>
          <div className="exaai-empty">{tx("No verified public performance records are available.")}</div>
        </div>
        <p className="exaai-disclosure">{tx("Past performance does not guarantee future results.")}</p>
      </section>

      <section className="exaai-builder">
        <SectionHeading eyebrow="STRATEGY BUILDER" title="Build Your Strategy with ExaAI" copy="Explore available strategy configuration options before authentication."/>
        <div>
          <label><span>{tx("Trading pair")}</span><select aria-label={tx("Trading pair")}><option>{tx("Available pairs load after strategy selection")}</option></select></label>
          <label><span>{tx("Strategy type")}</span><select aria-label={tx("Strategy type")}><option>{tx("Select an available strategy")}</option>{strategies.map((strategy) => <option key={strategy.id}>{strategy.name}</option>)}</select></label>
          <label><span>{tx("Investment amount")}</span><input value="1000" readOnly aria-label={tx("Investment amount")} /></label>
          <label><span>{tx("Risk tolerance")}</span><select aria-label={tx("Risk tolerance")}><option>{tx("Available risk levels load from the selected strategy")}</option></select></label>
          <label><span>{tx("Trading duration")}</span><select aria-label={tx("Trading duration")}><option>{tx("Select an available duration")}</option></select></label>
          <label><span>{tx("Maximum drawdown")}</span><input value="" readOnly placeholder={tx("Strategy-controlled")} aria-label={tx("Maximum drawdown")} /></label>
          <a href={appUrl("/login?returnTo=/exaai")}>{tx("Create Strategy")}<ArrowRight size={15}/></a>
        </div>
      </section>

      <section className="exaai-backtest">
        <SectionHeading eyebrow="TEST BEFORE YOU TRADE" title="Test Before You Trade" copy="Backtesting and paper trading remain unavailable until verified infrastructure is enabled."/>
        <div>
          <span><TrendingUp size={22}/></span>
          <div><strong>{tx("Simulated results are not live trading performance.")}</strong><p>{tx("No verified historical series or paper-trading engine is currently exposed by the public ExaAI API.")}</p></div>
          <button type="button" disabled>{tx("Explore Backtesting")}</button>
          <button type="button" disabled>{tx("Try Paper Trading")}</button>
        </div>
      </section>

      <section className="exaai-risk">
        <SectionHeading eyebrow="RISK MANAGEMENT" title="Server-governed risk controls" copy="ExaAI automation remains subject to server-side eligibility and risk controls."/>
        <div>
          {[
            ["Stop-loss controls", "Apply configured stop-loss limits when supported."],
            ["Take-profit controls", "Define supported profit exits before activation."],
            ["Position and exposure limits", "Keep configured position limits and available capital in scope."],
            ["Emergency termination", "Stop active automation when controls or infrastructure require it."],
          ].map(([title, copy]) => <article key={title}><ShieldCheck size={18}/><span><strong>{tx(title)}</strong><small>{tx(copy)}</small></span></article>)}
        </div>
      </section>

      <section className="exaai-how">
        <SectionHeading eyebrow="HOW IT WORKS" title="How ExaAI works" copy="Explore, configure and activate through explicit account authorization."/>
        <div>
          {[
            ["01", "Explore Strategies", "Discover available ExaAI strategy definitions and documented support."],
            ["02", "Configure Your Trading", "Select your strategy, capital and supported risk parameters."],
            ["03", "Activate and Monitor", "Confirm activation and monitor activity in the authenticated dashboard."],
          ].map(([step, title, copy]) => <article key={step}><span>{step}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="exaai-academy">
        <SectionHeading eyebrow="EXAAI ACADEMY" title="Learn automated trading" copy="Educational topics supported by the current ExaEarn product documentation."/>
        <div>
          {[
            ["What is AI trading?", "Understand how server-governed strategy decisions differ from guaranteed returns."],
            ["Automated strategies", "Review the product conditions, supported markets and risk controls."],
            ["ROI and drawdown", "Interpret historical performance without assuming future profitability."],
            ["Managing risk", "Use stop-loss, position limits and exposure controls where available."],
          ].map(([title, copy]) => <article key={title}><strong>{tx(title)}</strong><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="exaai-faq">
        <SectionHeading eyebrow="FAQ" title="Frequently asked questions" copy="Important details about ExaAI functionality and risk."/>
        <div>
          {[
            ["What is ExaAI?", "ExaAI is ExaEarn's governed automated trading and market-intelligence experience."],
            ["How does ExaAI trading work?", "Authenticated users can review strategies, allocate eligible capital and activate supported sessions."],
            ["Does ExaAI guarantee profits?", "No. Automated trading can generate losses and historical performance does not guarantee future results."],
            ["Can I stop an active strategy?", "Supported sessions can be paused or stopped through the authenticated ExaAI dashboard."],
            ["How is performance calculated?", "The authenticated dashboard derives performance from recorded ExaAI orders and sessions."],
          ].map(([question, answer]) => <details key={question}><summary>{tx(question)}<ChevronDown size={16}/></summary><p>{tx(answer)}</p></details>)}
        </div>
      </section>

      <section className="exaai-final">
        <div><span>{tx("GET STARTED")}</span><h2>{tx("Discover the Intelligence Behind Your Next Trade")}</h2><p>{tx("Explore AI-assisted market insights, automated trading strategies and configurable risk management through ExaAI.")}</p></div>
        <div><a href={appUrl("/login?returnTo=/exaai")}>{tx("Start AI Trading")}<ArrowRight size={15}/></a><a href={appUrl("/register?returnTo=/exaai")}>{tx("Create an Account")}</a></div>
      </section>

      {selectedStrategy ? (
        <StrategyModal
          strategy={selectedStrategy}
          authUrl={(page) => authUrl(selectedStrategy, page)}
          onClose={() => setSelectedStrategy(null)}
        />
      ) : null}
    </div>
  );
}
