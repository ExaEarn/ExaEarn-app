import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Blocks,
  BookOpenCheck,
  Check,
  CircleDollarSign,
  Code2,
  CreditCard,
  Globe2,
  HandCoins,
  HeartHandshake,
  Landmark,
  LockKeyhole,
  Network,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Wallet,
  WifiOff,
} from "lucide-react";
import type { ComponentType } from "react";
import { aboutContacts, aboutLeadership, aboutMilestones } from "./aboutContent";
import "./styles/about.css";

type AboutPageProps = {
  appUrl: (path: string) => string;
  siteHref: (path: string) => string;
};

type EcosystemProduct = {
  name: string;
  category: string;
  description: string;
  href: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number }>;
  status: string;
};

const ecosystem: EcosystemProduct[] = [
  { name: "Spot & Futures", category: "MARKETS", description: "Explore supported digital-asset markets and trading tools, subject to account and regional eligibility.", href: "/spot", icon: BarChart3, status: "Market access varies" },
  { name: "Convert & Buy Crypto", category: "EXCHANGE", description: "Review supported purchase and conversion routes with applicable terms before you confirm.", href: "/buy-crypto", icon: CircleDollarSign, status: "Provider dependent" },
  { name: "ExaPay", category: "PAYMENTS", description: "Explore connected payment, transfer and merchant experiences, with availability shown by capability.", href: "/exapay", icon: ScanLine, status: "Capabilities vary" },
  { name: "ExaCard", category: "SPENDING", description: "Discover card products and controls where provider and regional availability allow.", href: "/exacard", icon: CreditCard, status: "Eligibility based" },
  { name: "P2P", category: "LOCAL ACCESS", description: "Explore peer-to-peer markets and available payment methods in supported regions.", href: "/p2p", icon: HandCoins, status: "Market dependent" },
  { name: "Earn & Staking", category: "DIGITAL ASSETS", description: "Review supported products and their current terms without assumed or guaranteed returns.", href: "/earn", icon: ArrowDownRight, status: "Terms shown in app" },
  { name: "ExaAI", category: "INTELLIGENCE", description: "Explore analytical context and governed strategy tools as capabilities become available.", href: "/exaai", icon: Sparkles, status: "Status disclosed" },
  { name: "Learning & more", category: "ECOSYSTEM", description: "Discover education, rewards, digital collections, and other connected experiences.", href: "/products", icon: BookOpenCheck, status: "By product" },
];

const values = [
  { number: "01", title: "Innovation with purpose", description: "Build technology around real financial needs and explain what it can do today." },
  { number: "02", title: "Integrity in every interaction", description: "Communicate clearly, respect user choice, and make product limitations visible." },
  { number: "03", title: "Access that includes", description: "Design useful financial experiences for different needs, devices, and levels of familiarity." },
  { number: "04", title: "Security by design", description: "Treat account protection, custody controls, and operational discipline as core product work." },
  { number: "05", title: "Transparency over assumption", description: "Show applicable terms, provider status, and eligibility before a user acts." },
  { number: "06", title: "People come first", description: "Make product decisions with the needs and understanding of customers in view." },
];

