import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight, Banknote, Check, ChevronDown,
  CircleHelp, Clock3, CreditCard, Droplets, Globe2, GraduationCap, Grid2X2, LockKeyhole,
  Menu, RadioTower, RefreshCw, ShieldCheck, Smartphone, Tv, Wifi, X, Zap,
} from "lucide-react";
import "./styles/public-bill-payments.css";

type PublicProvider = {
  code: string;
  name: string;
  country: string;
  currency: string;
  status: string;
  available: boolean;
};

type PublicCategory = {
  code: string;
  name: string;
  description?: string | null;
  status: string;
  available: boolean;
  providers: PublicProvider[];
};

type CatalogResponse = {
  data?: {
    categories?: PublicCategory[];
  };
};

type ServiceDefinition = {
  code: string;
  name: string;
  description: string;
  icon: typeof Smartphone;
  hint: string;
};

const SERVICE_DEFINITIONS: ServiceDefinition[] = [
  { code: "airtime", name: "Airtime", description: "Top up a prepaid mobile line.", icon: Smartphone, hint: "Mobile number" },
  { code: "mobile-data", name: "Mobile data", description: "Choose an eligible data plan.", icon: RadioTower, hint: "Mobile number" },
  { code: "electricity", name: "Electricity", description: "Pay a supported electricity bill.", icon: Zap, hint: "Meter number" },
  { code: "cable-tv", name: "Cable TV", description: "Review available television packages.", icon: Tv, hint: "Smartcard number" },
  { code: "internet", name: "Internet", description: "Pay for a supported internet plan.", icon: Wifi, hint: "Account number" },
  { code: "water", name: "Water bills", description: "Pay a supported water utility bill.", icon: Droplets, hint: "Customer number" },
  { code: "education", name: "Education", description: "Review eligible education payments.", icon: GraduationCap, hint: "Student or invoice number" },
  { code: "transportation", name: "Transportation", description: "Explore supported transport-related services.", icon: Banknote, hint: "Service reference" },
  { code: "government", name: "Government payments", description: "Review eligible government service payments.", icon: Banknote, hint: "Service reference" },
  { code: "insurance", name: "Insurance", description: "Explore supported insurance payment services.", icon: ShieldCheck, hint: "Policy or customer number" },
  { code: "healthcare", name: "Healthcare", description: "Review eligible healthcare payments.", icon: ShieldCheck, hint: "Patient or invoice reference" },
  { code: "betting", name: "Betting wallet funding", description: "Check availability for configured wallet-funding services.", icon: CircleHelp, hint: "Account reference" },
  { code: "waste", name: "Waste management", description: "Review supported waste and sanitation services.", icon: Droplets, hint: "Customer reference" },
  { code: "other", name: "Other services", description: "Explore additional configured bill categories.", icon: Grid2X2, hint: "Service reference" },
];

const CURRENCY_LABELS: Record<string, string> = { NGN: "Nigerian Naira" };
const configuredApiUrl = String(import.meta.env.VITE_API_URL || "").trim();

