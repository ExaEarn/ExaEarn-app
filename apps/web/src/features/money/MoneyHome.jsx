import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  Gift,
  HandCoins,
  Landmark,
  LoaderCircle,
  QrCode,
  ReceiptText,
  RefreshCw,
  ScanLine,
  Send,
  Settings,
  Sparkles,
  Wallet,
} from "lucide-react";
import ProfileIdentity from "../../components/profile/ProfileIdentity";
import { useAuth } from "../../context/AuthContext";
import { fetchUserTransactions } from "../../services/transactionApi";
import ExperienceSwitcher from "./ExperienceSwitcher";
import { getMoneyDisplayCurrencies } from "./moneyModel.js";
import "./moneyHome.css";

const TABS = ["Home", "Convert", "Cards", "Earn"];
const ACCOUNT_CATEGORIES = ["Cash", "Crypto", "Savings"];

function record(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function unwrap(payload) {
  return record(payload)?.data ?? payload;
}

function money(value, currency) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Unavailable";
  if (["USD", "NGN", "EUR", "GBP"].includes(currency)) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
    } catch {
      // Fall through to an explicit currency code if this locale cannot format the currency.
    }
  }
  const digits = currency === "BTC" ? 8 : 2;
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: digits })} ${currency || ""}`.trim();
}

function accountMoney(value, currency) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Unavailable";
  if (["USD", "NGN", "EUR", "GBP"].includes(currency)) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
    } catch {
      // Fall through to the asset-code representation when no currency formatter exists.
    }
  }
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${currency || ""}`.trim();
}

function accountAssets(payload, key) {
  const data = record(unwrap(payload));
  const accountAssets = Array.isArray(data?.assets) ? data.assets : [];
  return accountAssets.flatMap((row) => {
    const assetRow = record(row);
    const account = record(assetRow?.[key]);
    if (!assetRow || !account) return [];
    const total = Number(account.total ?? account.available);
    if (!Number.isFinite(total) || total <= 0) return [];
    return [{
      asset: String(assetRow.asset || "").toUpperCase(),
      available: account.available,
      total,
      network: String(assetRow.network || ""),
    }];
  });
}

function providerMethods(payload) {
  const data = record(unwrap(payload));
  return Array.isArray(data?.fiat_methods)
    ? data.fiat_methods.filter((method) => record(method)).map((method) => ({
      id: String(method.id || method.name || "provider"),
      name: String(method.name || method.label || method.id || "Funding method"),
      status: String(method.status || (method.enabled ? "Available" : "Unavailable")),
      enabled: method.enabled === true || method.is_enabled === true,
      currencies: Array.isArray(method.currencies) ? method.currencies.map((currency) => String(currency).toUpperCase()) : [],
    }))
    : [];
}

function transactionRows(payload) {
  return (Array.isArray(payload?.data) ? payload.data : []).slice(0, 4).map((transaction) => {
    const amount = Number(transaction.amount ?? transaction.quantity);
    const direction = String(transaction.direction || "").toLowerCase();
    const prefix = direction === "credit" ? "+" : direction === "debit" ? "−" : "";
    const date = new Date(transaction.created_at || transaction.executed_at || transaction.timestamp || "");
    return {
      id: `${transaction.__history_source || "wallet"}:${transaction.transaction_id || transaction.reference || transaction.id || `${transaction.type}-${transaction.created_at}`}`,
      title: String(transaction.description || transaction.title || transaction.type || "Account activity").replace(/[_-]+/g, " "),
      amount: Number.isFinite(amount)
        ? `${prefix}${Math.abs(amount).toLocaleString(undefined, { maximumFractionDigits: 8 })} ${transaction.asset || transaction.currency || ""}`.trim()
        : "Amount unavailable",
      status: String(transaction.status || "Status unavailable").replace(/[_-]+/g, " "),
      date: Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      simulated: String(transaction.status || "").includes("simulation"),
    };
  });
}

function SectionTitle({ title, action, onAction }) {
  return (
    <div className="money-section-title">
      <h2>{title}</h2>
      {action ? <button type="button" onClick={onAction}>{action}<ChevronRight size={14} /></button> : null}
    </div>
  );
}

