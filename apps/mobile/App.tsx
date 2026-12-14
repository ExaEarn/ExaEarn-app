import "./global.css";

import { Sora_600SemiBold } from "@expo-google-fonts/sora";
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
} from "@expo-google-fonts/space-grotesk";
import { Ionicons } from "@expo/vector-icons";
import {
  buildDashboardPreferences,
  experienceOptions,
  formatLanguageLabel,
  goalOptions,
  inferInterests,
  interestOptions,
  recommendExperienceMode,
  searchLanguages,
} from "@exaearn/config";
import { useFonts } from "expo-font";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Image,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider, useAuth } from "./src/context/AuthContext";
import { LanguageProvider, useLanguage } from "./src/context/LanguageContext";
import { SecurityPreferencesProvider } from "./src/context/SecurityPreferencesContext";
import { ConnectivityProvider, useConnectivity } from "./src/context/ConnectivityContext";
import { SecurityLifecycleGuard } from "./src/components/SecurityLifecycleGuard";
import { GlobalErrorProvider, useGlobalError } from "./src/errors/GlobalErrorContext";
import { ErrorBoundary } from "./src/errors/ErrorBoundary";
import { createAppError } from "./src/errors/errorMessageRegistry";
import { resolveTransactionStatus } from "./src/errors/TransactionStatusResolver";
import AssetsScreen from "./src/screens/AssetsScreen";
import SendScreen from "./src/screens/SendScreen";
import AllServicesScreen from "./src/screens/AllServicesScreen";
import AgriTechScreen from "./src/screens/AgriTechScreen";
import BillPaymentsScreen from "./src/screens/BillPaymentsScreen";
import DepositScreen from "./src/screens/DepositScreen";
import FiatWithdrawalScreen from "./src/screens/FiatWithdrawalScreen";
import DashboardScreen, { type DashboardPortfolioLoadResult } from "./src/screens/DashboardScreen";
import MoneyDashboardScreen, {
  createMoneyDashboardCache,
  type MoneyDashboardCache,
  type MoneyDashboardTab,
} from "./src/screens/MoneyDashboardScreen";
import CrowdfundingScreen from "./src/screens/CrowdfundingScreen";
import ExaCardScreen from "./src/screens/ExaCardScreen";
import ExaPayScreen from "./src/screens/ExaPayScreen";
import ExaPayOfflinePayScreen from "./src/screens/ExaPayOfflinePayScreen";
import ExaPayPaymentReviewScreen from "./src/screens/ExaPayPaymentReviewScreen";
import ExaPayPaymentResultScreen from "./src/screens/ExaPayPaymentResultScreen";
import ExaPayNearbyDevicesScreen from "./src/screens/ExaPayNearbyDevicesScreen";
import ExaPaySyncRedeemScreen from "./src/screens/ExaPaySyncRedeemScreen";
import ExaPayTransferDraftScreen from "./src/screens/ExaPayTransferDraftScreen";
import type {
  ExaPayPaymentDraft,
  ExaPayPaymentResult,
} from "./src/services/exaPayPaymentReviewModel";
import ExaSkillsScreen from "./src/screens/ExaSkillsScreen";
import TokenScreen from "./src/screens/TokenScreen";
import GiftcardScreen from "./src/screens/GiftcardScreen";
import GameScreen from "./src/screens/GameScreen";
import MarketScreen from "./src/screens/MarketScreen";
import NotificationActivityScreen from "./src/screens/NotificationActivityScreen";
import NftMarketplaceScreen from "./src/screens/NftMarketplaceScreen";
import ExaLaunchScreen from "./src/screens/ExaLaunchScreen";
import StakingScreen from "./src/screens/StakingScreen";
import SupportScreen from "./src/screens/SupportScreen";
import TradeScreen from "./src/screens/TradeScreen";
import ExaAiTradingScreen from "./src/screens/ExaAiTradingScreen";
import CopyTradingScreen from "./src/screens/CopyTradingScreen";
import P2PMarketplaceScreen from "./src/screens/P2PMarketplaceScreen";
import MerchantApplicationScreen from "./src/screens/MerchantApplicationScreen";
import TradingGuidelinesScreen from "./src/screens/TradingGuidelinesScreen";
import WithdrawalScreen from "./src/screens/WithdrawalScreen";
import SecurityCenterScreen from "./src/screens/SecurityCenterScreen";
import ProfileScreen from "./src/screens/ProfileScreen";
import ProfileAppearanceScreen from "./src/screens/ProfileAppearanceScreen";
import KycVerificationScreen from "./src/screens/KycVerificationScreen";
import ReferralProgramScreen from "./src/screens/ReferralProgramScreen";
import AboutExaEarnScreen from "./src/screens/AboutExaEarnScreen";
import SettingsScreen from "./src/screens/SettingsScreen";
import SmartAccessScreen from "./src/screens/SmartAccessScreen";
import { authEntryRoute } from "./src/services/smartAccessModel";
import { hasNativePasscode, readRememberedSmartAccessIdentity } from "./src/services/smartAccessNativeCredential";
import UnifiedTransactionHistoryScreen from "./src/screens/UnifiedTransactionHistoryScreen";
import TransactionResultScreen from "./src/screens/TransactionResultScreen";
import type { HistorySource } from "./src/services/transactionHistoryAdapter";
import type { HomeMode } from "./src/components/ModeSwitcher";
import type { TransactionResult } from "./src/services/transactionResultMapper";
import { colors, fonts } from "./src/theme/colors";

type RouteName = "dashboard" | "services" | "billPayments" | "profile" | "profileAppearance" | "kyc" | "referral" | "about" | "settings" | "assets" | "send" | "deposit" | "withdraw" | "fiatWithdrawal" | "security" | "loginDevices" | "staking" | "giftcard" | "exacard" | "exapay" | "exapayOffline" | "exapayNearby" | "exapaySyncRedeem" | "exapayTransferDraft" | "exapayReview" | "exapayResult" | "exaskills" | "agritech" | "token" | "market" | "trade" | "game" | "exaai" | "copyTrading" | "p2p" | "merchantApplication" | "activity" | "transactionHistory" | "transactionDetail" | "support" | "tradingGuidelines" | "crowdfunding" | "nft" | "exalaunch";
type AuthScreenMode = "login" | "register" | "forgotPassword" | "needHelp" | "resetPassword" | "forgotAccountAppeal" | "accountRecoveryEntry";
type AuthRecoveryMode = Exclude<AuthScreenMode, "login" | "register">;

const goalIcons: Record<string, keyof typeof Ionicons.glyphMap> = {
  buy_trade: "bar-chart-outline",
  send_pay: "send-outline",
  grow_assets: "trending-up-outline",
  trade_smarter: "sparkles-outline",
  p2p: "business-outline",
  explore: "compass-outline",
};

