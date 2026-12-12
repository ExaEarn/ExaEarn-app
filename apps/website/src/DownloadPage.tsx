import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowRight, ArrowUpRight, Check, ChevronDown, CircleHelp, Globe2, LockKeyhole,
  Mail, Play, ShieldCheck, Smartphone, Wallet, X,
} from "lucide-react";
import logo from "./assets/exaearn-logo.png";

type Platform = "android" | "iphone";
type PlatformConfig = { status: "live" | "waitlist"; store_url: string | null };
type WaitlistFields = {
  full_name: string;
  email: string;
  platform: Platform;
  country: string;
  phone: string;
  consent: boolean;
};

const API_BASE = String(import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");
const countryCodes = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW XK".split(" ");
const countryNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const countries = countryCodes
  .map(code => countryNames?.of(code) || code)
  .filter(name => name.length > 2)
  .sort((left, right) => left.localeCompare(right));
const platformLabels: Record<Platform, string> = { android: "Android", iphone: "iPhone" };
const fallbackPlatform: PlatformConfig = { status: "waitlist", store_url: null };
const emptyFields = (platform: Platform): WaitlistFields => ({
  full_name: "",
  email: "",
  platform,
  country: "",
  phone: "",
  consent: false,
});

function platformFrom(value: string | null): Platform | null {
  return value === "android" || value === "iphone" ? value : null;
}
function PhoneShowcase({ secondary = false }: { secondary?: boolean }) {
  return (
    <div className={`download-phone ${secondary ? "download-phone-secondary" : ""}`}>
      <div className="download-phone-frame">
        <div className="download-phone-island" />
        <div className="download-phone-screen">
          <div className="download-screen-top"><span>9:41</span><span><i /><i /><i /></span></div>
          <div className="download-screen-brand"><img className="download-brand-mark" src={logo} alt="" /><strong>ExaEarn</strong><span className="download-avatar">A</span></div>
          <div className="download-screen-welcome"><small>YOUR ACCOUNT</small><strong>One account.<br />More possibilities.</strong></div>
          <div className="download-screen-balance"><div><span>Portfolio overview</span><span className="download-hidden-value">••••••</span></div><div className="download-screen-line" /><small>Values are shown in your selected display currency</small></div>
          <div className="download-screen-actions">
            {[["Trade", ArrowUpRight], ["Add funds", Wallet], ["Markets", Globe2]].map(([label, Icon]) => {
              const ActionIcon = Icon as typeof Wallet;
              return <div key={String(label)}><span><ActionIcon size={16} /></span><small>{String(label)}</small></div>;
            })}
          </div>
          <div className="download-screen-list-head"><strong>Explore</strong><span>View all <ArrowRight size={11} /></span></div>
          <div className="download-screen-list"><span className="download-coin btc">₿</span><span><strong>Bitcoin</strong><small>BTC / USDT</small></span><i>—</i></div>
          <div className="download-screen-list"><span className="download-coin eth">◆</span><span><strong>Ethereum</strong><small>ETH / USDT</small></span><i>—</i></div>
          <div className="download-screen-nav"><span className="is-active"><Globe2 size={15} />Explore</span><span><Wallet size={15} />Assets</span><span><Smartphone size={15} />More</span></div>
        </div>
      </div>
    </div>
  );
}
function PlatformCard({
  platform,
  config,
  onSelect,
}: {
  platform: Platform;
  config: PlatformConfig;
  onSelect: (platform: Platform) => void;
}) {
  const isAndroid = platform === "android";
  const Icon = isAndroid ? Play : Smartphone;
  const live = config.status === "live" && Boolean(config.store_url);
  return (
    <article className="download-platform-card">
      <div className={`download-platform-icon ${isAndroid ? "is-play" : "is-apple"}`} aria-hidden="true"><Icon size={24} fill={isAndroid ? "currentColor" : "none"} /></div>
      <div className="download-platform-copy">
        <div className="download-platform-title"><h3>ExaEarn for {platformLabels[platform]}</h3><span className={`download-platform-state ${live ? "is-live" : ""}`}>{live ? "Available" : "Coming soon"}</span></div>
        <p>{live ? "Open the official app listing" : `Join the ${platformLabels[platform]} launch waitlist`}</p>
      </div>
      <button type="button" className="button button-primary download-platform-button" onClick={() => onSelect(platform)}>
        {live ? "Open Official Store" : `Join ${platformLabels[platform]} Waitlist`}<ArrowRight size={15} />
      </button>
    </article>
  );
}

export function DownloadPage() {
  const [platforms, setPlatforms] = useState<Record<Platform, PlatformConfig>>({
    android: fallbackPlatform,
    iphone: fallbackPlatform,
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [fields, setFields] = useState<WaitlistFields>(() => emptyFields("android"));
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [linkNotice, setLinkNotice] = useState("");
  const [unsubscribeToken, setUnsubscribeToken] = useState("");
  const [availabilityError, setAvailabilityError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const closeModal = useCallback(() => {
    setModalOpen(false);
    setSubmitting(false);
    setFormError("");
    setFieldErrors({});
  }, []);
  const waitingPlatforms = (["android", "iphone"] as Platform[]).filter(platform => platforms[platform].status !== "live");
  const allPlatformsLive = waitingPlatforms.length === 0;
  const availabilityCopy = waitingPlatforms.length === 2
    ? "Android and iPhone launch waitlists are open"
    : waitingPlatforms.length === 1
      ? `${platformLabels[waitingPlatforms[0]]} launch waitlist is open`
      : "ExaEarn is available on Android and iPhone";
  const storeAvailabilityCopy = waitingPlatforms.length === 2
    ? "Store links will appear here only after official listings are verified."
    : waitingPlatforms.length === 1
      ? `The ${platformLabels[waitingPlatforms[0]]} store link will appear here when its official listing is verified.`
      : "";

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/public/mobile-app`, { headers: { Accept: "application/json" } })
      .then(async response => {
        if (!response.ok) throw new Error("App availability could not be loaded.");
        const payload = await response.json();
        const incoming = payload?.data?.platforms;
        if (!active) return;
        if (!incoming) {
          setAvailabilityError("App availability could not be confirmed. Waitlist signup may be temporarily unavailable.");
          return;
        }
        setAvailabilityError("");
        setPlatforms({
          android: incoming.android?.status === "live" && typeof incoming.android.store_url === "string"
            ? { status: "live", store_url: incoming.android.store_url }
            : fallbackPlatform,
          iphone: incoming.iphone?.status === "live" && typeof incoming.iphone.store_url === "string"
            ? { status: "live", store_url: incoming.iphone.store_url }
            : fallbackPlatform,
        });
      })
      .catch(() => {
        if (active) {
          setPlatforms({ android: fallbackPlatform, iphone: fallbackPlatform });
          setAvailabilityError("App availability could not be confirmed. Waitlist signup may be temporarily unavailable.");
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verification = params.get("verify");
    const unsubscribe = params.get("unsubscribe");
    if (verification) {
      fetch(`${API_BASE}/api/public/mobile-app/waitlist/verify`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ token: verification }),
      })
        .then(async response => {
          const payload = await response.json();
          setLinkNotice(response.ok ? "Your email is confirmed. Thanks for your interest in ExaEarn." : payload?.message || "This confirmation link is invalid or expired.");
        })
        .catch(() => setLinkNotice("We could not confirm your email right now. Please try the link again later."));
      params.delete("verify");
      const remainingQuery = params.toString();
      window.history.replaceState({}, "", `${window.location.pathname}${remainingQuery ? `?${remainingQuery}` : ""}${window.location.hash}`);
    } else if (unsubscribe) {
      setUnsubscribeToken(unsubscribe);
    }
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => nameInputRef.current?.focus(), 0);
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeModal();
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const focusOutsideDialog = !dialogRef.current?.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || focusOutsideDialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || focusOutsideDialog)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      window.requestAnimationFrame(() => openerRef.current?.focus());
    };
  }, [modalOpen, closeModal]);

  function openWaitlist(platform: Platform) {
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setFields(emptyFields(platform));
    setSuccess(false);
    setFormError("");
    setFieldErrors({});
    setModalOpen(true);
  }

  function selectPlatform(platform: Platform) {
    const config = platforms[platform];
    if (config.status === "live" && config.store_url) {
      window.location.assign(config.store_url);
      return;
    }
    openWaitlist(platform);
  }

  async function submitWaitlist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFormError("");
    setFieldErrors({});
    const company = new FormData(event.currentTarget).get("company");
    try {
      const response = await fetch(`${API_BASE}/api/public/mobile-app/waitlist`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, consent: fields.consent ? "1" : "", company }),
      });
      const payload = await response.json();
      if (!response.ok || payload?.status !== "success") {
        setFieldErrors(payload?.errors && typeof payload.errors === "object" ? payload.errors : {});
        setFormError(payload?.message || "We couldn't save your spot. Please check your details and try again.");
        return;
      }
      setSuccess(true);
    } catch {
      setFormError("We couldn't reach the waitlist service. Your information was not submitted. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmUnsubscribe() {
    try {
      const response = await fetch(`${API_BASE}/api/public/mobile-app/waitlist/unsubscribe`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ token: unsubscribeToken }),
      });
      const payload = await response.json();
      setLinkNotice(response.ok ? "Your launch-notification preference has been updated." : payload?.message || "This preference link is invalid or expired.");
    } catch {
      setLinkNotice("We couldn't update your preference right now. Please try again later.");
    } finally {
      setUnsubscribeToken("");
      window.history.replaceState({}, "", `${window.location.pathname}${window.location.hash}`);
    }
  }

  function cancelUnsubscribe() {
    setUnsubscribeToken("");
    window.history.replaceState({}, "", `${window.location.pathname}${window.location.hash}`);
  }

  return (
    <div className="download-page">
      <div className="download-main">
        {linkNotice ? <div className="download-link-notice" role="status"><ShieldCheck size={18} /><span>{linkNotice}</span><button type="button" onClick={() => setLinkNotice("")} aria-label="Dismiss message"><X size={17} /></button></div> : null}
        {unsubscribeToken ? <div className="download-unsubscribe" role="region" aria-label="Confirm notification preference"><div><strong>Update launch notifications?</strong><p>Confirm to stop receiving ExaEarn app launch emails.</p></div><button type="button" className="button button-primary" onClick={() => void confirmUnsubscribe()}>Confirm unsubscribe</button><button type="button" className="button" onClick={cancelUnsubscribe}>Keep me subscribed</button></div> : null}
        <section className="download-hero">
          <div className="download-ambient download-ambient-one" aria-hidden="true" />
          <div className="download-ambient download-ambient-two" aria-hidden="true" />
          <div className="download-hero-inner">
            <div className="download-hero-copy">
              <span className="download-eyebrow"><span /> EXAEARN MOBILE</span>
              <h1>ExaEarn in Your Pocket.<br /><em>The Future in Your Hands.</em></h1>
              <p>Your gateway to a connected digital finance ecosystem. Explore crypto, manage your assets, trade, and experience the power of ExaEarn—all from one app.</p>
              <div className="download-hero-actions">
                <button className="button button-primary" type="button" onClick={() => selectPlatform("android")}>Get the App<ArrowRight size={16} /></button>
                <a className="button download-secondary-cta" href="#platforms">Explore platforms<ChevronDown size={16} /></a>
              </div>
              <div className="download-availability"><span className="download-live-dot" /> {availabilityCopy}</div>
              {availabilityError ? <p className="download-availability-error" role="status">{availabilityError}</p> : null}
              <div className="download-trust"><span><LockKeyhole size={15} /> Your details stay private</span><i /><span>Launch updates only</span></div>
            </div>
            <div className="download-hero-visual" aria-label="Illustrative ExaEarn mobile interface">
              <div className="download-orbit download-orbit-one" aria-hidden="true" /><div className="download-orbit download-orbit-two" aria-hidden="true" />
              <div className="download-float-card download-float-market"><span><Globe2 size={15} /></span><div><strong>Markets</strong><small>Explore on the move</small></div><ArrowUpRight size={16} /></div>
              <PhoneShowcase secondary />
              <PhoneShowcase />
              <div className="download-float-card download-float-wallet"><span><Wallet size={15} /></span><div><strong>One connected app</strong><small>Designed for your everyday</small></div><Check size={15} /></div>
              <span className="download-visual-caption">Illustrative interface · Not a live account</span>
            </div>
          </div>
        </section>

        <section className="download-platforms section" id="platforms">
          <div className="download-section-heading"><div><span className="download-kicker">CHOOSE YOUR DEVICE</span><h2>Your platform.<br /><em>Your next move.</em></h2></div><p>{allPlatformsLive ? "Official app listings are available for both platforms. Choose your device to continue." : `ExaEarn for ${waitingPlatforms.map(platform => platformLabels[platform]).join(" and ")} is in development. Join the waitlist and we'll let you know when your platform is ready. No launch date has been announced.`}</p></div>
          <div className="download-platform-grid">
            <PlatformCard platform="android" config={platforms.android} onSelect={selectPlatform} />
            <PlatformCard platform="iphone" config={platforms.iphone} onSelect={selectPlatform} />
          </div>
          {waitingPlatforms.length ? <p className="download-store-note"><ShieldCheck size={15} /> {storeAvailabilityCopy}</p> : null}
        </section>

        <section className="download-ecosystem section">
          <div className="download-section-heading"><div><span className="download-kicker">ONE APP. A CONNECTED ECOSYSTEM.</span><h2>More connected.<br /><em>Never more complicated.</em></h2></div><p>Explore the ExaEarn experience from one place. Product status is clear, and availability may vary by region, account eligibility and provider.</p></div>
          <div className="download-feature-grid">
            {[
              [Globe2, "Crypto Exchange", "Explore supported markets and trading experiences.", "Available on web"],
              [Wallet, "Digital Asset Wallet", "Manage supported assets with account-level controls.", "Available on web"],
              [ArrowUpRight, "Convert", "Review an asset conversion quote before confirming.", "Available on web"],
              [Smartphone, "P2P Trading", "Explore peer-to-peer markets and supported payments.", "Available on web"],
              [CircleHelp, "Earn", "Discover eligible earning products and their terms.", "Capabilities vary"],
              [LockKeyhole, "ExaAI", "Bring market context and governed tools into your workflow.", "Beta on web"],
              [Globe2, "ExaPay", "Connect supported payment and merchant experiences.", "Beta on web"],
            ].map(([Icon, title, copy, status]) => {
              const FeatureIcon = Icon as typeof Wallet;
              return <article className="download-feature-card" key={String(title)}>
                <span className="download-feature-icon"><FeatureIcon size={20} /></span>
                <span className="download-feature-status">{String(status)}</span>
                <h3>{String(title)}</h3><p>{String(copy)}</p>
              </article>;
            })}
          </div>
          <p className="download-disclosure">Features shown reflect ExaEarn products and plans; they do not mean every service is available in the mobile app today.</p>
        </section>

        <section className="download-designed section">
          <div className="download-designed-visual"><PhoneShowcase /><div className="download-designed-glow" aria-hidden="true" /></div>
          <div className="download-designed-copy"><span className="download-kicker">DESIGNED FOR THE WAY YOU MOVE</span><h2>Clear at a glance.<br /><em>Ready when you are.</em></h2><p>A mobile-first direction for the things you do most: explore markets, navigate connected services and keep asset controls close at hand.</p>
            <ul><li><Check size={16} />Simple navigation with services revealed when you need them</li><li><Check size={16} />Account information stays behind your secure sign-in</li><li><Check size={16} />Product access and availability remain clearly disclosed</li></ul>
          </div>
        </section>

        <section className="download-final-cta section">
          <div className="download-final-glow" aria-hidden="true" />
          <span className="download-kicker">{allPlatformsLive || waitingPlatforms.length === 1 ? "EXAEARN FOR MOBILE" : "BE FIRST TO EXPERIENCE EXAEARN"}</span>
          <h2>{allPlatformsLive
            ? <>Your next move<br /><em>starts on mobile.</em></>
            : waitingPlatforms.length === 1
              ? <>A launch update<br /><em>for {platformLabels[waitingPlatforms[0]]} users.</em></>
              : <>When it’s ready,<br /><em>you’ll be the first to know.</em></>}</h2>
          <p>{allPlatformsLive
            ? "Choose your platform to continue to its verified official app listing."
            : waitingPlatforms.length === 1
              ? `The ${platformLabels[waitingPlatforms[0]]} app is still in development. Join its waitlist for a launch update. Signup is not an app download or a guarantee of early access.`
              : "Join the Android or iPhone waitlist for a launch update. Signup is not an app download or a guarantee of early access."}</p>
          <div className="download-final-actions"><button type="button" className="button button-primary" onClick={() => selectPlatform("android")}>{platforms.android.status === "live" ? "Open Android App" : "Join Android Waitlist"}<ArrowRight size={16} /></button><button type="button" className="button" onClick={() => selectPlatform("iphone")}>{platforms.iphone.status === "live" ? "Open iPhone App" : "Join iPhone Waitlist"}<ArrowRight size={16} /></button></div>
        </section>

        <section className="download-faq section">
          <div className="download-faq-title"><span className="download-kicker">GOOD TO KNOW</span><h2>Questions, answered.</h2><p>Clear expectations, from waitlist to launch.</p></div>
          <div className="download-faq-list">
            {[
              ["When will the app launch?", allPlatformsLive ? "Both official app listings are available above." : "We haven't announced a launch date. Join the waitlist for your platform and we'll send an update when it's available."],
              ["Which devices will be supported?", "Check the platform options above for the current Android and iPhone release status. Minimum supported operating-system versions will be listed on each official store page when it becomes available."],
              ["Does joining cost anything?", "No. Joining the waitlist is free, and signing up does not require payment or create an ExaEarn account."],
              ["How will I receive updates?", "We'll send app-launch notifications to the email address you provide. You can unsubscribe from launch updates at any time."],
              ["Does a waitlist spot guarantee early access?", "No. Waitlist signup is not an app download or a guarantee of early access. It only requests an update when your selected platform launches."],
            ].map(([question, answer]) => <details key={question}><summary>{question}<ChevronDown size={17} /></summary><p>{answer}</p></details>)}
          </div>
        </section>
      </div>

      {modalOpen ? <div className="download-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) closeModal(); }}>
        <section ref={dialogRef} className="download-modal" role="dialog" aria-modal="true" aria-labelledby="waitlist-title" aria-describedby="waitlist-description">
          <button type="button" className="download-modal-close" onClick={closeModal} aria-label="Close waitlist form"><X size={19} /></button>
          {!success ? <>
            <div className="download-modal-mark"><Mail size={21} /></div>
            <span className="download-kicker">EXAEARN EARLY ACCESS</span><h2 id="waitlist-title">A launch update,<br /><em>just for you.</em></h2>
            <p id="waitlist-description">Join the app waitlist. We'll only use your information to send the launch update you requested.</p>
            <form className="download-form" onSubmit={event => void submitWaitlist(event)}>
              <label>Full name<input ref={nameInputRef} autoComplete="name" name="full_name" value={fields.full_name} onChange={event => setFields(current => ({ ...current, full_name: event.target.value }))} required minLength={2} maxLength={120} aria-invalid={Boolean(fieldErrors.full_name)} aria-describedby={fieldErrors.full_name ? "waitlist-name-error" : undefined} />{fieldErrors.full_name ? <small id="waitlist-name-error" className="download-field-error">{fieldErrors.full_name[0]}</small> : null}</label>
              <label>Email address<input type="email" autoComplete="email" name="email" value={fields.email} onChange={event => setFields(current => ({ ...current, email: event.target.value }))} required maxLength={254} aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? "waitlist-email-error" : undefined} />{fieldErrors.email ? <small id="waitlist-email-error" className="download-field-error">{fieldErrors.email[0]}</small> : null}</label>
              <fieldset><legend>Preferred platform</legend><div className="download-platform-choices">{(["android", "iphone"] as Platform[]).map(platform => <label key={platform} className={fields.platform === platform ? "is-selected" : ""}><input type="radio" name="platform" value={platform} checked={fields.platform === platform} onChange={() => setFields(current => ({ ...current, platform }))} /><span>{platform === "android" ? <Play size={16} /> : <Smartphone size={16} />}{platformLabels[platform]}</span></label>)}</div></fieldset>
              <div className="download-form-row">
                <label>Country <span>(optional)</span><input list="download-country-list" autoComplete="country-name" name="country" value={fields.country} onChange={event => setFields(current => ({ ...current, country: event.target.value }))} maxLength={80} placeholder="Search countries" /><datalist id="download-country-list">{countries.map(country => <option value={country} key={country} />)}</datalist></label>
                <label>Phone with country code <span>(optional)</span><input type="tel" autoComplete="tel" name="phone" value={fields.phone} onChange={event => setFields(current => ({ ...current, phone: event.target.value }))} maxLength={32} placeholder="+1 555 010 1234" /></label>
              </div>
              <label className="download-consent"><input type="checkbox" checked={fields.consent} onChange={event => setFields(current => ({ ...current, consent: event.target.checked }))} required /><span>I agree to the <a href="/privacy" target="_blank" rel="noreferrer">Privacy Notice</a> and consent to receive app launch notifications by email.</span></label>
              {formError ? <p className="download-form-error" role="alert">{formError}</p> : null}
              <input className="download-honeypot" type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              <button type="submit" className="button button-primary download-submit" disabled={submitting}>{submitting ? <><span className="download-spinner" /> Reserving your spot...</> : <>Reserve My Spot<ArrowRight size={16} /></>}</button>
              <small className="download-form-note"><LockKeyhole size={13} /> No marketing campaigns. Unsubscribe from launch notifications at any time.</small>
            </form>
          </> : <div className="download-success" role="status">
            <span className="download-success-check"><Check size={27} /></span><span className="download-kicker">WAITLIST CONFIRMED</span>
            <h2 id="waitlist-title">You're on the list!</h2>
            <p id="waitlist-description">Thank you for joining the ExaEarn early-access waitlist. We'll notify you when the ExaEarn app becomes available for your selected platform.</p>
            <p className="download-success-platform">Selected platform <strong>{platformLabels[fields.platform]}</strong></p>
            <button type="button" className="button button-primary download-submit" onClick={closeModal}>Done<Check size={16} /></button>
            <small>A confirmation email may take a few minutes to arrive.</small>
          </div>}
        </section>
      </div> : null}
    </div>
  );
}
