import { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Compass, Globe2, Layers3, Network, ShieldCheck, Sparkles } from "lucide-react";
import "./styles/roadmap.css";

type Props = { siteHref: (path: string) => string; appUrl: (path: string) => string };
type Category = "Exchange & Trading" | "Payments & Financial Services" | "Digital Assets & Tokenization" | "Developers & Institutions" | "Access & Adoption" | "AI & Emerging Technology";
type Milestone = { title: string; detail: string; categories: Category[]; links?: Array<{ label: string; href: string }> };
type Phase = { number: string; title: string; eyebrow: string; intro: string; horizon: "Launch foundation" | "Expansion" | "Long-term exploration"; milestones: Milestone[] };

const categories: Array<{ label: Category | "All themes"; icon: typeof Layers3 }> = [
  { label: "All themes", icon: Compass },
  { label: "Exchange & Trading", icon: Layers3 },
  { label: "Payments & Financial Services", icon: ArrowRight },
  { label: "Digital Assets & Tokenization", icon: Sparkles },
  { label: "Developers & Institutions", icon: Network },
  { label: "Access & Adoption", icon: Globe2 },
  { label: "AI & Emerging Technology", icon: ShieldCheck },
];

const phases: Phase[] = [
  {
    number: "01", title: "Foundation & Infrastructure", eyebrow: "A resilient foundation", horizon: "Launch foundation",
    intro: "Build the dependable operating layer that can support a broad financial ecosystem: secure account access, resilient services and clear controls.",
    milestones: [
      { title: "Reliable market and account foundations", detail: "Continue strengthening service availability, market integrity, account controls and operational observability as usage grows.", categories: ["Exchange & Trading", "Developers & Institutions", "Access & Adoption"], links: [{ label: "Explore markets", href: "/markets" }] },
      { title: "Security and responsible operations", detail: "Keep security, privacy, risk management and appropriate eligibility controls central as products and provider relationships evolve.", categories: ["Payments & Financial Services", "Developers & Institutions", "Access & Adoption"], links: [{ label: "Security information", href: "/security" }] },
      { title: "Connected product architecture", detail: "Give customers a coherent way to move between supported financial experiences while respecting the distinct requirements of each service.", categories: ["Exchange & Trading", "Payments & Financial Services", "Digital Assets & Tokenization"] },
    ],
  },
  {
    number: "02", title: "ExaEarn Ecosystem Launch", eyebrow: "One connected experience", horizon: "Launch foundation",
    intro: "ExaEarn’s launch vision brings its planned product experiences together as an ecosystem, rather than presenting core launch features as distant promises.",
    milestones: [
      { title: "Trading and digital-asset access", detail: "Connect eligible market, spot, futures, conversion and peer-to-peer experiences with clear product status and access requirements.", categories: ["Exchange & Trading", "Access & Adoption"], links: [{ label: "Explore Spot", href: "/spot" }, { label: "Explore trading products", href: "/products" }] },
      { title: "Payments and everyday financial tools", detail: "Bring supported payment, card, bill and money-movement experiences into the same product ecosystem, subject to regional and provider availability.", categories: ["Payments & Financial Services", "Access & Adoption"], links: [{ label: "Explore ExaPay", href: "/exapay" }, { label: "Explore payments", href: "/services" }] },
      { title: "Build, learn and participate", detail: "Connect education, developer resources and eligible ecosystem opportunities so people can learn about and build with supported ExaEarn services.", categories: ["Developers & Institutions", "Digital Assets & Tokenization", "Access & Adoption"], links: [{ label: "Developer portal", href: "https://developers.exaearn.com" }, { label: "Explore ExaSkills", href: "/exaskills" }] },
    ],
  },
  {
    number: "03", title: "Adoption & Ecosystem Growth", eyebrow: "Make every connection count", horizon: "Expansion",
    intro: "Focus on making the ecosystem easier to understand and use, while growing through carefully selected customer, merchant and technology relationships.",
    milestones: [
      { title: "A more approachable customer journey", detail: "Refine onboarding, product discovery, education and accessibility using real customer feedback and observed needs.", categories: ["Access & Adoption", "Exchange & Trading", "Payments & Financial Services"] },
      { title: "Merchant and service-provider reach", detail: "Explore additional payment and commerce connections where local availability, diligence and operational readiness support them.", categories: ["Payments & Financial Services", "Access & Adoption"], links: [{ label: "Partnership opportunities", href: "/partners" }] },
      { title: "Developer-led integrations", detail: "Improve documentation and integration pathways for builders using approved interfaces, public resources and sandbox capabilities.", categories: ["Developers & Institutions", "Exchange & Trading"], links: [{ label: "Open developer resources", href: "https://developers.exaearn.com" }] },
    ],
  },
  {
    number: "04", title: "ExaToken Economy Expansion", eyebrow: "Utility with intention", horizon: "Expansion",
    intro: "Develop a transparent and responsible utility direction for ExaToken in step with eligible products, clear documentation and the necessary approvals.",
    milestones: [
      { title: "Product-aligned utility exploration", detail: "Assess how token utility could complement supported ecosystem experiences. Any future utility depends on product readiness, published terms and applicable approvals.", categories: ["Digital Assets & Tokenization", "Exchange & Trading"] },
      { title: "Clearer token information", detail: "Continue improving access to verified token information and explain changes in plain language as official materials are published.", categories: ["Digital Assets & Tokenization", "Access & Adoption"], links: [{ label: "Explore ExaToken", href: "/exatoken" }] },
      { title: "Responsible distribution pathways", detail: "Evaluate appropriate distribution and access options without implying guaranteed listings, returns, or availability in every region.", categories: ["Digital Assets & Tokenization", "Developers & Institutions"] },
    ],
  },
  {
    number: "05", title: "Global Expansion", eyebrow: "Built for more places", horizon: "Expansion",
    intro: "Expand thoughtfully by adapting to local customer needs, partner readiness and the requirements that apply in each market.",
    milestones: [
      { title: "Local access and language", detail: "Improve localized product discovery and support as complete, reviewed language experiences and regional services become available.", categories: ["Access & Adoption", "Payments & Financial Services"] },
      { title: "Regional partner ecosystem", detail: "Build relationships with qualified payment, banking, liquidity and technology providers when diligence and local requirements allow.", categories: ["Payments & Financial Services", "Developers & Institutions", "Access & Adoption"], links: [{ label: "Become a partner", href: "/partners" }] },
      { title: "Market-by-market readiness", detail: "Make product access decisions with consideration for applicable regulations, service providers, operational capacity and customer protection.", categories: ["Exchange & Trading", "Payments & Financial Services", "Access & Adoption"] },
    ],
  },
  {
    number: "06", title: "Next-Generation Financial Innovation", eyebrow: "Keep moving with purpose", horizon: "Long-term exploration",
    intro: "Explore new tools and interoperable services with a deliberate focus on usefulness, transparency, security and responsible delivery.",
    milestones: [
      { title: "Useful intelligence and automation", detail: "Explore customer-centered, appropriately governed intelligence features that help people understand their financial activity and available tools.", categories: ["AI & Emerging Technology", "Exchange & Trading"], links: [{ label: "Explore ExaAI", href: "/exaai" }] },
      { title: "Interoperable financial experiences", detail: "Research ways supported services and external systems could work together with clear permissions, reliable controls and user choice.", categories: ["Developers & Institutions", "Payments & Financial Services"] },
      { title: "Innovation shaped by evidence", detail: "Prioritize new ideas through customer needs, feasibility, risk review and transparent communication rather than speculation.", categories: ["AI & Emerging Technology", "Digital Assets & Tokenization", "Access & Adoption"] },
    ],
  },
];

