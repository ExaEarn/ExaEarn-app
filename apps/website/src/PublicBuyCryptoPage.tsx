import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpDown,
  Banknote,
  Check,
  ChevronDown,
  CreditCard,
  Landmark,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { ASSET_METADATA, getAssetMetadata } from "../../../packages/config/src/assetMetadata";
import { tx } from "./i18n";
import "./styles/buy-crypto.css";

type PublicBuyCryptoPageProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  siteHref: (path: string) => string;
};

type PaymentMethod = {
  id: string;
  name: string;
  description?: string;
  status?: string;
  enabled?: boolean;
  currencies?: string[];
  processing_time?: string;
  payment_window_minutes?: number | null;
  directions?: string[];
};

type Capabilities = {
  fiat_currencies?: string[];
  crypto_assets?: string[];
  payment_methods?: PaymentMethod[];
  defaults?: { fiat_currency?: string; crypto_asset?: string };
  limits?: unknown;
};

type Ticker = {
  pair?: string;
  symbol?: string;
  last?: number | string | null;
  last_price?: number | string | null;
  last_trade_price?: number | string | null;
  reference_price?: number | string | null;
  price_change_percent?: number | string | null;
  change24h?: number | string | null;
  change_24h?: number | string | null;
  quote_volume_24h?: number | string | null;
  volume?: number | string | null;
  quoteVolume?: number | string | null;
  timestamp?: string;
  updated_at?: string;
  synced_at?: string;
};

type AssetOption = {
  code: string;
  name: string;
  logoUrl: string;
  color: string;
};

const FIAT_NAMES: Record<string, string> = {
  NGN: "Nigerian Naira",
  USD: "US Dollar",
  ZAR: "South African Rand",
};

const FIAT_FLAGS: Record<string, string> = {
  NGN: "🇳🇬",
  USD: "🇺🇸",
  ZAR: "🇿🇦",
};

const FIAT_SYMBOLS: Record<string, string> = {
  NGN: "₦",
  USD: "$",
  ZAR: "R",
};

function normalizePair(value: unknown) {
  const clean = String(value || "").trim().toUpperCase();
  if (clean.includes("/")) return clean;
  if (clean.includes("-")) return clean.replace("-", "/");
  for (const quote of ["USDT", "USDC", "BTC", "ETH", "EXA"]) {
    if (clean.endsWith(quote) && clean.length > quote.length) {
      return `${clean.slice(0, -quote.length)}/${quote}`;
    }
  }
  return clean;
}

function extractRows(payload: unknown): Ticker[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (Array.isArray(data)) return data as Ticker[];
  if (data && typeof data === "object" && Array.isArray((data as { data?: unknown }).data)) {
    return (data as { data: Ticker[] }).data;
  }
  return Array.isArray(payload) ? payload as Ticker[] : [];
}

function extractData<T>(payload: unknown): T | null {
  if (!payload || typeof payload !== "object") return null;
  const data = (payload as { data?: unknown }).data;
  return data && typeof data === "object" ? data as T : null;
}

function toPositiveNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function formatNumber(value: number | string | null | undefined, maximumFractionDigits = 8) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "--";
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits,
    minimumFractionDigits: number > 0 && number < 1 ? Math.min(2, maximumFractionDigits) : 0,
  }).format(number);
}

function formatFiat(code: string, value: number | string | null | undefined) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "--";
  return `${FIAT_SYMBOLS[code] || code} ${new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(number)}`;
}

function assetOption(code: string): AssetOption {
  const metadata = getAssetMetadata({ symbol: code });
  return {
    code,
    name: metadata.name,
    logoUrl: metadata.logoUrl,
    color: metadata.color,
  };
}

function AssetLogo({ asset, size = "medium" }: { asset: AssetOption; size?: "small" | "medium" }) {
  return (
    <span className={`buy-asset-logo buy-asset-logo-${size}`} style={{ "--asset-color": asset.color } as CSSProperties}>
      <span>{asset.code.slice(0, 2)}</span>
      {asset.logoUrl ? (
        <img
          src={asset.logoUrl}
          alt=""
          onError={(event) => {
            event.currentTarget.style.display = "none";
          }}
        />
      ) : null}
    </span>
  );
}

