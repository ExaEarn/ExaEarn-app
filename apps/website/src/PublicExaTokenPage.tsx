import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  ChartCandlestick,
  ChevronDown,
  CircleHelp,
  Coins,
  Copy,
  FileText,
  Gift,
  Globe2,
  GraduationCap,
  Layers3,
  Link2,
  Network,
  ShieldCheck,
  Vote,
  Wallet,
  X,
} from "lucide-react";
import "./styles/public-exatoken.css";

type PublicExaTokenPageProps = {
  appUrl: (path: string) => string;
};

const allocations = [
  { label: "Public & Community", percentage: 30, tokens: "300,000,000", color: "#E8B94F" },
  { label: "Staking", percentage: 20, tokens: "200,000,000", color: "#B58A45" },
  { label: "Team & Advisors", percentage: 15, tokens: "150,000,000", color: "#6F8FAF" },
  { label: "Ecosystem", percentage: 15, tokens: "150,000,000", color: "#879DB7" },
  { label: "Marketing & Partnerships", percentage: 10, tokens: "100,000,000", color: "#A7B6C8" },
  { label: "Reserve & Liquidity", percentage: 5, tokens: "50,000,000", color: "#5E738A" },
  { label: "Security Fund", percentage: 5, tokens: "50,000,000", color: "#3F5268" },
];

const utilities: Array<{ title: string; description: string; status: "Available" | "Coming Soon" | "Planned"; icon: ReactNode }> = [
  { title: "Trading Benefits", description: "Exchange fee benefits have not been published or activated.", status: "Planned", icon: <ChartCandlestick size={20} /> },
  { title: "Staking", description: "EXA staking contracts exist only as source and test evidence.", status: "Coming Soon", icon: <Coins size={20} /> },
  { title: "Ecosystem Rewards", description: "Reward distribution infrastructure exists, but no public EXA campaign is configured.", status: "Coming Soon", icon: <Gift size={20} /> },
  { title: "Payments", description: "EXA payment utility has not been publicly activated.", status: "Planned", icon: <Wallet size={20} /> },
  { title: "Product Benefits", description: "No approved EXA holder-benefit programme is publicly published.", status: "Planned", icon: <Layers3 size={20} /> },
  { title: "Governance", description: "No approved on-chain governance mechanism is documented.", status: "Planned", icon: <Vote size={20} /> },
  { title: "Web3 Opportunities", description: "Contract-level blockchain integrations exist as source code.", status: "Coming Soon", icon: <Network size={20} /> },
  { title: "Ecosystem Access", description: "EXA is designed for future ExaEarn ecosystem integration.", status: "Planned", icon: <Globe2 size={20} /> },
];

const faqs = [
  { question: "What is ExaToken?", answer: "ExaToken is a planned ExaEarn ERC-20 ecosystem token. The source contract exists and defines a 1 billion EXA maximum supply, but no official public deployment has been announced." },
  { question: "What is the EXA token used for?", answer: "Approved or available public utilities have not been activated. Staking, rewards and Web3 integrations exist in contract or backend source, but remain in development or planned status." },
  { question: "What blockchain does EXA operate on?", answer: "The verified source contract is an ERC-20 implementation. An official public deployment network, such as BNB Smart Chain or Base, has not been confirmed." },
  { question: "What is the total EXA token supply?", answer: "The contract source defines a fixed maximum supply of 1,000,000,000 EXA. It does not publish a separate circulating supply or prove an on-chain deployment." },
  { question: "How are EXA tokens allocated?", answer: "The 30/20/15/15/10/5/5 allocation shown here is a proposed baseline from the supplied project specification. It is not presented as a verified or executed on-chain distribution." },
  { question: "Is EXA currently available for trading?", answer: "No verified public trading market or official EXA contract address is available in the repository. Trade actions are therefore not offered." },
  { question: "Where can I acquire EXA?", answer: "No verified acquisition or distribution mechanism is public. Do not send assets to an unverified address." },
  { question: "Can I stake EXA?", answer: "An EXA staking contract is present in source code, but no public launched staking product or verified yield is available." },
  { question: "What is the official EXA contract address?", answer: "There is no official deployed contract address in the repository. The public blockchain configuration does not contain a verified address." },
  { question: "How does EXA integrate with ExaEarn?", answer: "Contract and reward infrastructure indicate planned integration, but only benefits approved and activated by ExaEarn should be considered available." },
  { question: "Is EXA a stablecoin?", answer: "No. The proposed EXA is a utility token with no stablecoin mechanism identified in the verified contract source." },
  { question: "Does holding EXA guarantee returns?", answer: "No. No yield, reward or price return is guaranteed. Digital assets can lose value." },
  { question: "Where can I read the ExaToken whitepaper?", answer: "No official ExaToken whitepaper or publication record is available in the repository." },
  { question: "What risks are associated with holding EXA?", answer: "Risks include pre-launch status, unconfirmed deployment, lack of market liquidity, contract and administrative risk, and potential loss of digital assets." },
];

