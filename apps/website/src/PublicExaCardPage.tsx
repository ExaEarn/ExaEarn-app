import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleDollarSign,
  CreditCard,
  Globe2,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Wallet,
  X,
} from "lucide-react";
import { tx } from "./i18n";
import "./styles/exacard.css";

type PublicExaCardPageProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  siteHref: (path: string) => string;
};

type CardProduct = {
  product_code?: string;
  type?: "VIRTUAL" | "PHYSICAL";
  currency?: string;
  enabled?: boolean;
  countries?: string[];
  minimum_kyc_level?: number;
  maximum_cards_user?: number;
  minimum_funding?: string;
  maximum_funding?: string;
  allowed_funding_assets?: string[];
  physical_enabled?: boolean;
  production_issuance_enabled?: boolean;
};

type CardCatalog = {
  products?: CardProduct[];
  provider?: { status?: string; ready?: boolean };
  capabilities?: Record<string, boolean>;
};

function extractCatalog(payload: unknown): CardCatalog | null {
  if (!payload || typeof payload !== "object") return null;
  const data = (payload as { data?: unknown }).data;
  return data && typeof data === "object" ? data as CardCatalog : null;
}

function CardArtwork({ type, virtual = false }: { type: "VIRTUAL" | "PHYSICAL"; virtual?: boolean }) {
  return (
    <div className={`exacard-artwork ${type === "PHYSICAL" ? "is-physical" : "is-virtual"} ${virtual ? "is-virtual-preview" : ""}`} aria-hidden="true">
      <span className="exacard-artwork-brand">ExaCard</span>
      {type === "PHYSICAL" ? <span className="exacard-chip"><i/><i/><i/></span> : null}
      <span className="exacard-artwork-number">•••• •••• •••• 0000</span>
      <span className="exacard-artwork-type">{type}</span>
      <i className="exacard-artwork-line line-one"/>
      <i className="exacard-artwork-line line-two"/>
      <i className="exacard-artwork-line line-three"/>
    </div>
  );
}

function Feature({ icon, title, copy }: { icon: ReactNode; title: string; copy: string }) {
  return <article><span>{icon}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>;
}