function SelectorModal({
  title,
  options,
  selectedCode,
  onSelect,
  onClose,
  type,
}: {
  title: string;
  options: Array<{ code: string; name: string; logoUrl?: string; color?: string; flag?: string }>;
  selectedCode: string;
  onSelect: (code: string) => void;
  onClose: () => void;
  type: "fiat" | "crypto";
}) {
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return options.filter((option) =>
      !term
      || option.code.toLowerCase().includes(term)
      || option.name.toLowerCase().includes(term)
    );
  }, [options, search]);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return (
    <div className="buy-selector-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="buy-selector" role="dialog" aria-modal="true" aria-labelledby="buy-selector-title" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div><small>{tx("SUPPORTED ASSETS")}</small><h2 id="buy-selector-title">{tx(title)}</h2></div>
          <button type="button" onClick={onClose} aria-label={tx("Close selector")}><X size={18}/></button>
        </header>
        <label className="buy-selector-search"><Search size={15}/><input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tx("Search currencies")} /></label>
        <div className="buy-selector-list">
          {filtered.length ? filtered.map((option) => (
            <button type="button" onClick={() => onSelect(option.code)} key={option.code}>
              {type === "crypto" ? (
                <AssetLogo asset={{ code: option.code, name: option.name, logoUrl: option.logoUrl || "", color: option.color || "#596579" }} />
              ) : (
                <span className="buy-fiat-flag">{option.flag}</span>
              )}
              <span><strong>{option.name}</strong><small>{option.code}</small></span>
              {selectedCode === option.code ? <Check size={16}/> : null}
            </button>
          )) : (
            <div className="buy-selector-empty">{tx("No supported options match your search.")}</div>
          )}
        </div>
      </section>
    </div>
  );
}

