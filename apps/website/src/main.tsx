import React, { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { I18nextProvider, useTranslation } from "react-i18next";
import {
  ArrowDown, ArrowDownUp, ArrowRight, ArrowUp, BarChart3, Bot, Building2, Check, ChevronDown, CircleDollarSign,
  Coins, Code2, CreditCard, Globe2, GraduationCap, Landmark, Leaf, LockKeyhole, Rocket,
  Gem, Handshake, House, Menu, Play, Search, ShieldCheck, Sparkles, Store,
  TrendingUp, Users, Wallet, X, Zap, ArrowDownLeft, ArrowUpRight, RefreshCw, Send, Star, Gift,
  Smartphone,
} from "lucide-react";
import { getLanguageByCode, LANGUAGE_STORAGE_KEY, LEGACY_LANGUAGE_REGION_STORAGE_KEY } from "@exaearn/config";
import logo from "./assets/exaearn-logo.png";
import siteMetadata from "./siteMetadata.json";
import playStoreBadge from "./assets/playstore.jpeg";
import appStoreBadge from "./assets/appstore.jpeg";
import instagramIcon from "./assets/instagram.jpeg";
import telegramIcon from "./assets/telegram.jpeg";
import twitterIcon from "./assets/twitter.jpeg";
import facebookIcon from "./assets/facebook.jpeg";
import UniversalHome from "../../web/src/features/home/UniversalHome.jsx";
import PublicConvertPage from "./PublicConvertPage";
import PublicEarnPage from "./PublicEarnPage";
import PublicExaAiPage from "./PublicExaAiPage";
import PublicExaCardPage from "./PublicExaCardPage";
import PublicExaPayPage from "./PublicExaPayPage";
import PublicRewardsPage from "./PublicRewardsPage";
import PublicGiftCardsPage from "./PublicGiftCardsPage";
import PublicCopyTradingPage from "./PublicCopyTradingPage";
import PublicP2PPage from "./PublicP2PPage";
import PublicBillPaymentsPage from "./PublicBillPaymentsPage";
import PublicAffiliatePage from "./PublicAffiliatePage";
import PublicExaTokenPage from "./PublicExaTokenPage";
import PublicExaSkillsPage from "./PublicExaSkillsPage";
import PublicAgriculturePage from "./PublicAgriculturePage";
import PublicCrowdfundingPage from "./PublicCrowdfundingPage";
import PublicNFTPage from "./PublicNFTPage";
import PublicGamingPage from "./PublicGamingPage";
import PublicBuyCryptoPage from "./PublicBuyCryptoPage";
import AboutPage from "./AboutPage";
import CareersPage from "./CareersPage";
import PartnershipsPage from "./PartnershipsPage";
import RoadmapPage from "./RoadmapPage";
import LegalCentrePage from "./LegalCentrePage";
import FeesPricingPage from "./FeesPricingPage";
import SecurityCentrePage from "./SecurityCentrePage";
import StatusPage from "./StatusPage";
import { SiteHelpCenter, SiteSupportWidget } from "./SupportExperience";
import LanguageSelector from "./components/LanguageSelector";
import { completeLanguages, getIntlLocale, initializeI18n, i18n, localizedPath, localeFromPath, normalizeLanguage, routeFromPath, tx } from "./i18n";
import { DownloadPage } from "./DownloadPage";
import "./styles/index.css";

type Status = "LIVE" | "BETA" | "IN DEVELOPMENT" | "COMING SOON";
type Ticker = {
  symbol: string;
  pair?: string;
  base?: string;
  quote?: string;
  last?: number | string | null;
  last_price?: number | string | null;
  last_trade_price?: number | string | null;
  reference_price?: number | string | null;
  price_change_percent?: number | string | null;
  change24h?: number | string | null;
  change_24h?: number | string | null;
  quote_volume_24h?: number | string | null;
  volume?: number | string | null;
  quoteVolume?: number | string | null;
  timestamp?: string;
  source?: string;
  can_trade?: boolean;
};
type MarketStreamEvent = {
  pair?: string;
  type?: string;
  data?: { pair?: string; price?: number | string | null; timestamp?: string };
};
type MarketState = { loading: boolean; error: boolean; stale: boolean; tickers: Ticker[]; updatedAt?: number; refresh?: () => void };
type Product = {
  title: string;
  copy: string;
  href: string;
  status: Status;
  icon: ComponentType<{ size?: number; "aria-hidden"?: boolean }>;
};

function isLoopbackUrl(value: string) {
  try {
    const host = new URL(value).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

function resolveWebAppBaseUrl() {
  const configured = String(import.meta.env.VITE_WEB_APP_URL || "").trim();
  if (configured && (import.meta.env.DEV || !isLoopbackUrl(configured))) return configured.replace(/\/+$/, "");
  return import.meta.env.DEV ? "http://127.0.0.1:5173" : "https://app.exaearn.com";
}

const WEB_APP = resolveWebAppBaseUrl();
const SITE_ORIGIN = siteMetadata.origin;
const configuredApiUrl = String(import.meta.env.VITE_API_URL || "").trim();
const API_BASE = (configuredApiUrl && (import.meta.env.DEV || !isLoopbackUrl(configuredApiUrl))
  ? configuredApiUrl
  : import.meta.env.PROD
    ? "https://api.exaearn.com"
    : ""
).replace(/\/+$/, "");
const DEVELOPERS = String(import.meta.env.VITE_DEVELOPER_PORTAL_URL || "https://developers.exaearn.com").trim();
const LISTING = String(import.meta.env.VITE_LISTING_PORTAL_URL || "https://listing.exaearn.com").trim();
const LAUNCHPAD_URL = "https://launchpad.exaearn.com";
const ANDROID_STORE = resolveStoreUrl(import.meta.env.VITE_ANDROID_STORE_URL, "play.google.com");
const IOS_STORE = resolveStoreUrl(import.meta.env.VITE_IOS_STORE_URL, "apps.apple.com");
const MARKET_STREAM_ENABLED = String(import.meta.env.VITE_ENABLE_LARAVEL_SSE || "").toLowerCase() === "true";
const appUrl = (path: string) => `${WEB_APP}${path.startsWith("/") ? path : `/${path}`}`;
const apiUrl = (path: string) => `${API_BASE}${path}`;
const DASHBOARD_PREFERENCES_KEY = "exaearn_dashboard_preferences";
const AUTH_TOKEN_KEY = "exaearn_auth_token";
const DEFAULT_QUICK_ACCESS = ["exapay", "exacard", "p2p", "rewards"];

function siteHref(path: string) {
  if (!path.startsWith("/") || path.startsWith("//") || path === "/app" || path.startsWith("/app/")) return path;
  const locale = normalizeLanguage(i18n.resolvedLanguage) || "en";
  return localizedPath(locale, path);
}

const legalRouteSlugs: Record<string, string> = {
  "/legal": "overview", "/terms": "terms", "/privacy": "privacy", "/risk": "risk-disclosure",
  "/risk-disclosure": "risk-disclosure", "/trading-rules": "trading-rules", "/acceptable-use": "acceptable-use",
  "/legal/aml-kyc": "aml-kyc", "/legal/fees": "fees", "/legal/custody": "custody",
  "/legal/withdrawals": "withdrawals", "/legal/p2p-disputes": "p2p-disputes", "/legal/exapay": "exapay",
  "/legal/exacard": "exacard", "/legal/token-creation": "token-creation", "/legal/rewards": "rewards",
  "/legal/ai-tools": "ai-tools", "/legal/third-party-providers": "third-party-providers", "/legal/complaints": "complaints",
};

function resolveStoreUrl(value: string | undefined, expectedHost: string): string | undefined {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "https:" && url.hostname === expectedHost ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function resolveSocialUrl(value: string | undefined, expectedHosts: string[]): string | undefined {
  try {
    const url = new URL(String(value || "").trim());
    return url.protocol === "https:" && expectedHosts.includes(url.hostname.toLowerCase()) ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

const socialProfiles = [
  { name: "Instagram", image: instagramIcon, href: resolveSocialUrl(import.meta.env.VITE_INSTAGRAM_URL, ["instagram.com", "www.instagram.com"]) },
  { name: "Telegram", image: telegramIcon, href: "https://t.me/ExaEarn" },
  { name: "X", image: twitterIcon, href: resolveSocialUrl(import.meta.env.VITE_TWITTER_URL, ["x.com", "www.x.com", "twitter.com", "www.twitter.com"]) },
  { name: "Facebook", image: facebookIcon, href: resolveSocialUrl(import.meta.env.VITE_FACEBOOK_URL, ["facebook.com", "www.facebook.com"]) },
];

const statusMap: Record<string, Status> = {
  markets: "LIVE", spot: "LIVE", futures: "LIVE", convert: "LIVE", p2p: "LIVE",
  wallet: "LIVE", earn: "BETA", staking: "BETA", exaai: "BETA", exapay: "BETA",
  fiat: "BETA", exacard: "BETA", copy: "BETA", mobile: "IN DEVELOPMENT",
  institutional: "BETA", developers: "LIVE", exatoken: "IN DEVELOPMENT",
  exaskills: "BETA", nft: "BETA", agriculture: "BETA", crowdfunding: "BETA",
  giftcards: "BETA", reserves: "IN DEVELOPMENT",
  exalaunch: "IN DEVELOPMENT",
};

const tradeProducts: Product[] = [
  { title: "Spot", copy: "Trade supported digital assets through ExaEarn markets.", href: "/spot", status: statusMap.spot, icon: BarChart3 },
  { title: "Futures", copy: "Access perpetual markets with advanced order and risk controls.", href: "/futures", status: statusMap.futures, icon: TrendingUp },
  { title: "Convert", copy: "Exchange supported assets through a clear quote-based flow.", href: "/convert", status: statusMap.convert, icon: CircleDollarSign },
  { title: "P2P", copy: "Buy and sell crypto using supported peer-to-peer payment methods.", href: "/p2p", status: statusMap.p2p, icon: Users },
];

const exploreProducts: Product[] = [
  { title: "ExaLaunch", copy: "Explore verified token information and sandbox-only project workflows; fundraising and subscriptions are disabled.", href: LAUNCHPAD_URL, status: statusMap.exalaunch, icon: Rocket },
  { title: "ExaSkills", copy: "Learn, teach and participate in digital education.", href: "/exaskills", status: statusMap.exaskills, icon: GraduationCap },
  { title: "NFT Marketplace", copy: "Explore digital ownership and marketplace experiences.", href: "/nft", status: statusMap.nft, icon: Sparkles },
  { title: "Agriculture", copy: "Discover verified, eligible real-economy opportunities.", href: "/agriculture", status: statusMap.agriculture, icon: Leaf },
  { title: "Crowdfunding", copy: "Discover eligible community and innovation campaigns.", href: "/crowdfunding", status: statusMap.crowdfunding, icon: Users },
  { title: "Gift Cards", copy: "Connect digital assets with supported digital commerce.", href: "/gift-cards", status: statusMap.giftcards, icon: Store },
  { title: "ExaToken", copy: "Explore the utility layer for supported ExaEarn experiences.", href: "/exatoken", status: statusMap.exatoken, icon: Coins },
];

type CatalogService = {
  id: string;
  title: string;
  copy: string;
  href: string;
  icon: Product["icon"];
  category: string;
  keywords: string[];
  available: boolean;
  reasonCode: string | null;
  isQuickAccessEligible: boolean;
};

type ServiceCatalogPayload = {
  services: Array<Record<string, unknown>>;
  categories: Array<{ id: string; name: string }>;
  quick_access_defaults?: string[];
  quick_access_max_items?: number;
  quick_access?: { services?: string[]; max_items?: number };
};

const serviceIcons: Record<string, CatalogService["icon"]> = {
  affiliate: Users,
  agritech: Leaf,
  crowdfunding: Users,
  "developer-api": Code2,
  exacard: CreditCard,
  exapay: Zap,
  exaskills: GraduationCap,
  exatoken: Coins,
  fiat: Landmark,
  "gift-cards": Gift,
  institutional: Building2,
  nft: Sparkles,
  p2p: Users,
  rewards: Gift,
  wallet: Wallet,
}

function servicesFromCatalog(catalog: ServiceCatalogPayload): CatalogService[] {
  const categories = new Map(catalog.categories.map(category => [category.id, category.name]));
  return catalog.services.flatMap(row => {
    const id = typeof row.id === "string" ? row.id : "";
    const route = typeof row.route === "string" ? row.route : "";
    if (!id || !route.startsWith("/") || route.startsWith("//")) return [];
    const routeTarget = row.route_target === "app" ? appUrl(route) : route;
    const href = id === "listing" ? LISTING : id === "developer-api" ? DEVELOPERS : routeTarget;
    return [{
      id,
      title: typeof row.name === "string" ? row.name : id,
      copy: typeof row.short_description === "string" ? row.short_description : "",
      href,
      icon: serviceIcons[String(row.icon_key)] || Store,
      category: categories.get(String(row.category)) || String(row.category || "Services"),
      keywords: [
        ...(Array.isArray(row.keywords) ? row.keywords.filter((item): item is string => typeof item === "string") : []),
        ...(Array.isArray(row.aliases) ? row.aliases.filter((item): item is string => typeof item === "string") : []),
      ],
      available: row.available === true,
      reasonCode: typeof row.reason_code === "string" ? row.reason_code : null,
      isQuickAccessEligible: row.is_quick_access_eligible === true,
    }];
  });
}

function readDashboardPreferences() {
  try {
    const raw = localStorage.getItem(DASHBOARD_PREFERENCES_KEY);
    return raw ? JSON.parse(raw) as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function normalizeQuickAccess(value: unknown, services: CatalogService[], fallback: string[] = DEFAULT_QUICK_ACCESS) {
  const requested = Array.isArray(value) ? value : fallback;
  return [...new Set(requested.filter((id): id is string =>
    typeof id === "string" && services.some(service => service.id === id && service.available && service.isQuickAccessEligible),
  ))].slice(0, 4);
}

const productPages: Record<string, { eyebrow: string; title: string; copy: string; status: Status; action: string; href: string; points: string[] }> = {
  "/buy-crypto": { eyebrow: "BUY CRYPTO", title: "A clear path into digital assets.", copy: "Use supported fiat and payment routes to purchase eligible digital assets through your ExaEarn account.", status: "BETA", action: "Open Buy Crypto", href: appUrl("/buy-crypto"), points: ["Supported payment methods", "Server-calculated fees", "Account verification controls"] },
  "/spot": { eyebrow: "SPOT MARKETS · EXAEARN", title: "A clearer way to trade spot.", copy: "Buy and sell supported digital assets in ExaEarn Spot markets. Follow live market data, review your order and applicable fees, then manage activity from your account.", status: "LIVE", action: "Open Spot Trading", href: appUrl("/trade/spot"), points: ["Market data from ExaEarn's public market feed", "Market and limit order options", "Order and account controls"] },
  "/futures": { eyebrow: "FUTURES", title: "Advanced markets with risk controls.", copy: "Use perpetual markets, margin controls and supported conditional orders.", status: "LIVE", action: "Open Futures Trading", href: appUrl("/trade/futures"), points: ["Mark and index pricing", "Position risk controls", "Reduce-only exits"] },
  "/convert": { eyebrow: "CONVERT", title: "Swap assets without the order book.", copy: "Review a time-bound quote, fees and expected amount before confirming.", status: "LIVE", action: "Open Convert", href: appUrl("/convert"), points: ["Quote expiry", "Internal liquidity first", "Idempotent settlement"] },
  "/p2p": { eyebrow: "P2P", title: "Crypto and local payments, connected.", copy: "Use supported payment methods with escrow, order controls and dispute workflows.", status: "LIVE", action: "Open P2P Markets", href: appUrl("/p2p"), points: ["Escrow protection", "Merchant profiles", "Payment evidence controls"] },
  "/exaai": { eyebrow: "EXAAI", title: "Trade with more context.", copy: "Market analysis, risk intelligence, strategy assistance and automation under server-side governance.", status: "BETA", action: "Explore ExaAI", href: appUrl("/exaai"), points: ["Market analysis", "Risk signals", "Portfolio insight"] },
  "/earn": { eyebrow: "EARN", title: "Put eligible assets to work.", copy: "Access supported Earn, staking and reward opportunities without fabricated yield claims.", status: "BETA", action: "Explore Earn", href: appUrl("/earn"), points: ["Supported products", "Clear terms", "Provider-aware availability"] },
  "/staking": { eyebrow: "STAKING", title: "Provider-backed staking, when available.", copy: "Review supported assets, product state and verified reward allocations.", status: "BETA", action: "View Staking", href: appUrl("/staking"), points: ["Asset eligibility", "Unstaking lifecycle", "Verified rewards"] },
  "/wallet": { eyebrow: "WALLET", title: "Manage supported assets securely.", copy: "Hold, receive, send and transfer digital assets through ExaEarn custody and account controls.", status: "LIVE", action: "Open Wallet", href: appUrl("/assets"), points: ["Deposit and withdrawal history", "Network controls", "Internal transfers"] },
  "/exapay": { eyebrow: "EXAPAY", title: "Move value through ExaEarn.", copy: "Access supported payment and merchant experiences through your authenticated account.", status: "BETA", action: "Explore ExaPay", href: appUrl("/exapay"), points: ["Payment status", "Transaction references", "Provider-aware processing"] },
  "/exacard": { eyebrow: "EXACARD", title: "Crypto that moves with you.", copy: "ExaCard is designed to connect eligible ExaEarn balances with supported card payment activity.", status: "BETA", action: "Explore ExaCard", href: appUrl("/exacard"), points: ["Virtual-card controls", "Card funding", "Real-time activity"] },
  "/exatoken": { eyebrow: "EXATOKEN", title: "A utility layer, not the whole platform.", copy: "Explore ExaToken's planned and supported role across eligible ExaEarn experiences.", status: "IN DEVELOPMENT", action: "View in App", href: appUrl("/token"), points: ["No fabricated market data", "Utility-led design", "Availability disclosed"] },
  "/exaskills": { eyebrow: "EXASKILLS", title: "Learn, teach and build credentials.", copy: "Discover courses, challenges and eligible digital education opportunities.", status: "BETA", action: "Explore ExaSkills", href: appUrl("/exaskills"), points: ["Courses", "Challenges", "Credentials"] },
  "/nft": { eyebrow: "NFT MARKETPLACE", title: "Digital ownership with clear status.", copy: "Explore supported collections, listings and marketplace activity.", status: "BETA", action: "Explore NFTs", href: appUrl("/nft"), points: ["Collections", "Listings", "Ownership records"] },
  "/agriculture": { eyebrow: "AGRITECH", title: "Verified projects with controlled access.", copy: "Discover agricultural projects with explicit evidence, eligibility and product-status controls.", status: "BETA", action: "Explore Agriculture", href: appUrl("/agriculture"), points: ["Evidence review", "Fail-closed eligibility", "Canonical settlement"] },
  "/crowdfunding": { eyebrow: "CROWDFUNDING", title: "Support eligible ideas transparently.", copy: "Discover community campaigns with clear funding and campaign status.", status: "BETA", action: "Explore Campaigns", href: appUrl("/crowdfunding"), points: ["Campaign discovery", "Contribution records", "Status visibility"] },
  "/exalaunch": { eyebrow: "EXALAUNCH", title: "Verified token information, sandbox-first.", copy: "Explore verified token details and prepare sandbox project drafts using your existing ExaEarn account. Token deployment, fundraising and subscriptions are not enabled.", status: statusMap.exalaunch, action: "Open ExaLaunch", href: LAUNCHPAD_URL, points: ["Verified public token information", "Authenticated sandbox project drafts", "No real-money fundraising or subscriptions"] },
  "/gift-cards": { eyebrow: "GIFT CARDS", title: "Digital commerce through supported providers.", copy: "Buy, submit and track eligible gift-card activity with provider-aware status.", status: "BETA", action: "Explore Gift Cards", href: appUrl("/giftcards"), points: ["Live product catalogues", "Order tracking", "Refund state"] },
};

function useMarkets({ includeReference = false }: { includeReference?: boolean } = {}): MarketState {
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(() => setRefreshVersion((version) => version + 1), []);
  const cacheKey = includeReference ? "exaearn.public-markets-with-reference" : "exaearn.public-markets";
  const [state, setState] = useState<MarketState>(() => {
    try {
      const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
      if (Array.isArray(cached?.tickers)) return { loading: true, error: false, stale: true, tickers: cached.tickers, updatedAt: cached.updatedAt };
    } catch { /* use empty loading state */ }
    return { loading: true, error: false, stale: false, tickers: [] };
  });
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const requests = [
          fetch(apiUrl("/api/v1/market/tickers"), { headers: { Accept: "application/json" } }),
          ...(includeReference ? [fetch(apiUrl("/api/v1/market/reference-tickers"), { headers: { Accept: "application/json" } })] : []),
        ];
        const results = await Promise.allSettled(requests);
        const activeResult = results[0];
        const referenceResult = includeReference ? results[1] : null;
        const activeRows = activeResult.status === "fulfilled" && activeResult.value.ok
          ? extractMarketRows(await activeResult.value.json())
          : [];
        const referenceRows = referenceResult?.status === "fulfilled" && referenceResult.value.ok
          ? extractMarketRows(await referenceResult.value.json())
          : [];
        const combined = new Map<string, Ticker>();
        referenceRows.forEach((row) => {
          const symbol = normalizeMarketPair(row.pair || row.symbol || "");
          if (symbol) combined.set(symbol, normalizeTicker(row, false));
        });
        activeRows.forEach((row) => {
          const symbol = normalizeMarketPair(row.pair || row.symbol || "");
          if (symbol) combined.set(symbol, normalizeTicker(row, true));
        });
        const tickers = [...combined.values()];
        const activeFailed = activeResult.status === "rejected"
          || (activeResult.status === "fulfilled" && !activeResult.value.ok);
        const referenceFailed = referenceResult?.status === "rejected"
          || (referenceResult?.status === "fulfilled" && !referenceResult.value.ok);
        const unavailable = tickers.length === 0 && (activeFailed || referenceFailed);
        if (active) {
          if (unavailable) {
            setState(current => ({
              ...current,
              loading: false,
              error: current.tickers.length === 0,
              stale: current.tickers.length > 0,
            }));
            return;
          }
          const next = {
            loading: false,
            error: false,
            stale: false,
            tickers,
            updatedAt: Date.now(),
          };
          setState(next);
          sessionStorage.setItem(cacheKey, JSON.stringify({ tickers: next.tickers, updatedAt: next.updatedAt }));
        }
      } catch (error) {
        console.warn("Website market tickers are unavailable.", error);
        if (active) setState(current => ({ ...current, loading: false, error: current.tickers.length === 0, stale: current.tickers.length > 0 }));
      }
    };
    void load();
    const timer = window.setInterval(load, 30000);
    let stream: EventSource | null = null;
    if (MARKET_STREAM_ENABLED) {
      stream = new EventSource(apiUrl("/api/events/subscribe"), { withCredentials: true });
      stream.addEventListener("market:stream", (event) => {
        let payload: unknown;
        try {
          payload = JSON.parse((event as MessageEvent).data);
        } catch (error) {
          console.warn("Website market stream event could not be parsed.", error);
          return;
        }

        if (!payload || typeof payload !== "object") return;
        const marketEvent = payload as MarketStreamEvent;
        const pair = normalizeMarketPair(marketEvent.pair || marketEvent.data?.pair || "");
        const price = Number(marketEvent.data?.price);
        if (!pair || marketEvent.type !== "trade" || !marketEvent.data || !Number.isFinite(price)) return;

        setState(current => {
          let updated = false;
          const tickers = current.tickers.map((ticker) => {
            if (normalizeMarketPair(ticker.pair || ticker.symbol) !== pair) return ticker;
            updated = true;
            return {
              ...ticker,
              last_price: price,
              last_trade_price: String(price),
              timestamp: marketEvent.data?.timestamp || new Date().toISOString(),
            };
          });
          return updated ? { ...current, tickers, stale: false, updatedAt: Date.now() } : current;
        });
      });
    }
    return () => {
      active = false;
      window.clearInterval(timer);
      stream?.close();
    };
  }, [cacheKey, includeReference, refreshVersion]);
  return { ...state, refresh };
}

function extractMarketRows(payload: unknown): Ticker[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (Array.isArray(data)) return data as Ticker[];
  if (data && typeof data === "object" && Array.isArray((data as { data?: unknown }).data)) {
    return (data as { data: Ticker[] }).data;
  }
  return Array.isArray(payload) ? payload as Ticker[] : [];
}

function normalizeTicker(row: Ticker, active: boolean): Ticker {
  const symbol = normalizeMarketPair(row.pair || row.symbol || "");
  const [base = "", quote = "USDT"] = symbol.split("/");
  return {
    ...row,
    symbol,
    pair: symbol,
    base: String(row.base || base).toUpperCase(),
    quote: String(row.quote || quote).toUpperCase(),
    last_price: row.last ?? row.last_price ?? row.last_trade_price ?? row.reference_price ?? null,
    price_change_percent: row.price_change_percent ?? row.change24h ?? row.change_24h ?? null,
    quote_volume_24h: row.quote_volume_24h ?? row.volume ?? row.quoteVolume ?? null,
    can_trade: active ? row.can_trade === true : false,
    source: active ? row.source || "api" : row.source || "EXTERNAL_REFERENCE",
  };
}

function normalizeMarketPair(value: unknown) {
  const clean = String(value || "").trim().toUpperCase();
  if (clean.includes("/")) return clean;
  if (clean.includes("-")) return clean.replace("-", "/");
  for (const quote of ["USDT", "USDC", "BTC", "ETH", "EXA"]) {
    if (clean.endsWith(quote) && clean.length > quote.length) {
      return `${clean.slice(0, -quote.length)}/${quote}`;
    }
  }
  return clean;
}

function formatNumber(value?: string | number | null, options: Intl.NumberFormatOptions = {}) {
  if (value === null || value === undefined || value === "") return "--";
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString(getIntlLocale(), options) : "--";
}

function StatusBadge({ status }: { status: Status }) {
  return <span className={`status status-${status.toLowerCase().replaceAll(" ", "-")}`}>{tx(status)}</span>;
}

function Logo() {
  return <a className="brand" href={siteHref("/")} aria-label={tx("ExaEarn home")}><img src={logo} alt="" /><strong>{tx("ExaEarn")}</strong></a>;
}

type ServiceCategory = "Money & Payments" | "Explore" | "Rewards & Growth" | "For Business";
type Service = { id: string; name: string; icon: ComponentType<{ size?: number; "aria-hidden"?: boolean }>; href?: string; category: ServiceCategory; keywords: string[]; status: Status };
const serviceRegistry: Service[] = [
  { id: "exapay", name: "ExaPay", icon: CircleDollarSign, href: appUrl("/exapay"), category: "Money & Payments", keywords: ["pay", "payments", "merchant"], status: "BETA" },
  { id: "exacard", name: "ExaCard", icon: CreditCard, href: appUrl("/exacard"), category: "Money & Payments", keywords: ["card", "spend"], status: "BETA" },
  { id: "p2p", name: "P2P", icon: Users, href: appUrl("/p2p"), category: "Money & Payments", keywords: ["peer", "buy", "sell"], status: "LIVE" },
  { id: "gift-cards", name: "Gift Cards", icon: Store, href: appUrl("/gift-cards"), category: "Money & Payments", keywords: ["voucher", "gift"], status: "BETA" },
  { id: "exaskills", name: "ExaSkills", icon: GraduationCap, href: "/exaskills", category: "Explore", keywords: ["learn", "education", "courses"], status: "BETA" },
  { id: "games", name: "Games", icon: Play, href: "/gaming", category: "Explore", keywords: ["play", "gaming"], status: "COMING SOON" },
  { id: "nft-market", name: "NFT Market", icon: Sparkles, href: "/nft", category: "Explore", keywords: ["nft", "collectibles", "marketplace"], status: "BETA" },
  { id: "agritech", name: "AgriTech", icon: Leaf, href: "/agriculture", category: "Explore", keywords: ["agriculture", "farms"], status: "BETA" },
  { id: "crowdfunding", name: "Crowdfunding", icon: Users, href: "/crowdfunding", category: "Explore", keywords: ["funding", "campaigns"], status: "BETA" },
  { id: "exalaunch", name: "ExaLaunch", icon: Rocket, href: LAUNCHPAD_URL, category: "Explore", keywords: ["launchpad", "token launch", "sandbox", "project"], status: statusMap.exalaunch },
  { id: "rewards", name: "Rewards", icon: Zap, href: appUrl("/rewards"), category: "Rewards & Growth", keywords: ["loyalty", "points"], status: "BETA" },
  { id: "affiliate", name: "Affiliate", icon: TrendingUp, href: appUrl("/referral"), category: "Rewards & Growth", keywords: ["partner", "commission"], status: "BETA" },
  { id: "referrals", name: "Referrals", icon: Users, href: appUrl("/referral"), category: "Rewards & Growth", keywords: ["invite", "refer"], status: "BETA" },
  { id: "developer-apis", name: "Developer APIs", icon: Code2, href: DEVELOPERS, category: "For Business", keywords: ["developers", "api", "sdk", "documentation"], status: "LIVE" },
  { id: "list-token", name: "List a Token", icon: Coins, href: LISTING === "/listing" ? "/listing" : LISTING, category: "For Business", keywords: ["listing", "asset"], status: "BETA" },
  { id: "institutional", name: "Institutional", icon: Landmark, href: "/institutional", category: "For Business", keywords: ["business", "otc", "enterprise"], status: "BETA" },
];
const serviceCategories: ServiceCategory[] = ["Money & Payments", "Explore", "Rewards & Growth", "For Business"];
const defaultQuickAccess = ["exapay", "exacard", "p2p", "rewards"];
const quickAccessStorageKey = "exaearn.website.quick-access.v1";
function readQuickAccess() {
  try {
    const saved = JSON.parse(localStorage.getItem(quickAccessStorageKey) || "null");
    if (Array.isArray(saved)) {
      const valid = saved.filter((id): id is string => typeof id === "string" && serviceRegistry.some(service => service.id === id && service.href));
      return [...new Set(valid)].slice(0, 4);
    }
  } catch { /* use defaults when storage is unavailable or invalid */ }
  return defaultQuickAccess;
}

function ServiceLink({ service, children }: { service: Service; children?: ReactNode }) {
  const Icon = service.icon;
  return service.href
    ? <a className="service-tile" href={siteHref(service.href)}><span className="service-icon"><Icon size={19} aria-hidden={true} /></span><strong>{tx(service.name)}</strong><small>{tx(service.status)}</small>{children}</a>
    : <div className="service-tile is-unavailable" aria-label={`${tx(service.name)}, ${tx("COMING SOON")}`}><span className="service-icon"><Icon size={19} aria-hidden={true} /></span><strong>{tx(service.name)}</strong><small>{tx("COMING SOON")}</small>{children}</div>;
}

function MorePage() {
  const [query, setQuery] = useState("");
  const [quickIds, setQuickIds] = useState<string[]>(readQuickAccess);
  const normalizedQuery = query.trim().toLocaleLowerCase(getIntlLocale());
  const matches = (service: Service) => `${service.name} ${tx(service.name)} ${service.keywords.join(" ")} ${tx(service.category)}`.toLocaleLowerCase(getIntlLocale()).includes(normalizedQuery);
  const filteredServices = serviceRegistry.filter(matches);
  const persist = (next: string[]) => {
    const unique = [...new Set(next)].filter(id => serviceRegistry.some(service => service.id === id && service.href)).slice(0, 4);
    setQuickIds(unique);
    try { localStorage.setItem(quickAccessStorageKey, JSON.stringify(unique)); } catch { /* personalization remains available for this session */ }
  };
  const moveShortcut = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= quickIds.length) return;
    const next = [...quickIds];
    [next[index], next[target]] = [next[target], next[index]];
    persist(next);
  };
  const quickServices = quickIds.map(id => serviceRegistry.find(service => service.id === id)).filter((service): service is Service => Boolean(service));
  return <StandardShell><div className="more-page">
    <div className="more-page-heading"><a href={siteHref("/")} aria-label={tx("Back to home")}><ArrowRight className="back-arrow" size={18} aria-hidden="true" />{" "}{tx("Back")}</a><div><span>{tx("EXAEARN SERVICES")}</span><h1>{tx("More")}</h1></div></div>
    <label className="service-search"><Search size={18} aria-hidden="true" /><span className="sr-only">{tx("Search services")}</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder={tx("Search services")} type="search" /></label>
    {!normalizedQuery && <section className="quick-access" aria-labelledby="quick-access-title"><div className="discovery-section-heading"><div><span>{tx("YOUR SHORTCUTS")}</span><h2 id="quick-access-title">{tx("Quick Access")}</h2></div><small>{quickIds.length}/4</small></div>
      {quickServices.length ? <div className="quick-access-list">{quickServices.map((service, index) => { const Icon = service.icon; const name = tx(service.name); return <div className="quick-access-item" key={service.id}><a href={service.href ? siteHref(service.href) : undefined}><Icon size={17} aria-hidden={true} />{name}</a><button type="button" aria-label={tx("Move {{name}} up", { name })} disabled={index === 0} onClick={() => moveShortcut(index, -1)}><ArrowUp size={16} aria-hidden="true" /></button><button type="button" aria-label={tx("Move {{name}} down", { name })} disabled={index === quickServices.length - 1} onClick={() => moveShortcut(index, 1)}><ArrowDown size={16} aria-hidden="true" /></button><button type="button" aria-label={tx("Remove {{name}} from Quick Access", { name })} onClick={() => persist(quickIds.filter(id => id !== service.id))}><X size={16} aria-hidden="true" /></button></div>; })}</div> : <p className="quick-access-empty">{tx("Add up to four services below for quick access.")}</p>}
      <div className="quick-access-add" aria-label={tx("Add Quick Access shortcut")}>{serviceRegistry.filter(service => service.href && !quickIds.includes(service.id)).slice(0, 8).map(service => <button key={service.id} type="button" disabled={quickIds.length >= 4} onClick={() => persist([...quickIds, service.id])}>+ {tx(service.name)}</button>)}</div>
      <p className="preference-note">{tx("Shortcuts are saved on this device. Sign in to sync preferences when account settings support them.")}</p>
    </section>}
    {normalizedQuery ? <section className="discovery-category"><div className="discovery-section-heading"><div><span>{tx("SEARCH RESULTS")}</span><h2>{tx("Services")}</h2></div><small>{filteredServices.length}</small></div>{filteredServices.length ? <div className="service-grid">{filteredServices.map(service => <ServiceLink key={service.id} service={service} />)}</div> : <p className="quick-access-empty">{tx("No services match “{{query}}”. Try another name or keyword.", { query })}</p>}</section> : serviceCategories.map(category => { const services = serviceRegistry.filter(service => service.category === category && matches(service)); return <section className="discovery-category" key={category}><div className="discovery-section-heading"><div><span>{tx("EXPLORE")}</span><h2>{tx(category)}</h2></div></div><div className="service-grid">{services.map(service => <ServiceLink key={service.id} service={service} />)}</div></section>; })}
    <nav className="more-utilities" aria-label={tx("ExaEarn information")}><a href={siteHref("/about")}>{tx("About ExaEarn")}</a><a href={siteHref("/security")}>{tx("Security")}</a><a href={siteHref("/support")}>{tx("Help")}</a></nav>
  </div></StandardShell>;
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const drawerSearchRef = useRef<HTMLInputElement>(null);
  const [identityUser, setIdentityUser] = useState<{ id: number; name?: string } | null>(null);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!API_BASE) return;
    const controller = new AbortController();
    let checking = false;
    const refreshIdentity = async () => {
      if (checking || document.visibilityState === "hidden") return;
      checking = true;
      try {
        const response = await fetch(apiUrl("/api/user"), {
          credentials: "include",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) setIdentityUser(null);
          return;
        }
        const payload = await response.json();
        setIdentityUser(payload.user ?? payload.data?.user ?? null);
      } catch {
        // Keep the last verified UI state during a brief outage; the server still authorizes every action.
      } finally {
        checking = false;
      }
    };
    const onVisibilityChange = () => { if (document.visibilityState === "visible") void refreshIdentity(); };
    void refreshIdentity();
    window.addEventListener("focus", refreshIdentity);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refreshIdentity);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);
  useEffect(() => { const update = () => setScrolled(window.scrollY > 36); update(); window.addEventListener("scroll", update, { passive: true }); return () => window.removeEventListener("scroll", update); }, []);
  const tradeLinks = [["Spot", appUrl("/trade/spot")], ["Futures", appUrl("/trade/futures")], ["Convert", appUrl("/convert")], ["Copy Trading", appUrl("/copy-trading")]];
  const moreLinks = [["Wallet", "/wallet"], ["ExaPay", "/exapay"], ["ExaToken", "/exatoken"], ["ExaSkills", "/exaskills"], ["ExaLaunch", LAUNCHPAD_URL], ["NFT Marketplace", "/nft"], ["Agriculture", "/agriculture"], ["Crowdfunding", "/crowdfunding"], ["Gift Cards", "/gift-cards"], ["Support", "/support"]];
  const close = useCallback(() => { setMenuOpen(false); setTradeOpen(false); setMoreOpen(false); }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key === "Tab" && drawerRef.current) {
        const focusable = Array.from(drawerRef.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])')).filter(element => element.getClientRects().length > 0);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || !drawerRef.current.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || !drawerRef.current.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
      }
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    window.requestAnimationFrame(() => drawerSearchRef.current?.focus());
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      window.requestAnimationFrame(() => {
        if (menuButtonRef.current?.isConnected) menuButtonRef.current.focus();
      });
    };
  }, [menuOpen, close]);
  const matchingServices = useMemo(() => {
    const query = globalSearch.trim().toLocaleLowerCase(getIntlLocale());
    return query
      ? serviceRegistry.filter(service => `${service.name} ${tx(service.name)} ${service.keywords.join(" ")}`.toLocaleLowerCase(getIntlLocale()).includes(query))
      : [];
  }, [globalSearch]);
  const openMenu = useCallback(() => { setMenuOpen(true); setGlobalSearch(""); }, []);
  return (
    <>
    <header className={`site-header ${scrolled ? "is-scrolled" : ""}`}>
      <nav className="nav-shell" aria-label={tx("Primary navigation")}>
        <Logo />
        <div className="desktop-nav">
          <a href={siteHref("/buy-crypto")}>{tx("Buy Crypto")}</a><a href={siteHref("/markets")}>{tx("Markets")}</a>
          <Dropdown label="Trade" open={tradeOpen} setOpen={setTradeOpen} links={tradeLinks} />
          <a href={siteHref("/earn")}>{tx("Earn")}</a><a href={siteHref("/exaai")}>{tx("ExaAI")}</a><a href={siteHref("/exacard")}>{tx("ExaCard")}</a>
          <Dropdown label="More" open={moreOpen} setOpen={setMoreOpen} links={moreLinks} wide />
        </div>
        <div className="nav-right"><LanguageSelector/><a className="nav-specialist" href={siteHref("/institutional")}>{tx("Institutional")}</a><a className="nav-specialist" href={DEVELOPERS}>{tx("Developers")}</a>{identityUser ? <a className="button button-primary button-small" href={appUrl("/")}>{tx("Dashboard")}</a> : <><a href={appUrl("/login")}>{tx("Log In")}</a><a className="button button-primary button-small" href={appUrl("/register")}>{tx("Sign Up")}</a></>}</div>
        <div className="mobile-nav-actions"><LanguageSelector/><span className="mobile-nav-divider" aria-hidden="true"/><a href={appUrl("/trade/spot")}>{tx("Trade")}</a><span className="mobile-nav-divider" aria-hidden="true"/><button ref={menuButtonRef} type="button" onClick={openMenu} aria-label={tx("Open menu")} aria-expanded={menuOpen} aria-controls="website-mobile-menu"><Menu size={22} /></button></div>
      </nav>
    </header>
    {menuOpen ? createPortal(<div className="mobile-drawer-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { close(); menuButtonRef.current?.focus(); } }}><section ref={drawerRef} id="website-mobile-menu" className="mobile-drawer" role="dialog" aria-modal="true" aria-label={tx("ExaEarn navigation")}><div className="drawer-head"><Logo /><button type="button" onClick={() => { close(); menuButtonRef.current?.focus(); }} aria-label={tx("Close menu")}><X size={22} /></button></div>
      <label className="drawer-global-search"><Search size={18} aria-hidden="true"/><span className="sr-only">{tx("Global Search ExaEarn")}</span><input ref={drawerSearchRef} type="search" value={globalSearch} onChange={event => setGlobalSearch(event.target.value)} placeholder={tx("Search ExaEarn")} /></label>
      {globalSearch.trim() ? <div className="drawer-search-results" aria-live="polite">{matchingServices.length ? matchingServices.slice(0, 6).map(service => service.href ? <a key={service.id} href={siteHref(service.href)} onClick={close}><span>{tx(service.name)}</span><ArrowRight size={15} aria-hidden="true"/></a> : <span className="drawer-result-unavailable" key={service.id}>{tx(service.name)}<small>{tx("Coming Soon")}</small></span>) : <p>{tx("No matching services.")}</p>}</div> : <nav className="drawer-primary" aria-label={tx("Main destinations")}>
        <a href={siteHref("/markets")} onClick={close}>{tx("Markets")}<ArrowRight size={17} aria-hidden="true"/></a>
        <a href={siteHref("/buy-crypto")} onClick={close}>{tx("Buy Crypto")}<ArrowRight size={17} aria-hidden="true"/></a>
        <div className="drawer-trade"><button type="button" onClick={() => setTradeOpen(value => !value)} aria-expanded={tradeOpen}>{tx("Trade")}<ChevronDown size={17} aria-hidden="true"/></button>{tradeOpen ? <div className="drawer-trade-links">{tradeLinks.map(([label, href]) => <a key={label} href={href} onClick={close}>{label}<ArrowRight size={15} aria-hidden="true"/></a>)}</div> : null}</div>
        <a href={siteHref("/earn")} onClick={close}>{tx("Earn")}<ArrowRight size={17} aria-hidden="true"/></a>
        <a href={siteHref("/exaai")} onClick={close}>{tx("ExaAI")}<ArrowRight size={17} aria-hidden="true"/></a>
        <a href={siteHref("/more")} onClick={close}>{tx("More")}<ArrowRight size={17} aria-hidden="true"/></a>
      </nav>}
      <div className="drawer-utility"><a href={appUrl("/login")} onClick={close}><Globe2 size={17} aria-hidden="true"/><span>{tx("Display currency")}<small>{tx("Sign in to manage preferences")}</small></span></a><a href={siteHref("/support")} onClick={close}><ShieldCheck size={17} aria-hidden="true"/><span>{tx("Support")}</span></a></div>
      <div className="drawer-auth">{identityUser ? <a className="button button-primary" href={appUrl("/")} onClick={close}>{tx("Dashboard")}</a> : <><a href={appUrl("/login")} onClick={close}>{tx("Log In")}</a><a className="button button-primary" href={appUrl("/register")} onClick={close}>{tx("Sign Up")}</a></>}</div>
      <div className="drawer-app-download"><span><strong>{tx("Get the ExaEarn App")}</strong><small>{tx("View mobile app availability")}</small></span><div className="drawer-store-badges"><a href={ANDROID_STORE || siteHref("/mobile")} aria-label={tx("View ExaEarn on Google Play")} target={ANDROID_STORE ? "_blank" : undefined} rel={ANDROID_STORE ? "noreferrer" : undefined} onClick={close}><img src={playStoreBadge} alt={tx("Google Play")} /></a><a href={IOS_STORE || siteHref("/mobile")} aria-label={tx("Download on the App Store")} target={IOS_STORE ? "_blank" : undefined} rel={IOS_STORE ? "noreferrer" : undefined} onClick={close}><img src={appStoreBadge} alt={tx("App Store")} /></a></div></div>
    </section></div>, document.body) : null}
    </>
  );
}

