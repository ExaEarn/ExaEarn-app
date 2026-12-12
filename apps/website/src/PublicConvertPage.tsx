import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  Check,
  ChevronDown,
  CircleDollarSign,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { ASSET_METADATA, getAssetMetadata } from "../../../packages/config/src/assetMetadata";
import { tx } from "./i18n";
import "./styles/convert.css";

type PublicConvertPageProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
};

type Ticker = {
  pair?: string;
  symbol?: string;
  last?: number | string | null;
  last_price?: number | string | null;
  last_trade_price?: number | string | null;
  reference_price?: number | string | null;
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

const FIAT_CODES = new Set(["NGN", "USD", "EUR"]);
const POPULAR_CODES = ["BTC", "ETH", "USDT", "USDC", "BNB", "SOL"];
const POPULAR_PAIRS = [
  { from: "USDT", to: "BTC" },
  { from: "BTC", to: "USDT" },
  { from: "USDT", to: "ETH" },
  { from: "ETH", to: "USDT" },
  { from: "USDT", to: "SOL" },
  { from: "SOL", to: "USDT" },
];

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

function toPositiveNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function formatNumber(value: number | null, maximumFractionDigits = 8) {
  if (value === null || !Number.isFinite(value)) return "--";
  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits,
    minimumFractionDigits: value > 0 && value < 1 ? Math.min(2, maximumFractionDigits) : 0,
  }).format(value);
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

