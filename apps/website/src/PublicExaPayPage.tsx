import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bluetooth,
  Check,
  ChevronDown,
  CreditCard,
  Info,
  QrCode,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Store,
  WifiOff,
} from "lucide-react";
import { getAssetMetadata } from "../../../packages/config/src/assetMetadata";
import { tx } from "./i18n";
import "./styles/exapay.css";

type PublicExaPayPageProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  siteHref: (path: string) => string;
  routePath?: string;
};

type Feature = {
  id: string;
  status: "simulation" | "sandbox" | "available" | "beta" | "unavailable";
  label: string;
};

type Capabilities = {
  features?: Feature[];
  merchant?: {
    application?: string;
    sandbox_checkout?: string;
    production_readiness?: string;
  };
  offline?: {
    enabled?: boolean;
    redemption_enabled?: boolean;
    environment?: string;
  };
  assets?: string[];
};

function extractCapabilities(payload: unknown): Capabilities | null {
  if (!payload || typeof payload !== "object") return null;
  const data = (payload as { data?: unknown }).data;
  return data && typeof data === "object" ? data as Capabilities : null;
}

function FeatureCard({ icon, title, copy, status, onExplore }: {
  icon: ReactNode;
  title: string;
  copy: string;
  status: "available" | "simulation" | "sandbox" | "beta" | "unavailable";
  onExplore?: () => void;
}) {
  const label = status === "available"
    ? "Available"
    : status === "simulation"
      ? "Simulation"
      : status === "sandbox"
        ? "Sandbox"
        : status === "beta"
          ? "Beta"
          : "Unavailable";
  return (
    <article>
      <span>{icon}</span>
      <h3>{tx(title)}</h3>
      <p>{tx(copy)}</p>
      <small className={status === "available" ? "is-available" : ""}>{tx(label)}</small>
      <button type="button" disabled={status === "unavailable"} onClick={onExplore}>{tx("Explore")}<ArrowRight size={14}/></button>
    </article>
  );
}

