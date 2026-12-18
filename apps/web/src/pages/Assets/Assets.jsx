import { useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpFromLine,
  ChevronDown,
  CircleAlert,
  Eye,
  EyeOff,
  Filter,
  History,
  MoreHorizontal,
  Plus,
  Repeat2,
  Send,
  Search,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { useWebSocketEvent } from "../../services/webSocketService";
import TransferModal from "../../components/TransferModal";
import { readSecurityPreferences, SECURITY_PREFERENCES_EVENT, saveSecurityPreferences } from "../../security/securityPreferences";
import { getAssetMetadata } from "../../data/assetMetadata";
import Decimal from "decimal.js";
import { formatAmount, formatDisplayValue } from "./assetFormatting.js";
import "./assets.css";

const DISPLAY_CURRENCIES = ["USD", "USDT", "NGN", "EUR", "GBP", "BTC"];
const ASSET_FILTERS = ["all", "crypto", "fiat"];
const SORT_OPTIONS = [
  { value: "value", label: "Value" },
  { value: "balance", label: "Balance" },
  { value: "asset", label: "Asset" },
];

function safeValue(payload) {
  const data = payload?.data;
  if (!data || typeof data !== "object") return null;
  return data;
}

function decimalValue(value) {
  if (value === null || value === undefined || value === "") return null;
  try {
    const parsed = new Decimal(String(value));
    return parsed.isFinite() ? parsed : null;
  } catch {
    return null;
  }
}

function decimalString(value) {
  return value ? value.toFixed() : null;
}

function sanitizePortfolio(portfolio) {
  if (!portfolio) return null;
  return {
    total_value: portfolio.total_value,
    currency: portfolio.currency,
    day_pnl: portfolio.day_pnl,
    day_pnl_percent: portfolio.day_pnl_percent,
    pnl_24h: portfolio.pnl_24h,
    pnl_24h_percent: portfolio.pnl_24h_percent,
    breakdown: Array.isArray(portfolio.breakdown) ? portfolio.breakdown : [],
  };
}

function mergeAssets(balances, portfolio) {
  const breakdown = new Map((portfolio?.breakdown || []).map((row) => [String(row.asset || "").toUpperCase(), row]));

  return (balances || []).map((balance) => {
    const meta = getAssetMetadata(balance);
    const code = meta.code;
    const total = decimalValue(balance.total);
    const available = decimalValue(balance.balance);
    const locked = decimalValue(balance.locked);
    const row = breakdown.get(code);
    const totalValue = decimalValue(row?.value ?? row?.value_usdt);
    const unitValue = totalValue && total?.gt(0) ? totalValue.div(total, 24) : null;
    const availableValue = unitValue && available ? unitValue.mul(available) : null;
    const lockedValue = unitValue && locked ? unitValue.mul(locked) : null;

    return {
      ...balance,
      code,
      name: meta.name,
      logoUrl: meta.logoUrl,
      color: meta.color,
      decimals: balance.decimals !== null && balance.decimals !== undefined && Number.isInteger(Number(balance.decimals)) ? Number(balance.decimals) : meta.decimals,
      total: decimalString(total),
      available: decimalString(available),
      locked: decimalString(locked),
      totalValue: decimalString(totalValue),
      availableValue: decimalString(availableValue),
      lockedValue: decimalString(lockedValue),
    };
  });
}

function buildCategoryAssets(accounts, mergedAssets, category) {
  const accountKey = category === "funding" ? "funding" : "unified_trading";
  const account = accounts.find((item) => item.key === accountKey);
  return (account?.assets || []).map((entry) => {
    const base = mergedAssets.find((asset) => asset.code === entry.asset);
    const available = decimalValue(category === "spot" ? entry.spotAvailable : entry.available);
    const locked = decimalValue(category === "spot" ? entry.spotLocked : entry.locked);
    const total = category === "spot" ? (available || new Decimal(0)).plus(locked || 0) : decimalValue(entry.total);
    const baseTotal = decimalValue(base?.total);
    const baseValue = decimalValue(base?.totalValue);
    const unitValue = baseTotal?.gt(0) && baseValue ? baseValue.div(baseTotal, 24) : null;
    const metadata = getAssetMetadata({ currency: entry.asset, decimals: base?.decimals, type: base?.type });
    return {
      ...(base || {}),
      ...metadata,
      total: decimalString(total),
      available: decimalString(available),
      locked: decimalString(locked),
      totalValue: decimalString(unitValue && total ? unitValue.mul(total) : null),
      availableValue: decimalString(unitValue && available ? unitValue.mul(available) : null),
      lockedValue: decimalString(unitValue && locked ? unitValue.mul(locked) : null),
    };
  });
}

function buildOverviewAssets(accounts, mergedAssets) {
  const funding = accounts.find((item) => item.key === "funding")?.assets || [];
  const trading = accounts.find((item) => item.key === "unified_trading")?.assets || [];
  const byCode = new Map();
  for (const entry of [...funding, ...trading]) {
    const current = byCode.get(entry.asset) || { asset: entry.asset, fundingAvailable: new Decimal(0), fundingLocked: new Decimal(0), tradingAvailable: new Decimal(0), tradingLocked: new Decimal(0) };
    const isFunding = funding.includes(entry);
    if (isFunding) {
      current.fundingAvailable = decimalValue(entry.available) || new Decimal(0);
      current.fundingLocked = decimalValue(entry.locked) || new Decimal(0);
    } else {
      current.tradingAvailable = decimalValue(entry.available) || new Decimal(0);
      current.tradingLocked = decimalValue(entry.locked) || new Decimal(0);
    }
    byCode.set(entry.asset, current);
  }

  return Array.from(byCode.values()).map((entry) => {
    const base = mergedAssets.find((asset) => asset.code === entry.asset);
    const available = entry.fundingAvailable.plus(entry.tradingAvailable);
    const locked = entry.fundingLocked.plus(entry.tradingLocked);
    const total = available.plus(locked);
    const baseTotal = decimalValue(base?.total);
    const baseValue = decimalValue(base?.totalValue);
    const unitValue = baseTotal?.gt(0) && baseValue ? baseValue.div(baseTotal, 24) : null;
    const metadata = getAssetMetadata({ currency: entry.asset, decimals: base?.decimals, type: base?.type });
    return { ...(base || {}), ...metadata, available: available.toFixed(), locked: locked.toFixed(), total: total.toFixed(), totalValue: decimalString(unitValue ? total.mul(unitValue) : null), availableValue: decimalString(unitValue ? available.mul(unitValue) : null), lockedValue: decimalString(unitValue ? locked.mul(unitValue) : null) };
  });
}

function sumValuedAssets(assets, field) {
  const hasUnpricedHolding = assets.some((asset) => {
    const total = decimalValue(asset.total);
    return !total || (total.gt(0) && !decimalValue(asset[field]));
  });
  if (hasUnpricedHolding) return null;
  return assets.reduce((sum, asset) => sum.plus(decimalValue(asset[field]) || 0), new Decimal(0)).toFixed();
}

function buildAccountRows(accountPayload, mergedAssets) {
  const accountSource = accountPayload?.accounts;
  const assetRows = Array.isArray(accountPayload?.assets) ? accountPayload.assets : [];
  const defaults = [
    { key: "funding", label: "Funding Account", description: "Deposits, withdrawals and receive flows." },
    { key: "unified_trading", label: "Unified Trading Account", description: "Shared collateral for Spot and Futures." },
  ];

  const accountEntries = Array.isArray(accountSource)
    ? accountSource
    : accountSource && typeof accountSource === "object"
      ? Object.entries(accountSource).map(([key, values]) => ({ key, ...(values && typeof values === "object" ? values : {}) }))
      : defaults;

  const unitValues = new Map(mergedAssets.map((asset) => {
    const total = decimalValue(asset.total);
    const value = decimalValue(asset.totalValue);
    return [asset.code, total?.gt(0) && value ? value.div(total, 24) : null];
  }));

  return accountEntries.map((account) => {
    const key = String(account.key || "").toLowerCase();
    const accountAssets = assetRows
      .map((assetRow) => {
        const bucket = assetRow?.[key];
        if (!bucket || typeof bucket !== "object") return null;
        const asset = String(assetRow.asset || "").toUpperCase();
        return {
          asset,
          available: String(bucket.available ?? "0"),
          locked: String(bucket.locked ?? "0"),
          total: String(bucket.total ?? "0"),
          transferable: String(bucket.transferable ?? bucket.available ?? "0"),
          inUse: String(bucket.in_use ?? bucket.locked ?? "0"),
          futuresAvailable: String(bucket.futures_available ?? "0"),
          futuresMargin: String(bucket.futures_margin ?? "0"),
          spotAvailable: String(bucket.spot_available ?? bucket.available ?? "0"),
          spotLocked: String(bucket.spot_locked ?? bucket.locked ?? "0"),
        };
      })
      .filter(Boolean);

    let totalValue = new Decimal(0);
    let availableValue = new Decimal(0);
    let lockedValue = new Decimal(0);
    let transferableValue = new Decimal(0);

    accountAssets.forEach((bucket) => {
      const unit = unitValues.get(bucket.asset);
      if (!unit) return;
      totalValue = totalValue.plus((decimalValue(bucket.total) || new Decimal(0)).mul(unit));
      availableValue = availableValue.plus((decimalValue(bucket.available) || new Decimal(0)).mul(unit));
      lockedValue = lockedValue.plus((decimalValue(bucket.locked) || new Decimal(0)).mul(unit));
      transferableValue = transferableValue.plus((decimalValue(bucket.transferable) || new Decimal(0)).mul(unit));
    });

    return {
      ...account,
      key,
      label: account.label || defaults.find((item) => item.key === key)?.label || "Account",
      description: account.description || defaults.find((item) => item.key === key)?.description || "",
      assets: accountAssets,
      assetCount: accountAssets.filter((item) => decimalValue(item.total)?.gt(0)).length,
      totalValue: totalValue.toFixed(),
      availableValue: availableValue.toFixed(),
      lockedValue: lockedValue.toFixed(),
      transferableValue: transferableValue.toFixed(),
    };
  });
}

function Assets({ onBack, onOpenSend, onOpenAddFunds, onOpenSwap, onOpenWithdraw, onOpenTransactions, onOpenTrade }) {
  const { request } = useAuth();
  const { t } = useLanguage();
  const [privacyMode, setPrivacyMode] = useState(() => readSecurityPreferences().preferences.hideBalances || localStorage.getItem("exaearn_assets_privacy") === "hidden");
  const [displayCurrency, setDisplayCurrency] = useState(() => localStorage.getItem("exaearn_assets_currency") || "NGN");
  const [hideSmallBalances, setHideSmallBalances] = useState(() => localStorage.getItem("exaearn_assets_hide_small") === "true" || localStorage.getItem("exaearn_assets_hide_zero") === "true");
  const [activeTab, setActiveTab] = useState("overview");
  const [assetFilter, setAssetFilter] = useState("all");
  const [sortBy, setSortBy] = useState("value");
  const [search, setSearch] = useState("");
  const [balances, setBalances] = useState([]);
  const [portfolio, setPortfolio] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [hasAccountData, setHasAccountData] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [showCurrencySelector, setShowCurrencySelector] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [earnPortfolio, setEarnPortfolio] = useState([]);
  const [earnLoading, setEarnLoading] = useState(false);
  const [earnError, setEarnError] = useState("");

  useEffect(() => {
    const updatePreferences = (event) => {
      setPrivacyMode((event.detail || readSecurityPreferences().preferences).hideBalances);
    };
    const updateStoredPreferences = (event) => {
      if (event.key === "exaearn-security-preferences-v1") {
        setPrivacyMode(readSecurityPreferences().preferences.hideBalances);
      }
    };
    window.addEventListener(SECURITY_PREFERENCES_EVENT, updatePreferences);
    window.addEventListener("storage", updateStoredPreferences);
    return () => {
      window.removeEventListener(SECURITY_PREFERENCES_EVENT, updatePreferences);
      window.removeEventListener("storage", updateStoredPreferences);
    };
  }, []);

  const loadAssets = useCallback(async (mode = "full") => {
    if (mode === "full") setLoading(true);
    else setRefreshing(true);
    setError("");

    try {
      const [balancesPayload, portfolioPayload, accountsPayload] = await Promise.all([
        request("/api/wallet/balances", { method: "GET" }),
        request(`/api/portfolio?base_currency=${encodeURIComponent(displayCurrency)}`, { method: "GET" }),
        request("/api/accounts", { method: "GET" }),
      ]);

      const accountData = safeValue(accountsPayload);
      if (!accountData || !Array.isArray(accountData.accounts) || !Array.isArray(accountData.assets)) {
        throw new Error("Wallet account balances are unavailable.");
      }

      setBalances(Array.isArray(balancesPayload?.data) ? balancesPayload.data : []);
      setPortfolio(sanitizePortfolio(safeValue(portfolioPayload)));
      setAccounts(buildAccountRows(accountData, mergeAssets(Array.isArray(balancesPayload?.data) ? balancesPayload.data : [], sanitizePortfolio(safeValue(portfolioPayload)))));
      setHasAccountData(true);
    } catch (loadError) {
      setError(loadError?.message || t("assets.unableToLoadBalances"));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [displayCurrency, request]);

  useEffect(() => {
    loadAssets("full");
  }, [loadAssets]);

  useWebSocketEvent("portfolio:update", useCallback(() => {
    loadAssets("refresh");
  }, [loadAssets]));

  useEffect(() => {
    localStorage.setItem("exaearn_assets_privacy", privacyMode ? "hidden" : "visible");
  }, [privacyMode]);

  const togglePrivacyMode = () => {
    const nextHidden = !privacyMode;
    try {
      saveSecurityPreferences({ ...readSecurityPreferences().preferences, hideBalances: nextHidden });
      setPrivacyMode(nextHidden);
    } catch {
      setError("This browser could not save the balance privacy preference. No change was applied.");
    }
  };

  useEffect(() => {
    localStorage.setItem("exaearn_assets_currency", displayCurrency);
  }, [displayCurrency]);

  useEffect(() => {
    localStorage.setItem("exaearn_assets_hide_small", String(hideSmallBalances));
  }, [hideSmallBalances]);

  const mergedAssets = useMemo(() => mergeAssets(balances, portfolio), [balances, portfolio]);

  const overviewAssets = useMemo(() => buildOverviewAssets(accounts, mergedAssets), [accounts, mergedAssets]);
  const allocationAssets = useMemo(() => {
    const valued = overviewAssets
      .map((asset) => ({ asset, value: decimalValue(asset.totalValue) }))
      .filter((entry) => entry.value?.gt(0));
    const valuedTotal = valued.reduce((total, entry) => total.plus(entry.value), new Decimal(0));
    if (!valuedTotal.gt(0)) return [];
    return valued
      .map(({ asset, value }) => ({ ...asset, allocationPercent: value.mul(100).div(valuedTotal, 8).toDecimalPlaces(2).toFixed(2) }))
      .sort((left, right) => decimalValue(right.totalValue).comparedTo(decimalValue(left.totalValue)));
  }, [overviewAssets]);
  const totals = useMemo(() => ({
    available: hasAccountData ? sumValuedAssets(overviewAssets, "availableValue") : null,
    locked: hasAccountData ? sumValuedAssets(overviewAssets, "lockedValue") : null,
  }), [hasAccountData, overviewAssets]);

  const loadEarnPortfolio = useCallback(async () => {
    setEarnLoading(true);
    setEarnError("");
    try {
      const payload = await request("/api/v1/staking/portfolio", { method: "GET" });
      const rows = payload?.data ?? payload;
      if (!Array.isArray(rows)) throw new Error("Earn balances are unavailable.");
      setEarnPortfolio(rows);
    } catch (loadError) {
      setEarnError(loadError?.message || "Unable to load Earn balances.");
    } finally {
      setEarnLoading(false);
    }
  }, [request]);

  useEffect(() => {
    if (activeTab === "earn") void loadEarnPortfolio();
  }, [activeTab, loadEarnPortfolio]);

  const earnAssets = useMemo(() => earnPortfolio.map((row) => {
    const base = mergedAssets.find((asset) => asset.code === String(row.symbol || "").toUpperCase());
    const metadata = getAssetMetadata({ currency: row.symbol, decimals: base?.decimals, type: base?.type });
    const total = decimalValue(row.active_stake ?? row.principal ?? 0) || new Decimal(0);
    const baseTotal = decimalValue(base?.total);
    const baseValue = decimalValue(base?.totalValue);
    const unitValue = baseTotal?.gt(0) && baseValue ? baseValue.div(baseTotal, 24) : null;
    return {
      ...(base || {}),
      ...metadata,
      total: total.toFixed(),
      available: total.toFixed(),
      locked: "0",
      totalValue: decimalString(unitValue ? total.mul(unitValue) : null),
      availableValue: decimalString(unitValue ? total.mul(unitValue) : null),
      lockedValue: "0",
      balanceNote: `Active stake ${formatAmount(row.active_stake ?? row.principal, metadata.decimals)} · Pending stake ${formatAmount(row.pending_stake, metadata.decimals)} · Pending unstake ${formatAmount(row.pending_unstake, metadata.decimals)}`,
    };
  }), [earnPortfolio, mergedAssets]);

  const categoryAssets = useMemo(() => {
    if (activeTab === "spot" || activeTab === "funding") return buildCategoryAssets(accounts, mergedAssets, activeTab);
    if (activeTab === "earn") return earnAssets;
    return overviewAssets;
  }, [accounts, activeTab, earnAssets, mergedAssets, overviewAssets]);

  const filteredAssets = useMemo(() => {
    let next = [...categoryAssets];

    if (assetFilter === "crypto") next = next.filter((asset) => asset.type !== "fiat");
    if (assetFilter === "fiat") next = next.filter((asset) => asset.type === "fiat");
    if (hideSmallBalances) next = next.filter((asset) => {
      const value = decimalValue(asset.totalValue);
      return !value || value.gte(1);
    });
    if (search.trim()) {
      const needle = search.trim().toLowerCase();
      next = next.filter((asset) => asset.code.toLowerCase().includes(needle) || asset.name.toLowerCase().includes(needle));
    }

    next.sort((left, right) => {
      if (sortBy === "asset") return left.code.localeCompare(right.code);
      if (sortBy === "balance") {
        const leftBalance = decimalValue(left.total) || new Decimal(0);
        const rightBalance = decimalValue(right.total) || new Decimal(0);
        return rightBalance.comparedTo(leftBalance);
      }
      const leftValue = decimalValue(left.totalValue);
      const rightValue = decimalValue(right.totalValue);
      if (!leftValue) return rightValue ? 1 : 0;
      if (!rightValue) return -1;
      return rightValue.comparedTo(leftValue);
    });

    return next;
  }, [assetFilter, categoryAssets, hideSmallBalances, search, sortBy]);

  const selectedAssetRow = useMemo(() => filteredAssets.find((asset) => asset.code === selectedAsset) || categoryAssets.find((asset) => asset.code === selectedAsset) || mergedAssets.find((asset) => asset.code === selectedAsset) || null, [categoryAssets, filteredAssets, mergedAssets, selectedAsset]);

  const handleTransfer = async (payload) => {
    try {
      await request("/api/accounts/transfer", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setShowTransferModal(false);
      await loadAssets("refresh");
    } catch (transferError) {
      setError(transferError?.message || t("assets.unableToCompleteTransfer"));
      throw transferError;
    }
  };

  const portfolioValue = portfolio?.total_value;
  const portfolioCurrency = portfolio?.currency || displayCurrency;
  const todayPnl = portfolio?.day_pnl ?? portfolio?.pnl_24h ?? null;
  const todayPnlPercent = portfolio?.day_pnl_percent ?? portfolio?.pnl_24h_percent ?? null;
  const todayPnlNumber = todayPnl == null ? null : Number(todayPnl);
  const pnlTone = Number.isFinite(todayPnlNumber) ? (todayPnlNumber < 0 ? "negative" : "positive") : "unavailable";
  const listLoading = activeTab === "earn" ? earnLoading : loading;
  const listError = activeTab === "earn" ? earnError : error;

  return (
    <main className="assets-page">
      <div className="assets-page-inner">
        <header className="assets-header">
          <button type="button" onClick={onBack} className="assets-icon-button" aria-label="Back to dashboard"><ArrowLeft size={20} /></button>
          <h1>Wallet</h1>
          <div className="assets-header-actions">
            <button type="button" onClick={onOpenTransactions} className="assets-icon-button" aria-label={t("assets.openTransactionHistory")}><History size={19} /></button>
            <button type="button" onClick={() => setMenuOpen((value) => !value)} className="assets-icon-button" aria-label="More asset options" aria-expanded={menuOpen} aria-haspopup="menu"><MoreHorizontal size={21} /></button>
            {menuOpen ? <div className="assets-overflow-menu" role="menu">
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void loadAssets("refresh"); }}>Refresh balances</button>
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setShowCurrencySelector(true); }}>Display currency</button>
              <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); togglePrivacyMode(); }}>{privacyMode ? "Show balances" : "Hide balances"}</button>
            </div> : null}
          </div>
        </header>

        <section className="assets-portfolio" aria-label="Wallet portfolio balance">
          <div className="assets-portfolio-top">
            <div className="assets-balance-block">
              <div className="assets-balance-label">Total estimated balance <button type="button" className="assets-inline-icon" onClick={togglePrivacyMode} aria-label={privacyMode ? "Show portfolio balance" : "Hide portfolio balance"}>{privacyMode ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
              {loading ? <span className="assets-balance-skeleton" aria-label="Loading portfolio balance" /> : <p className="assets-total-value">{formatDisplayValue(portfolioValue, portfolioCurrency, privacyMode)}</p>}
            </div>
            <button type="button" className="assets-currency-select" onClick={() => setShowCurrencySelector(true)} aria-label={`Change display currency, currently ${portfolioCurrency}`}>{portfolioCurrency}<ChevronDown size={15} /></button>
          </div>
          <div className="assets-pnl"><span>Today's P&amp;L</span><strong className={`assets-pnl-value ${pnlTone}`}>{formatDisplayValue(todayPnl, portfolioCurrency, privacyMode)}</strong>{todayPnlPercent != null && Number.isFinite(Number(todayPnlPercent)) ? <span className={pnlTone}>{Number(todayPnlPercent) > 0 ? "+" : ""}{Number(todayPnlPercent).toFixed(2)}%</span> : null}</div>
        </section>

        <section className="assets-actions" aria-label="Wallet actions">
          <WalletAction icon={Plus} label="Add Funds" tone="primary" onClick={onOpenAddFunds} disabled={!hasAccountData || loading} />
          <WalletAction icon={Send} label="Send" onClick={onOpenSend} disabled={!hasAccountData || loading} />
          <WalletAction icon={Repeat2} label="Swap" onClick={onOpenSwap} disabled={!hasAccountData || loading} />
          <WalletAction icon={ArrowUpFromLine} label="Withdraw" onClick={onOpenWithdraw} disabled={!hasAccountData || loading} />
        </section>

        <section className="assets-balance-summary" aria-label="Wallet balance summary">
          <div><span>Available balance</span><strong>{loading ? "..." : formatDisplayValue(totals.available, portfolioCurrency, privacyMode)}</strong></div>
          <div><span>Frozen / locked</span><strong>{loading ? "..." : formatDisplayValue(totals.locked, portfolioCurrency, privacyMode)}</strong></div>
        </section>

        <section className="assets-allocation" aria-label="Asset allocation">
          <div className="assets-allocation-heading"><h2>Asset allocation</h2><span>Share of priced wallet assets</span></div>
          {loading ? <div className="assets-allocation-empty" role="status">Loading allocation…</div> : allocationAssets.length ? <div className="assets-allocation-grid">{allocationAssets.slice(0, 6).map((asset) => <div className="assets-allocation-row" key={asset.code}><span className="assets-allocation-identity"><AssetAvatar code={asset.code} logoUrl={asset.logoUrl} color={asset.color}/><span><strong>{asset.code}</strong><small>{asset.name}</small></span></span><span className="assets-allocation-track" aria-label={`${asset.allocationPercent}% of priced wallet assets`}><i style={{ width: `${asset.allocationPercent}%` }}/></span><strong className="assets-allocation-percent">{privacyMode ? "•••" : `${asset.allocationPercent}%`}</strong></div>)}</div> : <div className="assets-allocation-empty">Allocation will appear when priced wallet balances are available.</div>}
          {!loading && allocationAssets.length ? <p className="assets-allocation-note">Values use the selected display currency and current portfolio pricing data. Unpriced assets are excluded from this allocation.</p> : null}
        </section>

        <nav className="assets-tabs" aria-label="Wallet categories" role="tablist">
          {[["overview", "Overview"], ["spot", "Spot"], ["funding", "Funding"], ["earn", "Earn"]].map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={activeTab === key} className={activeTab === key ? "is-active" : ""} onClick={() => setActiveTab(key)}>{label}</button>)}
        </nav>

        <section className="assets-list-section" aria-labelledby="assets-list-title">
          <div className="assets-list-heading"><h2 id="assets-list-title">My assets{refreshing ? <span className="assets-refresh-status" role="status"> · Refreshing</span> : null}</h2><div className="assets-list-tools">
            <button type="button" className="assets-icon-button" aria-label={searchOpen ? "Close asset search" : "Search assets"} aria-expanded={searchOpen} onClick={() => { setSearchOpen((value) => !value); setSearch(""); }}><Search size={18} /></button>
            <button type="button" className={`assets-icon-button ${showFilters ? "is-selected" : ""}`} aria-label="Filter and sort assets" aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}><Filter size={18} /></button>
          </div></div>
          {searchOpen ? <label className="assets-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Search assets</span><input autoFocus type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search assets" /><button type="button" className="assets-inline-icon" aria-label="Clear search" onClick={() => setSearch("")}><X size={16} /></button></label> : null}
          <label className="assets-hide-small"><input type="checkbox" checked={hideSmallBalances} onChange={(event) => setHideSmallBalances(event.target.checked)} /><span>Hide small balances</span><small>Under 1 {portfolioCurrency}</small></label>
          {showFilters ? <div className="assets-filter-panel">
            <div className="assets-filter-chips">{ASSET_FILTERS.map((filter) => <button key={filter} type="button" className={assetFilter === filter ? "is-active" : ""} onClick={() => setAssetFilter(filter)}>{filter === "all" ? "All assets" : filter === "crypto" ? "Crypto" : "Fiat"}</button>)}</div>
            <label className="assets-sort">Sort<select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>{SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          </div> : null}
          {listError ? <div className="assets-alert" role="alert"><span>{listError}</span><button type="button" onClick={() => activeTab === "earn" ? void loadEarnPortfolio() : void loadAssets("refresh")}>{t("assets.retry")}</button></div> : null}
          {listError ? null : listLoading ? <div className="assets-loading" aria-label="Loading assets">{Array.from({ length: 4 }).map((_, index) => <div key={index} />)}</div> : filteredAssets.length ? <div className="assets-rows">
            {filteredAssets.map((asset) => <button key={`${activeTab}-${asset.code}`} type="button" onClick={() => setSelectedAsset(asset.code)} className="assets-row" aria-label={`View ${asset.name} wallet details`}>
              <span className="assets-row-identity"><AssetAvatar code={asset.code} logoUrl={asset.logoUrl} color={asset.color} /><span className="assets-row-name"><strong>{asset.code}</strong><small>{asset.name}</small></span></span>
              <span className="assets-row-values"><strong>{privacyMode ? `\u2022\u2022\u2022\u2022 ${asset.code}` : `${formatAmount(asset.total, asset.decimals || 8)} ${asset.code}`}</strong><small>{privacyMode ? "\u2022\u2022\u2022\u2022" : asset.balanceNote || `${activeTab === "earn" ? "Active stake" : "Available"} ${formatAmount(asset.available, asset.decimals || 8)} ${asset.code}`}</small><em>{formatDisplayValue(asset.totalValue, portfolioCurrency, privacyMode)}</em></span>
            </button>)}
          </div> : <EmptyState title={t("assets.noAssetsFound")} body={t("assets.noAssetsBody")} />}
        </section>
      </div>

      {showCurrencySelector ? <Sheet title={t("assets.displayCurrency")} onClose={() => setShowCurrencySelector(false)}><div className="assets-currency-options">{DISPLAY_CURRENCIES.map((currency) => <button key={currency} type="button" onClick={() => { setDisplayCurrency(currency); setShowCurrencySelector(false); }} className={displayCurrency === currency ? "is-active" : ""}><span>{currency}</span>{displayCurrency === currency ? <span>{t("assets.selected")}</span> : null}</button>)}</div></Sheet> : null}

      {selectedAssetRow ? <Sheet title={selectedAssetRow.code} onClose={() => setSelectedAsset(null)}><div className="assets-detail">
        <div className="assets-detail-identity"><AssetAvatar code={selectedAssetRow.code} logoUrl={selectedAssetRow.logoUrl} color={selectedAssetRow.color} /><div><strong>{selectedAssetRow.name}</strong><small>{selectedAssetRow.code}</small></div></div>
        <dl><DetailRow label={t("assets.total")} value={privacyMode ? `\u2022\u2022\u2022\u2022 ${selectedAssetRow.code}` : `${formatAmount(selectedAssetRow.total, selectedAssetRow.decimals || 8)} ${selectedAssetRow.code}`} /><DetailRow label={t("assets.available")} value={privacyMode ? `\u2022\u2022\u2022\u2022 ${selectedAssetRow.code}` : `${formatAmount(selectedAssetRow.available, selectedAssetRow.decimals || 8)} ${selectedAssetRow.code}`} /><DetailRow label={t("assets.inUse")} value={privacyMode ? `\u2022\u2022\u2022\u2022 ${selectedAssetRow.code}` : `${formatAmount(selectedAssetRow.locked, selectedAssetRow.decimals || 8)} ${selectedAssetRow.code}`} /><DetailRow label={t("assets.value")} value={formatDisplayValue(selectedAssetRow.totalValue, portfolioCurrency, privacyMode)} /></dl>
        <div className="assets-detail-actions"><ActionPill label={t("assets.deposit")} onClick={onOpenAddFunds} disabled={!hasAccountData || loading} /><ActionPill label={t("assets.send")} onClick={() => onOpenSend?.(selectedAssetRow.code)} disabled={!hasAccountData || loading} /><ActionPill label={t("assets.withdraw")} onClick={onOpenWithdraw} disabled={!hasAccountData || loading} /><ActionPill label={t("assets.convert")} onClick={onOpenSwap} disabled={!hasAccountData || loading} /><ActionPill label={t("assets.transfer")} onClick={() => setShowTransferModal(true)} disabled={!hasAccountData || loading} />{onOpenTrade ? <ActionPill label={t("assets.trade")} onClick={onOpenTrade} disabled={!hasAccountData || loading} /> : null}</div>
      </div></Sheet> : null}

      <TransferModal isOpen={showTransferModal} onClose={() => setShowTransferModal(false)} onTransfer={handleTransfer} assets={Array.from(new Set([...mergedAssets.map((asset) => asset.code), ...accounts.flatMap((account) => (account.assets || []).map((item) => item.asset))])).filter(Boolean).sort()} balances={accounts} hideBalances={privacyMode} />
    </main>
  );
}

