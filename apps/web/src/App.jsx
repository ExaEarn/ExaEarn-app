import React, { lazy, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUp,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Coins,
  CreditCard,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  Gem,
  Gift,
  GraduationCap,
  HandCoins,
  Handshake,
  House,
  Leaf,
  LogOut,
  ShieldCheck,
  UserRound,
  Loader2,
  MoreHorizontal,
  Plus,
  ReceiptText,
  Search,
  Settings,
  Sparkles,
  Star,
  Wallet,
  X,
} from "lucide-react";
import { SERVICE_HUB_ROUTE } from "./pages/More/serviceHubRoute.js";
import Image from "./assets/Image";
import SplashScreen from "./components/SplashScreen";
import LanguageSwitcher from "./components/language/LanguageSwitcher.jsx";
import ProfileIdentity from "./components/profile/ProfileIdentity";
import { useAuth } from "./context/AuthContext";
import { useLanguage } from "./context/LanguageContext.jsx";
import { useWebSocketEvent } from "./services/webSocketService";
import useMarketData from "./components/market/useMarketData";
import newsData from "./data/news.json";
import Register from "./pages/auth/Register";
import { isLocalApiPreview } from "./config/apiConfig";
import DashboardCustomizer from "./features/dashboard/DashboardCustomizer";
import { defaultDashboardPreferences, loadDashboard, resetDashboard, saveDashboard } from "./features/dashboard/dashboardApi";
import UniversalHome from "./features/home/UniversalHome";
import MoneyHome from "./features/money/MoneyHome";
import BillPaymentsPage from "./features/money/BillPaymentsPage";
import ForYouFeed from "./features/home/ForYouFeed";
import { usePersonalizedContent } from "./features/home/usePersonalizedContent";
import { resolveHomeConfiguration } from "./features/home/homePersonalization";
import { readSecurityPreferences, SECURITY_PREFERENCES_EVENT } from "./security/securityPreferences";
import "./features/dashboard/dashboard.css";
import "./features/dashboard/criticalAlerts.css";
import "./styles/App.css";

const Game = lazy(() => import("./Game/Game"));
const Token = lazy(() => import("./Token/Token"));
const Giftcard = lazy(() => import("./Giftcard/Giftcard"));
const BuyGiftcard = lazy(() => import("./BuyGiftcard/BuyGiftcard"));
const NFTMarketplace = lazy(() => import("./NFTMarketplace/NFTMarketplace"));
const Campaigns = lazy(() => import("./Campaigns/Campaigns"));
const Agriculture = lazy(() => import("./pages/Agriculture/Agriculture"));
const AcquireShare = lazy(() => import("./pages/Agriculture/AcquireShare"));
const SubscriptionPage = lazy(() => import("./pages/Agriculture/SubscriptionPage"));
const ExaScout = lazy(() => import("./pages/ExaScout/ExaScout"));
const CreatePlayerProfile = lazy(() => import("./pages/ExaScout/CreatePlayerProfile"));
const ScoutTalentPage = lazy(() => import("./pages/ExaScout/ScoutTalentPage"));
const ViewPlayerProfile = lazy(() => import("./pages/ExaScout/ViewPlayerProfile"));
const HighlightPreviewPage = lazy(() => import("./pages/ExaScout/HighlightPreviewPage"));
const InitiateContractPage = lazy(() => import("./pages/ExaScout/InitiateContractPage"));
const EdTech = lazy(() => import("./pages/EdTech/EdTech"));
const BecomeEducator = lazy(() => import("./pages/EdTech/BecomeEducator"));
const ApplyScholarship = lazy(() => import("./pages/EdTech/ApplyScholarship"));
const CourseUpload = lazy(() => import("./pages/EdTech/CourseUpload"));
const InstructorWorkshop = lazy(() => import("./pages/EdTech/InstructorWorkshop"));
const InstructorDashboard = lazy(() => import("./pages/EdTech/InstructorDashboard"));
const StartLearningEarn = lazy(() => import("./pages/EdTech/StartLearningEarn"));
const UploadedCourses = lazy(() => import("./pages/EdTech/UploadedCourses"));
const StakingDashboard = lazy(() => import("./pages/staking/StakingDashboard.jsx"));
const P2PMarketplace = lazy(() => import("./pages/P2PMarketplace/P2PMarketplace"));
const CopyTradingPage = lazy(() => import("./pages/CopyTrading/CopyTradingPage"));
const Transactions = lazy(() => import("./pages/Transactions/Transactions"));
const Rewards = lazy(() => import("./pages/Rewards/Rewards"));
const Assets = lazy(() => import("./pages/Assets/Assets"));
const Crowdfunding = lazy(() => import("./pages/Crowdfunding/Crowdfunding"));
const CreateCampaignPage = lazy(() => import("./pages/Crowdfunding/CreateCampaignPage"));
const SupportCampaignPage = lazy(() => import("./pages/Crowdfunding/SupportCampaignPage"));
const ViewCampaignPage = lazy(() => import("./pages/Crowdfunding/ViewCampaignPage"));
const Login = lazy(() => import("./pages/auth/Login"));
const ForgotPassword = lazy(() => import("./pages/auth/ForgotPassword"));
const NeedHelp = lazy(() => import("./pages/auth/NeedHelp"));
const ForgotAccountAppeal = lazy(() => import("./pages/auth/ForgotAccountAppeal"));
const ResetPassword = lazy(() => import("./pages/auth/ResetPassword"));
const AccountRecoveryEntry = lazy(() => import("./pages/auth/AccountRecoveryEntry"));
const ProfilePage = lazy(() => import("./pages/Profile/ProfilePage"));
const ProfileAppearance = lazy(() => import("./pages/Profile/ProfileAppearance"));
const SettingsPage = lazy(() => import("./pages/Settings/SettingsPage"));
const LanguageRegionPage = lazy(() => import("./pages/Settings/LanguageRegionPage"));
const CurrencyPreferencePage = lazy(() => import("./pages/Settings/CurrencyPreferencePage"));
const MarketAnalyticsPage = lazy(() => import("./pages/Settings/MarketAnalyticsPage"));
const PaymentCurrencyPage = lazy(() => import("./pages/Settings/PaymentCurrencyPage"));
const PaymentMethodsPage = lazy(() => import("./pages/Settings/PaymentMethodsPage"));
const PhoneVerification = lazy(() => import("./pages/Security/PhoneVerification"));
const AddFundsPage = lazy(() => import("./pages/AddFunds/AddFundsPage"));
const Send = lazy(() => import("./pages/Send/Send"));
const Swap = lazy(() => import("./pages/Swap/Swap"));
const Withdraw = lazy(() => import("./pages/Withdraw/Withdraw"));
const FiatWithdrawalPage = lazy(() => import("./pages/Withdraw/FiatWithdrawalPage"));
const MorePage = lazy(() => import("./pages/More/ServicesHub"));
const ExaCardPage = lazy(() => import("./pages/ExaCard/ExaCardPage"));
const ExaPayMerchantPage = lazy(() => import("./pages/ExaPay/ExaPayMerchantPage"));
const ExaPayHomePage = lazy(() => import("./pages/ExaPay/ExaPayHomePage"));
const ExaPayOfflinePayPage = lazy(() => import("./pages/ExaPay/ExaPayOfflinePayPage"));
const ExaPayNearbyDevicesPage = lazy(() => import("./pages/ExaPay/ExaPayNearbyDevicesPage"));
const ExaPaySyncRedeemPage = lazy(() => import("./pages/ExaPay/ExaPaySyncRedeemPage"));
const ExaPayTransferDraftPage = lazy(() => import("./pages/ExaPay/ExaPayTransferDraftPage"));
const ExaPayPaymentReviewPage = lazy(() => import("./pages/ExaPay/ExaPayPaymentReviewPage"));
const ExaPayPaymentResultPage = lazy(() => import("./pages/ExaPay/ExaPayPaymentResultPage"));
const AITradingAssistantPage = lazy(() => import("./pages/AI/AITradingAssistantPage"));
const SupportCenter = lazy(() => import("./pages/Support/SupportCenter"));
const LiveSupportChat = lazy(() => import("./pages/Support/LiveSupportChat"));
const HelpSupportCenter = lazy(() => import("./pages/Support/IntegratedHelpCenter"));
const KYCVerification = lazy(() => import("./pages/KYC/KYCVerification"));
const ReferralProgram = lazy(() => import("./pages/Referral/ReferralProgram"));
const NotificationSettings = lazy(() => import("./pages/Notifications/NotificationSettings"));
const ActivityCenter = lazy(() => import("./pages/Notifications/ActivityCenter"));
const AboutExaEarn = lazy(() => import("./pages/About/AboutExaEarn"));
const SecurityCenter = lazy(() => import("./pages/Security/SecurityCenter"));
const ChangePassword = lazy(() => import("./pages/Security/ChangePassword"));
const ActivityLogs = lazy(() => import("./pages/Security/ActivityLogs"));
const Market = lazy(() => import("./pages/market/Market"));
const CryptoMarkets = lazy(() => import("./pages/market/CryptoMarkets"));
const Trade = lazy(() => import("./pages/trade/Trade"));
const ResponsiveMarketPage = lazy(() => import("./pages/market/ResponsiveMarketPage"));
const ResponsiveTradePage = lazy(() => import("./pages/trade/ResponsiveTradePage"));
const ResponsiveAssetsPage = lazy(() => import("./pages/Assets/ResponsiveAssetsPage"));
const Futures = lazy(() => import("./pages/futures/Futures"));
const Options = lazy(() => import("./pages/futures/Options"));
const SmartMoney = lazy(() => import("./pages/futures/SmartMoney"));
const Margin = lazy(() => import("./pages/margin/Margin"));
const InstitutionalHub = lazy(() => import("./pages/Institutional/InstitutionalHub"));
const ExaLaunchApp = lazy(() => import("./pages/ExaLaunch/ExaLaunchApp"));

