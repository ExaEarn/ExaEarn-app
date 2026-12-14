import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useState } from "react";
import { Keyboard, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import Animated, { FadeInDown, FadeInUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { DashboardPersonalization } from "../components/DashboardPersonalization";
import { ModeSwitcher, type HomeMode } from "../components/ModeSwitcher";
import { apiHelpText } from "../config/apiConfig";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";
import { useSecurityPreferences } from "../context/SecurityPreferencesContext";
import {
  dashboardMarketWatchlistKey,
  readDashboardMarketWatchlist,
  writeDashboardMarketWatchlist,
} from "../services/dashboardMarketWatchlist";

type DashboardScreenProps = {
  fontsReady: boolean;
  homeMode: HomeMode;
  onHomeModeChange: (mode: HomeMode) => void;
  loadPortfolio: (refresh?: boolean, baseCurrency?: string) => Promise<DashboardPortfolioLoadResult>;
  onOpenExaCard?: () => void;
  onOpenExaPay?: () => void;
  onOpenMarket?: () => void;
  onOpenNotifications?: () => void;
  onOpenProfile?: () => void;
  onOpenSettings?: () => void;
  onOpenAssets?: () => void;
  onOpenDeposit?: () => void;
  onOpenTransactions?: () => void;
  onOpenP2P?: () => void;
  onOpenStaking?: () => void;
  onOpenTrade?: () => void;
  onOpenConvert?: () => void;
  onOpenWithdraw?: () => void;
  onOpenExaAiTrading?: () => void;
  onOpenCopyTrading?: () => void;
  onOpenTransfer?: () => void;
  onOpenGame?: () => void;
  onOpenExaLaunch?: () => void;
  onOpenSecurity?: () => void;
  onOpenServices?: () => void;
  onOpenScan?: () => void;
  initialServiceAction?: "rewards" | "games" | null;
  onServiceActionHandled?: () => void;
};

export type DashboardPortfolioLoadResult = {
  data: PortfolioSnapshot | null;
  error: string;
};

type PortfolioSnapshot = {
  [key: string]: unknown;
  total_value?: string | number;
  currency?: string;
  day_pnl?: string | number | null;
  pnl_24h?: string | number | null;
  day_pnl_percent?: string | number | null;
  pnl_24h_percent?: string | number | null;
};

type MarketItem = {
  pair: string;
  base: string;
  quote: string;
  name: string;
  price: string;
  change: string;
  positive: boolean;
  listedAt: string | null;
  quoteVolume: number;
  referenceOnly: boolean;
};

type NotificationItem = {
  id?: string | number;
  title?: string;
  message?: string;
  body?: string;
  type?: string;
  created_at?: string;
};

type CheckInItem = {
  reward_points?: number;
  streak_day?: number;
  checkin_date?: string;
  created_at?: string;
};

const features = [
  { label: "Earn", icon: "trending-up-outline" as const, tone: "#e7c77a" },
  { label: "ExaPay", icon: "wallet-outline" as const, tone: "#72d8ce" },
  { label: "ExaCard", icon: "card-outline" as const, tone: "#b8c9df" },
  { label: "ExaLaunch", icon: "rocket-outline" as const, tone: "#c1a8ff" },
  { label: "More", icon: "apps-outline" as const, tone: "#c1a8ff" },
];

const navItems = [
  { label: "Home", icon: "home-outline" as const, active: true },
  { label: "Market", icon: "bar-chart-outline" as const },
  { label: "Trade", icon: "trending-up-outline" as const },
  { label: "P2P", icon: "people-outline" as const },
  { label: "Transactions", icon: "receipt-outline" as const },
  { label: "Assets", icon: "wallet-outline" as const },
];

const chartBars = [34, 48, 42, 62, 54, 74, 66];

function PremiumIcon({
  name,
  tone,
  size = 40,
  detailIcon,
}: {
  name: keyof typeof Ionicons.glyphMap;
  tone: string;
  size?: number;
  detailIcon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <View
      style={[
        styles.premiumIconFrame,
        { width: size, height: size, borderRadius: size * 0.32, borderColor: tone, shadowColor: tone },
      ]}
    >
      <LinearGradient colors={["#263a55", "#17253a", "#0d1725"]} style={styles.premiumIconBackground}>
        <View pointerEvents="none" style={[styles.premiumIconAura, { backgroundColor: tone }]} />
        <Ionicons name={name} size={size * 0.48} color={tone} />
        {detailIcon ? (
          <View style={styles.premiumIconDetail}>
            <Ionicons name={detailIcon} size={size * 0.23} color={tone} />
          </View>
        ) : null}
      </LinearGradient>
    </View>
  );
}

function toNumber(value: unknown) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function formatMoney(value: number, currency = "USDT") {
  return `${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

function getPointValue(payload: Record<string, unknown> | null) {
  if (!payload) return 0;
  const data = payload.data;
  if (data && typeof data === "object") {
    const source = data as Record<string, unknown>;
    return toNumber(source.available_points ?? source.points ?? source.balance);
  }
  return toNumber(payload.available_points ?? payload.points ?? payload.balance);
}

function getRewardData(payload: Record<string, unknown> | null) {
  const data = payload?.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>) : payload;
  const target = toNumber(data?.redemption_target_points) || 5000;
  const points = getPointValue(payload);

  return {
    points,
    target,
    streak: toNumber(data?.current_streak),
    percentage: Math.min(100, Math.max(0, toNumber(data?.progress_percentage) || (points / target) * 100)),
    usdt: toNumber(data?.redemption_value_usdt) || 5,
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function unwrapArray(payload: Record<string, unknown> | null | undefined) {
  const data = payload?.data;
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const nested = data as Record<string, unknown>;
    if (Array.isArray(nested.data)) return nested.data;
    if (Array.isArray(nested.checkins)) return nested.checkins;
  }
  return [];
}

function normalizeMarkets(payload: Record<string, unknown> | null | undefined): MarketItem[] {
  return unwrapArray(payload)
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const source = item as Record<string, unknown>;
      let symbol = String(source.pair ?? source.symbol ?? "").toUpperCase().replace("-", "/");
      if (!symbol.includes("/")) {
        const quoteSuffixes = ["USDT", "USDC", "BTC", "ETH", "EXA"];
        const quoteSuffix = quoteSuffixes.find((suffix) => symbol.endsWith(suffix) && symbol.length > suffix.length);
        if (quoteSuffix) symbol = `${symbol.slice(0, -quoteSuffix.length)}/${quoteSuffix}`;
      }
      const [symbolBase, symbolQuote] = symbol.split("/");
      const base = String(source.base_currency ?? source.base ?? symbolBase ?? "").toUpperCase();
      const quote = String(source.quote_currency ?? source.quote ?? symbolQuote ?? "USDT").toUpperCase();
      const priceValue = Number(source.last ?? source.last_price ?? source.last_trade_price ?? source.reference_price ?? source.price ?? source.close);
      const changeValue = Number(source.change24h ?? source.price_change_percent ?? source.change_24h ?? source.change);
      const quoteVolume = Number(source.quote_volume_24h ?? source.quoteVolume ?? 0);
      if (!base) return null;

      return {
        pair: `${base}/${quote}`,
        base,
        quote,
        name: String(source.name ?? source.base_name ?? base),
        price: Number.isFinite(priceValue) && priceValue > 0
          ? priceValue.toLocaleString(undefined, { minimumFractionDigits: priceValue < 1 ? 4 : 2, maximumFractionDigits: priceValue < 1 ? 6 : 2 })
          : "--",
        change: Number.isFinite(changeValue) ? `${changeValue >= 0 ? "+" : ""}${changeValue.toFixed(2)}%` : "--",
        positive: Number.isFinite(changeValue) && changeValue >= 0,
        listedAt: typeof (source.listed_at ?? source.listing_date ?? source.launch_date) === "string"
          ? String(source.listed_at ?? source.listing_date ?? source.launch_date)
          : null,
        quoteVolume: Number.isFinite(quoteVolume) ? quoteVolume : 0,
        referenceOnly: source.can_trade !== true && (source.is_internal === false || source.source_type === "reference"),
      };
    })
    .filter(Boolean) as MarketItem[];
}

function DailyRewardCard({
  points,
  streak,
  target,
  percentage,
  onPress,
}: {
  points: number;
  streak: number;
  target: number;
  percentage: number;
  onPress: () => void;
}) {

  return (
    <AnimatedPressable style={styles.rewardCard} onPress={onPress}>
      <View style={styles.rewardTop}>
        <View className="flex-row items-center">
          <Ionicons name="flame" size={15} color="#facc15" />
          <Text className="ml-1 text-[10px] text-amber-100" style={{ fontFamily: fonts.semibold }}>
            {streak} Day Streak
          </Text>
        </View>
        <Text className="text-[10px] text-violet-50" style={{ fontFamily: fonts.semibold }}>
          {points.toLocaleString()} Points
        </Text>
      </View>
      <View className="mt-2 flex-row items-center justify-between">
        <Text className="text-[9px] text-violet-100/68" style={{ fontFamily: fonts.body }}>
          Progress to {target.toLocaleString()} pts
        </Text>
        <View className="rounded-full bg-auric-300 px-3 py-1">
          <Text className="text-[9px] text-cosmic-950" style={{ fontFamily: fonts.semibold }}>
            Claim
          </Text>
        </View>
      </View>
      <View className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
        <View className="h-full rounded-full bg-auric-300" style={{ width: `${percentage}%` }} />
      </View>
    </AnimatedPressable>
  );
}

export default function DashboardScreen({ fontsReady, homeMode, onHomeModeChange, loadPortfolio, onOpenExaCard, onOpenExaPay, onOpenMarket, onOpenNotifications, onOpenProfile, onOpenSettings, onOpenAssets, onOpenDeposit, onOpenTransactions, onOpenP2P, onOpenStaking, onOpenTrade, onOpenConvert, onOpenWithdraw, onOpenExaAiTrading, onOpenCopyTrading, onOpenTransfer, onOpenGame, onOpenExaLaunch, onOpenSecurity, onOpenServices, onOpenScan, initialServiceAction, onServiceActionHandled }: DashboardScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, logout, request, apiBaseUrl } = useAuth();
  const { preferences: securityPreferences, isSensitiveHidden, toggleSensitiveReveal } = useSecurityPreferences();
  const [portfolio, setPortfolio] = useState<PortfolioSnapshot | null>(null);
  const [portfolioError, setPortfolioError] = useState("");
  const [points, setPoints] = useState<Record<string, unknown> | null>(null);
  const [liveMarkets, setLiveMarkets] = useState<MarketItem[]>([]);
  const [marketError, setMarketError] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [checkins, setCheckins] = useState<CheckInItem[]>([]);
  const [flightState, setFlightState] = useState<Record<string, unknown> | null>(null);
  const [marketFilter, setMarketFilter] = useState("Hot");
  const [marketQuery, setMarketQuery] = useState("");
  const [addCryptoOpen, setAddCryptoOpen] = useState(false);
  const [addCryptoQuery, setAddCryptoQuery] = useState("");
  const [watchlistPairs, setWatchlistPairs] = useState<string[]>([]);
  const [watchlistReady, setWatchlistReady] = useState(false);
  const [watchlistError, setWatchlistError] = useState("");
  const [activePanel, setActivePanel] = useState("Home");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rewardBusy, setRewardBusy] = useState(false);
  const [lastReward, setLastReward] = useState("");
  const [message, setMessage] = useState("");
  const [actionNotice, setActionNotice] = useState("");

  const displayName = user?.name || user?.email || "ExaEarn user";
  const flightSettings = asRecord(flightState?.settings) ?? {};
  const flightProductControl = asRecord(flightSettings.product_control) ?? {};
  const realMoneyFlightReady = flightProductControl.real_money_mode === "READY";
  const accountId = user?.id ?? user?.user_id ?? user?.uid ?? user?.unique_user_id;
  const watchlistKey = accountId == null ? null : dashboardMarketWatchlistKey(String(accountId));
  const initials = useMemo(
    () =>
      String(displayName)
        .split(" ")
        .filter(Boolean)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase() || "EX",
    [displayName],
  );

  const rewardData = getRewardData(points);
  const marketData = liveMarkets;
  const portfolioCurrency = String(portfolio?.currency || "USDT").toUpperCase();
  const portfolioValue = portfolio?.total_value == null ? Number.NaN : Number(portfolio.total_value);
  const dayPnl = portfolio?.day_pnl ?? portfolio?.pnl_24h ?? null;
  const dayPnlPercent = portfolio?.day_pnl_percent ?? portfolio?.pnl_24h_percent ?? null;
  const shellWidth = Math.min(width - 32, width >= 768 ? 760 : 430);
  const showDesktopAssistant = width >= 900;
  const visibleMarkets = useMemo(() => {
    const query = marketQuery.trim().toUpperCase();
    if (query) {
      return marketData
        .filter((market) => `${market.base} ${market.name} ${market.pair}`.toUpperCase().includes(query))
        .slice(0, 3);
    }

    if (marketFilter === "Hot") {
      const preferred = ["BTC", "ETH", "SOL"]
        .map((base) => marketData.find((market) => market.base === base && market.quote === "USDT"))
        .filter((market): market is MarketItem => Boolean(market));
      const ranked = [...marketData].sort((left, right) => right.quoteVolume - left.quoteVolume);
      return [...preferred, ...ranked.filter((market) => !preferred.some((item) => item.pair === market.pair))].slice(0, 3);
    }

    if (marketFilter === "Gainers") {
      return [...marketData]
        .filter((market) => Number.parseFloat(market.change) > 0)
        .sort((left, right) => Number.parseFloat(right.change) - Number.parseFloat(left.change))
        .slice(0, 3);
    }

    if (marketFilter === "Losers") {
      return [...marketData]
        .filter((market) => Number.parseFloat(market.change) < 0)
        .sort((left, right) => Number.parseFloat(left.change) - Number.parseFloat(right.change))
        .slice(0, 3);
    }

    return marketData
      .filter((market) => market.listedAt && Number.isFinite(Date.parse(market.listedAt)))
      .sort((left, right) => Date.parse(right.listedAt || "") - Date.parse(left.listedAt || ""))
      .slice(0, 3);
  }, [marketData, marketFilter, marketQuery]);
  const watchlistMarkets = useMemo(
    () => watchlistPairs.map((pair) => marketData.find((market) => market.pair === pair) ?? {
      pair,
      base: pair.split("/")[0] || pair,
      quote: "USDT",
      name: pair.split("/")[0] || pair,
      price: "--",
      change: "--",
      positive: false,
      listedAt: null,
      quoteVolume: 0,
      referenceOnly: true,
    }),
    [marketData, watchlistPairs],
  );
  const availableToAdd = useMemo(() => {
    const query = addCryptoQuery.trim().toUpperCase();
    return marketData
      .filter((market) => !watchlistPairs.includes(market.pair))
      .filter((market) => !query || `${market.base} ${market.name} ${market.pair}`.toUpperCase().includes(query))
      .slice(0, 30);
  }, [addCryptoQuery, marketData, watchlistPairs]);
  const unreadCount = notifications.length;
  const activeDetails = useMemo(() => {
    const details: Record<string, { icon: keyof typeof Ionicons.glyphMap; title: string; body: string; action: string }> = {
      "Gift Cards": {
        icon: "gift-outline",
        title: "Gift Card Exchange",
        body: "Redeem, swap, and track gift card liquidity with the same wallet identity used on web.",
        action: "Open Rates",
      },
      ExaCard: {
        icon: "card-outline",
        title: "ExaCard",
        body: "Issue virtual cards, fund from your ExaEarn account, control spending, and review provider activity.",
        action: "Open Cards",
      },
      "ExaEarn Staking": {
        icon: "cash-outline",
        title: "ExaEarn Staking",
        body: "Review eligible native PoS assets, network status, and verified reward history.",
        action: "View Pools",
      },
      Games: {
        icon: "game-controller-outline",
        title: "EXA Flight",
        body: "Free-play flight rounds with no withdrawable value. Real-money mode remains disabled pending external approval.",
        action: "Open Demo",
      },
      "NFT Market": {
        icon: "diamond-outline",
        title: "NFT Marketplace",
        body: "Discover collections, owned assets, listings, and utility upgrades.",
        action: "Explore NFTs",
      },
      Crowdfund: {
        icon: "people-outline",
        title: "Crowdfunding Hub",
        body: "Track launch pools, back projects, and follow community-backed opportunities.",
        action: "See Projects",
      },
      Agritech: {
        icon: "leaf-outline",
        title: "Agritech Access",
        body: "Connect to farm-backed products, funding rails, and verified agricultural campaigns.",
        action: "View Farms",
      },
      EdTech: {
        icon: "school-outline",
        title: "EdTech Rewards",
        body: "Continue learning quests and unlock reward paths tied to course progress.",
        action: "Continue",
      },
      More: {
        icon: "apps-outline",
        title: "More Modules",
        body: "Access the rest of the super-app services as they come online.",
        action: "View All",
      },
      Market: {
        icon: "bar-chart-outline",
        title: "Market Desk",
        body: "Live pairs are loaded from the backend when available, with fallback data for preview mode.",
        action: "Refresh",
      },
      Trade: {
        icon: "diamond-outline",
        title: "Trade Console",
        body: "Spot orders, swaps, routing, and market execution belong here when the trade screens are expanded.",
        action: "Prepare Trade",
      },
      P2P: {
        icon: "people-outline",
        title: "P2P Exchange",
        body: "Buyer and seller flows can plug into the existing P2P API routes from this entry point.",
        action: "Find Offers",
      },
      Assets: {
        icon: "wallet-outline",
        title: "Asset Center",
        body: "Balances, funding, deposits, and withdrawals are grouped around the shared backend wallet.",
        action: "Review Wallet",
      },
      Campaigns: {
        icon: "megaphone-outline",
        title: "Campaign Engine",
        body: "Launch and monitor Web3 growth campaigns with AI scoring and reward distribution.",
        action: "Configure",
      },
      Settings: {
        icon: "settings-outline",
        title: "Account Settings",
        body: `Signed in through ${apiBaseUrl}. Manage account preferences or end this session.`,
        action: "Sign Out",
      },
    };
    const walletSymbol = activePanel.endsWith(" Wallet") ? activePanel.replace(" Wallet", "") : "";
    return (
      details[activePanel] || {
        icon: "wallet-outline",
        title: `${walletSymbol || activePanel} Wallet`,
        body: "Quick funding and watchlist actions are ready for the connected wallet flow.",
        action: "Review Asset",
      }
    );
  }, [activePanel, apiBaseUrl]);

  const loadDashboard = async (refresh = false) => {
    setLoading(true);
    setMessage("");
    try {
      const [portfolioPayload, pointsPayload, historyPayload, notificationsPayload, marketsPayload, referenceMarketsPayload, flightPayload] = await Promise.allSettled([
        loadPortfolio(refresh),
        request<Record<string, unknown>>("/api/points", { method: "GET" }),
        request<Record<string, unknown>>("/api/checkin/history", { method: "GET" }),
        request<Record<string, unknown>>("/api/notifications/unread", { method: "GET" }),
        request<Record<string, unknown>>("/api/v1/market/tickers", { method: "GET" }),
        request<Record<string, unknown>>("/api/v1/market/reference-tickers", { method: "GET" }),
        request<Record<string, unknown>>("/api/games/flight/state", { method: "GET" }),
      ]);

      if (portfolioPayload.status === "fulfilled") {
        setPortfolio(portfolioPayload.value.data);
        setPortfolioError(portfolioPayload.value.error);
      } else {
        setPortfolio(null);
        setPortfolioError(portfolioPayload.reason instanceof Error ? portfolioPayload.reason.message : "Portfolio data is unavailable.");
      }
      const portfolioFailure = portfolioPayload.status === "rejected"
        ? portfolioPayload.reason instanceof Error ? portfolioPayload.reason.message : "Portfolio data is unavailable."
        : portfolioPayload.value.error;

      if (pointsPayload.status === "fulfilled") {
        setPoints(pointsPayload.value);
      }

      if (historyPayload.status === "fulfilled") {
        setCheckins(unwrapArray(historyPayload.value) as CheckInItem[]);
      }

      if (notificationsPayload.status === "fulfilled") {
        setNotifications(unwrapArray(notificationsPayload.value) as NotificationItem[]);
      }

      const marketByPair = new Map<string, MarketItem>();
      if (referenceMarketsPayload.status === "fulfilled") {
        normalizeMarkets(referenceMarketsPayload.value).forEach((market) => marketByPair.set(market.pair, market));
      }
      if (marketsPayload.status === "fulfilled") {
        normalizeMarkets(marketsPayload.value).forEach((market) => marketByPair.set(market.pair, market));
      }
      setLiveMarkets([...marketByPair.values()]);
      setMarketError(marketByPair.size === 0 && (marketsPayload.status === "rejected" || referenceMarketsPayload.status === "rejected"));

      if (flightPayload.status === "fulfilled") {
        const data = flightPayload.value.data;
        setFlightState(data && typeof data === "object" ? (data as Record<string, unknown>) : flightPayload.value);
      }

      if (portfolioFailure && pointsPayload.status === "rejected" && marketsPayload.status === "rejected") {
        setMessage(portfolioFailure || apiHelpText);
      }
    } finally {
      setLoading(false);
    }
  };

  const claimDailyReward = async () => {
    setRewardBusy(true);
    setLastReward("");
    try {
      const payload = await request<Record<string, unknown>>("/api/checkin", {
        method: "POST",
        body: JSON.stringify({ device_fingerprint: `mobile-dashboard-${user?.id ?? user?.email ?? "guest"}` }),
      });
      const data = payload.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>) : {};
      const rewardPoints = toNumber(data.reward_points);
      setLastReward(payload.code === "already_claimed" ? "Daily reward already claimed today" : `Claimed ${rewardPoints.toLocaleString()} points`);
      await loadDashboard(true);
    } catch (error) {
      setLastReward(error instanceof Error ? error.message : "Unable to claim your reward right now.");
    } finally {
      setRewardBusy(false);
    }
  };

  const markNotificationsRead = async () => {
    try {
      await request<Record<string, unknown>>("/api/notifications/mark-all-read", { method: "POST" });
      setNotifications([]);
      setNotificationsOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update notifications.");
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  useEffect(() => {
    if (!initialServiceAction) return;
    if (initialServiceAction === "rewards") setRewardOpen(true);
    if (initialServiceAction === "games") setActivePanel("Games");
    onServiceActionHandled?.();
  }, [initialServiceAction, onServiceActionHandled]);

  useEffect(() => {
    let active = true;
    setWatchlistPairs([]);
    setWatchlistError("");
    setWatchlistReady(false);
    if (!watchlistKey) {
      setWatchlistReady(true);
      return () => {
        active = false;
      };
    }

    void readDashboardMarketWatchlist(watchlistKey)
      .then((pairs) => {
        if (active) setWatchlistPairs(pairs);
      })
      .catch((error: unknown) => {
        if (active) setWatchlistError(error instanceof Error ? error.message : "The market watchlist could not be loaded.");
      })
      .finally(() => {
        if (active) setWatchlistReady(true);
      });

    return () => {
      active = false;
    };
  }, [watchlistKey]);

  useEffect(() => {
    if (!watchlistReady || !watchlistKey || watchlistError) return;
    void writeDashboardMarketWatchlist(watchlistKey, watchlistPairs).catch((error: unknown) => {
      setWatchlistError(error instanceof Error ? error.message : "The market watchlist could not be saved.");
    });
  }, [watchlistError, watchlistKey, watchlistPairs, watchlistReady]);

  if (!fontsReady) {
    return <LinearGradient colors={[colors.cosmic950, "#1a0f2e", "#0f1a3a"]} style={styles.fill} />;
  }

  return (
    <LinearGradient colors={["#0b111d", "#0b111d"]} style={styles.fill}>
      <View pointerEvents="none" style={styles.exaBg} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            maxWidth: shellWidth,
            paddingTop: insets.top + 10,
            paddingBottom: insets.bottom + 96,
          },
        ]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadDashboard(true)} tintColor={colors.auric300} />}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View entering={FadeInDown.duration(520)} style={styles.mainCard}>
          <View style={styles.profileCard}>
            <AnimatedPressable style={styles.avatar} onPress={() => onOpenProfile ? onOpenProfile() : onOpenSecurity?.()} accessibilityRole="button" accessibilityLabel="Open profile">
              <Text style={{ color: "#f7f8fa", fontFamily: fonts.semibold, fontSize: 12 }}>
                  {initials}
              </Text>
            </AnimatedPressable>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={16} color="#6f8faf" />
              <TextInput
                accessibilityLabel="Search markets"
                placeholder="Search markets"
                placeholderTextColor="#8491a1"
                returnKeyType="search"
                style={styles.searchInput}
                value={marketQuery}
                onChangeText={setMarketQuery}
                onSubmitEditing={Keyboard.dismiss}
              />
            </View>
            <View style={styles.headerActions}>
              <AnimatedPressable
                style={styles.iconButton}
                onPress={() => onOpenScan ? onOpenScan() : setActionNotice("QR scanning is not available in this app build yet.")}
                accessibilityRole="button"
                accessibilityLabel="Scan QR code"
              >
                <Ionicons name="scan-outline" size={19} color="#6f8faf" />
              </AnimatedPressable>
              <AnimatedPressable style={styles.iconButton} onPress={() => (onOpenSettings ? onOpenSettings() : onOpenSecurity ? onOpenSecurity() : setActivePanel("Settings"))} accessibilityRole="button" accessibilityLabel="Open settings">
                <Ionicons name="settings-outline" size={18} color="#6f8faf" />
              </AnimatedPressable>
              <View style={styles.notificationMenu}>
                <AnimatedPressable style={styles.iconButton} onPress={() => onOpenNotifications ? onOpenNotifications() : setNotificationsOpen((value) => !value)} accessibilityLabel="Open notifications">
                  <Ionicons name="notifications-outline" size={18} color="#6f8faf" />
                  {unreadCount ? <View style={styles.notificationCount}><Text style={styles.notificationCountText}>{unreadCount > 9 ? "9+" : unreadCount}</Text></View> : null}
                </AnimatedPressable>
                {notificationsOpen ? (
                  <View style={[styles.notificationTray, { width: Math.min(width - 32, 320) }]}>
                    <View style={styles.notificationTrayHead}>
                      <View>
                        <Text style={styles.notificationTrayTitle}>Notifications</Text>
                        <Text style={styles.notificationTrayMeta}>{unreadCount} unread</Text>
                      </View>
                      <AnimatedPressable onPress={() => setNotificationsOpen(false)} style={styles.notificationClose}>
                        <Ionicons name="close" size={15} color="rgba(255,255,255,0.78)" />
                      </AnimatedPressable>
                    </View>
                    <View>
                      {notifications.length ? (
                        notifications.slice(0, 4).map((item, index) => (
                          <AnimatedPressable key={String(item.id ?? index)} style={styles.notificationItem}>
                            <View style={styles.notificationDot} />
                            <View className="min-w-0 flex-1">
                              <Text className="text-[10px] text-violet-50" numberOfLines={1} style={{ fontFamily: fonts.semibold }}>
                                {securityPreferences.privateNotifications ? "Private notification" : item.title || item.type || "Notification"}
                              </Text>
                              <Text className="mt-0.5 text-[9px] text-violet-100/62" numberOfLines={2} style={{ fontFamily: fonts.body }}>
                                {securityPreferences.privateNotifications ? "Open ExaEarn to view this notification." : item.message || item.body || "New update available."}
                              </Text>
                            </View>
                            <Text style={styles.notificationTime}>Now</Text>
                          </AnimatedPressable>
                        ))
                      ) : (
                        <Text style={styles.notificationEmpty}>No notifications yet.</Text>
                      )}
                    </View>
                    {notifications.length ? (
                      <AnimatedPressable onPress={markNotificationsRead} style={styles.notificationMarkRead}>
                        <Text style={styles.notificationMarkReadText}>Mark read</Text>
                      </AnimatedPressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>
          </View>
          <View style={styles.modeSwitcherRow}>
            <ModeSwitcher mode={homeMode} onChange={onHomeModeChange} />
          </View>
          <View style={styles.portfolioCard}>
            <View style={styles.portfolioHeading}>
              <Text style={styles.portfolioLabel}>Total Portfolio Value</Text>
              <AnimatedPressable
                style={styles.balanceVisibility}
                onPress={toggleSensitiveReveal}
                accessibilityRole="button"
                accessibilityLabel={isSensitiveHidden ? "Reveal portfolio value" : "Hide portfolio value"}
              >
                <Ionicons name={isSensitiveHidden ? "eye-off-outline" : "eye-outline"} size={17} color="#6f8faf" />
              </AnimatedPressable>
            </View>
            <View style={styles.portfolioCore}>
              <View style={styles.portfolioAmounts}>
                <Text
                  style={[
                    styles.portfolioValue,
                    !isSensitiveHidden && !loading && (portfolioError || !Number.isFinite(portfolioValue)) ? styles.portfolioValueUnavailable : null,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {isSensitiveHidden ? "******" : loading ? "Loading…" : portfolioError || !Number.isFinite(portfolioValue) ? "Unavailable" : formatMoney(portfolioValue, portfolioCurrency)}
                </Text>
                <View style={styles.pnlRow}>
                  <Text style={styles.pnlLabel}>Today's P&L</Text>
                  <Text style={[styles.pnlValue, Number(dayPnl) < 0 ? styles.pnlNegative : null]}>
                    {isSensitiveHidden ? "****" : portfolioError || dayPnl === null || !Number.isFinite(Number(dayPnl)) ? "Unavailable" : `${Number(dayPnl) >= 0 ? "+" : ""}${formatMoney(Number(dayPnl), portfolioCurrency)}`}
                  </Text>
                  {!isSensitiveHidden && dayPnlPercent !== null && Number.isFinite(Number(dayPnlPercent)) ? (
                    <Text style={[styles.pnlPercent, Number(dayPnlPercent) < 0 ? styles.pnlNegative : null]}>
                      {Number(dayPnlPercent) >= 0 ? "+" : ""}{Number(dayPnlPercent).toFixed(2)}%
                    </Text>
                  ) : null}
                </View>
              </View>
              <AnimatedPressable style={styles.assetsLink} onPress={() => onOpenAssets ? onOpenAssets() : setActionNotice("Asset details are not available in this app build yet.")}>
                <Text style={styles.assetsLinkText}>Assets</Text>
                <Ionicons name="chevron-forward" size={14} color="#c1cad4" />
              </AnimatedPressable>
            </View>
            {portfolioError ? (
              <AnimatedPressable style={styles.inlineError} onPress={() => void loadDashboard(true)}>
                <Text style={styles.inlineErrorText}>Portfolio unavailable · Retry</Text>
              </AnimatedPressable>
            ) : null}
          </View>

          <View style={styles.quickActions}>
            {[
              { label: "Deposit", icon: "arrow-down-circle-outline" as const, onPress: onOpenDeposit || (() => setActionNotice("Deposits are not available in the mobile app yet.")) },
              { label: "Withdraw", icon: "arrow-up-circle-outline" as const, onPress: onOpenWithdraw || (() => setActionNotice("Withdrawals are not available in the mobile app yet.")) },
              { label: "Convert", icon: "swap-horizontal-outline" as const, onPress: onOpenConvert || onOpenTrade || (() => setActionNotice("Convert is not available in the mobile app yet.")) },
              { label: "Transfer", icon: "send-outline" as const, onPress: onOpenTransfer },
            ].map((action) => (
              <AnimatedPressable key={action.label} style={styles.quickAction} onPress={action.onPress}>
                <View style={[styles.quickActionIcon, action.label === "Deposit" ? styles.quickActionPriority : null]}>
                  <Ionicons name={action.icon} size={19} color={action.label === "Deposit" ? "#0b111d" : "#6f8faf"} />
                </View>
                <Text style={styles.quickActionLabel}>{action.label}</Text>
              </AnimatedPressable>
            ))}
          </View>

          {actionNotice ? <Text style={styles.actionNotice}>{actionNotice}</Text> : null}

          {message ? (
            <View className="mt-2 rounded-xl border border-rose-300/25 bg-rose-500/10 p-3">
              <Text className="text-[11px] leading-4 text-rose-100" style={{ fontFamily: fonts.body }}>
                {message}
              </Text>
          </View>
          ) : null}

          {activePanel === "Games" ? (
            <View style={styles.flightMobileCard}>
              <View className="flex-row items-start justify-between gap-3">
                <View className="min-w-0 flex-1">
                  <Text className="text-[9px] uppercase tracking-[1.7px] text-cyan-100/80" style={{ fontFamily: fonts.semibold }}>
                    EXA Flight
                  </Text>
                  <Text className="mt-1 text-[17px] text-violet-50" style={{ fontFamily: fonts.display }}>
                    {realMoneyFlightReady ? "Eligible play enabled" : "Free play only"}
                  </Text>
                  <Text className="mt-1 text-[10px] leading-4 text-violet-100/68" style={{ fontFamily: fonts.body }}>
                    {realMoneyFlightReady
                      ? "Participation is controlled by server-side account, eligibility and responsible-gaming checks."
                      : "Demo credits have no withdrawal value and do not affect your ExaEarn balance."}
                  </Text>
                </View>
                <View style={styles.flightDemoBadge}>
                  <Text className="text-[9px] text-cyan-50" style={{ fontFamily: fonts.semibold }}>
                    {realMoneyFlightReady ? "READY" : "DEMO"}
                  </Text>
                </View>
              </View>

              <View style={styles.flightInfoGrid}>
                {[
                  ["Round", `#${String((flightState?.round as Record<string, unknown> | undefined)?.round_number ?? "--")}`],
                  ["State", String((flightState?.round as Record<string, unknown> | undefined)?.round_state ?? (flightState?.round as Record<string, unknown> | undefined)?.status ?? "Unavailable")],
                  ["Realtime", flightState ? "Backend authoritative" : "Reconnect to refresh"],
                  ["Fairness", "Seed hash + reveal"],
                ].map(([label, value]) => (
                  <View key={label} style={styles.flightInfoCell}>
                    <Text className="text-[8px] uppercase tracking-[1.2px] text-violet-100/42" style={{ fontFamily: fonts.semibold }}>{label}</Text>
                    <Text className="mt-1 text-[10px] text-violet-50" numberOfLines={2} style={{ fontFamily: fonts.semibold }}>{value}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.flightSafetyBox}>
                <Ionicons name="shield-checkmark-outline" size={15} color="#a7f3d0" />
                <Text className="ml-2 flex-1 text-[10px] leading-4 text-emerald-100/82" style={{ fontFamily: fonts.body }}>
                  {realMoneyFlightReady
                    ? "The server has enabled eligible real-money participation. Account and responsible-gaming checks still apply."
                    : "Real-money EXA Flight is disabled. Demo play does not affect wallet balances."}
                </Text>
              </View>
              <AnimatedPressable
                style={styles.flightOpenButton}
                onPress={onOpenGame}
                disabled={!onOpenGame}
                accessibilityRole="button"
                accessibilityLabel="Open EXAEARN Aviation game"
              >
                <Text style={styles.flightOpenButtonText}>Open flight game</Text>
                <Ionicons name="arrow-forward" size={14} color="#06121b" />
              </AnimatedPressable>
            </View>
          ) : null}

          <View style={styles.marketSection}>
            <View className="mb-2 flex-row items-center justify-between">
              <View>
                <Text style={styles.sectionTitle}>Markets</Text>
              </View>
              <View style={styles.marketHeaderActions}>
                <AnimatedPressable
                  style={styles.marketHeaderButton}
                  onPress={() => {
                    setAddCryptoQuery("");
                    setAddCryptoOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Add crypto to your watchlist"
                >
                  <Text style={styles.marketHeaderButtonText}>+ Add Crypto</Text>
                </AnimatedPressable>
                <AnimatedPressable style={styles.marketHeaderButton} onPress={() => onOpenMarket?.()}>
                  <Text style={styles.marketHeaderButtonText}>View all ›</Text>
                </AnimatedPressable>
              </View>
            </View>

            <View style={styles.exchangeCard}>
              <View style={styles.marketTabs}>
                  {["Hot", "Gainers", "Losers", "New"].map((tab) => (
                    <AnimatedPressable
                      key={tab}
                      style={[styles.marketTab, marketFilter === tab ? styles.marketTabActive : null]}
                      onPress={() => setMarketFilter(tab)}
                    >
                      <Text style={[styles.marketTabText, marketFilter === tab ? styles.marketTabTextActive : null]}>
                        {tab}
                      </Text>
                    </AnimatedPressable>
                  ))}
              </View>
              <Text style={styles.referenceMarketNotice}>
                Reference prices are for tracking; only activated ExaEarn markets can trade.
              </Text>

              <View style={styles.tableHead}>
                <Text style={[styles.tableHeadText, styles.tableAssetHead]}>Asset</Text>
                <Text style={[styles.tableHeadText, styles.tablePriceHead]}>Price</Text>
                <Text style={[styles.tableHeadText, styles.tableChangeHead]}>24h</Text>
              </View>

              <View>
                {loading ? (
                  <Text style={styles.marketEmpty}>Loading market prices…</Text>
                ) : visibleMarkets.length ? visibleMarkets.map((market) => (
                  <AnimatedPressable key={market.pair} style={styles.exchangeRow} onPress={() => onOpenMarket?.()}>
                    <View style={styles.marketAssetIcon}><Text style={styles.marketAssetInitial}>{market.base.slice(0, 1)}</Text></View>
                    <View style={styles.marketSymbol}>
                      <Text style={styles.exchangeBase}>{market.base}</Text>
                      <Text style={styles.marketPairName}>{market.name} · {market.pair}</Text>
                    </View>
                    <View style={styles.marketValueColumn}>
                      <Text style={styles.exchangePriceText}>{market.price}</Text>
                    </View>
                    <View style={styles.marketChangeColumn}>
                      <Text style={[styles.marketChangeText, market.positive ? styles.exchangeChangePositiveText : styles.exchangeChangeNegativeText]}>
                        {market.change}
                      </Text>
                    </View>
                  </AnimatedPressable>
                )) : (
                  <View style={styles.marketEmptyRow}>
                    <Text style={styles.marketEmpty}>
                      {marketQuery.trim()
                        ? marketError ? "Live market data is unavailable." : "No matching assets found."
                        : marketFilter === "New"
                          ? "No recently activated ExaEarn markets."
                          : marketError ? "Live market data is unavailable." : "No markets are available."}
                    </Text>
                    <AnimatedPressable style={styles.marketRetry} onPress={() => void loadDashboard(true)}>
                      <Text style={styles.marketRetryText}>Retry</Text>
                    </AnimatedPressable>
                  </View>
                )}
              </View>
              {watchlistMarkets.length ? (
                <View style={styles.watchlistSection}>
                  <Text style={styles.watchlistTitle}>Your Crypto</Text>
                  {watchlistMarkets.map((market) => (
                    <View key={market.pair} style={styles.watchlistRow}>
                      <AnimatedPressable style={styles.watchlistMarket} onPress={() => onOpenMarket?.()}>
                        <View style={styles.marketAssetIcon}>
                          <Text style={styles.marketAssetInitial}>{market.base.slice(0, 1)}</Text>
                        </View>
                        <View style={styles.marketSymbol}>
                          <Text style={styles.exchangeBase}>{market.base}</Text>
                          <Text style={styles.marketPairName}>
                            {market.name} · {market.pair}{market.referenceOnly ? " · Reference" : ""}
                          </Text>
                        </View>
                        <Text style={styles.watchlistPrice}>{market.price}</Text>
                      </AnimatedPressable>
                      <AnimatedPressable
                        style={styles.removeWatchlistButton}
                        onPress={() => {
                          setWatchlistError("");
                          setWatchlistPairs((pairs) => pairs.filter((pair) => pair !== market.pair));
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${market.pair} from your crypto watchlist`}
                      >
                        <Ionicons name="close" size={16} color="#aeb8c5" />
                      </AnimatedPressable>
                    </View>
                  ))}
                </View>
              ) : null}
              {watchlistError ? <Text style={styles.watchlistError}>{watchlistError}</Text> : null}
            </View>

          </View>
          <View style={styles.moduleSection}>
            <View style={styles.moduleHeader}>
              <Text style={styles.sectionTitle}>Smart Trading</Text>
            </View>
            <View style={styles.tradingTiles}>
              <AnimatedPressable style={styles.tradingTile} onPress={onOpenExaAiTrading} accessibilityLabel="Open AI Trading">
                <PremiumIcon name="analytics-outline" detailIcon="sparkles-outline" tone="#79d8ff" size={54} />
                <Text style={styles.tileTitle}>AI Trading</Text>
                <Text style={styles.tileSubtitle}>Intelligent market insights</Text>
              </AnimatedPressable>
              <AnimatedPressable
                style={styles.tradingTile}
                onPress={onOpenCopyTrading}
                accessibilityRole="button"
                accessibilityLabel="Open gated Copy Trading"
              >
                <PremiumIcon name="people-outline" detailIcon="copy-outline" tone="#c1a8ff" size={54} />
                <View style={styles.unavailableBadge}><Text style={styles.unavailableText}>Eligibility gated</Text></View>
                <Text style={styles.tileTitle}>Copy Trading</Text>
                <Text style={styles.tileSubtitle}>Follow verified strategies with server checks</Text>
              </AnimatedPressable>
            </View>
          </View>

          <View style={styles.moduleSection}>
            <View style={styles.moduleHeader}>
              <Text style={styles.sectionTitle}>Earn & More</Text>
              <AnimatedPressable style={styles.sectionLink} onPress={onOpenServices}>
                <Text style={styles.sectionLinkText}>All Services ›</Text>
              </AnimatedPressable>
            </View>
            <View style={styles.serviceTiles}>
              {features.map((item) => (
                <AnimatedPressable
                  key={item.label}
                  style={styles.serviceTile}
                  onPress={() => {
                    if (item.label === "Earn") onOpenStaking?.();
                    else if (item.label === "ExaPay") onOpenExaPay?.();
                    else if (item.label === "ExaCard") onOpenExaCard?.();
                    else if (item.label === "ExaLaunch") onOpenExaLaunch?.();
                    else onOpenServices?.();
                  }}
                >
                  <PremiumIcon name={item.icon} tone={item.tone} size={40} />
                  <Text style={styles.serviceTitle}>{item.label}</Text>
                  {item.label === "Earn" ? <Text style={styles.serviceCaption}>Explore staking</Text> : null}
                </AnimatedPressable>
              ))}
            </View>
          </View>
          <DashboardPersonalization request={request} onOpenPanel={setActivePanel} />
        </Animated.View>
      </ScrollView>

      {showDesktopAssistant ? (
        <AnimatedPressable style={styles.aiAssistantButton} onPress={() => setActivePanel("AI Assistant")}>
          <Text className="text-[11px] text-[#F3E8C8]" style={{ fontFamily: fonts.semibold }}>
            AI Assistant
          </Text>
        </AnimatedPressable>
      ) : null}

      <View style={[styles.bottomNavShell, { paddingBottom: insets.bottom }]}>
        <View style={[styles.bottomNav, { maxWidth: shellWidth, alignSelf: "center", width: "100%" }]}>
          {navItems.map((item) => (
            <AnimatedPressable
              key={item.label}
              onPress={() => {
                if (item.label === "Transactions" && onOpenTransactions) {
                  onOpenTransactions();
                  return;
                }
                if (item.label === "Market" && onOpenMarket) {
                  onOpenMarket();
                  return;
                }
                if (item.label === "Trade" && onOpenTrade) {
                  onOpenTrade();
                  return;
                }
                if (item.label === "P2P" && onOpenP2P) {
                  onOpenP2P();
                  return;
                }
                if (item.label === "Assets") {
                  if (onOpenAssets) {
                    onOpenAssets();
                    return;
                  }
                  setActionNotice(`${item.label} is not available in this app build yet.`);
                  return;
                }
                setActivePanel(item.label);
              }}
              style={[styles.navItem, (activePanel === item.label || (item.label === "Home" && activePanel === "Home")) ? styles.navItemActive : null]}
            >
              <Ionicons
                name={item.icon}
                size={21}
                color={activePanel === item.label || (item.label === "Home" && activePanel === "Home") ? colors.auric300 : "rgba(255,255,255,0.55)"}
              />
              <Text
                className={`mt-1 text-[10px] ${activePanel === item.label || (item.label === "Home" && activePanel === "Home") ? "text-auric-300" : "text-white/55"}`}
                style={{ fontFamily: fonts.semibold }}
              >
                {item.label}
              </Text>
              {activePanel === item.label || (item.label === "Home" && activePanel === "Home") ? <View style={styles.navActiveIndicator} /> : null}
              </AnimatedPressable>
            ))}
          </View>
      </View>

      <Modal visible={addCryptoOpen} transparent animationType="slide" onRequestClose={() => setAddCryptoOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.addCryptoModal}>
            <View style={styles.addCryptoHeader}>
              <View style={styles.addCryptoHeaderCopy}>
                <Text style={styles.addCryptoTitle}>Add Crypto</Text>
                <Text style={styles.addCryptoSubtitle}>Choose a supported market to add to Your Crypto.</Text>
              </View>
              <AnimatedPressable style={styles.closeButton} onPress={() => setAddCryptoOpen(false)} accessibilityLabel="Close Add Crypto">
                <Ionicons name="close" size={18} color="#c1cad4" />
              </AnimatedPressable>
            </View>
            <Text style={styles.addCryptoNotice}>
              Reference prices are watch-only. Adding an asset does not activate ExaEarn trading.
            </Text>
            <TextInput
              value={addCryptoQuery}
              onChangeText={setAddCryptoQuery}
              placeholder="Search name or symbol"
              placeholderTextColor="#8290a1"
              style={styles.addCryptoSearch}
              autoCapitalize="characters"
              accessibilityLabel="Search crypto markets"
            />
            {watchlistError ? <Text style={styles.watchlistError}>{watchlistError}</Text> : null}
            {!watchlistKey ? <Text style={styles.addCryptoSessionNote}>Sign in to save this watchlist to your account.</Text> : null}
            <ScrollView style={styles.addCryptoList} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {availableToAdd.length ? availableToAdd.map((market) => (
                <View key={market.pair} style={styles.addCryptoRow}>
                  <View style={styles.marketAssetIcon}>
                    <Text style={styles.marketAssetInitial}>{market.base.slice(0, 1)}</Text>
                  </View>
                  <View style={styles.addCryptoMarketCopy}>
                    <Text style={styles.exchangeBase}>{market.base}</Text>
                    <Text style={styles.marketPairName}>{market.name} · {market.pair}</Text>
                  </View>
                  <View style={styles.addCryptoMarketPrice}>
                    <Text style={styles.watchlistPrice}>{market.price}</Text>
                    <Text style={styles.addCryptoMarketChange}>{market.change}</Text>
                  </View>
                  <AnimatedPressable
                    style={styles.addCryptoAction}
                    onPress={() => {
                      setWatchlistError("");
                      setWatchlistPairs((pairs) => pairs.includes(market.pair) ? pairs : [...pairs, market.pair]);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${market.pair} to your crypto watchlist`}
                  >
                    <Ionicons name="add" size={18} color="#111827" />
                  </AnimatedPressable>
                </View>
              )) : (
                <Text style={styles.addCryptoEmpty}>
                  {loading
                    ? "Loading supported reference markets…"
                    : marketError
                      ? "Reference market data is unavailable. Retry from the dashboard."
                      : addCryptoQuery.trim()
                        ? "No supported crypto matches that search."
                        : "All available markets are already in Your Crypto."}
                </Text>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={rewardOpen} transparent animationType="fade" onRequestClose={() => setRewardOpen(false)}>
        <View style={styles.modalBackdrop}>
          <Animated.View entering={FadeInDown.duration(280)} style={styles.rewardModal}>
            <View className="flex-row items-start justify-between gap-3">
              <View className="min-w-0 flex-1">
                <Text className="text-[10px] uppercase tracking-[1.7px] text-auric-300/80" style={{ fontFamily: fonts.semibold }}>
                  Daily Reward
                </Text>
                <Text className="mt-1 text-[20px] text-violet-50" style={{ fontFamily: fonts.display }}>
                  {rewardData.points.toLocaleString()} points
                </Text>
                <Text className="mt-1 text-[11px] leading-4 text-violet-100/66" style={{ fontFamily: fonts.body }}>
                  {rewardData.streak} day streak toward {rewardData.usdt} USDT redemption.
                </Text>
              </View>
              <AnimatedPressable style={styles.closeButton} onPress={() => setRewardOpen(false)}>
                <Ionicons name="close" size={18} color="rgba(255,255,255,0.7)" />
              </AnimatedPressable>
            </View>

            <View className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
              <View className="h-full rounded-full bg-auric-300" style={{ width: `${rewardData.percentage}%` }} />
            </View>

            <View style={styles.historyBox}>
              <Text className="mb-2 text-[10px] text-violet-100/62" style={{ fontFamily: fonts.semibold }}>
                Recent check-ins
              </Text>
              {checkins.length ? (
                checkins.slice(0, 4).map((item, index) => (
                  <View key={`${item.created_at ?? item.checkin_date ?? index}`} style={styles.historyRow}>
                    <Text className="text-[10px] text-violet-50" style={{ fontFamily: fonts.semibold }}>
                      Day {item.streak_day ?? index + 1}
                    </Text>
                    <Text className="text-[10px] text-auric-300" style={{ fontFamily: fonts.semibold }}>
                      +{toNumber(item.reward_points || 1)} pts
                    </Text>
                  </View>
                ))
              ) : (
                <Text className="text-[10px] text-violet-100/58" style={{ fontFamily: fonts.body }}>
                  Claim today to start your mobile streak.
                </Text>
              )}
            </View>

            {lastReward ? (
              <Text className="mt-3 text-[11px] text-auric-300" style={{ fontFamily: fonts.semibold }}>
                {lastReward}
              </Text>
            ) : null}

            <AnimatedPressable style={[styles.claimButton, rewardBusy ? styles.disabledAction : null]} onPress={claimDailyReward} disabled={rewardBusy}>
              <Text className="text-center text-[12px] text-cosmic-950" style={{ fontFamily: fonts.semibold }}>
                {rewardBusy ? "Claiming..." : "Claim Daily Reward"}
              </Text>
            </AnimatedPressable>
          </Animated.View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    width: "100%",
    alignSelf: "center",
  },
  exaBg: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0,
    backgroundColor: "#0b111d",
  },
  mainCard: {
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
  },
  profileCard: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderRadius: 0,
    borderWidth: 0,
    backgroundColor: "transparent",
    padding: 0,
  },
  modeSwitcherRow: {
    alignItems: "center",
    marginTop: 10,
    marginBottom: 7,
  },
  flightMobileCard: {
    marginTop: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(103,232,249,0.18)",
    backgroundColor: "rgba(8,18,32,0.72)",
    padding: 14,
  },
  flightDemoBadge: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(103,232,249,0.28)",
    backgroundColor: "rgba(103,232,249,0.12)",
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  flightInfoGrid: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  flightInfoCell: {
    width: "48%",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.035)",
    padding: 10,
  },
  flightSafetyBox: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.18)",
    backgroundColor: "rgba(16,185,129,0.08)",
    padding: 10,
  },
  flightOpenButton: {
    minHeight: 40,
    marginTop: 12,
    borderRadius: 13,
    backgroundColor: "#f8c84a",
    paddingHorizontal: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  flightOpenButtonText: {
    color: "#06121b",
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
  },
  notificationMenu: {
    position: "relative",
  },
  notificationTray: {
    position: "absolute",
    top: 42,
    right: 0,
    zIndex: 60,
    width: 320,
    maxWidth: 320,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    borderRadius: 8,
    backgroundColor: "rgba(11,16,30,0.96)",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 22 },
    shadowOpacity: 0.42,
    shadowRadius: 55,
    elevation: 24,
  },
  notificationTrayHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  notificationTrayTitle: {
    color: "#ffffff",
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  notificationTrayMeta: {
    marginTop: 2,
    color: "rgba(255,255,255,0.55)",
    fontFamily: fonts.body,
    fontSize: 11,
  },
  notificationClose: {
    width: 26,
    height: 26,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  notificationItem: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  notificationDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    marginTop: 6,
    backgroundColor: colors.auric300,
  },
  notificationTime: {
    color: "rgba(255,255,255,0.52)",
    fontFamily: fonts.body,
    fontSize: 10,
  },
  notificationEmpty: {
    color: "rgba(255,255,255,0.62)",
    fontFamily: fonts.body,
    fontSize: 11,
    padding: 12,
  },
  notificationMarkRead: {
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "flex-start",
  },
  notificationMarkReadText: {
    color: colors.auric300,
    fontFamily: fonts.semibold,
    fontSize: 10,
  },
  avatar: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#253247",
    backgroundColor: "#121b29",
  },
  iconButton: {
    position: "relative",
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
  },
  headerQrImage: { width: 26, height: 26, borderRadius: 4 },
  notificationCount: {
    position: "absolute",
    top: 1,
    right: 0,
    minWidth: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.auric500,
  },
  notificationCountText: {
    color: "#090b12",
    fontSize: 10,
    fontWeight: "800",
  },
  notificationPanel: {
    marginTop: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.18)",
    backgroundColor: "rgba(9,13,24,0.86)",
    padding: 10,
  },
  notificationRow: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
    paddingVertical: 7,
  },
  miniAction: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.24)",
    backgroundColor: "rgba(212,175,55,0.1)",
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  campaignHero: {
    minHeight: 78,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 12,
    overflow: "hidden",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.045)",
    paddingHorizontal: 12,
    paddingVertical: 12,
    shadowColor: colors.auric500,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
  },
  campaignOrbit: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.32)",
    backgroundColor: "rgba(212,175,55,0.8)",
  },
  campaignMetric: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.24)",
    backgroundColor: "rgba(212,175,55,0.1)",
  },
  portfolioCard: {
    marginTop: 8,
    borderRadius: 0,
    borderWidth: 0,
    borderColor: "transparent",
    backgroundColor: "transparent",
    paddingHorizontal: 0,
    paddingVertical: 4,
  },
  balanceAccent: {
    width: 118,
    height: 2,
    marginTop: 2,
    borderRadius: 1,
    backgroundColor: "rgba(212,175,55,0.5)",
  },
  pnlPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(12,17,30,0.78)",
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  addFunds: {
    minHeight: 28,
    justifyContent: "center",
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    backgroundColor: colors.auric500,
    paddingHorizontal: 10,
  },
  rewardCard: {
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.13)",
    backgroundColor: "rgba(14,18,31,0.72)",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  rewardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  featuresCard: {
    marginTop: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(12,17,30,0.78)",
    padding: 16,
    shadowColor: "#9b59ff",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
  },
  featuresGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignContent: "flex-start",
    justifyContent: "flex-start",
  },
  featureCard: {
    minHeight: 88,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(12,17,30,0.78)",
    paddingHorizontal: 5,
    paddingVertical: 8,
  },
  featureIconWrap: {
    position: "relative",
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 7,
    overflow: "hidden",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  featureImage: {
    width: 27,
    height: 27,
    borderRadius: 9,
  },
  featureLucide: {
    position: "absolute",
    right: -4,
    bottom: -4,
    borderRadius: 999,
    backgroundColor: "rgba(10,5,18,0.82)",
    padding: 2,
  },
  modulePanel: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.18)",
    backgroundColor: "rgba(255,255,255,0.045)",
    padding: 10,
  },
  moduleIcon: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.26)",
    backgroundColor: "rgba(212,175,55,0.1)",
  },
  moduleAction: {
    minHeight: 30,
    justifyContent: "center",
    borderRadius: 9,
    backgroundColor: colors.auric500,
    paddingHorizontal: 10,
  },
  marketSection: {
    marginTop: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#1e2a3a",
    backgroundColor: "#121b29",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  marketAdd: {
    minHeight: 26,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.36)",
    backgroundColor: "rgba(212,175,55,0.13)",
    paddingHorizontal: 8,
  },
  tickerWrap: {
    marginHorizontal: -9,
    marginBottom: 7,
  },
  tickerChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginRight: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.24)",
    backgroundColor: "rgba(255,255,255,0.045)",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  tickerHot: {
    borderColor: "rgba(34,197,94,0.24)",
  },
  tickerCool: {
    borderColor: "rgba(248,113,113,0.24)",
  },
  exchangeCard: {
    overflow: "hidden",
    borderRadius: 0,
    borderWidth: 0,
    borderColor: "transparent",
    backgroundColor: "transparent",
  },
  liveBadge: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(34,197,94,0.24)",
    backgroundColor: "rgba(34,197,94,0.14)",
    paddingLeft: 17,
    paddingRight: 8,
    paddingVertical: 5,
  },
  tableHead: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingTop: 7,
    paddingBottom: 5,
  },
  tableHeadText: {
    flex: 1,
    color: "rgba(148,163,184,0.78)",
    fontSize: 9,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  tableAssetHead: {
    flex: 1,
  },
  tablePriceHead: {
    width: 82,
    flex: 0,
    textAlign: "right",
  },
  tableChangeHead: {
    width: 62,
    flex: 0,
    textAlign: "right",
  },
  alignRight: {
    textAlign: "right",
  },
  exchangeRow: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  exchangePair: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
    gap: 3,
  },
  exchangeStar: {
    width: 21,
    height: 21,
    marginRight: 2,
    borderRadius: 7,
    backgroundColor: "rgba(255,255,255,0.04)",
    alignItems: "center",
    justifyContent: "center",
  },
  exchangeStarActive: {
    shadowColor: colors.auric500,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
  },
  exchangeBase: {
    color: "#f8fafc",
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  exchangeQuote: {
    color: "rgba(148,163,184,0.78)",
    fontFamily: fonts.body,
    fontSize: 9,
  },
  exchangePrice: {
    width: 84,
    alignItems: "flex-end",
  },
  exchangePriceText: {
    color: "#f8fafc",
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  exchangePriceMeta: {
    color: "rgba(148,163,184,0.78)",
    fontFamily: fonts.body,
    fontSize: 9,
  },
  exchangeChangePill: {
    minWidth: 58,
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 6,
    alignItems: "center",
  },
  exchangeChangePositive: {
    backgroundColor: "rgba(34,197,94,0.16)",
  },
  exchangeChangeNegative: {
    backgroundColor: "rgba(239,68,68,0.16)",
  },
  exchangeChangeText: {
    fontFamily: fonts.semibold,
    fontSize: 10,
  },
  exchangeChangePositiveText: {
    color: "#86efac",
  },
  exchangeChangeNegativeText: {
    color: "#fca5a5",
  },
  exchangeSpark: {
    position: "absolute",
    left: "48%",
    top: 10,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
    width: 42,
    height: 25,
    opacity: 0.38,
    pointerEvents: "none",
  },
  exchangeSparkBar: {
    width: 4,
    borderRadius: 999,
    backgroundColor: colors.auric500,
  },
  quickAdd: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  quickAddLabel: {
    color: "rgba(226,232,240,0.68)",
    fontFamily: fonts.semibold,
    fontSize: 10,
  },
  quickAddButtons: {
    flexDirection: "row",
    gap: 5,
  },
  quickAddButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.24)",
    borderRadius: 999,
    backgroundColor: "rgba(212,175,55,0.09)",
    paddingHorizontal: 7,
    paddingVertical: 5,
  },
  quickAddButtonText: {
    color: "#fde68a",
    fontFamily: fonts.semibold,
    fontSize: 10,
  },
  aiStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 7,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.04)",
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  bottomNavShell: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "transparent",
  },
  aiAssistantButton: {
    position: "absolute",
    right: 20,
    bottom: 100,
    zIndex: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.6)",
    backgroundColor: "#111827",
    paddingHorizontal: 16,
    paddingVertical: 10,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 18,
    elevation: 10,
  },
  bottomNav: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    marginHorizontal: 0,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#202b3b",
    backgroundColor: "#101927",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.44,
    shadowRadius: 18,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  navItem: {
    minWidth: 44,
    alignItems: "center",
    flex: 1,
    borderRadius: 9,
    paddingHorizontal: 2,
    paddingTop: 6,
    paddingBottom: 4,
  },
  navItemActive: {
    borderWidth: 1,
    borderColor: "rgba(212,175,55,0.28)",
    backgroundColor: "rgba(212,175,55,0.1)",
  },
  navActiveIndicator: {
    marginTop: 3,
    width: 34,
    height: 2.5,
    borderRadius: 1,
    backgroundColor: colors.auric500,
    shadowColor: colors.auric500,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 8,
  },
  navImage: {
    width: 24,
    height: 24,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(4,6,14,0.72)",
    padding: 12,
  },
  addCryptoModal: {
    width: "100%",
    maxWidth: 430,
    maxHeight: "86%",
    alignSelf: "center",
    borderWidth: 1,
    borderColor: "#29374a",
    borderRadius: 16,
    backgroundColor: "#121b29",
    padding: 14,
  },
  addCryptoHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  addCryptoHeaderCopy: { minWidth: 0, flex: 1 },
  addCryptoTitle: { color: "#f7f8fa", fontFamily: fonts.semibold, fontSize: 17 },
  addCryptoSubtitle: { marginTop: 2, color: "#9aa5b2", fontFamily: fonts.body, fontSize: 10 },
  addCryptoNotice: { marginTop: 9, color: "#c5b47d", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  addCryptoSearch: {
    minHeight: 42,
    marginTop: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    borderRadius: 10,
    backgroundColor: "#0d1424",
    paddingHorizontal: 11,
    color: "#ffffff",
    fontFamily: fonts.body,
    fontSize: 12,
  },
  addCryptoSessionNote: { marginTop: 7, color: "#9aa5b2", fontFamily: fonts.body, fontSize: 10 },
  addCryptoList: { marginTop: 8, maxHeight: 420 },
  addCryptoRow: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
    paddingVertical: 6,
  },
  addCryptoMarketCopy: { minWidth: 0, flex: 1 },
  addCryptoMarketPrice: { minWidth: 72, alignItems: "flex-end", gap: 2 },
  addCryptoMarketChange: { color: "#a9b5c3", fontFamily: fonts.body, fontSize: 9 },
  addCryptoAction: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: colors.auric500,
  },
  addCryptoEmpty: { paddingVertical: 20, color: "#9aa5b2", fontFamily: fonts.body, fontSize: 11, textAlign: "center" },
  rewardModal: {
    width: "100%",
    maxWidth: 430,
    alignSelf: "center",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(12,16,28,0.98)",
    padding: 16,
    shadowColor: "#9b59ff",
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.25,
    shadowRadius: 36,
  },
  closeButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  historyBox: {
    marginTop: 14,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.04)",
    padding: 10,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.06)",
    paddingVertical: 7,
  },
  claimButton: {
    minHeight: 44,
    justifyContent: "center",
    marginTop: 14,
    borderRadius: 16,
    backgroundColor: colors.auric500,
    paddingHorizontal: 14,
  },
  disabledAction: {
    opacity: 0.62,
  },
  heroChain: {
    position: "absolute",
    right: 0,
    top: 0,
    height: 140,
    width: 160,
  },
  heroBlock: {
    position: "absolute",
    right: 24,
    top: 20,
    height: 48,
    width: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(103,232,249,0.42)",
    backgroundColor: "rgba(34,211,238,0.13)",
    transform: [{ rotate: "12deg" }],
  },
  heroBlockTwo: {
    right: 68,
    top: 61,
    borderColor: "rgba(249,226,173,0.4)",
    backgroundColor: "rgba(249,226,173,0.11)",
    transform: [{ rotate: "-13deg" }],
  },
  heroBlockThree: {
    right: 14,
    top: 88,
    borderColor: "rgba(167,139,250,0.42)",
    backgroundColor: "rgba(167,139,250,0.13)",
    transform: [{ rotate: "23deg" }],
  },
  searchBox: {
    height: 44,
    minWidth: 0,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderWidth: 1,
    borderColor: "#202b3b",
    borderRadius: 9,
    backgroundColor: "#121b29",
    paddingHorizontal: 10,
  },
  searchInput: {
    minWidth: 0,
    flex: 1,
    paddingVertical: 0,
    color: "#f4f6f8",
    fontFamily: fonts.body,
    fontSize: 12,
  },
  portfolioHeading: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  portfolioLabel: { color: "#9aa5b2", fontFamily: fonts.body, fontSize: 12 },
  balanceVisibility: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  portfolioCore: {
    minHeight: 70,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  portfolioAmounts: { minWidth: 0, flex: 1 },
  portfolioValue: { color: "#f7f8fa", fontFamily: fonts.display, fontSize: 22, lineHeight: 29 },
  portfolioValueUnavailable: { color: "#9aa5b2", fontSize: 15, lineHeight: 21 },
  pnlRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 5, marginTop: 4 },
  pnlLabel: { color: "#909cac", fontFamily: fonts.body, fontSize: 11 },
  pnlValue: { color: "#41c796", fontFamily: fonts.semibold, fontSize: 11 },
  pnlPercent: {
    color: "#41c796",
    backgroundColor: "#153528",
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 2,
    fontFamily: fonts.semibold,
    fontSize: 10,
  },
  pnlNegative: { color: "#ec7180" },
  assetsLink: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    borderWidth: 1,
    borderColor: "#28364a",
    borderRadius: 7,
    backgroundColor: "#121b29",
    paddingHorizontal: 9,
  },
  assetsLinkText: { color: "#c1cad4", fontFamily: fonts.semibold, fontSize: 11 },
  inlineError: { minHeight: 40, justifyContent: "center" },
  inlineErrorText: { color: "#e19a9e", fontFamily: fonts.body, fontSize: 11 },
  quickActions: { flexDirection: "row", justifyContent: "space-around", gap: 8, marginTop: 5, marginBottom: 8 },
  actionNotice: {
    marginBottom: 8,
    color: "#b8c2cf",
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: "center",
  },
  quickAction: { minWidth: 0, minHeight: 68, flex: 1, alignItems: "center", justifyContent: "center", gap: 5 },
  quickActionIcon: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#121b29",
  },
  quickActionPriority: { backgroundColor: "#d6b467" },
  quickActionLabel: { color: "#dce1e7", fontFamily: fonts.semibold, fontSize: 11 },
  sectionTitle: { color: "#f7f8fa", fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22 },
  marketHeaderActions: { flexDirection: "row", alignItems: "center", gap: 2 },
  marketHeaderButton: { minHeight: 40, justifyContent: "center", paddingHorizontal: 4 },
  marketHeaderButtonText: { color: "#d6b467", fontFamily: fonts.semibold, fontSize: 10 },
  marketTabs: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "stretch",
    gap: 2,
    borderBottomWidth: 1,
    borderBottomColor: "#202c3d",
  },
  marketTab: {
    minWidth: 48,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
    paddingHorizontal: 8,
  },
  marketTabActive: { borderBottomColor: "#d6b467" },
  marketTabText: { color: "#94a0ae", fontFamily: fonts.body, fontSize: 11 },
  marketTabTextActive: { color: "#e1c77f", fontFamily: fonts.semibold },
  referenceMarketNotice: { paddingHorizontal: 10, paddingVertical: 7, color: "#aab5c4", fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  marketAssetIcon: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
    backgroundColor: "#202b3a",
  },
  marketAssetInitial: { color: "#d6b467", fontFamily: fonts.semibold, fontSize: 11 },
  marketSymbol: { minWidth: 0, flex: 1, gap: 2 },
  marketPairName: { color: "#929eac", fontFamily: fonts.body, fontSize: 10 },
  marketValueColumn: { minWidth: 82, alignItems: "flex-end", gap: 2 },
  marketChangeColumn: { width: 62, alignItems: "flex-end" },
  marketChangeText: { fontFamily: fonts.semibold, fontSize: 10 },
  watchlistSection: { marginTop: 6, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", paddingTop: 7 },
  watchlistTitle: { marginBottom: 3, color: "#c7d0dc", fontFamily: fonts.semibold, fontSize: 10 },
  watchlistRow: { minHeight: 44, flexDirection: "row", alignItems: "center", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.05)" },
  watchlistMarket: { minWidth: 0, flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 },
  watchlistPrice: { color: "#f1f5f9", fontFamily: fonts.semibold, fontSize: 10, textAlign: "right" },
  removeWatchlistButton: { width: 34, height: 36, alignItems: "center", justifyContent: "center" },
  watchlistError: { marginTop: 6, color: "#fca5a5", fontFamily: fonts.body, fontSize: 10, lineHeight: 14 },
  marketEmptyRow: { minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  marketEmpty: { color: "#9aa5b2", fontFamily: fonts.body, fontSize: 11, textAlign: "center" },
  marketRetry: { minHeight: 40, justifyContent: "center", borderRadius: 6, backgroundColor: "#202b3a", paddingHorizontal: 10 },
  marketRetryText: { color: "#e2e7ec", fontFamily: fonts.semibold, fontSize: 11 },
  moduleSection: { marginTop: 14 },
  moduleHeader: { minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 4 },
  tradingTiles: { flexDirection: "row", gap: 9 },
  tradingTile: {
    minWidth: 0,
    minHeight: 124,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#202c3d",
    borderRadius: 10,
    backgroundColor: "#121b29",
    padding: 8,
  },
  premiumIconFrame: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    padding: 2,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 14,
    elevation: 5,
  },
  premiumIconBackground: {
    width: "100%",
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: 12,
  },
  premiumIconAura: {
    position: "absolute",
    top: -8,
    right: -8,
    width: 32,
    height: 32,
    borderRadius: 16,
    opacity: 0.22,
  },
  premiumIconDetail: {
    position: "absolute",
    right: 1,
    bottom: 1,
    width: 19,
    height: 19,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    borderRadius: 7,
    backgroundColor: "#0b111d",
  },
  tradingTileDisabled: { opacity: 0.75 },
  unavailableBadge: {
    position: "absolute",
    top: 10,
    right: 10,
    borderWidth: 1,
    borderColor: "#414a57",
    borderRadius: 5,
    backgroundColor: "#0b111d",
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  unavailableText: { color: "#b7c0ca", fontFamily: fonts.semibold, fontSize: 8, textTransform: "uppercase" },
  tileTitle: { color: "#f5f7f9", fontFamily: fonts.semibold, fontSize: 11 },
  tileSubtitle: { color: "#9aa8b8", fontFamily: fonts.body, fontSize: 9, textAlign: "center" },
  serviceTiles: { flexDirection: "row", gap: 7 },
  serviceTile: {
    minWidth: 0,
    minHeight: 76,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 9,
    paddingHorizontal: 2,
    paddingVertical: 4,
  },
  serviceTitle: { color: "#e2e6eb", fontFamily: fonts.semibold, fontSize: 10 },
  serviceCaption: { color: "#909cac", fontFamily: fonts.body, fontSize: 8 },
  sectionLink: { minHeight: 40, justifyContent: "center", paddingHorizontal: 4 },
  sectionLinkText: { color: "#a4afbd", fontFamily: fonts.semibold, fontSize: 10 },
});






