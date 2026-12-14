import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Check,
  ChevronDown,
  Clock3,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import "./styles/public-p2p.css";

type Asset = { symbol: string; name: string; icon_url?: string | null };
type PaymentMethod = { method_type: string; display_name?: string | null; logo_url?: string | null; currencies?: string[] };
type Meta = {
  assets: Asset[];
  fiat_currencies: string[];
  payment_method_registry: PaymentMethod[];
  payment_methods: { method_type: string; fiat_currency: string }[];
};
type Merchant = {
  name: string;
  verified_merchant: boolean;
  completed_trades?: number | null;
  completion_rate?: number | null;
  avg_rating?: number | null;
};
type Ad = {
  id: number;
  ad_uuid: string;
  type: "buy" | "sell";
  asset: string;
  fiat_currency: string;
  price: string;
  min_limit: string;
  max_limit: string;
  available_amount: string;
  payment_methods: string[];
  payment_time_limit_minutes: number;
  terms_of_trade?: string | null;
  merchant: Merchant;
};

type PublicP2PPageProps = { apiBaseUrl: string; appUrl: (path: string) => string };

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? value as Record<string, unknown> : {};
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseMeta(value: unknown): Meta {
  const root = asRecord(asRecord(value).data);
  const assets = Array.isArray(root.assets) ? root.assets.map((item) => {
    const row = asRecord(item);
    return {
      symbol: asString(row.symbol).toUpperCase(),
      name: asString(row.name, asString(row.symbol)),
      icon_url: typeof row.icon_url === "string" ? row.icon_url : null,
    };
  }).filter((asset) => asset.symbol) : [];
  const registry = Array.isArray(root.payment_method_registry) ? root.payment_method_registry.map((item) => {
    const row = asRecord(item);
    return {
      method_type: asString(row.method_type),
      display_name: typeof row.display_name === "string" ? row.display_name : null,
      logo_url: typeof row.logo_url === "string" ? row.logo_url : null,
      currencies: Array.isArray(row.currencies) ? row.currencies.filter((currency): currency is string => typeof currency === "string") : [],
    };
  }).filter((method) => method.method_type) : [];

  return {
    assets,
    fiat_currencies: Array.isArray(root.fiat_currencies)
      ? root.fiat_currencies.filter((currency): currency is string => typeof currency === "string").map((currency) => currency.toUpperCase())
      : [],
    payment_method_registry: registry,
    payment_methods: Array.isArray(root.payment_methods) ? root.payment_methods.flatMap((item) => {
      const row = asRecord(item);
      return typeof row.method_type === "string" && typeof row.fiat_currency === "string"
        ? [{ method_type: row.method_type, fiat_currency: row.fiat_currency.toUpperCase() }]
        : [];
    }) : [],
  };
}

function parseAds(value: unknown): Ad[] {
  const outer = asRecord(asRecord(value).data);
  const rows = Array.isArray(outer.data) ? outer.data : Array.isArray(outer) ? outer : [];
  return rows.flatMap((item) => {
    const row = asRecord(item);
    const merchant = asRecord(row.merchant);
    const type = row.type === "buy" || row.type === "sell" ? row.type : null;
    if (!type || typeof row.id !== "number" || typeof row.asset !== "string" || typeof row.fiat_currency !== "string") return [];
    return [{
      id: row.id,
      ad_uuid: asString(row.ad_uuid),
      type,
      asset: row.asset,
      fiat_currency: row.fiat_currency,
      price: asString(row.price),
      min_limit: asString(row.min_limit),
      max_limit: asString(row.max_limit),
      available_amount: asString(row.available_amount),
      payment_methods: Array.isArray(row.payment_methods)
        ? row.payment_methods.filter((method): method is string => typeof method === "string")
        : [],
      payment_time_limit_minutes: asNumber(row.payment_time_limit_minutes) ?? 0,
      terms_of_trade: typeof row.terms_of_trade === "string" ? row.terms_of_trade : null,
      merchant: {
        name: asString(merchant.name, "P2P Advertiser"),
        verified_merchant: merchant.verified_merchant === true,
        completed_trades: asNumber(merchant.completed_trades),
        completion_rate: asNumber(merchant.completion_rate),
        avg_rating: asNumber(merchant.avg_rating),
      },
    }];
  });
}