export default function App() {
  const [fontsReady] = useFonts({
    Sora_600SemiBold,
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
  });

  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <ConnectivityProvider>
          <LanguageProvider>
            <AuthProvider>
              <SecurityPreferencesProvider>
                <GlobalErrorProvider>
                  <StatusBar style="light" />
                  <ErrorBoundary>
                    <SecurityLifecycleGuard>
                      <RootShell fontsReady={fontsReady} />
                    </SecurityLifecycleGuard>
                  </ErrorBoundary>
                </GlobalErrorProvider>
              </SecurityPreferencesProvider>
            </AuthProvider>
          </LanguageProvider>
        </ConnectivityProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootShell({ fontsReady }: { fontsReady: boolean }) {
  const { user, authReady, request } = useAuth();
  const { presentError } = useGlobalError();
  const portfolioCacheRef = useRef<{
    userId: string | number | undefined;
    snapshots: Map<string, DashboardPortfolioLoadResult>;
    pending: Map<string, Promise<DashboardPortfolioLoadResult>>;
  } | null>(null);
  if (!portfolioCacheRef.current || portfolioCacheRef.current.userId !== user?.id) {
    portfolioCacheRef.current = { userId: user?.id, snapshots: new Map(), pending: new Map() };
  }
  const loadPortfolio = useCallback((refresh = false, baseCurrency?: string): Promise<DashboardPortfolioLoadResult> => {
    const cache = portfolioCacheRef.current;
    if (!cache) return Promise.resolve({ data: null, error: "Portfolio data is unavailable." });
    const currency = baseCurrency?.trim().toUpperCase() || "";
    const cacheKey = currency || "__default__";
    const pending = cache.pending.get(cacheKey);
    if (pending) return pending;
    const snapshot = cache.snapshots.get(cacheKey);
    if (!refresh && snapshot) return Promise.resolve(snapshot);
    const defaultSnapshot = cache.snapshots.get("__default__");
    if (!refresh && currency && defaultSnapshot?.data?.currency?.toUpperCase() === currency) {
      cache.snapshots.set(cacheKey, defaultSnapshot);
      return Promise.resolve(defaultSnapshot);
    }

    const url = currency ? `/api/portfolio?base_currency=${encodeURIComponent(currency)}` : "/api/portfolio";
    const requestPromise = request<Record<string, unknown>>(url, { method: "GET" })
      .then((payload) => {
        const source = payload.data;
        const data = source && typeof source === "object" && !Array.isArray(source)
          ? source as Record<string, unknown>
          : payload;
        return { data, error: "" };
      })
      .catch((error: unknown) => ({
        data: null,
        error: error instanceof Error ? error.message : "Portfolio data is unavailable.",
      }));
    cache.pending.set(cacheKey, requestPromise);
    void requestPromise.then((result) => {
      if (portfolioCacheRef.current !== cache) return;
      cache.snapshots.set(cacheKey, result);
      cache.pending.delete(cacheKey);
      if (cacheKey === "__default__" && typeof result.data?.currency === "string") {
        cache.snapshots.set(result.data.currency.toUpperCase(), result);
      }
    });
    return requestPromise;
  }, [request]);
  const [homeMode, setHomeMode] = useState<HomeMode>("exchange");
  const [moneyDashboardVisited, setMoneyDashboardVisited] = useState(false);
  const [moneyDashboardTab, setMoneyDashboardTab] = useState<MoneyDashboardTab>("Home");
  const moneyDashboardCacheRef = useRef<MoneyDashboardCache | null>(null);
  if (!moneyDashboardCacheRef.current || moneyDashboardCacheRef.current.userId !== user?.id) {
    moneyDashboardCacheRef.current = createMoneyDashboardCache(user?.id);
  }
  const moneyDashboardCache = moneyDashboardCacheRef.current;
  const modeProgress = useSharedValue(0);
  const exchangeLayerStyle = useAnimatedStyle(() => ({
    opacity: 1 - modeProgress.value,
    transform: [{ translateX: -12 * modeProgress.value }],
  }));
  const moneyLayerStyle = useAnimatedStyle(() => ({
    opacity: modeProgress.value,
    transform: [{ translateX: 12 * (1 - modeProgress.value) }],
  }));
  const [route, setRoute] = useState<RouteName>("dashboard");
  const [accountPageReturnRoute, setAccountPageReturnRoute] = useState<"profile" | "settings">("profile");
  const [kycReturnRoute, setKycReturnRoute] = useState<RouteName>("profile");
  const [activityReturnRoute, setActivityReturnRoute] = useState<RouteName>("dashboard");
  const [supportReturnRoute, setSupportReturnRoute] = useState<RouteName>("dashboard");
  const [guidelinesReturnRoute, setGuidelinesReturnRoute] = useState<RouteName>("dashboard");
  const [securityReturnRoute, setSecurityReturnRoute] = useState<RouteName>("dashboard");
  const [securityInitialPage, setSecurityInitialPage] = useState<"center" | "sessions" | "history" | "password">("center");
  const [assetsReturnRoute, setAssetsReturnRoute] = useState<RouteName>("dashboard");
  const [sendReturnRoute, setSendReturnRoute] = useState<RouteName>("dashboard");
  const [sendInitialAsset, setSendInitialAsset] = useState<string | null>(null);
  const [marketReturnRoute, setMarketReturnRoute] = useState<RouteName>("dashboard");
  const [assetsInitialSelection, setAssetsInitialSelection] = useState<{
    asset: string;
    account: "funding" | "unified_trading";
  } | null>(null);
  const [offlinePayMethod, setOfflinePayMethod] = useState<"bluetooth" | "qr" | "nearby">("bluetooth");
  const [transferDraftMode, setTransferDraftMode] = useState<"online" | "qr">("online");
  const [transferDraftReturnRoute, setTransferDraftReturnRoute] = useState<RouteName>("exapay");
  const [exapayReturnRoute, setExapayReturnRoute] = useState<RouteName>("dashboard");
  const [paymentDraft, setPaymentDraft] = useState<ExaPayPaymentDraft | null>(null);
  const [paymentResult, setPaymentResult] = useState<ExaPayPaymentResult | null>(null);
  const [reviewReturnRoute, setReviewReturnRoute] = useState<RouteName>("exapay");
  const [historyReturnRoute, setHistoryReturnRoute] = useState<RouteName>("dashboard");
  const [depositReturnRoute, setDepositReturnRoute] = useState<RouteName>("dashboard");
  const [p2pReturnRoute, setP2pReturnRoute] = useState<RouteName>("dashboard");
  const [p2pInitialTradeSide, setP2pInitialTradeSide] = useState<"buy" | "sell">("buy");
  const [p2pInitialTradingMode, setP2pInitialTradingMode] = useState<"p2p" | "express" | "blockTrade" | null>(null);
  const [merchantApplicationReturnRoute, setMerchantApplicationReturnRoute] = useState<RouteName>("dashboard");
  const [historySource, setHistorySource] = useState<HistorySource | undefined>();
  const [selectedHistoryTransaction, setSelectedHistoryTransaction] = useState<TransactionResult | null>(null);
  const [tradeInitialProductTab, setTradeInitialProductTab] = useState<"Convert" | "Spot" | "Futures">("Spot");
  const [tradeInitialPair, setTradeInitialPair] = useState<string | null>(null);
  const [tradeInitialSide, setTradeInitialSide] = useState<"buy" | "sell">("buy");
  const [tradeReturnRoute, setTradeReturnRoute] = useState<RouteName>("dashboard");
  const [gameReturnRoute, setGameReturnRoute] = useState<RouteName>("dashboard");
  const [withdrawReturnRoute, setWithdrawReturnRoute] = useState<RouteName>("dashboard");
  const [serviceReturnRoute, setServiceReturnRoute] = useState<"dashboard" | "services">("dashboard");
  const [dashboardServiceAction, setDashboardServiceAction] = useState<"rewards" | "games" | null>(null);

  useEffect(() => {
    modeProgress.value = withTiming(homeMode === "money" ? 1 : 0, { duration: 220 });
  }, [homeMode, modeProgress]);

  useEffect(() => {
    setHomeMode("exchange");
    setMoneyDashboardVisited(false);
    setMoneyDashboardTab("Home");
  }, [user?.id]);

  const changeHomeMode = (mode: HomeMode) => {
    if (mode === "money") setMoneyDashboardVisited(true);
    setHomeMode(mode);
  };

  const openTransactionHistory = (source?: HistorySource, returnRoute: RouteName = route) => {
    setHistorySource(source);
    setHistoryReturnRoute(returnRoute);
    setRoute("transactionHistory");
  };
  const openTrade = (
    initialTab: "Convert" | "Spot" | "Futures" = "Spot",
    returnRoute: RouteName = route,
    initialPair: string | null = null,
    initialSide: "buy" | "sell" = "buy",
  ) => {
    setTradeInitialProductTab(initialTab);
    setTradeInitialPair(initialPair);
    setTradeInitialSide(initialSide);
    setTradeReturnRoute(returnRoute);
    setRoute("trade");
  };
  const openExaPay = (returnRoute: RouteName = route) => {
    setExapayReturnRoute(returnRoute);
    setRoute("exapay");
  };
  const openMarket = (returnRoute: RouteName = route) => {
    setMarketReturnRoute(returnRoute);
    setRoute("market");
  };
  const openAssets = (
    returnRoute: RouteName = route,
    initialSelection: { asset: string; account: "funding" | "unified_trading" } | null = null,
  ) => {
    setAssetsReturnRoute(returnRoute);
    setAssetsInitialSelection(initialSelection);
    setRoute("assets");
  };
  const openSend = (returnRoute: RouteName = route, initialAsset: string | null = null) => {
    setSendReturnRoute(returnRoute);
    setSendInitialAsset(initialAsset);
    setRoute("send");
  };
  const openGame = (returnRoute: RouteName = route) => {
    setGameReturnRoute(returnRoute);
    setRoute("game");
  };
  const openTransferDraft = (mode: "online" | "qr" = "online", returnRoute: RouteName = route) => {
    setPaymentDraft(null);
    setPaymentResult(null);
    setTransferDraftMode(mode);
    setTransferDraftReturnRoute(returnRoute);
    setRoute("exapayTransferDraft");
  };
  const openWithdrawal = (returnRoute: RouteName = route) => {
    setWithdrawReturnRoute(returnRoute);
    setRoute("withdraw");
  };
  const openDeposit = (returnRoute: RouteName = route) => {
    setDepositReturnRoute(returnRoute);
    setRoute("deposit");
  };
  const openP2P = (
    returnRoute: RouteName = route,
    initialTradeSide: "buy" | "sell" = "buy",
    initialTradingMode?: "p2p" | "express" | "blockTrade",
  ) => {
    setP2pReturnRoute(returnRoute);
    setP2pInitialTradeSide(initialTradeSide);
    setP2pInitialTradingMode(initialTradingMode ?? null);
    setRoute("p2p");
  };
  const openTradingGuidelines = (returnRoute: RouteName = route) => {
    setGuidelinesReturnRoute(returnRoute);
    setRoute("tradingGuidelines");
  };
  const openMerchantApplication = (returnRoute: RouteName = route) => {
    setMerchantApplicationReturnRoute(returnRoute);
    setRoute("merchantApplication");
  };
  const openServices = () => {
    setServiceReturnRoute("dashboard");
    setRoute("services");
  };
  const navigateService = (serviceId: string) => {
    setServiceReturnRoute("services");
    switch (serviceId) {
      case "spot":
        openTrade("Spot");
        break;
      case "futures":
        openTrade("Futures");
        break;
      case "convert":
        openTrade("Convert");
        break;
      case "markets":
        openMarket();
        break;
      case "exaai":
        setRoute("exaai");
        break;
      case "copy-trading":
        setRoute("copyTrading");
        break;
      case "earn":
        setRoute("staking");
        break;
      case "rewards":
        setDashboardServiceAction("rewards");
        setRoute("dashboard");
        break;
      case "gaming":
        openGame("services");
        break;
      case "exapay":
        openExaPay();
        break;
      case "exapay-offline":
        openExaPay();
        break;
      case "exacard":
        setRoute("exacard");
        break;
      case "p2p":
        openP2P("services");
        break;
      case "merchant":
        openMerchantApplication("services");
        break;
      case "gift-cards":
        setRoute("giftcard");
        break;
      case "bill-payments":
        setRoute("billPayments");
        break;
      case "send-money":
        openSend("services");
        break;
      case "add-funds":
        openDeposit("services");
        break;
      case "withdraw":
        openWithdrawal();
        break;
      case "exaskills":
        setRoute("exaskills");
        break;
      case "agritech":
        setRoute("agritech");
        break;
      case "exa-token":
        setRoute("token");
        break;
      case "crowdfunding":
        setRoute("crowdfunding");
        break;
      case "nft":
        setRoute("nft");
        break;
      case "exalaunch":
        setRoute("exalaunch");
        break;
      default:
        break;
    }
  };

  if (!authReady) {
    return (
      <View style={[styles.fill, { justifyContent: "center", alignItems: "center", backgroundColor: "#090b12" }]}>
        <ActivityIndicator size="small" color="#dce4ec" />
      </View>
    );
  }

  if (!user) {
    return <AuthScreen fontsReady={fontsReady} />;
  }

  if (route === "billPayments") {
    return (
      <BillPaymentsScreen
        fontsReady={fontsReady}
        initialCurrency={moneyDashboardCache.displayCurrency}
        initialPortfolio={moneyDashboardCache.portfolio}
        initialPortfolioError={moneyDashboardCache.portfolioError}
        initialPortfolioLoaded={moneyDashboardCache.dashboardLoaded}
        loadPortfolio={loadPortfolio}
        onBack={() => setRoute(serviceReturnRoute)}
        onAddMoney={() => openDeposit("billPayments")}
        onSupport={() => {
          setSupportReturnRoute("billPayments");
          setRoute("support");
        }}
      />
    );
  }

  if (route === "services") {
    return <AllServicesScreen fontsReady={fontsReady} onBack={() => setRoute("dashboard")} onNavigate={navigateService} />;
  }

  if (route === "exalaunch") {
    return <ExaLaunchScreen fontsReady={fontsReady} request={request} onBack={() => setRoute("services")} />;
  }

  if (route === "profile") {
    return (
      <ProfileScreen
        fontsReady={fontsReady}
        onBack={() => setRoute("dashboard")}
        onOpenKyc={() => {
          setKycReturnRoute("profile");
          setRoute("kyc");
        }}
        onOpenReferral={() => {
          setAccountPageReturnRoute("profile");
          setRoute("referral");
        }}
        onOpenAbout={() => {
          setAccountPageReturnRoute("profile");
          setRoute("about");
        }}
        onOpenAppearance={() => setRoute("profileAppearance")}
        onOpenSecurity={() => {
          setSecurityReturnRoute("profile");
          setSecurityInitialPage("center");
          setRoute("security");
        }}
        onOpenChangePassword={() => {
          setSecurityReturnRoute("profile");
          setSecurityInitialPage("password");
          setRoute("security");
        }}
        onOpenLoginDevices={() => {
          setSecurityReturnRoute("profile");
          setSecurityInitialPage("sessions");
          setRoute("loginDevices");
        }}
        onOpenNotifications={() => {
          setActivityReturnRoute("profile");
          setRoute("activity");
        }}
        onOpenActivity={() => {
          setActivityReturnRoute("profile");
          setRoute("activity");
        }}
        onOpenSupport={() => {
          setSupportReturnRoute("profile");
          setRoute("support");
        }}
        onOpenMerchant={() => openMerchantApplication("profile")}
      />
    );
  }

  if (route === "kyc") {
    return <KycVerificationScreen fontsReady={fontsReady} onBack={() => setRoute(kycReturnRoute)} />;
  }

  if (route === "referral") {
    return <ReferralProgramScreen fontsReady={fontsReady} onBack={() => setRoute(accountPageReturnRoute)} />;
  }

  if (route === "about") {
    return <AboutExaEarnScreen fontsReady={fontsReady} onBack={() => setRoute(accountPageReturnRoute)} onExplore={openServices} />;
  }

  if (route === "profileAppearance") {
    return <ProfileAppearanceScreen fontsReady={fontsReady} onBack={() => setRoute("profile")} />;
  }

  if (route === "settings") {
    return (
      <SettingsScreen
        fontsReady={fontsReady}
        onBack={() => setRoute("dashboard")}
        onOpenPersonalization={() => setRoute("dashboard")}
        onOpenSecurity={() => {
          setSecurityReturnRoute("settings");
          setSecurityInitialPage("center");
          setRoute("security");
        }}
        onOpenLoginDevices={() => {
          setSecurityReturnRoute("settings");
          setSecurityInitialPage("sessions");
          setRoute("loginDevices");
        }}
        onOpenKyc={() => {
          setKycReturnRoute("settings");
          setRoute("kyc");
        }}
        onOpenReferral={() => {
          setAccountPageReturnRoute("settings");
          setRoute("referral");
        }}
        onOpenAbout={() => {
          setAccountPageReturnRoute("settings");
          setRoute("about");
        }}
        onOpenActivity={() => {
          setActivityReturnRoute("settings");
          setRoute("activity");
        }}
        onOpenSupport={() => {
          setSupportReturnRoute("settings");
          setRoute("support");
        }}
        onOpenAssets={() => {
          setAssetsReturnRoute("settings");
          setAssetsInitialSelection(null);
          setRoute("assets");
        }}
      />
    );
  }

  if (route === "security") {
    return (
      <SecurityCenterScreen
        fontsReady={fontsReady}
        onBack={() => setRoute(securityReturnRoute)}
        onOpenExaPay={() => openExaPay()}
        onOpenExaCard={() => setRoute("exacard")}
        initialPage={securityInitialPage}
      />
    );
  }

  if (route === "loginDevices") {
    return (
      <SecurityCenterScreen
        fontsReady={fontsReady}
        onBack={() => setRoute(securityReturnRoute)}
        onOpenExaPay={() => openExaPay()}
        onOpenExaCard={() => setRoute("exacard")}
        initialPage="sessions"
      />
    );
  }

  if (route === "staking") {
    return <StakingScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} onOpenTransactions={() => openTransactionHistory("staking", "staking")} />;
  }

  if (route === "giftcard") {
    return <GiftcardScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} onOpenTransactions={() => openTransactionHistory("giftcard", "giftcard")} />;
  }

  if (route === "exacard") {
    return <ExaCardScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} onOpenTransactions={() => openTransactionHistory("card", "exacard")} />;
  }

  if (route === "exapay") {
    return (
      <ExaPayScreen
        fontsReady={fontsReady}
        onBack={() => setRoute(exapayReturnRoute)}
        onOpenHome={() => setRoute("dashboard")}
        onOpenMarkets={openMarket}
        onOpenNotifications={() => {
          setActivityReturnRoute("exapay");
          setRoute("activity");
        }}
        onOpenTransactions={() => {
          openTransactionHistory("exapay", "exapay");
        }}
        onOpenMore={() => setRoute("dashboard")}
        onOpenSyncRedeem={() => setRoute("exapaySyncRedeem")}
        onOpenTransfer={(mode = "online") => openTransferDraft(mode, "exapay")}
        onOpenOfflinePay={(method = "bluetooth") => {
          setPaymentDraft(null);
          setPaymentResult(null);
          if (method === "nearby") {
            setRoute("exapayNearby");
            return;
          }
          setOfflinePayMethod(method);
          setRoute("exapayOffline");
        }}
      />
    );
  }

  if (route === "exapayOffline") {
    return (
      <ExaPayOfflinePayScreen
        fontsReady={fontsReady}
        initialMethod={offlinePayMethod}
        initialDraft={paymentDraft?.channel === "bluetooth" ? paymentDraft : null}
        onBack={() => {
          setPaymentDraft(null);
          setRoute("exapay");
        }}
        onOpenQr={() => {
          openTransferDraft("qr", "exapayOffline");
        }}
        onReview={(draft) => {
          setPaymentDraft(draft);
          setReviewReturnRoute("exapayOffline");
          setRoute("exapayReview");
        }}
      />
    );
  }

  if (route === "exapayNearby") {
    return (
      <ExaPayNearbyDevicesScreen
        fontsReady={fontsReady}
        onBack={() => setRoute("exapay")}
        onOpenQrFallback={() => {
          openTransferDraft("qr", "exapayNearby");
        }}
        onViewAllHistory={() => {
          openTransactionHistory("exapay", "exapayNearby");
        }}
      />
    );
  }

  if (route === "exapayTransferDraft") {
    return (
      <ExaPayTransferDraftScreen
        fontsReady={fontsReady}
        mode={transferDraftMode}
        initialDraft={paymentDraft}
        onBack={() => setRoute(transferDraftReturnRoute)}
        onContinue={(draft) => {
          setPaymentDraft(draft);
          setReviewReturnRoute("exapayTransferDraft");
          setRoute("exapayReview");
        }}
      />
    );
  }

  if (route === "exapayReview" && paymentDraft) {
    return (
      <ExaPayPaymentReviewScreen
        fontsReady={fontsReady}
        draft={paymentDraft}
        onBack={() => setRoute(reviewReturnRoute)}
        onCancel={() => {
          setPaymentDraft(null);
          setRoute("exapay");
        }}
        onResult={(draft, result) => {
          setPaymentDraft(draft);
          setPaymentResult(result);
          setRoute("exapayResult");
          if (result.outcome === "recovery-required") {
            presentError(createAppError({ code: "recovery_required", reference: result.reference }), {
              check_transfer: async () => {
                const status = await resolveTransactionStatus(result.reference, (path) => request<Record<string, unknown>>(path, { method: "GET" }));
                if (status === "settled") {
                  presentError(createAppError({ code: "transaction_settled", reference: result.reference }));
                  return;
                }
                openTransactionHistory("exapay", "exapayResult");
              },
              contact_support: () => setRoute("support"),
            });
          }
        }}
      />
    );
  }

  if (route === "exapayResult" && paymentDraft && paymentResult) {
    return (
      <ExaPayPaymentResultScreen
        fontsReady={fontsReady}
        draft={paymentDraft}
        result={paymentResult}
        onDone={() => {
          setPaymentDraft(null);
          setPaymentResult(null);
          setRoute("exapay");
        }}
      />
    );
  }

  if (route === "exapaySyncRedeem") {
    return (
      <ExaPaySyncRedeemScreen
        fontsReady={fontsReady}
        onBack={() => setRoute("exapay")}
        onViewAllHistory={() => {
          openTransactionHistory("exapay", "exapaySyncRedeem");
        }}
        onOpenRecoverySupport={() => {
          setSupportReturnRoute("exapaySyncRedeem");
          setRoute("support");
        }}
      />
    );
  }

  if (route === "exaskills") {
    return <ExaSkillsScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} />;
  }

  if (route === "agritech") {
    return <AgriTechScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} />;
  }

  if (route === "token") {
    return <TokenScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} />;
  }

  if (route === "assets") {
    return (
      <AssetsScreen
        fontsReady={fontsReady}
        onBack={() => setRoute(assetsReturnRoute)}
        onOpenTransactions={() => openTransactionHistory(undefined, "assets")}
        onOpenTrade={() => openTrade("Convert")}
        onOpenSend={(asset) => openSend("assets", asset ?? null)}
        onOpenWithdraw={() => openWithdrawal()}
        onOpenDeposit={() => openDeposit("assets")}
        initialAsset={assetsInitialSelection?.asset}
        initialAccount={assetsInitialSelection?.account}
      />
    );
  }

  if (route === "send") {
    return (
      <SendScreen
        fontsReady={fontsReady}
        initialAsset={sendInitialAsset}
        onBack={() => setRoute(sendReturnRoute)}
      />
    );
  }

  if (route === "game") {
    return <GameScreen fontsReady={fontsReady} onBack={() => setRoute(gameReturnRoute)} />;
  }

  if (route === "deposit") {
    return <DepositScreen fontsReady={fontsReady} onBack={() => setRoute(depositReturnRoute)} onOpenP2P={() => openP2P("deposit")} />;
  }

  if (route === "withdraw") {
    return (
      <WithdrawalScreen
        fontsReady={fontsReady}
        onBack={() => setRoute(withdrawReturnRoute)}
        onOpenFiatWithdrawal={() => setRoute("fiatWithdrawal")}
        onOpenP2P={() => openP2P("withdraw", "sell")}
        onOpenTransactions={() => openTransactionHistory(undefined, "withdraw")}
      />
    );
  }

  if (route === "fiatWithdrawal") {
    return <FiatWithdrawalScreen fontsReady={fontsReady} onBack={() => setRoute("withdraw")} />;
  }

  if (route === "market") {
    return (
      <MarketScreen
        fontsReady={fontsReady}
        onBack={() => setRoute(marketReturnRoute)}
        onOpenTrade={(pair, side) => openTrade("Spot", "market", pair ?? null, side)}
        onOpenFutures={() => openTrade("Futures", "market")}
        onOpenP2P={() => openP2P("market")}
        onOpenAssets={() => openAssets("market")}
      />
    );
  }

  if (route === "trade") {
    return <TradeScreen fontsReady={fontsReady} initialProductTab={tradeInitialProductTab} initialPair={tradeInitialPair} initialSide={tradeInitialSide} onBack={() => setRoute(tradeReturnRoute)} onOpenTransactions={() => openTransactionHistory("exchange", "trade")} onOpenAssets={() => openAssets("trade")} />;
  }

  if (route === "exaai") {
    return <ExaAiTradingScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} />;
  }

  if (route === "copyTrading") {
    return <CopyTradingScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} />;
  }

  if (route === "merchantApplication") {
    return (
      <MerchantApplicationScreen
        fontsReady={fontsReady}
        onBack={() => setRoute(merchantApplicationReturnRoute)}
        onOpenTradingGuidelines={() => openTradingGuidelines("merchantApplication")}
        onOpenKyc={() => {
          setKycReturnRoute("merchantApplication");
          setRoute("kyc");
        }}
      />
    );
  }

  if (route === "p2p") {
    return (
      <P2PMarketplaceScreen
        fontsReady={fontsReady}
        initialTradeSide={p2pInitialTradeSide}
        initialTradingMode={p2pInitialTradingMode ?? undefined}
        onBack={() => setRoute(p2pReturnRoute)}
        onOpenKyc={() => {
          setKycReturnRoute("p2p");
          setRoute("kyc");
        }}
        onOpenSupport={() => {
          setSupportReturnRoute("p2p");
          setRoute("support");
        }}
        onOpenTradingGuidelines={() => openTradingGuidelines("p2p")}
        onOpenSecurity={() => {
          setSecurityReturnRoute("p2p");
          setSecurityInitialPage("center");
          setRoute("security");
        }}
        onOpenMerchantApplication={() => openMerchantApplication("p2p")}
      />
    );
  }

  if (route === "activity") {
    return <NotificationActivityScreen fontsReady={fontsReady} onBack={() => setRoute(activityReturnRoute)} />;
  }

  if (route === "transactionHistory") {
    return (
      <UnifiedTransactionHistoryScreen
        fontsReady={fontsReady}
        initialSource={historySource}
        onBack={() => setRoute(historyReturnRoute)}
        onOpenTransaction={(transaction) => {
          setSelectedHistoryTransaction(transaction);
          setRoute("transactionDetail");
        }}
      />
    );
  }

  if (route === "transactionDetail" && selectedHistoryTransaction) {
    return (
      <TransactionResultScreen
        fontsReady={fontsReady}
        transaction={selectedHistoryTransaction}
        returnLabel="Back to history"
        onReturn={() => setRoute("transactionHistory")}
      />
    );
  }

  if (route === "support") {
    return (
      <SupportScreen
        fontsReady={fontsReady}
        onBack={() => setRoute(supportReturnRoute)}
        onOpenTradingGuidelines={() => openTradingGuidelines("support")}
      />
    );
  }

  if (route === "tradingGuidelines") {
    return (
      <TradingGuidelinesScreen
        fontsReady={fontsReady}
        onBack={() => setRoute(guidelinesReturnRoute)}
        onOpenSupport={() => {
          setSupportReturnRoute("tradingGuidelines");
          setRoute("support");
        }}
        onOpenP2P={(mode) => openP2P("tradingGuidelines", "buy", mode)}
        onOpenKyc={() => {
          setKycReturnRoute("tradingGuidelines");
          setRoute("kyc");
        }}
        onOpenMerchantApplication={() => openMerchantApplication("tradingGuidelines")}
        onOpenSecurity={() => {
          setSecurityReturnRoute("tradingGuidelines");
          setSecurityInitialPage("center");
          setRoute("security");
        }}
      />
    );
  }

  if (route === "crowdfunding") {
    return <CrowdfundingScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} onOpenSupport={() => setRoute("support")} />;
  }

  if (route === "nft") {
    return <NftMarketplaceScreen fontsReady={fontsReady} onBack={() => setRoute(serviceReturnRoute)} />;
  }

  const openMoneyRoute = (nextRoute: RouteName) => {
    setServiceReturnRoute("dashboard");
    if (nextRoute === "security") {
      setSecurityReturnRoute("dashboard");
      setSecurityInitialPage("center");
    }
    setRoute(nextRoute);
  };

  return (
    <View style={styles.fill}>
      <Animated.View
        style={[styles.fill, StyleSheet.absoluteFillObject, exchangeLayerStyle]}
        pointerEvents={homeMode === "exchange" ? "auto" : "none"}
        accessibilityElementsHidden={homeMode !== "exchange"}
        importantForAccessibility={homeMode === "exchange" ? "auto" : "no-hide-descendants"}
      >
        <DashboardScreen
          fontsReady={fontsReady}
          homeMode={homeMode}
          onHomeModeChange={changeHomeMode}
          loadPortfolio={loadPortfolio}
          onOpenExaCard={() => setRoute("exacard")}
          onOpenExaPay={() => openExaPay()}
          onOpenMarket={openMarket}
          onOpenNotifications={() => {
            setActivityReturnRoute("dashboard");
            setRoute("activity");
          }}
          onOpenAssets={() => openAssets("dashboard")}
          onOpenScan={() => openTransferDraft("qr", "dashboard")}
          onOpenDeposit={() => openDeposit("dashboard")}
          onOpenStaking={() => setRoute("staking")}
          onOpenTrade={() => openTrade("Spot")}
          onOpenExaAiTrading={() => setRoute("exaai")}
          onOpenCopyTrading={() => setRoute("copyTrading")}
          onOpenServices={openServices}
          initialServiceAction={dashboardServiceAction}
          onServiceActionHandled={() => setDashboardServiceAction(null)}
          onOpenTransfer={() => openSend("dashboard")}
          onOpenGame={() => openGame("dashboard")}
          onOpenExaLaunch={() => setRoute("exalaunch")}
          onOpenSecurity={() => {
            setSecurityReturnRoute("dashboard");
            setSecurityInitialPage("center");
            setRoute("security");
          }}
          onOpenProfile={() => setRoute("profile")}
          onOpenSettings={() => setRoute("settings")}
          onOpenTransactions={() => openTransactionHistory(undefined, "dashboard")}
          onOpenP2P={() => openP2P("dashboard")}
          onOpenConvert={() => openTrade("Convert")}
          onOpenWithdraw={() => openWithdrawal()}
        />
      </Animated.View>

      {moneyDashboardVisited ? (
        <Animated.View
          style={[styles.fill, StyleSheet.absoluteFillObject, moneyLayerStyle]}
          pointerEvents={homeMode === "money" ? "auto" : "none"}
          accessibilityElementsHidden={homeMode !== "money"}
          importantForAccessibility={homeMode === "money" ? "auto" : "no-hide-descendants"}
        >
          <MoneyDashboardScreen
            active={homeMode === "money"}
            activeTab={moneyDashboardTab}
            cache={moneyDashboardCache}
            loadPortfolio={loadPortfolio}
            onTabChange={setMoneyDashboardTab}
            onModeChange={changeHomeMode}
            onOpenProfile={() => openMoneyRoute("profile")}
            onOpenSettings={() => openMoneyRoute("settings")}
            onOpenNotifications={() => {
              setActivityReturnRoute("dashboard");
              setRoute("activity");
            }}
            onOpenDeposit={() => openDeposit("dashboard")}
            onOpenTransfer={() => openTransferDraft("online", "dashboard")}
            onOpenScan={() => openTransferDraft("qr", "dashboard")}
            onOpenExaPay={() => {
              setServiceReturnRoute("dashboard");
              openExaPay("dashboard");
            }}
            onOpenExaCard={() => openMoneyRoute("exacard")}
            onOpenConvert={() => {
              setServiceReturnRoute("dashboard");
              openTrade("Convert");
            }}
            onOpenStaking={() => openMoneyRoute("staking")}
            onOpenExaAi={() => openMoneyRoute("exaai")}
            onOpenAssets={() => openAssets("dashboard")}
            onOpenAccountAsset={(asset, account) => openAssets("dashboard", { asset, account })}
            onOpenTransactions={() => openTransactionHistory(undefined, "dashboard")}
            onOpenGiftCards={() => openMoneyRoute("giftcard")}
            onOpenP2P={() => openP2P("dashboard")}
            onOpenServices={openServices}
            onOpenBillPayments={() => openMoneyRoute("billPayments")}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

function AuthScreen({ fontsReady }: { fontsReady: boolean }) {
  const {
    login,
    register,
    checkAccountAvailability,
    forgotPassword,
    resetPassword,
    authError,
    authLoading,
    hasStoredSession,
    sessionValidationState,
    startGoogleLogin,
    isGoogleAuthLoading,
    googleAuthError,
    isGoogleConfigured,
  } = useAuth();
  const connectivity = useConnectivity();
  const { width } = useWindowDimensions();
  const isWide = width >= 1024;
  const screenTitleStyle = {
    fontSize: Math.min(34, Math.max(24, width * 0.05)),
    lineHeight: Math.min(39, Math.max(29, width * 0.057)),
  };
  const isRegistrationCompact = width <= 600;
  const [mode, setMode] = useState<AuthScreenMode>("login");
  const [showPasswordForm, setShowPasswordForm] = useState(true);
  const [smartAccessAvailable, setSmartAccessAvailable] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [remember, setRemember] = useState(false);
  const [localMessage, setLocalMessage] = useState("");
  const [registrationStage, setRegistrationStage] = useState(0);
  const [registrationSubmitted, setRegistrationSubmitted] = useState(false);
  const [experience, setExperience] = useState("");
  const [goal, setGoal] = useState("");
  const [interests, setInterests] = useState<string[]>([]);
  const [modeOverride, setModeOverride] = useState("");
  const { language, languageCode, setLanguageCode, t } = useLanguage();
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false);
  const [languageSearch, setLanguageSearch] = useState("");
  const languageResults = useMemo(() => searchLanguages(languageSearch), [languageSearch]);
  const passwordPattern = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\w\s]).{10,}$/;
  const emailPattern = /^\S+@\S+\.\S+$/;
  const passwordsMatch = !password || !passwordConfirmation || password === passwordConfirmation;
  const effectiveInterests = interests.length ? interests : goal ? inferInterests(goal) : [];
  const recommendedMode = useMemo(
    () => recommendExperienceMode(experience, goal, effectiveInterests),
    [effectiveInterests, experience, goal],
  );
  const selectedMode = modeOverride || recommendedMode;
  const orderedInterests = useMemo(() => {
    const preferred = inferInterests(goal);
    return [...interestOptions].sort(
      (left, right) => Number(preferred.includes(right.id)) - Number(preferred.includes(left.id)),
    );
  }, [goal]);

  useEffect(() => {
    let active = true;
    if (!hasStoredSession || connectivity.state !== "ONLINE") {
      setSmartAccessAvailable(false);
      return () => { active = false; };
    }

    void readRememberedSmartAccessIdentity()
      .then((identity) => identity ? hasNativePasscode(identity.accountId) : false)
      .then((available) => {
        if (active) setSmartAccessAvailable(available);
      })
      .catch(() => {
        if (active) setSmartAccessAvailable(false);
      });

    return () => { active = false; };
  }, [connectivity.state, hasStoredSession]);

  const connectivityMessage = connectivity.state === "OFFLINE"
    ? "You are offline. You can open ExaEarn, but sign-in and online services need a connection."
    : connectivity.state === "LIMITED_CONNECTION"
      ? "Your device has network access, but ExaEarn services are not responding. Your saved session will be rechecked when service returns."
      : connectivity.state === "RECONNECTING"
        ? "Reconnecting securely. Account access will resume only after ExaEarn verifies your saved session."
        : connectivity.state === "INITIALIZING"
          ? "Checking your connection. Sign-in will be available when ExaEarn confirms its service is reachable."
          : "";

  const canSubmitLogin = Boolean(email.trim() && password.trim());
  const canSubmitRegistration = Boolean(
    name.trim()
    && emailPattern.test(email.trim())
    && passwordPattern.test(password)
    && password === passwordConfirmation,
  );

  const navigateAuthMode = (nextMode: AuthScreenMode) => {
    setMode(nextMode);
    setLocalMessage("");
    setShowPasswordForm(true);
  };

  const openRegister = () => {
    setMode("register");
    setRegistrationStage(0);
    setRegistrationSubmitted(false);
    setLocalMessage("");
    setShowPasswordForm(true);
  };

  const openLogin = () => {
    navigateAuthMode("login");
    setRegistrationStage(0);
    setLocalMessage("");
    setShowPasswordForm(true);
  };

  const handleLogin = async () => {
    setLocalMessage("");
    const result = await login({ email, password });
    if (!result.success) {
        setLocalMessage(result.message || "We could not sign you in right now.");
    }
  };

  const handleRegistrationAdvance = async () => {
    setLocalMessage("");

    if (registrationStage === 0) {
        setRegistrationSubmitted(true);
        if (!canSubmitRegistration) {
          setLocalMessage("Please review the required details and password requirements.");
          return;
        }

        const availability = await checkAccountAvailability({
          name,
          email,
          password,
          passwordConfirmation,
          referralCode,
        });

        if (availability.success && !availability.exists) {
          setRegistrationStage(1);
        }
      return;
    }

    if (registrationStage < 4) {
        setRegistrationStage((stage) => stage + 1);
        return;
    }

    const dashboardPreferences = buildDashboardPreferences({
        experience,
        goal,
        interests,
        selectedMode,
    });
    const result = await register({
        name,
        email,
        password,
        passwordConfirmation,
        referralCode,
        dashboardPreferences,
    });

    if (!result.success) {
      setLocalMessage(result.message || "We could not create your account right now.");
    }
  };

  const toggleInterest = (interestId: string) => {
    setInterests((current) => current.includes(interestId)
        ? current.filter((item) => item !== interestId)
        : current.length < 3 ? [...current, interestId] : current);
  };

  if (authEntryRoute(
    hasStoredSession,
    !showPasswordForm && smartAccessAvailable && connectivity.state === "ONLINE",
  ) === "smart_access") {
    return (
      <SmartAccessScreen
        connectionState={connectivity.state}
        hasStoredSession={hasStoredSession}
        sessionValidationState={sessionValidationState}
        fontsReady={fontsReady}
        onAccountPassword={openLogin}
        onCreateAccount={openRegister}
      />
    );
  }

  return (
    <LinearGradient colors={["#0b1014", "#11191e", "#080d12"]} style={styles.fill}>
      <LinearGradient
        colors={["rgba(214,178,75,0.12)", "rgba(214,178,75,0)"]}
        style={styles.authGoldGlow}
      />
      <LinearGradient
        colors={["rgba(56,189,248,0.07)", "rgba(56,189,248,0)"]}
        style={styles.authCyanGlow}
      />
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.authContent,
            mode === "register" && isRegistrationCompact ? styles.registerContentCompact : null,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.authPageFrame,
              mode === "register" && isRegistrationCompact ? styles.authPageFrameCompact : null,
            ]}
          >
            <View style={styles.languagePickerWrap}>
              <Pressable style={styles.languagePickerButton} onPress={() => setLanguagePickerOpen((open) => !open)} accessibilityRole="button">
                <Ionicons name="language-outline" size={16} color={colors.auric300} />
                <Text style={styles.languagePickerButtonText}>{formatLanguageLabel(language)}</Text>
                <Ionicons name={languagePickerOpen ? "chevron-up-outline" : "chevron-down-outline"} size={16} color="rgba(245,240,255,0.72)" />
              </Pressable>
              {languagePickerOpen ? (
                <View style={styles.languagePickerPanel}>
                  <View style={styles.languageSearchRow}>
                    <Ionicons name="search-outline" size={15} color={colors.auric300} />
                    <TextInput
                      value={languageSearch}
                      onChangeText={setLanguageSearch}
                      placeholder="Search language..."
                      placeholderTextColor="rgba(245,240,255,0.42)"
                      style={styles.languageSearchInput}
                    />
                  </View>
                  <ScrollView style={styles.languageResultList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                    {languageResults.map((item) => (
                      <Pressable
                        key={item.code}
                        style={[styles.languageResultItem, item.code === languageCode && styles.languageResultItemActive]}
                        onPress={() => {
                          setLanguageCode(item.code);
                          setLanguagePickerOpen(false);
                          setLanguageSearch("");
                        }}
                      >
                        <View style={styles.languageResultCopy}>
                          <Text style={styles.languageResultTitle}>{item.englishName}</Text>
                          <Text style={styles.languageResultMeta}>{item.nativeName} - {item.locale} - {item.direction.toUpperCase()}</Text>
                        </View>
                        {item.code === languageCode ? <Ionicons name="checkmark-circle" size={17} color={colors.auric300} /> : null}
                      </Pressable>
                    ))}
                  </ScrollView>
                  <Text style={styles.languageFallbackText}>English is used wherever a translation is not ready yet.</Text>
                </View>
              ) : null}
            </View>

            {mode !== "register" ? (
              <View style={[styles.authShell, isWide ? styles.authShellWide : null]}>
                {isWide ? (
                  <View style={styles.authBrandAside}>
                    <View>
                      <View style={styles.brandMark}>
                        <Image source={require("../web/src/assets/images/exaearn-logo.png")} style={styles.brandLogoImage} resizeMode="contain" />
                      </View>
                      <Text style={styles.authBrandTitle}>Secure global finance, built for digital assets.</Text>
                      <Text style={styles.authBrandText}>Trade, convert, transfer and manage assets from one premium ExaEarn account.</Text>
                    </View>
                    <View style={styles.authTrustList}>
                      {[
                        "Protected access and account security controls",
                        "Unified wallet, trading and financial workflows",
                      ].map((text) => (
                        <View key={text} style={styles.authTrustItem}>
                          <Ionicons name="shield-checkmark-outline" size={16} color="#d6b24b" />
                          <Text style={styles.authTrustText}>{text}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                ) : null}

                <View style={[
                  styles.authMain,
                  width >= 1024 ? styles.authMainWide : width >= 640 ? styles.authMainTablet : null,
                ]}>
                  <View style={styles.authMainInner}>
                    {!isWide ? (
                      <View style={styles.mobileBrandMark}>
                        <View style={styles.brandMark}>
                          <Image source={require("../web/src/assets/images/exaearn-logo.png")} style={styles.brandLogoImage} resizeMode="contain" />
                        </View>
                      </View>
                    ) : null}

                    {mode === "login" ? (
                      <>
                        <View style={[styles.authHeading, isWide ? styles.authHeadingWide : null]}>
                          <Text style={[styles.authTitle, isWide ? styles.authTitleWide : null]}>Welcome to ExaEarn</Text>
                          <Text style={[styles.authText, isWide ? styles.authTextWide : null]}>
                            Secure access to your global digital finance account.
                          </Text>
                        </View>

                        <Pressable onPress={() => { setShowPasswordForm(false); setLocalMessage(""); }} style={styles.smartAccessEntry} accessibilityRole="button" accessibilityHint="Opens Smart Access and offline ExaPay options">
                          <View style={styles.smartAccessEntryButton}>
                            <Ionicons name={connectivity.state === "OFFLINE" ? "cloud-offline-outline" : "finger-print-outline"} size={20} color={colors.auric300} />
                            <View style={styles.smartAccessEntryCopy}>
                              <Text style={styles.smartAccessEntryTitle}>Smart Access <Text style={styles.smartAccessEntrySeparator}>·</Text> Offline ExaPay</Text>
                              <Text style={styles.smartAccessEntryHint}>{connectivity.state === "OFFLINE" ? "Open a prepared offline ExaPay session on this device." : "Use your enrolled passcode or open offline ExaPay tools."}</Text>
                            </View>
                            <Ionicons name="chevron-forward-outline" size={18} color="rgba(245,240,255,0.72)" />
                          </View>
                        </Pressable>

                        {connectivityMessage ? (
                          <View style={styles.connectivityBanner} accessibilityRole="alert" accessibilityLiveRegion="polite">
                            <Ionicons
                              name={connectivity.state === "OFFLINE" ? "cloud-offline-outline" : "information-circle-outline"}
                              size={18}
                              color={connectivity.state === "OFFLINE" ? colors.statusWarning : colors.statusConnectivity}
                            />
                            <Text style={styles.connectivityBannerText}>{connectivityMessage}</Text>
                          </View>
                        ) : null}

                    <View style={styles.formStack}>
                      <AuthInput
                        label="Email"
                        placeholder="you@exaearn.io"
                        value={email}
                        onChangeText={setEmail}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                      <AuthInput
                        label="Password"
                        placeholder="********"
                        value={password}
                        onChangeText={setPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry={!passwordVisible}
                        trailingIcon={passwordVisible ? "eye-off-outline" : "eye-outline"}
                        onTrailingPress={() => setPasswordVisible((value) => !value)}
                      />
                    </View>

                    <View style={styles.authOptionsRow}>
                      <Pressable onPress={() => setRemember((value) => !value)} style={styles.rememberToggle}>
                        <View style={[styles.checkbox, remember ? styles.checkboxActive : null]}>
                          {remember ? <Ionicons name="checkmark" size={12} color="#17140a" /> : null}
                        </View>
                        <Text style={styles.rememberText}>Remember me</Text>
                      </Pressable>
                      <Pressable onPress={() => navigateAuthMode("forgotPassword")}>
                        <Text style={styles.linkText}>Forgot password?</Text>
                      </Pressable>
                    </View>

                    <Pressable
                      onPress={handleLogin}
                      disabled={!canSubmitLogin || authLoading}
                      style={[styles.primaryButton, (!canSubmitLogin || authLoading) ? styles.primaryButtonDisabled : null]}
                      accessibilityRole="button"
                    >
                      {authLoading ? (
                        <View style={styles.buttonSpinnerRow}>
                          <ActivityIndicator color="#17140a" size="small" />
                          <Text style={styles.primaryButtonText}>Logging in...</Text>
                        </View>
                      ) : <Text style={styles.primaryButtonText}>Login</Text>}
                    </Pressable>

                    {authError || localMessage ? <Text style={styles.errorText}>{localMessage || authError}</Text> : null}

                    <View style={styles.dividerRow}>
                      <View style={styles.dividerLine} />
                      <Text style={styles.dividerText}>OR</Text>
                      <View style={styles.dividerLine} />
                    </View>

                    <Pressable
                      onPress={startGoogleLogin}
                      disabled={isGoogleAuthLoading}
                      style={[styles.secondaryButton, isGoogleAuthLoading ? styles.secondaryButtonDisabled : null]}
                    >
                      {isGoogleAuthLoading ? (
                        <View style={styles.buttonSpinnerRow}>
                          <ActivityIndicator color="#dce3e8" size="small" />
                          <Text style={styles.secondaryButtonText}>Connecting Google...</Text>
                        </View>
                      ) : <Text style={styles.secondaryButtonText}>Continue with Google</Text>}
                    </Pressable>

                    {googleAuthError ? <Text style={styles.errorText}>{googleAuthError}</Text> : null}
                    {!isGoogleConfigured ? (
                      <Text style={styles.metaFoot}>Google sign-in is unavailable until ExaEarn Identity can verify it server-side.</Text>
                    ) : null}

                    <Pressable onPress={openRegister} style={styles.outlineButton}>
                      <Text style={styles.outlineButtonText}>Create an ExaEarn Account</Text>
                    </Pressable>

                    <Pressable onPress={() => navigateAuthMode("needHelp")}>
                      <Text style={styles.helpLinkText}>Need help?</Text>
                    </Pressable>
                      </>
                    ) : (
                      <AuthRecoveryContent
                        mode={mode}
                        authLoading={authLoading}
                        forgotPassword={forgotPassword}
                        resetPassword={resetPassword}
                        onNavigate={navigateAuthMode}
                      />
                    )}
                  </View>
                </View>
              </View>
            ) : (
              <View style={[styles.registerShell, isRegistrationCompact ? styles.registerShellCompact : null]}>
                {registrationStage > 0 ? (
                  <View style={styles.onboardingProgress}>
                    <View style={styles.onboardingProgressLabels}>
                      <Text style={styles.onboardingProgressLabel}>Personalize your experience</Text>
                      <Text style={styles.onboardingProgressStep}>Step {registrationStage} of 4</Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressValue, { width: `${registrationStage * 25}%` }]} />
                    </View>
                  </View>
                ) : null}

                {registrationStage === 0 ? (
                  <View>
                    <View style={styles.screenHeading}>
                      <Text style={styles.screenEyebrow}>Secure Account Setup</Text>
                      <Text style={[styles.screenTitle, screenTitleStyle]}>Create Your ExaEarn Account</Text>
                      <Text style={styles.screenDescription}>
                        Add your login details first. Once they are valid, ExaEarn will guide you through a short intelligent onboarding before opening your dashboard.
                      </Text>
                    </View>

                    <View style={[styles.registerFieldRow, width > 600 ? styles.registerFieldRowWide : null]}>
                      <View style={styles.registerFieldColumn}>
                        <AuthInput
                          label="Full Name"
                          placeholder="Satoshi Nakamoto"
                          value={name}
                          onChangeText={setName}
                          autoCapitalize="words"
                        />
                      </View>
                      <View style={styles.registerFieldColumn}>
                        <AuthInput
                          label="Email Address"
                          placeholder="you@exaearn.io"
                          value={email}
                          onChangeText={setEmail}
                          keyboardType="email-address"
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                      </View>
                    </View>

                    <View style={styles.registerSingleField}>
                      <AuthInput
                        label="Referral Code (Optional)"
                        placeholder="EXA-REF-2026"
                        value={referralCode}
                        onChangeText={setReferralCode}
                        autoCapitalize="characters"
                        autoCorrect={false}
                      />
                    </View>

                    <View style={styles.registerSingleField}>
                      <AuthInput
                        label="Password"
                        placeholder="********"
                        value={password}
                        onChangeText={setPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry={!passwordVisible}
                        leadingIcon="lock-closed-outline"
                        trailingIcon={passwordVisible ? "eye-off-outline" : "eye-outline"}
                        onTrailingPress={() => setPasswordVisible((value) => !value)}
                      />
                    </View>

                    <View style={styles.registerSingleField}>
                      <AuthInput
                        label="Confirm Password"
                        placeholder="********"
                        value={passwordConfirmation}
                        onChangeText={setPasswordConfirmation}
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry={!confirmVisible}
                        leadingIcon="lock-closed-outline"
                        trailingIcon={confirmVisible ? "eye-off-outline" : "eye-outline"}
                        onTrailingPress={() => setConfirmVisible((value) => !value)}
                      />
                      <Text style={[
                        styles.passwordHelp,
                        registrationSubmitted && !passwordsMatch ? styles.errorText : null,
                      ]}>
                        {registrationSubmitted && !passwordsMatch
                          ? "Passwords do not match."
                          : "Use 10+ characters with uppercase, lowercase, number, and symbol."}
                      </Text>
                    </View>

                    {localMessage || authError ? <Text style={styles.errorText}>{localMessage || authError}</Text> : null}
                    {registrationSubmitted && !canSubmitRegistration && !localMessage ? (
                      <Text style={styles.errorText}>Please complete all required details and meet the password requirements.</Text>
                    ) : null}

                    <Pressable
                      onPress={handleRegistrationAdvance}
                      disabled={authLoading}
                      style={[styles.onboardingPrimary, styles.submitAccount, authLoading ? styles.primaryButtonDisabled : null]}
                    >
                      {authLoading ? (
                        <View style={styles.buttonSpinnerRow}>
                          <ActivityIndicator color="#17140a" size="small" />
                          <Text style={styles.onboardingPrimaryText}>Checking details...</Text>
                        </View>
                      ) : (
                        <>
                          <Text style={styles.onboardingPrimaryText}>Continue</Text>
                          <Ionicons name="wallet-outline" size={17} color="#17140a" />
                        </>
                      )}
                    </Pressable>

                    <View style={styles.loginSwitch}>
                      <Text style={styles.loginSwitchText}>Already have an account? </Text>
                      <Pressable onPress={openLogin}>
                        <Text style={styles.loginSwitchAction}>Login</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <>
                    {registrationStage === 1 ? (
                      <View style={styles.choiceStep}>
                        <View style={styles.screenHeading}>
                          <Text style={styles.screenEyebrow}>Step 1</Text>
                          <Text style={[styles.screenTitle, screenTitleStyle]}>How familiar are you with crypto?</Text>
                          <Text style={styles.screenDescription}>We’ll use this to set the right level of detail.</Text>
                        </View>
                        <View style={[styles.onboardingOptionGrid, width > 600 ? styles.onboardingOptionGridThree : null]}>
                          {experienceOptions.map((option) => (
                            <Pressable
                              key={option.id}
                              onPress={() => setExperience(option.id)}
                              style={[styles.onboardingOption, width > 600 ? styles.onboardingOptionThird : null, experience === option.id ? styles.onboardingOptionActive : null]}
                            >
                              <View style={styles.optionIcon}><Ionicons name="person-outline" size={19} color="#72cbd0" /></View>
                              <Text style={styles.optionTitle}>{option.label}</Text>
                              <Text style={styles.optionDescription}>{option.description}</Text>
                              {experience === option.id ? <Ionicons name="checkmark-circle" size={17} color="#d7bc66" style={styles.optionCheck} /> : null}
                            </Pressable>
                          ))}
                        </View>
                      </View>
                    ) : null}

                    {registrationStage === 2 ? (
                      <View style={styles.choiceStep}>
                        <View style={styles.screenHeading}>
                          <Text style={styles.screenEyebrow}>Step 2</Text>
                          <Text style={[styles.screenTitle, screenTitleStyle]}>What do you mainly want to do?</Text>
                          <Text style={styles.screenDescription}>Choose one primary goal. You can change it later.</Text>
                        </View>
                        <View style={[styles.onboardingOptionGrid, width > 600 ? styles.onboardingOptionGridGoals : null]}>
                          {goalOptions.map((option) => {
                            return (
                              <Pressable
                                key={option.id}
                                onPress={() => { setGoal(option.id); setInterests([]); }}
                                style={[styles.onboardingOption, width > 600 ? styles.onboardingOptionHalf : null, goal === option.id ? styles.onboardingOptionActive : null]}
                              >
                                <View style={styles.optionIcon}><Ionicons name={goalIcons[option.id]} size={19} color="#72cbd0" /></View>
                                <Text style={styles.optionTitle}>{option.label}</Text>
                                <Text style={styles.optionDescription}>{option.description}</Text>
                                {goal === option.id ? <Ionicons name="checkmark-circle" size={17} color="#d7bc66" style={styles.optionCheck} /> : null}
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    ) : null}

                    {registrationStage === 3 ? (
                      <View style={styles.choiceStep}>
                        <View style={styles.screenHeading}>
                          <Text style={styles.screenEyebrow}>Step 3</Text>
                          <Text style={[styles.screenTitle, screenTitleStyle]}>What are you interested in?</Text>
                          <Text style={styles.screenDescription}>Choose up to three, or skip and we’ll use your main goal.</Text>
                        </View>
                        <View style={styles.interestPills}>
                          {orderedInterests.map((option) => {
                            const active = interests.includes(option.id);
                            return (
                              <Pressable
                                key={option.id}
                                onPress={() => toggleInterest(option.id)}
                                style={[styles.interestPill, active ? styles.interestPillActive : null]}
                                accessibilityRole="button"
                                accessibilityState={{ selected: active }}
                              >
                                {active ? <Ionicons name="checkmark" size={14} color="#d9f2f3" /> : null}
                                <Text style={[styles.interestPillText, active ? styles.interestPillTextActive : null]}>{option.label}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        <Text style={styles.selectionCount}>{interests.length}/3 selected</Text>
                      </View>
                    ) : null}

                    {registrationStage === 4 ? (
                      <View style={styles.choiceStep}>
                        <View style={styles.screenHeading}>
                          <Text style={styles.screenEyebrow}>Step 4</Text>
                          <Text style={[styles.screenTitle, screenTitleStyle]}>Your ExaEarn experience is ready</Text>
                          <Text style={styles.screenDescription}>Your recommendation controls layout and discovery, never financial access or eligibility.</Text>
                        </View>
                        <View style={styles.modeResult}>
                          <View style={styles.modeIcon}>
                            <Ionicons name={recommendedMode === "pro" ? "speedometer-outline" : "sparkles-outline"} size={24} color="#76cbd0" />
                          </View>
                          <View style={styles.modeResultCopy}>
                            <Text style={styles.modeResultEyebrow}>Recommended experience</Text>
                            <Text style={styles.modeResultTitle}>{recommendedMode === "pro" ? "Pro" : "Lite"}</Text>
                            <Text style={styles.modeResultDescription}>
                              {recommendedMode === "pro"
                                ? "Markets and advanced trading tools are prioritized."
                                : "Essential actions and guided product discovery are prioritized."}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.modeLegend}>Experience mode</Text>
                        <View style={styles.modeOptions}>
                          {(["lite", "pro"] as const).map((option) => (
                            <Pressable
                              key={option}
                              onPress={() => setModeOverride(option)}
                              style={[styles.modeOption, selectedMode === option ? styles.modeOptionActive : null]}
                            >
                              <Text style={[styles.modeOptionText, selectedMode === option ? styles.modeOptionTextActive : null]}>
                                {option === "lite" ? "Lite" : "Pro"}
                              </Text>
                              {recommendedMode === option ? <Text style={styles.modeRecommended}>RECOMMENDED</Text> : null}
                            </Pressable>
                          ))}
                        </View>
                        <View style={styles.priorityList}>
                          <Text style={styles.priorityHeading}>We’ll prioritize</Text>
                          {effectiveInterests.slice(0, 3).map((interest) => (
                            <View key={interest} style={styles.priorityItem}>
                              <Ionicons name="checkmark-circle" size={14} color="#54c79e" />
                              <Text style={styles.priorityText}>
                                {interestOptions.find((option) => option.id === interest)?.label || interest}
                              </Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    ) : null}

                    <View style={styles.onboardingNav}>
                      <Pressable
                        onPress={() => setRegistrationStage((stage) => stage - 1)}
                        disabled={authLoading}
                        style={styles.onboardingSecondary}
                      >
                        <Ionicons name="chevron-back-outline" size={15} color="#bfc8cf" />
                        <Text style={styles.onboardingSecondaryText}>Back</Text>
                      </Pressable>
                      {registrationStage === 3 ? (
                        <Pressable
                          onPress={() => { setInterests([]); setRegistrationStage(4); }}
                          style={styles.onboardingSkip}
                        >
                          <Text style={styles.onboardingSkipText}>Skip</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        onPress={handleRegistrationAdvance}
                        disabled={authLoading || (registrationStage === 1 && !experience) || (registrationStage === 2 && !goal)}
                        style={[
                          styles.onboardingPrimary,
                          ((authLoading || (registrationStage === 1 && !experience) || (registrationStage === 2 && !goal))
                            ? styles.primaryButtonDisabled
                            : null),
                        ]}
                      >
                        {authLoading ? <ActivityIndicator color="#17140a" size="small" /> : null}
                        <Text style={styles.onboardingPrimaryText}>
                          {authLoading ? "Creating account..." : registrationStage === 4 ? "Enter ExaEarn" : "Continue"}
                        </Text>
                        {!authLoading ? <Ionicons name="chevron-forward-outline" size={15} color="#17140a" /> : null}
                      </Pressable>
                    </View>
                    {authError || localMessage ? <Text style={styles.errorText}>{localMessage || authError}</Text> : null}
                  </>
                )}
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

type RecoveryActionResult = { success: boolean; message?: string };

function AuthRecoveryContent({
  mode,
  authLoading,
  forgotPassword,
  resetPassword,
  onNavigate,
}: {
  mode: AuthRecoveryMode;
  authLoading: boolean;
  forgotPassword: (email: string) => Promise<RecoveryActionResult>;
  resetPassword: (details: {
    email: string;
    token: string;
    password: string;
    passwordConfirmation: string;
  }) => Promise<RecoveryActionResult>;
  onNavigate: (mode: AuthScreenMode) => void;
}) {
  const [email, setEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    setEmail("");
    setResetToken("");
    setPassword("");
    setPasswordConfirmation("");
    setIdentifier("");
    setStatusMessage("");
    setFormError("");
    setPasswordVisible(false);
    setConfirmVisible(false);
  }, [mode]);

  const submitForgotPassword = async () => {
    setStatusMessage("");
    setFormError("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFormError("Enter a valid email address.");
      return;
    }
    const result = await forgotPassword(email);
    if (result.success) setStatusMessage("Reset link sent. Check your email.");
    else setFormError(result.message || "Unable to send reset instructions.");
  };

  const submitResetPassword = async () => {
    setStatusMessage("");
    setFormError("");
    if (password !== passwordConfirmation) {
      setFormError("Your passwords do not match.");
      return;
    }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\w\s]).{10,}$/.test(password)) {
      setFormError("Use at least 10 characters, including uppercase, lowercase, a number and a symbol.");
      return;
    }
    const result = await resetPassword({
      email,
      token: resetToken,
      password,
      passwordConfirmation,
    });
    if (result.success) setStatusMessage("Password reset successfully. You can log in now.");
    else setFormError(result.message || "Unable to reset your password.");
  };

  const message = formError;

  if (mode === "needHelp") {
    return (
      <>
        <View style={[styles.authHeading, styles.authRecoveryHeading]}>
          <Text style={styles.authRecoveryTitle}>Need help to log in?</Text>
          <Text style={styles.authText}>Choose the recovery path that best matches your situation.</Text>
        </View>
        <View style={styles.recoveryActionStack}>
          <RecoveryActionCard
            title="I Remember My Account"
            description="Reset your password using your registered email or phone number."
            icon="person-circle-outline"
            onPress={() => onNavigate("resetPassword")}
          />
          <RecoveryActionCard
            title="I Forgot My Account"
            description="Start an account appeal if you do not remember the email or phone number linked to ExaEarn."
            icon="help-circle-outline"
            onPress={() => onNavigate("forgotAccountAppeal")}
          />
        </View>
        <Pressable onPress={() => onNavigate("login")} style={[styles.secondaryButton, styles.recoverySecondaryButton]}>
          <Text style={styles.secondaryButtonText}>Back to Login</Text>
        </Pressable>
        <Text style={styles.metaFoot}>For your security, ExaEarn will never ask for your password, private keys or recovery phrase.</Text>
      </>
    );
  }

  if (mode === "forgotAccountAppeal") {
    return (
      <>
        <View style={styles.recoveryTopBar}>
          <Pressable
            onPress={() => onNavigate("needHelp")}
            style={styles.recoveryBackIcon}
            accessibilityRole="button"
            accessibilityLabel="Back to help options"
          >
            <Ionicons name="arrow-back" size={18} color="#e2d7ff" />
          </Pressable>
          <Image source={require("../web/src/assets/images/exaearn-logo.png")} style={styles.recoveryLogo} resizeMode="contain" />
        </View>
        <View style={styles.authHeading}>
          <Text style={[styles.authTitle, styles.recoveryTitleLeft]}>Forgot Account Appeal</Text>
          <Text style={[styles.authText, styles.recoveryTextLeft]}>Please select the operation you want to perform.</Text>
        </View>
        <View style={styles.recoveryActionStack}>
          <RecoveryActionCard title="Submit a New Appeal" icon="document-text-outline" onPress={() => onNavigate("accountRecoveryEntry")} />
          <RecoveryActionCard
            title="Check Previous Result"
            description="Only choose this if you have submitted an appeal before."
            icon="clipboard-outline"
            onPress={() => onNavigate("accountRecoveryEntry")}
          />
        </View>
        <Text style={[styles.metaFoot, styles.recoveryFoot]}>For your security, ExaEarn will never ask for your password or private keys.</Text>
      </>
    );
  }

  if (mode === "accountRecoveryEntry") {
    return (
      <>
        <View style={[styles.authHeading, styles.authRecoveryHeading]}>
          <Text style={styles.authRecoveryTitle}>Recover Account</Text>
          <Text style={styles.authText}>Enter the email or phone number linked to your ExaEarn account.</Text>
        </View>
        <View style={styles.formStack}>
          <AuthInput
            label="Email / Phone number"
            placeholder="Email / Phone number"
            value={identifier}
            onChangeText={setIdentifier}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <Pressable
          onPress={() => {}}
          disabled={!identifier.trim()}
          style={[styles.primaryButton, !identifier.trim() ? styles.primaryButtonDisabled : null]}
          accessibilityRole="button"
        >
          <Text style={styles.primaryButtonText}>Next</Text>
        </Pressable>
        <Pressable onPress={() => onNavigate("forgotAccountAppeal")} style={[styles.secondaryButton, styles.recoverySecondaryButton]}>
          <Text style={styles.secondaryButtonText}>Back</Text>
        </Pressable>
        <Text style={styles.metaFoot}>We use this only to locate your account recovery request and protect your access.</Text>
      </>
    );
  }

  const isForgotPassword = mode === "forgotPassword";
  const isResetPassword = mode === "resetPassword";
  const title = isForgotPassword ? "Recover Account" : "Reset Password";
  const subtitle = isForgotPassword
    ? "Reset access securely using your ExaEarn account email."
    : "Create a new secure password for your ExaEarn account.";

  return (
    <>
      <View style={[styles.authHeading, styles.authRecoveryHeading]}>
        <Text style={styles.authRecoveryTitle}>{title}</Text>
        <Text style={styles.authText}>{subtitle}</Text>
      </View>

      <View style={styles.formStack}>
        <AuthInput
          label="Email Address"
          placeholder={isForgotPassword ? "Enter your email" : "you@exaearn.com"}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {isResetPassword ? (
          <>
            <AuthInput
              label="Reset Token"
              placeholder="Paste the token from your email"
              value={resetToken}
              onChangeText={setResetToken}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <AuthInput
              label="New Password"
              placeholder="New password"
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!passwordVisible}
              trailingIcon={passwordVisible ? "eye-off-outline" : "eye-outline"}
              onTrailingPress={() => setPasswordVisible((visible) => !visible)}
            />
            <AuthInput
              label="Confirm Password"
              placeholder="Confirm password"
              value={passwordConfirmation}
              onChangeText={setPasswordConfirmation}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={!confirmVisible}
              trailingIcon={confirmVisible ? "eye-off-outline" : "eye-outline"}
              onTrailingPress={() => setConfirmVisible((visible) => !visible)}
            />
          </>
        ) : null}
      </View>

      <Pressable
        onPress={isForgotPassword ? submitForgotPassword : submitResetPassword}
        disabled={authLoading}
        style={[styles.primaryButton, authLoading ? styles.primaryButtonDisabled : null]}
        accessibilityRole="button"
      >
        {authLoading ? (
          <View style={styles.buttonSpinnerRow}>
            <ActivityIndicator color="#17140a" size="small" />
            <Text style={styles.primaryButtonText}>{isForgotPassword ? "Sending..." : "Resetting..."}</Text>
          </View>
        ) : <Text style={styles.primaryButtonText}>{isForgotPassword ? "Send Reset Link" : "Reset Password"}</Text>}
      </Pressable>

      {statusMessage ? <Text style={styles.recoverySuccessText}>{statusMessage}</Text> : null}
      {message ? <Text style={styles.errorText}>{message}</Text> : null}

      <Pressable
        onPress={() => onNavigate(isResetPassword ? "needHelp" : "login")}
        style={[styles.secondaryButton, styles.recoverySecondaryButton]}
      >
        <Text style={styles.secondaryButtonText}>{isResetPassword ? "Back to Login" : "Return to Login"}</Text>
      </Pressable>
      <Text style={styles.metaFoot}>
        {isForgotPassword
          ? "Never share your password, 2FA code or recovery details with anyone."
          : "For your security, ExaEarn will never ask for your password, private keys or recovery phrase."}
      </Text>
    </>
  );
}

function RecoveryActionCard({
  title,
  description,
  icon,
  onPress,
}: {
  title: string;
  description?: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.recoveryActionCard} accessibilityRole="button">
      <View style={styles.recoveryActionIcon}>
        <Ionicons name={icon} size={19} color="#d4b961" />
      </View>
      <View style={styles.recoveryActionCopy}>
        <Text style={styles.recoveryActionTitle}>{title}</Text>
        {description ? <Text style={styles.recoveryActionDescription}>{description}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={17} color="#8f9aa4" />
    </Pressable>
  );
}

function AuthInput({
  label,
  leadingIcon,
  trailingIcon,
  onTrailingPress,
  ...props
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  autoCorrect?: boolean;
  keyboardType?: "default" | "email-address";
  secureTextEntry?: boolean;
  leadingIcon?: keyof typeof Ionicons.glyphMap;
  trailingIcon?: keyof typeof Ionicons.glyphMap;
  onTrailingPress?: () => void;
}) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={[styles.fieldWrap, leadingIcon ? styles.fieldWrapWithLeading : null]}>
        {leadingIcon ? <Ionicons name={leadingIcon} size={16} color="#76838e" style={styles.leadingAction} /> : null}
        <TextInput
          placeholderTextColor="#68747e"
          style={[styles.fieldInput, leadingIcon ? styles.fieldInputWithLeading : null]}
          {...props}
        />
        {trailingIcon ? (
          <Pressable onPress={onTrailingPress} style={styles.trailingAction}>
            <Ionicons name={trailingIcon} size={18} color="rgba(245,240,255,0.68)" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  authGoldGlow: {
    position: "absolute",
    top: -90,
    left: -100,
    width: 380,
    height: 300,
    borderRadius: 190,
    pointerEvents: "none",
  },
  authCyanGlow: {
    position: "absolute",
    top: -100,
    right: -100,
    width: 360,
    height: 280,
    borderRadius: 180,
    pointerEvents: "none",
  },
  authContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 24,
  },
  registerContentCompact: {
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  authPageFrame: {
    width: "100%",
    maxWidth: 1024,
    alignSelf: "center",
    justifyContent: "center",
    flexGrow: 1,
  },
  authPageFrameCompact: {
    maxWidth: "100%",
    justifyContent: "flex-start",
  },
  authShell: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "#28333d",
    backgroundColor: "rgba(8,9,11,0.92)",
    overflow: "hidden",
    boxShadow: "0px 28px 36px rgba(0,0,0,0.48)",
  },
  authShellWide: {
    maxWidth: 1024,
    flexDirection: "row",
  },
  authBrandAside: {
    flex: 0.95,
    justifyContent: "space-between",
    padding: 32,
    borderRightWidth: 1,
    borderRightColor: "#28333d",
    backgroundColor: "#11181e",
  },
  authBrandTitle: {
    marginTop: 28,
    maxWidth: 360,
    color: "#ffffff",
    fontFamily: fonts.display,
    fontSize: 36,
    lineHeight: 43,
  },
  authBrandText: {
    marginTop: 14,
    maxWidth: 360,
    color: "#98a4af",
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 21,
  },
  authTrustList: {
    marginTop: 28,
    gap: 10,
  },
  authTrustItem: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#28333d",
    backgroundColor: "rgba(255,255,255,0.025)",
    paddingHorizontal: 12,
  },
  authTrustText: {
    flex: 1,
    color: "#9ba7b2",
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  authMain: {
    flex: 1,
    paddingHorizontal: 22,
    paddingVertical: 28,
  },
  authMainTablet: {
    padding: 32,
  },
  authMainWide: {
    padding: 40,
  },
  authMainInner: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
  },
  mobileBrandMark: {
    alignItems: "center",
    marginBottom: 22,
  },
  brandMark: {
    width: 56,
    height: 56,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#534b32",
    backgroundColor: "#171b1d",
    alignItems: "center",
    justifyContent: "center",
  },
  brandLogoImage: {
    width: 32,
    height: 32,
  },
  authHeading: {
    marginBottom: 4,
    alignItems: "center",
  },
  authHeadingWide: {
    alignItems: "flex-start",
  },
  authTitle: {
    color: "#ffffff",
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 36,
    textAlign: "center",
  },
  authTitleWide: {
    textAlign: "left",
  },
  authText: {
    marginTop: 7,
    color: "#98a4af",
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  authTextWide: {
    textAlign: "left",
  },
  authRecoveryHeading: {
    marginBottom: 8,
  },
  authRecoveryTitle: {
    color: "#ffffff",
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 33,
    textAlign: "center",
  },
  recoveryTitleLeft: {
    fontSize: 28,
    textAlign: "left",
  },
  recoveryTextLeft: {
    textAlign: "left",
  },
  recoveryActionStack: {
    gap: 12,
    marginTop: 18,
  },
  recoveryActionCard: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(190, 160, 255, 0.22)",
    backgroundColor: "rgba(22, 14, 37, 0.84)",
  },
  recoveryActionIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(212, 185, 97, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(212, 185, 97, 0.2)",
  },
  recoveryActionCopy: {
    flex: 1,
    gap: 4,
  },
  recoveryActionTitle: {
    color: "#f7f3ff",
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  recoveryActionDescription: {
    color: "#a99cbd",
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 15,
  },
  recoverySecondaryButton: {
    marginTop: 14,
  },
  recoverySuccessText: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    overflow: "hidden",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(52, 211, 153, 0.22)",
    backgroundColor: "rgba(16, 185, 129, 0.1)",
    color: "#a7f3d0",
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 16,
  },
  recoveryTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  recoveryBackIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(190, 160, 255, 0.25)",
    backgroundColor: "rgba(22, 14, 37, 0.65)",
  },
  recoveryLogo: {
    width: 30,
    height: 30,
    opacity: 0.9,
  },
  recoveryFoot: {
    marginTop: "auto",
    paddingTop: 28,
  },
  authOptionsRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  rememberToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  checkbox: {
    width: 17,
    height: 17,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#3b4650",
    backgroundColor: "#0a1015",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxActive: {
    borderColor: "#cfb356",
    backgroundColor: "#cfb356",
  },
  rememberText: {
    color: "#aab4bc",
    fontFamily: fonts.body,
    fontSize: 11,
  },
  linkText: {
    color: "#d4b961",
    fontFamily: fonts.medium,
    fontSize: 11,
    textDecorationLine: "underline",
  },
  formStack: {
    gap: 14,
    marginTop: 20,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    color: "#b9c2ca",
    fontFamily: fonts.medium,
    fontSize: 11,
    letterSpacing: 0.1,
  },
  fieldWrap: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#303c46",
    backgroundColor: "#0a1015",
    paddingLeft: 12,
    paddingRight: 8,
  },
  fieldWrapWithLeading: {
    paddingLeft: 10,
  },
  fieldInput: {
    flex: 1,
    minHeight: 44,
    color: "#f2f5f7",
    fontFamily: fonts.body,
    fontSize: 13,
    paddingVertical: 10,
  },
  fieldInputWithLeading: {
    paddingLeft: 28,
  },
  leadingAction: {
    position: "absolute",
    left: 12,
    zIndex: 1,
  },
  trailingAction: {
    padding: 6,
  },
  connectivityBanner: {
    marginTop: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "rgba(101,169,238,0.3)",
    backgroundColor: "rgba(23,39,58,0.62)",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  connectivityBannerText: {
    flex: 1,
    color: "#b8c5d0",
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  smartAccessEntry: {
    marginTop: 22,
    borderRadius: 14,
  },
  smartAccessEntryButton: {
    minHeight: 76,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(214,178,75,0.3)",
    backgroundColor: "rgba(214,178,75,0.07)",
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  smartAccessEntryCopy: {
    flex: 1,
  },
  smartAccessEntryTitle: {
    flex: 1,
    color: "#f5f0ff",
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  smartAccessEntrySeparator: {
    color: colors.auric300,
  },
  smartAccessEntryHint: {
    marginTop: 4,
    color: "rgba(245,240,255,0.72)",
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  primaryButton: {
    marginTop: 18,
    minHeight: 46,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#dec773",
    backgroundColor: "#cfb356",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  primaryButtonDisabled: {
    opacity: 0.5,
  },
  primaryButtonText: {
    color: "#17140a",
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  buttonSpinnerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dividerRow: {
    marginVertical: 17,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#303b44",
  },
  dividerText: {
    color: "#78858f",
    fontFamily: fonts.medium,
    fontSize: 10,
  },
  secondaryButton: {
    minHeight: 46,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#303c46",
    backgroundColor: "#10171d",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  secondaryButtonDisabled: {
    opacity: 0.6,
  },
  secondaryButtonText: {
    color: "#dce3e8",
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  outlineButton: {
    marginTop: 14,
    minHeight: 46,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#6b5b2b",
    backgroundColor: "#13181b",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  outlineButtonText: {
    color: "#d4b961",
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  helpLinkText: {
    marginTop: 13,
    textAlign: "center",
    color: "#d4b961",
    fontFamily: fonts.medium,
    fontSize: 11,
    textDecorationLine: "underline",
  },
  metaFoot: {
    marginTop: 9,
    color: "#78848f",
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 15,
    textAlign: "center",
  },
  languagePickerWrap: {
    position: "relative",
    zIndex: 10,
    width: 220,
    alignSelf: "flex-end",
    marginBottom: 14,
  },
  registerShellCompact: {
    flexGrow: 1,
    borderRadius: 0,
    borderWidth: 0,
    paddingTop: 30,
    paddingBottom: 20,
    paddingHorizontal: 16,
    boxShadow: "none",
  },
  languagePickerButton: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#303c46",
    backgroundColor: "#10171d",
    paddingHorizontal: 10,
  },
  languagePickerButtonText: {
    flex: 1,
    color: "#c5cdd3",
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  languagePickerPanel: {
    position: "absolute",
    top: 42,
    right: 0,
    width: 280,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#303c46",
    backgroundColor: "#0a1015",
    padding: 9,
    zIndex: 20,
  },
  languageSearchRow: {
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "#303c46",
    backgroundColor: "#10171d",
    paddingHorizontal: 10,
  },
  languageSearchInput: {
    flex: 1,
    color: "#f2f5f7",
    fontFamily: fonts.body,
    fontSize: 12,
    paddingVertical: 7,
  },
  languageResultList: {
    maxHeight: 220,
    marginTop: 8,
  },
  languageResultItem: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  languageResultItemActive: {
    borderColor: "#6b5b2b",
    backgroundColor: "#1d1c16",
  },
  languageResultCopy: {
    flex: 1,
  },
  languageResultTitle: {
    color: "#e7ecef",
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  languageResultMeta: {
    marginTop: 2,
    color: "#83909a",
    fontFamily: fonts.body,
    fontSize: 10,
  },
  languageFallbackText: {
    marginTop: 8,
    color: "#78848f",
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 15,
  },
  registerShell: {
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#28333d",
    backgroundColor: "#10171d",
    padding: 24,
    boxShadow: "0px 24px 36px rgba(0,0,0,0.4)",
  },
  onboardingProgress: {
    marginBottom: 26,
  },
  onboardingProgressLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  onboardingProgressLabel: {
    color: "#9ba7b2",
    fontFamily: fonts.body,
    fontSize: 11,
  },
  onboardingProgressStep: {
    color: "#d6bb69",
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  progressTrack: {
    height: 3,
    marginTop: 9,
    borderRadius: 2,
    backgroundColor: "#26313a",
    overflow: "hidden",
  },
  progressValue: {
    height: "100%",
    backgroundColor: "#d2b45d",
  },
  screenHeading: {
    maxWidth: 600,
    marginBottom: 22,
  },
  screenEyebrow: {
    color: "#d1b45f",
    fontFamily: fonts.semibold,
    fontSize: 10,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  screenTitle: {
    marginTop: 5,
    color: "#f4f6f8",
    fontFamily: fonts.display,
    fontSize: 28,
    lineHeight: 35,
  },
  screenDescription: {
    marginTop: 7,
    color: "#98a4af",
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 19,
  },
  registerFieldRow: {
    gap: 14,
  },
  registerFieldRowWide: {
    flexDirection: "row",
  },
  registerFieldColumn: {
    flex: 1,
  },
  registerSingleField: {
    marginTop: 14,
  },
  passwordHelp: {
    marginTop: 6,
    color: "#78848f",
    fontFamily: fonts.body,
    fontSize: 9,
    lineHeight: 14,
  },
  submitAccount: {
    width: "100%",
    marginTop: 16,
  },
  onboardingPrimary: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 17,
    borderWidth: 1,
    borderColor: "#dec773",
    borderRadius: 8,
    backgroundColor: "#cfb356",
  },
  onboardingPrimaryText: {
    color: "#17140a",
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  loginSwitch: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  loginSwitchText: {
    color: "#8e9aa5",
    fontFamily: fonts.body,
    fontSize: 11,
  },
  loginSwitchAction: {
    color: "#d4b961",
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  choiceStep: {
    flex: 1,
  },
  onboardingOptionGrid: {
    gap: 10,
  },
  onboardingOptionGridThree: {
    flexDirection: "row",
  },
  onboardingOptionGridGoals: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  onboardingOption: {
    minHeight: 120,
    position: "relative",
    alignItems: "flex-start",
    gap: 7,
    padding: 14,
    borderWidth: 1,
    borderColor: "#2c3740",
    borderRadius: 10,
    backgroundColor: "#121b22",
  },
  onboardingOptionThird: {
    flex: 1,
  },
  onboardingOptionHalf: {
    width: "48%",
    flexGrow: 1,
  },
  onboardingOptionActive: {
    borderColor: "#bda653",
    backgroundColor: "#1b1c17",
  },
  optionIcon: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: "#1d2c34",
  },
  optionTitle: {
    color: "#e9edf0",
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  optionDescription: {
    color: "#8e9aa4",
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 14,
  },
  optionCheck: {
    position: "absolute",
    top: 12,
    right: 12,
  },
  interestPills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
  },
  interestPill: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#303b44",
    borderRadius: 8,
    backgroundColor: "#141d24",
  },
  interestPillActive: {
    borderColor: "#63bfc5",
    backgroundColor: "#142629",
  },
  interestPillText: {
    color: "#bdc6ce",
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  interestPillTextActive: {
    color: "#d9f2f3",
  },
  selectionCount: {
    marginTop: 10,
    color: "#7f8b95",
    fontFamily: fonts.body,
    fontSize: 10,
  },
  modeResult: {
    flexDirection: "row",
    gap: 14,
    padding: 17,
    borderWidth: 1,
    borderColor: "#344149",
    borderRadius: 10,
    backgroundColor: "#131c22",
  },
  modeIcon: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9,
    backgroundColor: "#1d3034",
  },
  modeResultCopy: {
    flex: 1,
  },
  modeResultEyebrow: {
    color: "#9da8b1",
    fontFamily: fonts.body,
    fontSize: 10,
  },
  modeResultTitle: {
    marginTop: 2,
    color: "#f2f5f7",
    fontFamily: fonts.display,
    fontSize: 23,
  },
  modeResultDescription: {
    marginTop: 2,
    color: "#8d99a3",
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 15,
  },
  modeLegend: {
    marginTop: 15,
    marginBottom: 7,
    color: "#929da7",
    fontFamily: fonts.body,
    fontSize: 10,
  },
  modeOptions: {
    flexDirection: "row",
    gap: 8,
  },
  modeOption: {
    minHeight: 44,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#303b44",
    borderRadius: 8,
    backgroundColor: "#111920",
  },
  modeOptionActive: {
    borderColor: "#bda653",
  },
  modeOptionText: {
    color: "#bbc4cb",
    fontFamily: fonts.medium,
    fontSize: 11,
    textTransform: "capitalize",
  },
  modeOptionTextActive: {
    color: "#f0d77d",
  },
  modeRecommended: {
    color: "#9f8c50",
    fontFamily: fonts.semibold,
    fontSize: 7,
  },
  priorityList: {
    marginTop: 16,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },
  priorityHeading: {
    width: "100%",
    color: "#e5e9ec",
    fontFamily: fonts.semibold,
    fontSize: 11,
  },
  priorityItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  priorityText: {
    color: "#aeb8c0",
    fontFamily: fonts.body,
    fontSize: 10,
  },
  onboardingNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 25,
  },
  onboardingSecondary: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginRight: "auto",
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: "#34404a",
    borderRadius: 8,
    backgroundColor: "#151e25",
  },
  onboardingSecondaryText: {
    color: "#bfc8cf",
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  onboardingSkip: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  onboardingSkipText: {
    color: "#89959f",
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  errorText: {
    marginTop: 12,
    color: colors.danger,
    fontFamily: fonts.semibold,
    fontSize: 10,
    lineHeight: 15,
  },
});






