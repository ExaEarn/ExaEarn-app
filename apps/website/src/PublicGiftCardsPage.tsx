import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowRight,
  Calculator,
  Check,
  ChevronDown,
  CreditCard,
  Gamepad2,
  Globe2,
  Info,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Wallet,
  X,
} from "lucide-react";
import { tx } from "./i18n";
import "./styles/gift-cards.css";

type Props = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
};

type InventoryItem = {
  id?: number;
  brand?: string;
  brandName?: string;
  denomination?: number;
  card_type?: string;
  provider?: string;
  amount?: number | string;
  card_value?: number | string;
  currency?: string;
  status?: string;
  available?: boolean;
  metadata?: Record<string, unknown>;
};

type RateItem = {
  brand?: string;
  card_type?: string;
  rate?: number | string;
  rate_to_usdt?: number | string;
  currency?: string;
  min_value?: number | string;
  max_value?: number | string;
  active?: boolean;
  last_updated?: string;
};

function extractRows(payload: unknown): unknown[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const nested = (data as { data?: unknown }).data;
    if (Array.isArray(nested)) return nested;
  }
  return [];
}

function SectionHeading({ eyebrow, title, copy, action }: { eyebrow: string; title: string; copy: string; action?: ReactNode }) {
  return (
    <div className="gift-section-heading">
      <div><span>{tx(eyebrow)}</span><h2>{tx(title)}</h2><p>{tx(copy)}</p></div>
      {action ? <div className="gift-section-action">{action}</div> : null}
    </div>
  );
}

function BrandMark({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.includes("amazon")) return <ShoppingBag size={24}/>;
  if (lower.includes("steam") || lower.includes("play")) return <Gamepad2 size={24}/>;
  if (lower.includes("google")) return <Smartphone size={24}/>;
  if (lower.includes("apple") || lower.includes("itunes")) return <Smartphone size={24}/>;
  return <CreditCard size={24}/>;
}

function GiftCardArtwork({ name }: { name: string }) {
  const lower = name.toLowerCase();
  const accent = lower.includes("amazon") ? "#FF9900" : lower.includes("steam") ? "#66C0F4" : lower.includes("google") ? "#4285F4" : lower.includes("apple") ? "#BFC6D1" : "#E8B94F";
  return (
    <div className="gift-art" style={{ "--gift-brand": accent } as CSSProperties} aria-label={tx("Official brand artwork for {{brand}}", { brand: name })}>
      <div className="gift-art-grid"/>
      <div className="gift-art-chip"><BrandMark name={name}/></div>
      <strong>{name}</strong>
      <span>EXAEARN</span>
    </div>
  );
}

