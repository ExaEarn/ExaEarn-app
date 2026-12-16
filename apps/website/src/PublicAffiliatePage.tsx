import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BarChart3,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  CircleHelp,
  GraduationCap,
  Handshake,
  Landmark,
  Link2,
  Megaphone,
  ShieldCheck,
  TrendingUp,
  Users,
  Video,
  Wallet,
  X,
} from "lucide-react";
import "./styles/public-affiliate.css";

type PublicAffiliatePageProps = {
  appUrl: (path: string) => string;
};

type Partner = {
  title: string;
  description: string;
  icon: typeof Users;
};

const partners: Partner[] = [
  { title: "Content Creators", description: "Introduce ExaEarn to audiences through useful educational content.", icon: Video },
  { title: "Community Leaders", description: "Connect eligible communities with ExaEarn financial services.", icon: Users },
  { title: "Influencers", description: "Explore responsible promotion opportunities with approved materials.", icon: Megaphone },
  { title: "Cryptocurrency Educators", description: "Help audiences understand supported digital financial products.", icon: GraduationCap },
  { title: "Trading Communities", description: "Introduce approved trading tools and transparent educational resources.", icon: TrendingUp },
  { title: "Business Partners", description: "Build structured commercial partnerships within applicable programme terms.", icon: Handshake },
];

const ecosystem = [
  { title: "ExaAI", detail: "Commission eligible", state: "live" },
  { title: "Spot Trading", detail: "Commission currently disabled", state: "disabled" },
  { title: "Futures Trading", detail: "Commission currently disabled", state: "disabled" },
  { title: "Convert", detail: "Commission currently disabled", state: "disabled" },
  { title: "ExaPay", detail: "Commission currently disabled", state: "disabled" },
  { title: "Gift Cards", detail: "Commission currently disabled", state: "disabled" },
  { title: "Earn & Staking", detail: "Not in current commission registry", state: "disabled" },
  { title: "Rewards", detail: "Separate reward programme", state: "disabled" },
];

const faqs = [
  { question: "What is the ExaEarn Affiliate Programme?", answer: "It is an authenticated partnership programme for tracking eligible referrals and approved commercial commission events. It is not a deposit programme or multilevel network." },
  { question: "Who can become an affiliate?", answer: "Application eligibility, verification and approval are determined through the authenticated programme. Partners must meet applicable account, promotional and compliance requirements." },
  { question: "How do I apply?", answer: "Sign in to ExaEarn, open the Affiliate interface and complete the application where available. Applications require explicit submission and are not automatically approved." },
  { question: "What products can I promote?", answer: "ExaAI subscription purchases are currently the only enabled commission event. Other products may be promoted only when approved and must not be described as commission eligible." },
  { question: "How are affiliate commissions calculated?", answer: "Current configuration calculates 10% of verified settled fee revenue for eligible ExaAI subscription purchases. Customer deposits, investment principal and disabled product activity are not commission bases." },
  { question: "When are commissions distributed?", answer: "ExaAI commission events use a 7-day hold period. The configured hold and release state must be completed before a commission becomes available." },
  { question: "What is the difference between affiliate and referral programmes?", answer: "The backend exposes an affiliate dashboard and a separate rewards/referral experience. They should not be assumed to share the same terms, payout method or qualifying activity." },
  { question: "Can businesses become affiliates?", answer: "Business and other partner categories may apply where supported, subject to programme eligibility and compliance checks." },
  { question: "How do I access marketing resources?", answer: "No public restricted-resource catalogue is published in the verified backend. Existing public assets only should be used until authenticated affiliate tools provide approved materials." },
  { question: "How do I track referral performance?", answer: "Authenticated Affiliate dashboard tools provide account-specific referral, earnings and payout information." },
  { question: "How do I withdraw eligible commissions?", answer: "EXAPOINT is the configured payout asset. A payout also requires the configured minimum and full available eligible balance under the current payout controls." },
  { question: "Which countries are supported?", answer: "A public verified country list is not currently published. Account eligibility and local restrictions must be checked during authentication and application." },
  { question: "Are affiliate earnings guaranteed?", answer: "No. Commissions depend on eligible, settled and approved commercial activity and remain subject to verification, holds and programme rules." },
  { question: "How can I contact affiliate support?", answer: "Use ExaEarn Support after signing in for account-specific programme assistance." },
];