function AnimatedCounter({ end = 125480, duration = 0.8 }) {
  const target = Number(end);
  const [count, setCount] = useState(Number.isFinite(target) ? 0 : 0);

  useEffect(() => {
    if (!Number.isFinite(target)) {
      setCount(0);
      return;
    }

    setCount(0);
    let startTime;
    const animate = (currentTime) => {
      if (!startTime) startTime = currentTime;
      const elapsed = (currentTime - startTime) / 1000;
      const progress = Math.min(elapsed / duration, 1);
      setCount(Math.floor(progress * target));

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }, [end, duration, target]);

  if (!Number.isFinite(target)) {
    return String(end);
  }

  return `$${count.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function rewardDeviceFingerprint() {
  const storageKey = "exaearn_reward_device";
  try {
    const existing = localStorage.getItem(storageKey);
    if (existing) return existing;

    const value = crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    localStorage.setItem(storageKey, value);
    return value;
  } catch {
    return "browser-session";
  }
}

function DailyRewardCard({ progress, loading, claiming, onClaim, onOpen }) {
  const current = progress?.available_points ?? 0;
  const target = progress?.redemption_target_points ?? 5000;
  const percentage = Math.min(100, Math.max(0, progress?.progress_percentage ?? (current / target) * 100));
  const radius = 15;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentage / 100) * circumference;

  return (
    <div
      role="button"
      tabIndex={0}
      className="daily-reward-card"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      aria-label="Open daily rewards"
    >
      <span className="reward-streak">
        <Flame className="reward-flame" size={17} aria-hidden="true" />
        <span>{progress?.current_streak ?? 0} Day Streak</span>
      </span>
      <span className="reward-points">{Number(current).toLocaleString()} Points</span>
      <span className="reward-ring" aria-hidden="true">
        <svg viewBox="0 0 40 40">
          <circle cx="20" cy="20" r={radius} />
          <circle cx="20" cy="20" r={radius} style={{ strokeDasharray: circumference, strokeDashoffset }} />
        </svg>
      </span>
      <span className="reward-progress">Progress to 5 USDT</span>
      <span
        role="button"
        tabIndex={0}
        className="reward-claim"
        onClick={(event) => {
          event.stopPropagation();
          onClaim();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.stopPropagation();
            onClaim();
          }
        }}
      >
        {claiming ? <Loader2 className="reward-spin" size={14} aria-hidden="true" /> : loading ? "Sync" : "Claim"}
      </span>
    </div>
  );
}

function DailyRewardModal({ progress, history, lastReward, onClose, onClaim, onOpenMystery, onRedeem, busy }) {
  const checkins = history?.checkins ?? [];
  const probabilities = history?.daily_probabilities ?? [];
  const mystery = history?.mystery_probabilities ?? [];

  return (
    <div className="reward-modal-backdrop" role="presentation" onClick={onClose}>
      <section className="reward-modal" role="dialog" aria-modal="true" aria-label="Daily rewards" onClick={(event) => event.stopPropagation()}>
        <div className="reward-modal-head">
          <div>
            <p className="reward-kicker">Daily Check-in</p>
            <h2>Reward Engine</h2>
          </div>
          <button type="button" className="reward-close" onClick={onClose} aria-label="Close rewards">
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="reward-modal-grid">
          <div className="reward-balance-panel">
            <div className="reward-box-visual">
              <Gift size={30} aria-hidden="true" />
              <span />
            </div>
            <p>{Number(progress?.available_points ?? 0).toLocaleString()} / {Number(progress?.redemption_target_points ?? 5000).toLocaleString()} Points</p>
            <div className="reward-bar"><span style={{ width: `${progress?.progress_percentage ?? 0}%` }} /></div>
            <small>{progress?.estimated_days_to_redeem ?? 0} estimated days to 5 USDT trading credit</small>
            {lastReward ? <strong>+{lastReward} points earned</strong> : null}
          </div>

          <div className="reward-actions-panel">
            <button type="button" className="reward-primary-action" onClick={onClaim} disabled={busy}>
              {busy ? <Loader2 className="reward-spin" size={15} aria-hidden="true" /> : <Flame size={15} aria-hidden="true" />}
              Claim Today
            </button>
            <button type="button" className="reward-secondary-action" onClick={onOpenMystery} disabled={busy || !progress?.mystery_box_available}>
              <Sparkles size={15} aria-hidden="true" />
              Open Mystery Box
            </button>
            <button type="button" className="reward-secondary-action" onClick={onRedeem} disabled={busy || (progress?.available_points ?? 0) < 5000}>
              <Wallet size={15} aria-hidden="true" />
              Redeem Credit
            </button>
          </div>
        </div>

        <div className="reward-history-strip">
          {Array.from({ length: 7 }).map((_, index) => {
            const active = index < (progress?.current_streak ?? 0);
            return <span key={index} className={active ? "active" : ""}>{index + 1}</span>;
          })}
        </div>

        <div className="reward-detail-grid">
          <div>
            <h3>Recent Rewards</h3>
            <div className="reward-list">
              {checkins.slice(0, 5).map((item) => (
                <p key={`${item.checkin_date}-${item.streak_day}`}>
                  <span>Day {item.streak_day}</span>
                  <strong>+{item.reward_points}</strong>
                </p>
              ))}
              {!checkins.length ? <p><span>No claims yet</span><strong>0</strong></p> : null}
            </div>
          </div>
          <div>
            <h3>Reward Odds</h3>
            <div className="reward-odds">
              {probabilities.slice(0, 4).map((item) => <span key={item.points}>{item.points}p</span>)}
              {mystery.slice(0, 3).map((item) => <span key={`m-${item.points}`}>{item.points}p box</span>)}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

const features = [
  { name: "Gift Cards", image: Image.giftcard, icon: Gift, tone: "gold" },
  { name: "Earn", image: Image.xrp, icon: Coins, tone: "cyan" },
  { name: "Games", image: Image.games, icon: Gamepad2, tone: "violet" },
  { name: "NFT Market", image: Image.nft, icon: Gem, tone: "blue" },
  { name: "Crowdfund", image: Image.crowdfund, icon: HandCoins, tone: "gold" },
  { name: "Agritech", image: Image.agriculture, icon: Leaf, tone: "green" },
  { name: "ExaSkills", image: Image.edu, icon: GraduationCap, tone: "cyan" },
  { name: "More", image: Image.more, icon: MoreHorizontal, tone: "violet" },
];
const ecosystemFeatureMap = {
  earn: "Earn",
  giftcards: "Gift Cards",
  games: "Games",
  nft_marketplace: "NFT Market",
  crowdfund: "Crowdfund",
  agritech: "Agritech",
  exaskills: "ExaSkills",
  exalaunch: "ExaLaunch",
};

const ecosystemClassMap = {
  crypto_exchange: "exchange",
  exaai: "ai",
  earn: "earn",
  giftcards: "giftcards",
  games: "games",
  exaskills: "skills",
  crowdfund: "crowdfund",
  nft_marketplace: "nft",
  agritech: "agritech",
  exalaunch: "launch",
};

const marketAssets = [
  { symbol: "BTC", pair: "BTC/USDT", price: "$102,840", change: "+2.84%", heat: "hot" },
  { symbol: "ETH", pair: "ETH/USDT", price: "$5,418", change: "+1.37%", heat: "warm" },
  { symbol: "XRP", pair: "XRP/USDT", price: "$2.92", change: "+4.61%", heat: "hot" },
  { symbol: "SOL", pair: "SOL/USDT", price: "$238.70", change: "-0.42%", heat: "cool" },
  { symbol: "EXA", pair: "EXA/USDT", price: "$0.84", change: "+8.20%", heat: "hot" },
];

const HOME_MARKET_SELECTION_KEY = "exaearn.dashboard.marketPairs";
const HOME_MARKET_FAVORITES_KEY = "exaearn.dashboard.favoriteMarketPairs";
const DEFAULT_HOME_MARKET_PAIR_KEYS = marketAssets.map((asset) => asset.pair);
const DEFAULT_HOME_MARKET_FAVORITES = ["BTC/USDT", "XRP/USDT"];

function readStoredArray(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : null;
  } catch {
    return null;
  }
}

function writeStoredArray(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Local dashboard personalization is best effort.
  }
}

function formatMarketPrice(value) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return "--";
  if (numericValue >= 1000) return numericValue.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (numericValue >= 1) return numericValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return numericValue.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 6 });
}

function normalizeNotifications(payload) {
  const source = payload?.data?.data || payload?.data || payload?.notifications || [];
  return Array.isArray(source) ? source : [];
}

function isUnreadNotification(notification) {
  return notification?.status && notification.status !== "read";
}

function formatNotificationTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function getAuthPageFromLocation() {
  try {
    const params = new URLSearchParams(window.location.search);
    const authParam = params.get("auth")?.toLowerCase();
    const pathname = window.location.pathname.toLowerCase().replace(/\/+$/, "");
    const routeSegment = pathname.split("/").filter(Boolean).at(-1);

    if (authParam === "register" || routeSegment === "register" || routeSegment === "signup" || routeSegment === "registe") {
      return "register";
    }

    return "login";
  } catch {
    return "login";
  }
}

function getAuthRoutePrefix() {
  const segments = window.location.pathname.split("/").filter(Boolean);
  const lastSegment = segments.at(-1)?.toLowerCase();
  const authSegments = new Set(["login", "signin", "register", "signup", "registe"]);

  if (authSegments.has(lastSegment)) {
    segments.pop();
  }

  return segments.length ? `/${segments.join("/")}` : "";
}

function getAuthUrl(page) {
  const prefix = getAuthRoutePrefix();

  if (page === "register") {
    return `${prefix}/register`;
  }

  if (page === "login") {
    return `${prefix}/login`;
  }

  return null;
}

function getInitialCurrentPageFromLocation() {
  try {
    const segments = window.location.pathname.split("/").filter(Boolean).map((segment) => segment.toLowerCase());
    const lastSegment = segments.at(-1);
    if (segments.includes("launchpad")) return "launchpad";
    if (segments.includes("staking")) return "staking";
    if (segments.includes("exaai")) return "aiAssistant";
    if (segments.includes("exacard")) return "exacard";
    if (segments.includes("exapay")) return "exapay";
    if (segments.includes("copy-trading")) return "copyTrading";
    if (segments.includes("crowdfunding") && segments.includes("create")) return "createCampaign";
    if (segments.includes("crowdfunding")) return "crowdfunding";
    if (segments.includes("agriculture")) return "agriculture";
    if (segments.includes("exaskills")) return "edtech";
    if (segments.includes("nft")) return "nftMarketplace";
    if (segments.includes("games")) return "game";
    if (segments.includes("referral")) return "referralProgram";
    if (segments.includes("rewards")) return "rewards";
    if (lastSegment === "convert") return "swap";
    if (lastSegment === "buy-crypto") return "addFunds";
    return "home";
  } catch {
    return "home";
  }
}

function getExaPayReturnParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("returnTo") !== "/exapay") return null;
    const mode = params.get("mode")?.trim().toLowerCase() || "";
    const asset = params.get("asset")?.trim().toUpperCase() || "";
    const amount = params.get("amount")?.trim() || "";
    const recipient = params.get("recipient")?.trim() || "";
    if (!["send", "receive", "scan", "merchant", "offline", "bills"].includes(mode)) return null;
    if (asset && !/^[A-Z0-9]{2,12}$/.test(asset)) return null;
    if (amount && (!/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0)) return null;
    if (recipient && !/^[A-Za-z0-9._-]{3,30}$/.test(recipient)) return null;
    return { mode, asset, amount, recipient };
  } catch {
    return null;
  }
}

function getExaCardReturnParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("returnTo") !== "/exacard") return null;
    const product = params.get("product")?.trim().toUpperCase() || "";
    if (!/^[A-Z0-9_]{2,32}$/.test(product)) return null;
    return { product };
  } catch {
    return null;
  }
}

function getExaAiReturnParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("returnTo") !== "/exaai") return null;
    const strategy = params.get("strategy")?.trim() || "";
    const plan = params.get("plan")?.trim().toLowerCase() || "";
    if (strategy && !/^[a-z0-9][a-z0-9_-]{1,99}$/i.test(strategy)) return null;
    if (plan && !/^[a-z0-9_-]{1,32}$/i.test(plan)) return null;
    return { strategy, plan };
  } catch {
    return null;
  }
}

function getEarnReturnParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("returnTo") !== "/earn") return null;
    const product = params.get("product")?.trim() || "";
    const asset = params.get("asset")?.trim().toUpperCase() || "";
    const amount = params.get("amount")?.trim() || "";
    const duration = params.get("duration")?.trim().toLowerCase() || "";
    const validSlug = /^[a-z0-9][a-z0-9_-]{1,99}$/i.test(product);
    const validAsset = /^[A-Z0-9]{2,12}$/.test(asset);
    const validAmount = /^\d+(?:\.\d{1,18})?$/.test(amount) && Number(amount) > 0;
    if (!product) return { product: null, asset: null, amount: null, duration: null };
    if (!validSlug || !validAsset || !validAmount || !duration) return null;
    return { product, asset, amount, duration };
  } catch {
    return null;
  }
}

function getBuyCryptoReturnParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("returnTo") !== "/buy-crypto") return null;

    const direction = params.get("direction")?.toLowerCase();
    const fiat = params.get("fiat")?.trim().toUpperCase() || "";
    const crypto = params.get("crypto")?.trim().toUpperCase() || "";
    const amount = params.get("amount")?.trim() || "";
    const paymentMethod = params.get("paymentMethod")?.trim() || "";
    const validCode = (code) => /^[A-Z0-9]{2,12}$/.test(code);
    const validAmount = /^\d+(?:\.\d{1,18})?$/.test(amount) && Number(amount) > 0;

    if (!["buy", "sell"].includes(direction) || !validCode(fiat) || !validCode(crypto) || !validAmount) return null;
    return { direction, fiat, crypto, amount, paymentMethod };
  } catch {
    return null;
  }
}

function getConvertReturnParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("returnTo") !== "/convert") return null;

    const from = params.get("from")?.trim().toUpperCase() || "";
    const to = params.get("to")?.trim().toUpperCase() || "";
    const amount = params.get("amount")?.trim() || "";
    const mode = params.get("mode")?.trim().toLowerCase() || "";
    const validCode = (code) => /^[A-Z0-9]{2,12}$/.test(code);
    const validAmount = /^\d+(?:\.\d{1,18})?$/.test(amount) && Number(amount) > 0;

    if (!validCode(from) || !validCode(to) || !validAmount || mode !== "instant") return null;
    return { fromCode: from, toCode: to, amount, mode };
  } catch {
    return null;
  }
}

function getBillPaymentsReturnParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("returnTo") !== "/bill-payment") return null;

    const categoryId = params.get("billCategory")?.trim().toLowerCase() || "";
    const amount = params.get("billAmount")?.trim() || "";
    const validCategories = new Set([
      "airtime", "mobile-data", "electricity", "cable-tv", "internet", "water",
      "education", "transportation", "government", "insurance", "healthcare",
      "betting", "waste", "other",
    ]);
    const validAmount = amount === "" || (/^\d{1,12}(?:\.\d{1,2})?$/.test(amount) && Number(amount) > 0);

    if (!validCategories.has(categoryId) || !validAmount) return null;
    return { categoryId, amount };
  } catch {
    return null;
  }
}

export default function App() {
  const { user, setUser, logout, apiBaseUrl, request, setSupportWidgetHidden } = useAuth();
  const personalizedContent = usePersonalizedContent(request, Boolean(user));
  const { t } = useLanguage();
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [authPage, setAuthPageState] = useState(getAuthPageFromLocation);
  const [portfolioValue, setPortfolioValue] = useState("0");
  const [securityPreferences, setSecurityPreferences] = useState(() => readSecurityPreferences().preferences);
  const [portfolioRevealed, setPortfolioRevealed] = useState(false);
  const [portfolioCurrency, setPortfolioCurrency] = useState("USDT");
  const [portfolioDayPnl, setPortfolioDayPnl] = useState(null);
  const [portfolioDayPnlPercent, setPortfolioDayPnlPercent] = useState(null);
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [portfolioError, setPortfolioError] = useState("");
  const [earnApy, setEarnApy] = useState(null);
  const [showSplash, setShowSplash] = useState(false);
  const [currentPage, setCurrentPage] = useState(getInitialCurrentPageFromLocation);
  const [exaAiPreset, setExaAiPreset] = useState(null);
  const [stakingPreset, setStakingPreset] = useState(null);
  const [exaCardPreset, setExaCardPreset] = useState("");
  const [billPaymentsReturnPage, setBillPaymentsReturnPage] = useState("home");
  const [billPaymentsPreset, setBillPaymentsPreset] = useState(null);
  const [addFundsReturnPage, setAddFundsReturnPage] = useState("home");
  const [sendReturnPage, setSendReturnPage] = useState("home");
  const [sendInitialAsset, setSendInitialAsset] = useState(null);
  const [sendQrPrefill, setSendQrPrefill] = useState(null);
  const [homeMode, setHomeMode] = useState("exchange");
  const [moneyHomeVisited, setMoneyHomeVisited] = useState(false);
  const [moneyTab, setMoneyTab] = useState("Home");
  const [exapayOfflineMethod, setExapayOfflineMethod] = useState("bluetooth");
  const [exapayTransferMode, setExapayTransferMode] = useState("online");
  const [exapayTransferReturnPage, setExapayTransferReturnPage] = useState("exapay");
  const [exapayPaymentDraft, setExapayPaymentDraft] = useState(null);
  const [exapayPaymentResult, setExapayPaymentResult] = useState(null);
  const [exapayReviewReturnPage, setExapayReviewReturnPage] = useState("exapay");
  const [transactionsReturnPage, setTransactionsReturnPage] = useState("home");
  const [p2pInitialSide, setP2pInitialSide] = useState("buy");
  const [showGiftcardChoice, setShowGiftcardChoice] = useState(false);
  const [activeNewsIndex, setActiveNewsIndex] = useState(0);
  const [selectedCourseUpload, setSelectedCourseUpload] = useState("web3-fundamentals");
  const [selectedCampaignId, setSelectedCampaignId] = useState("cmp-1");
  const [selectedPlayerId, setSelectedPlayerId] = useState("st-1");
  const [selectedAgriProjectId, setSelectedAgriProjectId] = useState(null);
  const [sportsReturnPage, setSportsReturnPage] = useState("exascout");
  const [referralReturnPage, setReferralReturnPage] = useState("home");
  const [helpReturnPage, setHelpReturnPage] = useState("home");
  const [chatReturnPage, setChatReturnPage] = useState("supportCenter");
  const [activityLogsReturnPage, setActivityLogsReturnPage] = useState("profile");
  const [securityReturnPage, setSecurityReturnPage] = useState("settings");
  const [tradeNavigation, setTradeNavigation] = useState({ pair: null, side: "buy", returnPage: "home" });
  const [passwordReturnPage, setPasswordReturnPage] = useState("profile");
  const [rewardProgress, setRewardProgress] = useState(null);
  const [rewardHistory, setRewardHistory] = useState(null);
  const [rewardModalOpen, setRewardModalOpen] = useState(false);
  const [rewardLoading, setRewardLoading] = useState(false);
  const [rewardBusy, setRewardBusy] = useState(false);
  const [lastReward, setLastReward] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationError, setNotificationError] = useState("");
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [dashboardPreferences, setDashboardPreferences] = useState(defaultDashboardPreferences);
  const [dashboardState, setDashboardState] = useState({});
  const [dashboardCriticalAlerts, setDashboardCriticalAlerts] = useState([]);
  const [dashboardCustomizerOpen, setDashboardCustomizerOpen] = useState(false);
  const [dashboardPreferenceBusy, setDashboardPreferenceBusy] = useState(false);
  const localApiPreview = isLocalApiPreview();
  const [notificationLoading, setNotificationLoading] = useState(false);
  const { pairs: livePairs, setPairs: setLivePairs, loading: marketLoading, offline: marketOffline, refresh: refreshMarkets } = useMarketData({ enabled: Boolean(user) });
  const [homeMarketFilter, setHomeMarketFilter] = useState("Top");
  const [homeMarketPickerOpen, setHomeMarketPickerOpen] = useState(false);
  const [homeMarketSearch, setHomeMarketSearch] = useState("");

  useEffect(() => {
    setHomeMode("exchange");
    setMoneyHomeVisited(false);
    setMoneyTab("Home");
  }, [user?.id]);

  useEffect(() => {
    setSupportWidgetHidden(authPage === "login" || (Boolean(user) && currentPage === "home"));
  }, [authPage, currentPage, setSupportWidgetHidden, user]);

  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("returnTo") === "/crowdfunding/create") {
      setCurrentPage("createCampaign");
      window.history.replaceState({}, "", "/crowdfunding/create");
      return;
    }
    if (params.get("returnTo") === "/crowdfunding") {
      setCurrentPage("crowdfunding");
      const campaignId = params.get("campaignId");
      if (campaignId) setSelectedCampaignId(campaignId);
      window.history.replaceState({}, "", "/crowdfunding");
      return;
    }
    if (params.get("returnTo") === "/crowdfunding/support") {
      const campaignId = params.get("campaignId");
      if (campaignId) {
        setSelectedCampaignId(campaignId);
        setCurrentPage("supportCampaign");
        window.history.replaceState({}, "", "/crowdfunding");
        return;
      }
    }
    if (params.get("returnTo") === "/agriculture/project") {
      const projectId = params.get("projectId");
      if (projectId) setSelectedAgriProjectId(projectId);
      setCurrentPage(projectId ? "acquireShare" : "agriculture");
      window.history.replaceState({}, "", "/agriculture");
      return;
    }
    if (params.get("returnTo") === "/exaskills/instructor") {
      setCurrentPage("edtech");
      window.history.replaceState({}, "", "/exaskills");
      return;
    }
    if (params.get("returnTo") === "/exaskills" || params.get("returnTo")?.startsWith("/exaskills/")) {
      const returnTo = params.get("returnTo");
      setCurrentPage("edtech");
      window.history.replaceState({}, "", returnTo);
      return;
    }
    if (params.get("returnTo") === "/token") {
      setCurrentPage("token");
      window.history.replaceState({}, "", "/token");
      return;
    }
    const exaPayParams = getExaPayReturnParams();
    if (exaPayParams) {
      if (exaPayParams.mode === "send") {
        const amountMinor = Math.round(Number(exaPayParams.amount || "0") * 100);
        const username = exaPayParams.recipient || "recipient";
        setExapayPaymentDraft({
          idempotencyKey: `exapay-public-${Date.now()}`,
          reference: `PAY-${Date.now()}`,
          channel: "online",
          sourceAccount: { label: "ExaEarn Wallet" },
          recipient: {
            id: `entered:${username.toLowerCase()}`,
            displayName: `@${username}`,
            username,
            initials: username.slice(0, 2).toUpperCase(),
            verification: "user-entered",
          },
          amountMinor,
          feeMinor: null,
          asset: { symbol: exaPayParams.asset === "USDT" ? "simUSDT" : exaPayParams.asset || "simUSDT", precision: 2 },
          message: "",
          createdAt: Date.now(),
          expiresAt: null,
          simulation: true,
        });
        setExapayTransferMode("online");
        setExapayTransferReturnPage("exapay");
        setCurrentPage("exapayTransferDraft");
      } else if (exaPayParams.mode === "scan") {
        setExapayTransferMode("qr");
        setExapayTransferReturnPage("exapay");
        setCurrentPage("exapayTransferDraft");
      } else if (exaPayParams.mode === "merchant") {
        setCurrentPage("exapayMerchant");
      } else if (exaPayParams.mode === "offline") {
        setExapayOfflineMethod("bluetooth");
        setCurrentPage("exapayOffline");
      } else if (exaPayParams.mode === "bills") {
        setCurrentPage("billPayments");
      } else {
        setCurrentPage("exapay");
      }
      window.history.replaceState({}, "", "/exapay");
      return;
    }

    const simpleReturnRoutes = {
      "/exaai": "aiAssistant",
      "/exacard": "exacard",
      "/exapay": "exapay",
      "/earn": "staking",
      "/buy-crypto": "addFunds",
      "/convert": "swap",
      "/bill-payment": "billPayments",
    };
    const simpleReturnPage = simpleReturnRoutes[params.get("returnTo")];
    if (simpleReturnPage) {
      setCurrentPage(simpleReturnPage);
      window.history.replaceState({}, "", params.get("returnTo"));
      return;
    }

    const returnTo = params.get("returnTo");
    if (returnTo === "/copy-trading") {
      setCurrentPage("copyTrading");
      window.history.replaceState({}, "", "/copy-trading");
      return;
    }
    if (returnTo === "/agriculture") {
      setCurrentPage("agriculture");
      window.history.replaceState({}, "", "/agriculture");
      return;
    }
    if (returnTo === "/exaskills") {
      setCurrentPage("edtech");
      window.history.replaceState({}, "", "/exaskills");
      return;
    }
    if (returnTo === "/referral") {
      setReferralReturnPage("home");
      setCurrentPage("referralProgram");
      window.history.replaceState({}, "", "/referral");
      return;
    }

    const exaCardParams = getExaCardReturnParams();
    if (exaCardParams) {
      setExaCardPreset(exaCardParams.product);
      setCurrentPage("exacard");
      window.history.replaceState({}, "", "/exacard");
      return;
    }

    const exaAiParams = getExaAiReturnParams();
    if (exaAiParams) {
      setExaAiPreset(exaAiParams);
      setCurrentPage("aiAssistant");
      window.history.replaceState({}, "", "/exaai");
      return;
    }

    const earnParams = getEarnReturnParams();
    if (earnParams) {
      if (earnParams.product) {
        setStakingPreset({
          productSlug: earnParams.product,
          amount: earnParams.amount,
        });
        window.history.replaceState({}, "", `/staking/products/${encodeURIComponent(earnParams.product)}`);
      } else {
        setStakingPreset(null);
        window.history.replaceState({}, "", "/staking");
      }
      setCurrentPage("staking");
      return;
    }

    const billPaymentsParams = getBillPaymentsReturnParams();
    if (billPaymentsParams) {
      setBillPaymentsPreset(billPaymentsParams);
      setBillPaymentsReturnPage("home");
      setCurrentPage("billPayments");
      const billPaymentPath = window.location.pathname.replace(/\/(login|register)\/?$/i, "/bill-payment");
      window.history.replaceState({}, "", billPaymentPath);
      return;
    }

    const buyCryptoParams = getBuyCryptoReturnParams();
    if (buyCryptoParams) {
      try {
        if (buyCryptoParams.direction === "buy") {
          window.localStorage.setItem("exaearn_buy_crypto_preset", JSON.stringify({
            direction: buyCryptoParams.direction,
            fiatCode: buyCryptoParams.fiat,
            cryptoCode: buyCryptoParams.crypto,
            amount: buyCryptoParams.amount,
            paymentMethodId: buyCryptoParams.paymentMethod,
          }));
          setCurrentPage("addFunds");
        } else {
          window.localStorage.setItem("exaearn_convert_preset", JSON.stringify({
            fromCode: buyCryptoParams.crypto,
            toCode: buyCryptoParams.fiat,
            amount: buyCryptoParams.amount,
            mode: "instant",
          }));
          setCurrentPage("swap");
        }
      } catch {
        // The URL parameters remain available for the current navigation.
      }
      const buyCryptoPath = window.location.pathname.replace(/\/(login|register)\/?$/i, "/buy-crypto");
      window.history.replaceState({}, "", buyCryptoPath);
      return;
    }

    const convertParams = getConvertReturnParams();
    if (!convertParams) return;

    try {
      window.localStorage.setItem("exaearn_convert_preset", JSON.stringify({
        fromCode: convertParams.fromCode,
        toCode: convertParams.toCode,
        amount: convertParams.amount,
        mode: convertParams.mode,
      }));
    } catch {
      // The URL parameters remain available for the current navigation.
    }

    setCurrentPage("swap");
    const convertPath = window.location.pathname.replace(/\/(login|register)\/?$/i, "/convert");
    window.history.replaceState({}, "", convertPath);
  }, [user]);

  const changeHomeMode = (mode) => {
    if (mode === "money") setMoneyHomeVisited(true);
    setHomeMode(mode);
  };

  useEffect(() => {
    const handleSupportNavigate = (event) => {
      const page = event.detail?.page;
      if (!['supportCenter', 'helpSupportCenter', 'liveSupportChat'].includes(page)) return;
      setHelpReturnPage(currentPage);
      setCurrentPage(page);
    };
    window.addEventListener("exaearn:support:navigate", handleSupportNavigate);
    return () => window.removeEventListener("exaearn:support:navigate", handleSupportNavigate);
  }, [currentPage]);

  useEffect(() => {
    const updatePreferences = (event) => {
      setSecurityPreferences(event.detail || readSecurityPreferences().preferences);
      setPortfolioRevealed(false);
    };
    const updateStoredPreferences = (event) => {
      if (event.key === "exaearn-security-preferences-v1") {
        setSecurityPreferences(readSecurityPreferences().preferences);
        setPortfolioRevealed(false);
      }
    };
    const hideWhileBackgrounded = () => {
      if (document.visibilityState !== "visible") setPortfolioRevealed(false);
    };
    window.addEventListener(SECURITY_PREFERENCES_EVENT, updatePreferences);
    window.addEventListener("storage", updateStoredPreferences);
    document.addEventListener("visibilitychange", hideWhileBackgrounded);
    return () => {
      window.removeEventListener(SECURITY_PREFERENCES_EVENT, updatePreferences);
      window.removeEventListener("storage", updateStoredPreferences);
      document.removeEventListener("visibilitychange", hideWhileBackgrounded);
    };
  }, []);
  const [homeMarketPairKeys, setHomeMarketPairKeys] = useState(() => readStoredArray(HOME_MARKET_SELECTION_KEY) ?? DEFAULT_HOME_MARKET_PAIR_KEYS);
  const [homeMarketFavoriteKeys, setHomeMarketFavoriteKeys] = useState(() => readStoredArray(HOME_MARKET_FAVORITES_KEY) ?? DEFAULT_HOME_MARKET_FAVORITES);
  const isAuthenticated = Boolean(user);
  const showAiQuickLaunch = isAuthenticated && ["trade", "futures", "options", "smartMoney"].includes(currentPage);
  const unreadNotificationCount = useMemo(
    () => notifications.filter(isUnreadNotification).length,
    [notifications]
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    loadDashboard(request, Boolean(user?.demo)).then((payload) => {
      if (active) {
        setDashboardPreferences(payload?.preferences || defaultDashboardPreferences);
        setDashboardState(payload?.state || {});
        setDashboardCriticalAlerts(payload?.critical_alerts || []);
      }
    });
    return () => { active = false; };
  }, [isAuthenticated, request, user?.demo]);

  const persistDashboardPreferences = async (next) => {
    setDashboardPreferenceBusy(true);
    setDashboardPreferences(next);
    setDashboardCustomizerOpen(false);
    try {
      const saved = await saveDashboard(request, next, Boolean(user?.demo));
      setDashboardPreferences(saved);
    } finally {
      setDashboardPreferenceBusy(false);
    }
  };
  const homeConfiguration = useMemo(() => resolveHomeConfiguration(dashboardPreferences), [dashboardPreferences]);

  const restoreDefaultDashboard = async () => {
    setDashboardPreferenceBusy(true);
    setDashboardPreferences(defaultDashboardPreferences);
    setDashboardCustomizerOpen(false);
    try {
      setDashboardPreferences(await resetDashboard(request, Boolean(user?.demo)));
    } finally {
      setDashboardPreferenceBusy(false);
    }
  };

  const openP2PPage = useCallback((side = "buy") => {
    setP2pInitialSide(side === "sell" ? "sell" : "buy");
    setCurrentPage("p2pMarketplace");
  }, []);

  const openBillPayments = useCallback((returnPage = "home") => {
    setBillPaymentsReturnPage(returnPage);
    setCurrentPage("billPayments");
  }, []);

  const openAddFunds = useCallback((returnPage = "home") => {
    setAddFundsReturnPage(returnPage);
    setCurrentPage("addFunds");
  }, []);

  const openSendPage = useCallback((returnPage = "home", initialAsset = null, qrPrefill = null) => {
    setSendReturnPage(returnPage);
    setSendInitialAsset(initialAsset);
    setSendQrPrefill(qrPrefill);
    setCurrentPage("send");
  }, []);

  const openTradePage = useCallback((pair = null, side = "buy", returnPage = "home") => {
    setTradeNavigation({ pair, side: side === "sell" ? "sell" : "buy", returnPage });
    setCurrentPage("trade");
  }, []);

  const openExapayTransferDraft = useCallback((mode = "online", returnPage = "exapay") => {
    setExapayPaymentDraft(null);
    setExapayPaymentResult(null);
    setSendQrPrefill(null);
    setExapayTransferMode(mode);
    setExapayTransferReturnPage(returnPage);
    setCurrentPage("exapayTransferDraft");
  }, []);

  const navigateHomePage = useCallback((page) => {
    if (page === "billPayments") {
      openBillPayments("home");
    } else if (page === "addFunds") {
      openAddFunds("home");
    } else if (page === "trade") {
      openTradePage(null, "buy", "home");
    } else if (page === "send") {
      openSendPage("home");
    } else {
      setCurrentPage(page);
    }
  }, [openAddFunds, openBillPayments, openSendPage, openTradePage]);

  const setAuthPage = useCallback((page) => {
    setAuthPageState(page);

    const nextUrl = getAuthUrl(page);
    if (!nextUrl || window.location.pathname === nextUrl) {
      return;
    }

    window.history.pushState({ authPage: page }, "", nextUrl);
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      setAuthPageState(getAuthPageFromLocation());
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const primaryDashboardInterest = dashboardPreferences?.mode === "personalized"
    ? dashboardPreferences.primary_interest || dashboardPreferences.selected_interests?.[0] || null
    : null;
  const primaryEcosystemClass = ecosystemClassMap[primaryDashboardInterest] || "default";
  const isExchangeEcosystem = primaryDashboardInterest === "crypto_exchange";

  const campaignNews = useMemo(() => {
    return [...newsData].sort((a, b) => {
      if (a.featured !== b.featured) {
        return a.featured ? -1 : 1;
      }
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });
  }, []);

  const allHomeMarketPairs = useMemo(() => {
    const fallbackPairs = marketAssets.map((asset) => ({
      pair: asset.pair,
      base: asset.symbol,
      quote: "USDT",
      last: Number(asset.price.replace(/[$,]/g, "")),
      change24h: Number(asset.change.replace("%", "")),
      volume: "Live",
    }));

    const source = livePairs.length ? livePairs : fallbackPairs;
    const byPair = new Map();

    source.forEach((item) => {
      const pairKey = item.pair || [item.base, item.quote].filter(Boolean).join("/");
      if (!pairKey || byPair.has(pairKey)) return;
      const [baseFromPair, quoteFromPair] = pairKey.split("/");
      byPair.set(pairKey, {
        ...item,
        pair: pairKey,
        base: item.base || baseFromPair || pairKey,
        quote: item.quote || quoteFromPair || "USDT",
        last: Number(item.last ?? item.price ?? 0),
        change24h: Number(item.change24h ?? item.change ?? 0),
        volume: item.volume ?? item.volume24h ?? "Live",
        favorite: homeMarketFavoriteKeys.includes(pairKey),
      });
    });

    return Array.from(byPair.values());
  }, [homeMarketFavoriteKeys, livePairs]);

  useEffect(() => {
    writeStoredArray(HOME_MARKET_SELECTION_KEY, homeMarketPairKeys);
  }, [homeMarketPairKeys]);

  useEffect(() => {
    writeStoredArray(HOME_MARKET_FAVORITES_KEY, homeMarketFavoriteKeys);
  }, [homeMarketFavoriteKeys]);
  const homeMarketPairs = useMemo(() => {
    const selected = allHomeMarketPairs.filter((pair) => homeMarketPairKeys.includes(pair.pair));
    const filtered = homeMarketFilter === "Fav" ? selected.filter((pair) => pair.favorite) : selected;
    const sorted = [...filtered].sort((left, right) => {
      if (homeMarketFilter === "Gainers") return right.change24h - left.change24h;
      if (homeMarketFilter === "Fav") return Number(Boolean(right.favorite)) - Number(Boolean(left.favorite));
      return right.last - left.last;
    });

    return sorted.slice(0, isExchangeEcosystem ? 8 : 5);
  }, [allHomeMarketPairs, homeMarketFavoriteKeys, homeMarketFilter, homeMarketPairKeys, isExchangeEcosystem]);

  const dashboardTickerPairs = useMemo(() => {
    const visible = homeMarketPairs.length ? homeMarketPairs : allHomeMarketPairs.filter((pair) => homeMarketPairKeys.includes(pair.pair));
    return visible.length ? visible : allHomeMarketPairs.slice(0, 5);
  }, [allHomeMarketPairs, homeMarketPairKeys, homeMarketPairs]);

  const addableHomeMarketPairs = useMemo(() => {
    const query = homeMarketSearch.trim().toLowerCase();
    return allHomeMarketPairs
      .filter((pair) => !homeMarketPairKeys.includes(pair.pair))
      .filter((pair) => {
        if (!query) return true;
        return [pair.pair, pair.base, pair.quote].filter(Boolean).some((value) => String(value).toLowerCase().includes(query));
      })
      .slice(0, 12);
  }, [allHomeMarketPairs, homeMarketPairKeys, homeMarketSearch]);

  useEffect(() => {
    const splashTimer = setTimeout(() => {
      setIsInitialLoading(false);
    }, 1500);

    return () => clearTimeout(splashTimer);
  }, []);

  useEffect(() => {
    if (!campaignNews.length) {
      return undefined;
    }

    const intervalId = setInterval(() => {
      setActiveNewsIndex((prev) => (prev + 1) % campaignNews.length);
    }, 3500);

    return () => clearInterval(intervalId);
  }, [campaignNews]);

  const loadHomePortfolio = useCallback(async () => {
    if (!user) return;
    setPortfolioLoading(true);
    setPortfolioError("");
    try {
      const payload = await request("/api/portfolio", { method: "GET", timeoutMs: localApiPreview ? 3500 : 9000 });
      const data = payload?.data ?? payload;
      setPortfolioValue(data?.total_value ?? "0");
      setPortfolioCurrency(data?.currency ?? "USDT");
      setPortfolioDayPnl(data?.day_pnl ?? data?.pnl_24h ?? null);
      setPortfolioDayPnlPercent(data?.day_pnl_percent ?? data?.pnl_24h_percent ?? null);
    } catch (error) {
      setPortfolioError(error?.message || "Unable to load portfolio.");
    } finally {
      setPortfolioLoading(false);
    }
  }, [localApiPreview, request, user]);

  useEffect(() => {
    loadHomePortfolio();
  }, [loadHomePortfolio]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    request("/api/v1/staking/products", { method: "GET", timeoutMs: localApiPreview ? 3500 : 9000 })
      .then((payload) => {
        if (!active) return;
        const products = Array.isArray(payload?.data) ? payload.data : [];
        const values = products
          .map((item) => Number(item.displayed_apy))
          .filter((value) => Number.isFinite(value) && value > 0)
          .map((value) => value <= 1 ? value * 100 : value);
        setEarnApy(values.length ? Math.max(...values).toLocaleString(undefined, { maximumFractionDigits: 2 }) : null);
      })
      .catch(() => setEarnApy(null));
    return () => { active = false; };
  }, [localApiPreview, request, user]);

  const loadRewards = useCallback(async () => {
    if (!user) return;

    setRewardLoading(true);
    try {
      const payload = await request("/api/points", { method: "GET" });
      setRewardProgress(payload.data ?? null);
    } catch {
      setRewardProgress(null);
    } finally {
      setRewardLoading(false);
    }
  }, [request, user]);

  const loadRewardHistory = useCallback(async () => {
    if (!user) return;

    try {
      const payload = await request("/api/checkin/history", { method: "GET" });
      setRewardHistory(payload.data ?? null);
    } catch {
      setRewardHistory(null);
    }
  }, [request, user]);

  useEffect(() => {
    loadRewards();
  }, [loadRewards]);

  useEffect(() => {
    if (currentPage === "staking") loadRewardHistory();
  }, [currentPage, loadRewardHistory]);

  const claimReward = useCallback(async () => {
    if (!user || rewardBusy) return;

    setRewardBusy(true);
    try {
      const payload = await request("/api/checkin", {
        method: "POST",
        headers: { "X-Device-Fingerprint": rewardDeviceFingerprint() },
        body: JSON.stringify({}),
      });
      setLastReward(payload?.data?.reward_points ?? null);
      setRewardProgress(payload?.data?.progress ?? null);
      await loadRewardHistory();
    } catch {
      await Promise.all([loadRewards(), loadRewardHistory()]);
    } finally {
      setRewardBusy(false);
    }
  }, [loadRewardHistory, loadRewards, request, rewardBusy, user]);

  const openMysteryBox = useCallback(async () => {
    if (!user || rewardBusy) return;

    setRewardBusy(true);
    try {
      const payload = await request("/api/mystery-box/open", {
        method: "POST",
        headers: { "X-Device-Fingerprint": rewardDeviceFingerprint() },
        body: JSON.stringify({}),
      });
      setLastReward(payload?.data?.reward_points ?? null);
      setRewardProgress(payload?.data?.progress ?? null);
      await loadRewardHistory();
    } catch {
      await loadRewards();
    } finally {
      setRewardBusy(false);
    }
  }, [loadRewardHistory, loadRewards, request, rewardBusy, user]);

  const redeemReward = useCallback(async () => {
    if (!user || rewardBusy) return;

    setRewardBusy(true);
    try {
      await request("/api/redeem", {
        method: "POST",
        headers: { "X-Device-Fingerprint": rewardDeviceFingerprint() },
        body: JSON.stringify({}),
      });
      await loadRewards();
      await loadRewardHistory();
    } catch {
      await loadRewards();
    } finally {
      setRewardBusy(false);
    }
  }, [loadRewardHistory, loadRewards, request, rewardBusy, user]);

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setNotificationError("");
      return;
    }

    setNotificationLoading(true);
    setNotificationError("");
    try {
      const payload = await request("/api/notifications?per_page=8", { method: "GET" });
      setNotifications(normalizeNotifications(payload));
    } catch (error) {
      setNotificationError(error?.message || "Notifications are temporarily unavailable.");
    } finally {
      setNotificationLoading(false);
    }
  }, [request, user]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!user) return undefined;

    const intervalId = setInterval(loadNotifications, 45000);
    return () => clearInterval(intervalId);
  }, [loadNotifications, user]);

  const openNotifications = useCallback(async () => {
    setNotificationOpen(false);
    await loadNotifications();
    setCurrentPage("activityCenter");
  }, [loadNotifications]);

  const toggleNotificationTray = useCallback(() => {
    if (!notificationOpen) void loadNotifications();
    setNotificationOpen((open) => !open);
  }, [loadNotifications, notificationOpen]);

  const openNotification = useCallback(async (notification) => {
    if (!notification?.id) return;

    try {
      await request(`/api/notifications/${notification.id}/read`, { method: "PUT" });
    } catch (error) {
      setNotificationError(error?.message || "Unable to update this notification.");
      return;
    }

    setNotifications((items) =>
      items.map((item) =>
        item.id === notification.id
          ? { ...item, status: "read", read_at: item.read_at || new Date().toISOString() }
          : item
      )
    );

    setNotificationOpen(false);
    if (notification?.data?.action_page === "aiAssistant" || notification?.type === "ai_assistant") {
      setCurrentPage("aiAssistant");
    }
  }, [request]);

  useWebSocketEvent("portfolio:update", (payload) => {
    const data = payload?.data ?? payload;
    if (!data) {
      return;
    }

    setPortfolioValue((prev) => data.total_value ?? prev);
    setPortfolioCurrency((prev) => data.currency ?? prev);
  });

  if (isInitialLoading) {
    return <SplashScreen />;
  }

  if (!isAuthenticated) {
    if (authPage === "register") {
      return (
        <Register
          onLogin={() => setAuthPage("login")}
          onSuccess={() => {
            setShowSplash(true);
            setTimeout(() => {
              setShowSplash(false);
            }, 900);
          }}
        />
      );
    }
    if (authPage === "forgotPassword") {
      return <ForgotPassword onLogin={() => setAuthPage("login")} />;
    }
    if (authPage === "needHelp") {
      return (
        <NeedHelp
          onBack={() => setAuthPage("login")}
          onRememberAccount={() => setAuthPage("resetPassword")}
          onForgotAccount={() => setAuthPage("forgotAccountAppeal")}
        />
      );
    }
    if (authPage === "resetPassword") {
      return <ResetPassword onBack={() => setAuthPage("needHelp")} />;
    }
    if (authPage === "forgotAccountAppeal") {
      return (
        <ForgotAccountAppeal
          onBack={() => setAuthPage("needHelp")}
          onSubmitAppeal={() => setAuthPage("accountRecoveryEntry")}
          onCheckPreviousResult={() => setAuthPage("accountRecoveryEntry")}
        />
      );
    }
    if (authPage === "accountRecoveryEntry") {
      return <AccountRecoveryEntry onBack={() => setAuthPage("forgotAccountAppeal")} />;
    }

    return (
      <Login
        onCreateAccount={() => setAuthPage("register")}
        onForgotPassword={() => setAuthPage("forgotPassword")}
        onOfflinePay={() => {
          setExapayOfflineMethod("bluetooth");
          setCurrentPage("exapayOffline");
        }}
        onSuccess={() => {
          setShowSplash(true);
          setTimeout(() => {
            setShowSplash(false);
          }, 900);
        }}
      />
    );
  }

  if (showSplash) {
    return (
      <div className="min-h-screen w-full bg-linear-to-br from-black via-[#140a24] to-[#220c3d] text-white">
        <div className="flex min-h-screen items-center justify-center">
          <div className="flex h-28 w-28 items-center justify-center rounded-3xl border border-auric-300/60 bg-cosmic-900/70 shadow-button-glow">
            <img src={Image.exaearnLogo} alt="ExaEarn logo" className="h-14 w-14 object-contain" />
          </div>
        </div>
      </div>
    );
  }

  const historyShortcut = (
    <button
      type="button"
      onClick={() => {
        setTransactionsReturnPage(currentPage);
        setCurrentPage("transactions");
      }}
      aria-label="Open transaction history"
      title="Transaction history"
      className="history-shortcut fixed bottom-5 right-5 z-40 inline-flex h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold shadow-xl transition hover:-translate-y-0.5 focus:outline-none focus:ring-2"
    >
      <ReceiptText className="h-4 w-4" aria-hidden="true" />
      <span className="hidden sm:inline">History</span>
    </button>
  );
  const withHistoryShortcut = (page) => <>{page}{historyShortcut}</>;

  if (currentPage === "game") {
    return <Game onBack={() => setCurrentPage("home")} />;
  }

  if (currentPage === "token") {
    return <Token onBack={() => setCurrentPage("home")} />;
  }
  if (currentPage === "market") {
    return (
      <ResponsiveMarketPage
        MarketComponent={Market}
        user={user}
        portfolioValue={portfolioValue}
        portfolioCurrency={portfolioCurrency}
        portfolioLoading={portfolioLoading}
        unreadNotifications={unreadNotificationCount}
        onNavigate={setCurrentPage}
        onBack={() => setCurrentPage("home")}
        onOpenTrade={(pair, side) => openTradePage(pair, side, "market")}
        onOpenFutures={() => setCurrentPage("futures")}
        onOpenAssets={() => setCurrentPage("assets")}
        onNotificationOpen={() => setNotificationOpen(true)}
        showAiQuickLaunch={showAiQuickLaunch}
        onAiAssistantOpen={() => setCurrentPage("aiAssistant")}
        onOpenP2P={() => openP2PPage()}
        onOpenCrypto={() => setCurrentPage("cryptoMarkets")}
      />
    );
  }
  if (currentPage === "cryptoMarkets") {
    return (
      <ResponsiveMarketPage
        MarketComponent={CryptoMarkets}
        user={user}
        portfolioValue={portfolioValue}
        portfolioCurrency={portfolioCurrency}
        portfolioLoading={portfolioLoading}
        unreadNotifications={unreadNotificationCount}
        onNavigate={setCurrentPage}
        onBack={() => setCurrentPage("market")}
        onOpenTrade={() => openTradePage(null, "buy", "cryptoMarkets")}
        onOpenFutures={() => setCurrentPage("futures")}
        onNotificationOpen={() => setNotificationOpen(true)}
        showAiQuickLaunch={showAiQuickLaunch}
        onAiAssistantOpen={() => setCurrentPage("aiAssistant")}
        onOpenP2P={() => openP2PPage()}
      />
    );
  }
  if (currentPage === "trade") {
    return withHistoryShortcut(
      <ResponsiveTradePage
        TradeComponent={Trade}
        user={user}
        portfolioValue={portfolioValue}
        portfolioCurrency={portfolioCurrency}
        portfolioLoading={portfolioLoading}
        unreadNotifications={unreadNotificationCount}
        onNavigate={setCurrentPage}
        initialPair={tradeNavigation.pair}
        initialSide={tradeNavigation.side}
        onBack={() => setCurrentPage(tradeNavigation.returnPage)}
        onOpenConvert={() => setCurrentPage("swap")}
        onOpenFutures={() => setCurrentPage("futures")}
        onOpenMargin={() => setCurrentPage("margin")}
        onOpenOptions={() => setCurrentPage("options")}
        onNotificationOpen={() => setNotificationOpen(true)}
        showAiQuickLaunch={showAiQuickLaunch}
        onAiAssistantOpen={() => setCurrentPage("aiAssistant")}
        onOpenTradFi={() => setCurrentPage("smartMoney")}
      />
    );
  }
  if (currentPage === "futures") {
    return withHistoryShortcut(
      <Futures
        onBack={() => setCurrentPage("home")}
        onOpenConvert={() => setCurrentPage("swap")}
        onOpenSpot={() => openTradePage(null, "buy", "futures")}
        onOpenMargin={() => setCurrentPage("margin")}
        onOpenOptions={() => setCurrentPage("options")}
        onOpenTradFi={() => setCurrentPage("smartMoney")}
        onOpenSmart={() => setCurrentPage("smartMoney")}
      />
    );
  }
  if (currentPage === "copyTrading") {
    return withHistoryShortcut(<CopyTradingPage request={request} onBack={() => setCurrentPage("home")} />);
  }
  if (currentPage === "margin") {
    return withHistoryShortcut(<Margin onBack={() => openTradePage(null, "buy", "margin")} onOpenSpot={() => openTradePage(null, "buy", "margin")} onOpenFutures={() => setCurrentPage("futures")} />);
  }
  if (currentPage === "options") {
    return withHistoryShortcut(<Options onBack={() => setCurrentPage("futures")} onOpenSmartMoney={() => setCurrentPage("smartMoney")} />);
  }
  if (currentPage === "smartMoney") {
    return withHistoryShortcut(<SmartMoney onBack={() => setCurrentPage("futures")} onOpenOptions={() => setCurrentPage("options")} />);
  }

  if (currentPage === "giftcard") {
    return withHistoryShortcut(<Giftcard onBack={() => setCurrentPage("home")} />);
  }

  if (currentPage === "buyGiftcard") {
    return withHistoryShortcut(<BuyGiftcard onBack={() => setCurrentPage("home")} />);
  }

  if (currentPage === "nftMarketplace") {
    return <NFTMarketplace onBack={() => setCurrentPage("home")} />;
  }

  if (currentPage === "campaigns") {
    return <Campaigns onBack={() => setCurrentPage("home")} />;
  }
  if (currentPage === "forYou") {
    return <ForYouFeed request={request} onBack={() => setCurrentPage("home")} onNavigate={setCurrentPage} />;
  }
  if (currentPage === "agriculture") {
    return (
      <Agriculture
        onBack={() => setCurrentPage("home")}
        onOpenAcquireShare={(projectId) => {
          setSelectedAgriProjectId(projectId ?? null);
          setCurrentPage("acquireShare");
        }}
        onOpenSubscribe={() => setCurrentPage("agriSubscription")}
      />
    );
  }
  if (currentPage === "acquireShare") {
    return <AcquireShare onBack={() => setCurrentPage("agriculture")} initialProjectId={selectedAgriProjectId} />;
  }
  if (currentPage === "agriSubscription") {
    return <SubscriptionPage onBack={() => setCurrentPage("agriculture")} />;
  }
  if (currentPage === "exascout") {
    return (
      <ExaScout
        onBack={() => setCurrentPage("home")}
        onOpenCreatePlayerProfile={() => setCurrentPage("createPlayerProfile")}
        onOpenScoutTalent={() => setCurrentPage("scoutTalent")}
        onOpenViewProfile={(playerId) => {
          setSelectedPlayerId(playerId);
          setCurrentPage("viewPlayerProfile");
        }}
        onOpenHighlightPreview={(playerId) => {
          setSelectedPlayerId(playerId);
          setSportsReturnPage("exascout");
          setCurrentPage("highlightPreview");
        }}
        onOpenInitiateContract={() => {
          setSportsReturnPage("exascout");
          setCurrentPage("initiateContract");
        }}
      />
    );
  }
  if (currentPage === "createPlayerProfile") {
    return <CreatePlayerProfile onBack={() => setCurrentPage("exascout")} />;
  }
  if (currentPage === "scoutTalent") {
    return (
      <ScoutTalentPage
        onBack={() => setCurrentPage("exascout")}
        onViewProfile={(playerId) => {
          setSelectedPlayerId(playerId);
          setCurrentPage("viewPlayerProfile");
        }}
        onOpenHighlightPreview={(playerId) => {
          setSelectedPlayerId(playerId);
          setSportsReturnPage("scoutTalent");
          setCurrentPage("highlightPreview");
        }}
      />
    );
  }
  if (currentPage === "highlightPreview") {
    return (
      <HighlightPreviewPage
        onBack={() => setCurrentPage(sportsReturnPage)}
        playerId={selectedPlayerId}
        onViewProfile={(playerId) => {
          setSelectedPlayerId(playerId);
          setCurrentPage("viewPlayerProfile");
        }}
      />
    );
  }
  if (currentPage === "initiateContract") {
    return <InitiateContractPage onBack={() => setCurrentPage(sportsReturnPage)} />;
  }
  if (currentPage === "viewPlayerProfile") {
    return <ViewPlayerProfile onBack={() => setCurrentPage("scoutTalent")} playerId={selectedPlayerId} />;
  }
  if (currentPage === "edtech") {
    return (
      <EdTech
        onBack={() => setCurrentPage("home")}
        onOpenBecomeEducator={() => setCurrentPage("becomeEducator")}
        onOpenApplyScholarship={() => setCurrentPage("applyScholarship")}
        onOpenStartLearning={() => setCurrentPage("startLearningEarn")}
        onOpenCourseUpload={(courseKey) => {
          setSelectedCourseUpload(courseKey);
          setCurrentPage("courseUpload");
        }}
        onOpenInstructorWorkshop={() => setCurrentPage("instructorWorkshop")}
        onOpenInstructorDashboard={() => setCurrentPage("instructorDashboard")}
      />
    );
  }
  if (currentPage === "startLearningEarn") {
    return (
      <StartLearningEarn
        onBack={() => setCurrentPage("edtech")}
        onExploreCourses={() => setCurrentPage("uploadedCourses")}
        onStartCourse={() => {
          setSelectedCourseUpload("web3-fundamentals");
          setCurrentPage("courseUpload");
        }}
      />
    );
  }
  if (currentPage === "uploadedCourses") {
    return (
      <UploadedCourses
        onBack={() => setCurrentPage("startLearningEarn")}
        onOpenCourse={(courseKey) => {
          setSelectedCourseUpload(courseKey);
          setCurrentPage("courseUpload");
        }}
      />
    );
  }
  if (currentPage === "becomeEducator") {
    return <BecomeEducator onBack={() => setCurrentPage("edtech")} />;
  }
  if (currentPage === "applyScholarship") {
    return <ApplyScholarship onBack={() => setCurrentPage("edtech")} />;
  }
  if (currentPage === "courseUpload") {
    return <CourseUpload onBack={() => setCurrentPage("edtech")} courseKey={selectedCourseUpload} />;
  }
  if (currentPage === "instructorWorkshop") {
    return <InstructorWorkshop onBack={() => setCurrentPage("edtech")} />;
  }
  if (currentPage === "instructorDashboard") {
    return <InstructorDashboard onBack={() => setCurrentPage("edtech")} />;
  }
  if (currentPage === "staking") {
    return <>
      <StakingDashboard
        onBack={() => setCurrentPage("home")}
        initialProductSlug={stakingPreset?.productSlug}
        initialAmount={stakingPreset?.amount}
        dailyRewardProgress={rewardProgress}
        dailyRewardHistory={rewardHistory}
        dailyRewardLoading={rewardLoading}
        dailyRewardBusy={rewardBusy}
        onClaimDailyReward={claimReward}
        onOpenDailyRewards={() => { setRewardModalOpen(true); loadRewardHistory(); }}
      />
      {rewardModalOpen ? <DailyRewardModal progress={rewardProgress} history={rewardHistory} lastReward={lastReward} busy={rewardBusy} onClose={() => setRewardModalOpen(false)} onClaim={claimReward} onOpenMystery={openMysteryBox} onRedeem={redeemReward} /> : null}
      {historyShortcut}
    </>;
  }
  if (currentPage === "p2pMarketplace") {
    return withHistoryShortcut(
      <P2PMarketplace
        onBack={() => setCurrentPage("home")}
        initialTradeSide={p2pInitialSide}
        onOpenConvert={() => setCurrentPage("swap")}
        onOpenFiatGateway={() => openAddFunds("p2pMarketplace")}
        onOpenKyc={() => setCurrentPage("kycVerification")}
        onOpenSupport={() => { setChatReturnPage("p2pMarketplace"); setCurrentPage("liveSupportChat"); }}
        onOpenLogin={() => setAuthPage("login")}
      />
    );
  }
  if (currentPage === "transactions") {
    const historyInitialFilters = {
      addFunds: { type: "deposit" },
      withdraw: { type: "withdrawal" },
      send: { type: "transfer" },
      swap: { type: "convert" },
      trade: { type: "trade" },
      futures: { type: "trade" },
      p2pMarketplace: { type: "p2p_trade" },
      staking: { type: "staking" },
      giftcard: { type: "giftcard" },
      buyGiftcard: { type: "giftcard" },
      exacard: { type: "card_payment" },
    }[transactionsReturnPage] || {};
    return <Transactions onBack={() => setCurrentPage(transactionsReturnPage)} initialFilters={historyInitialFilters} />;
  }
  if (currentPage === "rewards") {
    return <Rewards onBack={() => setCurrentPage("home")} />;
  }
  if (currentPage === "assets") {
    return (
      <ResponsiveAssetsPage
        AssetsComponent={Assets}
        user={user}
        portfolioValue={portfolioValue}
        portfolioCurrency={portfolioCurrency}
        portfolioLoading={portfolioLoading}
        unreadNotifications={unreadNotificationCount}
        onNavigate={setCurrentPage}
        onNotificationOpen={() => setNotificationOpen(true)}
        onOpenTransactions={() => {
          setTransactionsReturnPage("assets");
          setCurrentPage("transactions");
        }}
        onOpenTrade={() => openTradePage(null, "buy", "assets")}
        onBack={() => setCurrentPage("home")}
        onOpenSend={(asset) => openSendPage("assets", asset || null)}
        onOpenAddFunds={() => openAddFunds("assets")}
        onOpenSwap={() => setCurrentPage("swap")}
        onOpenWithdraw={() => setCurrentPage("withdraw")}
      />
    );
  }
  if (currentPage === "crowdfunding") {
    return (
      <Crowdfunding
        onBack={() => setCurrentPage("home")}
        onCreateCampaign={() => setCurrentPage("createCampaign")}
        onViewCampaign={(campaignId) => {
          setSelectedCampaignId(campaignId);
          setCurrentPage("viewCampaign");
        }}
        onSupportCampaign={(campaignId) => {
          setSelectedCampaignId(campaignId);
          setCurrentPage("supportCampaign");
        }}
      />
    );
  }
  if (currentPage === "createCampaign") {
    return <CreateCampaignPage onBack={() => setCurrentPage("crowdfunding")} />;
  }
  if (currentPage === "supportCampaign") {
    return <SupportCampaignPage onBack={() => setCurrentPage("crowdfunding")} campaignId={selectedCampaignId} />;
  }
  if (currentPage === "viewCampaign") {
    return (
      <ViewCampaignPage
        onBack={() => setCurrentPage("crowdfunding")}
        campaignId={selectedCampaignId}
        onSupportCampaign={(campaignId) => {
          setSelectedCampaignId(campaignId);
          setCurrentPage("supportCampaign");
        }}
      />
    );
  }
  if (currentPage === "profile") {
    return (
      <ProfilePage
        onBack={() => setCurrentPage("home")}
        onOpenSettings={() => setCurrentPage("settings")}
        onOpenVerification={() => setCurrentPage("kycVerification")}
        onOpenProfileAppearance={() => setCurrentPage("profileAppearance")}
        onOpenReferral={() => {
          setReferralReturnPage("profile");
          setCurrentPage("referralProgram");
        }}
        onOpenNotifications={() => setCurrentPage("notificationSettings")}
        onOpenHelpSupport={() => {
          setHelpReturnPage("profile");
          setCurrentPage("helpSupportCenter");
        }}
        onOpenAbout={() => setCurrentPage("aboutExaEarn")}
        onOpenChangePassword={() => {
          setPasswordReturnPage("profile");
          setCurrentPage("changePassword");
        }}
        onOpenLoginDevices={() => {
          setSecurityReturnPage("profile");
          setCurrentPage("securityCenter");
        }}
        onOpenActivityLogs={() => {
          setActivityLogsReturnPage("profile");
          setCurrentPage("activityLogs");
        }}
        onOpenPersonalization={() => setDashboardCustomizerOpen(true)}
        user={user}
        onLogout={async () => {
          await logout();
          setUser(null);
          setAuthPage("login");
          setCurrentPage("home");
        }}
      />
    );
  }
  if (currentPage === "profileAppearance") {
    return <ProfileAppearance onBack={() => setCurrentPage("profile")} />;
  }

  if (currentPage === "kycVerification") {
    return <KYCVerification onBack={() => setCurrentPage("profile")} />;
  }
  if (currentPage === "referralProgram") {
    return <ReferralProgram onBack={() => setCurrentPage(referralReturnPage)} user={user} />;
  }
  if (currentPage === "notificationSettings") {
    return <NotificationSettings request={request} onBack={() => setCurrentPage("activityCenter")} />;
  }
  if (currentPage === "activityCenter") {
    return <ActivityCenter request={request} onBack={() => setCurrentPage("home")} onNavigate={setCurrentPage} onOpenPreferences={() => setCurrentPage("notificationSettings")} />;
  }
  if (currentPage === "aboutExaEarn") {
    return <AboutExaEarn onBack={() => setCurrentPage("profile")} />;
  }
  if (currentPage === "securityCenter") {
    return (
      <SecurityCenter
        onBack={() => setCurrentPage(securityReturnPage)}
        onOpenExaPay={() => setCurrentPage("exapay")}
        onOpenExaCard={() => setCurrentPage("exacard")}
        onOpenChangePassword={() => {
          setPasswordReturnPage("securityCenter");
          setCurrentPage("changePassword");
        }}
      />
    );
  }
  if (currentPage === "changePassword") {
    return <ChangePassword onBack={() => setCurrentPage(passwordReturnPage)} onBackToSettings={() => setCurrentPage(passwordReturnPage)} />;
  }
  if (currentPage === "loginDevices") {
    return (
      <SecurityCenter
        onBack={() => setCurrentPage("profile")}
        onOpenExaPay={() => setCurrentPage("exapay")}
        onOpenExaCard={() => setCurrentPage("exacard")}
        onOpenChangePassword={() => {
          setPasswordReturnPage("loginDevices");
          setCurrentPage("changePassword");
        }}
      />
    );
  }
  if (currentPage === "activityLogs") {
    return <ActivityLogs onBack={() => setCurrentPage(activityLogsReturnPage)} />;
  }
  if (currentPage === "settings") {
    return (
      <>
        <SettingsPage
          onBack={() => setCurrentPage("home")}
          onOpenSecurityCenter={() => {
            setSecurityReturnPage("settings");
            setCurrentPage("securityCenter");
          }}
          onOpenInstitutional={() => setCurrentPage("institutional")}
          onOpenLanguageRegion={() => setCurrentPage("languageRegion")}
          onOpenCurrencyPreference={() => setCurrentPage("currencyPreference")}
          onOpenMarketAnalytics={() => setCurrentPage("marketAnalyticsSettings")}
          onOpenNotificationPreferences={() => setCurrentPage("notificationSettings")}
          onOpenPaymentCurrency={() => setCurrentPage("paymentCurrency")}
          onOpenPaymentMethods={() => setCurrentPage("paymentMethods")}
          onOpenPersonalization={() => setDashboardCustomizerOpen(true)}
          onOpenPhoneVerification={() => setCurrentPage("phoneVerification")}
          onOpenActivityLogs={() => {
            setActivityLogsReturnPage("settings");
            setCurrentPage("activityLogs");
          }}
        />
        <DashboardCustomizer
          open={dashboardCustomizerOpen}
          preferences={dashboardPreferences}
          busy={dashboardPreferenceBusy}
          onClose={() => setDashboardCustomizerOpen(false)}
          onSave={persistDashboardPreferences}
          onReset={restoreDefaultDashboard}
        />
      </>
    );
  }
  if (currentPage === "institutional") {
    return <InstitutionalHub onBack={() => setCurrentPage("settings")} />;
  }
  if (currentPage === "launchpad") {
    return <ExaLaunchApp onBack={() => setCurrentPage("home")} request={request} />;
  }
  if (currentPage === "languageRegion") {
    return <LanguageRegionPage onBack={() => setCurrentPage("settings")} />;
  }
  if (currentPage === "currencyPreference") {
    return <CurrencyPreferencePage onBack={() => setCurrentPage("settings")} />;
  }
  if (currentPage === "paymentCurrency") {
    return <PaymentCurrencyPage onBack={() => setCurrentPage("settings")} />;
  }
  if (currentPage === "paymentMethods") {
    return <PaymentMethodsPage onBack={() => setCurrentPage("settings")} />;
  }
  if (currentPage === "marketAnalyticsSettings") {
    return <MarketAnalyticsPage onBack={() => setCurrentPage("settings")} />;
  }
  if (currentPage === "phoneVerification") {
    return <PhoneVerification onBack={() => setCurrentPage("settings")} />;
  }
  if (currentPage === "billPayments") {
    return (
      <BillPaymentsPage
        onBack={() => setCurrentPage(billPaymentsReturnPage)}
        initialSelection={billPaymentsPreset}
        onAddMoney={() => openAddFunds("billPayments")}
        onSupport={() => {
          setHelpReturnPage("billPayments");
          setCurrentPage("helpSupportCenter");
        }}
        portfolioValue={portfolioValue}
        portfolioCurrency={portfolioCurrency}
        portfolioLoading={portfolioLoading}
        portfolioError={portfolioError}
        onRetryPortfolio={loadHomePortfolio}
        hideBalances={securityPreferences.hideBalances}
        balancesRevealed={portfolioRevealed}
        onRevealBalances={() => setPortfolioRevealed((value) => !value)}
      />
    );
  }
  if (currentPage === "addFunds") {
    return withHistoryShortcut(
      <AddFundsPage
        onBack={() => setCurrentPage(addFundsReturnPage)}
        onOpenSend={() => openSendPage("addFunds")}
        onOpenSwap={() => setCurrentPage("swap")}
        onOpenWithdraw={() => setCurrentPage("withdraw")}
        onOpenP2P={() => openP2PPage()}
        initialMethod="deposit-fiat"
        initialView="deposit-fiat"
      />
    );
  }
  if (currentPage === "send") {
    return withHistoryShortcut(
      <Send
        onBack={() => setCurrentPage(sendReturnPage)}
        initialAsset={sendInitialAsset}
        qrPrefill={sendQrPrefill}
        onAddFunds={() => openAddFunds("send")}
      />
    );
  }
  if (currentPage === "swap") {
    return withHistoryShortcut(
      <Swap
        onBack={() => setCurrentPage("assets")}
        onOpenTrade={() => openTradePage(null, "buy", "swap")}
        onOpenFutures={() => setCurrentPage("futures")}
        onOpenOptions={() => setCurrentPage("options")}
        onOpenTradFi={() => setCurrentPage("smartMoney")}
      />
    );
  }
  if (currentPage === "withdraw") {
    return withHistoryShortcut(<Withdraw onBack={() => setCurrentPage("assets")} onOpenP2P={openP2PPage} onOpenFiatWithdrawal={() => setCurrentPage("fiatWithdrawal")} />);
  }
  if (currentPage === "fiatWithdrawal") {
    return withHistoryShortcut(<FiatWithdrawalPage onBack={() => setCurrentPage("withdraw")} />);
  }
  if (currentPage === SERVICE_HUB_ROUTE) {
    return (
      <MorePage
        onBack={() => setCurrentPage("home")}
        primaryIntent={homeConfiguration.primaryIntent}
        selectedIntents={homeConfiguration.selectedIntents}
        onNavigate={(route) => {
          if (route === "billPayments") {
            openBillPayments(SERVICE_HUB_ROUTE);
          } else if (route === "addFunds") {
            openAddFunds(SERVICE_HUB_ROUTE);
          } else if (route === "referralProgram") {
            setReferralReturnPage(SERVICE_HUB_ROUTE);
            setCurrentPage(route);
          } else if (route === "p2pMarketplace") {
            openP2PPage();
          } else if (route === "send") {
            openSendPage(SERVICE_HUB_ROUTE);
          } else {
            setCurrentPage(route);
          }
        }}
      />
    );
  }
  if (currentPage === "exacard") {
    return withHistoryShortcut(<ExaCardPage onBack={() => setCurrentPage("more")} initialProductCode={exaCardPreset} />);
  }
  if (currentPage === "exapay") {
    return withHistoryShortcut(
      <ExaPayHomePage
        onNavigate={(page) => {
          if (page === "transactions") setTransactionsReturnPage("exapay");
          setCurrentPage(page);
        }}
        onNotificationOpen={openNotifications}
        onOpenMerchant={() => setCurrentPage("exapayMerchant")}
        onOpenSyncRedeem={() => setCurrentPage("exapaySyncRedeem")}
        onOpenTransfer={(mode = "online") => openExapayTransferDraft(mode, "exapay")}
        onOpenOfflinePay={(method) => {
          setExapayPaymentDraft(null);
          setExapayPaymentResult(null);
          if (method === "nearby") {
            setCurrentPage("exapayNearby");
            return;
          }
          setExapayOfflineMethod(method);
          setCurrentPage("exapayOffline");
        }}
      />
    );
  }
  if (currentPage === "exapayNearby") {
    return (
      <ExaPayNearbyDevicesPage
        onBack={() => setCurrentPage("exapay")}
        onOpenQrFallback={() => openExapayTransferDraft("qr", "exapayNearby")}
        onViewAllHistory={() => {
          setTransactionsReturnPage("exapayNearby");
          setCurrentPage("transactions");
        }}
      />
    );
  }
  if (currentPage === "exapaySyncRedeem") {
    return (
      <ExaPaySyncRedeemPage
        onBack={() => setCurrentPage("exapay")}
        onOpenSupport={() => {
          setHelpReturnPage("exapaySyncRedeem");
          setCurrentPage("helpSupportCenter");
        }}
        onViewAllHistory={() => {
          setTransactionsReturnPage("exapaySyncRedeem");
          setCurrentPage("transactions");
        }}
      />
    );
  }
  if (currentPage === "exapayOffline") {
    return (
      <ExaPayOfflinePayPage
        initialMethod={exapayOfflineMethod}
        initialDraft={exapayPaymentDraft?.channel === "bluetooth" ? exapayPaymentDraft : null}
        onBack={() => {
          setExapayPaymentDraft(null);
          setCurrentPage("exapay");
        }}
        onReview={(draft) => {
          setExapayPaymentDraft({ ...draft, accountUserId: user?.id ?? user?.user_id ?? null });
          setExapayReviewReturnPage("exapayOffline");
          setCurrentPage("exapayPaymentReview");
        }}
      />
    );
  }
  if (currentPage === "exapayTransferDraft") {
    return (
      <ExaPayTransferDraftPage
        mode={exapayTransferMode}
        initialDraft={exapayPaymentDraft}
        initialWalletQrRequest={sendQrPrefill}
        backLabel={exapayTransferReturnPage === "home" ? "Back to Home" : exapayTransferReturnPage === "exapayNearby" ? "Back to nearby devices" : "Back to ExaPay"}
        onBack={() => {
          setExapayPaymentDraft(null);
          setCurrentPage(exapayTransferReturnPage);
        }}
        onContinue={(draft) => {
          setExapayPaymentDraft(draft);
          setExapayReviewReturnPage("exapayTransferDraft");
          setCurrentPage("exapayPaymentReview");
        }}
        onWalletSend={(qrPrefill) => openSendPage("exapayTransferDraft", qrPrefill.asset, qrPrefill)}
      />
    );
  }
  if (currentPage === "exapayPaymentReview" && exapayPaymentDraft) {
    return (
      <ExaPayPaymentReviewPage
        draft={exapayPaymentDraft}
        onBack={() => setCurrentPage(exapayReviewReturnPage)}
        onCancel={() => {
          setExapayPaymentDraft(null);
          setCurrentPage("exapay");
        }}
        onResult={(draft, result) => {
          setExapayPaymentDraft(draft);
          setExapayPaymentResult(result);
          setCurrentPage("exapayPaymentResult");
        }}
      />
    );
  }
  if (currentPage === "exapayPaymentResult" && exapayPaymentDraft && exapayPaymentResult) {
    return (
      <ExaPayPaymentResultPage
        draft={exapayPaymentDraft}
        result={exapayPaymentResult}
        onDone={() => {
          setExapayPaymentDraft(null);
          setExapayPaymentResult(null);
          setCurrentPage("exapay");
        }}
      />
    );
  }
  if (currentPage === "exapayMerchant") {
    return <ExaPayMerchantPage onBack={() => setCurrentPage("exapay")} />;
  }
  if (currentPage === "aiAssistant") {
    return <AITradingAssistantPage onBack={() => setCurrentPage("more")} initialStrategyCode={exaAiPreset?.strategy} initialPlanCode={exaAiPreset?.plan} />;
  }
  if (currentPage === "helpSupportCenter") {
    return (
      <HelpSupportCenter
        request={request}
        onBack={() => setCurrentPage(helpReturnPage)}
        onOpenTicketCenter={() => setCurrentPage("supportCenter")}
      />
    );
  }
  if (currentPage === "supportCenter") {
    return (
      <SupportCenter
        request={request}
        onBack={() => setCurrentPage("home")}
      />
    );
  }
  if (currentPage === "liveSupportChat") {
    return <LiveSupportChat request={request} onBack={() => setCurrentPage(chatReturnPage)} onOpenTicketCenter={() => setCurrentPage("supportCenter")} />;
  }

  const activeNews = campaignNews[activeNewsIndex];
  const userDisplayName = user?.name?.trim() || "ExaEarn User";
  const maskedEmail = user?.email ? user.email.replace(/^(.{2}).*(@.*)$/, "$1***$2") : t("dashboard.emailNotSet");
  const verificationLevel = user?.verification?.kyc_level ?? user?.kyc_level ?? 0;
  const securityStatus = user?.two_factor_enabled ? t("dashboard.security2faEnabled") : t("dashboard.security2faNotEnabled");
  const featureLabel = (featureName) => {
    const keys = {
      "Gift Cards": "dashboard.featureGiftCards",
      Earn: "dashboard.featureEarn",
      Games: "dashboard.featureGames",
      "NFT Market": "dashboard.featureNftMarket",
      Crowdfund: "dashboard.featureCrowdfund",
      Agritech: "dashboard.featureAgritech",
      ExaSkills: "dashboard.featureExaSkills",
      More: "dashboard.featureMore",
    };
    return t(keys[featureName] || featureName);
  };

  const marketTabLabel = (tab) => {
    const keys = { Top: "dashboard.top", Gainers: "dashboard.gainers", Fav: "dashboard.favorites" };
    return t(keys[tab] || tab);
  };
  const openFeature = (featureName) => {
    if (featureName === "Games") {
      setCurrentPage("game");
    } else if (featureName === "Gift Cards") {
      setShowGiftcardChoice(true);
    } else if (featureName === "NFT Market") {
      setCurrentPage("nftMarketplace");
    } else if (featureName === "Crowdfund") {
      setCurrentPage("crowdfunding");
    } else if (featureName === "Agritech") {
      setCurrentPage("agriculture");
    } else if (featureName === "ExaSkills") {
      setCurrentPage("edtech");
    } else if (featureName === "Earn") {
      setCurrentPage("staking");
    } else if (featureName === "More") {
      setCurrentPage("more");
    }
  };
  const addHomeMarketPair = (pairKey) => {
    if (!pairKey) return;
    setHomeMarketPairKeys((previous) => (previous.includes(pairKey) ? previous : [...previous, pairKey]));
    setHomeMarketPickerOpen(false);
    setHomeMarketSearch("");
  };

  const removeHomeMarketPair = (pairKey) => {
    setHomeMarketPairKeys((previous) => previous.filter((item) => item !== pairKey));
  };

  const toggleHomeMarketFavorite = (pairKey) => {
    setHomeMarketFavoriteKeys((previous) =>
      previous.includes(pairKey) ? previous.filter((item) => item !== pairKey) : [...previous, pairKey]
    );
    setLivePairs((previous) =>
      previous.map((item) => (item.pair === pairKey ? { ...item, favorite: !item.favorite } : item))
    );
  };

  const personalizedFeatureName = ecosystemFeatureMap[primaryDashboardInterest] || null;
  const orderedFeatures = personalizedFeatureName
    ? [...features].sort((left, right) => {
        if (left.name === personalizedFeatureName) return -1;
        if (right.name === personalizedFeatureName) return 1;
        return 0;
      })
    : features;

  return (
    <div className={`home-screen text-white exa-bg dashboard-ecosystem dashboard-ecosystem-${primaryEcosystemClass}${homeMode === "money" ? " money-mode" : ""}`}>
      <div className="home-scroll-area">
        <div className={homeMode === "exchange" ? "" : "home-mode-hidden"} aria-hidden={homeMode !== "exchange"}>
        <UniversalHome
          user={user}
          apiBaseUrl={apiBaseUrl}
          portfolioValue={portfolioValue}
          portfolioCurrency={portfolioCurrency}
          portfolioDayPnl={portfolioDayPnl}
          portfolioDayPnlPercent={portfolioDayPnlPercent}
          portfolioLoading={portfolioLoading}
          portfolioError={portfolioError}
          onRetryPortfolio={loadHomePortfolio}
          markets={livePairs}
          marketLoading={marketLoading}
          marketOffline={marketOffline}
          onRetryMarkets={refreshMarkets}
          notifications={notifications}
          notificationLoading={notificationLoading}
          notificationError={notificationError}
          onRetryNotifications={loadNotifications}
          notificationOpen={notificationOpen}
          unreadNotificationCount={unreadNotificationCount}
          onToggleNotifications={toggleNotificationTray}
          onCloseNotifications={() => setNotificationOpen(false)}
          onOpenNotification={openNotification}
          onNavigate={navigateHomePage}
          onOpenScan={() => openExapayTransferDraft("qr", "home")}
          onOpenPersonalization={() => setDashboardCustomizerOpen(true)}
          homeMode={homeMode}
          onHomeModeChange={changeHomeMode}
          dashboardPreferences={dashboardPreferences}
          dashboardState={dashboardState}
          personalizedContent={personalizedContent.items}
          personalizedContentLoading={personalizedContent.loading}
          personalizedContentError={personalizedContent.error}
          onContentInteraction={personalizedContent.interact}
          criticalAlerts={dashboardCriticalAlerts}
          earnApy={earnApy}
        />
        </div>
        {moneyHomeVisited ? (
          <div className={homeMode === "money" ? "" : "home-mode-hidden"} aria-hidden={homeMode !== "money"}>
            <MoneyHome
              key={String(user?.id ?? user?.email ?? "")}
              active={homeMode === "money"}
              activeTab={moneyTab}
              onTabChange={setMoneyTab}
              onModeChange={changeHomeMode}
              onNavigate={navigateHomePage}
              onOpenSend={() => openExapayTransferDraft("online", "home")}
              onOpenScan={() => openExapayTransferDraft("qr", "home")}
              user={user}
              apiBaseUrl={apiBaseUrl}
              portfolioValue={portfolioValue}
              portfolioCurrency={portfolioCurrency}
              portfolioLoading={portfolioLoading}
              portfolioError={portfolioError}
              onRetryPortfolio={loadHomePortfolio}
              hideBalances={securityPreferences.hideBalances}
              balancesRevealed={portfolioRevealed}
              onRevealBalances={() => setPortfolioRevealed((value) => !value)}
              onToggleNotifications={() => setCurrentPage("activityCenter")}
              unreadNotifications={unreadNotificationCount}
              offers={personalizedContent.items}
            />
          </div>
        ) : null}
        <div hidden aria-hidden="true" className="legacy-dashboard-presentation w-full px-0 pt-4 pb-6">
          <div className="home-main-card dashboard-ecosystem-grid p-4 shadow-xl glass-card rounded-3xl sm:p-5">
          <header className="home-profile-card flex items-center justify-between mb-4 sm:mb-6 campaign-card">
            <div className="flex items-center min-w-0 gap-3 sm:gap-4">
              <div className="profile-menu">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((open) => !open)}
                  className="avatar-accent"
                  aria-label={t("dashboard.openProfileMenu")}
                  aria-expanded={profileMenuOpen}
                >
                  <ProfileIdentity user={user} apiBaseUrl={apiBaseUrl} size="md" alt={`${userDisplayName} profile`} />
                </button>
                {profileMenuOpen ? (
                  <div className="profile-dropdown" role="menu" aria-label={t("dashboard.profileMenu")}>
                    <div className="profile-dropdown-head">
                      <ProfileIdentity user={user} apiBaseUrl={apiBaseUrl} size="lg" alt={`${userDisplayName} profile`} />
                      <div className="min-w-0">
                        <strong>{userDisplayName}</strong>
                        <span>UID {user?.unique_user_id || t("dashboard.uidPending")}</span>
                        <small>{maskedEmail}</small>
                      </div>
                    </div>
                    <div className="profile-dropdown-grid">
                      <span>{t("dashboard.verification")} <b>{t("dashboard.level")} {verificationLevel}</b></span>
                      <span>{t("dashboard.tier")} <b>{user?.account_tier || t("dashboard.standard")}</b></span>
                      <span>{t("dashboard.security")} <b>{securityStatus}</b></span>
                    </div>
                    <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); setCurrentPage("profileAppearance"); }}>
                      <UserRound className="h-4 w-4" /> {t("dashboard.profileSettings")}
                    </button>
                    <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); setCurrentPage("settings"); }}>
                      <ShieldCheck className="h-4 w-4" /> {t("dashboard.securitySettings")}
                    </button>
                    <button type="button" role="menuitem" className="danger" onClick={() => { setProfileMenuOpen(false); logout(); }}>
                      <LogOut className="h-4 w-4" /> {t("dashboard.signOut")}
                    </button>
                  </div>
                ) : null}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold tracking-tight truncate gold-text">{t("dashboard.vaultTitle")}</div>
                <div className="text-xs text-gray-300 truncate">{t("dashboard.vaultSubtitle")}</div>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <LanguageSwitcher compact />
              <button type="button" className="dashboard-personalize-trigger" onClick={() => setDashboardCustomizerOpen(true)}>
                <Sparkles size={15} aria-hidden="true" />
                <span>Personalize</span>
              </button>
              <div className="notification-menu">
                <button
                  type="button"
                  onClick={openNotifications}
                  className="notification-trigger"
                  aria-label={t("dashboard.openNotifications")}
                  aria-expanded={notificationOpen}
                >
                  <Bell size={18} className="icon-muted" />
                  {unreadNotificationCount > 0 ? (
                    <span className="notification-count">{unreadNotificationCount > 9 ? "9+" : unreadNotificationCount}</span>
                  ) : null}
                </button>
                {notificationOpen ? (
                  <div className="notification-tray" role="menu" aria-label={t("dashboard.notifications")}>
                    <div className="notification-tray-head">
                      <div>
                        <strong>{t("dashboard.notifications")}</strong>
                        <span>{t("dashboard.unread", { count: unreadNotificationCount })}</span>
                      </div>
                      <button type="button" onClick={() => setNotificationOpen(false)} aria-label={t("dashboard.closeNotifications")}>
                        <X size={15} />
                      </button>
                    </div>
                    <div className="notification-list">
                      {notificationLoading ? (
                        <div className="notification-empty">Loading...</div>
                      ) : notifications.length ? (
                        notifications.map((notification) => {
                          const unread = isUnreadNotification(notification);
                          return (
                            <button
                              key={notification.id}
                              type="button"
                              className={`notification-item ${unread ? "is-unread" : ""}`}
                              onClick={() => openNotification(notification)}
                              role="menuitem"
                            >
                              <span className="notification-dot" aria-hidden="true" />
                              <span className="notification-copy">
                                <strong>{securityPreferences.privateNotifications ? "Private notification" : notification.title || t("dashboard.notificationFallbackTitle")}</strong>
                                <small>{securityPreferences.privateNotifications ? "Open ExaEarn to view this notification." : notification.message || t("dashboard.notificationFallbackMessage")}</small>
                              </span>
                              <time>{formatNotificationTime(notification.created_at)}</time>
                            </button>
                          );
                        })
                      ) : (
                        <div className="notification-empty">{t("dashboard.noNotifications")}</div>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setCurrentPage("settings")}
                className="rounded-lg border-0 bg-transparent p-0 text-inherit transition-colors duration-300 hover:text-auric-300 active:scale-95"
                aria-label="Open settings page"
              >
                <Settings size={18} className="icon-muted" />
              </button>
            </div>
          </header>

          <section className="home-campaign-card mb-4 campaign-hero-card" onClick={() => setCurrentPage("campaigns")}>
            <div className="campaign-hero-orbit" aria-hidden="true" />
            <div className="campaign-hero-copy">
              <span className="campaign-hero-kicker">{t("dashboard.liveGrowthEngine")}</span>
              <strong>{t("dashboard.runCampaign")}</strong>
              <p>{activeNews ? activeNews.title : t("dashboard.campaignFallback")}</p>
            </div>
            <div className="campaign-hero-metrics" aria-hidden="true">
              <span>AI</span>
              <small>{campaignNews.length ? activeNewsIndex + 1 : 0}/{campaignNews.length || 1}</small>
            </div>
          </section>

          <section className="home-portfolio-card mb-4 campaign-card">
            <div className="flex flex-col gap-4 sm:items-center sm:flex-row sm:justify-between">
              <div>
                <div className="label-muted">{t("dashboard.portfolioValue")}</div>
                <div className="balance-wrapper">
                  <div className="balance">
                    {securityPreferences.hideBalances && !portfolioRevealed ? "••••••" : <AnimatedCounter end={portfolioValue} duration={0.8} />}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPortfolioRevealed((value) => !value)}
                    aria-label={securityPreferences.hideBalances && !portfolioRevealed ? "Reveal portfolio value" : "Hide portfolio value"}
                    className="ml-2 inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-white/5 hover:text-white"
                  >
                    {securityPreferences.hideBalances && !portfolioRevealed ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                  <div className="balance-accent" />
                </div>
                <div className="flex items-center gap-2 mt-1 text-xs">
                  <div className="pill">
                    <ArrowUp size={12} className="arrow-animate" />
                    <span>+4.2% (24h)</span>
                  </div>
                  <div className="text-gray-400">- {t("dashboard.todayPnl")}</div>
                </div>
              </div>

              <div className="flex flex-col items-stretch gap-2 sm:items-end">
                <button type="button" onClick={() => openAddFunds("home")} className="w-full btn-gold sm:w-auto">{t("dashboard.addFunds")}</button>
                <DailyRewardCard
                  progress={rewardProgress}
                  loading={rewardLoading}
                  claiming={rewardBusy}
                  onClaim={claimReward}
                  onOpen={() => {
                    setRewardModalOpen(true);
                    loadRewardHistory();
                  }}
                />
              </div>
            </div>
          </section>

          {dashboardCriticalAlerts.length ? <section className="dashboard-critical-alerts" aria-label="Important account alerts"><strong>Needs your attention</strong>{dashboardCriticalAlerts.map((alert) => <button type="button" key={alert.id} onClick={() => setCurrentPage(alert.kind === "security" ? "settings" : "transactions")}><span>{alert.title}</span><small>{alert.message}</small></button>)}</section> : null}

          <section className="home-features-card ecosystem-module mb-4 campaign-card">
            <div className="feature-grid-header">
              <div>
                <span>{t("dashboard.superAppAccess")}</span>
                <h2>{t("dashboard.coreModules")}</h2>
              </div>
              <Sparkles size={17} aria-hidden="true" />
            </div>
            <div className="features-grid">
              {orderedFeatures.map((feature) => (
                <button
                  type="button"
                  key={feature.name}
                  className={`feature-card feature-${feature.tone} ${feature.name === personalizedFeatureName ? "feature-primary" : ""}`}
                  onClick={() => openFeature(feature.name)}
                >
                  <div className="icon-wrap">
                    <img src={feature.image} alt={feature.name} className="feature-image" />
                    <feature.icon size={17} className="feature-lucide" aria-hidden="true" />
                  </div>
                  <div className="feature-name">{featureLabel(feature.name)}</div>
                </button>
              ))}
            </div>
          </section>

          <section className={`market-intel-section ecosystem-module ${isExchangeEcosystem ? "market-intel-priority" : ""}`}>
            <div className="market-section-head">
              <div>
                <span>{t("dashboard.liveMarket")}</span>
                <h2>{t("dashboard.exchangeMarkets")}</h2>
              </div>
              <button type="button" className="market-add-main" onClick={() => setHomeMarketPickerOpen((open) => !open)} aria-expanded={homeMarketPickerOpen}>
                <Plus size={14} aria-hidden="true" />
                {t("dashboard.addCrypto")}
              </button>
            </div>

            <div className="market-ticker" aria-label="Live market ticker">
              <div className="market-ticker-track">
                {[...dashboardTickerPairs, ...dashboardTickerPairs].map((asset, index) => {
                  const positive = Number(asset.change24h) >= 0;
                  return (
                    <div className={`ticker-chip ticker-${positive ? "hot" : "cool"}`} key={`${asset.pair}-${index}`}>
                      <strong>{asset.base}</strong>
                      <span>${formatMarketPrice(asset.last)}</span>
                      <em>{positive ? "+" : ""}{Number(asset.change24h).toFixed(2)}%</em>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="home-exchange-card">
              <div className="exchange-toolbar">
                <div className="exchange-tabs">
                  {["Top", "Gainers", "Fav"].map((tab) => (
                    <button
                      type="button"
                      key={tab}
                      className={homeMarketFilter === tab ? "active" : ""}
                      onClick={() => setHomeMarketFilter(tab)}
                    >
                      {marketTabLabel(tab)}
                    </button>
                  ))}
                </div>
                <span className="live-market-badge">{t("dashboard.live")}</span>
              </div>

              {homeMarketPickerOpen ? (
                <div className="home-market-picker" role="dialog" aria-label="Add crypto to dashboard">
                  <div className="home-market-picker-search">
                    <Search size={14} aria-hidden="true" />
                    <input
                      value={homeMarketSearch}
                      onChange={(event) => setHomeMarketSearch(event.target.value)}
                      placeholder="Search BTC, ETH, SOL..."
                      aria-label="Search crypto markets"
                    />
                    <button type="button" onClick={() => setHomeMarketPickerOpen(false)} aria-label="Close add crypto">
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="home-market-picker-list">
                    {addableHomeMarketPairs.length ? (
                      addableHomeMarketPairs.map((pair) => (
                        <button type="button" key={pair.pair} onClick={() => addHomeMarketPair(pair.pair)}>
                          <span>{pair.base}<small>/{pair.quote}</small></span>
                          <strong>${formatMarketPrice(pair.last)}</strong>
                          <em className={Number(pair.change24h) >= 0 ? "positive" : "negative"}>{Number(pair.change24h) >= 0 ? "+" : ""}{Number(pair.change24h).toFixed(2)}%</em>
                          <Plus size={13} aria-hidden="true" />
                        </button>
                      ))
                    ) : (
                      <p>All available crypto markets are already on your dashboard.</p>
                    )}
                  </div>
                </div>
              ) : null}

              <div className="exchange-table-head">
                <span>{t("dashboard.pair")}</span>
                <span>{t("dashboard.lastPrice")}</span>
                <span>24h</span>
              </div>

              <div className="exchange-market-list">
                {homeMarketPairs.length ? (
                  homeMarketPairs.map((pair) => {
                    const positive = pair.change24h >= 0;
                    return (
                      <div
                        role="button"
                        tabIndex={0}
                        className="exchange-row"
                        key={pair.pair}
                        onClick={() => setCurrentPage("market")}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") setCurrentPage("market");
                        }}
                      >
                        <div className="exchange-pair">
                          <button
                            type="button"
                            className={`exchange-star ${pair.favorite ? "active" : ""}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleHomeMarketFavorite(pair.pair);
                            }}
                            aria-label={`${pair.favorite ? "Unpin" : "Pin"} ${pair.pair}`}
                          >
                            <Star size={13} aria-hidden="true" />
                          </button>
                          <span>{pair.base}</span>
                          <small>/{pair.quote}</small>
                        </div>
                        <div className="exchange-price">
                          <strong>${formatMarketPrice(pair.last)}</strong>
                          <small>{t("dashboard.volume")} {pair.volume}</small>
                        </div>
                        <div className={`exchange-change ${positive ? "positive" : "negative"}`}>
                          {positive ? "+" : ""}{Number(pair.change24h).toFixed(2)}%
                        </div>
                        <button
                          type="button"
                          className="exchange-remove"
                          onClick={(event) => {
                            event.stopPropagation();
                            removeHomeMarketPair(pair.pair);
                          }}
                          aria-label={`Remove ${pair.pair} from dashboard`}
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                        <div className="exchange-spark" aria-hidden="true">
                          {[34, 48, 42, 62, 54, 74, 66].map((height, index) => (
                            <span key={index} style={{ height: `${positive ? height : 92 - height}%` }} />
                          ))}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="exchange-empty-watchlist">
                    <strong>No crypto selected</strong>
                    <span>Add BTC, ETH, SOL or any supported market to show it here when you log in.</span>
                    <button type="button" onClick={() => setHomeMarketPickerOpen(true)}>Add Crypto</button>
                  </div>
                )}
              </div>

              <div className="quick-add-crypto">
                <span>{homeMarketPairKeys.length} shown</span>
                <div>
                  <button type="button" onClick={() => setHomeMarketPickerOpen(true)}>
                    <Plus size={11} aria-hidden="true" />
                    Add Crypto
                  </button>
                  <button type="button" onClick={() => setHomeMarketPairKeys(DEFAULT_HOME_MARKET_PAIR_KEYS)}>
                    Reset
                  </button>
                </div>
              </div>
            </div>

            <div className="market-ai-strip">
              <span>{t("dashboard.aiSignal")}</span>
              <strong>{t("dashboard.bullish")}</strong>
              <div>
                <i style={{ width: "87%" }} />
              </div>
            </div>
          </section>

          </div>
        </div>
      </div>

      <div className="bottom-nav-shell">
        <div className="w-full px-0">
          <nav className="bottom-nav bottom-nav-fixed">
            {homeMode === "money" ? (
              <>
                <NavItem icon={<House size={21} />} label="Home" active={moneyTab === "Home"} onClick={() => setMoneyTab("Home")} />
                <NavItem icon={<ArrowLeftRight size={21} />} label="Convert" active={moneyTab === "Convert"} onClick={() => setMoneyTab("Convert")} />
                <NavItem icon={<CreditCard size={21} />} label="Cards" active={moneyTab === "Cards"} onClick={() => setMoneyTab("Cards")} />
                <NavItem icon={<HandCoins size={21} />} label="Earn" active={moneyTab === "Earn"} onClick={() => setMoneyTab("Earn")} />
              </>
            ) : (
              <>
                <NavItem
                  icon={<House size={21} />}
                  label={t("dashboard.home")}
                  active
                  onClick={() => setCurrentPage("home")}
                />
                <NavItem
                  icon={<BarChart3 size={21} />}
                  label={t("dashboard.market")}
                  onClick={() => setCurrentPage("market")}
                />
                <NavItem icon={<Gem size={21} />} label={t("dashboard.trade")} emphasized onClick={() => openTradePage(null, "buy", "home")} />
                <NavItem icon={<Handshake size={21} />} label={t("dashboard.p2p")} onClick={() => setCurrentPage("p2pMarketplace")} />
                <NavItem icon={<Wallet size={21} />} label={t("dashboard.assets")} onClick={() => setCurrentPage("assets")} />
              </>
            )}
          </nav>
        </div>
      </div>

      {showAiQuickLaunch ? (
        <button
          type="button"
          onClick={() => setCurrentPage("aiAssistant")}
          className="fixed bottom-24 right-5 z-40 rounded-full border border-[#D4AF37]/60 bg-[#111827] px-4 py-2 text-xs font-semibold text-[#F3E8C8] shadow-lg"
        >
          {t("dashboard.aiAssistant")}
        </button>
      ) : null}

      {rewardModalOpen ? (
        <DailyRewardModal
          progress={rewardProgress}
          history={rewardHistory}
          lastReward={lastReward}
          busy={rewardBusy}
          onClose={() => setRewardModalOpen(false)}
          onClaim={claimReward}
          onOpenMystery={openMysteryBox}
          onRedeem={redeemReward}
        />
      ) : null}

      <DashboardCustomizer
        open={dashboardCustomizerOpen}
        preferences={dashboardPreferences}
        busy={dashboardPreferenceBusy}
        onClose={() => setDashboardCustomizerOpen(false)}
        onSave={persistDashboardPreferences}
        onReset={restoreDefaultDashboard}
      />

      {showGiftcardChoice ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <div className="w-full max-w-md rounded-2xl border border-auric-300/35 bg-linear-to-br from-cosmic-900/95 to-cosmic-800/95 p-5 shadow-cosmic-glow backdrop-blur-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-['Sora'] text-2xl font-semibold text-violet-50">{t("dashboard.giftcardActions")}</h2>
                <p className="mt-2 text-sm text-violet-100/75">{t("dashboard.giftcardActionsDescription")}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowGiftcardChoice(false)}
                className="rounded-lg border border-violet-300/30 bg-cosmic-900/65 p-2 text-violet-100/80 transition hover:border-auric-300/60 hover:text-auric-300"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 grid gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowGiftcardChoice(false);
                  setCurrentPage("buyGiftcard");
                }}
                className="rounded-xl border border-auric-300/75 bg-linear-to-r from-auric-300 via-auric-400 to-auric-500 px-4 py-3 text-base font-semibold text-cosmic-900 transition-all duration-300 hover:scale-[1.01] hover:shadow-button-glow active:scale-[0.99]"
              >
                {t("dashboard.buyGiftcard")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowGiftcardChoice(false);
                  setCurrentPage("giftcard");
                }}
                className="rounded-xl border border-violet-300/35 bg-cosmic-900/65 px-4 py-3 text-base font-semibold text-violet-50 transition-all duration-300 hover:-translate-y-0.5 hover:border-auric-300/65 hover:text-auric-200"
              >
                {t("dashboard.sellGiftcard")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function NavItem({ icon, label, active, emphasized = false, imageIcon = false, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`nav-item border-0 bg-transparent ${active ? "active" : ""} ${emphasized ? "nav-item-trade" : ""}`}
    >
      <div className={`nav-icon ${imageIcon ? "image-icon" : ""}`}>{icon}</div>
      <div className="nav-label">{label}</div>
    </button>
  );
}