export default function PublicGiftCardsPage({ apiBaseUrl, appUrl }: Props) {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [rates, setRates] = useState<RateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All Cards");
  const [country, setCountry] = useState("All countries");
  const [currency, setCurrency] = useState("All currencies");
  const [sort, setSort] = useState("name");
  const [tradeTab, setTradeTab] = useState<"buy" | "sell">("buy");
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [faceValue, setFaceValue] = useState("50");
  const [quantity, setQuantity] = useState(1);
  const [activeNav, setActiveNav] = useState("overview");

  useEffect(() => {
    const controller = new AbortController();
    const base = apiBaseUrl.replace(/\/+$/, "");
    const fetchFirstAvailable = async (paths: string[]) => {
      for (const path of paths) {
        try {
          const response = await fetch(`${base}${path}`, { headers: { Accept: "application/json" }, signal: controller.signal });
          if (response.ok) return response;
        } catch (loadError) {
          if (loadError instanceof DOMException && loadError.name === "AbortError") throw loadError;
        }
      }
      return null;
    };
    Promise.allSettled([
      fetchFirstAvailable(["/api/giftcard/inventory?per_page=100", "/api/giftcards/inventory?per_page=100"]),
      fetchFirstAvailable(["/api/giftcard/rates", "/api/giftcards/rates"]),
    ]).then(async ([inventoryResult, rateResult]) => {
      let nextInventory: InventoryItem[] = [];
      let nextRates: RateItem[] = [];
      if (inventoryResult.status === "fulfilled" && inventoryResult.value?.ok) {
        try {
          nextInventory = extractRows(await inventoryResult.value.json()) as InventoryItem[];
        } catch { /* unavailable */ }
      }
      if (rateResult.status === "fulfilled" && rateResult.value?.ok) {
        try {
          nextRates = extractRows(await rateResult.value.json()) as RateItem[];
        } catch { /* unavailable */ }
      }
      setInventory(nextInventory);
      setRates(nextRates);
      setError(nextInventory.length || nextRates.length ? "" : "The gift-card catalogue and indicative rates are temporarily unavailable.");
      setLoading(false);
    });
    return () => controller.abort();
  }, [apiBaseUrl]);

  useEffect(() => {
    const ids = ["overview", "marketplace", "trade", "calculator", "buying", "selling", "redeem", "faqs"];
    const sections = ids.map((id) => document.getElementById(id)).filter((section): section is HTMLElement => Boolean(section));
    if (!sections.length || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible?.target.id) setActiveNav(visible.target.id);
    }, { rootMargin: "-20% 0px -65% 0px", threshold: [0.1, 0.25, 0.5] });
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const close = (event: KeyboardEvent) => event.key === "Escape" && setSelectedItem(null);
    if (selectedItem) window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [selectedItem]);

  const brands = useMemo(() => {
    const fromInventory = inventory.map((item) => item.brand || item.card_type || item.provider).filter((value): value is string => Boolean(value));
    const fromRates = rates.map((item) => item.brand || item.card_type).filter((value): value is string => Boolean(value));
    return [...new Set([...fromInventory, ...fromRates].map((value) => value.trim()))].sort((a, b) => a.localeCompare(b));
  }, [inventory, rates]);

  const countryOptions = useMemo(() => {
    const values = inventory.flatMap((item) => {
      const metadata = item.metadata || {};
      const candidates = [metadata.country, metadata.region, metadata.countries];
      return candidates.flatMap((value) => Array.isArray(value) ? value.map(String) : value ? [String(value)] : []);
    });
    return [...new Set(values)].sort();
  }, [inventory]);

  const currencyOptions = useMemo(() => {
    return [...new Set(inventory.map((item) => String(item.currency || "").trim().toUpperCase()).filter(Boolean))].sort();
  }, [inventory]);

  const products = useMemo(() => {
    const catalogue = inventory.map((item) => {
      const name = item.brand || item.card_type || item.provider || "Gift Card";
      const value = Number(item.card_value ?? item.amount ?? 0);
      return { ...item, brandName: name, denomination: value };
    });
    const query = search.trim().toLowerCase();
    const filtered = catalogue.filter((item) => {
      const matchesSearch = !query || item.brandName.toLowerCase().includes(query);
      const matchesCurrency = currency === "All currencies" || String(item.currency || "").toUpperCase() === currency;
      const metadata = item.metadata || {};
      const itemCountries = [metadata.country, metadata.region, metadata.countries].flatMap((value) =>
        Array.isArray(value) ? value.map(String) : value ? [String(value)] : []
      );
      const matchesCountry = country === "All countries" || itemCountries.some((value) => value.toLowerCase() === country.toLowerCase());
      const matchesCategory = category === "All Cards" || (() => {
        const name = item.brandName.toLowerCase();
        if (category === "Shopping") return /amazon|ebay|walmart|shop|store/.test(name);
        if (category === "Gaming") return /steam|playstation|xbox|roblox|game/.test(name);
        if (category === "Entertainment") return /netflix|spotify|apple music|hulu|disney/.test(name);
        if (category === "Food & Dining") return /uber eats|doordash|deliveroo|restaurant|dining/.test(name);
        if (category === "Travel") return /uber|airbnb|booking|travel|airline/.test(name);
        if (category === "Lifestyle") return /airbnb|walmart|lifestyle|fashion/.test(name);
        if (category === "Digital Services") return /google|apple|itunes|paypal|digital/.test(name);
        return true;
      })();
      return matchesSearch && matchesCurrency && matchesCountry && matchesCategory;
    });
    return filtered.sort((a, b) => sort === "value-low" ? a.denomination - b.denomination : sort === "value-high" ? b.denomination - a.denomination : a.brandName.localeCompare(b.brandName));
  }, [inventory, search, currency, country, category, sort]);

  const selectedBrand = brands[0] || "";
  const [brand, setBrand] = useState("");
  useEffect(() => { if (!brand && selectedBrand) setBrand(selectedBrand); }, [brand, selectedBrand]);
  const selectedRate = rates.find((item) => (item.brand || item.card_type || "").toLowerCase() === brand.toLowerCase() && item.active !== false);
  const selectedInventory = inventory.find((item) => (item.brand || item.card_type || item.provider || "").toLowerCase() === brand.toLowerCase());
  const availableDenominations = [...new Set(inventory
    .filter((item) => (item.brand || item.card_type || item.provider || "").toLowerCase() === brand.toLowerCase())
    .map((item) => Number(item.card_value ?? item.amount ?? 0))
    .filter((value) => value > 0))].sort((a, b) => a - b);
  useEffect(() => {
    if (availableDenominations.length && !availableDenominations.some((value) => String(value) === faceValue)) {
      setFaceValue(String(availableDenominations[0]));
    }
  }, [availableDenominations, faceValue]);
  const faceNumber = Number(faceValue);
  const sellRate = Number(selectedRate?.rate ?? 0);
  const indicativePayout = faceNumber > 0 && sellRate > 0 ? faceNumber * sellRate : null;
  const buyDenomination = Number(selectedInventory?.card_value ?? selectedInventory?.amount ?? 0);
  const buyRate = Number(selectedRate?.rate_to_usdt ?? selectedRate?.rate ?? 0);
  const indicativeCost = buyDenomination > 0 && buyRate > 0 ? (buyDenomination / buyRate) * quantity : null;

  const authParams = (action: "buy" | "sell" | "redeem") => {
    const params = new URLSearchParams({ returnTo: "/gift-cards", action, brand, country, faceValue, quantity: String(quantity) });
    try { sessionStorage.setItem("exaearn.giftcard.selection", JSON.stringify({ action, brand, country, currency, faceValue, quantity })); } catch { /* URL state remains authoritative */ }
    return appUrl(`/login?${params.toString()}`);
  };

  const scrollTo = (id: string) => {
    setActiveNav(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const nav = [
    ["overview", "Overview"], ["marketplace", "Buy Gift Cards"], ["trade", "Sell Gift Cards"],
    ["calculator", "Check Rates"], ["redeem", "Redeem"], ["buying", "How It Works"], ["faqs", "FAQs"],
  ];

  return (
    <div className="gift-page">
      <nav className="gift-product-nav" aria-label={tx("Gift Cards product navigation")}>
        {nav.map(([id, label]) => <button key={id} type="button" className={activeNav === id ? "active" : ""} onClick={() => scrollTo(id)}>{tx(label)}</button>)}
      </nav>

      <section className="gift-hero" id="overview">
        <div>
          <span>{tx("EXAEARN GIFT CARD MARKETPLACE")}</span>
          <h1>{tx("Your Favorite Brands. Endless Possibilities.")}</h1>
          <p>{tx("Discover, buy and sell supported digital gift cards through one connected financial marketplace.")}</p>
          <div><button type="button" onClick={() => scrollTo("marketplace")}>{tx("Buy Gift Cards")}<ArrowRight size={16}/></button><button type="button" onClick={() => scrollTo("trade")}>{tx("Sell Gift Cards")}</button></div>
        </div>
        <div className="gift-hero-cards" aria-label={tx("Illustrative gift card artwork")}>
          {(brands.length ? brands.slice(0, 3) : ["Gift Cards"]).map((name, index) => (
            <div key={name} className={`gift-card-tile gift-card-${index + 1}`}>
              <BrandMark name={name}/>
              <strong>{name}</strong>
              <small>GIFT CARD</small>
            </div>
          ))}
        </div>
      </section>

      <section className="gift-marketplace" id="marketplace">
        <SectionHeading eyebrow="MARKETPLACE" title="Explore Gift Cards" copy="Browse the catalogue published by the configured gift-card service." action={<button type="button" className="gift-view-all" onClick={() => { setSearch(""); setCategory("All Cards"); setCountry("All countries"); setCurrency("All currencies"); setSort("name"); }}>{tx("View All Brands")}<ArrowRight size={14}/></button>}/>
        <div className="gift-toolbar">
          <label><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tx("Search gift cards")}/></label>
          <select aria-label={tx("Country")} value={country} onChange={(event) => setCountry(event.target.value)}><option>All countries</option>{countryOptions.map((value) => <option key={value}>{value}</option>)}</select>
          <select aria-label={tx("Currency")} value={currency} onChange={(event) => setCurrency(event.target.value)}><option>All currencies</option>{(currencyOptions.length ? currencyOptions : ["NGN","USDT","USD","EUR","GBP","ZAR","GHS","KES","USDC"]).map((code) => <option key={code}>{code}</option>)}</select>
          <select aria-label={tx("Sort by")} value={sort} onChange={(event) => setSort(event.target.value)}><option value="name">Sort: Brand</option><option value="value-low">Lowest value</option><option value="value-high">Highest value</option></select>
        </div>
        <div className="gift-category-nav" aria-label={tx("Gift card categories")}>{["All Cards","Shopping","Gaming","Entertainment","Food & Dining","Travel","Lifestyle","Digital Services"].map((item) => <button key={item} type="button" className={category === item ? "active" : ""} onClick={() => setCategory(item)}>{tx(item)}</button>)}</div>
        {loading ? <p className="gift-state">{tx("Loading gift-card catalogue…")}</p> : error && !products.length ? <p className="gift-state is-error">{tx(error)}</p> : !products.length ? <p className="gift-state">{tx("No supported gift cards are currently available.")}</p> : (
          <div className="gift-grid">
            {products.map((item) => {
              const name = item.brandName;
              return (
                <article key={`${name}-${item.id || item.denomination}`}>
                  <GiftCardArtwork name={name}/>
                  <div className="gift-card-body"><small>{tx("DIGITAL GIFT CARD")}</small><h3>{name}</h3><p>{item.currency || "Currency"} · {item.metadata && typeof item.metadata === "object" ? "Configured product" : "Provider catalogue"}</p><strong>{item.denomination ? `${item.currency || "USD"} ${item.denomination.toLocaleString()}` : tx("Denomination unavailable")}</strong><button type="button" onClick={() => setSelectedItem(item)}>{tx("View Details")}<ArrowRight size={14}/></button></div>
                </article>
              );
            })}
          </div>
        )}
        {brands.length ? <section className="gift-popular"><h3>{tx("Popular Brands")}</h3><div>{brands.slice(0, 12).map((name) => <button type="button" key={name} onClick={() => setSearch(name)}><BrandMark name={name}/><span>{name}</span></button>)}</div></section> : null}
      </section>

      <section className="gift-trade" id="trade">
        <SectionHeading eyebrow="BUY OR SELL" title="Trade Gift Cards With Ease" copy="Preserve the selected parameters, then authenticate before any secure transaction action."/>
        <div>
          <aside>
            <h3>{tx("Supported digital commerce")}</h3>
            {[
              ["International brands", "Only brands returned by the configured provider or inventory service."],
              ["Available denominations", "Use server-published values and regional restrictions."],
              ["Transparent transactions", "Provider conditions and fees remain visible."],
              ["Unified wallet", "Authenticated purchases and payouts use the ExaEarn wallet."],
            ].map(([title, copy]) => <div key={title}><Check size={17}/><span><strong>{tx(title)}</strong><small>{tx(copy)}</small></span></div>)}
          </aside>
          <article className="gift-trade-card">
            <div className="gift-trade-tabs"><button type="button" className={tradeTab === "buy" ? "active" : ""} onClick={() => setTradeTab("buy")}>{tx("Buy")}</button><button type="button" className={tradeTab === "sell" ? "active" : ""} onClick={() => setTradeTab("sell")}>{tx("Sell")}</button></div>
            {tradeTab === "buy" ? (
              <>
                <label><span>{tx("Brand")}</span><select value={brand} onChange={(event) => setBrand(event.target.value)}>{brands.map((name) => <option key={name}>{name}</option>)}</select></label>
                <label><span>{tx("Country")}</span><select value={country} onChange={(event) => setCountry(event.target.value)}><option>All countries</option>{countryOptions.map((value) => <option key={value}>{value}</option>)}</select></label>
                <label><span>{tx("Currency")}</span><select value={selectedInventory?.currency || "USD"} onChange={() => undefined}><option>{selectedInventory?.currency || "USD"}</option></select></label>
                <label><span>{tx("Denomination")}</span><select value={faceValue} onChange={(event) => setFaceValue(event.target.value)}>{(availableDenominations.length ? availableDenominations : [buyDenomination || 50]).map((value) => <option key={value} value={value}>{value} {selectedInventory?.currency || "USD"}</option>)}</select></label>
                <label><span>{tx("Quantity")}</span><input type="number" min={1} max={100} value={quantity} onChange={(event) => setQuantity(Math.max(1, Math.min(100, Number(event.target.value) || 1)))}/></label>
              </>
            ) : (
              <>
                <label><span>{tx("Brand")}</span><select value={brand} onChange={(event) => setBrand(event.target.value)}>{brands.map((name) => <option key={name}>{name}</option>)}</select></label>
                <label><span>{tx("Country")}</span><select value={country} onChange={(event) => setCountry(event.target.value)}><option>All countries</option>{countryOptions.map((value) => <option key={value}>{value}</option>)}</select></label>
                <label><span>{tx("Card type")}</span><select value={selectedInventory?.card_type || selectedInventory?.provider || "Physical / E-code"} onChange={() => undefined}><option>{selectedInventory?.card_type || selectedInventory?.provider || "Physical / E-code"}</option></select></label>
                <label><span>{tx("Face value")}</span><input value={faceValue} onChange={(event) => setFaceValue(event.target.value)} inputMode="decimal"/></label>
                <label><span>{tx("Payout currency")}</span><select value={currency} onChange={(event) => setCurrency(event.target.value)}>{["USDT","NGN","ZAR","GHS","KES","USD"].map((code) => <option key={code}>{code}</option>)}</select></label>
              </>
            )}
            <div className="gift-trade-summary">
              {tradeTab === "buy" ? <><span>{tx("Estimated cost")}</span><strong>{indicativeCost === null ? "—" : `${indicativeCost.toLocaleString(undefined,{maximumFractionDigits:2})} ${selectedInventory?.currency || "USD"}`}</strong></> : <><span>{tx("Estimated payout")}</span><strong>{indicativePayout === null ? "—" : `${indicativePayout.toLocaleString(undefined,{maximumFractionDigits:2})} ${currency}`}</strong></>}
              <span>{tx("Fees")}</span><strong>{tx("Confirmed before payment")}</strong>
            </div>
            <a href={authParams(tradeTab)}>{tx(tradeTab === "buy" ? "Sign In to Buy" : "Sign In to Sell")}<ArrowRight size={15}/></a>
          </article>
        </div>
      </section>

      <section className="gift-calculator" id="calculator">
        <SectionHeading eyebrow="RATE CALCULATOR" title="Check Your Gift Card Value" copy="Indicative values use active provider rates. This is not a final transaction quote."/>
        <div>
          <label><span>{tx("Brand")}</span><select value={brand} onChange={(event) => setBrand(event.target.value)}>{brands.map((name) => <option key={name}>{name}</option>)}</select></label>
          <label><span>{tx("Currency")}</span><select value={currency} onChange={(event) => setCurrency(event.target.value)}>{["USD","EUR","GBP","NGN","ZAR","GHS","KES","USDT","USDC"].map((code) => <option key={code}>{code}</option>)}</select></label>
          <label><span>{tx("Face value")}</span><input value={faceValue} onChange={(event) => setFaceValue(event.target.value)} inputMode="decimal"/></label>
          <label><span>{tx("Payout currency")}</span><select value={currency} onChange={(event) => setCurrency(event.target.value)}>{["USDT","NGN","USD","EUR","GBP","ZAR","GHS","KES","USDC"].map((code) => <option key={code}>{code}</option>)}</select></label>
        </div>
        <article><Calculator size={22}/><div><small>{tx("INDICATIVE SELLING VALUE")}</small><strong>{indicativePayout === null ? "Unavailable" : `${indicativePayout.toLocaleString(undefined,{maximumFractionDigits:2})} ${currency}`}</strong><p>{tx("Applicable fees and final payout are confirmed by the authenticated backend.")}</p></div></article>
      </section>

      <section className="gift-redeem" id="redeem">
        <SectionHeading eyebrow="REDEMPTION" title="Redeem Your Gift Cards" copy="Only redemption products published by the ExaEarn backend are supported."/>
        <div><ShieldCheck size={28}/><p>{tx("Third-party gift cards cannot be assumed redeemable into ExaEarn unless a supported redemption service is explicitly published.")}</p><a href={authParams("redeem")}>{tx("Sign In to Redeem")}<ArrowRight size={15}/></a></div>
      </section>

      <section className="gift-process" id="buying">
        <SectionHeading eyebrow="HOW IT WORKS" title="Buy Digital Gift Cards in Minutes" copy="A secure purchase flow is completed only after account authentication and server-side confirmation."/>
        <div>{[
          ["01","Choose a Brand","Select a supported gift card and region."],
          ["02","Select an Amount","Choose an available denomination and review the transaction."],
          ["03","Confirm Payment","Authenticate and authorize payment using an eligible funding method."],
          ["04","Receive the Card","Access delivery according to the provider's verified fulfilment process."],
        ].map(([step,title,copy]) => <article key={step}><span>{step}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>)}</div>
      </section>

      <section className="gift-wallet">
        <SectionHeading eyebrow="UNIFIED WALLET" title="One Wallet. More Possibilities." copy="Gift-card transactions connect to account-specific wallet, settlement and payout controls."/>
        <div className="gift-wallet-flow"><span>{tx("ExaEarn Wallet")}<Wallet size={18}/></span><i/><span>{tx("Gift Card Marketplace")}<ShoppingBag size={18}/></span><i/><span>{tx("Buy or Sell")}<ArrowRight size={18}/></span><i/><span>{tx("Supported Digital Value")}<Globe2 size={18}/></span></div>
      </section>

      <section className="gift-benefits">
        <SectionHeading eyebrow="WHY EXAEARN" title="Secure, Transparent Gift Card Commerce" copy="Clear transaction controls and provider-aware status."/>
        <div>
          {[
            [<Globe2 size={20}/>, "Global Brands", "Discover international brands supported by the active provider catalogue."],
            [<Calculator size={20}/>, "Transparent Pricing", "Review server-published rates, fees and estimated payouts."],
            [<Wallet size={20}/>, "Unified Wallet", "Use eligible ExaEarn funding and payout configurations."],
            [<ShieldCheck size={20}/>, "Secure Transactions", "Sensitive submissions remain authenticated and backend-controlled."],
          ].map(([icon,title,copy]) => <article key={String(title)}><span>{icon}</span><h3>{tx(String(title))}</h3><p>{tx(String(copy))}</p></article>)}
        </div>
      </section>

      <section className="gift-faq" id="faqs">
        <SectionHeading eyebrow="FAQ" title="Frequently Asked Questions" copy="Answers are limited to verified ExaEarn gift-card capabilities."/>
        <div>{[
          ["What is ExaEarn Gift Cards?","ExaEarn Gift Cards is a provider-aware buy, sell and redemption interface connected to account-protected backend services."],
          ["How do I buy gift cards?","Choose a supported brand and denomination, authenticate, review the server-calculated quote and confirm."],
          ["How do I sell gift cards?","Select the brand and face value, authenticate and submit the card through the secure authenticated interface."],
          ["How are rates calculated?","Rates come from active provider or portfolio data. Public pages show estimates, while the backend confirms final fees and payout."],
          ["Can I receive payouts in NGN or crypto?","Supported payout assets and currencies depend on the active backend configuration."],
          ["How long does verification take?","Verification timing depends on provider and fraud-review controls and is not guaranteed."],
          ["What happens if a card is rejected?","Rejected cards are handled according to the submission status, verification result and transaction terms."],
          ["Are gift cards region-locked?","Availability and redemption restrictions are product- and region-specific."],
          ["Can I redeem directly?","Only if a supported redemption flow is published by the backend."],
          ["Where can I view transaction history?","Authenticated transaction history is available in the ExaEarn Gift Cards dashboard."],
        ].map(([question,answer]) => <details key={question}><summary>{tx(question)}<ChevronDown size={16}/></summary><p>{tx(answer)}</p></details>)}</div>
      </section>

      <section className="gift-final">
        <div><span>{tx("YOUR NEXT BRAND")}</span><h2>{tx("Your Favorite Brands Are One Step Away")}</h2><p>{tx("Explore digital gift cards and more possibilities with your ExaEarn account.")}</p></div>
        <div><a className="primary" href={appUrl("/register")}>{tx("Get Started")}<ArrowRight size={15}/></a><a href={appUrl("/login")}>{tx("Sign In")}</a></div>
      </section>

      {selectedItem ? (
        <div className="gift-modal-backdrop" role="presentation" onMouseDown={() => setSelectedItem(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="gift-detail-title" onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" aria-label={tx("Close details")} onClick={() => setSelectedItem(null)}><X size={18}/></button>
            <GiftCardArtwork name={selectedItem.brandName}/>
            <small>{tx("PRODUCT DETAILS")}</small><h2 id="gift-detail-title">{selectedItem.brandName}</h2>
            <dl><div><dt>{tx("Currency")}</dt><dd>{selectedItem.currency || "—"}</dd></div><div><dt>{tx("Denomination")}</dt><dd>{selectedItem.denomination ? `${selectedItem.currency || "USD"} ${selectedItem.denomination}` : "—"}</dd></div><div><dt>{tx("Availability")}</dt><dd>{selectedItem.available === false ? tx("Unavailable") : tx("Provider catalogue")}</dd></div></dl>
            <p>{tx("Regional restrictions, redemption instructions and final pricing are confirmed during the authenticated transaction flow.")}</p>
            <div className="gift-modal-actions"><a className="primary" href={authParams("buy")}>{tx("Sign In to Buy")}<ArrowRight size={15}/></a><a href={appUrl("/register")}>{tx("Create an Account")}</a></div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