function Heading({ eyebrow, title, copy, action }: { eyebrow: string; title: string; copy: string; action?: ReactNode }) {
  return (
    <div className="affiliate-section-heading">
      <div>
        <span>{eyebrow}</span>
        <h2>{title}</h2>
        <p>{copy}</p>
      </div>
      {action}
    </div>
  );
}

export default function PublicAffiliatePage({ appUrl }: PublicAffiliatePageProps) {
  const [revenue, setRevenue] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const authUrl = appUrl(`/login?${new URLSearchParams({ returnTo: "/referral", mode: "affiliate" }).toString()}`);
  const dashboardUrl = appUrl("/referral");

  const estimate = useMemo(() => {
    const value = Number(revenue);
    if (!revenue || !Number.isFinite(value) || value <= 0) return null;
    return value * 0.10;
  }, [revenue]);

  return (
    <div className="affiliate-public">
      <nav className="affiliate-product-nav" aria-label="Affiliate programme navigation">
        <div className="affiliate-container affiliate-product-nav__inner">
          <a className="is-active" href="#overview">Overview</a>
          <a href="#commissions">Commission Structure</a>
          <a href="#benefits">Partner Benefits</a>
          <a href="#resources">Marketing Resources</a>
          <a href="#how-it-works">How It Works</a>
          <a href="#faqs">FAQs</a>
        </div>
      </nav>

      <section className="affiliate-hero" id="overview">
        <div className="affiliate-container affiliate-hero__grid">
          <div className="affiliate-hero__copy">
            <div className="affiliate-eyebrow"><span /> EXAEARN GLOBAL AFFILIATE PROGRAMME</div>
            <h1>Your Influence. <em>Our Ecosystem.</em> Unlimited Possibilities.</h1>
            <p>Partner with ExaEarn, connect your audience to a comprehensive digital financial ecosystem and access eligible commission opportunities through meaningful partnerships.</p>
            <div className="affiliate-hero__actions">
              <a className="affiliate-button affiliate-button--gold" href={authUrl}>Become an Affiliate <ArrowRight size={16} /></a>
              <a className="affiliate-button affiliate-button--outline" href="#commissions">Explore Programme</a>
            </div>
            <small>Built for creators, influencers, community leaders and business partners.</small>
          </div>

          <div className="affiliate-hero-visual" role="img" aria-label="ExaEarn affiliate partnership ecosystem demonstration">
            <div className="affiliate-network">
              <div className="affiliate-core"><span>EXAEARN</span><small>PARTNERSHIP</small></div>
              <div className="affiliate-node affiliate-node--one"><Users size={18} /><span>Community</span></div>
              <div className="affiliate-node affiliate-node--two"><Video size={18} /><span>Creator</span></div>
              <div className="affiliate-node affiliate-node--three"><BriefcaseBusiness size={18} /><span>Business</span></div>
              <div className="affiliate-node affiliate-node--four"><GraduationCap size={18} /><span>Education</span></div>
              <div className="affiliate-analytics">
                <div><span>PARTNERSHIP</span><strong>Server verified</strong></div>
                <div className="affiliate-chart" aria-hidden="true">
                  {[35, 48, 42, 64, 57, 76, 69, 88].map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}
                </div>
              </div>
            </div>
            <span className="affiliate-demo-label">ILLUSTRATIVE PRODUCT DEMONSTRATION</span>
          </div>
        </div>
      </section>

      <section className="affiliate-stats">
        <div className="affiliate-container affiliate-stats__inner">
          <div><Landmark size={17} /><span><strong>Programme status</strong><small>Enabled</small></span></div>
          <div><TrendingUp size={17} /><span><strong>Enabled commission event</strong><small>ExaAI subscription purchase</small></span></div>
          <div><Wallet size={17} /><span><strong>Settlement asset</strong><small>EXAPOINT</small></span></div>
          <div><ShieldCheck size={17} /><span><strong>Verified distribution</strong><small>Unavailable publicly</small></span></div>
        </div>
      </section>

      <section className="affiliate-partners affiliate-section">
        <div className="affiliate-container">
          <Heading eyebrow="WHO CAN PARTNER" title="Turn Your Influence Into Meaningful Opportunities" copy="Explore responsible partnership categories. Final eligibility is determined by the applicable programme terms." />
          <div className="affiliate-partner-grid">
            {partners.map((partner) => {
              const Icon = partner.icon;
              return (
                <article key={partner.title}>
                  <span className="affiliate-card-icon"><Icon size={20} /></span>
                  <h3>{partner.title}</h3>
                  <p>{partner.description}</p>
                  <a href={authUrl}>Explore application <ArrowRight size={14} /></a>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="affiliate-commissions affiliate-section" id="commissions">
        <div className="affiliate-container">
          <Heading eyebrow="COMMISSION STRUCTURE" title="Transparent Commissions. Meaningful Partnerships." copy="Only the current verified ExaAI commission configuration is published here." />
          <div className="affiliate-commission-grid">
            <article className="affiliate-commission-main">
              <span className="affiliate-card-icon"><BarChart3 size={20} /></span>
              <div><small>ExaAI subscription purchase</small><strong>10%</strong><p>of verified settled fee revenue</p></div>
              <div className="affiliate-commission-tags">
                <span>7-day hold</span><span>EXAPOINT payout</span><span>Minimum payout: 1 EXAPOINT</span>
              </div>
            </article>
            <article className="affiliate-commission-info">
              <h3>Qualification and restrictions</h3>
              <ul>
                <li><Check size={14} /> Settled, eligible commercial activity only</li>
                <li><Check size={14} /> Server-verified referral attribution</li>
                <li><X size={14} /> No deposit or investment-principal basis</li>
                <li><X size={14} /> No MLM, downlines or guaranteed income</li>
                <li><X size={14} /> No public cash, crypto or ExaToken payout</li>
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section className="affiliate-calculator affiliate-section">
        <div className="affiliate-container affiliate-calculator__grid">
          <div>
            <Heading eyebrow="EXPLORE YOUR POTENTIAL" title="Estimate an Eligible Commission" copy="The result is based only on approved ExaAI subscription settled fee revenue." />
            <p className="affiliate-calculator-copy">Customer deposits and investment principal are excluded. The final commission remains subject to attribution, settlement, review and programme terms.</p>
          </div>
          <div className="affiliate-calculator-card">
            <label>
              <span>Settled fee revenue</span>
              <div className="affiliate-currency-input"><span>EXAPOINT</span><input inputMode="decimal" value={revenue} onChange={(event) => setRevenue(event.target.value.replace(/[^\d.]/g, ""))} placeholder="Enter amount" /></div>
            </label>
            <div className="affiliate-calculation-row"><span>Approved category</span><strong>ExaAI subscription</strong></div>
            <div className="affiliate-calculation-row"><span>Approved rate</span><strong>10%</strong></div>
            <div className="affiliate-estimate"><span>Illustrative estimate</span><strong>{estimate === null ? "—" : `${estimate.toLocaleString("en-US", { maximumFractionDigits: 8 })} EXAPOINT`}</strong></div>
            <p><CircleHelp size={14} /> Estimate only. It is not guaranteed income or a final payout quote.</p>
          </div>
        </div>
      </section>

      <section className="affiliate-benefits affiliate-section" id="benefits">
        <div className="affiliate-container">
          <Heading eyebrow="PARTNER BENEFITS" title="Everything You Need to Grow With ExaEarn" copy="Only capabilities backed by existing affiliate infrastructure are included." />
          <div className="affiliate-benefit-grid">
            {[
              ["Approved commission opportunities", "Eligible ExaAI subscription activity uses verified, settled fee revenue.", TrendingUp],
              ["Performance analytics", "Account-specific referral and earnings data are available after sign-in.", BarChart3],
              ["Referral link management", "Authenticated users can access their server-generated affiliate tools.", Link2],
              ["Commission management", "Review eligible earnings, holds, availability and payout history.", Wallet],
              ["Partner support", "Account-specific programme support is available through ExaEarn.", Handshake],
              ["Programme guardrails", "Attribution, fraud prevention and duplicate restrictions protect qualifying activity.", ShieldCheck],
            ].map(([title, copy, Icon]) => (
              <article key={title as string}>
                <span className="affiliate-card-icon">{(() => { const BenefitIcon = Icon as typeof TrendingUp; return <BenefitIcon size={20} />; })()}</span>
                <h3>{title as string}</h3><p>{copy as string}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="affiliate-dashboard affiliate-section">
        <div className="affiliate-container affiliate-dashboard__grid">
          <div className="affiliate-dashboard-preview" aria-label="Affiliate dashboard product demonstration">
            <div className="affiliate-dashboard-preview__head"><span>EXAEARN · AFFILIATE</span><small>DEMONSTRATION</small></div>
            <div className="affiliate-metrics">
              <div><span>Lifetime earnings</span><strong>••••••</strong></div>
              <div><span>Withdrawable</span><strong>••••••</strong></div>
              <div><span>Qualified referrals</span><strong>—</strong></div>
            </div>
            <div className="affiliate-dashboard-chart">
              <div><span>Commission performance</span><small>Illustrative only</small></div>
              <svg viewBox="0 0 560 150" role="img" aria-label="Empty illustrative affiliate performance chart">
                <path d="M0 125H560M0 85H560M0 45H560" stroke="#253247" strokeWidth="1"/>
                <path d="M0 120C80 112 105 118 160 96S250 104 310 78S420 88 560 48" fill="none" stroke="#6F8FAF" strokeWidth="3" strokeDasharray="8 7"/>
              </svg>
            </div>
            <div className="affiliate-referral-link"><span>exaearn.com/register?ref=YOURCODE</span><Link2 size={15} /></div>
          </div>
          <div className="affiliate-dashboard-copy">
            <Heading eyebrow="AFFILIATE DASHBOARD" title="Manage Your Partnership From One Powerful Dashboard" copy="Sign in to access account-specific referral, earnings and payout information." />
            <ul>
              <li><Check size={14} /> Monitor referral performance</li>
              <li><Check size={14} /> Track eligible commission activity</li>
              <li><Check size={14} /> Manage server-generated referral links</li>
              <li><Check size={14} /> Review commission distributions</li>
              <li><Check size={14} /> Request eligible payouts</li>
            </ul>
            <a className="affiliate-button affiliate-button--gold" href={dashboardUrl}>Access Affiliate Dashboard <ArrowRight size={16} /></a>
          </div>
        </div>
      </section>

      <section className="affiliate-ecosystem affiliate-section">
        <div className="affiliate-container">
          <Heading eyebrow="CONNECTED ECOSYSTEM" title="One Partnership. An Entire Financial Ecosystem." copy="ExaEarn connects multiple products through one account. Availability and commission eligibility are separate." />
          <div className="affiliate-ecosystem-grid">
            {ecosystem.map((item) => (
              <article key={item.title}>
                <strong>{item.title}</strong><span className={item.state === "live" ? "is-live" : ""}>{item.detail}</span>
              </article>
            ))}
          </div>
          <div className="affiliate-principle">ONE ACCOUNT. ONE WALLET. ONE HOME. MANY CONNECTED EXPERIENCES.</div>
        </div>
      </section>

      <section className="affiliate-resources affiliate-section" id="resources">
        <div className="affiliate-container">
          <Heading eyebrow="MARKETING RESOURCES" title="Powerful Tools for Your Next Campaign" copy="Public promotional assets are not fabricated here. Restricted affiliate materials require authentication." />
          <div className="affiliate-resource-grid">
            {["Referral link tools", "ExaEarn brand guidelines", "Educational resources", "Campaign landing pages"].map((name, index) => (
              <article key={name}>
                <div className={`affiliate-resource-preview affiliate-resource-preview--${index}`}><span>EXAEARN</span></div>
                <h3>{name}</h3>
                <p>{index === 0 ? "Authenticated server-generated referral link" : "Availability subject to approved affiliate access"}</p>
                <a href={authUrl}>View access requirements <ArrowRight size={14} /></a>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="affiliate-comparison affiliate-section">
        <div className="affiliate-container">
          <Heading eyebrow="PROGRAMME COMPARISON" title="Find the Right Partnership for You" copy="The Affiliate and Referral experiences are related but are not assumed to have identical terms." />
          <div className="affiliate-comparison-table" role="table" aria-label="Affiliate and referral programme comparison">
            <div role="row" className="affiliate-comparison-row affiliate-comparison-row--head"><strong>Category</strong><strong>Affiliate Programme</strong><strong>Referral / Rewards</strong></div>
            {[
              ["Eligibility", "Account verification and affiliate approval", "Configured referral activity eligibility"],
              ["Referral access", "Authenticated affiliate tools", "Authenticated rewards/referral tools"],
              ["Commission arrangements", "ExaAI subscription settled fee revenue", "Separate reward-engine terms"],
              ["Performance analytics", "Affiliate overview and earnings", "Referral and reward activity"],
              ["Marketing resources", "Approved assets may require access", "Public and account-specific tools vary"],
              ["Payout", "EXAPOINT, subject to minimum", "Programme-specific reward handling"],
            ].map(([category, affiliate, referral]) => (
              <div role="row" className="affiliate-comparison-row" key={category}><strong>{category}</strong><span>{affiliate}</span><span>{referral}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="affiliate-how affiliate-section" id="how-it-works">
        <div className="affiliate-container">
          <Heading eyebrow="HOW IT WORKS" title="A Clear Path to Partnership" copy="Applications and commission activity follow explicit account and verification controls." />
          <div className="affiliate-steps">
            {[
              ["01", "Apply", "Create an account and complete the affiliate application.", Wallet],
              ["02", "Get Approved", "Complete required verification and eligibility checks.", ShieldCheck],
              ["03", "Promote ExaEarn", "Use approved referral links and responsible campaign materials.", Megaphone],
              ["04", "Receive Eligible Commissions", "Track qualifying activity and commission terms.", TrendingUp],
            ].map(([number, title, copy, Icon]) => (
              <article key={title as string}>
                <span>{number as string}</span>{(() => { const StepIcon = Icon as typeof Wallet; return <StepIcon size={20} />; })()}
                <h3>{title as string}</h3><p>{copy as string}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="affiliate-application affiliate-section">
        <div className="affiliate-container affiliate-application__grid">
          <div>
            <Heading eyebrow="BECOME A PARTNER" title="Become an ExaEarn Partner" copy="Complete the actual application securely inside the authenticated Affiliate interface." />
          </div>
          <div className="affiliate-application-preview">
            <div className="affiliate-application-preview__top"><span>Affiliate application</span><small>PREVIEW</small></div>
            {["Full name", "Email address", "Country", "Partner category", "Primary promotional platform", "Website or social media URL"].map((field) => (
              <label key={field}><span>{field}</span><input disabled placeholder="Complete after authentication" /></label>
            ))}
            <div className="affiliate-terms"><input type="checkbox" disabled /><span>I agree to the applicable programme terms.</span></div>
            <a className="affiliate-button affiliate-button--gold" href={authUrl}>Apply Now <ArrowRight size={16} /></a>
          </div>
        </div>
      </section>

      <section className="affiliate-trust affiliate-section">
        <div className="affiliate-container">
          <Heading eyebrow="TRANSPARENCY AND SECURITY" title="Built on Trust and Transparency" copy="Affiliate activity must remain attributable, compliant and tied to legitimate qualifying commercial events." />
          <div className="affiliate-trust-grid">
            {[
              "Server-verified referral attribution",
              "Commission and settlement verification",
              "Transparent account reporting",
              "Fraud and abuse review",
              "Duplicate and self-referral restrictions",
              "Responsible financial promotion",
            ].map((item) => <div key={item}><ShieldCheck size={17} /><span>{item}</span></div>)}
          </div>
        </div>
      </section>

      <section className="affiliate-faqs affiliate-section" id="faqs">
        <div className="affiliate-container affiliate-faq-layout">
          <Heading eyebrow="AFFILIATE FAQ" title="Frequently Asked Questions" copy="Verified programme information and current implementation boundaries." />
          <div>
            {faqs.map((faq, index) => (
              <article className={openFaq === index ? "is-open" : ""} key={faq.question}>
                <button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}>
                  <span>{faq.question}</span>{openFaq === index ? <X size={15} /> : <ChevronDown size={15} />}
                </button>
                {openFaq === index && <p>{faq.answer}</p>}
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="affiliate-final">
        <div className="affiliate-container affiliate-final__inner">
          <div><span>PARTNER WITH EXAEARN</span><h2>Build a Meaningful Partnership</h2><p>Explore eligible opportunities and apply securely through your ExaEarn account.</p></div>
          <div><a className="affiliate-button affiliate-button--gold" href={authUrl}>Become an Affiliate <ArrowRight size={16} /></a><a className="affiliate-button affiliate-button--outline" href={appUrl("/register")}>Create an Account</a></div>
        </div>
      </section>
    </div>
  );
}
