import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, BadgeInfo, Check, CircleDollarSign, Clock3, HelpCircle, LoaderCircle, RefreshCw, ShieldCheck, WalletCards } from "lucide-react";
import "./fees.css";

type FeeRule = {
  rule_uuid: string;
  version: number;
  product: string;
  operation: string;
  fee_type: string;
  value: string;
  fixed_value: string;
  percentage_bps: string;
  spread_bps: string;
  min_fee: string | null;
  max_fee: string | null;
  currency: string | null;
  asset: string | null;
  network: string | null;
  market_symbol: string | null;
  country: string | null;
  precedence_scope: string;
  effective_from: string | null;
  effective_until: string | null;
  public_disclosure_confirmed: boolean;
};

type Market = { symbol: string; can_trade?: boolean; market_type?: string; status?: string };
type Props = { apiUrl: (path: string) => string; siteHref: (path: string) => string; appUrl: (path: string) => string };

const categories = [
  { id: "trading", label: "Trading", description: "Maker and taker rates are read from currently effective public fee configuration. Market or regional rules may differ.", products: ["SPOT", "FUTURES"], icon: CircleDollarSign },
  { id: "convert", label: "Convert", description: "Any applicable charge or spread is confirmed with the conversion quote before you submit.", products: ["CONVERT"], icon: RefreshCw },
  { id: "p2p", label: "P2P", description: "Fees can depend on the published P2P rule and the selected offer. Payment providers may separately charge for their services.", products: ["P2P"], icon: ShieldCheck },
  { id: "deposits", label: "Deposits", description: "Available routes and any provider or network charge are shown by the applicable deposit flow. No general deposit rate is published here unless configured below.", products: ["FIAT", "FIAT_DEPOSIT"], operations: ["DEPOSIT_FEE", "FEE"], icon: WalletCards },
  { id: "withdrawals", label: "Withdrawals", description: "Platform charges and blockchain network costs are separate. The authenticated withdrawal review shows the current route and asset-specific quote.", products: ["WITHDRAWAL", "FIAT"], operations: ["FEE", "NETWORK_FEE", "PLATFORM_FEE", "WITHDRAWAL_FEE"], icon: ArrowRight },
  { id: "payments", label: "Payments & transfers", description: "ExaPay, card, and transfer charges depend on the selected product, provider and route. Review any charge before authorizing a transaction.", products: ["EXAPAY", "EXACARD", "TRANSFER"], icon: CircleDollarSign },
  { id: "gift-cards", label: "Gift cards", description: "Rates, denominations and charges can vary by provider, region and card. The final transaction quote is shown before purchase or sale.", products: ["GIFTCARD"], icon: WalletCards },
  { id: "business", label: "Business & other services", description: "Listing, institutional and other commercial terms are subject to review. Contact the relevant team for a current proposal.", products: ["LISTING", "INSTITUTIONAL", "OTC", "STAKING", "EXAAI"], icon: BadgeInfo },
];