function AssetLogo({ asset, size = "medium" }: { asset: AssetOption; size?: "small" | "medium" | "large" }) {
  return (
    <span className={`convert-asset-logo convert-asset-logo-${size}`} style={{ "--asset-color": asset.color } as CSSProperties}>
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

function AssetSelector({
  role,
  assets,
  selectedCode,
  onSelect,
  onClose,
}: {
  role: "from" | "to";
  assets: AssetOption[];
  selectedCode: string;
  onSelect: (code: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return assets.filter((asset) =>
      !term
      || asset.code.toLowerCase().includes(term)
      || asset.name.toLowerCase().includes(term)
    );
  }, [assets, search]);

  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return (
    <div className="convert-selector-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="convert-selector"
        role="dialog"
        aria-modal="true"
        aria-labelledby="convert-selector-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <small>{tx("SUPPORTED ASSETS")}</small>
            <h2 id="convert-selector-title">{role === "from" ? tx("Select source asset") : tx("Select destination asset")}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={tx("Close asset selector")}><X size={18}/></button>
        </header>
        <label className="convert-selector-search">
          <Search size={16}/>
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={tx("Search assets")}
          />
        </label>
        <div className="convert-selector-popular">
          <span>{tx("Popular cryptocurrencies")}</span>
          <div>
            {POPULAR_CODES.filter((code) => assets.some((asset) => asset.code === code)).map((code) => {
              const asset = assets.find((item) => item.code === code);
              if (!asset) return null;
              return (
                <button type="button" onClick={() => onSelect(code)} key={code}>
                  <AssetLogo asset={asset} size="small"/>
                  {code}
                  {selectedCode === code ? <Check size={13}/> : null}
                </button>
              );
            })}
          </div>
        </div>
        <div className="convert-selector-list">
          {filtered.length ? filtered.map((asset) => (
            <button type="button" onClick={() => onSelect(asset.code)} key={asset.code}>
              <AssetLogo asset={asset}/>
              <span><strong>{asset.name}</strong><small>{asset.code}</small></span>
              {selectedCode === asset.code ? <Check size={17}/> : null}
            </button>
          )) : (
            <div className="convert-selector-empty">{tx("No supported assets match your search.")}</div>
          )}
        </div>
      </section>
    </div>
  );
}

function SectionHeading({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return (
    <div className="convert-section-heading">
      <span>{tx(eyebrow)}</span>
      <h2>{tx(title)}</h2>
      <p>{tx(copy)}</p>
    </div>
  );
}

function FeatureCard({ icon, title, copy }: { icon: ReactNode; title: string; copy: string }) {
  return (
    <article>
      <span>{icon}</span>
      <h3>{tx(title)}</h3>
      <p>{tx(copy)}</p>
    </article>
  );
}

export default function PublicConvertPage({ apiBaseUrl, appUrl }: PublicConvertPageProps) {
  const [fromCode, setFromCode] = useState("USDT");
  const [toCode, setToCode] = useState("BTC");
  const [amount, setAmount] = useState("1");
  const [selectorRole, setSelectorRole] = useState<"from" | "to" | null>(null);
  const [tickers, setTickers] = useState<Ticker[]>([]);
  const [marketLoading, setMarketLoading] = useState(true);
  const [marketError, setMarketError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const cryptoAssets = useMemo(
    () => Object.keys(ASSET_METADATA)
      .filter((code) => !FIAT_CODES.has(code))
      .map(assetOption),
    []
  );
  const fromAsset = cryptoAssets.find((asset) => asset.code === fromCode) || cryptoAssets[0];
  const toAsset = cryptoAssets.find((asset) => asset.code === toCode) || cryptoAssets[1];

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const base = apiBaseUrl.replace(/\/+$/, "");
    const apiUrl = (path: string) => `${base}${path}`;

    const load = async () => {
      setMarketLoading(true);
      setMarketError("");
      try {
        const results = await Promise.allSettled([
          fetch(apiUrl("/api/v1/market/tickers"), { headers: { Accept: "application/json" }, signal: controller.signal }),
          fetch(apiUrl("/api/v1/market/reference-tickers"), { headers: { Accept: "application/json" }, signal: controller.signal }),
        ]);
        const rows: Ticker[] = [];
        for (const result of results) {
          if (result.status !== "fulfilled" || !result.value.ok) continue;
          rows.push(...extractRows(await result.value.json()));
        }
        const combined = new Map<string, Ticker>();
        rows.forEach((row) => {
          const pair = normalizePair(row.pair || row.symbol || "");
          if (pair) combined.set(pair, row);
        });
        const nextRows = [...combined.values()];
        if (!active) return;
        if (!nextRows.length) {
          setTickers([]);
          setMarketError("Indicative rates are temporarily unavailable.");
        } else {
          setTickers(nextRows);
          setUpdatedAt(Date.now());
        }
      } catch (error) {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) {
          setTickers([]);
          setMarketError("Indicative rates are temporarily unavailable.");
        }
      } finally {
        if (active) setMarketLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [apiBaseUrl, refreshVersion]);

  const rate = useMemo(() => {
    const prices = new Map<string, number>();
    tickers.forEach((ticker) => {
      const pair = normalizePair(ticker.pair || ticker.symbol || "");
      const [base, quote] = pair.split("/");
      if (quote !== "USDT") return;
      const price = toPositiveNumber(ticker.last_price ?? ticker.last ?? ticker.last_trade_price ?? ticker.reference_price);
      if (base && price) prices.set(base, price);
    });
    prices.set("USDT", 1);

    const fromPrice = prices.get(fromCode);
    const toPrice = prices.get(toCode);
    if (!fromPrice || !toPrice) return null;
    return fromPrice / toPrice;
  }, [fromCode, tickers, toCode]);

  const amountNumber = Number(amount);
  const validAmount = amount.trim() !== "" && Number.isFinite(amountNumber) && amountNumber > 0;
  const receiveAmount = validAmount && rate ? amountNumber * rate : null;
  const rateText = rate ? `1 ${fromCode} = ${formatNumber(rate, 8)} ${toCode}` : "--";
  const receiveText = receiveAmount === null ? "--" : formatNumber(receiveAmount, 8);
  const freshness = updatedAt
    ? new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(updatedAt)
    : "";

  const authParams = new URLSearchParams({
    returnTo: "/convert",
    from: fromCode,
    to: toCode,
    amount: validAmount ? amount : "1",
    mode: "instant",
  });
  const loginUrl = appUrl(`/login?${authParams.toString()}`);
  const registerUrl = appUrl(`/register?${authParams.toString()}`);

  const persistPreset = () => {
    try {
      window.localStorage.setItem("exaearn_convert_preset", JSON.stringify({
        fromCode,
        toCode,
        amount: validAmount ? amount : "1",
        mode: "instant",
      }));
    } catch {
      // Authentication still receives the parameters in the URL.
    }
  };

  const reversePair = () => {
    setFromCode(toCode);
    setToCode(fromCode);
  };

  const selectAsset = (code: string) => {
    if (selectorRole === "from") setFromCode(code);
    if (selectorRole === "to") setToCode(code);
    setSelectorRole(null);
  };

  return (
    <div className="convert-page">
      <section className="convert-hero">
        <span className="convert-eyebrow">{tx("EXAEARN CONVERT")}</span>
        <h1>{tx("Convert Crypto Seamlessly")}</h1>
        <p>{tx("A simpler way to exchange your digital assets.")}</p>
      </section>

      <section className="convert-product" aria-label={tx("Public cryptocurrency conversion")}>
        <div className="convert-card">
          <div className="convert-modes" role="tablist" aria-label={tx("Conversion mode")}>
            <button type="button" role="tab" aria-selected="true" className="active">{tx("Instant")}</button>
            <button type="button" role="tab" aria-selected="false" disabled title={tx("Limit mode is not supported by the existing Convert infrastructure.")}>
              {tx("Limit")}
            </button>
          </div>

          <div className="convert-field">
            <div className="convert-field-label">
              <span>{tx("From")}</span>
              <small>{tx("Enter amount")}</small>
            </div>
            <div className="convert-field-body">
              <input
                value={amount}
                onChange={(event) => {
                  const value = event.target.value;
                  if (/^\d*(?:\.\d*)?$/.test(value)) setAmount(value);
                }}
                inputMode="decimal"
                aria-label={tx("Amount to convert")}
                placeholder="0"
              />
              <button type="button" onClick={() => setSelectorRole("from")} aria-label={tx("Select source asset")}>
                <AssetLogo asset={fromAsset} size="small"/>
                <span><strong>{fromAsset.code}</strong><small>{fromAsset.name}</small></span>
                <ChevronDown size={16}/>
              </button>
            </div>
          </div>

          <div className="convert-swap-row">
            <span/>
            <button type="button" onClick={reversePair} aria-label={tx("Reverse asset pair")}><ArrowUpDown size={18}/></button>
            <span/>
          </div>

          <div className="convert-field">
            <div className="convert-field-label">
              <span>{tx("To")}</span>
              <small>{tx("Estimated receive")}</small>
            </div>
            <div className="convert-field-body">
              <input value={receiveText} readOnly aria-label={tx("Estimated receiving amount")} />
              <button type="button" onClick={() => setSelectorRole("to")} aria-label={tx("Select destination asset")}>
                <AssetLogo asset={toAsset} size="small"/>
                <span><strong>{toAsset.code}</strong><small>{toAsset.name}</small></span>
                <ChevronDown size={16}/>
              </button>
            </div>
          </div>

          <div className="convert-summary">
            <div><span>{tx("Indicative exchange rate")}</span><strong>{rateText}</strong></div>
            <div><span>{tx("Estimated receiving amount")}</span><strong>{receiveText} {toCode}</strong></div>
            <div><span>{tx("Applicable fees")}</span><strong>{tx("Available after sign-in")}</strong></div>
            <div><span>{tx("Rate freshness")}</span><strong>{marketLoading ? tx("Refreshing") : marketError ? tx("Unavailable") : freshness ? `${tx("Live")} · ${freshness}` : tx("Live")}</strong></div>
          </div>

          {marketError ? <p className="convert-market-error" role="status">{tx(marketError)}</p> : null}
          {!validAmount && amount !== "" ? <p className="convert-market-error" role="status">{tx("Enter a valid amount greater than zero.")}</p> : null}
          {!rate && !marketLoading && !marketError ? <p className="convert-market-error" role="status">{tx("This pair does not have an available indicative rate.")}</p> : null}

          <a className="convert-primary-action" href={loginUrl} onClick={persistPreset}>
            {tx("Sign In to Convert")}<ArrowRight size={16}/>
          </a>
          <p className="convert-create-account">
            {tx("New to ExaEarn?")} <a href={registerUrl} onClick={persistPreset}>{tx("Create an account")}</a>
          </p>
          <p className="convert-disclaimer">
            {tx("Indicative only. A fresh executable quote is required after authentication.")}
          </p>
        </div>

        <button type="button" className="convert-refresh" onClick={() => setRefreshVersion((version) => version + 1)} disabled={marketLoading}>
          <RefreshCw size={14} className={marketLoading ? "is-spinning" : ""}/>
          {tx("Refresh indicative rate")}
        </button>
      </section>

      <section className="convert-feature-grid">
        <FeatureCard icon={<Zap size={20}/>} title="Easy Conversion" copy="Exchange supported digital assets through a simplified interface."/>
        <FeatureCard icon={<CircleDollarSign size={20}/>} title="Market Rates" copy="Access available indicative cryptocurrency exchange rates."/>
        <FeatureCard icon={<Wallet size={20}/>} title="Unified Wallet" copy="Manage converted assets within your ExaEarn wallet."/>
      </section>

      <section className="convert-content-section">
        <SectionHeading eyebrow="POPULAR PAIRS" title="Popular conversion pairs" copy="Start with commonly used cryptocurrency pairs."/>
        <div className="convert-pair-grid">
          {POPULAR_PAIRS.map((pair) => {
            const from = cryptoAssets.find((asset) => asset.code === pair.from);
            const to = cryptoAssets.find((asset) => asset.code === pair.to);
            if (!from || !to) return null;
            return (
              <button
                type="button"
                key={`${pair.from}-${pair.to}`}
                onClick={() => {
                  setFromCode(pair.from);
                  setToCode(pair.to);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                <span><AssetLogo asset={from} size="small"/><AssetLogo asset={to} size="small"/></span>
                <strong>{pair.from} → {pair.to}</strong>
                <small>{tx("Use this pair")}<ArrowRight size={13}/></small>
              </button>
            );
          })}
        </div>
      </section>

      <section className="convert-content-section convert-how">
        <SectionHeading eyebrow="HOW IT WORKS" title="How ExaEarn Convert works" copy="A clear path from asset selection to authenticated execution."/>
        <div className="convert-step-grid">
          {[
            ["01", "Choose assets", "Select the asset you want to convert and the asset you want to receive."],
            ["02", "Review the rate", "Enter an amount and review the indicative rate and available details."],
            ["03", "Sign in and confirm", "Authenticate, fetch a fresh executable quote and confirm only when ready."],
          ].map(([step, title, copy]) => (
            <article key={step}><span>{step}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>
          ))}
        </div>
      </section>

      <section className="convert-content-section">
        <SectionHeading eyebrow="SUPPORTED CRYPTOCURRENCIES" title="Supported cryptocurrencies" copy="Choose from the asset registry used across ExaEarn."/>
        <div className="convert-supported-grid">
          {cryptoAssets.map((asset) => (
            <button type="button" key={asset.code} onClick={() => setFromCode(asset.code)}>
              <AssetLogo asset={asset}/>
              <span><strong>{asset.name}</strong><small>{asset.code}</small></span>
            </button>
          ))}
        </div>
      </section>

      <section className="convert-content-section convert-benefits">
        <SectionHeading eyebrow="WHY EXAEARN" title="Benefits of using ExaEarn Convert" copy="Designed for clear, controlled asset conversion."/>
        <div>
          {[
            ["Clear review", "Review indicative rates and quote details before authentication."],
            ["Protected execution", "Conversions require authentication and a fresh backend-confirmed quote."],
            ["Unified account", "Manage converted assets alongside your ExaEarn wallet."],
            ["Transparent status", "Reference-only market data is never presented as executable trading."],
          ].map(([title, copy]) => (
            <article key={title}><ShieldCheck size={18}/><span><strong>{tx(title)}</strong><small>{tx(copy)}</small></span></article>
          ))}
        </div>
      </section>

      <section className="convert-content-section convert-faq">
        <SectionHeading eyebrow="FAQ" title="Frequently asked questions" copy="Important details about public rates and authenticated conversion."/>
        <div>
          {[
            ["Is the public rate executable?", "No. Public rates are indicative. Authentication and a fresh backend quote are required before execution."],
            ["Do I need to sign in?", "You can select assets, enter an amount and review indicative rates without signing in. Authentication is required to execute."],
            ["Can I use Limit mode?", "Limit mode is not enabled because the existing Convert infrastructure supports instant conversion only."],
            ["Are fees shown publicly?", "Applicable fees are available from the authenticated quote flow. No fee is fabricated on this public page."],
          ].map(([question, answer]) => (
            <details key={question}><summary>{tx(question)}<ChevronDown size={16}/></summary><p>{tx(answer)}</p></details>
          ))}
        </div>
      </section>

      <section className="convert-final">
        <div>
          <span>{tx("GET STARTED")}</span>
          <h2>{tx("Create an account and convert with confidence.")}</h2>
          <p>{tx("Use ExaEarn's protected quote flow to convert supported assets from one account.")}</p>
        </div>
        <a href={registerUrl} onClick={persistPreset}>{tx("Create an account")}<ArrowRight size={16}/></a>
      </section>

      {selectorRole ? (
        <AssetSelector
          role={selectorRole}
          assets={cryptoAssets}
          selectedCode={selectorRole === "from" ? fromCode : toCode}
          onSelect={selectAsset}
          onClose={() => setSelectorRole(null)}
        />
      ) : null}
    </div>
  );
}