function WalletAction({ icon: Icon, label, onClick, tone = "neutral", disabled = false }) {
  return <button type="button" onClick={onClick} disabled={disabled} className={`assets-action ${tone === "primary" ? "is-primary" : ""}`}><span><Icon size={20} strokeWidth={1.8} /></span><strong>{label}</strong></button>;
}

function AssetAvatar({ code, logoUrl, color = "#596579" }) {
  const initials = String(code || "?").slice(0, 2);
  return <span className="assets-avatar" style={{ "--asset-color": color }} aria-hidden="true"><b>{initials}</b>{logoUrl ? <img src={logoUrl} alt="" loading="lazy" onError={(event) => { event.currentTarget.remove(); }} /> : null}</span>;
}

function EmptyState({ title, body }) {
  return (
    <div className="px-4 py-10 text-center">
      <CircleAlert className="mx-auto h-8 w-8 text-slate-500" />
      <p className="mt-3 text-sm font-semibold text-white">{title}</p>
      <p className="mt-1 text-sm text-slate-500">{body}</p>
    </div>
  );
}

function Sheet({ title, children, onClose }) {
  const titleId = useId();
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm lg:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="max-h-[92vh] w-full overflow-hidden rounded-t-[28px] border border-[var(--exa-border)] bg-[var(--exa-surface-elevated)] shadow-[var(--exa-shadow-md)] lg:max-w-xl lg:rounded-[28px]" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="flex items-center justify-between border-b border-white/8 px-4 py-4">
          <h2 id={titleId} className="text-base font-semibold text-[var(--exa-text-primary)]">{title}</h2>
          <button type="button" autoFocus onClick={onClose} aria-label="Close dialog" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-300">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-4 py-4">{children}</div>
      </div>
    </div>
  );
}

function DetailRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[var(--exa-text-muted)]">{label}</span>
      <span className="text-right font-medium text-white">{value}</span>
    </div>
  );
}

function ActionPill({ label, onClick, disabled = false }) {
  return <button type="button" onClick={onClick} disabled={disabled} className="assets-detail-action">{label}</button>;
}

export default Assets;