function SectionHeading({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return <div className="exapay-section-heading"><span>{tx(eyebrow)}</span><h2>{tx(title)}</h2><p>{tx(copy)}</p></div>;
}

function DemoQr() {
  return (
    <div className="exapay-demo-qr" aria-label={tx("Illustrative QR code")}>
      {Array.from({ length: 49 }).map((_, index) => (
        <i key={index} className={(index * 7 + index * index) % 5 < 2 ? "filled" : ""}/>
      ))}
      <span>EXAPAY</span>
    </div>
  );
}

export default function PublicExaPayPage({ apiBaseUrl, appUrl, siteHref, routePath = "/exapay" }: PublicExaPayPageProps) {
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"send" | "receive">("send");
  const [amount, setAmount] = useState("100");
  const [asset, setAsset] = useState("USDT");
  const [recipient, setRecipient] = useState("");
  const [recipientMethod, setRecipientMethod] = useState("Username");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [activeSection, setActiveSection] = useState("overview");

  const apiUrl = (path: string) => `${apiBaseUrl.replace(/\/+$/, "")}${path}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(apiUrl("/api/v1/exapay/capabilities"), {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("ExaPay capabilities unavailable");
        const data = extractCapabilities(await response.json());
        if (active) setCapabilities(data);
      } catch (loadError) {
        if (active && !(loadError instanceof DOMException && loadError.name === "AbortError")) {
          setCapabilities(null);
          setError("ExaPay capability information is temporarily unavailable.");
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
    if (routePath === "/exapay/send") setTab("send");
    if (routePath === "/exapay/receive") setTab("receive");
  }, [routePath]);

  const featureStatus = (id: string): "available" | "simulation" | "sandbox" | "beta" | "unavailable" => {
    const feature = capabilities?.features?.find((item) => item.id === id);
    return feature?.status || "unavailable";
  };

  const assets = useMemo(
    () => (capabilities?.assets || ["USDT", "USDC"]).map((code) => {
      const metadata = getAssetMetadata({ symbol: code });
      return { code, name: metadata.name, logoUrl: metadata.logoUrl, color: metadata.color };
    }),
    [capabilities]
  );
  const validAmount = /^\d+(?:\.\d{1,2})?$/.test(amount) && Number(amount) > 0;
  const authParams = new URLSearchParams({
    returnTo: "/exapay",
    mode: tab,
    asset,
    amount: validAmount ? amount : "0",
    recipient,
  });
  const authUrl = (page: "login" | "register") => appUrl(`/${page}?${authParams.toString()}`);

  const persistPreset = () => {
    try {
      window.localStorage.setItem("exaearn_exapay_preset", JSON.stringify({
        mode: tab,
        asset,
        amount,
        recipient,
        recipientMethod,
      }));
    } catch {
      // URL parameters preserve the selection.
    }
  };

  const scrollTo = (id: string) => {
    setActiveSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div className="exapay-page">
      <nav className="exapay-product-nav" aria-label={tx("ExaPay products")}>
        <button type="button" className={activeSection === "overview" ? "active" : ""} onClick={() => scrollTo("overview")}>{tx("Overview")}</button>
        <button type="button" className={activeSection === "send-receive" ? "active" : ""} onClick={() => scrollTo("send-receive")}>{tx("Send & Receive")}</button>
        <button type="button" className={activeSection === "scan-pay" ? "active" : ""} onClick={() => scrollTo("scan-pay")}>{tx("Scan & Pay")}</button>
        <button type="button" className={activeSection === "merchant" ? "active" : ""} onClick={() => scrollTo("merchant")}>{tx("Merchant Payments")}</button>
        <button type="button" className={activeSection === "bill-payments" ? "active" : ""} onClick={() => scrollTo("bill-payments")}>{tx("Bill Payments")}</button>
        <button type="button" className={activeSection === "offline" ? "active" : ""} onClick={() => scrollTo("offline")}>{tx("Offline Payments")}</button>
        <button type="button" className={activeSection === "faqs" ? "active" : ""} onClick={() => scrollTo("faqs")}>{tx("FAQs")}</button>
      </nav>

      <section className="exapay-hero" id="overview">
        <div>
          <span>{tx("INTRODUCING EXAPAY")}</span>
          <h1>{tx("Your Money. Your Freedom. Beyond Boundaries.")}</h1>
          <p>{tx("Send, receive and spend supported digital assets through one connected payment experience. Discover a smarter way to manage everyday transactions with ExaPay.")}</p>
          <div>
            <a href={authUrl("login")} onClick={persistPreset}>{tx("Get Started")}<ArrowRight size={16}/></a>
            <a href={appUrl("/login?returnTo=/exapay&mode=merchant")}>{tx("Become a Merchant")}</a>
          </div>
          <div className="exapay-hero-capabilities">
            <span><ArrowUpRight size={15}/>{tx("Send")}</span>
            <span><ArrowDownLeft size={15}/>{tx("Receive")}</span>
            <span><QrCode size={15}/>{tx("Scan")}</span>
            <span><Store size={15}/>{tx("Merchant")}</span>
          </div>
        </div>
        <div className="exapay-phone-preview" aria-label={tx("ExaPay product demonstration")}>
          <div className="exapay-phone">
            <header><span>ExaPay</span><small>{tx("Demo")}</small></header>
            <p>{tx("Available balance")}</p>
            <strong>•••• <small>simUSDT</small></strong>
            <div className="exapay-phone-actions">
              <span><ArrowUpRight size={16}/>{tx("Send")}</span>
              <span><ArrowDownLeft size={16}/>{tx("Receive")}</span>
              <span><QrCode size={16}/>{tx("Scan")}</span>
              <span><CreditCard size={16}/>{tx("Pay")}</span>
            </div>
            <div className="exapay-phone-activity">
              <span>{tx("Recent activity")}</span>
              <p><strong>{tx("Payment request")}</strong><small>{tx("Illustrative")}</small></p>
              <p><strong>{tx("Transfer")}</strong><small>{tx("Illustrative")}</small></p>
            </div>
          </div>
          <div className="exapay-floating-card exapay-floating-success"><Check size={17}/><span><strong>{tx("Payment Successful")}</strong><small>{tx("Product demonstration")}</small></span></div>
          <div className="exapay-floating-card exapay-floating-scan"><QrCode size={17}/><span><strong>{tx("Scan to Pay")}</strong><small>{tx("Product demonstration")}</small></span></div>
        </div>
      </section>

      <section className="exapay-solutions">
        <SectionHeading eyebrow="PAYMENT SOLUTIONS" title="One Payment Ecosystem. Endless Possibilities." copy="Explore operational, simulation and upcoming ExaPay experiences."/>
        <div>
          <FeatureCard icon={<ArrowUpRight size={20}/>} title="Send Money" copy="Transfer supported digital assets to eligible recipients." status={featureStatus("send_receive")} onExplore={() => scrollTo("send-receive")}/>
          <FeatureCard icon={<ArrowDownLeft size={20}/>} title="Receive Money" copy="Receive payments through supported ExaPay channels." status={featureStatus("send_receive")} onExplore={() => scrollTo("send-receive")}/>
          <FeatureCard icon={<QrCode size={20}/>} title="Scan & Pay" copy="Explore QR-based payment experiences." status={featureStatus("scan_pay")} onExplore={() => scrollTo("scan-pay")}/>
          <FeatureCard icon={<Store size={20}/>} title="Merchant Payments" copy="Discover payment acceptance solutions for businesses." status={featureStatus("merchant_payments")} onExplore={() => scrollTo("merchant")}/>
          <FeatureCard icon={<ReceiptText size={20}/>} title="Bill Payments" copy="Pay supported utilities and digital services." status={featureStatus("bill_payments")} onExplore={() => scrollTo("bill-payments")}/>
          <FeatureCard icon={<WifiOff size={20}/>} title="Offline Payments" copy="Explore ExaEarn's experimental offline payment technology." status={featureStatus("offline_payments")} onExplore={() => scrollTo("offline")}/>
        </div>
      </section>

      <section className="exapay-send-receive" id="send-receive">
        <SectionHeading eyebrow="SEND & RECEIVE" title="Move Money With Ease" copy="Review a public demonstration before authentication."/>
        <div>
          <div className="exapay-send-info">
            <h3>{tx("Supported payment flows")}</h3>
            {[
              ["ExaPay user-to-user transfers", "Use an eligible ExaEarn username or recipient identifier."],
              ["Cryptocurrency transfers", "Review the asset, amount and server-calculated quote."],
              ["Payment requests", "Create a request only through authenticated ExaPay."],
              ["Fiat transfers", "Availability depends on the configured payment route."],
            ].map(([title, copy]) => <article key={title}><Check size={16}/><span><strong>{tx(title)}</strong><small>{tx(copy)}</small></span></article>)}
          </div>
          <div className="exapay-demo-card">
            <div className="exapay-demo-tabs">
              <button type="button" className={tab === "send" ? "active" : ""} onClick={() => setTab("send")}>{tx("Send")}</button>
              <button type="button" className={tab === "receive" ? "active" : ""} onClick={() => setTab("receive")}>{tx("Receive")}</button>
            </div>
            {tab === "send" ? (
              <>
                <label><span>{tx("You Send")}</span><div><input value={amount} onChange={(event) => /^\d*(?:\.\d*)?$/.test(event.target.value) && setAmount(event.target.value)} inputMode="decimal"/><select value={asset} onChange={(event) => setAsset(event.target.value)}>{assets.map((item) => <option value={item.code} key={item.code}>{item.code}</option>)}</select></div></label>
                <label><span>{tx("Recipient method")}</span><select value={recipientMethod} onChange={(event) => setRecipientMethod(event.target.value)}><option>Username</option><option>Wallet QR</option></select></label>
                <label><span>{tx("Recipient")}</span><input value={recipient} onChange={(event) => setRecipient(event.target.value)} placeholder={tx("Enter username or identifier")}/></label>
                <div className="exapay-demo-summary"><span>{tx("Recipient receives")}</span><strong>{validAmount ? `${amount} ${asset}` : "--"}</strong><span>{tx("Estimated fee")}</span><strong>{tx("Available after sign-in")}</strong></div>
                <a href={authUrl("login")} onClick={persistPreset}>{tx("Sign In to Send")}<ArrowRight size={15}/></a>
              </>
            ) : (
              <>
                <label><span>{tx("Supported asset")}</span><select value={asset} onChange={(event) => setAsset(event.target.value)}>{assets.map((item) => <option value={item.code} key={item.code}>{item.code}</option>)}</select></label>
                <label><span>{tx("Payment request amount")}</span><input value={amount} onChange={(event) => /^\d*(?:\.\d*)?$/.test(event.target.value) && setAmount(event.target.value)} inputMode="decimal"/></label>
                <DemoQr/>
                <p className="exapay-demo-note">{tx("Illustrative QR only. Authentication is required to generate a live payment request.")}</p>
                <a href={authUrl("login")} onClick={persistPreset}>{tx("Sign In to Receive")}<ArrowRight size={15}/></a>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="exapay-scan" id="scan-pay">
        <SectionHeading eyebrow="SCAN & PAY" title="Scan. Pay. Done." copy="Review a payment request securely before confirming."/>
        <div>
          <div className="exapay-scan-phone">
            <div className="exapay-scan-camera"><QrCode size={52}/><span>{tx("Payment QR")}</span></div>
            <div className="exapay-scan-request"><span>{tx("Merchant payment request")}</span><strong>{tx("Illustrative amount")}</strong><small>{tx("Review recipient and details")}</small></div>
          </div>
          <div className="exapay-scan-copy">
            {[
              ["01", "Scan an eligible payment QR code"],
              ["02", "Review recipient and transaction details"],
              ["03", "Confirm securely through ExaPay"],
            ].map(([step, title]) => <article key={step}><span>{step}</span><p>{tx(title)}</p></article>)}
            <a href={appUrl("/login?returnTo=/exapay&mode=scan")}>{tx("Explore QR Payments")}<ArrowRight size={15}/></a>
          </div>
        </div>
      </section>

      <section className="exapay-merchant" id="merchant">
        <SectionHeading eyebrow="MERCHANT PAYMENTS" title="Grow Your Business With ExaPay" copy="Explore payment acceptance solutions connected to ExaEarn."/>
        <div>
          <div className="exapay-merchant-dashboard">
            <header><span>{tx("Merchant overview")}</span><small>{tx("Illustrative")}</small></header>
            <div><span>{tx("Payment overview")}</span><strong>{tx("No live volume shown")}</strong></div>
            <div><span>{tx("Recent transactions")}</span><strong>{tx("No live activity")}</strong></div>
            <div><span>{tx("Settlement")}</span><strong>{tx("Provider-dependent")}</strong></div>
            <div><span>{tx("Payment methods")}</span><strong>{tx("No live distribution")}</strong></div>
            <DemoQr/>
          </div>
          <div className="exapay-merchant-copy">
            {[
              ["Cryptocurrency payment acceptance", "Available through the merchant payment infrastructure."],
              ["Merchant QR payments", "Sandbox merchant QR payment routes exist."],
              ["Payment links", "Sandbox payment-link APIs exist."],
              ["Checkout integration", "Sandbox checkout is available for eligible merchant accounts."],
              ["Payment notifications", "Supported merchant activity uses server-side status and notification routes."],
              ["Transaction history", "Merchant payment records are available to authenticated merchants."],
              ["Merchant dashboard", "Authenticated merchant overview and management routes exist."],
              ["Settlement management", "Production settlement depends on provider and KYB readiness."],
              ["API integration", "Use the ExaEarn developer portal for approved documentation."],
              ["Transaction reconciliation", "Reconciliation tools and status controls are provider-dependent."],
            ].map(([title, copy]) => <article key={title}><Check size={16}/><span><strong>{tx(title)}</strong><small>{tx(copy)}</small></span></article>)}
            <div><a href={appUrl("/login?returnTo=/exapay&mode=merchant")}>{tx("Become a Merchant")}<ArrowRight size={15}/></a><a href={siteHref("/developers")}>{tx("Explore Payment Solutions")}</a></div>
          </div>
        </div>
      </section>

      <section className="exapay-bill" id="bill-payments">
        <SectionHeading eyebrow="BILL PAYMENTS" title="Everyday Payments, Simplified" copy="Explore supported bill categories from the authenticated ExaEarn dashboard. Provider and route availability is checked at the time of payment."/>
        <div>
          {[
            ["Airtime", "Supported mobile recharge routes"],
            ["Mobile Data", "Provider catalogue-dependent"],
            ["Electricity", "Eligible utility payment routes"],
            ["Internet", "Supported broadband and ISP routes"],
            ["Television", "Cable and subscription routes"],
            ["Gift Cards", "Authenticated digital commerce"],
            ["Digital subscriptions", "Provider-dependent services"],
            ["Other billers", "Additional eligible routes"],
          ].map(([title, copy]) => <article key={title}><ReceiptText size={19}/><h3>{tx(title)}</h3><p>{tx(copy)}</p><small>{tx("Route-dependent")}</small></article>)}
        </div>
        <a href={appUrl("/login?returnTo=/exapay&mode=bills")}>{tx("Explore Bill Payments")}<ArrowRight size={15}/></a>
      </section>

      <section className="exapay-offline" id="offline">
        <SectionHeading eyebrow="OFFLINE PAYMENTS" title="Beyond Internet Connectivity" copy="Explore ExaEarn's experimental technology for selected payment experiences in environments with limited connectivity."/>
        <div className="exapay-offline-demo">
          <div className="exapay-offline-device"><span><Bluetooth size={22}/></span><strong>{tx("Prepare")}</strong><small>{tx("Signed payment commitment")}</small></div>
          <div className="exapay-offline-commitment"><QrCode size={28}/><span>{tx("Exchange")}</span><small>{tx("Illustrative only")}</small></div>
          <div className="exapay-offline-device"><span><Bluetooth size={22}/></span><strong>{tx("Accept")}</strong><small>{tx("Recipient confirmation")}</small></div>
        </div>
        <div className="exapay-offline-status">
          <span><WifiOff size={24}/></span>
          <div><strong>{capabilities?.offline?.enabled ? tx("Technology preview available") : tx("Technology preview unavailable")}</strong><p>{tx("Simulation-only. Reconciliation and settlement remain subject to server authorization and connectivity.")}</p></div>
          <a href={appUrl("/login?returnTo=/exapay&mode=offline")}>{tx("Explore Offline Payments")}<ArrowRight size={15}/></a>
        </div>
      </section>

      <section className="exapay-assets" id="supported-assets">
        <SectionHeading eyebrow="SUPPORTED ASSETS" title="Pay With Supported Assets" copy="The public capability registry currently exposes USDT and USDC. Channel availability is evaluated by the server."/>
        <div>
          {assets.map((item) => (
            <article key={item.code}>
              {item.logoUrl ? <img src={item.logoUrl} alt="" loading="lazy"/> : <span>{item.code.slice(0, 2)}</span>}
              <div><strong>{item.name}</strong><small>{item.code}</small></div>
              <p>{tx("Internal transfer simulation")}</p>
              <small>{tx("Other channels require server eligibility")}</small>
            </article>
          ))}
        </div>
        <p className="exapay-assets-note">{tx("Asset availability does not guarantee blockchain, merchant, fiat or QR support. Review eligibility and limits after authentication.")}</p>
      </section>

      <section className="exapay-ecosystem" id="ecosystem">
        <SectionHeading eyebrow="UNIFIED ECOSYSTEM" title="One Wallet. More Possibilities." copy="ExaPay connects supported payment activity with the broader ExaEarn account experience."/>
        <div className="exapay-ecosystem-map">
          <span className="exapay-ecosystem-center"><CreditCard size={24}/><strong>ExaPay</strong><small>{tx("Payment home")}</small></span>
          {[
            ["ExaEarn Wallet", "Wallet"],
            ["ExaCard", "Card"],
            ["Gift Cards", "Commerce"],
            ["Bill Payments", "Bills"],
            ["P2P", "Peer"],
            ["Convert", "Exchange"],
            ["Money Transfers", "Transfers"],
          ].map(([title, copy]) => <article key={title}><strong>{tx(title)}</strong><small>{tx(copy)}</small></article>)}
        </div>
        <p className="exapay-ecosystem-principle">{tx("ONE ACCOUNT. ONE WALLET. ONE HOME. MANY CONNECTED EXPERIENCES.")}</p>
      </section>

      <section className="exapay-fees" id="fees">
        <SectionHeading eyebrow="FEES & AVAILABILITY" title="Transparent Payments. Clear Conditions." copy="Public fees, limits and settlement times are not fabricated. The server determines the applicable quote after authentication."/>
        <div>
          {[
            ["Internal transfers", "Simulation route; server-calculated fee"],
            ["Blockchain transfers", "Not exposed by the public capability registry"],
            ["Merchant payments", "Sandbox route; production fee depends on provider"],
            ["Bill payments", "Provider and biller fee checked at confirmation"],
            ["Transaction limits", "Account, country, currency and risk-dependent"],
            ["Settlement", "Status and timing depend on the selected route"],
          ].map(([title, copy]) => <article key={title}><span><Info size={17}/></span><strong>{tx(title)}</strong><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="exapay-security" id="security">
        <SectionHeading eyebrow="PAYMENT SECURITY" title="Designed Around Payment Security" copy="ExaPay uses account, authorization and server-side risk controls. No system can guarantee absolute protection."/>
        <div>
          {[
            ["Secure account authentication", "Account access is governed by the existing ExaEarn authentication flow."],
            ["Explicit transaction confirmation", "Payment details are reviewed before authorization."],
            ["Trusted device controls", "Eligible account and device controls are enforced where configured."],
            ["Transaction monitoring", "Server-side monitoring and risk limits apply to payment routes."],
            ["Payment notifications", "Supported transaction state updates are surfaced through account activity."],
          ].map(([title, copy]) => <article key={title}><ShieldCheck size={19}/><strong>{tx(title)}</strong><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="exapay-how" id="how-it-works">
        <SectionHeading eyebrow="HOW EXAPAY WORKS" title="A Clear Path From Account to Payment" copy="Authentication, eligibility and transaction confirmation are required before a live payment action."/>
        <div>
          {[
            ["01", "Create an ExaEarn Account", "Register or sign in to your existing account."],
            ["02", "Fund Your Wallet", "Use supported funding methods for your account."],
            ["03", "Choose a Payment Method", "Send, receive, scan or access supported services."],
            ["04", "Review and Confirm", "Verify details and authorize the transaction."],
          ].map(([step, title, copy]) => <article key={step}><span>{step}</span><strong>{tx(title)}</strong><p>{tx(copy)}</p></article>)}
        </div>
      </section>

      <section className="exapay-faq" id="faqs">
        <SectionHeading eyebrow="FAQ" title="Frequently asked questions" copy="Important details about ExaPay functionality and availability."/>
        <div>
          {[
            ["What is ExaPay?", "ExaPay connects supported payment and merchant experiences through ExaEarn."],
            ["How does ExaPay work?", "Explore a public demonstration, sign in, then use the authenticated route supported by your account and server configuration."],
            ["How do I send money?", "Authentication and an eligible recipient, asset, amount and server-calculated quote are required."],
            ["How do I receive payments?", "Supported receive routes require authentication and generate live credentials only inside the authenticated app."],
            ["What cryptocurrencies are supported?", "The public capability registry currently exposes USDT and USDC. Channel support can differ."],
            ["Can I pay using NGN?", "Fiat payment routes are provider and regional capability-dependent. No NGN route is exposed as universally available."],
            ["What are the transaction fees?", "Fees are calculated by the selected route and shown at confirmation. No public zero-fee claim is made."],
            ["How do QR payments work?", "The public QR is illustrative. Authenticated QR payment routes require an eligible request, detail review and explicit confirmation."],
            ["Can businesses accept ExaPay payments?", "Merchant application and sandbox checkout exist. Production readiness requires account, KYB and provider controls."],
            ["Does ExaPay work without internet access?", "Offline payment technology is experimental and simulation-only unless a regulated pilot is explicitly enabled."],
            ["What are the payment limits?", "Limits depend on account eligibility, country, currency, transaction type and server-side risk policy."],
            ["How do I report an incorrect transaction?", "Use the authenticated ExaEarn support and transaction activity routes with the transaction reference."],
            ["Which countries are supported?", "Availability depends on country, provider, compliance requirements and account eligibility."],
          ].map(([question, answer]) => <details key={question}><summary>{tx(question)}<ChevronDown size={16}/></summary><p>{tx(answer)}</p></details>)}
        </div>
      </section>

      <section className="exapay-final">
        <div><span>{tx("GET STARTED")}</span><h2>{tx("The Future of Payments Starts With ExaPay")}</h2><p>{tx("Discover a connected financial experience designed for individuals and businesses.")}</p></div>
        <div><a href={authUrl("login")} onClick={persistPreset}>{tx("Get Started")}<ArrowRight size={15}/></a><a href={appUrl("/login?returnTo=/exapay&mode=merchant")}>{tx("Become a Merchant")}</a></div>
      </section>

      {error ? <p className="exapay-capability-error">{tx(error)}</p> : null}
      <button type="button" className="exapay-refresh" onClick={() => setRefreshVersion((version) => version + 1)} disabled={loading}><RefreshCw size={14} className={loading ? "is-spinning" : ""}/>{tx("Refresh availability")}</button>
    </div>
  );
}
