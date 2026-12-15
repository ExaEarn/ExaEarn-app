import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Blocks,
  ChevronDown,
  Gem,
  Image as ImageIcon,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import "./styles/public-nft.css";

type PublicNFTProps = {
  apiBaseUrl: string;
  appUrl: (path: string) => string;
  routePath: string;
};

type Collection = {
  slug: string;
  name: string;
  chain?: string;
  contract_address?: string;
  verification_status?: string;
  royalty_percentage?: number;
  utility_type?: string;
  item_count: number;
};

type NFTAsset = {
  nft_uuid: string;
  token_id?: number;
  contract_address?: string;
  name: string;
  chain?: string;
  token_standard?: string;
  utility_type?: string;
  tier?: string;
  media_url?: string;
  metadata_url?: string;
  creator_wallet?: string;
  collection?: Collection | null;
};

type Listing = {
  listing_uuid: string;
  listing_type?: string;
  price_exa: string | number;
  settlement_asset?: string;
  expires_at?: string;
  nft: NFTAsset;
};

export default function PublicNFTPage({ apiBaseUrl, appUrl, routePath }: PublicNFTProps) {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [selected, setSelected] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [chain, setChain] = useState("");
  const [collection, setCollection] = useState("");
  const [sort, setSort] = useState("recent");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const loadCatalogue = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const params = chain ? `?chain=${encodeURIComponent(chain)}` : "";
      const [collectionResponse, listingResponse] = await Promise.all([
        fetch(`${apiBaseUrl}/api/v1/public/nft/collections${params}`, { headers: { Accept: "application/json" }, signal }),
        fetch(`${apiBaseUrl}/api/v1/public/nft/marketplace`, { headers: { Accept: "application/json" }, signal }),
      ]);
      if (!collectionResponse.ok || !listingResponse.ok) throw new Error("NFT marketplace catalogue is unavailable.");
      const collectionPayload = await collectionResponse.json();
      const listingPayload = await listingResponse.json();
      setCollections(Array.isArray(collectionPayload.data) ? collectionPayload.data : []);
      setListings(Array.isArray(listingPayload.data) ? listingPayload.data : []);
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === "AbortError") return;
      setError(loadError instanceof Error ? loadError.message : "NFT marketplace catalogue is unavailable.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [apiBaseUrl, chain]);

  useEffect(() => {
    const controller = new AbortController();
    void loadCatalogue(controller.signal);
    return () => controller.abort();
  }, [loadCatalogue]);

  useEffect(() => {
    const match = routePath.match(/^\/nft\/asset\/([^/?]+)$/);
    if (!match) {
      setSelected(null);
      return;
    }
    const uuid = decodeURIComponent(match[1]);
    const local = listings.find((listing) => listing.listing_uuid === uuid);
    if (local) {
      setSelected(local);
      return;
    }
    const controller = new AbortController();
    fetch(`${apiBaseUrl}/api/v1/public/nft/assets/${encodeURIComponent(uuid)}`, { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("NFT listing is unavailable.");
        const payload = await response.json();
        setSelected({
          listing_uuid: payload.data.listing_uuid,
          listing_type: payload.data.listing_type,
          price_exa: payload.data.price_exa,
          settlement_asset: payload.data.settlement_asset,
          expires_at: payload.data.expires_at,
          nft: payload.data.nft,
        });
      })
      .catch(() => setSelected(null));
    return () => controller.abort();
  }, [apiBaseUrl, listings, routePath]);

  const chains = useMemo(
    () => Array.from(new Set(collections.map((item) => item.chain).filter((value): value is string => Boolean(value)))).sort(),
    [collections],
  );
  const collectionNames = useMemo(
    () => Array.from(new Set([
      ...collections.map((item) => item.name),
      ...listings.map((item) => item.nft.collection?.name).filter((value): value is string => Boolean(value)),
    ])).sort(),
    [collections, listings],
  );
  const filteredListings = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = listings.filter((listing) => {
      const nft = listing.nft;
      return (!term || `${nft.name} ${nft.collection?.name || ""} ${nft.utility_type || ""}`.toLowerCase().includes(term))
        && (!chain || nft.chain === chain)
        && (!collection || nft.collection?.name === collection);
    });
    return [...rows].sort((left, right) => {
      if (sort === "low") return Number(left.price_exa) - Number(right.price_exa);
      if (sort === "high") return Number(right.price_exa) - Number(left.price_exa);
      return 0;
    });
  }, [chain, collection, listings, search, sort]);

  function openAsset(listing: Listing) {
    window.history.pushState({}, "", `/nft/asset/${listing.listing_uuid}`);
    setSelected(listing);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function closeAsset() {
    window.history.pushState({}, "", "/nft");
    setSelected(null);
  }

  const dashboardUrl = appUrl("/nft");
  const faqs = [
    ["What is the ExaEarn NFT Marketplace?", "It is ExaEarn's financial NFT and utility NFT infrastructure, including approved collections, listings, auctions and on-chain finality controls."],
    ["Are NFTs publicly purchasable?", "Only confirmed, approved and actively listed NFTs are displayed. Buying requires authentication and account eligibility."],
    ["Which blockchain is supported?", "The configured default NFT chain is Base unless an approved collection or NFT explicitly specifies another chain."],
    ["Are there marketplace fees?", "The backend configures a marketplace fee and creator royalty policy. Final charges are calculated during authenticated purchase."],
  ];

  if (selected) {
    const nft = selected.nft;
    const authParams = new URLSearchParams({ returnTo: "/nft", asset: selected.listing_uuid, mode: "nft" });
    const authUrl = appUrl(`/login?${authParams.toString()}`);
    return (
      <div className="nft-public">
        <section className="nft-detail">
          <div className="nft-container">
            <button type="button" className="nft-back" onClick={closeAsset}><X size={15} /> Back to marketplace</button>
            <div className="nft-detail-grid">
              <div className="nft-art-panel">{nft.media_url ? <img src={nft.media_url} alt={nft.name} /> : <div><Gem size={42} /><span>Approved artwork not published</span></div>}</div>
              <aside className="nft-purchase-card">
                <div className="nft-eyebrow">{nft.collection?.name || "ExaEarn NFT"}</div>
                <h1>{nft.name}</h1>
                <div className="nft-detail-meta"><span>Chain: {nft.chain || "Not published"}</span><span>Standard: {nft.token_standard || "Not published"}</span><span>Listing: {selected.listing_type || "fixed_price"}</span></div>
                <div className="nft-price"><span>Current listed price</span><strong>{Number(selected.price_exa).toLocaleString("en-US", { maximumFractionDigits: 8 })} {selected.settlement_asset || "EXA"}</strong></div>
                <div className="nft-detail-row"><span>Collection</span><strong>{nft.collection?.name || "Not published"}</strong></div>
                <div className="nft-detail-row"><span>Token ID</span><strong>{nft.token_id ?? "Not published"}</strong></div>
                <div className="nft-detail-row"><span>Contract</span><strong>{nft.contract_address || nft.collection?.contract_address || "Not published"}</strong></div>
                <div className="nft-detail-row"><span>Creator royalty</span><strong>{nft.collection?.royalty_percentage ? `${(nft.collection.royalty_percentage / 100).toFixed(2)}%` : "Not published"}</strong></div>
                <div className="nft-detail-row"><span>Listing expiry</span><strong>{selected.expires_at ? new Date(selected.expires_at).toLocaleString() : "No expiry published"}</strong></div>
                <a className="nft-button nft-button--gold" href={authUrl}>Buy Now <ArrowRight size={16} /></a>
                <p>Purchasing requires sign-in and explicit confirmation. No transaction is created publicly.</p>
              </aside>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="nft-public">
      <nav className="nft-product-nav" aria-label="NFT Marketplace navigation">
        <div className="nft-container nft-product-nav__inner">
          <a className="is-active" href="#overview">Overview</a>
          <a href="#marketplace">Explore NFTs</a>
          <a href="#collections">Collections</a>
          <a href="#marketplace">Rankings</a>
          <a href="#activity">Activity</a>
          <a href="#drop">Drops</a>
          <a href={dashboardUrl}>Create NFT</a>
          <a href="#faqs">FAQs</a>
        </div>
      </nav>

      <section className="nft-hero" id="overview">
        <div className="nft-container nft-hero-grid">
          <div>
            <div className="nft-eyebrow"><span /> EXAEARN NFT MARKETPLACE</div>
            <h1>Discover. Collect. <em>Create. Own.</em></h1>
            <p>Explore approved digital assets and utility NFTs through ExaEarn's moderated marketplace infrastructure.</p>
            <div className="nft-hero-actions"><a className="nft-button nft-button--gold" href="#marketplace">Explore NFTs <ArrowRight size={16} /></a><a className="nft-button nft-button--outline" href={dashboardUrl}>Create NFT</a></div>
            <label className="nft-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search NFTs, collections and creators" /></label>
          </div>
          <div className="nft-showcase" role="img" aria-label="Illustrative ExaEarn NFT marketplace preview">
            <div className="nft-feature-art"><Gem size={54} /><span>Approved artwork preview</span></div>
            <div className="nft-stack nft-stack--one"><ImageIcon size={20} /><span>Collection</span></div>
            <div className="nft-stack nft-stack--two"><Blocks size={20} /><span>Utility NFT</span></div>
            <small>Illustrative interface — no invented ownership or price</small>
          </div>
        </div>
      </section>

      <section className="nft-stats">
        <div className="nft-container nft-stats-grid">
          <div><span>Listed NFTs</span><strong>{loading ? "Checking…" : listings.length}</strong></div>
          <div><span>Active Collections</span><strong>{loading ? "Checking…" : collections.length}</strong></div>
          <div><span>Verified Creators</span><strong>Unavailable</strong></div>
          <div><span>Marketplace Volume</span><strong>Unavailable</strong></div>
          <div><span>Configured Default Chain</span><strong>{chains[0] || "Base"}</strong></div>
        </div>
      </section>

      <section className="nft-section" id="collections">
        <div className="nft-container">
          <div className="nft-section-heading"><div><span>FEATURED COLLECTIONS</span><h2>Discover Featured Collections</h2><p>Collections appear only when the backend marks them active and published.</p></div></div>
          {loading ? <div className="nft-empty">Checking collections…</div> : collections.length ? (
            <div className="nft-collection-grid">{collections.map((item) => (
              <article key={item.slug}>
                <div className="nft-collection-banner"><Gem size={28} /></div>
                <div className="nft-collection-body"><span className="nft-collection-avatar"><BadgeCheck size={18} /></span><h3>{item.name}</h3><p>{item.chain || "Chain not published"} · {item.utility_type || "Utility NFT"}</p><div><strong>{item.item_count}</strong><span>approved items</span></div>{item.verification_status && <small><ShieldCheck size={12} /> {item.verification_status}</small>}</div>
              </article>
            ))}</div>
          ) : <div className="nft-empty">No active NFT collections are published.</div>}
        </div>
      </section>

      <section className="nft-section nft-marketplace" id="marketplace">
        <div className="nft-container">
          <div className="nft-section-heading"><div><span>MARKETPLACE</span><h2>Explore NFTs</h2><p>Only confirmed, approved and actively listed assets are displayed.</p></div><button type="button" className="nft-refresh" onClick={() => void loadCatalogue()}>Refresh</button></div>
          {error && <div className="nft-error" role="alert">{error}</div>}
          <div className="nft-toolbar">
            <label><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search NFTs" /></label>
            <label><span>Blockchain</span><select value={chain} onChange={(event) => setChain(event.target.value)}><option value="">All configured chains</option>{chains.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
            <label><span>Collection</span><select value={collection} onChange={(event) => setCollection(event.target.value)}><option value="">All collections</option>{collectionNames.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
            <label><span>Sort</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Recently Added</option><option value="low">Price: Low to High</option><option value="high">Price: High to Low</option></select></label>
          </div>
          {loading ? <div className="nft-empty">Checking listings…</div> : filteredListings.length ? (
            <div className="nft-assets-grid">{filteredListings.map((listing) => (
              <article key={listing.listing_uuid}>
                <button type="button" className="nft-artwork" onClick={() => openAsset(listing)}>{listing.nft.media_url ? <img src={listing.nft.media_url} alt={listing.nft.name} loading="lazy" /> : <><Gem size={28} /><span>{listing.nft.collection?.name || "ExaEarn NFT"}</span></>}</button>
                <div className="nft-card-body"><small>{listing.nft.collection?.name || "Collection not published"}</small><h3>{listing.nft.name}</h3><p>{listing.nft.chain || "Chain not published"} · {listing.listing_type || "fixed_price"}</p><div className="nft-card-price"><span>Price</span><strong>{Number(listing.price_exa).toLocaleString("en-US", { maximumFractionDigits: 8 })} {listing.settlement_asset || "EXA"}</strong></div><button type="button" onClick={() => openAsset(listing)}>View NFT <ArrowRight size={13} /></button></div>
              </article>
            ))}</div>
          ) : <div className="nft-empty">No confirmed public NFT listings are available.</div>}
        </div>
      </section>

      <section className="nft-section" id="activity"><div className="nft-container nft-info-grid"><div><div className="nft-section-heading"><div><span>MARKETPLACE ACTIVITY</span><h2>Clear Status. Verified Finality.</h2><p>Marketplace prices, ownership and chain status remain subject to approved backend and blockchain confirmation.</p></div></div></div><div className="nft-safety-list">{["No fabricated floor prices","No account ownership previews","External chain finality required","Listings require moderation and confirmation"].map((item) => <span key={item}><ShieldCheck size={15} /> {item}</span>)}</div></div></section>

      <section className="nft-section" id="drop"><div className="nft-container"><div className="nft-section-heading"><div><span>DROPS</span><h2>Approved NFT Drops</h2><p>No unverified launch or presale is published.</p></div></div><div className="nft-empty">No public NFT drops are currently published.</div></div></section>

      <section className="nft-section nft-faq" id="faqs"><div className="nft-container nft-faq-grid"><div className="nft-section-heading"><div><span>FAQ</span><h2>Frequently Asked Questions</h2></div></div><div className="nft-faq-list">{faqs.map(([question,answer], index) => <article className={openFaq === index ? "is-open" : ""} key={question}><button type="button" aria-expanded={openFaq === index} onClick={() => setOpenFaq(openFaq === index ? null : index)}><span>{question}</span>{openFaq === index ? <X size={15} /> : <ChevronDown size={15} />}</button>{openFaq === index && <p>{answer}</p>}</article>)}</div></div></section>

      <section className="nft-final"><div className="nft-container nft-final-inner"><div><span>EXAEARN NFT MARKETPLACE</span><h2>Create and Collect with Transparent Status</h2><p>Explore approved utility NFTs and authenticate before minting, offering or purchasing.</p></div><div><a className="nft-button nft-button--gold" href="#marketplace">Explore NFTs <ArrowRight size={16} /></a><a className="nft-button nft-button--outline" href={dashboardUrl}>Create NFT</a></div></div></section>
    </div>
  );
}
