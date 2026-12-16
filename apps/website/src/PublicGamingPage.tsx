import { useState } from "react";
import {
  ArrowRight,
  Blocks,
  ChevronDown,
  Gamepad2,
  Gift,
  ShieldCheck,
  Trophy,
  Users,
  Wallet,
  X,
} from "lucide-react";
import "./styles/public-gaming.css";

type PublicGamingProps = {
  appUrl: (path: string) => string;
  siteHref: (path: string) => string;
};

export default function PublicGamingPage({ appUrl, siteHref }: PublicGamingProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const gamingUrl = appUrl("/games");
  const nftUrl = appUrl("/nft");
  const rewardsUrl = appUrl("/rewards");

  const faqs = [
    ["What is ExaEarn Web3 Gaming?", "ExaEarn is a connected ecosystem for gaming and digital assets. Public game discovery is not currently connected to a published game catalogue."],
    ["What games are available?", "No third-party or ExaEarn game is published in the public catalogue yet."],
    ["Do I need cryptocurrency to play?", "No public game access requirement is advertised. External games may have their own access and wallet requirements."],
    ["Can I play games for free?", "Free-to-play availability must be confirmed by an approved game publisher and is not assumed here."],
    ["Are gaming rewards guaranteed?", "No. Rewards require verified backend eligibility and are not guaranteed income."],
    ["Can I trade gaming assets?", "Trading availability depends on the specific asset, NFT listing and game restrictions."],
  ];

  return (
    <div className="gaming-public">
      <nav className="gaming-product-nav" aria-label="Web3 Gaming navigation">
        <div className="gaming-container gaming-product-nav__inner">
          <a className="is-active" href="#overview">Overview</a>
          <a href="#games">Discover Games</a>
          <a href="#categories">Categories</a>
          <a href="#rewards">Gaming Rewards</a>
          <a href="#assets">Gaming Assets</a>
          <a href="#developers">Developers</a>
          <a href="#faqs">FAQs</a>
        </div>
      </nav>

      <section className="gaming-hero" id="overview">
        <div className="gaming-container gaming-hero-grid">
          <div>
            <div className="gaming-eyebrow"><span /> EXAEARN WEB3 GAMING</div>
            <h1>Play Beyond Boundaries. <em>Own Your Gaming Experience.</em></h1>
            <p>Discover blockchain-powered games, explore digital gaming assets and participate in connected gaming experiences through the ExaEarn ecosystem.</p>
            <div className="gaming-hero-actions">
              <a className="gaming-button gaming-button--gold" href="#games">Explore Games <ArrowRight size={16} /></a>
              <a className="gaming-button gaming-button--outline" href="#developers">Become a Gaming Partner</a>
            </div>
            <label className="gaming-search"><Gamepad2 size={16} /><input disabled placeholder="Game catalogue is not connected" /></label>
          </div>
          <div className="gaming-hero-visual" role="img" aria-label="Illustrative Web3 gaming interface preview">
            <div className="gaming-world"><div className="gaming-world__core"><Gamepad2 size={48} /></div><span>ILLUSTRATIVE</span></div>
            <div className="gaming-art-card gaming-art-card--one"><Blocks size={18} /><span>Digital Assets</span></div>
            <div className="gaming-art-card gaming-art-card--two"><Trophy size={18} /><span>Achievements</span></div>
          </div>
        </div>
      </section>

      <section className="gaming-stats">
        <div className="gaming-container gaming-stats-grid">
          <div><span>Available Games</span><strong>Not published</strong></div>
          <div><span>Active Players</span><strong>Unavailable</strong></div>
          <div><span>Supported Networks</span><strong>Not published</strong></div>
          <div><span>Gaming Assets</span><strong>Via NFT Marketplace</strong></div>
          <div><span>Gaming Rewards</span><strong>Not verified</strong></div>
        </div>
      </section>

      <section className="gaming-section" id="games">
        <div className="gaming-container">
          <div className="gaming-section-heading"><div><span>GAME DISCOVERY</span><h2>Discover Your Next Adventure</h2><p>No published game catalogue is connected. Third-party games and chance-based experiences are not promoted here.</p></div></div>
          <div className="gaming-empty"><Gamepad2 size={22} /><strong>No approved games are available</strong><p>Game titles, ratings, platforms and player activity will appear only after the public catalogue is enabled.</p></div>
        </div>
      </section>

      <section className="gaming-section" id="categories">
        <div className="gaming-container">
          <div className="gaming-section-heading"><div><span>CATEGORIES</span><h2>Explore Gaming Categories</h2><p>Categories remain unpublished until the authoritative game catalogue identifies supported titles.</p></div></div>
          <div className="gaming-category-grid">
            {["Action & Adventure","Role-Playing","Strategy","Racing","Sports","Simulation","Casual","Multiplayer","Collectible Games","Virtual Worlds"].map((category) => (
              <article key={category}><span><Gamepad2 size={20} /></span><strong>{category}</strong><small>Catalogue unavailable</small></article>
            ))}
          </div>
        </div>
      </section>

      <section className="gaming-section gaming-rewards" id="rewards">
        <div className="gaming-container gaming-rewards-grid">
          <div><div className="gaming-section-heading"><div><span>GAMING REWARDS</span><h2>Discover More Through Gaming</h2><p>Gaming rewards must be verified and configured by ExaEarn. No guaranteed rewards or earnings are displayed.</p></div></div></div>
          <div className="gaming-reward-card"><Gift size={22} /><h3>Approved reward campaigns</h3><p>Campaign eligibility, reward type and actual amounts will come from the reward service.</p><a href={rewardsUrl}>Explore Verified Rewards <ArrowRight size={14} /></a></div>
        </div>
      </section>

      <section className="gaming-section" id="assets">
        <div className="gaming-container gaming-assets-grid">
          <div><div className="gaming-section-heading"><div><span>DIGITAL GAMING ASSETS</span><h2>Explore Your Digital Gaming Assets</h2><p>Supported gaming assets are not assumed. Browse only confirmed NFT listings and approved utility records.</p></div></div></div>
          <div className="gaming-assets-card"><Blocks size={22} /><h3>No public gaming asset catalogue</h3><p>Explore verified NFT collections and active listings through the NFT Marketplace.</p><a href={nftUrl}>Open NFT Marketplace <ArrowRight size={14} /></a></div>
        </div>
      </section>

      <section className="gaming-section" id="developers">
        <div className="gaming-container gaming-developer-grid">
          <div><div className="gaming-section-heading"><div><span>GAME DEVELOPERS</span><h2>Build the Next Generation of Gaming With ExaEarn</h2><p>Developer and studio partnerships require moderation, technical review and approval.</p></div></div><a className="gaming-button gaming-button--gold" href={siteHref("/developers")}>Become a Gaming Partner <ArrowRight size={16} /></a></div>
          <div className="gaming-developer-preview"><span>Partner submission</span><strong>Authenticated review required</strong><p>Game name, studio, category, platforms, networks and security documentation must be submitted through the approved application workflow.</p></div>
        </div>
      </section>

      <section className="gaming-section gaming-dashboard">
        <div className="gaming-container gaming-dashboard-grid">
          <div className="gaming-dashboard-preview"><div className="gaming-dashboard-preview__head"><span>EXAEARN · GAMING</span><small>DEMONSTRATION</small></div><div className="gaming-dashboard-metrics"><div><span>Recently Played</span><strong>—</strong></div><div><span>Achievements</span><strong>—</strong></div><div><span>Gaming Assets</span><strong>—</strong></div></div><div className="gaming-dashboard-line"><Gamepad2 size={28} /><span>No private gaming records are shown</span></div></div>
          <div><div className="gaming-section-heading"><div><span>GAMING DASHBOARD</span><h2>Your Games. Your Assets. Your Achievements.</h2><p>Personal gaming profiles, rewards and assets are available only inside authenticated ExaEarn experiences.</p></div></div><ul><li><ShieldCheck size={15} /> Secure account access</li><li><ShieldCheck size={15} /> Asset and reward verification</li><li><ShieldCheck size={15} /> Responsible participation controls</li></ul><a className="gaming-button gaming-button--gold" href={gamingUrl}>Access My Gaming Dashboard <ArrowRight size={16} /></a></div>
        </div>
      </section>

      <section className="gaming-section gaming-responsible">
        <div className="gaming-container gaming-responsible-grid">
          <div><span>RESPONSIBLE PARTICIPATION</span><h2>Designed for Responsible Gaming</h2><p>External games have independent terms and privacy policies. Digital assets may lose value and blockchain transactions may be irreversible.</p></div>
          <div>{["Secure authentication","Approved integrations","Asset moderation","Transaction authorization","Age and jurisdiction controls","Gaming support channels"].map((item) => <span key={item}><ShieldCheck size={15} /> {item}</span>)}</div>
        </div>
      </section>

      <section className="gaming-section" id="faqs">
        <div className="gaming-container gaming-faq-grid">
          <div className="gaming-section-heading"><div><span>FAQ</span><h2>Frequently Asked Questions</h2></div></div>
          <div className="gaming-faq-list">
            {faqs.map(([question, answer], index) => (
              <article className={openFaq === index ? "is-open" : ""} key={question}>
                <button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}><span>{question}</span>{openFaq === index ? <X size={15} /> : <ChevronDown size={15} />}</button>
                {openFaq === index && <p>{answer}</p>}
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="gaming-final">
        <div className="gaming-container gaming-final-inner"><div><span>THE FUTURE OF GAMING IS CONNECTED</span><h2>The Future of Gaming Is Connected.</h2><p>Discover a new generation of gaming experiences, digital collectibles and connected blockchain opportunities through ExaEarn.</p></div><div><a className="gaming-button gaming-button--gold" href="#games">Explore Games <ArrowRight size={16} /></a><a className="gaming-button gaming-button--outline" href="#developers">Become a Gaming Partner</a></div></div>
      </section>
    </div>
  );
}