function isLoopbackUrl(value: string) {
  try {
    const host = new URL(value).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

const API_BASE = (configuredApiUrl && (import.meta.env.DEV || !isLoopbackUrl(configuredApiUrl))
  ? configuredApiUrl
  : import.meta.env.PROD
    ? "https://api.exaearn.com"
    : ""
).replace(/\/+$/, "");

function currencyName(currency: string) {
  return CURRENCY_LABELS[currency] || currency;
}

function statusMessage(category?: PublicCategory) {
  if (!category) return "Checking service availability";
  const activeProvider = category.providers?.some((provider) => provider.available && provider.status === "ACTIVE");
  return category.available && category.status === "ACTIVE" && activeProvider
    ? "Provider available"
    : "Coming soon";
}

function webAppBase() {
  const configured = String(import.meta.env.VITE_WEB_APP_URL || "").trim();
  if (configured && (import.meta.env.DEV || !isLoopbackUrl(configured))) return configured.replace(/\/+$/, "");
  return import.meta.env.DEV ? "http://127.0.0.1:5173" : "https://app.exaearn.com";
}

function signInUrl(selection: { category: string; provider?: string; product?: string; amount?: string; currency: string; country: string }) {
  const query = new URLSearchParams({
    returnTo: "/bill-payment",
    billCategory: selection.category,
    billCurrency: selection.currency,
    billCountry: selection.country,
  });
  if (selection.provider) query.set("billProvider", selection.provider);
  if (selection.product) query.set("billProduct", selection.product);
  if (selection.amount) query.set("billAmount", selection.amount);
  return `${webAppBase()}/login?${query.toString()}`;
}

function formatAmount(value: string) {
  if (!value) return "—";
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat("en-NG", { maximumFractionDigits: 2 }).format(number) : "—";
}

export default function PublicBillPaymentsPage() {
  const [catalog, setCatalog] = useState<PublicCategory[]>([]);
  const [catalogState, setCatalogState] = useState<"loading" | "ready" | "error">("loading");
  const [selectedCode, setSelectedCode] = useState("airtime");
  const [amount, setAmount] = useState("");
  const [country, setCountry] = useState("NG");
  const [currency, setCurrency] = useState("NGN");
  const [recipient, setRecipient] = useState("");
  const [selectedProvider, setSelectedProvider] = useState("");
  const [meterType, setMeterType] = useState<"prepaid" | "postpaid">("prepaid");
  const [dataPeriod, setDataPeriod] = useState("Daily");
  const [openQuestion, setOpenQuestion] = useState<number | null>(0);

  const loadCatalog = useCallback(async (signal?: AbortSignal) => {
    setCatalogState("loading");
    try {
      const response = await fetch(`${API_BASE}/api/v1/public/bill-payments/catalog`, {
        headers: { Accept: "application/json" },
        signal,
      });
      if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
      const payload = await response.json() as CatalogResponse;
      if (!Array.isArray(payload.data?.categories)) throw new Error("The bill-payment catalog was not returned.");
      setCatalog(payload.data.categories);
      setCatalogState("ready");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setCatalogState("error");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadCatalog(controller.signal);
    return () => controller.abort();
  }, [loadCatalog]);

  const selectedService = SERVICE_DEFINITIONS.find((service) => service.code === selectedCode) || SERVICE_DEFINITIONS[0];
  const selectedCategory = catalog.find((category) => category.code === selectedCode);
  const activeProviders = useMemo(
    () => catalog.flatMap((category) =>
      (category.providers || [])
        .filter((provider) => provider.available && provider.status === "ACTIVE")
        .map((provider) => ({ ...provider, categoryCode: category.code })),
    ),
    [catalog],
  );
  const availableCurrencies = useMemo(
    () => Array.from(new Map(activeProviders.map((provider) => [
      provider.currency,
      { currency: provider.currency, country: provider.country },
    ])).values()),
    [activeProviders],
  );
  const categoryStatus = statusMessage(selectedCategory);
  const canUseService = categoryStatus === "Provider available";
  const actionHref = signInUrl({
    category: selectedCode,
    provider: selectedProvider || selectedCategory?.providers?.find((provider) => provider.available)?.code,
    amount,
    currency,
    country,
  });
  const validAmount = amount === "" || (/^\d{1,12}(\.\d{1,2})?$/.test(amount) && Number(amount) > 0);

  function chooseService(code: string) {
    setSelectedCode(code);
    setRecipient("");
    setAmount("");
    setSelectedProvider("");
    const category = catalog.find((item) => item.code === code);
    const availableProvider = category?.providers?.find((provider) => provider.available);
    if (availableProvider) {
      setCurrency(availableProvider.currency);
      setCountry(availableProvider.country);
      setSelectedProvider(availableProvider.code);
    }
  }

  function chooseProvider(categoryCode: string, providerCode: string) {
    chooseService(categoryCode);
    setSelectedProvider(providerCode);
    requestAnimationFrame(() => document.getElementById("bill-payment-form")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  const faqs = [
    { question: "Can I pay a bill without signing in?", answer: "You can explore the public catalogue without an account. Any future payment must be reviewed and completed in an authenticated ExaEarn account; this page does not submit payments." },
    { question: "Which bill-payment providers are live?", answer: "The catalogue is checked against ExaEarn's configured provider registry. At this time, no bill-payment providers are available for live purchases. We will show providers here only after they are configured and enabled." },
    { question: "Are displayed prices, fees or exchange rates guaranteed?", answer: "No quote, fee, exchange rate, reward or final total is displayed unless a configured provider can return current terms. Review the final amount in the authenticated flow before confirming any future payment." },
    { question: "What happens if I enter a phone or account number?", answer: "The public page does not send recipient details to ExaEarn and does not include them in sign-in links. When a provider becomes available, enter sensitive service identifiers only in the authenticated payment flow." },
    { question: "Can I schedule a payment or set up automatic renewals?", answer: "Scheduled payments and automatic renewals are not currently available in the bill-payment catalogue." },
    { question: "Can I pay with crypto?", answer: "Funding methods depend on supported platform capabilities. No cryptocurrency conversion or bill-payment funding route is offered on this page today." },
    { question: "Will an unsuccessful payment be retried automatically?", answer: "This public experience does not initiate a payment. Any future payment status, retry or reversal handling will be shown in the authenticated order flow and applicable service terms." },
    { question: "How do I get help?", answer: "Sign in to your ExaEarn account to reach authenticated support, or use the Support link in the website footer for general questions." },
  ];

  return (
    <div className="bill-public">
      <nav className="bill-product-nav" aria-label="Bill payments navigation">
        <div className="bill-public-container bill-product-nav__inner">
          <a className="bill-product-nav__item is-active" href="#overview">Overview</a>
          <a className="bill-product-nav__item" href="#bill-services" onClick={() => chooseService("airtime")}>Airtime</a>
          <a className="bill-product-nav__item" href="#bill-services" onClick={() => chooseService("mobile-data")}>Mobile Data</a>
          <a className="bill-product-nav__item" href="#bill-services" onClick={() => chooseService("electricity")}>Electricity</a>
          <a className="bill-product-nav__item" href="#bill-services" onClick={() => chooseService("cable-tv")}>Television</a>
          <a className="bill-product-nav__item" href="#bill-services" onClick={() => chooseService("internet")}>Internet</a>
          <a className="bill-product-nav__item" href="#bill-services" onClick={() => chooseService("other")}>Other Services</a>
          <a className="bill-product-nav__account" href={actionHref}>Sign in <ArrowRight size={14} /></a>
        </div>
      </nav>

      <section className="bill-hero" id="overview">
        <div className="bill-public-container bill-hero__grid">
          <div className="bill-hero__copy">
            <div className="bill-eyebrow"><span /> EXAEARN BILL PAYMENTS</div>
            <h1>Everyday Bills. <em>One Simple Solution.</em></h1>
            <p>Pay supported bills, recharge your mobile phone, purchase data and manage everyday expenses through one connected financial experience.</p>
            <div className="bill-hero__actions">
              <a className="bill-button bill-button--gold" href="#bill-payment-form">Pay a Bill <ArrowRight size={16} /></a>
              <a className="bill-button bill-button--quiet" href="#bill-services">Explore Services</a>
            </div>
            <div className="bill-hero__assurance"><ShieldCheck size={16} /> Payments require sign-in and fresh confirmation</div>
          </div>
          <div className="bill-hero-art" aria-label="Bill payment preview" role="img">
            <div className="bill-orbit bill-orbit--one" />
            <div className="bill-orbit bill-orbit--two" />
            <div className="bill-art-card">
              <div className="bill-art-card__head"><span className="bill-art-symbol"><Banknote size={18} /></span><span className="bill-art-card__tag">PAYMENT PREVIEW</span><Menu size={17} /></div>
              <div className="bill-art-card__title">Service payment</div>
              <div className="bill-art-card__amount">₦ — <small>NGN</small></div>
              <div className="bill-art-line" />
              <div className="bill-art-row"><span>Service</span><strong>Availability checked live</strong></div>
              <div className="bill-art-row"><span>Provider</span><strong>{catalogState === "ready" && activeProviders.length ? "Select from catalogue" : "Not currently available"}</strong></div>
              <div className="bill-art-confirm"><LockKeyhole size={15} /> Sign in to review</div>
            </div>
            <span className="bill-art-float bill-art-float--left"><Smartphone size={18} /></span>
            <span className="bill-art-float bill-art-float--right"><Zap size={18} /></span>
            <div className="bill-hero-art__caption"><span className="bill-live-dot" /> Catalogue status is checked directly</div>
          </div>
        </div>
      </section>

      <section className="bill-service-intro" id="bill-services">
        <div className="bill-public-container">
          <div className="bill-section-heading bill-section-heading--row">
            <div>
              <div className="bill-eyebrow">ONE PLACE FOR EVERYDAY PAYMENTS</div>
              <h2>Choose a service to get started</h2>
              <p>Browse categories and check whether an approved provider is currently available.</p>
            </div>
            <button type="button" className="bill-refresh" onClick={() => void loadCatalog()} disabled={catalogState === "loading"}>
              <RefreshCw size={15} className={catalogState === "loading" ? "bill-spin" : ""} /> Refresh availability
            </button>
          </div>
          {catalogState === "error" && (
            <div className="bill-inline-alert bill-inline-alert--error" role="alert">
              <CircleHelp size={17} /><span>We couldn’t load the service catalogue. Payment actions remain unavailable until the catalogue can be checked.</span>
              <button type="button" onClick={() => void loadCatalog()}>Try again</button>
            </div>
          )}
          {catalogState === "loading" ? (
            <div className="bill-category-grid" aria-label="Loading bill-payment services">
              {SERVICE_DEFINITIONS.map((service) => <div className="bill-category-skeleton" key={service.code} />)}
            </div>
          ) : catalogState === "ready" ? (
            <div className="bill-category-grid">
              {SERVICE_DEFINITIONS.map((service) => {
                const category = catalog.find((item) => item.code === service.code);
                const Icon = service.icon;
                const active = selectedCode === service.code;
                return (
                  <button type="button" className={`bill-category-card${active ? " is-selected" : ""}`} key={service.code} onClick={() => chooseService(service.code)} aria-pressed={active}>
                    <span className="bill-category-card__icon"><Icon size={20} /></span>
                    <span className="bill-category-card__name">{category?.name || service.name}</span>
                    <span className="bill-category-card__desc">{service.description}</span>
                    <span className={`bill-status-pill${statusMessage(category) === "Provider available" ? " is-live" : ""}`}><span />{statusMessage(category)}</span>
                  </button>
                );
              })}
            </div>
          ) : null}
          <div className="bill-catalog-note">
            <ShieldCheck size={16} />
            <span>Only configured, operational providers are shown as available. No provider logos, pricing or payment options are assumed.</span>
          </div>
        </div>
      </section>

      <section className="bill-payment-section" id="bill-payment-form">
        <div className="bill-public-container bill-payment-layout">
          <div className="bill-form-panel">
            <div className="bill-form-panel__top">
              <div className="bill-form-icon">{(() => { const Icon = selectedService.icon; return <Icon size={21} />; })()}</div>
              <div><span className="bill-eyebrow">PAY A BILL</span><h2>{selectedCategory?.name || selectedService.name}</h2></div>
              <span className={`bill-status-pill${canUseService ? " is-live" : ""}`}><span />{categoryStatus}</span>
            </div>
            <p className="bill-form-intro">{selectedService.description} The form will become available when an approved provider is operational.</p>

            <div className="bill-form-grid">
              <label className="bill-field bill-field--full">
                <span>Country and currency</span>
                <span className="bill-select-wrap">
                  <Globe2 size={16} />
                  <select value={country} onChange={(event) => {
                    const selected = availableCurrencies.find((item) => item.country === event.target.value);
                    setCountry(event.target.value);
                    if (selected) setCurrency(selected.currency);
                  }} disabled={availableCurrencies.length === 0}>
                    {availableCurrencies.length ? availableCurrencies.map((item) => <option value={item.country} key={`${item.country}-${item.currency}`}>{item.country} · {item.currency} — {currencyName(item.currency)}</option>) : <option value="NG">🇳🇬 NG · NGN — Nigerian Naira</option>}
                  </select>
                  <ChevronDown size={15} />
                </span>
              </label>
              <label className="bill-field bill-field--full">
                <span>Service provider</span>
                <span className="bill-select-wrap">
                  <RadioTower size={16} />
                  <select
                    value={selectedProvider}
                    onChange={(event) => setSelectedProvider(event.target.value)}
                    disabled={!canUseService || !selectedCategory?.providers?.length}
                  >
                    <option value="">{canUseService ? "Choose an available provider" : "No available providers for this service"}</option>
                    {selectedCategory?.providers?.filter((provider) => provider.available && provider.status === "ACTIVE").map((provider) => (
                      <option key={provider.code} value={provider.code}>{provider.name}</option>
                    ))}
                  </select>
                  <ChevronDown size={15} />
                </span>
              </label>
              {selectedCode === "electricity" && (
                <fieldset className="bill-field bill-field--full bill-meter-type">
                  <legend>Meter type</legend>
                  <div className="bill-choice-row">
                    {(["prepaid", "postpaid"] as const).map((type) => (
                      <button type="button" key={type} className={meterType === type ? "is-selected" : ""} aria-pressed={meterType === type} onClick={() => setMeterType(type)}>
                        {type === "prepaid" ? "Prepaid" : "Postpaid"}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              {selectedCode === "mobile-data" && (
                <fieldset className="bill-field bill-field--full bill-data-period">
                  <legend>Plan period</legend>
                  <div className="bill-choice-row">
                    {["Daily", "Weekly", "Monthly", "Long-term", "Special"].map((period) => (
                      <button type="button" key={period} className={dataPeriod === period ? "is-selected" : ""} aria-pressed={dataPeriod === period} onClick={() => setDataPeriod(period)}>
                        {period}
                      </button>
                    ))}
                  </div>
                  <small>No live data plans are available. Allowance, validity and price must come from the provider catalogue.</small>
                </fieldset>
              )}
              <label className="bill-field bill-field--full">
                <span>{selectedService.hint}</span>
                <input value={recipient} onChange={(event) => setRecipient(event.target.value)} disabled={!canUseService} autoComplete="off" placeholder={canUseService ? `Enter ${selectedService.hint.toLowerCase()}` : "Available when a provider is operational"} />
                <small>For your privacy, this page does not transmit or save service account details.</small>
              </label>
              {selectedCode !== "mobile-data" && (
                <label className="bill-field bill-field--full">
                  <span>Amount</span>
                  <div className="bill-amount-field">
                    <span>{currency}</span>
                    <input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ""))} aria-invalid={!validAmount} placeholder="Enter an amount" />
                  </div>
                  {!validAmount && <small className="bill-field-error">Enter a positive amount with up to two decimal places.</small>}
                  {selectedCode === "airtime" && (
                    <div className="bill-quick-amounts" aria-label="Quick airtime amounts">
                      {["100", "200", "500", "1000", "2000", "5000"].map((quickAmount) => (
                        <button type="button" key={quickAmount} className={amount === quickAmount ? "is-selected" : ""} aria-pressed={amount === quickAmount} onClick={() => setAmount(quickAmount)}>
                          ₦{Number(quickAmount).toLocaleString("en-NG")}
                        </button>
                      ))}
                    </div>
                  )}
                </label>
              )}
            </div>
            <div className="bill-form-disclosure"><LockKeyhole size={15} /><span>Amounts here are not a quote. Fees, final totals and delivery estimates are only shown when a provider returns a current offer.</span></div>
            <a className="bill-button bill-button--gold bill-form-submit" href={validAmount ? actionHref : undefined} aria-disabled={!validAmount} onClick={(event) => { if (!validAmount) event.preventDefault(); }}>
              Sign in to continue <ArrowRight size={16} />
            </a>
            <p className="bill-form-no-action">Signing in does not create an order or debit your wallet. You will need to review and confirm any future payment in your account.</p>
          </div>

          <aside className="bill-order-card">
            <div className="bill-order-card__head"><h3>Payment summary</h3><span className="bill-preview-tag">PREVIEW</span></div>
            <div className="bill-order-service"><span className="bill-order-icon">{(() => { const Icon = selectedService.icon; return <Icon size={18} />; })()}</span><div><strong>{selectedCategory?.name || selectedService.name}</strong><small>{country} · {currency}</small></div></div>
            <div className="bill-order-divider" />
            <div className="bill-order-row"><span>Provider</span><strong>{selectedCategory?.providers?.find((provider) => provider.code === selectedProvider)?.name || selectedCategory?.providers?.find((provider) => provider.available)?.name || "Not available"}</strong></div>
            <div className="bill-order-row"><span>Payment amount</span><strong>{currency} {formatAmount(amount)}</strong></div>
            <div className="bill-order-row"><span>Service fee</span><strong>Not available</strong></div>
            <div className="bill-order-row bill-order-row--total"><span>Total</span><strong>Not quoted</strong></div>
            <div className="bill-order-callout"><span className="bill-warning-dot" />No live provider quote is available for this service.</div>
            <div className="bill-order-foot"><LockKeyhole size={15} /><span>Final charges are reviewed before confirmation.</span></div>
          </aside>
        </div>
      </section>

      <section className="bill-provider-section">
        <div className="bill-public-container">
          <div className="bill-provider-head">
            <div><div className="bill-eyebrow">CONNECTED SERVICES</div><h2>Supported provider network</h2><p>Provider availability is taken from the configured ExaEarn catalogue.</p></div>
            <span className="bill-provider-count">{catalogState === "ready" ? `${activeProviders.length} live providers` : "Checking providers"}</span>
          </div>
          {activeProviders.length ? (
            <div className="bill-provider-list">
              {activeProviders.map((provider) => (
                <button type="button" className="bill-provider-item" key={`${provider.categoryCode}-${provider.code}`} onClick={() => chooseProvider(provider.categoryCode, provider.code)}>
                  <span className="bill-provider-mark"><RadioTower size={17} /></span>
                  <span><strong>{provider.name}</strong><small>{provider.country} · {provider.currency}</small></span>
                  <span className="bill-provider-live"><Check size={13} /> Available</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="bill-empty-providers"><span className="bill-empty-icon"><RadioTower size={20} /></span><div><strong>No live providers yet</strong><p>Provider names and logos will appear here after an approved integration is enabled.</p></div><span className="bill-status-pill"><span />Coming soon</span></div>
          )}
        </div>
      </section>

      <section className="bill-how-section" id="how-it-works">
        <div className="bill-public-container">
          <div className="bill-section-heading bill-section-heading--center"><div className="bill-eyebrow">SIMPLE BY DESIGN</div><h2>How bill payments work</h2><p>A clear, review-first process for supported services.</p></div>
          <div className="bill-steps">
            <article className="bill-step"><span className="bill-step__number">01</span><span className="bill-step__icon"><Grid2X2 size={21} /></span><h3>Choose a service</h3><p>Select a bill category and check for an available provider in your region.</p></article>
            <article className="bill-step"><span className="bill-step__number">02</span><span className="bill-step__icon"><LockKeyhole size={21} /></span><h3>Sign in securely</h3><p>Continue to your authenticated account to enter service details and request a live quote.</p></article>
            <article className="bill-step"><span className="bill-step__number">03</span><span className="bill-step__icon"><ShieldCheck size={21} /></span><h3>Review before paying</h3><p>Confirm the provider, amount and any applicable charges before authorizing a payment.</p></article>
            <article className="bill-step"><span className="bill-step__number">04</span><span className="bill-step__icon"><Check size={21} /></span><h3>Track your status</h3><p>When available, view payment progress and outcome in your account's transaction history.</p></article>
          </div>
          <div className="bill-process-note"><Clock3 size={16} /><span>Payment timing depends on the selected provider and service. No delivery time is guaranteed on this page.</span></div>
        </div>
      </section>

      <section className="bill-wallet-section">
        <div className="bill-public-container bill-wallet-layout">
          <div className="bill-wallet-copy"><div className="bill-eyebrow">BILL PAYMENTS, IN YOUR ACCOUNT</div><h2>Manage services with more clarity</h2><p>ExaEarn is building a more convenient way to review supported service payments alongside your account activity. Available funding methods and service coverage depend on live integrations.</p><a className="bill-text-link" href={actionHref}>Sign in to view your account <ArrowRight size={15} /></a></div>
          <div className="bill-wallet-mock">
            <div className="bill-wallet-mock__top"><span>ACCOUNT ACTIVITY</span><span className="bill-wallet-mock__shield"><ShieldCheck size={17} /></span></div>
            <div className="bill-wallet-mock__balance">Bill payment activity <small>Account only</small></div>
            <div className="bill-wallet-mock__line" />
            <div className="bill-wallet-mock__activity"><span className="bill-wallet-mock__icon"><Smartphone size={17} /></span><span><strong>Service payments</strong><small>Appears after a confirmed payment</small></span><span className="bill-mock-muted">No records</span></div>
            <div className="bill-wallet-mock__activity"><span className="bill-wallet-mock__icon"><CreditCard size={17} /></span><span><strong>Funding source</strong><small>Shown for supported methods only</small></span><span className="bill-mock-muted">—</span></div>
            <div className="bill-wallet-mock__foot"><LockKeyhole size={14} /> Private account information is never shown publicly</div>
          </div>
        </div>
      </section>

      <section className="bill-security-section" id="security">
        <div className="bill-public-container">
          <div className="bill-section-heading bill-section-heading--center"><div className="bill-eyebrow">PROTECTION AT EVERY STEP</div><h2>Designed around safer payments</h2><p>Payments are protected by authenticated controls and provider checks—not promises of risk-free transactions.</p></div>
          <div className="bill-security-grid">
            <article><span><LockKeyhole size={20} /></span><h3>Authenticated access</h3><p>Payment operations are restricted to signed-in accounts.</p></article>
            <article><span><ShieldCheck size={20} /></span><h3>Fail-closed processing</h3><p>Transactions remain unavailable until provider readiness and execution controls are satisfied.</p></article>
            <article><span><Check size={20} /></span><h3>Review before confirmation</h3><p>Service, amount and quoted charges should be reviewed before any future payment is authorized.</p></article>
          </div>
          <p className="bill-security-disclaimer">No security measure removes all risk. Always verify the service details and follow the terms shown in your authenticated account.</p>
        </div>
      </section>

      <section className="bill-faq-section" id="faq">
        <div className="bill-public-container bill-faq-layout">
          <div className="bill-faq-intro"><div className="bill-eyebrow">HELP CENTER</div><h2>Frequently asked questions</h2><p>Important details about service availability and payment protection.</p><a className="bill-text-link" href={actionHref}>Need account support? Sign in <ArrowRight size={15} /></a></div>
          <div className="bill-faq-list">
            {faqs.map((item, index) => (
              <article className={`bill-faq-item${openQuestion === index ? " is-open" : ""}`} key={item.question}>
                <button type="button" aria-expanded={openQuestion === index} onClick={() => setOpenQuestion(openQuestion === index ? null : index)}><span>{item.question}</span><span className="bill-faq-toggle">{openQuestion === index ? <X size={15} /> : <ChevronDown size={15} />}</span></button>
                {openQuestion === index && <p>{item.answer}</p>}
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bill-final-cta">
        <div className="bill-public-container bill-final-cta__inner"><div><div className="bill-eyebrow">A MORE CONVENIENT WAY TO PAY</div><h2>Explore ExaEarn Bill Payments</h2><p>Check what is currently supported and continue securely to your account.</p></div><a className="bill-button bill-button--gold" href={actionHref}>Sign in to continue <ArrowRight size={16} /></a></div>
      </section>
    </div>
  );
}
