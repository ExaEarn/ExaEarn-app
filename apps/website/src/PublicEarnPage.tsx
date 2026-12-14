import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Coins,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { getAssetMetadata } from "../../../packages/config/src/assetMetadata";
import { tx } from "./i18n";
import "./styles/earn.css";

type PublicEarnPageProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  siteHref: (path: string) => string;
  routePath?: string;
};

type Product = {
  id: number;
  staking_asset_id: number;
  symbol: string;
  network: string;
  name: string;
  slug: string;
  product_type: string;
  status: string;
  network_environment: string;
  duration_days?: number | null;
  minimum_amount: string;
  maximum_amount?: string | null;
  displayed_apy?: string | null;
  platform_commission_rate?: string;
  reward_schedule?: string;
  redemption_type?: string;
  unbonding_period_seconds?: number | null;
  early_redemption_allowed?: boolean | number;
  early_redemption_penalty_rate?: string;
  auto_compound_supported?: boolean | number;
  capacity?: string | null;
  total_subscribed?: string;
  starts_at?: string | null;
  ends_at?: string | null;
  terms_version: string;
  metadata?: unknown;
};

type Asset = {
  id: number;
  symbol: string;
  network: string;
  readiness_status?: string;
  native_staking_enabled?: boolean | number;
  new_positions_enabled?: boolean | number;
  emergency_paused?: boolean | number;
  minimum_stake?: string;
  maximum_stake?: string | null;
  displayed_apy?: string | null;
  reward_distribution_frequency?: string;
  expected_activation_seconds?: number | null;
  unbonding_period_seconds?: number | null;
};

type AssetOption = {
  code: string;
  name: string;
  logoUrl: string;
  color: string;
};

function extractData<T>(payload: unknown): T[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  return Array.isArray(data) ? data as T[] : [];
}