function SectionHeading({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return <div className="exacard-section-heading"><span>{tx(eyebrow)}</span><h2>{tx(title)}</h2><p>{tx(copy)}</p></div>;
}

export default function PublicExaCardPage({ apiBaseUrl, appUrl, siteHref }: PublicExaCardPageProps) {
  const [catalog, setCatalog] = useState<CardCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeSection, setActiveSection] = useState("overview");
  const [country, setCountry] = useState("NG");
  const [refreshVersion, setRefreshVersion] = useState(0);

  const apiUrl = (path: string) => `${apiBaseUrl.replace(/\/+$/, "")}${path}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(apiUrl("/api/v1/exacard/products"), {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("ExaCard catalogue unavailable");
        const data = extractCatalog(await response.json());
        if (active) setCatalog(data);
      } catch (loadError) {
        if (active && !(loadError instanceof DOMException && loadError.name === "AbortError")) {
          setCatalog(null);
          setError("ExaCard availability is temporarily unavailable.");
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
    const sections = ["overview", "virtual", "physical", "benefits", "fees", "faqs"];
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible?.target.id) setActiveSection(visible.target.id);
    }, { rootMargin: "-20% 0px -65%", threshold: [0.1, 0.35] });
    sections.forEach((id) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, []);

  const products = catalog?.products || [];
  const virtualProduct = products.find((product) => product.type === "VIRTUAL");
  const physicalProduct = products.find((product) => product.type === "PHYSICAL");
  const availableCountries = useMemo(
    () => [...new Set(products.flatMap((product) => product.countries || []))].sort(),
    [products]
  );
  const countryProducts = products.filter((product) => product.countries?.includes(country));
  const capabilities = catalog?.capabilities || {};
  const providerReady = catalog?.provider?.ready !== false;

  const authUrl = (productCode: string, page: "login" | "register") => {
    const params = new URLSearchParams({ returnTo: "/exacard", product: productCode });
    return appUrl(`/${page}?${params.toString()}`);
  };

  const persistProduct = (productCode: string) => {
    try {
      window.localStorage.setItem("exaearn_exacard_preset", JSON.stringify({ productCode }));
    } catch {
      // URL parameters preserve the selection.
    }
  };

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const productStatus = (product?: CardProduct) => {
    if (!product?.enabled) return "Coming Soon";
    if (product.type === "PHYSICAL" && !product.production_issuance_enabled) return "Planned release";
    return "Available";
  };

  const comparisonRows = [
    ["Online purchases", capabilities.online_controls ? "Supported" : "Availability-based", capabilities.online_controls ? "Supported" : "Availability-based"],
    ["In-store purchases", "Availability-based", "Availability-based"],
    ["Digital subscriptions", capabilities.online_controls ? "Supported" : "Availability-based", capabilities.online_controls ? "Supported" : "Availability-based"],
    ["ATM withdrawals", capabilities.atm_controls ? "Supported" : "Availability-based", capabilities.atm_controls ? "Supported" : "Availability-based"],
    ["Contactless payments", capabilities.contactless ? "Supported" : "Availability-based", capabilities.contactless ? "Supported" : "Availability-based"],
    ["Freeze and unfreeze", capabilities.freeze && capabilities.unfreeze ? "Supported" : "Availability-based", capabilities.freeze && capabilities.unfreeze ? "Supported" : "Availability-based"],
    ["Spending controls", capabilities.spending_limits ? "Supported" : "Availability-based", capabilities.spending_limits ? "Supported" : "Availability-based"],
  ];

  return (
    <div className="exacard-page">
      <nav className="exacard-product-nav" aria-label={tx("ExaCard sections")}>
        {[
          ["overview", "Overview"],
          ["virtual", "Virtual Card"],
          ["physical", "Physical Card"],
          ["benefits", "Benefits"],
          ["fees", "Fees & Limits"],
          ["faqs", "FAQs"],
        ].map(([id, label]) => (
          <button type="button" className={activeSection === id ? "active" : ""} onClick={() => scrollTo(id)} key={id}>{tx(label)}</button>
        ))}
      </nav>

      <section className="exacard-hero" id="overview">
        <div>
          <span>{tx("INTRODUCING EXACARD")}</span>
          <h1>{tx("Your Crypto. Your Card. Your World.")}</h1>
          <p>{tx("Connect your digital assets to everyday spending with ExaCard. Discover a modern card experience designed to bring your financial world together.")}</p>
          <div>
            <a href={authUrl(virtualProduct?.product_code || "USD_VIRTUAL", "login")} onClick={() => persistProduct(virtualProduct?.product_code || "USD_VIRTUAL")}>{tx("Get Your ExaCard")}<ArrowRight size={16}/></a>
            <button type="button" onClick={() => scrollTo("virtual")}>{tx("Learn More")}</button>
          </div>
        </div>
        <div className="exacard-hero-art">
          <CardArtwork type="VIRTUAL" virtual/>
          <CardArtwork type="PHYSICAL"/>
        </div>
      </section>

      <section className="exacard-feature-grid">
        <Feature icon={<ShoppingBag size={20}/>} title="Everyday Spending" copy="Explore supported payment opportunities for everyday purchases."/>
        <Feature icon={<Globe2 size={20}/>} title="Online Payments" copy="Use eligible ExaCard products for online purchases and subscriptions."/>
        <Feature icon={<ShieldCheck size={20}/>} title="Card Controls" copy="Manage supported card controls directly from your ExaEarn account."/>
      </section>

      <section className="exacard-products" id="virtual">
        <SectionHeading eyebrow="CHOOSE YOUR EXACARD" title="Choose Your ExaCard" copy="A modern card experience designed for your lifestyle."/>
        {error ? <div className="exacard-state-error" role="status">{tx(error)}</div> : null}
        {loading ? <div className="exacard-skeleton"><i/><i/></div> : (
          <div className="exacard-product-grid">
            <article>
              <CardArtwork type="VIRTUAL"/>
              <div><span>{tx("Virtual Card")}</span><h3>{tx("ExaCard Virtual")}</h3><p>{tx("Designed for online purchases and digital subscriptions.")}</p></div>
              <small className={virtualProduct?.enabled ? "is-available" : ""}>{virtualProduct?.enabled ? tx("Subject to eligibility and availability") : tx("Unavailable")}</small>
              {virtualProduct?.enabled ? (
                <a href={authUrl(virtualProduct.product_code || "USD_VIRTUAL", "login")} onClick={() => persistProduct(virtualProduct.product_code || "USD_VIRTUAL")}>{tx("Get Virtual Card")}<ArrowRight size={15}/></a>
              ) : <button type="button" disabled>{tx("Coming Soon")}</button>}
            </article>
            <article id="physical">
              <CardArtwork type="PHYSICAL"/>
              <div><span>{tx("Physical Card")}</span><h3>{tx("ExaCard Physical")}</h3><p>{tx("Designed for supported in-store and online spending.")}</p></div>
              <small>{productStatus(physicalProduct)}</small>
              {physicalProduct?.enabled && physicalProduct.production_issuance_enabled ? (
                <a href={authUrl(physicalProduct.product_code || "PHYSICAL", "login")} onClick={() => persistProduct(physicalProduct.product_code || "PHYSICAL")}>{tx("Get Physical Card")}<ArrowRight size={15}/></a>
              ) : <button type="button" disabled>{tx("Coming Soon")}</button>}
            </article>
          </div>
        )}
      </section>

      <section className="exacard-comparison">
        <SectionHeading eyebrow="COMPARE" title="Virtual and physical comparison" copy="Capabilities are shown only when the configured provider supports them."/>
        <div className="exacard-comparison-table">
          <div><span>{tx("Feature")}</span><span>{tx("Virtual Card")}</span><span>{tx("Physical Card")}</span></div>
          {comparisonRows.map(([feature, virtual, physical]) => (
            <div key={feature}><strong>{tx(feature)}</strong><span>{tx(virtual)}</span><span>{tx(physical)}</span></div>
          ))}
        </div>
      </section>

      <section className="exacard-control" id="benefits">
        <SectionHeading eyebrow="CARD MANAGEMENT" title="Your Card. Your Control." copy="Manage supported card controls directly from your ExaEarn account."/>
        <div>
          <div className="exacard-control-preview">
            <CardArtwork type="VIRTUAL" virtual/>
            <div><span>{tx("Available balance")}</span><strong>{tx("Demo only")}</strong></div>
            <div><button type="button">{tx("Fund Card")}</button><button type="button">{tx("Card Details")}</button><button type="button">{tx("Freeze Card")}</button></div>
          </div>
          <div className="exacard-control-list">
            {[
              ["Freeze and unfreeze", capabilities.freeze && capabilities.unfreeze],
              ["Spending limits", capabilities.spending_limits],
              ["Transaction history", true],
              ["Wallet funding", true],
              ["Online payment controls", capabilities.online_controls],
              ["International controls", capabilities.international_controls],
            ].map(([title, enabled]) => (
              <article key={String(title)}><LockKeyhole size={17}/><span><strong>{tx(String(title))}</strong><small>{enabled ? tx("Supported") : tx("Availability-based")}</small></span></article>
            ))}
          </div>
        </div>
      </section>

      <section className="exacard-lifestyle">
        <SectionHeading eyebrow="EVERYDAY LIFE" title="Made for Your Everyday Life" copy="Card acceptance depends on the issuing network, merchant, country and applicable restrictions."/>
        <div>
          {[
            ["Online shopping", "Explore supported online payment use cases."],
            ["Digital subscriptions", "Use eligible card products for supported subscriptions."],
            ["Travel and accommodation", "Use where the card network and merchant accept the card."],
            ["Entertainment", "Use for supported digital and entertainment purchases."],
            ["Everyday purchases", "Use at eligible merchants and payment terminals."],
            ["Business expenses", "Use subject to account eligibility and card controls."],
          ].map(([title, copy]) => <article key={title}><span><ShoppingBag size={18}/></span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="exacard-wallet">
        <SectionHeading eyebrow="UNIFIED WALLET" title="One Wallet. More Possibilities." copy="Fund eligible cards through the supported ExaEarn wallet flow."/>
        <div className="exacard-flow">
          {["ExaEarn Wallet", "Card Funding", "ExaCard", "Supported Payments"].map((item, index) => (
            <span key={item}><Wallet size={18}/><strong>{tx(item)}</strong>{index < 3 ? <ArrowRight size={14}/> : null}</span>
          ))}
        </div>
        <p>{tx("Funding assets, conversion rates and settlement conditions are determined by the authenticated card funding quote.")}</p>
      </section>

      <section className="exacard-fees" id="fees">
        <SectionHeading eyebrow="FEES & LIMITS" title="Transparent Fees. Clear Limits." copy="Final fees and limits are shown by the authenticated provider flow."/>
        <div className="exacard-fee-table">
          <div><span>{tx("Item")}</span><span>{tx("Virtual Card")}</span><span>{tx("Physical Card")}</span></div>
          {[
            ["Card issuance fee", "Shown at application", "Unavailable"],
            ["Monthly maintenance fee", "Shown at application", "Unavailable"],
            ["Card funding fee", "Shown in quote", "Shown in quote"],
            ["Foreign exchange fee", "Shown in quote", "Shown in quote"],
            ["ATM withdrawal fee", "Availability-based", "Availability-based"],
            ["Minimum funding", virtualProduct?.minimum_funding || "Unavailable", physicalProduct?.minimum_funding || "Unavailable"],
            ["Maximum funding", virtualProduct?.maximum_funding || "Unavailable", physicalProduct?.maximum_funding || "Unavailable"],
          ].map(([item, virtual, physical]) => <div key={item}><strong>{tx(item)}</strong><span>{tx(virtual)}</span><span>{tx(physical)}</span></div>)}
        </div>
      </section>

      <section className="exacard-country">
        <SectionHeading eyebrow="ELIGIBILITY" title="Supported countries and eligibility" copy="Availability depends on the configured card product and region."/>
        <label><span>{tx("Country")}</span><select value={country} onChange={(event) => setCountry(event.target.value)}>{availableCountries.map((code) => <option value={code} key={code}>{code}</option>)}</select></label>
        <div>
          <strong>{country}</strong>
          <p>{countryProducts.length ? tx("Eligible card products are available for this country.") : tx("No configured ExaCard product is available for this country.")}</p>
          <small>{countryProducts.map((product) => product.product_code).join(", ") || tx("Unavailable")}</small>
        </div>
      </section>

      <section className="exacard-steps">
        <SectionHeading eyebrow="HOW IT WORKS" title="How to get your ExaCard" copy="Complete the applicable account, verification and card application steps."/>
        <div>
          {[
            ["01", "Create an Account", "Register or sign in to ExaEarn."],
            ["02", "Complete Verification", "Complete applicable identity requirements."],
            ["03", "Apply for Your Card", "Select an available card product and review terms."],
            ["04", "Fund and Start Using", "Fund through supported methods and use according to terms."],
          ].map(([step, title, copy]) => <article key={step}><span>{step}</span><h3>{tx(title)}</h3><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="exacard-security">
        <SectionHeading eyebrow="SECURITY" title="Designed Around Your Control" copy="Only provider-supported controls are advertised."/>
        <div>
          {[
            ["Card freezing", capabilities.freeze && capabilities.unfreeze],
            ["Transaction monitoring", true],
            ["Spending controls", capabilities.spending_limits],
            ["Secure authentication", true],
            ["Transaction notifications", true],
            ["Lost/stolen reporting", true],
          ].map(([title, enabled]) => <article key={String(title)}><ShieldCheck size={18}/><span><strong>{tx(String(title))}</strong><small>{enabled ? tx("Supported") : tx("Availability-based")}</small></span></article>)}
        </div>
      </section>

      <section className="exacard-faq" id="faqs">
        <SectionHeading eyebrow="FAQ" title="Frequently asked questions" copy="Product answers reflect the current ExaCard configuration."/>
        <div>
          {[
            ["What is ExaCard?", "ExaCard connects eligible ExaEarn balances with supported card payment activity."],
            ["What is the difference between virtual and physical ExaCard?", "Virtual cards are designed for eligible online activity. Physical card issuance depends on provider availability."],
            ["How do I apply?", "Authenticate, complete applicable verification, select a card product and review the provider terms."],
            ["Which countries are supported?", "Supported countries are determined by the configured card product and provider."],
            ["Can I use ExaCard internationally?", "International use depends on issuer, merchant, country and applicable restrictions."],
            ["Can I freeze my card?", "Freeze and unfreeze support is shown only when the provider capability is enabled."],
          ].map(([question, answer]) => <details key={question}><summary>{tx(question)}<ChevronDown size={16}/></summary><p>{tx(answer)}</p></details>)}
        </div>
      </section>

      <section className="exacard-final">
        <div><span>{tx("GET STARTED")}</span><h2>{tx("Take Your Financial World With You")}</h2><p>{tx("Discover a modern card experience connected to your ExaEarn account.")}</p></div>
        <div><a href={authUrl(virtualProduct?.product_code || "USD_VIRTUAL", "login")} onClick={() => persistProduct(virtualProduct?.product_code || "USD_VIRTUAL")}>{tx("Get Your ExaCard")}<ArrowRight size={15}/></a><a href={appUrl("/register?returnTo=/exacard")}>{tx("Create an Account")}</a></div>
      </section>

      <button type="button" className="exacard-refresh" onClick={() => setRefreshVersion((version) => version + 1)} disabled={loading}><RefreshCw size={14} className={loading ? "is-spinning" : ""}/>{tx("Refresh availability")}</button>
    </div>
  );
}
