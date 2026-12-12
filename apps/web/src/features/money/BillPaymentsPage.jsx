import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bus,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock3,
  Copy,
  CreditCard,
  Droplets,
  Eye,
  EyeOff,
  Globe2,
  GraduationCap,
  Headphones,
  HeartPulse,
  Landmark,
  Leaf,
  MoreHorizontal,
  Phone,
  ReceiptText,
  Search,
  ShieldCheck,
  Smartphone,
  Tv,
  Trophy,
  Wifi,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  BILL_PAYMENT_CATEGORIES,
  BILL_PAYMENT_FEATURE_FLAGS,
  filterBillPaymentCategories,
  validateBillPaymentDetails,
} from "./billPaymentsModel.js";
import "./billPayments.css";

const CATEGORY_ICONS = {
  phone: Phone,
  wifi: Wifi,
  zap: Zap,
  tv: Tv,
  globe: Globe2,
  droplet: Droplets,
  school: GraduationCap,
  bus: Bus,
  landmark: Landmark,
  shield: ShieldCheck,
  "heart-pulse": HeartPulse,
  trophy: Trophy,
  leaf: Leaf,
  ellipsis: MoreHorizontal,
};

const CURRENCY_OPTIONS = ["NGN", "USD", "USDT", "EUR", "GBP", "BTC"];
const HISTORY_STATUSES = ["All", "Processing", "Completed", "Failed"];
const HISTORY_DATES = ["Any time", "7 days", "30 days", "Custom"];
const DATA_PERIODS = ["Daily", "Weekly", "Monthly", "Other"];
const UPCOMING_FEATURES = [
  ["scheduledPayments", "Scheduled payments"],
  ["automaticRenewals", "Automatic subscription renewal"],
  ["reminders", "Bill payment reminders"],
  ["cashback", "Cashback & rewards"],
  ["internationalPayments", "International bill payments"],
  ["countryCurrencySelection", "Country & bill currency selection"],
];

function getPayloadData(payload) {
  return payload?.data && typeof payload.data === "object" ? payload.data : payload;
}

function formatAmount(value, currency) {
  if (value === null || value === undefined || value === "") return "Unavailable";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Unavailable";
  if (["NGN", "USD", "EUR", "GBP"].includes(currency)) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
        maximumFractionDigits: 2,
      }).format(amount);
    } catch {
      return `${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
    }
  }
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${currency}`;
}

function recipientLabel(category) {
  if (category === "airtime" || category === "mobile-data") return "Phone number";
  if (category === "electricity") return "Meter number";
  if (category === "cable-tv") return "Smartcard / IUC number";
  return "Account or recipient reference";
}

function recipientPlaceholder(category) {
  if (category === "airtime" || category === "mobile-data") return "Enter phone number";
  if (category === "electricity") return "Enter meter number";
  if (category === "cable-tv") return "Enter smartcard or IUC number";
  return "Enter provider account reference";
}

function HeaderButton({ label, onClick, children }) {
  return (
    <button type="button" className="bill-header-icon" onClick={onClick} aria-label={label}>
      {children}
    </button>
  );
}