export default function RoadmapPage({ siteHref, appUrl }: Props) {
  const [activeCategory, setActiveCategory] = useState<Category | "All themes">("All themes");
  const [revealed, setRevealed] = useState<string[]>([]);
  const filteredPhases = useMemo(() => phases.map((phase) => ({
    ...phase,
    milestones: activeCategory === "All themes" ? phase.milestones : phase.milestones.filter((milestone) => milestone.categories.includes(activeCategory)),
  })).filter((phase) => phase.milestones.length), [activeCategory]);

  useEffect(() => {
    const nodes = document.querySelectorAll<HTMLElement>("[data-roadmap-reveal]");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      setRevealed(Array.from(nodes, (node) => node.dataset.roadmapReveal ?? "").filter(Boolean));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      setRevealed((current) => [...new Set([...current, ...entries.filter((entry) => entry.isIntersecting).map((entry) => (entry.target as HTMLElement).dataset.roadmapReveal ?? "")])]);
    }, { threshold: 0.12, rootMargin: "0px 0px -5% 0px" });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [activeCategory]);

  return <div className="roadmap-page">
    <section className="roadmap-hero" aria-labelledby="roadmap-title">
      <div className="roadmap-hero-image" aria-hidden="true" />
      <div className="roadmap-hero-shade" aria-hidden="true" />
      <div className="roadmap-shell roadmap-hero-content">
        <span className="roadmap-overline"><i /> EXAEARN / THE ROAD AHEAD</span>
        <h1 id="roadmap-title">Building Beyond<br/><em>Boundaries.</em></h1>
        <p>Discover our journey towards a connected financial future where everyone can trade, earn, pay, build and access global opportunities.</p>
        <div className="roadmap-hero-actions">
          <a className="roadmap-button roadmap-button-gold" href="#journey">Explore Our Journey <ArrowDown size={16}/></a>
          <a className="roadmap-button roadmap-button-text" href="#ecosystem">Discover Our Ecosystem <ArrowUpRight size={16}/></a>
        </div>
        <div className="roadmap-hero-caption"><span>01 / 06</span><i/><span>AN EVOLVING FINANCIAL ECOSYSTEM</span></div>
      </div>
      <a className="roadmap-scroll-cue" href="#journey" aria-label="Scroll to our strategic roadmap"><span>SCROLL TO EXPLORE</span><ArrowDown size={14}/></a>
    </section>

    <section className="roadmap-intro roadmap-shell" id="ecosystem">
      <div className="roadmap-intro-mark"><span>EXA</span><i/><small>CONNECTED BY DESIGN</small></div>
      <div><span className="roadmap-overline roadmap-dark-overline">A broader view of what’s possible</span><h2>One ecosystem.<br/><em>Many ways forward.</em></h2></div>
      <p>ExaEarn brings together trading, payments, digital assets and tools for builders. Our roadmap shows the strategic direction behind that ecosystem—and the work of expanding it thoughtfully over time.</p>
    </section>

    <section className="roadmap-journey" id="journey" aria-labelledby="journey-title">
      <div className="roadmap-shell">
        <div className="roadmap-heading-row"><div><span className="roadmap-overline roadmap-dark-overline">A long view, built in chapters</span><h2 id="journey-title">The journey<br/><em>continues.</em></h2></div><p>Explore the strategic themes shaping the ExaEarn ecosystem. Select a focus to follow it across our journey.</p></div>
        <div className="roadmap-filters" role="group" aria-label="Filter roadmap by ecosystem category">
          {categories.map(({ label, icon: Icon }) => <button key={label} type="button" aria-pressed={activeCategory === label} className={activeCategory === label ? "is-active" : ""} onClick={() => setActiveCategory(label)}><Icon size={14}/><span>{label}</span></button>)}
        </div>
        <div className="roadmap-timeline" aria-live="polite">
          {filteredPhases.map((phase, index) => <article className={`roadmap-phase ${index % 2 ? "roadmap-phase-reverse" : ""}`} key={phase.number} data-roadmap-reveal={phase.number} data-visible={revealed.includes(phase.number)}>
            <div className="roadmap-phase-marker"><span>{phase.number}</span><i/></div>
            <div className="roadmap-phase-body">
              <div className="roadmap-phase-meta"><span>{phase.eyebrow}</span><b>{phase.horizon}</b></div>
              <h3>Phase {phase.number}<br/><em>{phase.title}</em></h3>
              <p className="roadmap-phase-intro">{phase.intro}</p>
              <div className="roadmap-milestones">
                {phase.milestones.map((milestone, milestoneIndex) => <details className="roadmap-milestone" key={milestone.title}>
                  <summary><span className="roadmap-milestone-index">{String(milestoneIndex + 1).padStart(2, "0")}</span><strong>{milestone.title}</strong><i aria-hidden="true"/></summary>
                  <div className="roadmap-milestone-detail"><p>{milestone.detail}</p>{milestone.links?.length ? <div className="roadmap-milestone-links">{milestone.links.map((link) => <a key={link.label} href={link.href.startsWith("http") ? link.href : siteHref(link.href)} target={link.href.startsWith("http") ? "_blank" : undefined} rel={link.href.startsWith("http") ? "noreferrer" : undefined}>{link.label}<ArrowUpRight size={13}/></a>)}</div> : null}</div>
                </details>)}
              </div>
            </div>
            <div className="roadmap-phase-aside"><span>0{index + 1}</span><i/><small>{phase.horizon === "Launch foundation" ? "DESIGNED TO CONNECT" : phase.horizon === "Expansion" ? "GROW WITH PURPOSE" : "EXPLORE RESPONSIBLY"}</small></div>
          </article>)}
        </div>
        <p className="roadmap-disclosure"><ShieldCheck size={15}/> Roadmap themes are strategic direction, not delivery dates or guarantees. Features, integrations and availability depend on product readiness, provider support, regional eligibility and applicable approvals.</p>
      </div>
    </section>

    <section className="roadmap-ecosystem roadmap-shell" aria-labelledby="ecosystem-links-title">
      <div className="roadmap-ecosystem-heading"><span className="roadmap-overline roadmap-dark-overline">Start with what’s here</span><h2 id="ecosystem-links-title">Explore the<br/><em>ExaEarn ecosystem.</em></h2><p>Visit product pages for current information about available experiences and access requirements.</p></div>
      <div className="roadmap-ecosystem-links">
        {[
          { title: "Markets & trading", copy: "View market information and trading experiences.", href: "/markets", icon: Layers3 },
          { title: "Payments & services", copy: "Explore supported payment and financial tools.", href: "/services", icon: ArrowRight },
          { title: "Digital assets", copy: "Learn about ExaToken and digital-asset products.", href: "/exatoken", icon: Sparkles },
          { title: "Build with ExaEarn", copy: "Find developer resources and integration guidance.", href: "https://developers.exaearn.com", icon: Network },
        ].map(({ title, copy, href, icon: Icon }) => <a key={title} href={href.startsWith("http") ? href : siteHref(href)} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer" : undefined}><span><Icon size={17}/></span><div><strong>{title}</strong><small>{copy}</small></div><ArrowUpRight size={15}/></a>)}
      </div>
    </section>

    <section className="roadmap-final roadmap-shell">
      <span className="roadmap-overline"><i/> THE FUTURE IS A SHARED PROJECT</span>
      <h2>There’s more<br/>to <em>build together.</em></h2>
      <p>Begin exploring ExaEarn, or create an account to see the experiences available to you.</p>
      <div><a className="roadmap-button roadmap-button-gold" href={appUrl("/register")}>Create an account <ArrowRight size={16}/></a><a className="roadmap-button roadmap-button-outline" href={siteHref("/partners")}>Become a partner <ArrowUpRight size={16}/></a></div>
    </section>
  </div>;
}