function rowsFromResponse(payload: any): any[] {
  const data = payload?.data;
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function formatAmount(value: string | number | null | undefined, currency = ""): string {
  if (value == null || value === "") return "";
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return `${value} ${currency}`.trim();
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(numeric)}${currency ? ` ${currency}` : ""}`;
}

function feeValue(rule: FeeRule): string {
  const rateBps = Number(rule.percentage_bps || 0);
  const spreadBps = Number(rule.spread_bps || 0);
  const fixed = Number(rule.fixed_value || (rule.fee_type.toUpperCase() === "FIXED" ? rule.value : 0) || 0);
  const currency = rule.currency || rule.asset || "";
  const pieces: string[] = [];
  if (rateBps > 0) pieces.push(`${new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format(rateBps / 100)}%`);
  if (spreadBps > 0) pieces.push(`${new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format(spreadBps / 100)}% spread`);
  if (fixed > 0) pieces.push(formatAmount(String(fixed), currency));
  if (!pieces.length) return rule.public_disclosure_confirmed ? "No platform fee configured" : "Not yet published";
  if (["TIERED", "DYNAMIC"].includes(rule.fee_type.toUpperCase())) return "Tiered — confirm in your quote";
  if (rule.min_fee != null || rule.max_fee != null) {
    const floor = rule.min_fee != null ? `min ${formatAmount(rule.min_fee, currency)}` : "";
    const cap = rule.max_fee != null ? `max ${formatAmount(rule.max_fee, currency)}` : "";
    pieces.push([floor, cap].filter(Boolean).join(" · "));
  }
  return pieces.join(" + ");
}

function ruleLabel(rule: FeeRule): string {
  const operation = rule.operation.replaceAll("_", " ").toLowerCase();
  const title = operation.includes("maker") ? "Maker" : operation.includes("taker") ? "Taker" : operation.replace(/\b\w/g, (letter) => letter.toUpperCase());
  const dimensions = [rule.market_symbol, rule.asset || rule.currency, rule.network, rule.country].filter(Boolean);
  return `${title}${dimensions.length ? ` · ${dimensions.join(" · ")}` : ""}`;
}

export default function FeesPricingPage({ apiUrl, siteHref, appUrl }: Props) {
  const [rules, setRules] = useState<FeeRule[]>([]);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [pricingAuthoritative, setPricingAuthoritative] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [activeCategory, setActiveCategory] = useState("trading");
  const [market, setMarket] = useState("");
  const [orderType, setOrderType] = useState<"MAKER_FEE" | "TAKER_FEE">("TAKER_FEE");
  const [amount, setAmount] = useState("");
  const [estimate, setEstimate] = useState<any>(null);
  const [estimateError, setEstimateError] = useState("");
  const [estimating, setEstimating] = useState(false);

  const load = async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [feeResponse, marketResponse] = await Promise.allSettled([
        fetch(apiUrl("/api/v1/pricing/fees?per_page=100"), { headers: { Accept: "application/json" }, credentials: "omit" }),
        fetch(apiUrl("/api/v1/market/tickers"), { headers: { Accept: "application/json" }, credentials: "omit" }),
      ]);
      if (feeResponse.status === "rejected" || !feeResponse.value.ok) throw new Error("Current published pricing is temporarily unavailable.");
      const feePayload = await feeResponse.value.json();
      const liveRules = rowsFromResponse(feePayload) as FeeRule[];
      const authoritative = feePayload?.pricing_status?.public_rates_authoritative === true;
      setPricingAuthoritative(authoritative);
      setRules(authoritative ? liveRules : []);
      if (marketResponse.status === "fulfilled" && marketResponse.value.ok) {
        const marketPayload = await marketResponse.value.json();
        const activeMarkets = rowsFromResponse(marketPayload)
          .filter((row: Market) => row?.can_trade !== false && String(row.market_type || "spot").toLowerCase() === "spot")
          .map((row: Market) => String(row.symbol || "").replaceAll("_", "/").replaceAll("-", "/"))
          .filter(Boolean);
        setMarkets([...new Set(activeMarkets)].map((symbol) => ({ symbol })));
      } else setMarkets([]);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : "Current published pricing is temporarily unavailable.");
      setRules([]);
    } finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, [apiUrl]);
  useEffect(() => { if (markets.length && !markets.some((item) => item.symbol === market)) setMarket(markets[0].symbol); }, [markets, market]);

  const tradingRules = useMemo(() => rules.filter((rule) => rule.product === "SPOT" && ["MAKER_FEE", "TAKER_FEE"].includes(rule.operation)), [rules]);
  const quoteAsset = market.includes("/") ? market.split("/").at(-1) || "" : "";

  const calculate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setEstimate(null);
    setEstimateError("");
    if (!market || !amount || Number(amount) <= 0) { setEstimateError("Choose a live market and enter an amount greater than zero."); return; }
    if (!tradingRules.some((rule) => rule.operation === orderType && (!rule.market_symbol || rule.market_symbol === market))) {
      setEstimateError("No public fee rule is available for this order type and market. Check the fee shown in the authenticated order review.");
      return;
    }
    setEstimating(true);
    try {
      const response = await fetch(apiUrl("/api/v1/pricing/preview"), {
        method: "POST", credentials: "omit", headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ product: "SPOT", operation: orderType, amount, market_symbol: market, asset: quoteAsset || undefined, currency: quoteAsset || undefined }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "A server fee estimate is not available for this selection.");
      setEstimate(payload?.data?.data ?? payload?.data ?? payload);
    } catch (cause) { setEstimateError(cause instanceof Error ? cause.message : "A server fee estimate is not available for this selection."); }
    finally { setEstimating(false); }
  };

  const rulesFor = (productSet: string[], operationSet?: string[]) => rules.filter((rule) => productSet.includes(rule.product) && (!operationSet || operationSet.includes(rule.operation)));

  return <div className="fees-page">
    <section className="fees-hero">
      <div className="fees-hero-orbit" aria-hidden="true"><i/><i/><i/><span>EXA</span></div>
      <div className="fees-hero-content">
        <p className="fees-eyebrow">CLEAR PRICING. CONSIDERED TRADES.</p>
        <h1>Know what applies<br/><em>before you confirm.</em></h1>
        <p className="fees-hero-lead">Review currently published ExaEarn fee rules, understand where network or provider charges fit, and estimate a Spot trading fee from the pricing service.</p>
        <div className="fees-hero-actions"><a href="#fee-schedule" className="fees-primary">Explore fee schedule <ArrowRight size={16}/></a><a href="#calculator" className="fees-secondary">Estimate a Spot fee</a></div>
        <p className="fees-hero-note"><ShieldCheck size={15}/> Your final fee is shown in the authenticated order or transaction review.</p>
      </div>
      <div className="fees-hero-stamp"><span>EXAEARN</span><strong>PRICING</strong><small>Effective rules · live lookup</small></div>
    </section>

    <section className="fees-principles" aria-label="Pricing principles">
      <article><span>01</span><div><strong>Published rules only</strong><p>Rates shown here come from active public fee configuration.</p></div></article>
      <article><span>02</span><div><strong>Separate charge sources</strong><p>Platform, network and third-party costs are identified separately.</p></div></article>
      <article><span>03</span><div><strong>Confirm before action</strong><p>Quotes and order reviews remain the source for your final amount.</p></div></article>
    </section>

    <section className="fees-calculator" id="calculator">
      <div className="fees-calculator-copy"><p className="fees-eyebrow">SPOT FEE ESTIMATOR</p><h2>A quick estimate.<br/><em>Calculated server-side.</em></h2><p>Uses the published Spot pricing rule for your selected market and maker/taker order type. This estimate does not include any network, provider or other charge unless the selected transaction quote lists it separately.</p><div className="fees-safety-line"><Clock3 size={16}/> An estimate is not a quote or a guarantee of execution cost.</div></div>
      <form className="fees-calc-form" onSubmit={calculate}>
        <label>Spot market<select value={market} onChange={(event) => setMarket(event.target.value)} disabled={!markets.length}><option value="">{markets.length ? "Choose a market" : "Market list unavailable"}</option>{markets.map((item) => <option key={item.symbol} value={item.symbol}>{item.symbol}</option>)}</select></label>
        <label>Order role<select value={orderType} onChange={(event) => setOrderType(event.target.value as typeof orderType)}><option value="TAKER_FEE">Taker</option><option value="MAKER_FEE">Maker</option></select></label>
        <label className="fees-amount-field">Order notional <div><input inputMode="decimal" type="number" min="0.00000001" step="any" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Enter amount" required/><span>{quoteAsset || "—"}</span></div></label>
        <button type="submit" disabled={estimating || loading || !market}>{estimating ? <><LoaderCircle className="fees-spin" size={16}/> Calculating</> : <>Calculate estimate <ArrowRight size={16}/></>}</button>
        {estimateError ? <p className="fees-calc-error" role="alert">{estimateError}</p> : null}
        {estimate ? <div className="fees-estimate" role="status"><div><span>Estimated platform fee</span><strong>{formatAmount(estimate.fee_amount, estimate.currency || quoteAsset)}</strong></div><dl><div><dt>Order notional</dt><dd>{formatAmount(estimate.gross_amount, estimate.currency || quoteAsset)}</dd></div><div><dt>Effective fee rate</dt><dd>{formatAmount(estimate.effective_rate_bps, "bps")}</dd></div><div><dt>Configured spread</dt><dd>{formatAmount(estimate.spread_bps, "bps")}</dd></div><div><dt>Configured fixed component</dt><dd>{formatAmount(estimate.fixed_fee, estimate.currency || quoteAsset)}</dd></div><div><dt>Rule version</dt><dd>{estimate.rule_version ?? "Current"}</dd></div><div><dt>Estimated net</dt><dd>{formatAmount(estimate.net_amount, estimate.currency || quoteAsset)}</dd></div></dl><small>Calculated by ExaEarn’s pricing service. The effective rate reflects the resulting fee, including configured tiers and limits. Confirm the fee shown in the order review.</small></div> : null}
      </form>
    </section>

    <section className="fees-schedule" id="fee-schedule">
      <div className="fees-section-heading"><div><p className="fees-eyebrow">FEES BY SERVICE</p><h2>One place to understand the charges.</h2><p>Values update from currently effective public pricing rules. A missing or unconfirmed rate is labelled instead of assumed.</p></div><button type="button" onClick={() => void load()} disabled={loading} aria-label="Refresh fee schedule"><RefreshCw size={16}/> Refresh</button></div>
      <nav className="fees-category-nav" aria-label="Fee categories">{categories.map(({ id, label, icon: Icon }) => <a key={id} className={activeCategory === id ? "is-active" : ""} href={`#fee-${id}`} onClick={() => setActiveCategory(id)}><Icon size={16}/>{label}</a>)}</nav>
      {!loading && !loadError && !pricingAuthoritative ? <div className="fees-load-error" role="status"><span>Central pricing is disabled or in shadow mode. Public rates and estimates are withheld until they match the pricing used for active transactions.</span></div> : null}
      {loading ? <div className="fees-loading" role="status"><LoaderCircle className="fees-spin"/> Loading published pricing…</div> : null}
      {loadError ? <div className="fees-load-error" role="alert"><span>{loadError} Fees without a verified public rate remain unpublished.</span><button type="button" onClick={() => void load()}>Retry</button></div> : null}
      {!loading ? <div className="fees-category-list">{categories.map((category) => {
        const matches = rulesFor(category.products, category.operations);
        return <article className="fees-category" id={`fee-${category.id}`} key={category.id}>
          <div className="fees-category-intro"><span className="fees-category-icon"><category.icon size={19}/></span><div><h3>{category.label}</h3><p>{category.description}</p></div></div>
          <div className="fees-category-data">
            {matches.length ? matches.map((rule) => <div className="fees-rule-row" key={rule.rule_uuid}><div><strong>{ruleLabel(rule)}</strong><small>{rule.precedence_scope === "COUNTRY" ? "Regional rule" : "Public product rule"}{rule.effective_from ? ` · Effective ${new Date(rule.effective_from).toLocaleDateString()}` : ""}</small></div><b>{feeValue(rule)}</b></div>) : <div className="fees-unpublished"><span>Not yet published</span><small>{category.id === "business" ? "Contact ExaEarn for current commercial terms." : "Any applicable amount is shown in the product quote or transaction review."}</small></div>}
            {category.id === "withdrawals" ? <div className="fees-charge-source"><span>Blockchain network fee</span><strong>Variable · shown in withdrawal review</strong><p>This network charge is distinct from any ExaEarn platform fee.</p></div> : null}
            {category.id === "payments" || category.id === "p2p" || category.id === "gift-cards" ? <div className="fees-charge-source"><span>Provider charges</span><strong>May apply by provider or route</strong><p>Third-party charges are not ExaEarn platform fees and are disclosed in the applicable flow where available.</p></div> : null}
          </div>
        </article>;
      })}</div> : null}
    </section>

    <section className="fees-disclosure-grid">
      <article><HelpCircle size={19}/><h2>How rates are applied</h2><p>Published rules can vary by product, order role, market, asset and region. Account-specific or contractual pricing is shown in the authenticated transaction flow and is not displayed as a public rate.</p></article>
      <article><ShieldCheck size={19}/><h2>Existing transactions</h2><p>Fee changes apply according to their effective time. Orders and completed transactions retain the fee details recorded with their own quote or transaction snapshot.</p></article>
      <article><Check size={19}/><h2>Before you proceed</h2><p>Review your final fee, exchange rate, network cost and provider charge in the transaction confirmation. An estimate on this page is informational only.</p></article>
    </section>

    <section className="fees-final-links"><div><p className="fees-eyebrow">NEED MORE DETAIL?</p><h2>Read the terms that apply.</h2></div><nav aria-label="Related policies"><a href={siteHref("/terms")}>Terms of Service <ArrowRight size={15}/></a><a href={siteHref("/risk-disclosure")}>Risk Disclosure <ArrowRight size={15}/></a><a href={siteHref("/support")}>Support <ArrowRight size={15}/></a></nav><a className="fees-create-account" href={appUrl("/register")}>Create an ExaEarn account <ArrowRight size={16}/></a></section>
    <p className="fees-page-footnote"><HelpCircle size={14}/> Fees, spreads, limits, provider costs and availability may vary by asset, market, region and service. Always use the final amount shown by the relevant ExaEarn flow.</p>
  </div>;
}