function displayCurrency(value: number | string, currency: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "--";
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${currency} ${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  }
}

function displayCrypto(value: number | string, symbol: string): string {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `${amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${symbol}`
    : `-- ${symbol}`;
}

function flagForCurrency(currency: string): string {
  const flags: Record<string, string> = {
    NGN: "🇳🇬", GHS: "🇬🇭", KES: "🇰🇪", ZAR: "🇿🇦", USD: "🇺🇸",
    GBP: "🇬🇧", EUR: "🇪🇺", CAD: "🇨🇦", AUD: "🇦🇺", UGX: "🇺🇬",
  };
  return flags[currency] || "🌐";
}

export default function PublicP2PPage({ apiBaseUrl, appUrl }: PublicP2PPageProps) {
  const [meta, setMeta] = useState<Meta>({ assets: [], fiat_currencies: [], payment_method_registry: [], payment_methods: [] });
  const [metaError, setMetaError] = useState("");
  const [metaLoading, setMetaLoading] = useState(true);
  const [ads, setAds] = useState<Ad[]>([]);
  const [adsLoading, setAdsLoading] = useState(false);
  const [adsError, setAdsError] = useState("");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [asset, setAsset] = useState("");
  const [fiat, setFiat] = useState("");
  const [fiatPickerOpen, setFiatPickerOpen] = useState(false);
  const [fiatSearch, setFiatSearch] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [amount, setAmount] = useState("");
  const [search, setSearch] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [availableOnly, setAvailableOnly] = useState(true);
  const [minimumCompletion, setMinimumCompletion] = useState("");
  const [sort, setSort] = useState<"price" | "completion">("price");
  const [selectedAd, setSelectedAd] = useState<Ad | null>(null);
  const [profileAd, setProfileAd] = useState<Ad | null>(null);
  const [expressSide, setExpressSide] = useState<"buy" | "sell">("buy");
  const [expressAmount, setExpressAmount] = useState("");
  const [expressAsset, setExpressAsset] = useState("");

  const base = apiBaseUrl.replace(/\/+$/, "");
  const loginUrl = appUrl("/login?returnTo=%2Fp2p");

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      setMetaLoading(true);
      setMetaError("");
      try {
        const response = await fetch(`${base}/api/v1/public/p2p/meta`, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("P2P marketplace settings are temporarily unavailable.");
        const nextMeta = parseMeta(await response.json());
        setMeta(nextMeta);
        setAsset((current) => current || nextMeta.assets.find((item) => item.symbol === "USDT")?.symbol || nextMeta.assets[0]?.symbol || "");
        setExpressAsset((current) => current || nextMeta.assets.find((item) => item.symbol === "USDT")?.symbol || nextMeta.assets[0]?.symbol || "");
        setFiat((current) => current || nextMeta.fiat_currencies.find((currency) => currency === "NGN") || nextMeta.fiat_currencies[0] || "");
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setMetaError(error instanceof Error ? error.message : "P2P marketplace settings are temporarily unavailable.");
        }
      } finally {
        if (!controller.signal.aborted) setMetaLoading(false);
      }
    })();
    return () => controller.abort();
  }, [base]);

  useEffect(() => {
    if (!asset || !fiat) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      type: side === "buy" ? "sell" : "buy",
      asset,
      fiat_currency: fiat,
      per_page: "100",
    });
    if (paymentMethod) params.set("payment_method", paymentMethod);
    void (async () => {
      setAdsLoading(true);
      setAdsError("");
      try {
        const response = await fetch(`${base}/api/v1/public/p2p/ads?${params.toString()}`, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Marketplace advertisements are temporarily unavailable.");
        setAds(parseAds(await response.json()));
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setAds([]);
          setAdsError(error instanceof Error ? error.message : "Marketplace advertisements are temporarily unavailable.");
        }
      } finally {
        if (!controller.signal.aborted) setAdsLoading(false);
      }
    })();
    return () => controller.abort();
  }, [asset, base, fiat, paymentMethod, side]);

  useEffect(() => {
    if (!selectedAd && !profileAd) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedAd(null);
        setProfileAd(null);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [profileAd, selectedAd]);

  const methodsForFiat = useMemo(() => {
    const validTypes = new Set(meta.payment_methods.filter((method) => method.fiat_currency === fiat).map((method) => method.method_type));
    return meta.payment_method_registry.filter((method) => validTypes.has(method.method_type));
  }, [fiat, meta]);
  const methodNames = useMemo(
    () => new Map(meta.payment_method_registry.map((method) => [method.method_type, method.display_name || method.method_type])),
    [meta.payment_method_registry],
  );
  const amountValue = amount.trim() === "" ? null : Number(amount);
  const amountInvalid = amountValue !== null && (!Number.isFinite(amountValue) || amountValue <= 0);

  const visibleAds = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    const minimum = minimumCompletion.trim() ? Number(minimumCompletion) : null;
    const rows = ads.filter((ad) => {
      const available = Number(ad.available_amount);
      const min = Number(ad.min_limit);
      const max = Number(ad.max_limit);
      if (availableOnly && (!Number.isFinite(available) || available <= 0)) return false;
      if (verifiedOnly && !ad.merchant.verified_merchant) return false;
      if (term && !ad.merchant.name.toLocaleLowerCase().includes(term)) return false;
      if (minimum !== null && (!Number.isFinite(minimum) || (ad.merchant.completion_rate ?? 0) < minimum)) return false;
      if (amountValue !== null && !amountInvalid && (amountValue < min || amountValue > max)) return false;
      return true;
    });
    return rows.sort((a, b) => {
      if (sort === "completion") return (b.merchant.completion_rate ?? -1) - (a.merchant.completion_rate ?? -1);
      const delta = Number(a.price) - Number(b.price);
      return side === "buy" ? delta : -delta;
    });
  }, [ads, amountInvalid, amountValue, availableOnly, minimumCompletion, search, side, sort, verifiedOnly]);

  const expressOffer = useMemo(() => {
    const expectedType = expressSide === "buy" ? "sell" : "buy";
    const sideAds = ads.filter((ad) => ad.asset === expressAsset && ad.type === expectedType && Number(ad.available_amount) > 0);
    if (!sideAds.length) return null;
    return sideAds.reduce((best, candidate) => {
      const current = Number(best.price);
      const next = Number(candidate.price);
      return expressSide === "buy" ? (next < current ? candidate : best) : (next > current ? candidate : best);
    });
  }, [ads, expressAsset, expressSide]);
  const expressNumber = expressAmount.trim() ? Number(expressAmount) : null;
  const expressFiatAmount = expressOffer && expressNumber !== null && Number.isFinite(expressNumber)
    ? expressSide === "buy" ? expressNumber : expressNumber * Number(expressOffer.price)
    : null;
  const expressAmountValid = Boolean(
    expressOffer && expressNumber !== null && Number.isFinite(expressNumber) && expressNumber > 0
    && expressFiatAmount !== null
    && expressFiatAmount >= Number(expressOffer.min_limit)
    && expressFiatAmount <= Number(expressOffer.max_limit)
    && (expressSide === "buy" || expressNumber <= Number(expressOffer.available_amount)),
  );
  const expressResult = expressOffer && expressAmountValid && expressNumber !== null
    ? expressSide === "buy" ? expressNumber / Number(expressOffer.price) : expressFiatAmount
    : null;
  const expressResultLabel = expressSide === "buy" ? "Estimated crypto" : "Estimated fiat";

  const refreshAds = () => {
    if (!asset || !fiat) return;
    const params = new URLSearchParams({
      type: side === "buy" ? "sell" : "buy",
      asset,
      fiat_currency: fiat,
      per_page: "100",
      refresh: String(Date.now()),
    });
    if (paymentMethod) params.set("payment_method", paymentMethod);
    setAdsLoading(true);
    setAdsError("");
    void fetch(`${base}/api/v1/public/p2p/ads?${params.toString()}`, { headers: { Accept: "application/json" } })
      .then(async (response) => {
        if (!response.ok) throw new Error("Marketplace advertisements are temporarily unavailable.");
        setAds(parseAds(await response.json()));
      })
      .catch((error: unknown) => {
        setAds([]);
        setAdsError(error instanceof Error ? error.message : "Marketplace advertisements are temporarily unavailable.");
      })
      .finally(() => setAdsLoading(false));
  };

  const selectedPrice = selectedAd ? Number(selectedAd.price) : NaN;
  const [orderInput, setOrderInput] = useState("");
  const orderInputValue = Number(orderInput);
  const orderFiatValue = Number.isFinite(orderInputValue) && selectedPrice > 0
    ? side === "buy" ? orderInputValue : orderInputValue * selectedPrice
    : NaN;
  const orderCryptoValue = Number.isFinite(orderInputValue) && selectedPrice > 0
    ? side === "buy" ? orderInputValue / selectedPrice : orderInputValue
    : null;
  const selectedAmountValid = Boolean(
    selectedAd && Number.isFinite(orderInputValue) && orderInputValue > 0
    && orderFiatValue >= Number(selectedAd.min_limit) && orderFiatValue <= Number(selectedAd.max_limit)
    && (side === "buy" || orderInputValue <= Number(selectedAd.available_amount)),
  );

  return (
    <main className="public-p2p">
      <nav className="p2p-product-nav" aria-label="P2P products">
        <a href="#express">Express</a>
        <a className="active" href="#marketplace" aria-current="page">P2P</a>
        <a className="unavailable" href="#block-trade" aria-disabled="true" title="Block Trade is not available on the public marketplace">Block Trade <small>Unavailable</small></a>
        <a href={loginUrl}>Become a Merchant</a>
        <a href="#guide">P2P Guide</a>
      </nav>

      <section className="p2p-hero">
        <div className="p2p-hero-copy">
          <span className="p2p-kicker">EXAEARN PEER-TO-PEER MARKETPLACE</span>
          <h1>Buy and Sell Crypto With Ease</h1>
          <p>Trade supported cryptocurrencies directly with eligible merchants using available local payment methods through ExaEarn P2P.</p>
          <div className="p2p-hero-actions">
            <a className="p2p-button gold" href={loginUrl}>Become a Merchant <ArrowRight size={16} /></a>
            <a className="p2p-button subtle" href="#guide">How P2P Works</a>
          </div>
        </div>
        <div className="p2p-hero-visual" aria-hidden="true">
          <div className="p2p-person person-left"><UserRound size={23} /></div>
          <div className="p2p-exchange"><span>CRYPTO</span><ArrowDownUp size={20} /><span>FIAT</span></div>
          <div className="p2p-person person-right"><UserRound size={23} /></div>
          <div className="p2p-protected"><ShieldCheck size={15} /> Protected transaction</div>
        </div>
      </section>

      <section className="p2p-market" id="marketplace">
        <div className="p2p-market-top">
          <div className="p2p-side-tabs" role="tablist" aria-label="Trade direction">
            <button type="button" className={side === "buy" ? "selected" : ""} onClick={() => setSide("buy")} role="tab" aria-selected={side === "buy"}>Buy</button>
            <button type="button" className={side === "sell" ? "selected" : ""} onClick={() => setSide("sell")} role="tab" aria-selected={side === "sell"}>Sell</button>
          </div>
          <div className="p2p-assets" aria-label="Supported P2P assets">
            {meta.assets.map((item) => (
              <button type="button" key={item.symbol} className={asset === item.symbol ? "selected" : ""} onClick={() => setAsset(item.symbol)}>
                {item.icon_url ? <img src={item.icon_url} alt="" /> : <span className="p2p-token-mark">{item.symbol.slice(0, 1)}</span>}
                {item.symbol}
              </button>
            ))}
            {!metaLoading && meta.assets.length === 0 ? <span className="p2p-muted">No P2P assets currently configured</span> : null}
          </div>
        </div>

        <div className="p2p-filterbar">
          <label className="p2p-filter-input">
            <span>Amount</span>
            <input aria-label="Filter by transaction amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Any amount" />
            <b>{fiat || "Fiat"}</b>
          </label>
          <div className="p2p-filter-select p2p-fiat-picker">
            <span>Fiat currency</span>
            <button type="button" className="p2p-fiat-current" onClick={() => setFiatPickerOpen((open) => !open)} aria-expanded={fiatPickerOpen}>
              {flagForCurrency(fiat)} {fiat || "Select currency"} <ChevronDown size={14} />
            </button>
            {fiatPickerOpen ? (
              <div className="p2p-fiat-menu">
                <input autoFocus value={fiatSearch} onChange={(event) => setFiatSearch(event.target.value)} placeholder="Search currency" aria-label="Search fiat currencies" />
                <div>
                  {meta.fiat_currencies.filter((currency) => currency.includes(fiatSearch.trim().toUpperCase())).map((currency) => (
                    <button type="button" key={currency} onClick={() => { setFiat(currency); setPaymentMethod(""); setFiatSearch(""); setFiatPickerOpen(false); }}>
                      {flagForCurrency(currency)} {currency}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <label className="p2p-filter-select">
            <span>Payment method</span>
            <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
              <option value="">All methods</option>
              {methodsForFiat.map((method) => <option key={method.method_type} value={method.method_type}>{method.display_name || method.method_type}</option>)}
            </select>
            <ChevronDown size={14} />
          </label>
          <label className="p2p-filter-select p2p-sort">
            <span>Sort by</span>
            <select value={sort} onChange={(event) => setSort(event.target.value as "price" | "completion")}>
              <option value="price">Price</option>
              <option value="completion">Completion rate</option>
            </select>
            <ChevronDown size={14} />
          </label>
          <button className="p2p-refresh" type="button" onClick={refreshAds} disabled={adsLoading || metaLoading} aria-label="Refresh offers">
            <RefreshCw size={15} className={adsLoading ? "spinning" : ""} /> Refresh
          </button>
          <button className="p2p-filter-toggle" type="button" onClick={() => setAvailableOnly((value) => !value)} aria-pressed={availableOnly}>
            <Check size={14} /> Available offers
          </button>
        </div>
        {amountInvalid ? <p className="p2p-validation">Enter a valid amount greater than zero.</p> : null}

        <div className="p2p-extra-filters">
          <label className="p2p-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search advertiser" aria-label="Search advertiser" /></label>
          <label className="p2p-check"><input type="checkbox" checked={verifiedOnly} onChange={(event) => setVerifiedOnly(event.target.checked)} /> Verified merchants</label>
          <label className="p2p-min-completion">Minimum completion <input type="number" min="0" max="100" value={minimumCompletion} onChange={(event) => setMinimumCompletion(event.target.value)} placeholder="Any" />%</label>
          <span className="p2p-results-count">{visibleAds.length} offer{visibleAds.length === 1 ? "" : "s"}</span>
        </div>

        <div className="p2p-table-wrap">
          <table className="p2p-table">
            <thead><tr><th>Advertisers</th><th>Price</th><th>Available / Limits</th><th>Payment Methods</th><th aria-label="Trade action" /></tr></thead>
            <tbody>
              {metaError ? <tr><td colSpan={5}><div className="p2p-state error">{metaError}</div></td></tr> : null}
              {adsError ? <tr><td colSpan={5}><div className="p2p-state error">{adsError} <button type="button" onClick={refreshAds}>Try again</button></div></td></tr> : null}
              {adsLoading ? Array.from({ length: 4 }, (_, index) => <tr className="p2p-skeleton-row" key={`skeleton-${index}`}><td><i /><i /><i /></td><td><i /><i /></td><td><i /><i /><i /></td><td><i /><i /></td><td><i /></td></tr>) : null}
              {!metaError && !adsError && !adsLoading && !metaLoading && visibleAds.length === 0 ? (
                <tr><td colSpan={5}><div className="p2p-state empty"><Banknote size={22} /><strong>{ads.length ? "No offers match these filters" : "No available offers right now"}</strong><span>Try another currency, asset or payment method, or refresh to check current marketplace availability.</span><button type="button" onClick={() => { setAmount(""); setPaymentMethod(""); setSearch(""); setVerifiedOnly(false); setMinimumCompletion(""); }}>Adjust filters</button></div></td></tr>
              ) : null}
              {!adsLoading && !adsError && visibleAds.map((ad) => (
                <tr key={ad.ad_uuid || ad.id}>
                  <td>
                    <button className="p2p-advertiser" type="button" onClick={() => setProfileAd(ad)}>
                      <span className="p2p-avatar">{ad.merchant.name.slice(0, 1).toUpperCase()}</span>
                      <span className="p2p-advertiser-info">
                        <strong>{ad.merchant.name}{ad.merchant.verified_merchant ? <BadgeCheck size={15} aria-label="Verified merchant" /> : null}</strong>
                        <small>{ad.merchant.completed_trades ?? "—"} completed · {ad.merchant.completion_rate === null || ad.merchant.completion_rate === undefined ? "—" : `${ad.merchant.completion_rate}%`} completion</small>
                      </span>
                    </button>
                  </td>
                  <td><strong className="p2p-price">{displayCurrency(ad.price, ad.fiat_currency)}</strong><small>per {ad.asset}</small></td>
                  <td><strong>{displayCrypto(ad.available_amount, ad.asset)}</strong><small>{displayCurrency(ad.min_limit, ad.fiat_currency)} – {displayCurrency(ad.max_limit, ad.fiat_currency)}</small></td>
                  <td><div className="p2p-methods">{ad.payment_methods.length ? ad.payment_methods.map((method) => <span key={method}>{methodNames.get(method) || method}</span>) : <span>Unavailable</span>}</div></td>
                  <td><button className="p2p-trade-button" type="button" disabled={!ad.payment_methods.length || Number(ad.available_amount) <= 0} onClick={() => { setOrderInput(""); setSelectedAd(ad); }}>{side === "buy" ? `Buy ${ad.asset}` : `Sell ${ad.asset}`}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="p2p-unavailable-note" id="block-trade">
          <span><SlidersHorizontal size={15} /> Block Trade</span>
          <p>Institutional block trading is not available on the public marketplace. This product will appear here when eligible offers and merchant operations are enabled.</p>
        </div>
        <p className="p2p-market-note"><ShieldCheck size={14} /> Payment account details are shared only within an authenticated order. Never pay outside the ExaEarn order flow.</p>
      </section>

      <section className="p2p-express" id="express">
        <div className="p2p-express-copy">
          <span className="p2p-kicker">EXPRESS PREVIEW</span>
          <h2>Looking for a Simpler Way to Trade?</h2>
          <p>ExaEarn Express matching depends on eligible merchant liquidity and platform capabilities. This preview uses current public ads for an indicative estimate only; it is not an executable quote.</p>
        </div>
        <div className="p2p-express-card">
          <div className="p2p-express-tabs">
            <button className={expressSide === "buy" ? "selected" : ""} type="button" onClick={() => { setExpressSide("buy"); setSide("buy"); }}>Buy</button>
            <button className={expressSide === "sell" ? "selected" : ""} type="button" onClick={() => { setExpressSide("sell"); setSide("sell"); }}>Sell</button>
          </div>
          <div className="p2p-express-form">
            <label>{expressSide === "buy" ? `Fiat amount (${fiat || "—"})` : `Crypto amount (${expressAsset || "—"})`}<input inputMode="decimal" value={expressAmount} onChange={(event) => setExpressAmount(event.target.value)} placeholder="Enter amount" /></label>
            <label>Asset<select value={expressAsset} onChange={(event) => { setExpressAsset(event.target.value); setAsset(event.target.value); }}>{meta.assets.map((item) => <option key={item.symbol} value={item.symbol}>{item.symbol}</option>)}</select></label>
            <label>Payment method<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}><option value="">All supported methods</option>{methodsForFiat.map((method) => <option key={method.method_type} value={method.method_type}>{method.display_name || method.method_type}</option>)}</select></label>
          </div>
          <div className="p2p-express-estimate"><span>{expressResultLabel}</span><strong>{expressResult === null ? "—" : expressSide === "buy" ? displayCrypto(expressResult, expressAsset) : displayCurrency(expressResult, fiat)}</strong><small>{expressOffer ? expressAmount && !expressAmountValid ? "The amount is outside this advertiser’s transaction limits or available balance." : `Based on a current ${expressOffer.asset}/${expressOffer.fiat_currency} advertiser price; fees may apply.` : "No matching live advertisement is available for an estimate."}</small></div>
          <a className="p2p-button gold" href={loginUrl}>Sign In to Trade <ArrowRight size={16} /></a>
        </div>
      </section>

      <section className="p2p-merchant" id="merchant">
        <div>
          <span className="p2p-kicker">EXAEARN P2P MERCHANTS</span>
          <h2>Grow Your Business With ExaEarn P2P</h2>
          <p>Join the ExaEarn merchant ecosystem and explore opportunities to provide cryptocurrency liquidity through eligible peer-to-peer trading services.</p>
          <a className="p2p-button gold" href={loginUrl}>Become a Merchant <ArrowRight size={16} /></a>
        </div>
        <ul>
          {["Advertisement management", "Custom trading prices", "Supported local payment methods", "Order management", "Merchant performance analytics", "Transaction history", "Dispute management", "Eligibility-based merchant services"].map((item) => <li key={item}><Check size={16} />{item}</li>)}
        </ul>
      </section>

      <section className="p2p-guide" id="guide">
        <span className="p2p-kicker">P2P GUIDE</span>
        <h2>Trade through a protected order flow</h2>
        <div className="p2p-guide-steps">
          <article><span>01</span><strong>Choose an offer</strong><p>Review the merchant, advertised price, limits and supported payment methods.</p></article>
          <article><span>02</span><strong>Sign in to continue</strong><p>Orders, payment details and escrow are available only in an authenticated account.</p></article>
          <article><span>03</span><strong>Complete the order</strong><p>Follow the in-product payment timer and order instructions. Use the dispute flow if needed.</p></article>
        </div>
        <p className="p2p-disclaimer">Displayed offers and payment methods reflect current marketplace availability and may change. Indicative amounts exclude any fees unless shown in the authenticated order preview.</p>
      </section>

      {selectedAd ? (
        <div className="p2p-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedAd(null); }}>
          <section className="p2p-modal" role="dialog" aria-modal="true" aria-labelledby="p2p-order-title">
            <button className="p2p-modal-close" type="button" onClick={() => setSelectedAd(null)} aria-label="Close"><X size={19} /></button>
            <span className="p2p-kicker">ADVERTISEMENT DETAILS</span>
            <h2 id="p2p-order-title">{side === "buy" ? "Buy" : "Sell"} {selectedAd.asset}</h2>
            <button className="p2p-modal-merchant" type="button" onClick={() => { setProfileAd(selectedAd); setSelectedAd(null); }}>
              <span className="p2p-avatar">{selectedAd.merchant.name.slice(0, 1).toUpperCase()}</span><strong>{selectedAd.merchant.name}</strong>
              {selectedAd.merchant.verified_merchant ? <BadgeCheck size={16} aria-label="Verified merchant" /> : null}
            </button>
            <dl className="p2p-detail-grid">
              <div><dt>Advertised price</dt><dd>{displayCurrency(selectedAd.price, selectedAd.fiat_currency)} / {selectedAd.asset}</dd></div>
              <div><dt>Available</dt><dd>{displayCrypto(selectedAd.available_amount, selectedAd.asset)}</dd></div>
              <div><dt>Limits</dt><dd>{displayCurrency(selectedAd.min_limit, selectedAd.fiat_currency)} – {displayCurrency(selectedAd.max_limit, selectedAd.fiat_currency)}</dd></div>
              <div><dt>Payment time</dt><dd><Clock3 size={14} /> {selectedAd.payment_time_limit_minutes} minutes</dd></div>
              <div><dt>Completion rate</dt><dd>{selectedAd.merchant.completion_rate === null || selectedAd.merchant.completion_rate === undefined ? "Not published" : `${selectedAd.merchant.completion_rate}%`}</dd></div>
              <div><dt>Trading fees</dt><dd>Shown before confirmation</dd></div>
            </dl>
            <div className="p2p-modal-methods"><span>Accepted payment methods</span><div>{selectedAd.payment_methods.map((method) => <b key={method}>{methodNames.get(method) || method}</b>)}</div></div>
            <p className="p2p-terms">{selectedAd.terms_of_trade || "No additional merchant terms have been published."}</p>
            <label className="p2p-order-input">{side === "buy" ? `I want to pay (${selectedAd.fiat_currency})` : `I want to sell (${selectedAd.asset})`}
              <input inputMode="decimal" value={orderInput} onChange={(event) => setOrderInput(event.target.value)} placeholder="Enter amount" />
            </label>
            <div className="p2p-receive-estimate"><span>I will receive</span><strong>{orderCryptoValue === null ? "—" : side === "buy" ? displayCrypto(orderCryptoValue, selectedAd.asset) : displayCurrency(orderFiatValue, selectedAd.fiat_currency)}</strong></div>
            {orderInput && !selectedAmountValid ? <p className="p2p-validation">Enter a valid amount within this advertisement&apos;s limits and available balance.</p> : null}
            <p className="p2p-modal-disclosure">This is an indicative calculation using the advertised price. No inventory is reserved and no order or escrow is created until you sign in and continue through ExaEarn.</p>
            {selectedAmountValid
              ? <a className="p2p-button gold full" href={loginUrl}>Sign In to {side === "buy" ? "Buy" : "Sell"} {selectedAd.asset} <ArrowRight size={16} /></a>
              : <button className="p2p-button gold full" type="button" disabled>Enter an amount within the offer limits</button>}
          </section>
        </div>
      ) : null}

      {profileAd ? (
        <div className="p2p-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setProfileAd(null); }}>
          <section className="p2p-modal p2p-profile-modal" role="dialog" aria-modal="true" aria-labelledby="p2p-profile-title">
            <button className="p2p-modal-close" type="button" onClick={() => setProfileAd(null)} aria-label="Close"><X size={19} /></button>
            <span className="p2p-kicker">PUBLIC MERCHANT PROFILE</span>
            <div className="p2p-profile-heading"><span className="p2p-avatar large">{profileAd.merchant.name.slice(0, 1).toUpperCase()}</span><div><h2 id="p2p-profile-title">{profileAd.merchant.name}</h2><span>{profileAd.merchant.verified_merchant ? <><BadgeCheck size={14} /> Approved merchant</> : "P2P advertiser"}</span></div></div>
            <dl className="p2p-detail-grid">
              <div><dt>Completed orders</dt><dd>{profileAd.merchant.completed_trades ?? "Not published"}</dd></div>
              <div><dt>Completion rate</dt><dd>{profileAd.merchant.completion_rate === null || profileAd.merchant.completion_rate === undefined ? "Not published" : `${profileAd.merchant.completion_rate}%`}</dd></div>
              <div><dt>Published rating</dt><dd>{profileAd.merchant.avg_rating === null || profileAd.merchant.avg_rating === undefined ? "Not published" : `${profileAd.merchant.avg_rating} / 5`}</dd></div>
              <div><dt>Published reviews</dt><dd>Not published</dd></div>
              <div><dt>Average payment / release time</dt><dd>Not published</dd></div>
              <div><dt>Trading history duration</dt><dd>Not published</dd></div>
              <div><dt>Supported payment methods</dt><dd>{profileAd.payment_methods.map((method) => methodNames.get(method) || method).join(", ") || "None currently available"}</dd></div>
            </dl>
            <p className="p2p-modal-disclosure">Only approved public profile details and available order statistics are shown. Private identity and payment account information are not displayed.</p>
            <button className="p2p-button subtle full" type="button" onClick={() => { setProfileAd(null); setSelectedAd(profileAd); }}>View active advertisement</button>
          </section>
        </div>
      ) : null}

      {metaLoading ? <div className="p2p-loading-status" role="status">Loading marketplace settings…</div> : null}
    </main>
  );
}