function FilterChips({ items, selected, onSelect, label }) {
  return (
    <div className="bill-filter-row" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          type="button"
          key={item}
          aria-pressed={selected === item}
          className={selected === item ? "is-selected" : ""}
          onClick={() => onSelect(item)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}

export default function BillPaymentsPage({
  onBack,
  onAddMoney,
  onSupport,
  portfolioValue,
  portfolioCurrency,
  portfolioLoading,
  portfolioError,
  onRetryPortfolio,
  hideBalances,
  balancesRevealed,
  onRevealBalances,
  initialSelection,
}) {
  const { request } = useAuth();
  const [view, setView] = useState("home");
  const [historyReturnView, setHistoryReturnView] = useState("home");
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [provider, setProvider] = useState("");
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [meterType, setMeterType] = useState("Prepaid");
  const [dataPeriod, setDataPeriod] = useState("Monthly");
  const [dataPlanSelected, setDataPlanSelected] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [historyStatus, setHistoryStatus] = useState("All");
  const [historyDate, setHistoryDate] = useState("Any time");
  const [historyCategory, setHistoryCategory] = useState("All services");
  const [currency, setCurrency] = useState(String(portfolioCurrency || "USDT").toUpperCase());
  const [convertedBalance, setConvertedBalance] = useState(null);
  const [balanceError, setBalanceError] = useState("");
  const [balanceRequesting, setBalanceRequesting] = useState(false);
  const [localBalanceVisible, setLocalBalanceVisible] = useState(true);
  const conversionSequence = useRef(0);

  useEffect(() => {
    if (!initialSelection) return;
    setCategoryId(initialSelection.categoryId || "");
    setAmount(initialSelection.amount || "");
    setProvider("");
    setRecipient("");
    setView("service");
  }, [initialSelection]);

  const selectedCategory = BILL_PAYMENT_CATEGORIES.find((item) => item.id === categoryId) || null;
  const categories = useMemo(() => filterBillPaymentCategories(search), [search]);
  const balanceVisible = hideBalances ? balancesRevealed : localBalanceVisible;
  const currentBalance = currency === String(portfolioCurrency || "USDT").toUpperCase()
    ? portfolioValue
    : convertedBalance?.total_value;
  const currentBalanceError = currency === String(portfolioCurrency || "USDT").toUpperCase()
    ? portfolioError
    : balanceError;
  const currentBalanceLoading = portfolioLoading || balanceRequesting;
  const historyCategories = useMemo(
    () => ["All services", ...BILL_PAYMENT_CATEGORIES.map((item) => item.title)],
    [],
  );
  const SelectedIcon = selectedCategory ? CATEGORY_ICONS[selectedCategory.icon] : ReceiptText;

  useEffect(() => () => {
    conversionSequence.current += 1;
  }, []);

  const openCategory = (category) => {
    setCategoryId(category.id);
    setProvider("");
    setRecipient("");
    setAmount("");
    setDetailsError("");
    setDataPlanSelected(false);
    setView("service");
  };

  const openHistory = () => {
    setHistoryReturnView(view === "history" ? "home" : view);
    setView("history");
  };

  const goBack = () => {
    if (view === "home") onBack();
    else if (view === "history") setView(historyReturnView);
    else if (view === "review") setView("service");
    else setView("home");
  };

  const selectCurrency = async (nextCurrency) => {
    if (nextCurrency === currency) return;
    const sequence = ++conversionSequence.current;
    setCurrency(nextCurrency);
    setBalanceError("");
    setConvertedBalance(null);
    if (nextCurrency === String(portfolioCurrency || "USDT").toUpperCase()) {
      setBalanceRequesting(false);
      return;
    }

    setBalanceRequesting(true);
    try {
      const payload = await request(`/api/portfolio?base_currency=${encodeURIComponent(nextCurrency)}`, { method: "GET" });
      const data = getPayloadData(payload);
      if (!data || data.total_value === undefined || data.total_value === null) {
        throw new Error(`Portfolio valuation in ${nextCurrency} is unavailable.`);
      }
      if (String(data.currency || "").toUpperCase() !== nextCurrency) {
        throw new Error(`Portfolio valuation in ${nextCurrency} is unavailable.`);
      }
      if (conversionSequence.current === sequence) setConvertedBalance(data);
    } catch (error) {
      if (conversionSequence.current === sequence) setBalanceError(error?.message || `Portfolio valuation in ${nextCurrency} is unavailable.`);
    } finally {
      if (conversionSequence.current === sequence) setBalanceRequesting(false);
    }
  };

  const toggleBalance = () => {
    if (hideBalances) onRevealBalances();
    else setLocalBalanceVisible((visible) => !visible);
  };

  const reviewPayment = () => {
    const error = validateBillPaymentDetails({
      category: selectedCategory?.id,
      provider,
      recipient,
      amount,
      dataPlanSelected,
    });
    setDetailsError(error);
    if (!error) setView("review");
  };

  return (
    <main className="bill-payments">
      <header className="bill-header">
        <div className="bill-header-inner">
          <button type="button" className="bill-back-button" onClick={goBack} aria-label={view === "home" ? "Back to Money" : "Back"}>
            <ArrowLeft size={18} />
          </button>
          <div className="bill-heading-copy">
            <span>EXAEARN · MONEY</span>
            <h1>{view === "home" ? "Bill Payments" : view === "history" ? "Payment history" : view === "review" ? "Review payment" : selectedCategory?.title}</h1>
          </div>
          <div className="bill-header-actions">
            <HeaderButton label="Bill payment history" onClick={openHistory}><Clock3 size={18} /></HeaderButton>
            <HeaderButton label="Contact customer support" onClick={onSupport}><Headphones size={18} /></HeaderButton>
          </div>
        </div>
      </header>

      <div className="bill-page-content">
        {view === "home" ? (
          <>
            <section className="bill-balance-card" aria-label="Available wallet balance">
              <div className="bill-balance-heading">
                <div>
                  <span className="bill-eyebrow">Available balance</span>
                  <strong className="bill-balance-amount" aria-live="polite">
                    {currentBalanceLoading ? <span className="bill-skeleton" aria-label="Loading balance" /> : balanceVisible ? currentBalanceError ? "Unavailable" : formatAmount(currentBalance, currency) : "••••••"}
                  </strong>
                </div>
                <div className="bill-balance-controls">
                  <label className="bill-currency-select">
                    <span className="sr-only">Balance currency</span>
                    <select value={currency} onChange={(event) => void selectCurrency(event.target.value)} aria-label="Balance currency">
                      {[...new Set([String(portfolioCurrency || "USDT").toUpperCase(), ...CURRENCY_OPTIONS])].map((item) => (
                        <option key={item} value={item}>{item}</option>
                      ))}
                    </select>
                    <ChevronDown size={13} aria-hidden="true" />
                  </label>
                  <button type="button" className="bill-visibility-button" onClick={toggleBalance} aria-label={balanceVisible ? "Hide available balance" : "Show available balance"}>
                    {balanceVisible ? <Eye size={16} /> : <EyeOff size={16} />}
                  </button>
                </div>
              </div>
              {currentBalanceError ? (
                <div className="bill-balance-error" role="status">
                  <span>{currentBalanceError}</span>
                  <button type="button" onClick={currency === String(portfolioCurrency || "USDT").toUpperCase() ? onRetryPortfolio : () => void selectCurrency(currency)}>Retry</button>
                </div>
              ) : null}
              <div className="bill-balance-footer">
                <span><ShieldCheck size={14} /> Shared ExaEarn wallet</span>
                <button type="button" className="bill-add-money" onClick={onAddMoney}><span>+</span>Add Money</button>
              </div>
            </section>

            <div className="bill-preview-notice" role="status">
              <CircleAlert size={17} aria-hidden="true" />
              <p>Bill providers are not connected yet. Explore the preview, but no payment or wallet deduction is available.</p>
            </div>

            <div className="bill-search" role="search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search bills, services or providers"
                aria-label="Search bills, services or providers"
              />
              {search ? <button type="button" onClick={() => setSearch("")} aria-label="Clear search"><X size={17} /></button> : null}
            </div>

            <section className="bill-section" aria-labelledby="bill-category-title">
              <div className="bill-section-heading">
                <div>
                  <h2 id="bill-category-title">Pay a bill</h2>
                  <p>Choose a service to explore its setup status.</p>
                </div>
                <span>{categories.length} services</span>
              </div>
              {categories.length ? (
                <div className="bill-category-grid">
                  {categories.map((category) => {
                    const Icon = CATEGORY_ICONS[category.icon];
                    return (
                      <button type="button" key={category.id} className="bill-category-card" onClick={() => openCategory(category)} aria-label={`${category.title}. Provider connection coming soon.`}>
                        <span className="bill-category-icon"><Icon size={19} aria-hidden="true" /></span>
                        <strong>{category.title}</strong>
                        <small>Coming soon</small>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="bill-empty-state" role="status">
                  <Search size={21} />
                  <strong>No matching services</strong>
                  <span>Try a category name or one of the requested provider examples.</span>
                </div>
              )}
            </section>

            <section className="bill-section">
              <div className="bill-section-heading">
                <div>
                  <h2>Recent payments</h2>
                  <p>Confirmed bill receipts will appear here after provider integration.</p>
                </div>
                <button type="button" className="bill-text-action" onClick={openHistory}>History <ChevronRight size={14} /></button>
              </div>
              <div className="bill-empty-state">
                <span className="bill-empty-icon"><ReceiptText size={21} /></span>
                <strong>No bill payments yet</strong>
                <span>Saved beneficiaries and repeat payments need a connected transaction service.</span>
              </div>
            </section>

            <section className="bill-section">
              <div className="bill-section-heading">
                <div>
                  <h2>Coming to Money</h2>
                  <p>Features remain off until their services are ready.</p>
                </div>
              </div>
              <div className="bill-feature-list">
                {UPCOMING_FEATURES.map(([flag, title]) => (
                  <div key={flag} className="bill-feature-row">
                    <span>{title}</span>
                    <small>{BILL_PAYMENT_FEATURE_FLAGS[flag] ? "Available" : "Coming soon"}</small>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : view === "history" ? (
          <section className="bill-subpage">
            <p className="bill-subpage-intro">Only provider-confirmed bill transactions appear here. No bill-payment history service is connected.</p>
            <div className="bill-search">
              <Search size={17} aria-hidden="true" />
              <input type="search" value={historySearch} onChange={(event) => setHistorySearch(event.target.value)} placeholder="Search history" aria-label="Search bill payment history" />
              {historySearch ? <button type="button" onClick={() => setHistorySearch("")} aria-label="Clear history search"><X size={17} /></button> : null}
            </div>
            <FilterChips items={HISTORY_STATUSES} selected={historyStatus} onSelect={setHistoryStatus} label="Filter by transaction status" />
            <FilterChips items={HISTORY_DATES} selected={historyDate} onSelect={setHistoryDate} label="Filter by date" />
            <FilterChips items={historyCategories} selected={historyCategory} onSelect={setHistoryCategory} label="Filter by bill category" />
            <div className="bill-empty-state">
              <span className="bill-empty-icon"><Clock3 size={21} /></span>
              <strong>No bill transactions</strong>
              <span>{historySearch || historyStatus !== "All" || historyDate !== "Any time" || historyCategory !== "All services" ? "No transactions match these filters." : "Confirmed bill payments and receipts will appear after a live provider is connected."}</span>
            </div>
          </section>
        ) : view === "service" ? (
          <section className="bill-subpage">
            <div className="bill-preview-notice">
              <CircleAlert size={17} aria-hidden="true" />
              <p>Preview only · provider lookup, live pricing, and payment are not connected.</p>
            </div>

            <div className="bill-field-group">
              <div className="bill-field-heading">
                <label>Provider</label>
                <span>Required</span>
              </div>
              {selectedCategory?.providerExamples.length ? (
                <>
                  <p className="bill-field-note">Examples only—not connected providers or official brand assets.</p>
                  <div className="bill-provider-list">
                    {selectedCategory.providerExamples.map((item) => (
                      <button type="button" key={item} className={provider === item ? "is-selected" : ""} aria-pressed={provider === item} onClick={() => setProvider(item)}>
                        <span className="bill-provider-mark"><Smartphone size={16} /></span>
                        <strong>{item}</strong>
                        <small>Preview</small>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="bill-provider-unavailable">
                  <Landmark size={18} />
                  <span><strong>No provider catalogue</strong><small>Provider choices must come from a live service integration.</small></span>
                  <small>Coming soon</small>
                </div>
              )}
            </div>

            {selectedCategory?.id === "electricity" ? (
              <div className="bill-field-group">
                <label>Meter type</label>
                <div className="bill-choice-row">
                  {["Prepaid", "Postpaid"].map((item) => <button type="button" key={item} className={meterType === item ? "is-selected" : ""} aria-pressed={meterType === item} onClick={() => setMeterType(item)}>{item}</button>)}
                </div>
                <div className="bill-inline-notice"><CircleAlert size={15} /><span>Meter verification and customer details are unavailable until a provider is connected.</span></div>
                <dl className="bill-unverified-details">
                  <div><dt>Customer name</dt><dd>Awaiting provider verification</dd></div>
                  <div><dt>Service address</dt><dd>Not returned</dd></div>
                </dl>
              </div>
            ) : null}

            {selectedCategory?.id === "cable-tv" ? (
              <div className="bill-field-group">
                <div className="bill-inline-notice"><CircleAlert size={15} /><span>Smartcard verification and subscription packages will come from the live TV provider.</span></div>
                <dl className="bill-unverified-details">
                  <div><dt>Customer</dt><dd>Awaiting provider verification</dd></div>
                  <div><dt>Subscription package</dt><dd>Unavailable</dd></div>
                  <div><dt>Renewal options</dt><dd>Unavailable</dd></div>
                </dl>
              </div>
            ) : null}

            {selectedCategory?.id === "mobile-data" ? (
              <div className="bill-field-group">
                <label>Plan period</label>
                <FilterChips items={DATA_PERIODS} selected={dataPeriod} onSelect={(period) => { setDataPeriod(period); setDataPlanSelected(false); }} label="Choose a data plan period" />
                <div className="bill-provider-unavailable">
                  <Wifi size={18} />
                  <span><strong>No live data plans</strong><small>{dataPeriod} bundles, allowance, validity, and price need a provider catalogue.</small></span>
                </div>
                <button type="button" className="bill-secondary-button" disabled onClick={() => setDataPlanSelected(false)}>Plans unavailable</button>
              </div>
            ) : null}

            <div className="bill-field-group">
              <label htmlFor="bill-recipient">{recipientLabel(selectedCategory?.id)}</label>
              <input
                id="bill-recipient"
                value={recipient}
                onChange={(event) => { setRecipient(event.target.value); setDetailsError(""); }}
                placeholder={recipientPlaceholder(selectedCategory?.id)}
                inputMode={["airtime", "mobile-data", "electricity", "cable-tv"].includes(selectedCategory?.id) ? "numeric" : "text"}
                maxLength={40}
              />
              {["airtime", "mobile-data"].includes(selectedCategory?.id) ? <p className="bill-field-note">Contact selection and automatic network lookup are not available in this build.</p> : null}
            </div>

            {selectedCategory?.id !== "mobile-data" ? (
              <div className="bill-field-group">
                <label htmlFor="bill-amount">Amount · NGN</label>
                <input
                  id="bill-amount"
                  value={amount}
                  onChange={(event) => { setAmount(event.target.value.replace(/[^\d.]/g, "")); setDetailsError(""); }}
                  placeholder="0.00"
                  inputMode="decimal"
                />
                {selectedCategory?.id === "airtime" ? (
                  <div className="bill-quick-amounts" aria-label="Quick airtime amounts">
                    {["100", "200", "500", "1000", "2000", "5000"].map((item) => (
                      <button type="button" key={item} className={amount === item ? "is-selected" : ""} aria-pressed={amount === item} onClick={() => { setAmount(item); setDetailsError(""); }}>₦{Number(item).toLocaleString()}</button>
                    ))}
                  </div>
                ) : null}
                {selectedCategory?.id === "electricity" ? <p className="bill-field-note">Service charges and total payable will come from the live quote.</p> : null}
              </div>
            ) : null}

            {detailsError ? <p className="bill-form-error" role="alert">{detailsError}</p> : null}

            <div className="bill-payment-method is-unavailable">
              <span><CreditCard size={17} /></span>
              <div><strong>Payment method</strong><small>Wallet options appear after the provider confirms supported funding methods.</small></div>
              <span className="bill-lock-label">Unavailable</span>
            </div>

            <button type="button" className="bill-primary-button" disabled={!provider || (selectedCategory?.id === "mobile-data" && !dataPlanSelected)} onClick={reviewPayment}>
              Review payment <ArrowRight size={16} />
            </button>
          </section>
        ) : (
          <section className="bill-subpage">
            {selectedCategory ? (
              <>
                <div className="bill-review-card">
                  <div className="bill-review-provider">
                    <span className="bill-category-icon"><SelectedIcon size={20} /></span>
                    <span><strong>{selectedCategory.title}</strong><small>{provider} · Preview only</small></span>
                  </div>
                  <div className="bill-review-divider" />
                  <div className="bill-review-row"><span>Recipient</span><strong>{recipient}</strong></div>
                  {selectedCategory.id === "electricity" ? <div className="bill-review-row"><span>Meter type</span><strong>{meterType}</strong></div> : null}
                  <div className="bill-review-row"><span>Payment amount</span><strong>{amount ? formatAmount(amount, "NGN") : "Plan price unavailable"}</strong></div>
                  {selectedCategory.id === "mobile-data" ? <div className="bill-review-row"><span>Data plan</span><strong>Unavailable · {dataPeriod}</strong></div> : null}
                  <div className="bill-review-row"><span>Service fee</span><strong className="is-muted">Unavailable</strong></div>
                  <div className="bill-review-row"><span>Total payable</span><strong className="is-muted">Unavailable</strong></div>
                  <div className="bill-review-row"><span>Funding wallet</span><strong className="is-muted">Not available</strong></div>
                </div>
                <div className="bill-preview-notice">
                  <ShieldCheck size={17} aria-hidden="true" />
                  <p>No authorization or transaction was created. A provider must return a verified quote and supported wallet before secure confirmation can be enabled.</p>
                </div>
                <button type="button" className="bill-primary-button is-disabled" disabled aria-label="Payment authorization unavailable until a bill provider is connected">
                  Payment unavailable <ShieldCheck size={15} />
                </button>
                <button type="button" className="bill-back-to-details" onClick={() => setView("service")}>Back to details</button>
              </>
            ) : null}
          </section>
        )}
      </div>
    </main>
  );
}