function getCurrentLanguageAndCurrency() {
  try {
    const region = JSON.parse(localStorage.getItem(LEGACY_LANGUAGE_REGION_STORAGE_KEY) || "null");
    const currency = JSON.parse(localStorage.getItem("exaearn-currency-preference") || "null");
    const language = getLanguageByCode(region?.language_code || region?.language || localStorage.getItem(LANGUAGE_STORAGE_KEY)).englishName;
    return `${language} / ${currency?.displayCurrency || "USD"}`;
  } catch {
    return "English / USD";
  }
}

function Dropdown({ label, open, setOpen, links, wide = false }: { label: string; open: boolean; setOpen: (value: boolean) => void; links: string[][]; wide?: boolean }) {
  return <div className="nav-dropdown"><button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>{tx(label)}<ChevronDown size={14} /></button>{open ? <div className={`dropdown-panel ${wide ? "wide" : ""}`}>{links.map(([text, href]) => <a key={text} href={siteHref(href)}>{tx(text)}<ArrowRight size={14} /></a>)}</div> : null}</div>;
}

async function requestDashboardPreferences(token: string, method: "GET" | "PUT", preferences?: Record<string, unknown>) {
  const response = await fetch(apiUrl("/api/preferences/dashboard"), {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    credentials: "include",
    ...(preferences ? { body: JSON.stringify(preferences) } : {}),
  });
  let payload: { data?: Record<string, unknown>; message?: string; status?: string } = {};
  try {
    payload = await response.json();
  } catch {
    if (response.ok) throw new Error("The preferences service returned an invalid response.");
  }
  if (!response.ok || payload.status === "error" || !payload.data) {
    throw new Error(payload.message || `Could not ${method === "GET" ? "load" : "save"} Quick Access preferences.`);
  }
  return payload.data;
}