function toNumber(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function formatPercent(value: unknown) {
  const number = toNumber(value);
  return `${number.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
}

function formatDuration(seconds?: number | null, days?: number | null) {
  if (days) return `${days} days`;
  if (!seconds) return "Flexible";
  if (seconds >= 86400) return `${Math.round(seconds / 86400)} days`;
  return `${Math.round(seconds / 3600)} hours`;
}

function assetOption(code: string): AssetOption {
  const metadata = getAssetMetadata({ symbol: code });
  return { code, name: metadata.name, logoUrl: metadata.logoUrl, color: metadata.color };
}

function AssetLogo({ asset, size = "medium" }: { asset: AssetOption; size?: "small" | "medium" }) {
  return (
    <span className={`earn-asset-logo earn-asset-logo-${size}`} style={{ "--asset-color": asset.color } as CSSProperties}>
      <span>{asset.code.slice(0, 2)}</span>
      {asset.logoUrl ? <img src={asset.logoUrl} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }}/> : null}
    </span>
  );
}

function ProductDetailsModal({
  product,
  asset,
  onClose,
  authUrl,
}: {
  product: Product;
  asset?: AssetOption;
  onClose: () => void;
  authUrl: (page: "login" | "register") => string;
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const duration = product.duration_days ? `${product.duration_days} days` : "Flexible";
  const rewardSchedule = product.reward_schedule || "Published reward schedule";
  const redemption = product.redemption_type || "Published redemption conditions";
  const early = product.early_redemption_allowed
    ? `Allowed${product.early_redemption_penalty_rate ? ` with ${formatPercent(product.early_redemption_penalty_rate)} penalty` : ""}`
    : "Not available";

  return (
    <div className="earn-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="earn-modal" role="dialog" aria-modal="true" aria-labelledby="earn-product-title" onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <div>
            <small>{tx("PRODUCT DETAILS")}</small>
            <h2 id="earn-product-title">{product.name}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label={tx("Close product details")}><X size={18}/></button>
        </header>
        <div className="earn-modal-hero">
          {asset ? <AssetLogo asset={asset} size="medium"/> : null}
          <div><strong>{product.symbol}</strong><small>{product.network} · {product.product_type}</small></div>
          <span>{formatPercent(product.displayed_apy)}<small>{tx("Estimated APR")}</small></span>
        </div>
        <div className="earn-modal-grid">
          <div><span>{tx("Duration")}</span><strong>{duration}</strong></div>
          <div><span>{tx("Minimum subscription")}</span><strong>{product.minimum_amount} {product.symbol}</strong></div>
          <div><span>{tx("Maximum subscription")}</span><strong>{product.maximum_amount ? `${product.maximum_amount} ${product.symbol}` : tx("No backend cap")}</strong></div>
          <div><span>{tx("Reward schedule")}</span><strong>{rewardSchedule}</strong></div>
          <div><span>{tx("Redemption")}</span><strong>{redemption}</strong></div>
          <div><span>{tx("Early redemption")}</span><strong>{early}</strong></div>
          <div><span>{tx("Unbonding period")}</span><strong>{formatDuration(product.unbonding_period_seconds)}</strong></div>
          <div><span>{tx("Product status")}</span><strong>{product.status}</strong></div>
        </div>
        <div className="earn-risk-note">
          <Info size={16}/>
          <p>{tx("Earnings are estimated and not guaranteed. Cryptocurrency prices, network conditions and product terms can change.")}</p>
        </div>
        <div className="earn-modal-actions">
          <a href={authUrl("login")}>{tx("Sign In to Subscribe")}<ArrowRight size={15}/></a>
          <a href={authUrl("register")}>{tx("Create an Account")}</a>
        </div>
      </section>
    </div>
  );
}

function Feature({ icon, title, copy }: { icon: ReactNode; title: string; copy: string }) {
  return <article><span>{icon}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>;
}

function SectionHeading({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return <div className="earn-section-heading"><span>{tx(eyebrow)}</span><h2>{tx(title)}</h2><p>{tx(copy)}</p></div>;
}

export default function PublicEarnPage({ apiBaseUrl, appUrl, siteHref, routePath = "/earn" }: PublicEarnPageProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [duration, setDuration] = useState("all");
  const [productType, setProductType] = useState("all");
  const [category, setCategory] = useState("All Products");
  const [sortDescending, setSortDescending] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [calculatorAsset, setCalculatorAsset] = useState("USDT");
  const [calculatorProductId, setCalculatorProductId] = useState("");
  const [calculatorAmount, setCalculatorAmount] = useState("1000");
  const [refreshVersion, setRefreshVersion] = useState(0);

  const apiUrl = (path: string) => `${apiBaseUrl.replace(/\/+$/, "")}${path}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const results = await Promise.allSettled([
          fetch(apiUrl("/api/v1/staking/products"), { headers: { Accept: "application/json" }, signal: controller.signal }),
          fetch(apiUrl("/api/v1/staking/assets"), { headers: { Accept: "application/json" }, signal: controller.signal }),
        ]);
        const productResult = results[0];
        const assetResult = results[1];
        if (productResult.status === "fulfilled" && productResult.value.ok) {
          const nextProducts = extractData<Product>(await productResult.value.json());
          if (active) setProducts(nextProducts);
        } else if (active) {
          setError("Earn products are temporarily unavailable.");
        }
        if (assetResult.status === "fulfilled" && assetResult.value.ok) {
          const nextAssets = extractData<Asset>(await assetResult.value.json());
          if (active) setAssets(nextAssets);
        }
      } catch (loadError) {
        if (active && !(loadError instanceof DOMException && loadError.name === "AbortError")) {
          setError("Earn products are temporarily unavailable.");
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
    if (routePath === "/earn/simple-earn") setCategory("Flexible");
    if (routePath === "/earn/staking") setCategory("Staking");
    if (routePath === "/earn/advanced") setCategory("All Products");
  }, [routePath]);

  useEffect(() => {
    if (!routePath.startsWith("/earn/products/") || !products.length) return;
    const slug = decodeURIComponent(routePath.split("/").pop() || "");
    const product = products.find((item) => item.slug === slug);
    if (product) setSelectedProduct(product);
  }, [products, routePath]);

  const assetOptions = useMemo(
    () => [...new Set(products.map((product) => product.symbol))].map(assetOption),
    [products]
  );
  const calculatorProducts = useMemo(
    () => products.filter((product) => product.symbol === calculatorAsset),
    [calculatorAsset, products]
  );
  const selectedCalculatorProduct = useMemo(
    () => calculatorProducts.find((product) => String(product.id) === calculatorProductId) || calculatorProducts[0] || null,
    [calculatorProductId, calculatorProducts]
  );

  useEffect(() => {
    if (!calculatorProducts.length) {
      setCalculatorProductId("");
      return;
    }
    setCalculatorProductId((current) =>
      calculatorProducts.some((product) => String(product.id) === current)
        ? current
        : String(calculatorProducts[0].id)
    );
  }, [calculatorProducts]);

  const durations = useMemo(
    () => [...new Set(products.map((product) => product.duration_days).filter((value): value is number => typeof value === "number"))].sort((a, b) => a - b),
    [products]
  );
  const types = useMemo(
    () => [...new Set(products.map((product) => product.product_type).filter(Boolean))].sort(),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    return [...products]
      .filter((product) => {
        if (term && !`${product.symbol} ${product.name} ${product.network}`.toLowerCase().includes(term)) return false;
        if (duration !== "all" && (duration === "flexible" ? Boolean(product.duration_days) : Number(product.duration_days) !== Number(duration))) return false;
        if (productType !== "all" && product.product_type !== productType) return false;
        if (category === "Flexible" && product.duration_days) return false;
        if (category === "Locked" && !product.duration_days) return false;
        if (category === "Staking" && !/staking/i.test(product.product_type)) return false;
        return true;
      })
      .sort((left, right) =>
        (toNumber(left.displayed_apy) - toNumber(right.displayed_apy)) * (sortDescending ? -1 : 1)
      );
  }, [category, duration, productType, products, query, sortDescending]);

  const featuredProducts = useMemo(() => {
    const preferred = ["USDT", "SOL", "EXA"];
    return preferred.map((symbol) => products.find((product) => product.symbol === symbol) || null).filter(Boolean) as Product[];
  }, [products]);

  const calculatorAmountNumber = Number(calculatorAmount);
  const calculatorDays = selectedCalculatorProduct?.duration_days || 365;
  const calculatorApr = toNumber(selectedCalculatorProduct?.displayed_apy) / 100;
  const estimatedReward = Number.isFinite(calculatorAmountNumber) && calculatorAmountNumber > 0
    ? calculatorAmountNumber * calculatorApr * calculatorDays / 365
    : 0;

  const authParams = (product: Product) => new URLSearchParams({
    returnTo: "/earn",
    product: product.slug,
    asset: product.symbol,
    amount: calculatorAmount || "0",
    duration: product.duration_days ? String(product.duration_days) : "flexible",
  });
  const authUrl = (product: Product, page: "login" | "register") =>
    appUrl(`/${page}?${authParams(product).toString()}`);

  const persistPreset = (product: Product) => {
    try {
      window.localStorage.setItem("exaearn_earn_preset", JSON.stringify({
        productSlug: product.slug,
        asset: product.symbol,
        amount: calculatorAmount,
        duration: product.duration_days ? String(product.duration_days) : "flexible",
      }));
    } catch {
      // The URL parameters preserve the selection.
    }
  };

  const assetFor = (symbol: string) => assetOptions.find((asset) => asset.code === symbol);

  return (
    <div className="earn-page">
      <nav className="earn-product-nav" aria-label={tx("Earn products")}>
        <a className="active" href={siteHref("/earn")}>{tx("Overview")}</a>
        <a href={siteHref("/earn/simple-earn")}>{tx("Simple Earn")}</a>
        <a href={siteHref("/earn/staking")}>{tx("Staking")}</a>
        <span aria-disabled="true">{tx("Advanced Earn")}<small>{tx("Unavailable")}</small></span>
      </nav>

      <section className="earn-hero">
        <div>
          <span>{tx("EXAEARN EARN")}</span>
          <h1>{tx("ExaEarn Earn")}</h1>
          <p>{tx("Grow your crypto. Unlock more possibilities.")}</p>
          <div>
            <a href={appUrl("/login?returnTo=/earn")}>{tx("Start Earning")}<ArrowRight size={16}/></a>
            <a href={siteHref("/products")}>{tx("Explore Products")}</a>
          </div>
        </div>
        <div className="earn-growth-illustration" aria-hidden="true">
          <span className="earn-growth-arrow">↗</span>
          <span className="earn-bar earn-bar-one"/>
          <span className="earn-bar earn-bar-two"/>
          <span className="earn-bar earn-bar-three"/>
          <span className="earn-coin earn-coin-one">₿</span>
          <span className="earn-coin earn-coin-two">◆</span>
          <span className="earn-coin earn-coin-three">◎</span>
        </div>
      </section>

      <section className="earn-featured">
        <SectionHeading eyebrow="FEATURED PRODUCTS" title="Featured Products" copy="Explore current backend-enabled earning categories."/>
        <div>
          {featuredProducts.length ? featuredProducts.map((product) => {
            const asset = assetFor(product.symbol);
            return (
              <article key={product.id}>
                {asset ? <AssetLogo asset={asset}/> : null}
                <div><strong>{product.symbol}</strong><small>{product.name}</small></div>
                <span>{formatPercent(product.displayed_apy)}<small>{tx("Estimated APR")}</small></span>
                <p>{product.status === "active" ? tx("Available") : tx("Unavailable")}</p>
                <button type="button" onClick={() => setSelectedProduct(product)}>{tx("View Product")}<ArrowRight size={14}/></button>
              </article>
            );
          }) : (
            <div className="earn-empty">{loading ? tx("Loading featured products") : tx("No enabled Earn products are currently available.")}</div>
          )}
        </div>
      </section>

      <section className="earn-marketplace">
        <SectionHeading eyebrow="MARKETPLACE" title="Explore Earn Products" copy="Search, compare and review available earning products."/>
        <div className="earn-toolbar">
          <label><Search size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tx("Search coins")} /></label>
          <select value={duration} onChange={(event) => setDuration(event.target.value)} aria-label={tx("Filter duration")}>
            <option value="all">{tx("All Durations")}</option>
            <option value="flexible">{tx("Flexible")}</option>
            {durations.map((days) => <option value={String(days)} key={days}>{days} {tx("Days")}</option>)}
          </select>
          <select value={productType} onChange={(event) => setProductType(event.target.value)} aria-label={tx("Filter product")}>
            <option value="all">{tx("All Products")}</option>
            {types.map((type) => <option value={type} key={type}>{type}</option>)}
          </select>
          <button type="button" onClick={() => setSortDescending((value) => !value)}>{tx("APR")} {sortDescending ? "↓" : "↑"}</button>
        </div>
        <div className="earn-tabs" role="tablist">
          {["All Products", "Flexible", "Locked", "Staking"].map((tab) => (
            <button type="button" role="tab" aria-selected={category === tab} className={category === tab ? "active" : ""} onClick={() => setCategory(tab)} key={tab}>{tx(tab)}</button>
          ))}
        </div>
        {error ? <div className="earn-state-error" role="status">{tx(error)}</div> : null}
        {loading ? (
          <div className="earn-skeleton" aria-label={tx("Loading Earn products")}><i/><i/><i/><i/></div>
        ) : filteredProducts.length ? (
          <div className="earn-table">
            <div className="earn-table-head"><span>{tx("Coin")}</span><span>{tx("Estimated APR")}</span><span>{tx("Duration")}</span><span>{tx("Product Type")}</span><span/></div>
            {filteredProducts.map((product) => {
              const asset = assetFor(product.symbol);
              return (
                <div className="earn-table-row" key={product.id}>
                  <span>{asset ? <AssetLogo asset={asset}/> : null}<span><strong>{product.symbol}</strong><small>{product.name}</small></span></span>
                  <strong>{formatPercent(product.displayed_apy)}</strong>
                  <span>{formatDuration(product.unbonding_period_seconds, product.duration_days)}</span>
                  <span>{product.product_type}</span>
                  <button type="button" onClick={() => setSelectedProduct(product)}>{tx("Subscribe")}</button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="earn-empty">{tx("No Earn products match your filters.")}</div>
        )}
        <button type="button" className="earn-view-all" onClick={() => { setQuery(""); setDuration("all"); setProductType("all"); setCategory("All Products"); }}>{tx("View All Products")}</button>
      </section>

      <section className="earn-calculator">
        <SectionHeading eyebrow="EARN CALCULATOR" title="Estimate your rewards" copy="Illustrative calculations only. Actual rewards may change."/>
        <div className="earn-calculator-grid">
          <div>
            <label><span>{tx("Cryptocurrency")}</span><select value={calculatorAsset} onChange={(event) => setCalculatorAsset(event.target.value)}>{assetOptions.map((asset) => <option value={asset.code} key={asset.code}>{asset.code}</option>)}</select></label>
            <label><span>{tx("Earning product")}</span><select value={calculatorProductId} onChange={(event) => setCalculatorProductId(event.target.value)}>{calculatorProducts.map((product) => <option value={String(product.id)} key={product.id}>{product.name}</option>)}</select></label>
            <label><span>{tx("Subscription amount")}</span><input value={calculatorAmount} onChange={(event) => /^\d*(?:\.\d*)?$/.test(event.target.value) && setCalculatorAmount(event.target.value)} inputMode="decimal"/></label>
          </div>
          <div className="earn-calculator-result">
            <div><span>{tx("Initial subscription")}</span><strong>{calculatorAmount || "0"} {calculatorAsset}</strong></div>
            <div><span>{tx("Estimated APR")}</span><strong>{formatPercent(selectedCalculatorProduct?.displayed_apy)}</strong></div>
            <div><span>{tx("Reward duration")}</span><strong>{selectedCalculatorProduct?.duration_days ? `${selectedCalculatorProduct.duration_days} days` : tx("Flexible")}</strong></div>
            <div><span>{tx("Estimated rewards")}</span><strong>{estimatedReward.toLocaleString(undefined, { maximumFractionDigits: 8 })} {calculatorAsset}</strong></div>
            <div><span>{tx("Estimated total value")}</span><strong>{(calculatorAmountNumber + estimatedReward).toLocaleString(undefined, { maximumFractionDigits: 8 })} {calculatorAsset}</strong></div>
          </div>
        </div>
      </section>

      <section className="earn-feature-grid">
        <Feature icon={<Wallet size={20}/>} title="Unified Wallet" copy="Manage eligible earning products within your ExaEarn account."/>
        <Feature icon={<CalendarDays size={20}/>} title="Flexible Durations" copy="Explore available flexible and fixed-duration earning opportunities."/>
        <Feature icon={<TrendingUp size={20}/>} title="Reward Opportunities" copy="Discover supported cryptocurrency reward products."/>
      </section>

      <section className="earn-content-section">
        <SectionHeading eyebrow="HOW IT WORKS" title="How ExaEarn Earn works" copy="A clear path from product discovery to authenticated subscription."/>
        <div className="earn-step-grid">
          {[
            ["01", "Choose a Product", "Explore supported cryptocurrencies, earning products and durations."],
            ["02", "Subscribe", "Select an amount and review the product conditions."],
            ["03", "Receive Eligible Rewards", "Monitor rewards and manage subscriptions from the ExaEarn dashboard."],
          ].map(([step, title, copy]) => <article key={step}><span>{step}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="earn-content-section earn-transparency">
        <SectionHeading eyebrow="PRODUCT TRANSPARENCY" title="Understand rewards and risks" copy="Review the published conditions before subscribing."/>
        <div>
          {[
            ["Reward source", "Rewards originate from the applicable network or provider according to the product terms."],
            ["APR and APY", "APR describes annualized simple rates. APY includes compounding only where the product supports it."],
            ["Flexible and locked", "Flexible products may allow redemption according to published conditions. Locked products have defined durations."],
            ["Staking risks", "Blockchain staking can involve unbonding periods, network conditions, slashing and price volatility."],
          ].map(([title, copy]) => <article key={title}><ShieldCheck size={17}/><span><strong>{tx(title)}</strong><small>{tx(copy)}</small></span></article>)}
        </div>
      </section>

      <section className="earn-content-section earn-faq">
        <SectionHeading eyebrow="FAQ" title="Frequently asked questions" copy="Important details about ExaEarn Earn products."/>
        <div>
          {[
            ["What is ExaEarn Earn?", "ExaEarn Earn provides access to supported staking and reward products when backend availability and account eligibility allow."],
            ["How does ExaEarn Earn work?", "Choose a product, review its terms, authenticate, and confirm a subscription through the protected dashboard flow."],
            ["What is the difference between Flexible and Locked Earn?", "Flexible products follow published redemption conditions. Locked products have defined durations and redemption requirements."],
            ["What is cryptocurrency staking?", "Staking commits eligible assets to supported network operations and may produce rewards under network-specific conditions."],
            ["How are earning rewards calculated?", "The calculator uses principal × APR × duration days ÷ 365 for simple annualized products."],
            ["What is APR?", "APR is the annualized percentage rate shown for the product. It is not a guarantee."],
            ["Can I redeem before maturity?", "Only if the product's published terms permit early redemption."],
            ["When will I receive rewards?", "Reward timing follows the product's published distribution schedule."],
            ["What is EXA Staking?", "EXA Staking is available only when the existing ExaToken staking product is enabled and operational."],
            ["What are the risks?", "Digital assets can fluctuate in value, and staking can involve unbonding, liquidity, provider and slashing risks."],
          ].map(([question, answer]) => <details key={question}><summary>{tx(question)}<ChevronDown size={16}/></summary><p>{tx(answer)}</p></details>)}
        </div>
      </section>

      <section className="earn-final">
        <div><span>{tx("GET STARTED")}</span><h2>{tx("Unlock More Possibilities with ExaEarn Earn")}</h2><p>{tx("Explore available cryptocurrency earning and staking opportunities through one unified platform.")}</p></div>
        <div><a href={appUrl("/register?returnTo=/earn")}>{tx("Create an Account")}<ArrowRight size={15}/></a><a href={appUrl("/login?returnTo=/earn")}>{tx("Sign In")}</a></div>
      </section>

      {selectedProduct ? (
        <ProductDetailsModal
          product={selectedProduct}
          asset={assetFor(selectedProduct.symbol)}
          onClose={() => setSelectedProduct(null)}
          authUrl={(page) => authUrl(selectedProduct, page)}
        />
      ) : null}
    </div>
  );
}
