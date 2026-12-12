import { memo, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  BrainCircuit,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  LayoutGrid,
  ScanLine,
  MoreHorizontal,
  QrCode,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import ProfileIdentity from "../../components/profile/ProfileIdentity";
import ExperienceSwitcher from "../money/ExperienceSwitcher";
import DashboardComposer from "../dashboard/DashboardComposer";
import {
  addHomeMarketPair,
  homeMarketPreferenceKey,
  moveHomeMarketPair,
  normalizeHomeMarkets,
  selectRankedHomeMarkets,
} from "./homeDashboardModel.js";
import { SERVICE_HUB_ROUTE } from "../../pages/More/serviceHubRoute.js";
import "./universalHome.css";

const MARKET_TABS = ["Hot", "Gainers", "Losers", "New"];
const DEFAULT_VISIBLE_WATCHLIST = 3;

function formatMoney(value, currency = "USDT") {
  if (value === null || value === undefined || value === "") return "--";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "--";
  const formatted = amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${formatted} ${currency}` : formatted;
}

function formatPrice(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return "--";
  return amount.toLocaleString(undefined, { minimumFractionDigits: amount < 1 ? 4 : 2, maximumFractionDigits: amount < 1 ? 6 : 2 });
}

function readWatchlist(key) {
  if (!key) return [];
  try {
    const saved = window.localStorage.getItem(key);
    const legacyKey = key.replace(".v1.", ".");
    const legacySaved = saved === null && legacyKey !== key ? window.localStorage.getItem(legacyKey) : null;
    const source = saved ?? legacySaved;
    const parsed = JSON.parse(source || "[]");
    const pairs = Array.isArray(parsed)
      ? [...new Set(parsed.filter((pair) => typeof pair === "string" && /^[A-Z0-9]{2,24}\/[A-Z0-9]{2,24}$/.test(pair)))]
      : [];
    if (saved === null && legacySaved !== null) window.localStorage.setItem(key, JSON.stringify(pairs));
    return pairs;
  } catch {
    return [];
  }
}

function writeWatchlist(key, pairs) {
  if (!key) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(pairs));
  } catch {
    // Market preferences are non-critical and remain usable for this session.
  }
}

const QuickAction = memo(function QuickAction({ icon: Icon, label, onClick }) {
  return (
    <button type="button" className={`uh-quick-action ${label === "Deposit" ? "is-priority" : ""}`} onClick={onClick}>
      <span><Icon size={18} aria-hidden="true" /></span>
      <b>{label}</b>
    </button>
  );
});

function MarketLogo({ item }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="uh-asset-icon" aria-hidden="true">
      {item.logoUrl && !failed
        ? <img src={item.logoUrl} alt="" onError={() => setFailed(true)} />
        : <b>{item.base.slice(0, 1)}</b>}
    </span>
  );
}

function MarketValues({ item }) {
  const positive = item.change >= 0;
  return (
    <span className="uh-market-values">
    <strong>{item.price === null ? "--" : formatPrice(item.price)}</strong>
      <small className={item.change === null ? "" : positive ? "is-positive" : "is-negative"}>
        {item.change === null ? "24h unavailable" : `${positive ? "+" : ""}${item.change.toFixed(2)}%`}
      </small>
    </span>
  );
}

function MarketRows({ markets, filter, offline, onOpen, onRetry }) {
  const selected = useMemo(() => selectRankedHomeMarkets(markets, filter), [filter, markets]);
  if (!selected.length) {
    const message = offline
      ? "Market data is temporarily unavailable."
      : !markets.length
        ? "No active markets are currently listed."
        : filter === "New"
          ? "No recent listing data is available."
          : "Live price and movement data is unavailable.";
    return (
      <div className="uh-empty">
        <AlertCircle size={15} aria-hidden="true" />
        <span>{message}</span>
        {filter !== "New" ? <button type="button" onClick={onRetry}>Retry</button> : null}
      </div>
    );
  }

  return selected.map((item) => (
    <button className="uh-market-row" type="button" key={item.pair} onClick={() => onOpen("trade", item.pair)}>
      <MarketLogo item={item} />
      <span className="uh-market-symbol">
        <strong>{item.base}</strong>
        <small>{item.name} · {item.pair}</small>
      </span>
      <MarketValues item={item} />
    </button>
  ));
}

function Watchlist({ pairs, markets, expanded, onToggleExpanded, onMove, onRemove, onOpen }) {
  const byPair = useMemo(() => new Map(markets.map((item) => [item.pair, item])), [markets]);
  const visiblePairs = expanded ? pairs : pairs.slice(0, DEFAULT_VISIBLE_WATCHLIST);
  return (
    <section className="uh-watchlist" aria-label="Your selected crypto">
      <div className="uh-watchlist-heading">
        <div><h3>Your Crypto</h3><span>Personalized selections · separate from market rankings</span></div>
        {pairs.length > DEFAULT_VISIBLE_WATCHLIST ? (
          <button type="button" onClick={onToggleExpanded}>
            {expanded ? "Show less" : `Show all ${pairs.length}`}
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        ) : null}
      </div>
      {visiblePairs.map((pair, index) => {
        const item = byPair.get(pair) || normalizeHomeMarkets([{ pair }])[0];
        if (!item) return null;
        return (
          <div className="uh-watchlist-row" key={pair}>
            <button type="button" className="uh-market-row" onClick={() => onOpen("trade", pair)} aria-label={`Open ${pair} market`}>
              <MarketLogo item={item} />
              <span className="uh-market-symbol"><strong>{item.base}</strong><small>{item.name} · {pair}</small></span>
              <MarketValues item={item} />
            </button>
            <div className="uh-watchlist-controls">
              <button type="button" onClick={() => onMove(index, -1)} disabled={index === 0} aria-label={`Move ${pair} up`}><ChevronUp size={15} /></button>
              <button type="button" onClick={() => onMove(index, 1)} disabled={index === pairs.length - 1} aria-label={`Move ${pair} down`}><ChevronDown size={15} /></button>
              <button type="button" onClick={() => onRemove(pair)} aria-label={`Remove ${pair}`}><X size={15} /></button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function FeatureTile({ title, subtitle, icon: Icon, detailIcon: DetailIcon, tone, onClick, disabled = false }) {
  return (
    <button
      type="button"
      className={`uh-feature-tile ${tone}${disabled ? " is-disabled" : ""}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={disabled ? `${title} is unavailable; eligibility and availability restrictions apply` : `Open ${title}`}
    >
      <span className="uh-feature-icon" aria-hidden="true">
        <Icon size={27} strokeWidth={1.8} />
        <DetailIcon size={14} strokeWidth={2} />
      </span>
      <span className="uh-feature-copy">
        <strong>{title}</strong>
        <small>{subtitle}</small>
      </span>
      {disabled ? <span className="uh-feature-unavailable">Unavailable</span> : null}
    </button>
  );
}