async function requestServiceCatalog(token?: string): Promise<ServiceCatalogPayload> {
  if (!API_BASE) throw new Error("The service directory is unavailable because the API is not configured.");
  const response = await fetch(apiUrl(token ? "/api/me/services" : "/api/public/services"), {
    headers: {
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: "include",
  });
  let payload: { data?: ServiceCatalogPayload; message?: string; status?: string } = {};
  try {
    payload = await response.json();
  } catch {
    if (response.ok) throw new Error("The service directory returned an invalid response.");
  }
  if (!response.ok || payload.status === "error" || !payload.data || !Array.isArray(payload.data.services) || !Array.isArray(payload.data.categories)) {
    throw new Error(payload.message || "Could not load the ExaEarn service directory.");
  }
  return payload.data;
}

function MoreServicesPage() {
  const initialQuery = new URLSearchParams(window.location.search).get("q") || "";
  const [query, setQuery] = useState(initialQuery);
  const [services, setServices] = useState<CatalogService[]>([]);
  const [quickAccess, setQuickAccess] = useState<string[]>([]);
  const [savedQuickAccess, setSavedQuickAccess] = useState<string[]>([]);
  const [dashboardPreferences, setDashboardPreferences] = useState<Record<string, unknown>>({});
  const [token, setToken] = useState("");
  const [preferenceReady, setPreferenceReady] = useState(false);
  const [preferenceError, setPreferenceError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [preferenceNotice, setPreferenceNotice] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    let storedToken = "";
    try {
      storedToken = localStorage.getItem(AUTH_TOKEN_KEY) || "";
    } catch (error) {
      setPreferenceError("Browser storage is unavailable; Quick Access cannot be saved on this device.");
    }
    setToken(storedToken);
    void (async () => {
      try {
        const catalog = await requestServiceCatalog(storedToken || undefined);
        if (!active) return;
        const loadedServices = servicesFromCatalog(catalog);
        setServices(loadedServices);
        const defaults = Array.isArray(catalog.quick_access_defaults) ? catalog.quick_access_defaults : DEFAULT_QUICK_ACCESS;
        const cachedPreferences = readDashboardPreferences();
        const preferred = storedToken
          ? catalog.quick_access?.services ?? catalog.quick_access_defaults
          : cachedPreferences.quick_access_services ?? cachedPreferences.quick_access;
        const shortcuts = normalizeQuickAccess(preferred, loadedServices, defaults);
        setQuickAccess(shortcuts);
        setSavedQuickAccess(shortcuts);
        if (storedToken) {
          try {
            const preferences = await requestDashboardPreferences(storedToken, "GET");
            if (!active) return;
            setDashboardPreferences(preferences);
            const saved = normalizeQuickAccess(preferences.quick_access_services ?? preferences.quick_access, loadedServices, defaults);
            setQuickAccess(saved);
            setSavedQuickAccess(saved);
          } catch (error) {
            if (!active) return;
            setPreferenceError(error instanceof Error ? error.message : "Could not load Quick Access preferences.");
          }
        }
      } catch (error) {
        if (!active) return;
        setCatalogError(error instanceof Error ? error.message : "Could not load the ExaEarn service directory.");
        if (storedToken) setPreferenceError("Account Quick Access is unavailable until the service directory can be loaded.");
      } finally {
        if (active) setPreferenceReady(true);
      }
    })();
    return () => { active = false; };
  }, []);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matchingServices = useMemo(() => services.filter(service => {
    const searchable = `${service.title} ${service.copy} ${service.category} ${service.keywords.join(" ")}`.toLocaleLowerCase();
    return searchable.includes(normalizedQuery);
  }), [normalizedQuery, services]);
  const availableServices = services.filter(service => service.available && service.isQuickAccessEligible && !quickAccess.includes(service.id));

  const finishEditing = async () => {
    if (saving || !preferenceReady || preferenceError) return;
    setSaving(true);
    setSaveError("");
    setPreferenceNotice("");
    try {
      let nextPreferences: Record<string, unknown>;
      if (token) {
        const existingPreferences = { ...dashboardPreferences };
        delete existingPreferences.quick_access;
        nextPreferences = await requestDashboardPreferences(token, "PUT", {
          ...existingPreferences,
          mode: existingPreferences.mode || "all",
          quick_access_services: quickAccess,
        });
        setDashboardPreferences(nextPreferences);
      } else {
        const cached = readDashboardPreferences();
        nextPreferences = { ...cached, quick_access_services: quickAccess };
        try {
          localStorage.setItem(DASHBOARD_PREFERENCES_KEY, JSON.stringify(nextPreferences));
        } catch {
          throw new Error("Could not save Quick Access on this device. Check your browser storage settings and try again.");
        }
      }
      const saved = normalizeQuickAccess(nextPreferences.quick_access_services ?? nextPreferences.quick_access, services);
      setQuickAccess(saved);
      setSavedQuickAccess(saved);
      setEditing(false);
      if (token) {
        try {
          localStorage.setItem(DASHBOARD_PREFERENCES_KEY, JSON.stringify(nextPreferences));
        } catch {
          setPreferenceNotice("Quick Access is saved to your account, but could not be cached on this device.");
        }
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save Quick Access preferences.");
    } finally {
      setSaving(false);
    }
  };

  const moveShortcut = (index: number, offset: number) => {
    const target = index + offset;
    if (target < 0 || target >= quickAccess.length) return;
    setQuickAccess(current => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  return (
    <main className="services-page">
      <header className="services-header">
        <div className="services-header-inner">
          <a className="services-back" href="/" aria-label={tx("Back to ExaEarn home")}><ArrowRight size={17} />{tx("Back")}</a>
          <h1>{tx("More")}</h1>
          <span aria-hidden="true" />
        </div>
      </header>
      <div className="services-content">
        <label className="services-search">
          <Search size={19} aria-hidden="true" />
          <span className="sr-only">{tx("Search services")}</span>
          <input type="search" placeholder={tx("Search services")} value={query} onChange={event => setQuery(event.target.value)} />
          {query ? <button type="button" onClick={() => setQuery("")} aria-label={tx("Clear search")}><X size={17} /></button> : null}
        </label>

        <section className="quick-access" aria-labelledby="quick-access-title">
          <div className="quick-access-heading">
            <h2 id="quick-access-title"><span aria-hidden="true">★</span> {tx("Quick Access")}</h2>
            {editing
            ? <div className="quick-access-actions"><button type="button" onClick={() => { setQuickAccess(savedQuickAccess); setEditing(false); }}>{tx("Cancel")}</button><button type="button" className="quick-done" onClick={() => void finishEditing()} disabled={saving || !preferenceReady || Boolean(preferenceError) || Boolean(catalogError)}>{saving ? tx("Saving...") : tx("Done")}</button></div>
            : <button type="button" className="quick-edit" onClick={() => setEditing(true)} disabled={!preferenceReady || Boolean(preferenceError) || Boolean(catalogError)}>{tx("Edit")}</button>}
          </div>
          {preferenceError ? <p className="preference-message" role="alert">{preferenceError}</p> : null}
          {saveError ? <p className="preference-message" role="alert">{saveError}</p> : null}
          {preferenceNotice ? <p className="preference-message" role="status">{preferenceNotice}</p> : null}
          <div className={`quick-access-grid ${editing ? "is-editing" : ""}`}>
            {quickAccess.map((id, index) => {
              const service = services.find(item => item.id === id);
              if (!service) return null;
              const Icon = service.icon;
              return <div className="quick-access-item" key={service.id}>
                {editing ? <button type="button" className="quick-remove" onClick={() => setQuickAccess(current => current.filter(item => item !== service.id))} aria-label={tx("Remove {{name}} from Quick Access", { name: service.title })}><X size={14} /></button> : null}
                <a className="quick-service-tile" href={service.href} aria-label={service.title}>
                  <span><Icon size={20} aria-hidden /></span><strong>{service.title}</strong>
                </a>
                {editing ? <div className="quick-reorder">
                  <button type="button" onClick={() => moveShortcut(index, -1)} disabled={index === 0} aria-label={tx("Move {{name}} left", { name: service.title })}>{tx("Move left")}</button>
                  <button type="button" onClick={() => moveShortcut(index, 1)} disabled={index === quickAccess.length - 1} aria-label={tx("Move {{name}} right", { name: service.title })}>{tx("Move right")}</button>
                </div> : null}
              </div>;
            })}
            {!quickAccess.length && !editing ? <p className="quick-empty">{tx("Add services to keep your favorites close.")}</p> : null}
          </div>
          {editing ? <div className="quick-add-services">
            <strong>{tx("Add a service")} <span>{quickAccess.length}/4</span></strong>
            <div>{availableServices.map(service => <button type="button" key={service.id} onClick={() => setQuickAccess(current => current.length < 4 ? [...current, service.id] : current)} disabled={quickAccess.length >= 4}><span aria-hidden="true">+</span>{service.title}</button>)}</div>
          </div> : null}
        </section>

        <section className="service-directory" aria-label={tx("All services")}>
          <div className="service-directory-heading"><h2>{normalizedQuery ? tx("Search results") : tx("All services")}</h2><span aria-live="polite">{matchingServices.length} {tx(matchingServices.length === 1 ? "service" : "services")}</span></div>
          {catalogError ? <p className="service-no-results" role="alert">{catalogError}</p> : null}
          {!catalogError && matchingServices.length ? [...new Set(matchingServices.map(service => service.category))].map(category => {
            const categoryServices = matchingServices.filter(service => service.category === category);
            return <section className="service-category" key={category} aria-label={category}>
              <h3>{category}</h3>
              <div>{categoryServices.map(service => {
                const Icon = service.icon;
                const content = <>
                  <span className="service-directory-icon"><Icon size={19} aria-hidden /></span>
                  <span><strong>{service.title}</strong><small>{service.copy}</small>{!service.available ? <small>{tx(service.reasonCode === "verification_required" ? "Verification required" : service.reasonCode === "jurisdiction_restricted" ? "Not available in your region" : service.reasonCode === "coming_soon" ? "Coming soon" : "Temporarily unavailable")}</small> : null}</span>
                  {service.available ? <ArrowRight size={16} aria-hidden="true" /> : null}
                </>;
                return service.available
                  ? <a className="service-directory-item" href={service.href} key={service.id}>{content}</a>
                  : <div className="service-directory-item is-unavailable" aria-disabled="true" key={service.id}>{content}</div>;
              })}</div>
            </section>;
          }) : !catalogError ? <p className="service-no-results">{services.length ? tx("No services match “{{query}}”. Try a product name or category.", { query }) : tx("Loading ExaEarn services...")}</p> : null}
        </section>
      </div>
    </main>
  );
}

function HeroDevice({ rows, loading, marketOffline }: { rows: Ticker[]; loading: boolean; marketOffline: boolean }) {
  const dashboardMarkets = rows.map((row) => ({
    pair: row.symbol.replace(/-/g, "/"),
    last: row.last_price ?? row.reference_price,
    change24h: row.price_change_percent,
  }));
  const noAction = () => {};

  return (
    <div className="hero-device-stage">
      <div className="network-orbit" aria-hidden="true" />
      <div className="hero-phone" aria-label={tx("ExaEarn dashboard preview")}>
        <div className="device-speaker" />
        <div className="device-screen">
          <div className="hero-dashboard-canvas" aria-hidden="true" inert>
            <UniversalHome
              user={null}
              apiBaseUrl={API_BASE}
              portfolioValue={null}
              portfolioCurrency=""
              portfolioDayPnl={null}
              portfolioDayPnlPercent={null}
              portfolioLoading={false}
              portfolioError={false}
              onRetryPortfolio={noAction}
              markets={dashboardMarkets}
              marketOffline={marketOffline}
              marketLoading={loading}
              notifications={[]}
              notificationLoading={false}
              notificationOpen={false}
              unreadNotificationCount={0}
              notificationError={null}
              onRetryNotifications={noAction}
              onToggleNotifications={noAction}
              onCloseNotifications={noAction}
              onOpenNotification={noAction}
              onNavigate={noAction}
              onOpenScan={noAction}
              onOpenPersonalization={noAction}
              homeMode="exchange"
              onHomeModeChange={noAction}
              dashboardPreferences={{}}
              dashboardState={{}}
              personalizedContent={[]}
              personalizedContentLoading={false}
              personalizedContentError={null}
              onContentInteraction={noAction}
              criticalAlerts={[]}
              onRetryMarkets={noAction}
              earnApy={null}
            />
            <nav className="hero-dashboard-bottom-nav" aria-label={tx("Dashboard navigation")}>
              <span className="is-active"><House size={16} /><small>{tx("Home")}</small></span>
              <span><BarChart3 size={16} /><small>{tx("Markets")}</small></span>
              <span className="is-trade"><Gem size={19} /><small>{tx("Trade")}</small></span>
              <span><Handshake size={16} /><small>{tx("P2P")}</small></span>
              <span><Wallet size={16} /><small>{tx("Assets")}</small></span>
            </nav>
          </div>
        </div>
      </div>
    </div>
  );
}

function MarketTicker({ state }: { state: MarketState }) {
  if (state.loading && !state.tickers.length) return <div className="market-transition"><span>{tx("Connecting to ExaEarn markets")}</span><i/></div>;
  if (!state.tickers.length) return <div className="market-transition is-stale"><span>{tx("Market connection unavailable")}</span><a href={siteHref("/markets")}>{tx("Open Markets")}</a></div>;
  const rows = state.tickers.slice(0,6);
  return <section className="live-ticker" aria-label={tx("ExaEarn market ticker")}><div className={`ticker-status ${state.stale ? "stale" : ""}`}><i/>{state.stale ? tx("Last known") : tx("Live markets")}</div><div className="live-ticker-track">{[...rows,...rows].map((row,index) => <a href={siteHref(`/markets/${row.symbol.replace("/","-")}`)} key={`${row.symbol}-${index}`}><strong>{row.symbol}</strong><span>{formatNumber(row.last_price ?? row.reference_price,{maximumFractionDigits:6})}</span><em className={Number(row.price_change_percent || 0) >= 0 ? "positive" : "negative"}>{formatPercent(row.price_change_percent)}</em></a>)}</div></section>;
}

function ProductDemo({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close); }, [onClose]);
  return <div className="demo-backdrop" role="presentation" onMouseDown={onClose}><section className="demo-modal" role="dialog" aria-modal="true" aria-labelledby="demo-title" onMouseDown={event => event.stopPropagation()}><header><div><small>{tx("PRODUCT WALKTHROUGH")}</small><h2 id="demo-title">{tx("See ExaEarn in action")}</h2></div><button ref={closeRef} type="button" onClick={onClose} aria-label={tx("Close product demo")}><X/></button></header><div className="demo-journey"><article><span>01</span><ArrowDownLeft/><strong>{tx("Fund")}</strong><p>{tx("Choose an eligible deposit or payment route.")}</p></article><article><span>02</span><RefreshCw/><strong>{tx("Convert")}</strong><p>{tx("Review a server-calculated quote before confirmation.")}</p></article><article><span>03</span><BarChart3/><strong>{tx("Trade")}</strong><p>{tx("Access Spot or eligible advanced markets.")}</p></article><article><span>04</span><Bot/><strong>{tx("Understand")}</strong><p>{tx("Use ExaAI for governed market and risk context.")}</p></article></div><p className="demo-disclosure">{tx("Interactive product preview. Account values and financial results are not simulated.")}</p><a className="button button-primary" href={appUrl("/register")}>{tx("Create your account")}<ArrowRight size={16}/></a></section></div>;
}

function formatPercent(value?: string | number | null) {
  const number = Number(value || 0);
  return `${new Intl.NumberFormat(getIntlLocale(), { signDisplay: "always", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(number)}%`;
}

function SectionHead({ eyebrow, title, copy }: { eyebrow: string; title: string; copy: string }) {
  return <div className="section-head"><span>{tx(eyebrow)}</span><h2>{tx(title)}</h2><p>{tx(copy)}</p></div>;
}

function HomePage() {
  const markets = useMarkets();
  const rows = markets.tickers.slice(0, 6);
  const [demoOpen, setDemoOpen] = useState(false);
  return <>
    <Header />
    <main>
      <section className="hero-network" id="top"><div className="network-grid" aria-hidden="true"/><div className="network-nodes" aria-hidden="true">{Array.from({length:18}).map((_,index)=><i key={index} style={{"--node":index} as React.CSSProperties}/>)}</div><div className="hero section"><div className="hero-copy"><span className="eyebrow">{tx("DIGITAL-ASSET EXCHANGE")}</span><h1>{tx("Trade crypto.")}<br />{tx("Move money.")}<br /><em>{tx("Do more.")}</em></h1><p>{tx("Trade digital assets across Spot and Futures, buy and convert crypto, access P2P markets and manage your financial activity from one ExaEarn account.")}</p><div className="hero-actions"><a className="button button-primary" href={appUrl("/trade/spot")}>{tx("Start Trading")}<ArrowRight size={17} /></a><a className="button" href={siteHref("/markets")}>{tx("Explore Markets")}</a><a className="text-link" href={siteHref("/buy-crypto")}>{tx("Buy Crypto")}<ArrowRight size={15} /></a></div><button className="demo-trigger" type="button" onClick={() => setDemoOpen(true)}><Play size={17}/>{tx("See ExaEarn in action")}</button><div className="hero-downloads" aria-label={tx("Get the ExaEarn mobile app")}><span>{tx("GET THE APP")}</span><div><a href={siteHref("/mobile")} aria-label={tx("View ExaEarn on Google Play")}><img src={playStoreBadge} alt={tx("Get it on Google Play")} /></a><a href={siteHref("/mobile")} aria-label={tx("Download on the App Store")}><img src={appStoreBadge} alt={tx("Download on the App Store")} /></a></div></div><div className="hero-products">{tx("Spot")}{" "}<i />{" "}{tx("Futures")}{" "}<i />{" "}{tx("P2P")}{" "}<i />{" "}{tx("Convert")}{" "}<i />{" "}{tx("ExaAI")}{" "}<i />{" "}{tx("Earn")}</div></div><HeroDevice rows={rows} loading={markets.loading} marketOffline={markets.error || markets.stale}/></div></section>
      <MarketTicker state={markets}/>

      <MarketsSection state={markets} />

      <section className="section" id="trade"><SectionHead eyebrow="TRADE" title={tx("One account. Multiple ways to trade.")} copy="Move from simple asset conversion to advanced digital-asset markets without leaving ExaEarn."/><div className="product-grid trade-grid">{tradeProducts.map((product) => <ProductCard key={product.title} product={product} />)}</div><div className="copy-strip"><div><StatusBadge status={statusMap.copy}/><strong>{tx("Copy Trading")}</strong><span>{tx("Discover eligible trading strategies and automate supported trade replication.")}</span></div><a href={siteHref("/copy-trading")}>{tx("Learn more")}<ArrowRight size={15}/></a></div></section>

      <section className="section intelligence"><SectionHead eyebrow="TRADE SMARTER. GROW FURTHER." title={tx("Intelligence and earning, built into ExaEarn.")} copy="Use analytical context and supported earning products without moving between disconnected platforms."/><div className="split-feature"><article><div className="feature-icon"><Bot size={23}/></div><StatusBadge status={statusMap.exaai}/><h3>{tx("Trade with more context.")}</h3><p>{tx("ExaAI brings market analysis, risk intelligence, strategy assistance and automation into the ExaEarn experience.")}</p><FeatureList items={["Market Analysis", "Risk Signals", "Strategy Assistance", "Portfolio Insights", "Automation"]}/><a className="text-link" href={siteHref("/exaai")}>{tx("Explore ExaAI")}<ArrowRight size={15}/></a></article><article><div className="feature-icon"><Coins size={23}/></div><StatusBadge status={statusMap.earn}/><h3>{tx("Put your assets to work.")}</h3><p>{tx("Access supported staking, Earn products and eligible reward opportunities from your ExaEarn account.")}</p><FeatureList items={["Staking", "Earn", "Rewards", "Referral"]}/><a className="text-link" href={siteHref("/earn")}>{tx("Explore Earn")}<ArrowRight size={15}/></a></article></div></section>

      <section className="section money"><SectionHead eyebrow="MONEY" title={tx("From digital assets to everyday money.")} copy="Hold it. Send it. Convert it. Pay with it. ExaEarn connects digital assets with practical financial activity."/><div className="money-flow">{[[Wallet,"Wallet",statusMap.wallet],[Zap,"ExaPay",statusMap.exapay],[Landmark,"Fiat",statusMap.fiat],[Users,"P2P",statusMap.p2p],[CreditCard,"ExaCard",statusMap.exacard]].map(([Icon,label,status], index) => <div key={String(label)}><span><Icon size={20}/></span><strong>{tx(String(label))}</strong><StatusBadge status={status as Status}/>{index < 4 ? <ArrowRight className="flow-arrow" size={17}/> : null}</div>)}</div><div className="card-feature"><div className="exa-card"><div className="card-brand">{tx("EXAEARN")}</div><div className="card-chip"/><div className="card-number">•••• •••• ••••</div><div><span>{tx("EXACARD")}</span><small>{tx("ELIGIBLE ACCOUNTS")}</small></div></div><div><StatusBadge status={statusMap.exacard}/><h3>{tx("Crypto that moves with you.")}</h3><p>{tx("ExaCard is designed to connect eligible ExaEarn balances with supported card payment activity. Card availability depends on provider and regional eligibility.")}</p><a className="button" href={siteHref("/exacard")}>{tx("Explore ExaCard")}<ArrowRight size={16}/></a></div></div></section>

      <section className="section why"><SectionHead eyebrow="WHY EXAEARN" title={tx("More utility. Less fragmentation.")} copy="ExaEarn brings trading, payments, intelligent tools and digital-asset utility together so users can do more without moving between disconnected platforms."/><div className="three-grid">{[[BarChart3,"Trade","Spot, Futures, Convert and P2P from one connected account."],[Wallet,"Use","Wallet, payments and ExaCard extend digital assets beyond trading."],[Sparkles,"Grow","ExaAI, staking, Earn and broader ecosystem opportunities create more ways to participate."]].map(([Icon,title,copy]) => <article key={String(title)}><Icon size={22}/><h3>{tx(String(title))}</h3><p>{tx(String(copy))}</p></article>)}</div></section>

      <section className="section security"><div><SectionHead eyebrow="SECURITY" title={tx("Built around control and protection.")} copy="ExaEarn combines account security, wallet controls, transaction safeguards and operational monitoring across the platform."/><div className="security-links"><a href={siteHref("/security")}>{tx("Security Center")}</a><a href={siteHref("/status")}>{tx("System Status")}</a><a href={siteHref("/risk")}>{tx("Risk Disclosure")}</a><span>{tx("Proof of Reserves — In Development")}</span></div></div><div className="security-list">{[[LockKeyhole,"Account security","Authentication, 2FA and device-level protection."],[Wallet,"Asset controls","Withdrawal safeguards and wallet-security architecture."],[ShieldCheck,"Risk monitoring","Operational controls designed to identify abnormal activity."],[BarChart3,"Transparency","Clear account activity, transaction records and system information."]].map(([Icon,title,copy]) => <div key={String(title)}><Icon size={20}/><span><strong>{tx(String(title))}</strong><small>{tx(String(copy))}</small></span></div>)}</div></section>

      <section className="section explore"><SectionHead eyebrow="EXPLORE MORE" title={tx("Beyond the exchange.")} copy="Discover additional experiences connected to the broader ExaEarn economy."/><div className="explore-scroll">{exploreProducts.map(product => <ProductCard product={product} key={product.title}/>)}</div><a className="text-link section-link" href={siteHref("/products")}>{tx("Explore all products")}<ArrowRight size={15}/></a></section>

      <section className="section business"><SectionHead eyebrow="BUSINESS" title={tx("Built for more than retail.")} copy="Professional infrastructure and developer access, separated from the everyday trading experience."/><div className="business-grid"><article><Building2 size={24}/><StatusBadge status={statusMap.institutional}/><h3>{tx("Institutional")}</h3><p>{tx("Advanced infrastructure for professional participants, liquidity partners and market makers.")}</p><a href={siteHref("/institutional")}>{tx("Explore Institutional")}<ArrowRight size={15}/></a></article><article><Code2 size={24}/><StatusBadge status={statusMap.developers}/><h3>{tx("Developers")}</h3><p>{tx("Build with ExaEarn market data, trading APIs, WebSocket infrastructure and developer tools.")}</p><a href={DEVELOPERS}>{tx("Explore Developers")}<ArrowRight size={15}/></a></article></div></section>

      <FAQ />
      <section className="get-started"><span>{tx("GET STARTED")}</span><strong>{tx("Create your account. Fund it. Start trading.")}</strong><a className="button button-primary" href={appUrl("/register")}>{tx("Create Account")}<ArrowRight size={16}/></a></section>
      <section className="final-cta"><h2>{tx("Trade. Pay. Earn.")}<br/>{tx("One ExaEarn account.")}</h2><p>{tx("Enter a digital-asset platform built for markets, money and more.")}</p><div><a className="button button-primary" href={appUrl("/register")}>{tx("Create Account")}<ArrowRight size={16}/></a><a className="button" href={siteHref("/markets")}>{tx("Explore Markets")}</a></div></section>
    </main>
    <Footer />
    {demoOpen ? <ProductDemo onClose={() => setDemoOpen(false)}/> : null}
  </>;
}

function MarketsSection({ state }: { state: MarketState }) {
  const [tab, setTab] = useState("Popular");
  const rows = useMemo(() => {
    const copy = [...state.tickers];
    if (tab === "Top Gainers") copy.sort((a,b) => Number(b.price_change_percent || 0) - Number(a.price_change_percent || 0));
    if (tab === "Top Volume") copy.sort((a,b) => Number(b.quote_volume_24h || 0) - Number(a.quote_volume_24h || 0));
    return copy.slice(0, 6);
  }, [state.tickers, tab]);
  return <section className="section markets" id="markets"><div className="markets-heading"><SectionHead eyebrow="MARKETS" title={tx("Markets moving now.")} copy="Explore supported digital assets and trading opportunities across ExaEarn."/><a href={siteHref("/markets")}>{tx("View all markets")}<ArrowRight size={15}/></a></div><div className="market-tabs" role="tablist">{["Popular","Top Gainers","Top Volume","New Listings"].map(item => <button type="button" role="tab" aria-selected={tab === item} onClick={() => setTab(item)} key={item}>{tx(item)}</button>)}</div><div className="market-table"><div className="market-row market-head"><span>{tx("Pair")}</span><span>{tx("Price")}</span><span>{tx("24h")}</span><span>{tx("Volume")}</span><span>{tx("Trend")}</span><span/></div>{state.loading ? <MarketSkeleton/> : state.error ? <div className="market-message">{tx("Market data is temporarily unavailable.")}</div> : rows.length ? rows.map(row => { const change = Number(row.price_change_percent || 0); return <a className="market-row" href={siteHref(`/markets/${row.symbol.replace("/", "-")}`)} key={row.symbol}><strong>{row.symbol}</strong><span>{formatNumber(row.last_price ?? row.reference_price, { maximumFractionDigits: 8 })}</span><em className={change >= 0 ? "positive" : "negative"}>{formatPercent(row.price_change_percent)}</em><span>{formatNumber(row.quote_volume_24h, { notation: "compact", maximumFractionDigits: 2 })}</span><i className={change >= 0 ? "trend-up" : "trend-down"}/><b>{tx("Trade")}<ArrowRight size={14}/></b></a>}) : <div className="market-message">{tx("Market data is temporarily unavailable.")}</div>}</div></section>;
}

function MarketExplorer({ state }: { state: MarketState }) {
  const [searchTerm, setSearchTerm] = useState("");
  const [quoteFilter, setQuoteFilter] = useState("ALL");
  const [topTab, setTopTab] = useState("Market");
  const [subTab, setSubTab] = useState("Crypto");
  const [activeFilter, setActiveFilter] = useState("All");
  const [sortBy, setSortBy] = useState("last");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [favoritePairs, setFavoritePairs] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("exaearn.public-market-favorites") || "[]");
      if (Array.isArray(saved)) return saved.filter((pair) => typeof pair === "string");
    } catch {
      // Favorites are optional when browser storage is unavailable.
    }
    return [];
  });

  useEffect(() => {
    try {
      window.localStorage.setItem("exaearn.public-market-favorites", JSON.stringify(favoritePairs));
    } catch {
      // Favorites are optional when browser storage is unavailable.
    }
  }, [favoritePairs]);

  const marketPairs = useMemo(
    () => state.tickers.map((item) => ({ ...item, favorite: favoritePairs.includes(item.symbol) })),
    [favoritePairs, state.tickers]
  );
  const quoteAssets = useMemo(
    () => [...new Set(marketPairs.map((item) => item.quote).filter(Boolean))].sort(),
    [marketPairs]
  );
  const filteredPairs = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();
    return [...marketPairs]
      .filter((item) => {
        if (topTab === "Favorites" && !item.favorite) return false;
        if (subTab === "Spot" && item.can_trade !== true) return false;
        if (quoteFilter !== "ALL" && item.quote !== quoteFilter) return false;
        if (activeFilter === "Gainers" && Number(item.price_change_percent || 0) < 0) return false;
        if (activeFilter === "Losers" && Number(item.price_change_percent || 0) >= 0) return false;
        if (!search) return true;
        return item.symbol.toLowerCase().includes(search)
          || String(item.base || "").toLowerCase().includes(search)
          || String(item.quote || "").toLowerCase().includes(search);
      })
      .sort((left, right) => {
        const value = (item: Ticker) => {
          const raw = sortBy === "volume"
            ? item.quote_volume_24h
            : sortBy === "change24h"
              ? item.price_change_percent
              : item.last_price;
          const number = Number(raw);
          return Number.isFinite(number) ? number : null;
        };
        const leftValue = value(left);
        const rightValue = value(right);
        if (leftValue === null) return rightValue === null ? 0 : 1;
        if (rightValue === null) return -1;
        return (leftValue - rightValue) * (sortDirection === "asc" ? 1 : -1);
      });
  }, [activeFilter, marketPairs, quoteFilter, searchTerm, sortBy, sortDirection, subTab, topTab]);

  const selectFilter = (filter: string) => {
    setActiveFilter(filter);
    if (filter === "Gainers") {
      setSortBy("change24h");
      setSortDirection("desc");
    } else if (filter === "Losers") {
      setSortBy("change24h");
      setSortDirection("asc");
    } else if (filter === "Top Volume") {
      setSortBy("volume");
      setSortDirection("desc");
    } else {
      setSortBy("last");
      setSortDirection("desc");
    }
  };

  const toggleFavorite = (pair: string) => {
    setFavoritePairs((current) => current.includes(pair)
      ? current.filter((item) => item !== pair)
      : [...current, pair]);
  };

  const status = state.stale ? "Last known" : "Live markets";
  const updated = state.updatedAt
    ? new Intl.DateTimeFormat(getIntlLocale(), { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(state.updatedAt)
    : "";

  return (
    <section className="market-explorer" aria-label={tx("ExaEarn live markets")}>
      <div className="market-explorer-status">
        <span className={state.stale ? "is-stale" : ""}><i />{tx(status)}</span>
        <small>{updated ? `${tx("Updated")} ${updated}` : tx("Connecting")}</small>
        <button type="button" onClick={state.refresh} disabled={!state.refresh}>
          <RefreshCw size={14} />{tx("Refresh")}
        </button>
      </div>
      <div className="market-explorer-tabs" role="tablist">
        {["Market", "Favorites", "Discover"].map((tab) => (
          <button
            type="button"
            role="tab"
            aria-selected={topTab === tab}
            onClick={() => {
              setTopTab(tab);
              if (tab === "Discover") selectFilter("Gainers");
            }}
            key={tab}
          >
            {tx(tab)}
          </button>
        ))}
      </div>
      <div className="market-explorer-controls">
        <label className="market-search">
          <Search size={14} />
          <input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder={tx("Search markets")} />
        </label>
        <label className="market-quote-filter">
          <span>{tx("Quote")}</span>
          <select value={quoteFilter} onChange={(event) => setQuoteFilter(event.target.value)}>
            <option value="ALL">{tx("All")}</option>
            {quoteAssets.map((quote) => <option value={quote} key={quote}>{quote}</option>)}
          </select>
        </label>
      </div>
      <div className="market-explorer-subtabs">
        {["Crypto", "Spot"].map((tab) => (
          <button type="button" aria-selected={subTab === tab} onClick={() => setSubTab(tab)} key={tab}>{tx(tab)}</button>
        ))}
        <a href={appUrl("/trade/futures")}>{tx("Futures")}</a>
        <a href={appUrl("/p2p")}>{tx("P2P")}</a>
      </div>
      <div className="market-explorer-filters">
        {["All", "Gainers", "Losers", "Top Volume"].map((filter) => (
          <button type="button" className={activeFilter === filter ? "active" : ""} onClick={() => selectFilter(filter)} key={filter}>
            {tx(filter)}
          </button>
        ))}
        <button type="button" className="market-sort-direction" onClick={() => setSortDirection((direction) => direction === "asc" ? "desc" : "asc")} aria-label={tx("Toggle sort direction")}>
          {sortDirection === "asc" ? "↑" : "↓"}
        </button>
      </div>
      {state.loading && !marketPairs.length ? (
        <MarketSkeleton />
      ) : state.error && !marketPairs.length ? (
        <div className="market-explorer-empty">{tx("Market data is temporarily unavailable.")}</div>
      ) : filteredPairs.length ? (
        filteredPairs.map((item) => {
          const change = Number(item.price_change_percent || 0);
          const base = item.base || item.symbol.split("/")[0] || item.symbol;
          return (
            <div className="market-explorer-row" key={item.symbol}>
              <button type="button" className={`market-favorite ${item.favorite ? "active" : ""}`} onClick={() => toggleFavorite(item.symbol)} aria-label={tx(item.favorite ? "Remove favorite" : "Add favorite")}>
                <Star size={15} />
              </button>
              <span className="market-asset-icon">{base.slice(0, 2)}</span>
              <span className="market-asset-name"><strong>{item.symbol}</strong><small>{item.quote || "USDT"}</small></span>
              <span className="market-asset-price"><strong>{formatNumber(item.last_price, { maximumFractionDigits: 8 })}</strong><small>{tx("24h volume")} {formatNumber(item.quote_volume_24h, { notation: "compact", maximumFractionDigits: 2 })}</small></span>
              <span className={`market-asset-change ${change >= 0 ? "positive" : "negative"}`}>{formatPercent(item.price_change_percent)}</span>
              {item.can_trade !== true ? <span className="market-reference-badge">{tx("Reference")}</span> : <span />}
              {item.can_trade === true
                ? <a className="market-trade-link" href={appUrl("/trade/spot")}>{tx("Trade")}<ArrowRight size={13} /></a>
                : <span className="market-trade-link">{tx("Reference only")}</span>}
            </div>
          );
        })
      ) : (
        <div className="market-explorer-empty">{tx("No markets found. Try clearing filters.")}</div>
      )}
    </section>
  );
}

function MarketSkeleton() { return <div className="market-skeleton" aria-label={tx("Loading markets")}><i/><i/><i/><i/></div>; }
function FeatureList({ items }: { items: string[] }) { return <div className="feature-list">{items.map(item => <span key={item}><Check size={14}/>{tx(item)}</span>)}</div>; }
function ProductCard({ product }: { product: Product }) { const Icon = product.icon; return <article className="product-card"><div className="product-card-top"><span><Icon size={21}/></span><StatusBadge status={product.status}/></div><h3>{tx(product.title)}</h3><p>{tx(product.copy)}</p><a href={siteHref(product.href)}>{tx("Explore")}<ArrowRight size={15}/></a></article>; }

const faqs = [
  ["What is ExaEarn?", "ExaEarn is a digital-asset exchange and financial platform for supported trading, money movement and digital-asset products."],
  ["How do I start trading?", "Create an account, complete required verification, fund a supported balance and choose an available Spot, Futures, Convert or P2P product."],
  ["Which digital assets are supported?", "The Markets page displays assets currently returned by ExaEarn's public market API. Availability can vary by product and jurisdiction."],
  ["What is Spot trading?", "Spot trading exchanges one supported asset for another with settlement to your ExaEarn account."],
  ["What is Futures trading?", "Futures are leveraged derivative products with liquidation risk. Eligibility and availability restrictions apply."],
  ["How does P2P work?", "P2P connects eligible buyers and sellers using supported payment methods and an escrow-based order workflow."],
  ["What is ExaAI?", "ExaAI provides analysis, risk context and governed automation. It does not guarantee accuracy or returns."],
  ["What is ExaCard?", "ExaCard is a provider-dependent card product designed for eligible ExaEarn balances and regions."],
  ["How does Earn or Staking work?", "Available products show their terms, asset eligibility and provider state. Returns are not guaranteed."],
  ["How do deposits and withdrawals work?", "Select a supported asset and network, then follow the account instructions and required security checks."],
  ["Is account verification required?", "Verification requirements depend on the product, amount, risk controls and jurisdiction."],
  ["How does ExaEarn protect accounts?", "ExaEarn uses authentication, 2FA, device controls, withdrawal safeguards, monitoring and auditable account activity."],
  ["Which countries are supported?", "Product availability is determined server-side by jurisdiction and compliance policy. Confirm eligibility during onboarding."],
];
function FAQ() { return <section className="section faq" id="faq"><SectionHead eyebrow="FAQ" title={tx("What you should know.")} copy="Clear answers about trading, products, access and account protection."/><div className="faq-list">{faqs.map(([question,answer]) => <details key={question}><summary>{tx(question)}<ChevronDown size={17}/></summary><p>{tx(answer)}</p></details>)}</div></section>; }

const footerGroups: Record<string, string[][]> = {
  Trade: [["Buy Crypto","/buy-crypto"],["Markets","/markets"],["Spot","/spot"],["Futures","/futures"],["Convert","/convert"],["P2P","/p2p"]],
  Earn: [["Staking","/staking"],["Earn","/earn"],["Rewards",appUrl("/rewards")],["Affiliate",appUrl("/referral")]],
  Money: [["Wallet","/wallet"],["ExaPay","/exapay"],["Fiat",appUrl("/fiat")],["ExaCard","/exacard"]],
  Products: [["ExaAI","/exaai"],["ExaToken","/exatoken"],["ExaSkills","/exaskills"],["NFT Marketplace","/nft"],["Agriculture","/agriculture"],["Crowdfunding","/crowdfunding"],["Gift Cards","/gift-cards"]],
  Business: [["Institutional","/institutional"],["Market Makers","/institutional"],["OTC","/institutional"],["Listings",LISTING]],
  Developers: [["API",DEVELOPERS],["Documentation",DEVELOPERS],["SDK",DEVELOPERS],["System Status","/status"]],
  Support: [["Help Center","/support"],["Fees","/fees"],["System Status","/status"],["Announcements","/roadmap"],["Contact","/support"],["FAQ","/#faq"]],
  Company: [["About","/about"],["Careers","/careers"],["Partners","/partners"],["Roadmap","/roadmap"]],
  Legal: [["Terms","/terms"],["Privacy","/privacy"],["Risk Disclosure","/risk-disclosure"],["Trading Rules","/trading-rules"],["Acceptable Use","/acceptable-use"],["AML/KYC","/legal/aml-kyc"],["Security","/security"]],
};
function Footer() { return <footer><div className="footer-main"><div className="footer-intro"><Logo/><p>{tx("A digital-asset exchange and financial platform for markets, money and more.")}</p><div className="social-row" aria-label={tx("ExaEarn social profiles")}>{socialProfiles.map(profile => profile.href ? <a key={profile.name} href={profile.href} rel="noreferrer" target="_blank" aria-label={tx("ExaEarn on {{name}}", { name: profile.name })} title={profile.name}><img src={profile.image} alt=""/></a> : <span key={profile.name} aria-label={tx("{{name}} profile link not configured", { name: profile.name })} title={tx("{{name}} profile link not configured", { name: profile.name })}><img src={profile.image} alt=""/></span>)}</div></div><div className="footer-groups">{Object.entries(footerGroups).map(([group,links]) => <div key={group}><strong>{tx(group)}</strong>{links.map(([label,href]) => <a key={label} href={siteHref(href)}>{tx(label)}</a>)}</div>)}</div></div><div className="footer-bottom"><span>© {new Intl.DateTimeFormat(getIntlLocale(), { year: "numeric" }).format(new Date())}{" "}{tx("ExaEarn. Product availability varies by jurisdiction.")}</span><span>{tx("Digital assets involve risk.")}</span></div></footer>; }

function MarketsPage() {
  const state = useMarkets({ includeReference: true });
  return (
    <StandardShell>
      <section className="page-hero">
        <span>{tx("EXAEARN MARKETS")}</span>
        <h1>{tx("Explore digital-asset markets.")}</h1>
        <p>{tx("Public market information comes from the ExaEarn Market Data API and identifies internally operated and reference sources.")}</p>
        <a className="button button-primary" href={appUrl("/trade/spot")}>{tx("Start Trading")}<ArrowRight size={16}/></a>
      </section>
      <MarketExplorer state={state}/>
    </StandardShell>
  );
}

function PublicConvertPageRoute() {
  return (
    <StandardShell>
      <PublicConvertPage apiBaseUrl={API_BASE} appUrl={appUrl}/>
    </StandardShell>
  );
}

function PublicEarnPageRoute({ routePath = "/earn" }: { routePath?: string }) {
  return (
    <StandardShell>
      <PublicEarnPage apiBaseUrl={API_BASE} appUrl={appUrl} siteHref={siteHref} routePath={routePath}/>
    </StandardShell>
  );
}

function PublicExaAiPageRoute({ routePath = "/exaai" }: { routePath?: string }) {
  return (
    <StandardShell>
      <PublicExaAiPage apiBaseUrl={API_BASE} appUrl={appUrl} siteHref={siteHref} routePath={routePath}/>
    </StandardShell>
  );
}

function PublicExaCardPageRoute() {
  return (
    <StandardShell>
      <PublicExaCardPage apiBaseUrl={API_BASE} appUrl={appUrl} siteHref={siteHref}/>
    </StandardShell>
  );
}

function PublicExaPayPageRoute({ routePath = "/exapay" }: { routePath?: string }) {
  return (
    <StandardShell>
      <PublicExaPayPage apiBaseUrl={API_BASE} appUrl={appUrl} siteHref={siteHref} routePath={routePath}/>
    </StandardShell>
  );
}

function PublicRewardsPageRoute() {
  return (
    <StandardShell>
      <PublicRewardsPage apiBaseUrl={API_BASE} appUrl={appUrl}/>
    </StandardShell>
  );
}

function PublicGiftCardsPageRoute() {
  return (
    <StandardShell>
      <PublicGiftCardsPage apiBaseUrl={API_BASE} appUrl={appUrl}/>
    </StandardShell>
  );
}

function PublicCopyTradingPageRoute({ routePath }: { routePath?: string }) {
  const traderId = routePath?.startsWith("/copy-trading/traders/")
    ? routePath.slice("/copy-trading/traders/".length).split("/")[0]
    : new URLSearchParams(window.location.search).get("traderId") || undefined;
  return (
    <StandardShell>
      <PublicCopyTradingPage apiBaseUrl={API_BASE} appUrl={appUrl} traderId={traderId}/>
    </StandardShell>
  );
}

function PublicP2PPageRoute() {
  return (
    <StandardShell>
      <PublicP2PPage apiBaseUrl={API_BASE} appUrl={appUrl}/>
    </StandardShell>
  );
}

function PublicBillPaymentsPageRoute() {
  return (
    <StandardShell>
      <PublicBillPaymentsPage />
    </StandardShell>
  );
}

function PublicAffiliatePageRoute() {
  return (
    <StandardShell>
      <PublicAffiliatePage appUrl={appUrl}/>
    </StandardShell>
  );
}

function PublicExaTokenPageRoute() {
  return (
    <StandardShell>
      <PublicExaTokenPage appUrl={appUrl}/>
    </StandardShell>
  );
}

function PublicExaSkillsPageRoute({ routePath }: { routePath: string }) {
  return (
    <StandardShell>
      <PublicExaSkillsPage apiBaseUrl={API_BASE} appUrl={appUrl} routePath={routePath}/>
    </StandardShell>
  );
}

function PublicAgriculturePageRoute({ routePath }: { routePath: string }) {
  return (
    <StandardShell>
      <PublicAgriculturePage apiBaseUrl={API_BASE} appUrl={appUrl} routePath={routePath}/>
    </StandardShell>
  );
}

function PublicCrowdfundingPageRoute({ routePath }: { routePath: string }) {
  return (
    <StandardShell>
      <PublicCrowdfundingPage apiBaseUrl={API_BASE} appUrl={appUrl} routePath={routePath}/>
    </StandardShell>
  );
}

function PublicNFTPageRoute({ routePath }: { routePath: string }) {
  return (
    <StandardShell>
      <PublicNFTPage apiBaseUrl={API_BASE} appUrl={appUrl} routePath={routePath}/>
    </StandardShell>
  );
}

function PublicGamingPageRoute() {
  return (
    <StandardShell>
      <PublicGamingPage appUrl={appUrl} siteHref={siteHref}/>
    </StandardShell>
  );
}

function PublicBuyCryptoPageRoute() {
  return (
    <StandardShell>
      <PublicBuyCryptoPage apiBaseUrl={API_BASE} appUrl={appUrl} siteHref={siteHref}/>
    </StandardShell>
  );
}

function ProductPage({ data }: { data: (typeof productPages)[string] }) { return <StandardShell><section className="page-hero product-page-hero"><StatusBadge status={data.status}/><span>{tx(data.eyebrow)}</span><h1>{tx(data.title)}</h1><p>{tx(data.copy)}</p><a className="button button-primary" href={siteHref(data.href)}>{tx(data.action)}<ArrowRight size={16}/></a></section><section className="page-points">{data.points.map(item => <div key={item}><Check size={18}/><strong>{tx(item)}</strong></div>)}</section><section className="page-disclosure"><ShieldCheck size={21}/><div><strong>{tx("Availability and risk")}</strong><p>{tx("Features are enabled server-side based on product status, account eligibility, jurisdiction, providers and operational controls. Nothing on this page guarantees availability or financial performance.")}</p></div></section></StandardShell>; }

function SpotTradingPage() {
  const markets = useMarkets();
  const rows = markets.tickers.slice(0, 5);
  const [activeFaq, setActiveFaq] = useState("How are Spot trading fees calculated?");
  return <StandardShell><div className="spot-page">
    <section className="spot-hero"><div className="spot-hero-glow" aria-hidden="true"/><div className="spot-hero-copy"><StatusBadge status="LIVE"/><span className="spot-eyebrow">{tx("SPOT MARKETS · EXAEARN")}</span><h1>{tx("Trade crypto.")}<br/><em>{tx("Stay in control.")}</em></h1><p>{tx("Trade digital assets across Spot and Futures, buy and convert crypto, access P2P markets and manage your financial activity from one ExaEarn account.")}</p><div className="spot-actions"><a className="button button-primary" href={appUrl("/trade/spot")}>{tx("Trade Spot")}<ArrowRight size={17}/></a><a className="button" href={appUrl("/register")}>{tx("Create Account")}</a></div><small>{tx("Availability depends on your account, supported markets and location.")}</small></div><div className="spot-terminal" aria-label="Spot trading interface preview"><div className="spot-terminal-top"><span><i/>{tx("EXAEARN")} <b>/</b> {tx("SPOT")}</span><span>{tx("MARKET OVERVIEW")}</span></div><div className="spot-terminal-body"><div className="spot-chart"><div className="spot-chart-head"><span>{tx("BTC / USDT")}</span><small>{tx("Market data preview")}</small></div><div className="spot-chart-grid" aria-hidden="true"><svg viewBox="0 0 520 180" preserveAspectRatio="none"><defs><linearGradient id="spot-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#d7b56d" stopOpacity=".3"/><stop offset="1" stopColor="#d7b56d" stopOpacity="0"/></linearGradient></defs><path d="M0 144 C20 132 35 139 55 120 S87 129 105 106 132 111 151 91 179 112 197 101 222 108 241 79 269 94 288 70 309 80 328 48 356 66 377 42 398 60 416 33 441 54 459 28 480 36 500 16 520 22 V180 H0Z" fill="url(#spot-fill)"/><path d="M0 144 C20 132 35 139 55 120 S87 129 105 106 132 111 151 91 179 112 197 101 222 108 241 79 269 94 288 70 309 80 328 48 356 66 377 42 398 60 416 33 441 54 459 28 480 36 500 16 520 22" fill="none" stroke="#d7b56d" strokeWidth="2"/></svg></div></div><div className="spot-book"><strong>{tx("MARKETS")}</strong>{rows.length ? rows.slice(0,4).map(row => { const symbol=String(row.symbol || row.pair || ""); const price=row.last_price ?? row.last ?? row.reference_price; const change=Number(row.price_change_percent || 0); return <a key={symbol} href={appUrl(`/trade/spot?symbol=${encodeURIComponent(symbol)}`)}><span>{symbol || tx("Market")}</span><b>{price == null ? "—" : formatNumber(price,{maximumFractionDigits:6})}</b><em className={change>=0?"positive":"negative"}>{price == null ? "—" : formatPercent(change)}</em></a>; }) : <p>{markets.loading ? tx("Connecting to ExaEarn markets") : tx("Market data is temporarily unavailable.")}</p>}<a className="spot-open-markets" href={siteHref("/markets")}>{tx("Browse markets")}<ArrowRight size={13}/></a></div></div><div className="spot-terminal-foot"><span><i/>{markets.error || markets.stale ? tx("Market feed may be delayed") : tx("Market data preview")}</span><span>{tx("Illustrative interface")}</span></div></div></section>
    <section className="spot-market-section"><div><span className="spot-eyebrow">{tx("LIVE MARKET OVERVIEW")}</span><h2>{tx("See the market as it moves.")}</h2><p>{tx("Market information is supplied by the ExaEarn public market feed. Prices and availability can change; confirm current details in the trading app.")}</p></div><div className="spot-market-table"><div className="spot-market-head"><span>{tx("Market")}</span><span>{tx("Last price")}</span><span>{tx("24h")}</span></div>{rows.length ? rows.map(row => { const symbol=String(row.symbol || row.pair || ""); const price=row.last_price ?? row.last ?? row.reference_price; const change=Number(row.price_change_percent || 0); return <a key={symbol} href={appUrl(`/trade/spot?symbol=${encodeURIComponent(symbol)}`)}><strong>{symbol}</strong><span>{price == null ? "—" : formatNumber(price,{maximumFractionDigits:8})}</span><em className={change>=0?"positive":"negative"}>{price == null ? "—" : formatPercent(change)}</em></a>; }) : <p>{tx(markets.loading ? tx("Connecting to ExaEarn markets") : tx("Market data is temporarily unavailable."))}</p>}<small>{markets.stale ? tx("Showing the last available market feed. Refresh in the app before trading.") : tx("Market data can be delayed and is not an offer to trade.")}</small></div></section>
    <section className="spot-feature-section"><div className="spot-section-heading"><span className="spot-eyebrow">{tx("THE SPOT EXPERIENCE")}</span><h2>{tx("Everything you need to make a considered trade.")}</h2></div><div className="spot-features"><article><span>01</span><BarChart3/><h3>{tx("Market context")}</h3><p>{tx("Review market prices and 24-hour movement from ExaEarn's public market feed before opening a trade.")}</p></article><article><span>02</span><ArrowDownUp/><h3>{tx("Choose your order")}</h3><p>{tx("Use the available market or limit order options, and review order details before you submit.")}</p></article><article><span>03</span><ShieldCheck/><h3>{tx("Account controls")}</h3><p>{tx("Trading access and supported actions follow your account, jurisdiction and current product settings.")}</p></article></div></section>
    <section className="spot-fee-section"><div><span className="spot-eyebrow">{tx("FEES, MADE CLEAR")}</span><h2>{tx("Know the cost before you confirm.")}</h2><p>{tx("Spot trading fees depend on the applicable product terms and your account tier. The current charge is calculated in the trading flow and shown for review before you submit an order.")}</p><a href={siteHref("/fees")}>{tx("View fee information")}<ArrowRight size={15}/></a></div><div className="spot-fee-card"><small>{tx("BEFORE YOU PLACE AN ORDER")}</small><ol><li><span>01</span>{tx("Choose a supported market and order type.")}</li><li><span>02</span>{tx("Review the order and applicable charge in the app.")}</li><li><span>03</span>{tx("Submit only after checking the final details.")}</li></ol><p>{tx("Exact fees are not quoted here. Always rely on the fee shown in your authenticated trading flow.")}</p></div></section>
    <section className="spot-security-section"><div className="spot-security-icon"><ShieldCheck/></div><div><span className="spot-eyebrow">{tx("SECURITY & ACCOUNT CONTROLS")}</span><h2>{tx("Your account. Your controls.")}</h2><p>{tx("Access to trading follows ExaEarn account security checks and product eligibility controls. Review the security center for account protection guidance.")}</p><a href={siteHref("/security")}>{tx("Explore account security")}<ArrowRight size={15}/></a></div></section>
    <section className="spot-mobile-section"><div><span className="spot-eyebrow">{tx("TRADE ON THE GO")}</span><h2>{tx("A connected experience across screens.")}</h2><p>{tx("Open ExaEarn Spot from a mobile browser or use the app when available in your region. Official store links are published only after verification.")}</p><a className="button" href={siteHref("/mobile")}>{tx("View mobile availability")}<ArrowRight size={15}/></a></div><div className="spot-phone" aria-label={tx("Illustrative mobile trading preview")}><div className="spot-phone-speaker"/><small>{tx("EXAEARN · SPOT")}</small><strong>{tx("BTC / USDT")}</strong><b>{tx("Market preview")}</b><div className="spot-phone-chart"><svg viewBox="0 0 260 96" preserveAspectRatio="none"><path d="M0 78 18 70 34 75 54 52 72 62 88 49 105 58 126 34 142 43 160 27 179 42 197 18 216 28 237 12 260 18" fill="none" stroke="#d7b56d" strokeWidth="2"/></svg></div><span>{tx("Market data shown in the trading app")}</span><a href={appUrl("/trade/spot")}>{tx("Open Spot Trading")}<ArrowRight size={13}/></a></div></section>
    <section className="spot-faq-section" id="spot-faq"><div><span className="spot-eyebrow">{tx("SPOT TRADING FAQ")}</span><h2>{tx("A few useful details.")}</h2></div><div className="spot-faq-list">{[["How are Spot trading fees calculated?","Trading fees depend on the applicable product terms and account tier. The authenticated trading flow displays the current applicable charge before you submit an order."],["Which assets can I trade?","Available Spot markets depend on current listings, product status and your account eligibility. Check the live markets or the trading app for current availability."],["What order types are available?","The Spot interface offers supported order options, including market and limit orders. Available options may vary by market and account."],["Can I trade Spot on my phone?","You can visit ExaEarn from a mobile browser. Official mobile app availability and verified store listings are shown on the mobile page."],["Is Spot trading risk-free?","No. Digital asset prices can move quickly and you may lose some or all of the amount you trade. Consider the risks and confirm each order before submission."]].map(([question,answer])=><details key={question} open={activeFaq===question} onToggle={event=>{if(event.currentTarget.open)setActiveFaq(question)}}><summary>{tx(question)}<ChevronDown size={17}/></summary><p>{tx(answer)}</p></details>)}</div></section>
    <section className="spot-final-cta"><span className="spot-eyebrow">{tx("YOUR NEXT STEP")}</span><h2>{tx("Ready when you are.")}</h2><p>{tx("Create an account to explore supported Spot markets and trading access.")}</p><div><a className="button button-primary" href={appUrl("/register")}>{tx("Create Account")}<ArrowRight size={16}/></a><a className="button" href={appUrl("/trade/spot")}>{tx("Open Spot Trading")}</a></div></section>
  </div></StandardShell>; }

function ProductsPage() { return <StandardShell><section className="page-hero"><span>{tx("PRODUCTS")}</span><h1>{tx("The ExaEarn platform, organized clearly.")}</h1><p>{tx("Start with markets and trading, then explore money, intelligence, earning and broader products.")}</p></section><section className="all-products"><h2>{tx("Trade")}</h2><div className="product-grid">{tradeProducts.map(item => <ProductCard key={item.title} product={item}/>)}</div><h2>{tx("Explore more")}</h2><div className="product-grid">{exploreProducts.map(item => <ProductCard key={item.title} product={item}/>)}</div></section></StandardShell>; }

function InfoPage({ kind }: { kind: string }) {
  const pages: Record<string, [string,string,string[]]> = {
    security: ["Security", "Control and protection across ExaEarn.", ["Account authentication and 2FA", "Device and session controls", "Withdrawal safeguards", "Operational risk monitoring"]],
    status: ["System status", "Operational visibility without invented uptime claims.", ["Market data health", "Trading services", "Payments and providers", "Maintenance notices"]],
    fees: ["Fees", "Server-calculated commercial terms.", ["Trading fees depend on product and tier", "Provider fees may apply", "Quotes show applicable charges", "Final fees appear before confirmation"]],
    risk: ["Risk disclosure", "Understand the products you use.", ["Digital assets can lose value", "Futures can liquidate positions", "Earn returns are not guaranteed", "Provider and jurisdiction risk can affect availability"]],
    legal: ["Legal and compliance", "Product access follows applicable policy.", ["KYC and identity controls", "Jurisdiction eligibility", "AML monitoring", "Product-specific disclosures"]],
    support: ["Support", "Search verified guidance across ExaEarn products and services.", ["Published help articles", "Account protection and scam awareness", "Account-specific support tickets in the Web App"]],
    about: ["About ExaEarn", "A digital-asset exchange built around markets, money and useful products.", ["Retail exchange", "Financial products", "Institutional infrastructure", "Developer platform"]],
  };
  const [eyebrow,title,points] = pages[kind] || pages.about;
  return <StandardShell><section className="page-hero"><StatusBadge status="LIVE"/><span>{tx(eyebrow.toUpperCase())}</span><h1>{tx(title)}</h1><p>{tx("Use the authenticated ExaEarn app for account-specific information and actions.")}</p></section><section className="page-points">{points.map(point => <div key={point}><Check size={18}/><strong>{tx(point)}</strong></div>)}</section></StandardShell>;
}

function StoreDownload({ platform, image, href }: { platform: string; image: string; href?: string }) {
  const content = <><img src={image} alt={platform}/>{href ? null : <span>{tx("Coming soon")}</span>}</>;
  return href
    ? <a className="store-download" href={href} target="_blank" rel="noreferrer" aria-label={tx("Download ExaEarn for {{platform}}", { platform: tx(platform) })}>{content}</a>
    : <div className="store-download is-unavailable" aria-label={tx("{{platform}} download coming soon", { platform: tx(platform) })}>{content}</div>;
}

function MobileDownloadPage() {
  return <StandardShell><section className="page-hero mobile-download-hero"><StatusBadge status={statusMap.mobile}/><span>{tx("EXAEARN MOBILE")}</span><h1>{tx("Your ExaEarn account, wherever you go.")}</h1><p>{tx("ExaEarn’s mobile app is being prepared for the official stores. We’ll link the verified listings here as soon as they are available.")}</p><div className="store-downloads"><StoreDownload platform="Google Play" image={playStoreBadge} href={ANDROID_STORE}/><StoreDownload platform="the App Store" image={appStoreBadge} href={IOS_STORE}/></div><small className="store-disclosure">{tx("Only official ExaEarn store listings will be linked here.")}</small></section><section className="page-disclosure"><ShieldCheck size={21}/><div><strong>{tx("Stay safe")}</strong><p>{tx("Install ExaEarn only from the official Apple App Store or Google Play listing linked on this page. We will never ask you to install an app from an unverified file-sharing link.")}</p></div></section></StandardShell>;
}

function InstitutionalPage() { return <StandardShell><section className="page-hero"><StatusBadge status={statusMap.institutional}/><span>{tx("INSTITUTIONAL")}</span><h1>{tx("Infrastructure for professional digital-asset operations.")}</h1><p>{tx("Institutional onboarding, team controls, subaccounts, treasury operations and scoped API access are subject to KYB and approval.")}</p><a className="button button-primary" href={appUrl("/register")}>{tx("Start secure application")}<ArrowRight size={16}/></a></section><section className="page-points">{["KYB-gated onboarding","Team permissions","Segregated subaccounts","Institutional API access"].map(point => <div key={point}><Check size={18}/><strong>{point}</strong></div>)}</section></StandardShell>; }
function DeveloperPage() { return <StandardShell><section className="page-hero"><StatusBadge status={statusMap.developers}/><span>{tx("DEVELOPERS")}</span><h1>{tx("Build on ExaEarn infrastructure.")}</h1><p>{tx("Use public market data, signed private APIs, WebSocket streams, sandbox projects and supported SDK tooling.")}</p><a className="button button-primary" href={DEVELOPERS}>{tx("Open Developer Portal")}<ArrowRight size={16}/></a></section></StandardShell>; }
function ListingPage() { return <StandardShell><section className="page-hero"><StatusBadge status="BETA"/><span>{tx("ASSET LISTING")}</span><h1>{tx("Apply through the dedicated listing portal.")}</h1><p>{tx("Project submissions, evidence, due diligence and review status are handled outside the retail exchange experience.")}</p><a className="button button-primary" href={LISTING === "/listing" ? appUrl("/support") : LISTING}>{tx("Open Listing Portal")}<ArrowRight size={16}/></a></section></StandardShell>; }
function StandardShell({ children }: { children: ReactNode }) { return <><Header/><main className="standard-page">{children}</main><Footer/></>; }

function setPageMetadata(path: string) {
  const language = normalizeLanguage(i18n.resolvedLanguage) || "en";
  const metadataPath = path === "/risk" ? "/risk-disclosure" : path.startsWith("/markets/")
    ? "/markets"
    : path.startsWith("/earn/")
      ? "/earn"
      : path.startsWith("/exaai/")
        ? "/exaai"
        : path.startsWith("/exapay/")
          ? "/exapay"
          : path;
  const page = siteMetadata.pages.find((entry) => entry.path === metadataPath);
  const title = legalRouteSlugs[metadataPath] && page
    ? page.title
    : path === "/p2p"
    ? "ExaEarn P2P — Buy and Sell Crypto"
    : path === "/gaming" || path === "/games"
      ? "ExaEarn Web3 Gaming — Discover Blockchain Games & Digital Assets"
    : path === "/nft" || path.startsWith("/nft/")
      ? "ExaEarn NFT Marketplace — Discover, Collect & Create"
    : path === "/crowdfunding" || path.startsWith("/crowdfunding/")
      ? "ExaEarn Crowdfunding — Discover Projects & Support Ideas"
    : path === "/agriculture" || path.startsWith("/agriculture/")
      ? "ExaEarn AgriTech — Agriculture & Real-World Asset Tokenization"
    : path === "/exaskills" || path.startsWith("/exaskills/")
      ? "ExaSkills — Learn, Build & Grow | ExaEarn"
    : path === "/exatoken"
      ? "ExaToken (EXA) — The Native Token of ExaEarn"
    : path === "/affiliate"
      ? "ExaEarn Affiliate Programme | Partners & Commissions"
    : path === "/bill-payment"
      ? "Pay Bills, Buy Airtime & Mobile Data | ExaEarn"
    : path === "/buy-crypto"
      ? "Buy & Sell Cryptocurrency | ExaEarn"
    : path === "/convert"
      ? "Convert Cryptocurrency | ExaEarn"
      : path.startsWith("/earn")
        ? "Earn Crypto Rewards & Staking | ExaEarn"
        : path.startsWith("/exaai")
          ? "ExaAI — Intelligent Crypto Trading & Automation | ExaEarn"
          : path === "/exacard"
              ? "ExaCard — Virtual & Physical Crypto Cards | ExaEarn"
              : path.startsWith("/exapay")
                ? "ExaPay — Digital Payments & Money Transfers | ExaEarn"
                : path === "/rewards"
                  ? "ExaEarn Rewards Hub — Campaigns, Tasks & Rewards"
                : page
            ? page.path === "/" ? tx(page.title) : `${tx(page.title)} | ExaEarn`
            : `${tx("Page not found.")} | ExaEarn`;
  document.title = title;
  const description = legalRouteSlugs[metadataPath] && page
    ? page.description
    : path === "/p2p"
    ? "Compare live peer-to-peer cryptocurrency advertisements from eligible ExaEarn merchants using available local payment methods."
    : path === "/gaming" || path === "/games"
      ? "Explore ExaEarn Web3 Gaming status, gaming assets, rewards and authenticated gaming access."
    : path === "/nft" || path.startsWith("/nft/")
      ? "Explore confirmed ExaEarn NFT collections and moderated active listings through the public NFT marketplace."
    : path === "/crowdfunding" || path.startsWith("/crowdfunding/")
      ? "Discover published ExaEarn crowdfunding campaigns, review funding terms and explore responsible project support."
    : path === "/agriculture" || path.startsWith("/agriculture/")
      ? "Explore verified agricultural projects, evidence-led participation controls and ExaEarn AgriTech transparency."
    : path === "/exaskills" || path.startsWith("/exaskills/")
      ? "Explore published ExaSkills courses, learning categories, course details and certificate verification through ExaEarn."
    : path === "/exatoken"
      ? "Explore ExaToken's pre-launch status, proposed tokenomics and verified contract source information."
    : path === "/affiliate"
      ? "Explore the ExaEarn Affiliate Programme, verified commission arrangements, partnership benefits and authenticated application flow."
    : path === "/bill-payment"
      ? "Explore ExaEarn bill-payment services, check live provider availability and review secure payment steps for supported everyday bills."
    : path === "/buy-crypto"
      ? "Buy or sell supported cryptocurrency through ExaEarn's clear, capability-driven purchase experience."
    : path === "/convert"
      ? "Exchange supported digital assets through ExaEarn's clear, protected Convert experience."
      : path.startsWith("/earn")
        ? "Explore supported cryptocurrency earning and staking products through ExaEarn."
        : path.startsWith("/exaai")
          ? "Explore governed AI-assisted trading strategies and automation through ExaEarn."
          : path === "/exacard"
            ? "Explore ExaCard virtual and physical card products, eligibility and supported controls."
            : path.startsWith("/exapay")
              ? "Explore ExaPay digital payments, money transfers, merchant services, bills and supported payment experiences."
              : path === "/rewards"
                ? "Explore verified ExaEarn reward activities, programme terms and authenticated reward experiences."
              : tx(page?.description || "Explore supported ExaEarn products and services.");
  document.querySelector('meta[name="description"]')?.setAttribute("content", description);
  document.querySelector('meta[property="og:title"]')?.setAttribute("content", title);
  document.querySelector('meta[property="og:description"]')?.setAttribute("content", description);
  document.querySelector('meta[property="og:url"]')?.setAttribute("content", `${SITE_ORIGIN}${localizedPath(language, path) || "/"}`);
  document.querySelector('meta[name="twitter:title"]')?.setAttribute("content", title);
  document.querySelector('meta[name="twitter:description"]')?.setAttribute("content", description);
  const structuredData = document.querySelector<HTMLScriptElement>('script[data-exaearn-organization]');
  if (structuredData) {
    structuredData.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "ExaEarn",
      url: SITE_ORIGIN,
      description,
      sameAs: socialProfiles.flatMap((profile) => profile.href ? [profile.href] : []),
    });
  }
  const canonical = `${SITE_ORIGIN}${localizedPath(language, metadataPath) || "/"}`;
  document.querySelector('link[rel="canonical"]')?.setAttribute("href", canonical);
  for (const link of document.head.querySelectorAll('link[rel="alternate"][hreflang]')) link.remove();
  for (const supported of completeLanguages) {
    const alternate = document.createElement("link");
    alternate.rel = "alternate";
    alternate.hreflang = supported.code;
    alternate.href = `${SITE_ORIGIN}${localizedPath(supported.code, metadataPath) || "/"}`;
    document.head.appendChild(alternate);
  }
  const defaultAlternate = document.createElement("link");
  defaultAlternate.rel = "alternate";
  defaultAlternate.hreflang = "x-default";
  defaultAlternate.href = `${SITE_ORIGIN}${localizedPath("en", path) || "/"}`;
  document.head.appendChild(defaultAlternate);
}