function Heading({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return (
    <div className="exatoken-section-heading">
      <span>{eyebrow}</span>
      <h2>{title}</h2>
      <p>{copy}</p>
    </div>
  );
}

export default function PublicExaTokenPage({ appUrl }: PublicExaTokenPageProps) {
  const [activeAllocation, setActiveAllocation] = useState(0);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [copied, setCopied] = useState(false);
  const authEarn = appUrl(`/login?${new URLSearchParams({ returnTo: "/earn", mode: "exa" }).toString()}`);
  const authToken = appUrl(`/login?${new URLSearchParams({ returnTo: "/token", mode: "exa" }).toString()}`);
  const allocation = allocations[activeAllocation];

  async function copyUnavailable() {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText("").catch(() => undefined);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const gradient = `conic-gradient(${allocations.map((item, index) => {
    const start = allocations.slice(0, index).reduce((sum, part) => sum + part.percentage, 0);
    const end = start + item.percentage;
    return `${item.color} ${start * 3.6}deg ${end * 3.6}deg`;
  }).join(",")})`;

  return (
    <div className="exatoken-public">
      <nav className="exatoken-product-nav" aria-label="ExaToken navigation">
        <div className="exatoken-container exatoken-product-nav__inner">
          <a className="is-active" href="#overview">Overview</a>
          <a href="#utility">Token Utility</a>
          <a href="#tokenomics">Tokenomics</a>
          <a href="#ecosystem">Ecosystem</a>
          <a href="#roadmap">Roadmap</a>
          <a href="#transparency">Transparency</a>
          <a href="#faqs">FAQs</a>
        </div>
      </nav>

      <section className="exatoken-hero" id="overview">
        <div className="exatoken-container exatoken-hero__grid">
          <div>
            <div className="exatoken-eyebrow"><span /> THE NATIVE TOKEN OF EXAEARN</div>
            <h1>One Token. <em>An Entire Financial Ecosystem.</em></h1>
            <p>ExaToken connects the ExaEarn ecosystem through planned and available utility across trading, payments, rewards and connected digital financial services.</p>
            <div className="exatoken-hero-actions">
              <a className="exatoken-button exatoken-button--gold" href="#utility">Explore EXA Utility <ArrowRight size={16} /></a>
              <span className="exatoken-button exatoken-button--outline" aria-disabled="true">Whitepaper not published</span>
            </div>
            <small>Digital assets involve risk. No trading, launch or return is implied.</small>
          </div>
          <div className="exatoken-coin-stage" role="img" aria-label="ExaToken identity illustration">
            <div className="exatoken-orbit exatoken-orbit--one" />
            <div className="exatoken-orbit exatoken-orbit--two" />
            <div className="exatoken-coin"><span className="exatoken-coin__inner">EXA</span></div>
            <div className="exatoken-support exatoken-support--one"><Coins size={16} /><span>REWARD</span></div>
            <div className="exatoken-support exatoken-support--two"><Network size={16} /><span>WEB3</span></div>
            <span className="exatoken-stage-label">LAUNCH STATUS: PRE-LAUNCH</span>
          </div>
        </div>
      </section>

      <section className="exatoken-stats">
        <div className="exatoken-container exatoken-stats__grid">
          <div><span>Market price</span><strong>Unavailable</strong><small>No verified market</small></div>
          <div><span>24-hour change</span><strong>Unavailable</strong><small>Not publicly traded</small></div>
          <div><span>Circulating supply</span><strong>Unavailable</strong><small>No verified deployment</small></div>
          <div><span>Maximum supply</span><strong>1,000,000,000</strong><small>Contract constant</small></div>
        </div>
      </section>

      <section className="exatoken-section" id="utility">
        <div className="exatoken-container">
          <Heading eyebrow="TOKEN UTILITY" title="More Than a Token. Built for an Ecosystem." copy="Utility claims are separated from planned development and active infrastructure." />
          <div className="exatoken-utility-grid">
            {utilities.map((item) => (
              <article key={item.title}>
                <span className="exatoken-card-icon">{item.icon}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                <span className={`exatoken-status exatoken-status--${item.status.toLowerCase().replace(" ", "-")}`}>{item.status}</span>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="exatoken-section exatoken-tokenomics" id="tokenomics">
        <div className="exatoken-container">
          <Heading eyebrow="PROPOSED TOKENOMICS" title="Designed for Sustainable Ecosystem Growth" copy="Allocation quantities are proposed. They are not verified as deployed or circulating." />
          <div className="exatoken-tokenomics-grid">
            <div className="exatoken-donut-wrap" onMouseLeave={() => setActiveAllocation(0)}>
              <div className="exatoken-donut" style={{ background: gradient }} role="img" aria-label="Proposed ExaToken allocation doughnut chart">
                <div><small>Proposed total</small><strong>1B EXA</strong></div>
              </div>
              <div className="exatoken-donut-detail"><strong>{allocation.label}</strong><span>{allocation.percentage}% · {allocation.tokens} EXA</span></div>
            </div>
            <div className="exatoken-allocation-table">
              <div className="exatoken-allocation-head"><span>Allocation</span><span>Percentage</span><span>EXA Tokens</span></div>
              {allocations.map((item, index) => (
                <button type="button" className={activeAllocation === index ? "is-active" : ""} key={item.label} onMouseEnter={() => setActiveAllocation(index)} onFocus={() => setActiveAllocation(index)} onClick={() => setActiveAllocation(index)}>
                  <span><i style={{ background: item.color }} />{item.label}</span><strong>{item.percentage}%</strong><span>{item.tokens}</span>
                </button>
              ))}
              <div className="exatoken-allocation-total"><span>Total</span><strong>100%</strong><span>1,000,000,000</span></div>
            </div>
          </div>
        </div>
      </section>

      <section className="exatoken-section exatoken-supply">
        <div className="exatoken-container exatoken-supply-grid">
          <Heading eyebrow="TOKEN SUPPLY" title="Transparent Token Supply" copy="Verified contract facts are shown separately from planned allocations." />
          <div className="exatoken-supply-cards">
            <article><span>Maximum supply</span><strong>1,000,000,000 EXA</strong><small>Contract constant</small></article>
            <article><span>Initial treasury supply</span><strong>900,000,000 EXA</strong><small>Constructor behavior in source</small></article>
            <article><span>Circulating supply</span><strong>Not verified</strong><small>No deployed on-chain record</small></article>
            <article><span>Locked / vesting</span><strong>Not verified</strong><small>No approved schedule published</small></article>
          </div>
        </div>
      </section>

      <section className="exatoken-section" id="ecosystem">
        <div className="exatoken-container">
          <Heading eyebrow="EXAEARN ECOSYSTEM" title="EXA at the Heart of ExaEarn" copy="Only existing or documented ecosystem connections are listed; no unverified EXA utility is implied." />
          <div className="exatoken-ecosystem-grid">
            {[
              ["Spot Trading", "No published EXA fee or benefit.", "Spot"],
              ["Futures Trading", "No published EXA fee or benefit.", "Future"],
              ["ExaAI", "EXA holder utility is not enabled.", "AI"],
              ["Earn", "Native staking uses separate assets; EXA is not confirmed.", "Earn"],
              ["Rewards", "EXA reward source exists without public campaigns.", "Reward"],
              ["ExaPay", "No public EXA payment utility.", "Pay"],
              ["ExaCard", "No public EXA card funding utility.", "Card"],
              ["Web3 Gaming", "A testnet contract source exists; launch is unconfirmed.", "Gaming"],
            ].map(([name, detail, short]) => (
              <article key={name}><span>{short}</span><div><h3>{name}</h3><p>{detail}</p></div><small>Not established</small></article>
            ))}
          </div>
          <div className="exatoken-principle">ONE ACCOUNT. ONE WALLET. ONE HOME. MANY CONNECTED EXPERIENCES.</div>
        </div>
      </section>

      <section className="exatoken-section exatoken-staking">
        <div className="exatoken-container exatoken-staking-grid">
          <div>
            <Heading eyebrow="EXA STAKING" title="Put Your EXA to Work" copy="A staking contract is in the repository, but no EXA staking pool is verified as launched." />
            <p className="exatoken-muted-copy">No APR, APY, lock-up, minimum or reward estimate is published. EXA staking actions remain unavailable.</p>
            <a className="exatoken-button exatoken-button--outline" href={appUrl("/earn")}>Explore Supported Earn <ArrowRight size={16} /></a>
          </div>
          <div className="exatoken-staking-preview">
            <div className="exatoken-staking-preview__head"><span>EXA staking preview</span><small>NOT AVAILABLE</small></div>
            <label><span>EXA amount</span><input disabled placeholder="Staking not launched" /></label>
            <label><span>Available duration</span><select disabled><option>No verified duration</option></select></label>
            <div className="exatoken-estimate"><span>Estimated reward</span><strong>Unavailable</strong></div>
            <a className="exatoken-button exatoken-button--gold" href={authEarn}>Sign in to Explore Earn <ArrowRight size={16} /></a>
          </div>
        </div>
      </section>

      <section className="exatoken-section exatoken-acquire">
        <div className="exatoken-container">
          <Heading eyebrow="ACQUIRE EXA" title="Your Gateway to ExaToken" copy="Acquisition methods remain disabled until a verified launch and official contract are announced." />
          <div className="exatoken-acquire-grid">
            {[
              ["Trade on ExaEarn", "Unavailable", ChartCandlestick],
              ["Convert", "Unavailable", Link2],
              ["Earn Rewards", "No public EXA campaign", Gift],
              ["External Markets", "No verified listing", Globe2],
            ].map(([title, detail, Icon]) => {
              const AcquireIcon = Icon as typeof ChartCandlestick;
              return <article key={title as string}><span><AcquireIcon size={20} /></span><h3>{title as string}</h3><p>{detail as string}</p><small>Unavailable</small></article>;
            })}
          </div>
        </div>
      </section>

      <section className="exatoken-section exatoken-transparency" id="transparency">
        <div className="exatoken-container exatoken-transparency-grid">
          <Heading eyebrow="BLOCKCHAIN TRANSPARENCY" title="Built on Blockchain. Designed for Transparency." copy="Contract source exists, but public deployment evidence is unavailable." />
          <div className="exatoken-contract-card">
            <div><span>Network</span><strong>Not verified publicly</strong></div>
            <div><span>Token standard</span><strong>ERC-20 source implementation</strong></div>
            <div><span>Decimals</span><strong>18</strong></div>
            <div><span>Deployment status</span><strong>Pre-launch / not confirmed</strong></div>
            <div><span>Contract address</span><strong>Not available</strong></div>
            <div><span>Audit status</span><strong>No report published</strong></div>
            <div className="exatoken-contract-actions">
              <button type="button" onClick={() => void copyUnavailable()}><Copy size={14} /> {copied ? "No address to copy" : "Copy Contract Address"}</button>
              <span><ShieldCheck size={14} /> Explorer unavailable</span>
            </div>
          </div>
        </div>
      </section>

      <section className="exatoken-section exatoken-controls">
        <div className="exatoken-container">
          <Heading eyebrow="SECURITY AND GOVERNANCE" title="Administrative Controls Must Remain Visible" copy="These controls are derived from the verified ExaToken source contract." />
          <div className="exatoken-controls-grid">
            {[
              ["Capped supply", "Minting cannot exceed 1 billion EXA."],
              ["Mint and reward roles", "The admin and authorized distributors can create supply through mint or reward functions."],
              ["Pause controls", "The PAUSER role can pause and unpause token transfers."],
              ["Treasury mint", "900 million EXA is assigned to the constructor treasury address."],
              ["Burn controls", "Token holders can burn eligible balances."],
              ["Ownership", "Admin roles and renouncement status are deployment-dependent."],
            ].map(([title, detail]) => <article key={title}><ShieldCheck size={17} /><div><h3>{title}</h3><p>{detail}</p></div></article>)}
          </div>
        </div>
      </section>

      <section className="exatoken-section exatoken-roadmap" id="roadmap">
        <div className="exatoken-container">
          <Heading eyebrow="ECOSYSTEM ROADMAP" title="A Credible Path, Not a Guaranteed Timeline" copy="Statuses reflect repository implementation and public deployment evidence." />
          <div className="exatoken-roadmap-grid">
            {[
              ["Foundation", "Contract source, token source and staking source", "In Progress"],
              ["Ecosystem Activation", "Official launch, contract deployment and trading integration", "Planned"],
              ["Utility Expansion", "Staking, rewards and payment utility", "Planned"],
              ["Ecosystem Growth", "Partnerships and additional integrations", "Planned"],
            ].map(([phase, detail, status]) => (
              <article key={phase}><span>{status}</span><h3>{phase}</h3><p>{detail}</p></article>
            ))}
          </div>
        </div>
      </section>

      <section className="exatoken-section exatoken-documents">
        <div className="exatoken-container">
          <Heading eyebrow="DOCUMENTATION" title="Understand the Vision Behind EXA" copy="Only repository-backed technical material is listed. No fabricated whitepaper or audit is published." />
          <div className="exatoken-document-grid">
            {[
              ["ExaToken smart contract", "ERC-20 source contract and access controls", "Source"],
              ["ExaToken reward system", "Reward reserve and campaign status", "Documentation"],
              ["ExaStaking contract", "Staking source, lock and reward implementation", "Source"],
              ["ExaEarn staking overview", "Public staking architecture and status", "Documentation"],
            ].map(([title, detail, type]) => (
              <article key={title}><span><FileText size={20} /></span><div><h3>{title}</h3><p>{detail}</p><small>{type} · repository-backed</small></div></article>
            ))}
          </div>
        </div>
      </section>

      <section className="exatoken-section exatoken-faq" id="faqs">
        <div className="exatoken-container exatoken-faq-grid">
          <Heading eyebrow="FREQUENTLY ASKED QUESTIONS" title="ExaToken Questions" copy="Answers reflect verified repository facts and clearly disclose unknowns." />
          <div className="exatoken-faq-list">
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

      <section className="exatoken-final">
        <div className="exatoken-container exatoken-final__inner">
          <div><span>THE EXATOKEN ECOSYSTEM</span><h2>One Token. A World of Connected Possibilities.</h2><p>Discover the vision, utility and evolving ecosystem behind ExaToken.</p></div>
          <div><a className="exatoken-button exatoken-button--gold" href={appUrl("/")} >Explore ExaEarn <ArrowRight size={16} /></a><a className="exatoken-button exatoken-button--outline" href={authToken}>Sign in to ExaEarn</a></div>
        </div>
      </section>
    </div>
  );
}