function ContentCampaign({ items, loading, error, onNavigate, onInteract, onOpenFeed }) {
  const item = items[0];
  useEffect(() => {
    if (item) onInteract(item, "impression", { position: 0 });
  }, [item, onInteract]);
  if (loading) return <div className="uh-promotion-skeleton" aria-label="Loading personalized campaign" />;
  if (error) return <p className="uh-campaign-unavailable" role="status">{error}</p>;
  if (!item) return null;

  const canNavigate = Boolean(item.cta_route);
  return (
    <section className="uh-campaign" aria-label="Personalized campaign">
      <button
        type="button"
        className="uh-campaign-main"
        onClick={() => {
          onInteract(item, "click", { position: 0 });
          if (canNavigate) onNavigate(item.cta_route, item.cta_payload);
        }}
        disabled={!canNavigate}
      >
        <span className="uh-campaign-copy">
          <small>{item.badge || item.type?.replaceAll("_", " ") || "FOR YOU"}</small>
          <strong>{item.title}</strong>
          {item.subtitle || item.body ? <em>{item.subtitle || item.body}</em> : null}
        </span>
        <b>{item.cta_label || "View Details"}<ChevronRight size={14} aria-hidden="true" /></b>
      </button>
      <button type="button" className="uh-campaign-dismiss" onClick={() => onInteract(item, "dismiss", { position: 0 })} aria-label="Hide this recommendation">
        <MoreHorizontal size={18} />
      </button>
      <button type="button" className="uh-campaign-feed" onClick={onOpenFeed}>For You</button>
    </section>
  );
}