function App() {
  const { i18n: activeI18n } = useTranslation();
  const [, setLocationVersion] = useState(0);
  const path = routeFromPath(window.location.pathname).replace(/\/+$/, "") || "/";
  const language = normalizeLanguage(activeI18n.resolvedLanguage) || "en";
  useEffect(() => {
    const updateLocation = () => setLocationVersion((version) => version + 1);
    window.addEventListener("popstate", updateLocation);
    return () => window.removeEventListener("popstate", updateLocation);
  }, []);
  useEffect(() => { setPageMetadata(path); }, [path, language]);
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  if (path === "/") return <HomePage/>;
  if (path === "/careers" || path.startsWith("/careers/")) return <StandardShell><CareersPage apiUrl={apiUrl} siteHref={siteHref} routePath={path}/></StandardShell>;
  if (path === "/partners" || path.startsWith("/partners/")) return <StandardShell><PartnershipsPage apiUrl={apiUrl} siteHref={siteHref} routePath={path}/></StandardShell>;
  if (path === "/about" || path === "/about/") return <StandardShell><AboutPage appUrl={appUrl} siteHref={siteHref}/></StandardShell>;
  if (path === "/more") return <MorePage/>;
  if (path === "/spot") return <SpotTradingPage/>;
  if (path === "/services") return <MoreServicesPage/>;
  if (path === "/markets" || path.startsWith("/markets/")) return <MarketsPage/>;
  if (path === "/convert") return <PublicConvertPageRoute/>;
  if (path === "/buy-crypto") return <PublicBuyCryptoPageRoute/>;
  if (path === "/earn" || path.startsWith("/earn/")) return <PublicEarnPageRoute routePath={path}/>;
  if (path === "/exaai" || path.startsWith("/exaai/")) return <PublicExaAiPageRoute routePath={path}/>;
  if (path === "/exacard") return <PublicExaCardPageRoute/>;
  if (path === "/exapay" || path.startsWith("/exapay/")) return <PublicExaPayPageRoute routePath={path}/>;
  if (path === "/rewards") return <PublicRewardsPageRoute/>;
  if (path === "/gift-cards") return <PublicGiftCardsPageRoute />;
  if (path === "/copy-trading" || path.startsWith("/copy-trading/")) return <PublicCopyTradingPageRoute routePath={path}/>;
  if (path === "/p2p") return <PublicP2PPageRoute/>;
  if (path === "/bill-payment") return <PublicBillPaymentsPageRoute />;
  if (path === "/affiliate") return <PublicAffiliatePageRoute />;
  if (path === "/exatoken") return <PublicExaTokenPageRoute />;
  if (path === "/exaskills" || path.startsWith("/exaskills/")) return <PublicExaSkillsPageRoute routePath={path}/>;
  if (path === "/agriculture" || path.startsWith("/agriculture/")) return <PublicAgriculturePageRoute routePath={path}/>;
  if (path === "/crowdfunding" || path.startsWith("/crowdfunding/")) return <PublicCrowdfundingPageRoute routePath={path}/>;
  if (path === "/nft" || path.startsWith("/nft/")) return <PublicNFTPageRoute routePath={path}/>;
  if (path === "/gaming" || path === "/games") return <PublicGamingPageRoute />;
  if (path === "/products") return <ProductsPage/>;
  if (legalRouteSlugs[path]) return <StandardShell><LegalCentrePage apiUrl={apiUrl} siteHref={siteHref} slug={legalRouteSlugs[path]}/></StandardShell>;
  if (path === "/roadmap") return <StandardShell><RoadmapPage siteHref={siteHref} appUrl={appUrl}/></StandardShell>;
  if (path === "/institutional") return <InstitutionalPage/>;
  if (path === "/developers") return <DeveloperPage/>;
  if (path === "/listing") return <ListingPage/>;
  if (path === "/download") return <StandardShell><DownloadPage/></StandardShell>;
  if (path === "/mobile") return <MobileDownloadPage/>;
  if (productPages[path]) return <ProductPage data={productPages[path]}/>;
  if (path === "/support" || path.startsWith("/support/articles/")) return <StandardShell><SiteHelpCenter/></StandardShell>;
  if (path === "/fees") return <StandardShell><FeesPricingPage apiUrl={apiUrl} siteHref={siteHref} appUrl={appUrl}/></StandardShell>;
  if (path === "/security") return <StandardShell><SecurityCentrePage apiUrl={apiUrl} siteHref={siteHref} appUrl={appUrl}/></StandardShell>;
  if (path === "/status" || path.startsWith("/status/incidents/")) {
    const incidentSlug = path.startsWith("/status/incidents/") ? decodeURIComponent(path.slice("/status/incidents/".length)) : undefined;
    return <StandardShell><StatusPage apiUrl={apiUrl} siteHref={siteHref} incidentSlug={incidentSlug}/></StandardShell>;
  }
  return <StandardShell><section className="page-hero"><span>404</span><h1>{tx("Page not found.")}</h1><p>{tx("The page may have moved as ExaEarn's public website was reorganized.")}</p><a className="button button-primary" href={siteHref("/")}>{tx("Return home")}</a></section></StandardShell>;
}

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Website root element is missing");
const hot = import.meta.hot;
const root = hot?.data.root || createRoot(rootElement);
if (hot) {
  hot.dispose((data) => { data.root = root; });
}
void initializeI18n()
  .then(() => root.render(<StrictMode><I18nextProvider i18n={i18n}><><App/><SiteSupportWidget/></></I18nextProvider></StrictMode>))
  .catch((error: unknown) => {
    console.error("Website localization could not be initialized", error);
    root.render(<main role="alert">{tx("ExaEarn is temporarily unavailable. Please refresh the page.")}</main>);
  });