export default function AboutPage({ appUrl, siteHref }: AboutPageProps) {
  return (
    <div className="about-page">
      <section className="about-hero">
        <div className="about-hero-atmosphere" aria-hidden="true" />
        <div className="about-hero-grid" aria-hidden="true" />
        <div className="about-container about-hero-inner">
          <div className="about-hero-copy">
            <span className="about-kicker"><i /> THE EXAEARN STORY</span>
            <h1>Beyond an Exchange.<br /><em>Beyond Boundaries.</em></h1>
            <p>Building a world where money, technology and opportunity exist without barriers.</p>
            <div className="about-hero-actions">
              <a className="about-button about-button-gold" href={siteHref("/products")}>{"Explore the ecosystem"}<ArrowRight size={16} /></a>
              <a className="about-text-link" href="#our-story">{"Our story"}<ArrowDownRight size={16} /></a>
            </div>
            <span className="about-hero-note">{"One connected platform. Many ways to move forward."}</span>
          </div>
            <div className="about-hero-art" role="img" aria-label="Abstract ExaEarn network connecting markets and financial services">
            <div className="about-orbit about-orbit-one" />
            <div className="about-orbit about-orbit-two" />
            <div className="about-orbit about-orbit-three" />
            <div className="about-orbit-core"><img src="/exaearn-logo.png" alt="ExaEarn" /><span>ONE CONNECTED ECOSYSTEM</span></div>
            <div className="about-orbit-node node-market"><BarChart3 /><span>Markets</span></div>
            <div className="about-orbit-node node-pay"><ScanLine /><span>Payments</span></div>
            <div className="about-orbit-node node-access"><Globe2 /><span>Access</span></div>
            <div className="about-orbit-node node-intel"><Sparkles /><span>Intelligence</span></div>
            <div className="about-orbit-spark spark-one" /><div className="about-orbit-spark spark-two" /><div className="about-orbit-spark spark-three" />
          </div>
        </div>
        <div className="about-container about-hero-bottom"><span>BUILT FOR PEOPLE</span><i /><span>DESIGNED FOR A CONNECTED WORLD</span><i /><span>GROWING WITH PURPOSE</span></div>
      </section>

      <section className="about-story about-container" id="our-story">
        <div className="about-section-label"><span>01</span><i /> {"OUR STORY"}</div>
        <div className="about-story-grid">
          <h2>{"Financial tools should work together."}</h2>
          <div><p className="about-lead">{"ExaEarn was created around a simple idea: people should be able to discover and use useful financial technology without piecing together disconnected experiences."}</p><p>{"Access to payments, digital-asset markets, and financial services can feel fragmented by products, providers, and geography. ExaEarn brings a growing set of these experiences together in one ecosystem, with product availability and eligibility made clear as you use them."}</p><p>{"We are building with ambition and care: introducing capabilities as they are ready, and making room for new ways to connect money, technology, and opportunity over time."}</p></div>
        </div>
      </section>

      <section className="about-mission-band">
        <div className="about-container about-mission-grid">
          <article><span className="about-kicker">OUR MISSION</span><h2>{"Make financial technology more connected, useful and accessible."}</h2><p>{"We bring markets, payments, and digital services into a coherent experience, designed to help people and businesses find the tools that fit their needs."}</p></article>
          <div className="about-mission-rule" aria-hidden="true"><span>EXAEARN</span><i /><span>FORWARD</span></div>
          <article><span className="about-kicker">OUR VISION</span><h2>{"A world where opportunity can move more freely."}</h2><p>{"Our long-term vision is a more connected global financial landscape—one where thoughtful technology helps more people participate, across borders and everyday contexts."}</p></article>
        </div>
      </section>

      <section className="about-ecosystem about-container" id="ecosystem">
        <div className="about-section-heading"><div className="about-section-label"><span>02</span><i /> THE ECOSYSTEM</div><h2>{"Different services. One connected experience."}</h2><p>{"Explore the ExaEarn products and services, with current availability and status described on each product page."}</p></div>
        <div className="about-product-list">{ecosystem.map((product, index) => { const Icon = product.icon; return <a className="about-product-row" href={siteHref(product.href)} key={product.name}><span className="about-product-index">0{index + 1}</span><span className="about-product-icon"><Icon size={20} strokeWidth={1.6} /></span><span className="about-product-copy"><small>{product.category}</small><strong>{product.name}</strong><em>{product.description}</em></span><span className="about-product-status">{product.status}</span><ArrowUpRight className="about-product-arrow" size={18} /></a>; })}</div>
        <a href={siteHref("/products")} className="about-inline-link">{"View all products"}<ArrowRight size={15} /></a>
      </section>

      <section className="about-difference">
        <div className="about-container">
          <div className="about-section-heading"><div className="about-section-label"><span>03</span><i /> WHAT MAKES US DIFFERENT</div><h2>{"A bigger view of financial technology."}</h2><p>{"We connect existing services with emerging ideas, while being clear about what is ready and what is still being developed."}</p></div>
          <div className="about-difference-grid">
            <article className="about-difference-feature"><div className="about-feature-icon"><WifiOff /></div><span className="about-feature-status is-experimental">EXPERIMENTAL</span><h3>{"Payments beyond the always-online assumption"}</h3><p>{"ExaPay includes experimental offline-payment technology. Current demonstrations are simulation-only; settlement remains subject to server authorization and connectivity."}</p><a href={siteHref("/exapay")}>{"Discover ExaPay"}<ArrowRight size={14} /></a></article>
            <article className="about-difference-feature"><div className="about-feature-icon"><Blocks /></div><span className="about-feature-status is-planned">IN DEVELOPMENT</span><h3>{"A simpler path to token creation"}</h3><p>{"No-code token creation is an evolving product direction. ExaLaunch currently publishes verified token information and sandbox project drafts; token deployment and fundraising are not enabled."}</p><a href={siteHref("/exalaunch")}>{"Explore ExaLaunch status"}<ArrowRight size={14} /></a></article>
            <article className="about-difference-feature"><div className="about-feature-icon"><Network /></div><span className="about-feature-status is-planned">FUTURE DIRECTION</span><h3>{"Distribution across open networks"}</h3><p>{"Decentralized exchange distribution is an ambition for future token projects, not a claim that ExaEarn currently lists or distributes tokens on DEXs."}</p><a href={siteHref("/exatoken")}>{"Read about ExaToken"}<ArrowRight size={14} /></a></article>
            <article className="about-difference-feature"><div className="about-feature-icon"><Sparkles /></div><span className="about-feature-status is-status">CAPABILITY-LED</span><h3>{"Intelligence with clear controls"}</h3><p>{"ExaAI brings analytical context and governed strategy capabilities into the ecosystem. Specific tools depend on their status, account eligibility, and server controls."}</p><a href={siteHref("/exaai")}>{"Explore ExaAI"}<ArrowRight size={14} /></a></article>
            <article className="about-difference-feature about-difference-wide"><div className="about-feature-icon"><HeartHandshake /></div><span className="about-feature-status is-status">ONE ECOSYSTEM</span><h3>{"Built to connect the parts"}</h3><p>{"Markets, payments, wallets, learning, and digital services belong to one evolving platform. Each experience has its own eligibility and availability, with a shared commitment to clarity and responsible design."}</p><a href={siteHref("/products")}>{"See the platform"}<ArrowRight size={14} /></a></article>
          </div>
        </div>
      </section>

      <section className="about-trust about-container" id="trust">
        <div className="about-trust-copy"><div className="about-section-label"><span>04</span><i /> TRUST & TRANSPARENCY</div><h2>{"Trust is built in the details."}</h2><p>{"Financial innovation needs careful controls, honest communication, and respect for the people who use it. We design account access and product experiences around clear limits and visible status."}</p><a href={siteHref("/security")} className="about-inline-link">{"Visit the Security Center"}<ArrowRight size={15} /></a></div>
        <div className="about-trust-list"><article><span><LockKeyhole /></span><div><strong>{"Account protection"}</strong><p>{"Authentication, two-factor options, device controls, and account safeguards are part of the platform security experience."}</p></div><Check /></article><article><span><Wallet /></span><div><strong>{"Custody and asset controls"}</strong><p>{"Asset actions follow supported network, account, and operational controls. Access is never implied by a product description alone."}</p></div><Check /></article><article><span><ShieldCheck /></span><div><strong>{"Privacy and responsible access"}</strong><p>{"Verification, jurisdiction, and provider requirements shape product access. Review our published policies and current terms before participating."}</p></div><Check /></article><article><span><Globe2 /></span><div><strong>{"Clear product status"}</strong><p>{"Where a capability is experimental, in development, or unavailable, we say so. No returns, certifications, or regulatory approvals are implied here."}</p></div><Check /></article></div>
      </section>

      <section className="about-values">
        <div className="about-container"><div className="about-section-heading"><div className="about-section-label"><span>05</span><i /> WHAT WE BELIEVE</div><h2>{"Principles that shape the work."}</h2></div><div className="about-values-grid">{values.map(value => <article key={value.number}><span>{value.number}</span><h3>{value.title}</h3><p>{value.description}</p></article>)}</div></div>
      </section>

      <section className="about-founder about-container">
        <div className="about-founder-art"><div className="about-founder-frame"><div className="about-founder-mark"><img src="/exaearn-logo.png" alt="" /><span>EXAEARN</span></div><span className="about-founder-caption">A NOTE ON THE WORK AHEAD</span></div><div className="about-founder-index">A LETTER FROM OUR FOUNDING TEAM</div></div>
        <div className="about-founder-copy"><div className="about-section-label"><span>06</span><i /> A FOUNDER’S MESSAGE</div><span className="about-quote-mark">“</span><blockquote>{"We started ExaEarn with a belief that financial technology should feel more connected and more human. The work is bigger than building individual products: it is about making useful services easier to discover, understand, and access."}</blockquote><p>{"We know trust is earned in the details—through clear information, careful controls, and honest progress. We are committed to building with ambition while being open about what is available today and what still lies ahead."}</p><div className="about-founder-signoff"><span>THE EXAEARN FOUNDING TEAM</span><small>{"Leadership profiles will be published here after verification."}</small></div></div>
      </section>

      <section className="about-leadership">
        <div className="about-container"><div className="about-section-heading"><div className="about-section-label"><span>07</span><i /> THE PEOPLE BEHIND THE WORK</div><h2>{"Leadership, with accountability."}</h2><p>{"We will introduce our leadership team here with verified names, roles, biographies, and approved portraits."}</p></div>
          {aboutLeadership.length ? <div className="about-leaders">{aboutLeadership.map((leader) => <article className="about-leader" key={`${leader.name}-${leader.role}`}>{leader.portrait ? <img src={leader.portrait} alt={leader.name} loading="lazy" /> : <div className="about-leader-placeholder"><span>{leader.name.split(" ").map(part => part[0]).join("")}</span></div>}<div><strong>{leader.name}</strong><span>{leader.role}</span><p>{leader.biography}</p></div></article>)}</div> : <div className="about-leadership-empty"><div className="about-leadership-monogram">E</div><div><span>LEADERSHIP DIRECTORY</span><strong>{"Profiles are being prepared."}</strong><p>{"Names, biographies, and photographs will appear here once approved for publication."}</p></div><ArrowUpRight /></div>}
        </div>
      </section>

      <section className="about-journey about-container">
        <div className="about-section-heading"><div className="about-section-label"><span>08</span><i /> THE JOURNEY</div><h2>{"Progress, with purpose."}</h2><p>{"A considered view of where ExaEarn is today and the direction we are working toward."}</p></div>
        <div className="about-timeline">{aboutMilestones.map((milestone, index) => <article key={milestone.title}><span className={`about-timeline-pin status-${milestone.status}`}><i /></span><div className="about-timeline-content"><small>{milestone.label}</small><span>0{index + 1}</span><h3>{milestone.title}</h3><p>{milestone.description}</p></div></article>)}</div>
      </section>

      <section className="about-technology">
        <div className="about-container about-tech-grid"><div><div className="about-section-label"><span>09</span><i /> PARTNERS & TECHNOLOGY</div><h2>{"Strong foundations. Clear relationships."}</h2><p>{"ExaEarn uses a combination of in-house systems, open-source technology, and external providers where configured. Provider participation can vary by product and region; no exclusive partnership or endorsement is implied here."}</p><a href={siteHref("/developers")} className="about-inline-link">{"Explore developer infrastructure"}<ArrowRight size={15} /></a></div><div className="about-tech-visual"><div className="about-tech-center"><img src="/exaearn-logo.png" alt="ExaEarn" /><span>CONNECTED BY DESIGN</span></div><span className="about-tech-node tech-node-one"><Code2 /> SOFTWARE</span><span className="about-tech-node tech-node-two"><Landmark /> FINANCIAL RAILS</span><span className="about-tech-node tech-node-three"><Network /> OPEN NETWORKS</span><span className="about-tech-node tech-node-four"><ShieldCheck /> SECURITY CONTROLS</span><i className="about-tech-ring" /></div></div>
      </section>

      <section className="about-company about-container">
        <div className="about-section-heading"><div className="about-section-label"><span>10</span><i /> WORK WITH US</div><h2>{"Build what comes next."}</h2><p>{"We welcome conversations with thoughtful builders, responsible partners, and journalists covering the future of financial technology."}</p></div>
        <div className="about-company-links"><a href={aboutContacts.careers}><span><Code2 /></span><small>CAREERS</small><strong>{"Build with us"}</strong><em>{"Career enquiries"}</em><ArrowUpRight /></a><a href={aboutContacts.media}><span><BookOpenCheck /></span><small>MEDIA & PRESS</small><strong>{"Get in touch"}</strong><em>{"Press enquiries"}</em><ArrowUpRight /></a><a href={aboutContacts.partnerships}><span><HeartHandshake /></span><small>PARTNERSHIPS</small><strong>{"Explore a conversation"}</strong><em>{"Business enquiries"}</em><ArrowUpRight /></a></div>
        <p className="about-contact-note">Explore current openings and join the talent network through Careers at ExaEarn.</p>
      </section>

      <section className="about-final-cta"><div className="about-container about-final-inner"><div><span className="about-kicker">ONE EXAEARN</span><h2>{"The next chapter is connected."}</h2><p>{"Explore the ecosystem, discover a product, or start building with us."}</p></div><div><a className="about-button about-button-gold" href={siteHref("/products")}>{"Explore ExaEarn"}<ArrowRight size={16} /></a><a className="about-button about-button-quiet" href={appUrl("/register")}>{"Create an account"}<ArrowUpRight size={15} /></a><a className="about-partner-link" href={aboutContacts.partnerships}>{"Become a partner"}<ArrowRight size={14} /></a></div></div></section>
    </div>
  );
}
