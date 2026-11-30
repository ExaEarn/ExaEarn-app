import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Bot,
  Coins,
  Copy,
  CreditCard,
  Gamepad2,
  Gift,
  GraduationCap,
  HandHeart,
  Image,
  Leaf,
  RefreshCw,
  Send,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { SERVICE_HUB_ROUTE } from "./serviceHubRoute.js";

export { SERVICE_HUB_ROUTE };

export const SERVICE_CATEGORIES = [
  { id: "all", label: "All" },
  { id: "trade", label: "Trade" },
  { id: "earn", label: "Earn" },
  { id: "pay", label: "Pay" },
  { id: "learn", label: "Learn" },
  { id: "explore", label: "Explore" },
  { id: "play", label: "Play" },
];

export const SERVICE_AVAILABILITY = {
  AVAILABLE: "available",
  REQUIRES_VERIFICATION: "requires_verification",
  RESTRICTED: "restricted",
  COMING_SOON: "coming_soon",
};

export const SERVICE_REGISTRY = [
  {
    id: "spot",
    name: "Spot",
    description: "Trade supported digital assets on ExaEarn markets.",
    icon: BarChart3,
    route: "trade",
    category: "trade",
    aliases: ["spot trading", "buy crypto", "sell crypto"],
    keywords: ["trading", "exchange", "crypto"],
    intents: ["trade_invest"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "futures",
    name: "Futures",
    description: "Access the existing futures trading workspace.",
    icon: TrendingUp,
    route: "futures",
    category: "trade",
    aliases: ["derivatives", "perpetuals"],
    keywords: ["trading", "markets"],
    intents: ["trade_invest"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "convert",
    name: "Convert",
    description: "Request a protected quote to convert supported assets.",
    icon: RefreshCw,
    route: "swap",
    category: "trade",
    aliases: ["swap", "conversion", "crypto to fiat", "fiat to crypto"],
    keywords: ["exchange", "currency"],
    intents: ["trade_invest", "pay_spend"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "markets",
    name: "Markets",
    description: "View supported markets and available market data.",
    icon: BarChart3,
    route: "market",
    category: "trade",
    aliases: ["market prices", "market data"],
    keywords: ["trading", "crypto", "gainers", "losers"],
    intents: ["trade_invest"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "exaai",
    name: "ExaAI",
    description: "Open ExaEarn's AI trading assistant.",
    icon: Bot,
    route: "aiAssistant",
    category: "trade",
    aliases: ["ai", "ai trading", "smart trading", "assistant"],
    keywords: ["strategy", "trading", "intelligence"],
    intents: ["trade_invest", "learn_build"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "copy-trading",
    name: "Copy Trading",
    description: "Not enabled in this web experience; access remains restricted.",
    icon: Copy,
    route: null,
    category: "trade",
    aliases: ["copy", "copy trader", "strategies"],
    keywords: ["trading", "automation"],
    intents: ["trade_invest"],
    availability: SERVICE_AVAILABILITY.RESTRICTED,
  },
  {
    id: "earn",
    name: "Earn & Staking",
    description: "Explore earning products enabled for your account.",
    icon: Coins,
    route: "staking",
    category: "earn",
    aliases: ["earn", "stake", "staking", "yield"],
    keywords: ["grow", "rewards", "assets"],
    intents: ["earn_grow", "play_earn"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "rewards",
    name: "Rewards",
    description: "View rewards and claim actions available to you.",
    icon: Gift,
    route: "rewards",
    category: "earn",
    aliases: ["daily rewards", "bonus", "quests"],
    keywords: ["earn", "campaign"],
    intents: ["earn_grow", "play_earn"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "affiliate",
    name: "Affiliate",
    description: "Open the existing referral and affiliate program.",
    icon: Users,
    route: "referralProgram",
    category: "earn",
    aliases: ["referral", "invite", "affiliate program"],
    keywords: ["earn", "commission"],
    intents: ["earn_grow", "explore_opportunities"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "exa-token",
    name: "ExaToken",
    description: "Explore the existing ExaToken experience.",
    icon: Coins,
    route: "token",
    category: "earn",
    aliases: ["token", "exa token"],
    keywords: ["crypto", "rewards"],
    intents: ["earn_grow", "explore_opportunities"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "exapay",
    name: "ExaPay",
    description: "Open ExaEarn's payment and transfer experience.",
    icon: Wallet,
    route: "exapay",
    category: "pay",
    aliases: ["pay", "payment", "qr payment"],
    keywords: ["send money", "transfer", "wallet"],
    intents: ["pay_spend"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "exacard",
    name: "ExaCard",
    description: "Manage card products; issuer eligibility checks apply.",
    icon: CreditCard,
    route: "exacard",
    category: "pay",
    aliases: ["card", "crypto card", "debit card"],
    keywords: ["spend", "payments"],
    intents: ["pay_spend"],
    availability: SERVICE_AVAILABILITY.REQUIRES_VERIFICATION,
  },
  {
    id: "p2p",
    name: "P2P",
    description: "Open peer-to-peer markets and their account checks.",
    icon: Users,
    route: "p2pMarketplace",
    category: "pay",
    aliases: ["peer to peer", "p2p trading"],
    keywords: ["payment", "buy crypto", "sell crypto"],
    intents: ["pay_spend"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "gift-cards",
    name: "Gift Cards",
    description: "Browse the supported gift card experience.",
    icon: Gift,
    route: "giftcard",
    category: "pay",
    aliases: ["gift", "giftcard", "gift cards"],
    keywords: ["payment", "buy", "sell"],
    intents: ["pay_spend"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "send-money",
    name: "Send Money",
    description: "Start an account transfer using the existing send flow.",
    icon: Send,
    route: "send",
    category: "pay",
    aliases: ["send", "send money", "transfer money", "internal transfer"],
    keywords: ["payment", "wallet"],
    intents: ["pay_spend"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "add-funds",
    name: "Add Funds",
    description: "Open the existing deposit and funding options.",
    icon: ArrowDownLeft,
    route: "addFunds",
    category: "pay",
    aliases: ["deposit", "fund wallet", "add money"],
    keywords: ["wallet", "crypto", "fiat"],
    intents: ["pay_spend"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "withdraw",
    name: "Withdraw",
    description: "Open the existing withdrawal flow.",
    icon: ArrowUpRight,
    route: "withdraw",
    category: "pay",
    aliases: ["cash out", "withdrawal"],
    keywords: ["wallet", "crypto", "fiat"],
    intents: ["pay_spend"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "exaskills",
    name: "ExaSkills",
    description: "Explore the existing learning and course experience.",
    icon: GraduationCap,
    route: "edtech",
    category: "learn",
    aliases: ["learn", "learning", "course", "courses", "education"],
    keywords: ["build", "skills", "scholarship"],
    intents: ["learn_build"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "agritech",
    name: "AgriTech",
    description: "Explore the existing agriculture opportunities area.",
    icon: Leaf,
    route: "agriculture",
    category: "explore",
    aliases: ["farm", "farming", "agriculture"],
    keywords: ["grow", "investment", "shares"],
    intents: ["explore_opportunities"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "crowdfunding",
    name: "Crowdfunding",
    description: "Browse existing community funding campaigns.",
    icon: HandHeart,
    route: "crowdfunding",
    category: "explore",
    aliases: ["fund", "funding", "crowd fund"],
    keywords: ["campaign", "community", "investment"],
    intents: ["explore_opportunities"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "nft",
    name: "NFT Marketplace",
    description: "Open the existing NFT marketplace.",
    icon: Image,
    route: "nftMarketplace",
    category: "explore",
    aliases: ["nft", "collectibles"],
    keywords: ["digital art", "marketplace"],
    intents: ["explore_opportunities"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "exascout",
    name: "ExaScout",
    description: "Explore the existing sports talent experience.",
    icon: Sparkles,
    route: "exascout",
    category: "explore",
    aliases: ["sports", "talent", "scout"],
    keywords: ["opportunities", "players"],
    intents: ["explore_opportunities"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
  {
    id: "gaming",
    name: "Web3 Gaming",
    description: "Open the existing games experience.",
    icon: Gamepad2,
    route: "game",
    category: "play",
    aliases: ["game", "games", "play"],
    keywords: ["web3", "earn"],
    intents: ["play_earn"],
    availability: SERVICE_AVAILABILITY.AVAILABLE,
  },
];

const INTENT_SERVICE_ORDER = {
  trade_invest: ["markets", "spot", "futures", "convert", "exaai"],
  earn_grow: ["earn", "rewards", "exa-token", "affiliate", "markets"],
  pay_spend: ["exapay", "send-money", "exacard", "p2p", "add-funds", "withdraw"],
  learn_build: ["exaskills", "exaai", "exascout", "agritech", "crowdfunding"],
  explore_opportunities: ["agritech", "crowdfunding", "nft", "exascout", "exa-token"],
  play_earn: ["gaming", "rewards", "earn", "exascout"],
};

const BALANCED_SERVICE_ORDER = [
  "markets",
  "spot",
  "earn",
  "exapay",
  "exaskills",
  "rewards",
  "p2p",
  "crowdfunding",
];

const categoryById = new Map(SERVICE_CATEGORIES.map((category) => [category.id, category]));

export function isServiceActionable(service) {
  return Boolean(
    service
    && typeof service.route === "string"
    && [SERVICE_AVAILABILITY.AVAILABLE, SERVICE_AVAILABILITY.REQUIRES_VERIFICATION].includes(service.availability),
  );
}

export function filterServices(services, query = "", category = "all") {
  const queryTerms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const selectedCategory = categoryById.has(category) ? category : "all";

  return services.filter((service) => {
    if (selectedCategory !== "all" && service.category !== selectedCategory) return false;
    if (!queryTerms.length) return true;

    const categoryLabel = categoryById.get(service.category)?.label || "";
    const searchTerms = [
      service.name,
      service.description,
      categoryLabel,
      ...(service.aliases || []),
      ...(service.keywords || []),
    ]
      .join(" ")
      .toLocaleLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
    return queryTerms.every((term) => searchTerms.some((searchTerm) => searchTerm.startsWith(term)));
  });
}

export function recommendServices(primaryIntent, selectedIntents = [], services = SERVICE_REGISTRY, limit = 6) {
  const ids = [];
  [primaryIntent, ...selectedIntents].filter(Boolean).forEach((intent) => {
    (INTENT_SERVICE_ORDER[intent] || []).forEach((id) => {
      if (!ids.includes(id)) ids.push(id);
    });
  });
  BALANCED_SERVICE_ORDER.forEach((id) => {
    if (!ids.includes(id)) ids.push(id);
  });

  const byId = new Map(services.map((service) => [service.id, service]));
  return ids
    .map((id) => byId.get(id))
    .filter((service) => service && isServiceActionable(service))
    .slice(0, Math.max(0, limit));
}