export default function UniversalHome({
  user,
  apiBaseUrl,
  portfolioValue,
  portfolioCurrency,
  portfolioDayPnl,
  portfolioDayPnlPercent,
  portfolioLoading,
  portfolioError,
  onRetryPortfolio,
  markets = [],
  marketOffline,
  marketLoading,
  notifications = [],
  notificationLoading,
  notificationOpen,
  unreadNotificationCount,
  notificationError,
  onRetryNotifications,
  onToggleNotifications,
  onCloseNotifications,
  onOpenNotification,
  onNavigate,
  onOpenScan,
  onOpenPersonalization,
  homeMode,
  onHomeModeChange,
  dashboardPreferences,
  dashboardState,
  personalizedContent = [],
  personalizedContentLoading,
  personalizedContentError,
  onContentInteraction = () => {},
  criticalAlerts = [],
  onRetryMarkets,
  earnApy,
}) {
  const [balanceVisible, setBalanceVisible] = useState(true);
  const [marketFilter, setMarketFilter] = useState("Hot");
  const [marketQuery, setMarketQuery] = useState("");
  const [marketSearchOpen, setMarketSearchOpen] = useState(false);
  const [addCryptoOpen, setAddCryptoOpen] = useState(false);
  const [addCryptoQuery, setAddCryptoQuery] = useState("");
  const [watchlistExpanded, setWatchlistExpanded] = useState(false);
  const watchlistKey = homeMarketPreferenceKey(user);
  const [storedWatchlist, setStoredWatchlist] = useState(() => ({ key: watchlistKey, pairs: readWatchlist(watchlistKey) }));
  const normalizedMarkets = useMemo(() => normalizeHomeMarkets(markets), [markets]);
  const watchlist = storedWatchlist.key === watchlistKey ? storedWatchlist.pairs : readWatchlist(watchlistKey);
  const availableMarketPairs = useMemo(() => new Map(normalizedMarkets.map((item) => [item.pair, item])), [normalizedMarkets]);
  const filteredMarkets = useMemo(() => {
    const query = addCryptoQuery.trim().toLowerCase();
    return normalizedMarkets
      .filter((item) => !watchlist.includes(item.pair))
      .filter((item) => !query || [item.pair, item.base, item.name].some((value) => String(value).toLowerCase().includes(query)))
      .slice(0, 8);
  }, [addCryptoQuery, normalizedMarkets, watchlist]);
  const headerSearchResults = useMemo(() => {
    const query = marketQuery.trim().toLowerCase();
    if (!query) return [];
    return normalizedMarkets
      .filter((item) => [item.pair, item.base, item.name].some((value) => String(value).toLowerCase().includes(query)))
      .slice(0, 4);
  }, [marketQuery, normalizedMarkets]);

  useEffect(() => {
    setStoredWatchlist({ key: watchlistKey, pairs: readWatchlist(watchlistKey) });
  }, [watchlistKey]);

  useEffect(() => {
    if (storedWatchlist.key === watchlistKey) writeWatchlist(watchlistKey, storedWatchlist.pairs);
  }, [storedWatchlist, watchlistKey]);

  function updateWatchlist(updater) {
    setStoredWatchlist((current) => {
      const currentPairs = current.key === watchlistKey ? current.pairs : readWatchlist(watchlistKey);
      const next = updater(currentPairs);
      return { key: watchlistKey, pairs: next };
    });
  }

  const submitMarketSearch = (event) => {
    event.preventDefault();
    const market = headerSearchResults[0];
    setMarketSearchOpen(false);
    if (market) onNavigate("trade", market.pair);
    else if (marketQuery.trim()) onNavigate("market");
  };

  return (
    <main className="universal-home">
      <header className="uh-header">
        <button type="button" className="uh-avatar" onClick={() => onNavigate("profileAppearance")} aria-label="Open profile">
          <ProfileIdentity user={user} apiBaseUrl={apiBaseUrl} size="sm" alt="Profile" />
        </button>
        <form className="uh-search-wrap" role="search" onSubmit={submitMarketSearch}>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={marketQuery}
            onChange={(event) => setMarketQuery(event.target.value)}
            onFocus={() => setMarketSearchOpen(true)}
            onBlur={() => window.setTimeout(() => setMarketSearchOpen(false), 140)}
            placeholder="Search markets"
            aria-label="Search markets"
          />
          {marketSearchOpen && marketQuery.trim() ? (
            <div className="uh-search-results" role="listbox" aria-label="Market search results">
              {headerSearchResults.length ? headerSearchResults.map((item) => (
                <button type="button" role="option" aria-selected="false" key={item.pair} onMouseDown={(event) => event.preventDefault()} onClick={() => { setMarketSearchOpen(false); onNavigate("trade", item.pair); }}>
                  <span><strong>{item.base}</strong><small>{item.name} · {item.pair}</small></span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>
              )) : <p>No matching live markets.</p>}
            </div>
          ) : null}
        </form>
        <div className="uh-header-actions">
          <button type="button" onClick={onOpenScan} aria-label="Scan QR code" title="Scan QR code"><ScanLine size={19} strokeWidth={1.8} aria-hidden="true" /></button>
          <button type="button" onClick={() => onNavigate("settings")} aria-label="Open settings"><Settings size={18} aria-hidden="true" /></button>
          <div className="uh-notification-wrap">
            <button type="button" onClick={onToggleNotifications} aria-label="Open notifications" aria-expanded={notificationOpen}>
              <Bell size={18} aria-hidden="true" />
              {unreadNotificationCount ? <span>{unreadNotificationCount > 9 ? "9+" : unreadNotificationCount}</span> : null}
            </button>
            {notificationOpen ? (
              <section className="uh-notification-tray" aria-label="Notifications">
                <header><strong>Notifications</strong><button type="button" onClick={onCloseNotifications} aria-label="Close notifications"><X size={16} /></button></header>
                {notificationLoading ? <p>Loading notifications...</p> : notificationError ? <p role="status">{notificationError} <button type="button" onClick={onRetryNotifications}>Retry</button></p> : notifications.length ? notifications.slice(0, 6).map((item) => (
                  <button type="button" key={item.id} onClick={() => onOpenNotification(item)}><strong>{item.title || "Account update"}</strong><small>{item.message || "Open to view details."}</small></button>
                )) : <p>You are all caught up.</p>}
              </section>
            ) : null}
          </div>
        </div>
      </header>
      <div className="uh-mode-row">
        <ExperienceSwitcher mode={homeMode} onChange={onHomeModeChange} />
      </div>

      <section className="uh-portfolio" aria-label="Portfolio overview">
        <div className="uh-portfolio-heading">
          <span>Total Portfolio Value</span>
          <button type="button" onClick={() => setBalanceVisible((visible) => !visible)} aria-label={balanceVisible ? "Hide balance" : "Show balance"}>
            {balanceVisible ? <Eye size={16} /> : <EyeOff size={16} />}
          </button>
        </div>
        <div className="uh-portfolio-core">
          <div>
            {portfolioLoading ? <span className="uh-balance-skeleton" /> : (
              <div className="uh-balance">{balanceVisible ? portfolioError ? "Unavailable" : formatMoney(portfolioValue, portfolioCurrency) : "••••••"}</div>
            )}
            <div className={`uh-day-pnl ${Number(portfolioDayPnl) < 0 ? "negative" : ""}`}>
              <span>Today’s P&amp;L</span>
              <strong>{portfolioDayPnl == null || portfolioError ? "Unavailable" : `${Number(portfolioDayPnl) >= 0 ? "+" : ""}${formatMoney(portfolioDayPnl, portfolioCurrency)}`}</strong>
              {portfolioDayPnlPercent != null && !portfolioError ? <small>{Number(portfolioDayPnlPercent) >= 0 ? "+" : ""}{Number(portfolioDayPnlPercent).toFixed(2)}%</small> : null}
            </div>
          </div>
          <button type="button" className="uh-assets-link" onClick={() => onNavigate("assets")}>Assets <ChevronRight size={14} /></button>
        </div>
        {portfolioError ? <button type="button" className="uh-inline-error" onClick={onRetryPortfolio}>Portfolio unavailable · Retry</button> : null}
        {criticalAlerts.length ? (
          <button type="button" className="uh-alert" onClick={() => onNavigate(criticalAlerts[0].kind === "security" ? "settings" : "transactions")}>
            <ShieldCheck size={16} aria-hidden="true" /><span><strong>{criticalAlerts[0].title}</strong><small>{criticalAlerts[0].message}</small></span><ChevronRight size={14} aria-hidden="true" />
          </button>
        ) : null}
      </section>

      <nav className="uh-actions" aria-label="Financial actions">
        <QuickAction icon={ArrowDownLeft} label="Deposit" onClick={() => onNavigate("addFunds")} />
        <QuickAction icon={ArrowUpRight} label="Withdraw" onClick={() => onNavigate("withdraw")} />
        <QuickAction icon={ArrowLeftRight} label="Convert" onClick={() => onNavigate("swap")} />
        <QuickAction icon={Send} label="Transfer" onClick={() => onNavigate("send")} />
      </nav>

      <section className="uh-module uh-markets">
        <div className="uh-module-head">
          <h2>Markets</h2>
          <div className="uh-market-head-actions">
            <button type="button" onClick={() => { setAddCryptoOpen((open) => !open); setAddCryptoQuery(""); }} aria-expanded={addCryptoOpen}><span aria-hidden="true">+</span> Add Crypto</button>
            <button type="button" onClick={() => onNavigate("market")}>View All Markets <ChevronRight size={14} /></button>
          </div>
        </div>
        <div className="uh-market-tabs" role="tablist" aria-label="Market categories">
          {MARKET_TABS.map((tab) => (
            <button type="button" role="tab" aria-selected={marketFilter === tab} className={marketFilter === tab ? "active" : ""} key={tab} onClick={() => setMarketFilter(tab)}>{tab}</button>
          ))}
          {marketOffline ? <em>Delayed</em> : null}
        </div>
        {addCryptoOpen ? (
          <div className="uh-add-crypto" role="group" aria-label="Add crypto to your watchlist">
            <label>
              <Search size={15} aria-hidden="true" />
              <input autoFocus type="search" value={addCryptoQuery} onChange={(event) => setAddCryptoQuery(event.target.value)} placeholder="Search supported markets" aria-label="Search crypto markets" />
              <button type="button" onClick={() => setAddCryptoOpen(false)} aria-label="Close add crypto"><X size={16} /></button>
            </label>
            <div className="uh-add-crypto-results">
              {filteredMarkets.length ? filteredMarkets.map((item) => (
                <button type="button" key={item.pair} onClick={() => { updateWatchlist((current) => addHomeMarketPair(current, item.pair)); setAddCryptoOpen(false); setAddCryptoQuery(""); }}>
                  <span><strong>{item.base}</strong><small>{item.name} · {item.pair}</small></span>
                  <span>{item.price === null ? "--" : formatPrice(item.price)}<b>+</b></span>
                </button>
              )) : <p>{normalizedMarkets.length ? "No available markets match that search." : "Live market data is not available to add."}</p>}
            </div>
          </div>
        ) : null}
        {marketLoading ? <div className="uh-market-loading" aria-label="Loading market prices"><i /><i /><i /></div> : (
          <MarketRows markets={normalizedMarkets} filter={marketFilter} offline={marketOffline} onOpen={onNavigate} onRetry={onRetryMarkets} />
        )}
        {watchlist.length ? (
          <Watchlist
            pairs={watchlist}
            markets={normalizedMarkets}
            expanded={watchlistExpanded}
            onToggleExpanded={() => setWatchlistExpanded((expanded) => !expanded)}
            onOpen={onNavigate}
            onRemove={(pair) => updateWatchlist((current) => current.filter((entry) => entry !== pair))}
            onMove={(index, direction) => updateWatchlist((current) => {
              return moveHomeMarketPair(current, index, direction);
            })}
          />
        ) : null}
        {!marketLoading && watchlist.length > 0 && watchlist.some((pair) => !availableMarketPairs.has(pair)) ? (
          <p className="uh-watchlist-status">Some selected markets are not in the current live feed.</p>
        ) : null}
      </section>

      <section className="uh-module uh-smart">
        <div className="uh-module-head"><h2>Smart Trading</h2></div>
        <div className="uh-feature-grid">
          <FeatureTile title="AI Trading" subtitle="Intelligent market insights" icon={BrainCircuit} detailIcon={Sparkles} tone="ai" onClick={() => onNavigate("aiAssistant")} />
          <FeatureTile title="Copy Trading" subtitle="Follow verified strategies" icon={UsersRound} detailIcon={Copy} tone="copy" onClick={() => onNavigate("copyTrading")} />
        </div>
      </section>

      <section className="uh-module uh-services">
        <div className="uh-module-head"><h2>Earn &amp; More</h2><button type="button" onClick={() => onNavigate(SERVICE_HUB_ROUTE)}>All Services <ChevronRight size={14} /></button></div>
        <div className="uh-service-grid">
          <button type="button" onClick={() => onNavigate("staking")} aria-label="Open Earn">
            <span className="uh-service-icon earn" aria-hidden="true"><TrendingUp size={20} strokeWidth={1.9} /></span><strong>Earn</strong>
            {earnApy != null ? <small>Up to {earnApy}% APY</small> : null}
          </button>
          <button type="button" onClick={() => onNavigate("exapay")} aria-label="Open ExaPay">
            <span className="uh-service-icon exapay" aria-hidden="true"><Wallet size={20} strokeWidth={1.9} /></span><strong>ExaPay</strong>
          </button>
          <button type="button" onClick={() => onNavigate("exacard")} aria-label="Open ExaCard">
            <span className="uh-service-icon exacard" aria-hidden="true"><CreditCard size={20} strokeWidth={1.9} /></span><strong>ExaCard</strong>
          </button>
          <button type="button" onClick={() => onNavigate(SERVICE_HUB_ROUTE)} aria-label="Open More services">
            <span className="uh-service-icon more" aria-hidden="true"><LayoutGrid size={20} strokeWidth={1.9} /></span><strong>More</strong>
          </button>
        </div>
      </section>

      <DashboardComposer
        preferences={dashboardPreferences}
        state={dashboardState}
        onOpen={onNavigate}
        onPersonalize={onOpenPersonalization}
      />

      <ContentCampaign items={personalizedContent} loading={personalizedContentLoading} error={personalizedContentError} onNavigate={onNavigate} onInteract={onContentInteraction} onOpenFeed={() => onNavigate("forYou")} />
    </main>
  );
}