function MoneyAction({ label, icon: Icon, onClick, primary = false }) {
  return (
    <button type="button" className={`money-action ${primary ? "is-primary" : ""}`} onClick={onClick}>
      <span><Icon size={18} aria-hidden="true" /></span>
      <strong>{label}</strong>
    </button>
  );
}

function StatusPill({ children, positive = false }) {
  return <span className={`money-status ${positive ? "is-positive" : ""}`}>{children}</span>;
}

export default function MoneyHome({
  active,
  activeTab,
  onTabChange,
  onModeChange,
  onNavigate,
  onOpenSend,
  onOpenScan,
  user,
  apiBaseUrl,
  portfolioValue,
  portfolioCurrency,
  portfolioLoading,
  portfolioError,
  onRetryPortfolio,
  hideBalances,
  balancesRevealed,
  onRevealBalances,
  onToggleNotifications,
  unreadNotifications,
  offers = [],
}) {
  const { request, token } = useAuth();
  const [accounts, setAccounts] = useState(null);
  const [supportedCurrencies, setSupportedCurrencies] = useState([]);
  const [accountsError, setAccountsError] = useState("");
  const [providers, setProviders] = useState([]);
  const [providersError, setProvidersError] = useState("");
  const [transactions, setTransactions] = useState([]);
  const [transactionsError, setTransactionsError] = useState("");
  const [earnPositions, setEarnPositions] = useState(null);
  const [earnError, setEarnError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [displayCurrency, setDisplayCurrency] = useState(String(portfolioCurrency || "USDT").toUpperCase());
  const [convertedPortfolio, setConvertedPortfolio] = useState(null);
  const [displayPortfolioError, setDisplayPortfolioError] = useState("");
  const [displayPortfolioLoading, setDisplayPortfolioLoading] = useState(false);
  const [localBalanceVisible, setLocalBalanceVisible] = useState(true);
  const [accountCategory, setAccountCategory] = useState("Cash");
  const loaded = useRef(false);
  const loadingSequence = useRef(0);
  const mounted = useRef(true);

  const loadMoneyHome = useCallback(async (refresh = false) => {
    const sequence = ++loadingSequence.current;
    setLoading(true);
    if (refresh) setRefreshing(true);

    const [accountsResult, providerResult, transactionResult] = await Promise.allSettled([
      request("/api/accounts", { method: "GET" }),
      request("/api/wallet/deposit/meta", { method: "GET" }),
      fetchUserTransactions({ apiBaseUrl, token, userId: user?.id, perPage: 5 }),
    ]);
    if (!mounted.current || sequence !== loadingSequence.current) return;

    if (accountsResult.status === "fulfilled") {
      const payload = unwrap(accountsResult.value);
      setAccounts(record(payload) && Array.isArray(payload.assets) ? payload : null);
      setAccountsError(record(payload) && Array.isArray(payload.assets) ? "" : "Account balances are unavailable.");
    } else {
      setAccounts(null);
      setAccountsError(accountsResult.reason?.message || "Account balances are unavailable.");
    }

    if (providerResult.status === "fulfilled") {
      const meta = record(unwrap(providerResult.value));
      const supportedAssets = Array.isArray(meta?.assets)
        ? meta.assets.flatMap((item) => {
          const asset = record(item);
          const code = String(asset?.symbol || asset?.asset || "").trim();
          return code ? [code] : [];
        })
        : [];
      setSupportedCurrencies(supportedAssets);
      setProviders(providerMethods(providerResult.value));
      setProvidersError("");
    } else {
      setSupportedCurrencies([]);
      setProviders([]);
      setProvidersError(providerResult.reason?.message || "Funding methods are unavailable.");
    }

    if (transactionResult.status === "fulfilled") {
      setTransactions(transactionRows(transactionResult.value));
      const historyErrors = transactionResult.value?.meta?.errors || [];
      setTransactionsError(historyErrors.length ? "Some transaction sources are unavailable." : "");
    } else {
      setTransactions([]);
      setTransactionsError(transactionResult.reason?.message || "Recent transactions are unavailable.");
    }
    setLoading(false);
    setRefreshing(false);
  }, [apiBaseUrl, request, token, user?.id]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      loadingSequence.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!active || loaded.current) return;
    loaded.current = true;
    void loadMoneyHome();
  }, [active, loadMoneyHome]);

  useEffect(() => {
    setDisplayCurrency(String(portfolioCurrency || "USDT").toUpperCase());
    setConvertedPortfolio(null);
    setDisplayPortfolioError("");
  }, [portfolioCurrency]);

  useEffect(() => {
    if (displayCurrency === String(portfolioCurrency || "USDT").toUpperCase()) {
      setConvertedPortfolio(null);
      setDisplayPortfolioError("");
      setDisplayPortfolioLoading(false);
      return undefined;
    }

    let current = true;
    setDisplayPortfolioLoading(true);
    setDisplayPortfolioError("");
    request(`/api/portfolio?base_currency=${encodeURIComponent(displayCurrency)}`, { method: "GET" })
      .then((payload) => {
        const data = record(unwrap(payload));
        if (!data || data.total_value === undefined || data.total_value === null) {
          throw new Error(`Portfolio valuation in ${displayCurrency} is unavailable.`);
        }
        const returnedCurrency = String(data.currency || displayCurrency).toUpperCase();
        if (returnedCurrency !== displayCurrency) {
          throw new Error(`Portfolio valuation in ${displayCurrency} is unavailable.`);
        }
        if (current) setConvertedPortfolio(data);
      })
      .catch((error) => {
        if (current) {
          setConvertedPortfolio(null);
          setDisplayPortfolioError(error?.message || `Portfolio valuation in ${displayCurrency} is unavailable.`);
        }
      })
      .finally(() => {
        if (current) setDisplayPortfolioLoading(false);
      });

    return () => {
      current = false;
    };
  }, [displayCurrency, portfolioCurrency, request]);

  useEffect(() => {
    if (!active || activeTab !== "Earn" || earnPositions !== null || earnError) return;
    request("/api/v1/staking/portfolio", { method: "GET" })
      .then((payload) => {
        const value = unwrap(payload);
        const rows = Array.isArray(value) ? value : Array.isArray(record(value)?.positions) ? value.positions : null;
        if (!rows) throw new Error("Earn position data is unavailable.");
        setEarnPositions(rows);
      })
      .catch((error) => setEarnError(error?.message || "Earn position data is unavailable."));
  }, [active, activeTab, earnError, earnPositions, request]);

  const assetRows = useMemo(() => {
    const key = accountCategory === "Crypto" ? "unified_trading" : "funding";
    return accountAssets(accounts, key).sort((left, right) => (
      Number(right.asset === "NGN") - Number(left.asset === "NGN")
      || left.asset.localeCompare(right.asset)
    ));
  }, [accountCategory, accounts]);
  const fiatMethods = useMemo(() => providers.slice(0, 3), [providers]);
  const userName = user?.name || user?.email || "ExaEarn member";
  const balanceVisible = hideBalances ? balancesRevealed : localBalanceVisible;
  const displayCurrencies = useMemo(() => getMoneyDisplayCurrencies({
    portfolioCurrency: String(portfolioCurrency || "USDT"),
    accountCurrencies: Array.isArray(accounts?.assets)
      ? accounts.assets.flatMap((row) => {
        const asset = record(row);
        const code = String(asset?.asset || "").trim();
        return code ? [code] : [];
      })
      : [],
    supportedCurrencies,
    providerCurrencies: providers.flatMap((provider) => provider.currencies),
  }), [accounts, portfolioCurrency, providers, supportedCurrencies]);
  const selectedPortfolioValue = displayCurrency === String(portfolioCurrency || "USDT").toUpperCase()
    ? portfolioValue
    : convertedPortfolio?.total_value;
  const selectedPortfolioError = displayCurrency === String(portfolioCurrency || "USDT").toUpperCase()
    ? portfolioError
    : displayPortfolioError;
  const selectedPortfolioLoading = portfolioLoading || displayPortfolioLoading;
  const toggleBalanceVisibility = () => {
    if (hideBalances) onRevealBalances();
    else setLocalBalanceVisible((visible) => !visible);
  };
  const icons = {
    Home: Wallet,
    Convert: ArrowLeftRight,
    Cards: CreditCard,
    Earn: HandCoins,
  };

  return (
    <main className="money-home">
      <header className="money-header">
        <button type="button" className="money-avatar" onClick={() => onNavigate("profileAppearance")} aria-label="Open profile">
          <ProfileIdentity user={user} apiBaseUrl={apiBaseUrl} size="sm" alt="" />
        </button>
        <div className="money-header-identity">
          <span>EXAEARN · MONEY</span>
          <strong>{userName}</strong>
        </div>
        <div className="money-header-actions">
          <button type="button" onClick={() => onNavigate("settings")} aria-label="Open settings"><Settings size={18} /></button>
          <button type="button" onClick={onToggleNotifications} aria-label={`Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ""}`}>
            <Bell size={18} />
            {unreadNotifications ? <span>{unreadNotifications > 9 ? "9+" : unreadNotifications}</span> : null}
          </button>
        </div>
      </header>
      <div className="money-mode-row"><ExperienceSwitcher mode="money" onChange={onModeChange} /></div>

      <div className="money-content">
        {activeTab === "Home" ? (
          <>
            <section className="money-overview" aria-label="Total assets">
              <div className="money-overview-label">
                <span>Total assets</span>
                <div className="money-balance-controls">
                  <label className="money-currency-select">
                    <span>Display</span>
                    <select aria-label="Preferred display currency" value={displayCurrency} onChange={(event) => setDisplayCurrency(event.target.value)}>
                      {displayCurrencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                    </select>
                  </label>
                  <button type="button" onClick={toggleBalanceVisibility} aria-label={balanceVisible ? "Hide balance" : "Show balance"}>
                    {balanceVisible ? <Eye size={16} /> : <EyeOff size={16} />}
                  </button>
                </div>
              </div>
              <div className="money-total" aria-live="polite">
                {selectedPortfolioLoading ? <span className="money-skeleton" aria-label="Loading assets" /> : balanceVisible ? selectedPortfolioError ? "Unavailable" : money(selectedPortfolioValue, displayCurrency) : "••••••"}
              </div>
              <div className="money-overview-meta">
                <span>Across your ExaEarn accounts</span>
                <button type="button" onClick={() => onNavigate("assets")}>View accounts <ArrowRight size={14} /></button>
              </div>
              {selectedPortfolioError ? <button type="button" className="money-error-link" onClick={displayPortfolioError ? () => setDisplayCurrency(String(portfolioCurrency || "USDT").toUpperCase()) : onRetryPortfolio}>{displayPortfolioError ? "Use default currency" : "Portfolio unavailable · Retry"}</button> : null}
            </section>

            <section className="money-actions" aria-label="Money actions">
              <MoneyAction label="Add" icon={ArrowDownLeft} primary onClick={() => onNavigate("addFunds")} />
              <MoneyAction label="Send" icon={Send} onClick={onOpenSend} />
              <MoneyAction label="Scan" icon={ScanLine} onClick={onOpenScan} />
              <MoneyAction label="Pay" icon={QrCode} onClick={() => onNavigate("exapay")} />
            </section>

            <div className="money-grid">
              <div className="money-main-column">
                <section className="money-accounts-section">
                  <SectionTitle title="Accounts" action="All accounts" onAction={() => onNavigate("assets")} />
                  <div className="money-account-tabs" role="tablist" aria-label="Account category">
                    {ACCOUNT_CATEGORIES.map((category) => (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={accountCategory === category}
                        className={accountCategory === category ? "is-selected" : ""}
                        key={category}
                        onClick={() => setAccountCategory(category)}
                      >
                        {category}
                      </button>
                    ))}
                  </div>
                  {accountCategory === "Savings" ? (
                    <button type="button" className="money-account-row" onClick={() => onTabChange("Earn")}>
                      <span className="money-asset-mark"><HandCoins size={18} /></span>
                      <span className="money-account-copy"><strong>Savings &amp; Earn</strong><small>{earnPositions?.length ?? "View supported products"}</small></span>
                      <span className="money-row-action">Explore <ChevronRight size={15} /></span>
                    </button>
                  ) : loading && !accounts ? (
                    <div className="money-state" role="status"><LoaderCircle className="money-spin" size={18} /> Loading account balances…</div>
                  ) : accountsError ? (
                    <div className="money-state is-error" role="status">{accountsError}<button type="button" onClick={() => void loadMoneyHome(true)}>Retry</button></div>
                  ) : assetRows.length ? (
                    <div className="money-account-list">
                      {assetRows.map((asset) => (
                        <button type="button" className="money-account-row" key={`${accountCategory}:${asset.asset}`} onClick={() => onNavigate("assets")}>
                          <span className="money-asset-mark">{asset.asset === "BTC" ? "₿" : asset.asset === "ETH" ? "Ξ" : asset.asset.slice(0, 1)}</span>
                          <span className="money-account-copy"><strong>{asset.asset || "Asset"}</strong><small>{asset.network || (accountCategory === "Cash" ? "Funding account" : "Unified trading")}</small></span>
                          <span className="money-account-value">{balanceVisible ? accountMoney(asset.available, asset.asset) : "••••"}</span>
                          <ChevronRight className="money-row-chevron" size={15} />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="money-state">{accountCategory === "Cash" ? "No cash assets are currently returned for this account." : "No crypto assets are currently returned for this account."}</div>
                  )}
                  {accountCategory === "Cash" ? (
                    <div className="money-providers">
                      <div><Landmark size={15} /><strong>Available funding methods</strong></div>
                      {providersError ? <span className="money-state is-error">{providersError}</span> : fiatMethods.length ? fiatMethods.map((provider) => (
                        <button type="button" key={provider.id} onClick={() => onNavigate("addFunds")}>
                          <span>{provider.name}</span><StatusPill positive={provider.enabled}>{provider.enabled ? provider.status : "Coming soon"}</StatusPill>
                        </button>
                      )) : <span className="money-state">{loading ? "Checking provider availability…" : "No funding methods are currently available."}</span>}
                    </div>
                  ) : null}
                </section>

                <section className="money-services-section">
                  <SectionTitle title="Everyday finance" action="View all" onAction={() => onNavigate("more")} />
                  <div className="money-service-grid">
                    <button type="button" onClick={() => onNavigate("exapay")}><Wallet /><span><strong>ExaPay</strong><small>Pay and transfer</small></span></button>
                    <button type="button" onClick={() => onNavigate("giftcard")}><Gift /><span><strong>Gift Cards</strong><small>Existing service</small></span></button>
                    <button type="button" onClick={() => onNavigate("p2pMarketplace")}><RefreshCw /><span><strong>P2P</strong><small>Existing service</small></span></button>
                    <button type="button" onClick={() => onNavigate("swap")}><ArrowLeftRight /><span><strong>Convert</strong><small>Live quote at review</small></span></button>
                    <button type="button" onClick={() => onNavigate("staking")}><HandCoins /><span><strong>Savings &amp; Earn</strong><small>Supported products</small></span></button>
                    <button type="button" onClick={() => onNavigate("billPayments")} aria-label="Open Bill Payments preview">
                      <ReceiptText />
                      <span><strong>Bill payments</strong><small>Preview only</small></span>
                    </button>
                  </div>
                </section>
              </div>

              <aside className="money-side-column">
                <section className="money-feature-grid" aria-label="Featured products">
                  <button type="button" className="money-card-feature" onClick={() => onNavigate("exacard")}>
                    <div className="money-card-preview"><span>EXAEARN</span><strong>CARD PREVIEW</strong><i>Virtual · Physical</i></div>
                    <span className="money-feature-title"><CreditCard size={16} /> ExaCard</span>
                    <small>Virtual and physical card options. Eligibility is checked by the card service.</small>
                    <span className="money-feature-cta">Explore cards <ChevronRight size={14} /></span>
                  </button>
                  <button type="button" className="money-ai-feature" onClick={() => onNavigate("aiAssistant")}>
                    <span className="money-ai-icon"><Sparkles size={18} /></span>
                    <span className="money-feature-title">ExaAI Money</span>
                    <small>Open ExaAI for supported account and market insights.</small>
                    <span className="money-feature-cta">Open ExaAI <ChevronRight size={14} /></span>
                  </button>
                </section>

                <section className="money-transactions-section">
                  <SectionTitle title="Recent activity" action="All activity" onAction={() => onNavigate("transactions")} />
                  {loading && transactions.length === 0 ? <div className="money-state" role="status"><LoaderCircle className="money-spin" size={18} /> Loading transactions…</div>
                    : transactions.length ? transactions.map((item) => (
                      <button type="button" className="money-transaction-row" key={item.id} onClick={() => onNavigate("transactions")}>
                        <span className="money-transaction-icon"><ArrowUpRight size={15} /></span>
                        <span className="money-transaction-copy"><strong>{item.title}</strong><small>{item.date} · {item.status}{item.simulated ? " · Simulation" : ""}</small></span>
                        <span className="money-transaction-amount">{balanceVisible ? item.amount : "••••"}</span>
                      </button>
                    )) : <div className="money-state">{transactionsError || "No recent transactions were returned."}<button type="button" onClick={() => onNavigate("transactions")}>Open history</button></div>}
                </section>
                {offers.length ? (
                  <section className="money-offers-section">
                    <SectionTitle title="For you" action="Explore" onAction={() => onNavigate("more")} />
                    {offers.slice(0, 2).map((offer) => (
                      <button type="button" key={offer.id} onClick={() => onNavigate("more")}><Sparkles size={15} /><span><strong>{offer.title}</strong><small>{offer.subtitle || offer.badge || "Personalized for you"}</small></span><ChevronRight size={14} /></button>
                    ))}
                  </section>
                ) : null}
              </aside>
            </div>
          </>
        ) : activeTab === "Convert" ? (
          <section className="money-tab-landing">
            <ArrowLeftRight size={25} /><span>Money · Convert</span><h1>Convert with confidence</h1>
            <p>Use ExaEarn’s existing conversion flow. Review the live quote, fees, and receiving amount before confirming.</p>
            <button type="button" onClick={() => onNavigate("swap")}>Open converter <ArrowRight size={15} /></button>
          </section>
        ) : activeTab === "Cards" ? (
          <section className="money-tab-landing">
            <CreditCard size={25} /><span>Money · Cards</span><h1>Your ExaCard</h1>
            <p>View virtual and physical card options in the existing card service. Availability and controls depend on issuer eligibility.</p>
            <button type="button" onClick={() => onNavigate("exacard")}>View ExaCard <ArrowRight size={15} /></button>
          </section>
        ) : (
          <section className="money-tab-landing">
            <HandCoins size={25} /><span>Money · Earn</span><h1>Savings &amp; Earn</h1>
            <p>Review supported products, position details, and associated risks in the existing Earn experience. Returns are not estimated here.</p>
            {earnError ? <p role="status" className="money-error-link">{earnError}</p> : earnPositions ? <p>{earnPositions.length} position{earnPositions.length === 1 ? "" : "s"} returned by your account.</p> : null}
            <button type="button" onClick={() => onNavigate("staking")}>Explore Earn <ArrowRight size={15} /></button>
          </section>
        )}
      </div>

      <nav className="money-bottom-nav" aria-label="Money navigation">
        {TABS.map((tab) => {
          const Icon = icons[tab];
          return (
            <button type="button" key={tab} aria-current={activeTab === tab ? "page" : undefined} onClick={() => onTabChange(tab)}>
              <Icon size={19} /><span>{tab}</span>{activeTab === tab ? <i /> : null}
            </button>
          );
        })}
      </nav>
      {refreshing ? <span className="money-refresh-status" role="status"><Check size={13} /> Updated</span> : null}
    </main>
  );
}