function PaymentSelector({
  methods,
  selectedId,
  onSelect,
  onClose,
}: {
  methods: PaymentMethod[];
  selectedId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  const iconFor = (id: string) => {
    if (id === "card_payment") return <CreditCard size={18}/>;
    if (id === "p2p") return <Users size={18}/>;
    if (id === "payment_gateway") return <Banknote size={18}/>;
    return <Landmark size={18}/>;
  };

  return (
    <div className="buy-selector-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="buy-selector" role="dialog" aria-modal="true" aria-labelledby="buy-payment-title" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div><small>{tx("AVAILABLE METHODS")}</small><h2 id="buy-payment-title">{tx("Select payment method")}</h2></div>
          <button type="button" onClick={onClose} aria-label={tx("Close selector")}><X size={18}/></button>
        </header>
        <div className="buy-payment-list">
          {methods.map((method) => (
            <button type="button" onClick={() => onSelect(method.id)} key={method.id}>
              <span>{iconFor(method.id)}</span>
              <span><strong>{method.name}</strong><small>{method.processing_time || method.description}</small></span>
              {selectedId === method.id ? <Check size={16}/> : null}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function Feature({ icon, title, copy }: { icon: ReactNode; title: string; copy: string }) {
  return <article><span>{icon}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>;
}

function SectionHeading({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return <div className="buy-section-heading"><span>{tx(eyebrow)}</span><h2>{tx(title)}</h2><p>{tx(copy)}</p></div>;
}

export default function PublicBuyCryptoPage({ apiBaseUrl, appUrl, siteHref }: PublicBuyCryptoPageProps) {
  const [direction, setDirection] = useState<"buy" | "sell">("buy");
  const [fiatCode, setFiatCode] = useState("NGN");
  const [cryptoCode, setCryptoCode] = useState("USDT");
  const [amount, setAmount] = useState("10000");
  const [paymentMethodId, setPaymentMethodId] = useState("");
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [quote, setQuote] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [error, setError] = useState("");
  const [quoteError, setQuoteError] = useState("");
  const [selector, setSelector] = useState<"fiat" | "crypto" | "payment" | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const apiUrl = (path: string) => `${apiBaseUrl.replace(/\/+$/, "")}${path}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [capabilityResult, tickerResult, referenceResult] = await Promise.allSettled([
          fetch(apiUrl("/api/v1/buy-crypto/capabilities"), { headers: { Accept: "application/json" }, signal: controller.signal }),
          fetch(apiUrl("/api/v1/market/tickers"), { headers: { Accept: "application/json" }, signal: controller.signal }),
          fetch(apiUrl("/api/v1/market/reference-tickers"), { headers: { Accept: "application/json" }, signal: controller.signal }),
        ]);

        if (capabilityResult.status === "fulfilled" && capabilityResult.value.ok) {
          const next = extractData<Capabilities>(await capabilityResult.value.json());
          if (active && next) {
            setCapabilities(next);
            const fiat = next.defaults?.fiat_currency || next.fiat_currencies?.[0] || "NGN";
            const crypto = next.defaults?.crypto_asset || next.crypto_assets?.[0] || "USDT";
            setFiatCode((current) => next.fiat_currencies?.includes(current) ? current : fiat);
            setCryptoCode((current) => next.crypto_assets?.includes(current) ? current : crypto);
          }
        } else if (active) {
          setError("Buy Crypto capabilities are temporarily unavailable.");
        }

        const rows: Ticker[] = [];
        for (const result of [tickerResult, referenceResult]) {
          if (result.status === "fulfilled" && result.value.ok) rows.push(...extractRows(await result.value.json()));
        }
        if (active) {
          const combined = new Map<string, Ticker>();
          rows.forEach((row) => {
            const pair = normalizePair(row.pair || row.symbol || "");
            if (pair) combined.set(pair, row);
          });
          setTickers([...combined.values()]);
        }
      } catch (loadError) {
        if (active && !(loadError instanceof DOMException && loadError.name === "AbortError")) {
          setError("Buy Crypto capabilities are temporarily unavailable.");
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

  const fiatCurrencies = capabilities?.fiat_currencies || ["NGN", "USD", "ZAR"];
  const cryptoCodes = capabilities?.crypto_assets || Object.keys(ASSET_METADATA)
    .filter((code) => !["NGN", "USD", "EUR", "ZAR"].includes(code));
  const cryptoAssets = useMemo(
    () => cryptoCodes.map(assetOption),
    [cryptoCodes.join("|")]
  );
  const fiatOptions = fiatCurrencies.map((code) => ({
    code,
    name: FIAT_NAMES[code] || code,
    flag: FIAT_FLAGS[code] || "◉",
  }));

  const availablePaymentMethods = useMemo(
    () => (capabilities?.payment_methods || []).filter((method) =>
      method.enabled !== false
      && method.currencies?.includes(fiatCode)
      && method.directions?.includes(direction)
    ),
    [capabilities, direction, fiatCode]
  );

  useEffect(() => {
    if (!availablePaymentMethods.length) {
      setPaymentMethodId("");
      return;
    }
    setPaymentMethodId((current) =>
      availablePaymentMethods.some((method) => method.id === current)
        ? current
        : availablePaymentMethods.find((method) => method.id === "bank_transfer")?.id
          || availablePaymentMethods[0]?.id
          || ""
    );
  }, [availablePaymentMethods]);

  useEffect(() => {
    const number = Number(amount);
    if (!Number.isFinite(number) || number <= 0) {
      setQuote(null);
      setQuoteError("");
      return;
    }
    setQuote(null);
    setQuoteLoading(true);
    setQuoteError("");
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const from = direction === "buy" ? fiatCode : cryptoCode;
        const to = direction === "buy" ? cryptoCode : fiatCode;
        const response = await fetch(apiUrl("/api/v1/buy-crypto/indicative"), {
          method: "POST",
          headers: { Accept: "application/json", "Content-Type": "application/json" },
          body: JSON.stringify({ from_currency: from, to_currency: to, amount }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Indicative quote unavailable");
        const data = extractData<Record<string, unknown>>(await response.json());
        if (data) setQuote(data);
        else throw new Error("Indicative quote unavailable");
      } catch (loadError) {
        if (!(loadError instanceof DOMException && loadError.name === "AbortError")) {
          setQuote(null);
          setQuoteError("Indicative pricing is temporarily unavailable.");
        }
      } finally {
        setQuoteLoading(false);
      }
    }, 350);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [amount, apiBaseUrl, cryptoCode, direction, fiatCode]);

  const selectedCrypto = cryptoAssets.find((asset) => asset.code === cryptoCode) || cryptoAssets[0];
  const selectedPayment = availablePaymentMethods.find((method) => method.id === paymentMethodId) || availablePaymentMethods[0];
  const receiveAmount = quote?.receive_amount as string | number | undefined;
  const rate = quote?.rate as string | number | undefined;
  const fee = quote?.fee as string | number | undefined;
  const receiveText = direction === "buy"
    ? formatNumber(receiveAmount, 8)
    : formatFiat(fiatCode, receiveAmount);
  const rateText = rate
    ? direction === "buy"
      ? `1 ${fiatCode} = ${formatNumber(Number(rate) * (fiatCode === "NGN" ? 1 : 1), 8)} ${cryptoCode}`
      : `1 ${cryptoCode} = ${formatFiat(fiatCode, rate)}`
    : "--";
  const feeText = fee
    ? direction === "buy"
      ? formatFiat(fiatCode, fee)
      : `${formatNumber(fee, 8)} ${cryptoCode}`
    : "--";

  const authParams = new URLSearchParams({
    returnTo: "/buy-crypto",
    direction,
    fiat: fiatCode,
    crypto: cryptoCode,
    amount: amount || "0",
    paymentMethod: paymentMethodId,
  });
  const loginUrl = appUrl(`/login?${authParams.toString()}`);
  const registerUrl = appUrl(`/register?${authParams.toString()}`);

  const persistPreset = () => {
    try {
      window.localStorage.setItem("exaearn_buy_crypto_preset", JSON.stringify({
        direction,
        fiatCode,
        cryptoCode,
        amount,
        paymentMethodId,
      }));
    } catch {
      // The URL parameters preserve the selections.
    }
  };

  const popularAssets = useMemo(() => {
    const byPair = new Map(tickers.map((ticker) => [normalizePair(ticker.pair || ticker.symbol || ""), ticker]));
    return ["BTC", "ETH", "USDT", "SOL"]
      .map((code) => {
        const ticker = byPair.get(`${code}/USDT`);
        return {
          asset: assetOption(code),
          price: code === "USDT" ? 1 : toPositiveNumber(ticker?.last_price ?? ticker?.last ?? ticker?.last_trade_price ?? ticker?.reference_price),
          change: Number(ticker?.price_change_percent ?? ticker?.change24h ?? ticker?.change_24h ?? 0),
        };
      })
      .filter((item) => item.asset.code);
  }, [tickers]);

  return (
    <div className="buy-crypto-page">
      <nav className="buy-product-nav" aria-label={tx("Buy Crypto products")}>
        <a className="active" href={siteHref("/buy-crypto")}>{tx("Buy & Sell")}</a>
        <a href={siteHref("/p2p")}>{tx("P2P")}</a>
        <span aria-disabled="true">{tx("Recurring Buy")}<small>{tx("Unavailable")}</small></span>
        <a href={appUrl("/buy-crypto")}>{tx("Deposit")}</a>
        <a href={appUrl("/withdraw")}>{tx("Withdraw")}</a>
      </nav>

      <section className="buy-layout">
        <div className="buy-intro">
          <span>{tx("EXAEARN BUY & SELL")}</span>
          <h1>{tx("Buy Crypto with ExaEarn")}</h1>
          <p>{tx("Your gateway to digital assets.")}</p>
          <div className="buy-payment-indicators">
            {availablePaymentMethods.length ? availablePaymentMethods.map((method) => (
              <span key={method.id}>
                {method.id === "card_payment" ? <CreditCard size={16}/> : method.id === "p2p" ? <Users size={16}/> : <Landmark size={16}/>}
                {method.name}
              </span>
            )) : <span><Landmark size={16}/>{tx("Payment availability loading")}</span>}
          </div>

          <div className="buy-popular-card">
            <div><h2>{tx("Popular Cryptocurrencies")}</h2><small>{tx("Real market data")}</small></div>
            {popularAssets.map(({ asset, price, change }) => (
              <button type="button" key={asset.code} onClick={() => setCryptoCode(asset.code)}>
                <AssetLogo asset={asset}/>
                <span><strong>{asset.code}</strong><small>{asset.name}</small></span>
                <span className="buy-popular-price"><strong>{price ? `$${formatNumber(price, 6)}` : "--"}</strong><small className={change >= 0 ? "positive" : "negative"}>{change >= 0 ? "+" : ""}{formatNumber(change, 2)}%</small></span>
              </button>
            ))}
          </div>
        </div>

        <div className="buy-card-wrap">
          <section className="buy-card" aria-label={tx("Buy and sell cryptocurrency")}>
            <div className="buy-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={direction === "buy"} className={direction === "buy" ? "active" : ""} onClick={() => setDirection("buy")}>{tx("Buy")}</button>
              <button type="button" role="tab" aria-selected={direction === "sell"} className={direction === "sell" ? "active" : ""} onClick={() => setDirection("sell")}>{tx("Sell")}</button>
            </div>

            <div className="buy-field">
              <div><span>{direction === "buy" ? tx("You spend") : tx("You sell")}</span><small>{tx("Enter amount")}</small></div>
              <div>
                <input value={amount} onChange={(event) => /^\d*(?:\.\d*)?$/.test(event.target.value) && setAmount(event.target.value)} inputMode="decimal" aria-label={tx("Transaction amount")} placeholder="0"/>
                <button type="button" onClick={() => setSelector(direction === "buy" ? "fiat" : "crypto")}>
                  {direction === "buy" ? (
                    <><span className="buy-fiat-flag">{FIAT_FLAGS[fiatCode]}</span><span><strong>{fiatCode}</strong><small>{FIAT_NAMES[fiatCode]}</small></span></>
                  ) : (
                    <><AssetLogo asset={selectedCrypto} size="small"/><span><strong>{cryptoCode}</strong><small>{selectedCrypto.name}</small></span></>
                  )}
                  <ChevronDown size={15}/>
                </button>
              </div>
            </div>

            <div className="buy-swap-row"><span/><ArrowUpDown size={16}/><span/></div>

            <div className="buy-field">
              <div><span>{direction === "buy" ? tx("You receive") : tx("You receive")}</span><small>{tx("Estimated amount")}</small></div>
              <div>
                <input value={quoteLoading ? "..." : receiveText} readOnly aria-label={tx("Estimated receiving amount")} />
                <button type="button" onClick={() => setSelector(direction === "buy" ? "crypto" : "fiat")}>
                  {direction === "buy" ? (
                    <><AssetLogo asset={selectedCrypto} size="small"/><span><strong>{cryptoCode}</strong><small>{selectedCrypto.name}</small></span></>
                  ) : (
                    <><span className="buy-fiat-flag">{FIAT_FLAGS[fiatCode]}</span><span><strong>{fiatCode}</strong><small>{FIAT_NAMES[fiatCode]}</small></span></>
                  )}
                  <ChevronDown size={15}/>
                </button>
              </div>
            </div>

            <div className="buy-payment-field">
              <span>{tx("Payment method")}</span>
              <button type="button" onClick={() => setSelector("payment")} disabled={!availablePaymentMethods.length}>
                {selectedPayment?.id === "card_payment" ? <CreditCard size={17}/> : selectedPayment?.id === "p2p" ? <Users size={17}/> : <Landmark size={17}/>}
                <span><strong>{selectedPayment?.name || tx("Unavailable")}</strong><small>{selectedPayment?.processing_time || tx("No operational method for this selection")}</small></span>
                <ChevronDown size={15}/>
              </button>
            </div>

            <div className="buy-summary">
              <div><span>{tx("Estimated exchange rate")}</span><strong>{rateText}</strong></div>
              <div><span>{tx("Estimated receiving amount")}</span><strong>{receiveText}</strong></div>
              <div><span>{tx("Applicable fees")}</span><strong>{feeText}</strong></div>
              <div><span>{tx("Transaction limits")}</span><strong>{tx("Available after sign-in")}</strong></div>
              <div><span>{tx("Processing time")}</span><strong>{selectedPayment?.processing_time || tx("Unavailable")}</strong></div>
            </div>

            {quoteError ? <p className="buy-state-error" role="status">{tx(quoteError)}</p> : null}
            {error ? <p className="buy-state-error" role="status">{tx(error)}</p> : null}

            <a className="buy-primary-action" href={loginUrl} onClick={persistPreset}>
              {direction === "buy" ? tx("Sign In to Buy") : tx("Sign In to Sell")}<ArrowRight size={16}/>
            </a>
            <p className="buy-create-account">{tx("New to ExaEarn?")} <a href={registerUrl} onClick={persistPreset}>{tx("Create an account")}</a></p>
            <p className="buy-disclaimer">{tx("Indicative estimates only. Authentication and a fresh executable quote are required.")}</p>
          </section>
          <button type="button" className="buy-refresh" onClick={() => setRefreshVersion((version) => version + 1)} disabled={loading}>
            <RefreshCw size={14} className={loading ? "is-spinning" : ""}/>{tx("Refresh availability")}
          </button>
        </div>
      </section>

      <section className="buy-feature-grid">
        <Feature icon={<ShieldCheck size={20}/>} title="Secure Transactions" copy="Use authenticated account controls and explicit transaction confirmation."/>
        <Feature icon={<Wallet size={20}/>} title="Unified Wallet" copy="Manage eligible balances within your ExaEarn wallet."/>
        <Feature icon={<CreditCard size={20}/>} title="Flexible Payments" copy="Explore operational payment routes for your region and currency."/>
      </section>

      <section className="buy-content-section">
        <SectionHeading eyebrow="EXPLORE POPULAR CRYPTOCURRENCIES" title="Explore popular cryptocurrencies" copy="View real market information and choose an asset for your transaction."/>
        <div className="buy-market-table">
          <div className="buy-market-head"><span>{tx("Asset")}</span><span>{tx("Price")}</span><span>{tx("24h")}</span><span/></div>
          {popularAssets.map(({ asset, price, change }) => (
            <div className="buy-market-row" key={asset.code}>
              <span><AssetLogo asset={asset}/><span><strong>{asset.name}</strong><small>{asset.code}</small></span></span>
              <strong>{price ? `$${formatNumber(price, 6)}` : "--"}</strong>
              <em className={change >= 0 ? "positive" : "negative"}>{change >= 0 ? "+" : ""}{formatNumber(change, 2)}%</em>
              <button type="button" onClick={() => { setCryptoCode(asset.code); window.scrollTo({ top: 0, behavior: "smooth" }); }}>{tx("Buy")}</button>
            </div>
          ))}
        </div>
      </section>

      <section className="buy-content-section">
        <SectionHeading eyebrow="PAYMENT METHODS" title="Supported payment methods" copy="Only operational rails for your selected currency and direction are offered."/>
        <div className="buy-method-grid">
          {(capabilities?.payment_methods || []).filter((method) => method.enabled).map((method) => (
            <article key={method.id}><span>{method.id === "card_payment" ? <CreditCard size={19}/> : method.id === "p2p" ? <Users size={19}/> : <Landmark size={19}/>}</span><h3>{method.name}</h3><p>{method.description}</p><small>{method.processing_time || tx("Availability varies")}</small></article>
          ))}
          {!capabilities?.payment_methods?.length ? <p className="buy-empty">{tx("Payment method availability is currently unavailable.")}</p> : null}
        </div>
      </section>

      <section className="buy-content-section">
        <SectionHeading eyebrow="HOW IT WORKS" title="How to buy crypto with ExaEarn" copy="A clear path from account access to transaction review."/>
        <div className="buy-step-grid">
          {[
            ["01", "Create and verify your account", "Complete the account and identity requirements for your region."],
            ["02", "Select your cryptocurrency and payment method", "Choose an eligible asset, currency and operational payment rail."],
            ["03", "Review and complete your purchase", "Authenticate, fetch a fresh executable quote and confirm explicitly."],
          ].map(([step, title, copy]) => <article key={step}><span>{step}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="buy-content-section">
        <SectionHeading eyebrow="WHY EXAEARN" title="Why ExaEarn?" copy="A unified, capability-driven experience for supported financial activity."/>
        <div className="buy-benefit-grid">
          {[
            ["Unified wallet experience", "Manage eligible balances within one ExaEarn account."],
            ["Supported payment channels", "Explore operational rails based on region and currency."],
            ["Transparent transaction information", "Review estimates, fees, limits and processing information."],
            ["Integrated cryptocurrency ecosystem", "Move from buying to trading and wallet activity."],
            ["Easy-to-use interface", "Use clear controls and explicit confirmation."],
          ].map(([title, copy]) => <article key={title}><Check size={16}/><span><strong>{tx(title)}</strong><small>{tx(copy)}</small></span></article>)}
        </div>
      </section>

      <section className="buy-content-section buy-faq">
        <SectionHeading eyebrow="FAQ" title="Frequently asked questions" copy="Important details about buying and selling cryptocurrency."/>
        <div>
          {[
            ["How do I buy cryptocurrency?", "Create and verify an account, choose a supported fiat currency and cryptocurrency, select an operational payment method, then review and confirm."],
            ["What cryptocurrencies are supported?", "Supported assets are returned by ExaEarn's current capability configuration."],
            ["What payment methods can I use?", "Available methods depend on currency, region, direction, provider status and account eligibility."],
            ["Can I buy cryptocurrency with NGN?", "NGN is available when the current ExaEarn configuration and payment rails support it."],
            ["What are the transaction fees?", "Applicable fees are shown by the authenticated executable quote flow."],
            ["Do I need identity verification?", "Verification requirements depend on the transaction, region and account controls."],
            ["How do I sell cryptocurrency?", "Select Sell, choose your crypto and fiat currency, then authenticate and review the fresh executable quote."],
            ["Where will my purchased cryptocurrency appear?", "Eligible purchased assets are credited to the appropriate ExaEarn wallet after successful settlement."],
          ].map(([question, answer]) => <details key={question}><summary>{tx(question)}<ChevronDown size={16}/></summary><p>{tx(answer)}</p></details>)}
        </div>
      </section>

      <section className="buy-final">
        <div><span>{tx("GET STARTED")}</span><h2>{tx("Start Your Crypto Journey with ExaEarn")}</h2></div>
        <div><a href={registerUrl} onClick={persistPreset}>{tx("Create an Account")}<ArrowRight size={15}/></a><a href={loginUrl} onClick={persistPreset}>{tx("Sign In")}</a></div>
      </section>

      {selector === "fiat" ? (
        <SelectorModal title="Select fiat currency" options={fiatOptions} selectedCode={fiatCode} onSelect={(code) => { setFiatCode(code); setSelector(null); }} onClose={() => setSelector(null)} type="fiat"/>
      ) : null}
      {selector === "crypto" ? (
        <SelectorModal title="Select cryptocurrency" options={cryptoAssets} selectedCode={cryptoCode} onSelect={(code) => { setCryptoCode(code); setSelector(null); }} onClose={() => setSelector(null)} type="crypto"/>
      ) : null}
      {selector === "payment" ? (
        <PaymentSelector methods={availablePaymentMethods} selectedId={paymentMethodId} onSelect={(id) => { setPaymentMethodId(id); setSelector(null); }} onClose={() => setSelector(null)}/>
      ) : null}
    </div>
  );
}
