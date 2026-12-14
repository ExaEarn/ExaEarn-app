import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getAssetMetadata } from "@exaearn/config";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { ModeSwitcher, type HomeMode } from "../components/ModeSwitcher";
import type { DashboardPortfolioLoadResult } from "./DashboardScreen";
import { useAuth } from "../context/AuthContext";
import { useSecurityPreferences } from "../context/SecurityPreferencesContext";
import { fetchUnifiedTransactionHistory, type HistoryTransaction } from "../services/transactionHistoryAdapter";
import { colors, fonts } from "../theme/colors";

export type MoneyDashboardTab = "Home" | "Convert" | "Cards" | "Earn";

type RecordValue = Record<string, unknown>;
const displayCurrencyOptions = ["USD", "USDT", "NGN", "EUR", "GBP", "BTC"] as const;
const currencyFlags: Record<string, string> = { NGN: "🇳🇬", USD: "🇺🇸", EUR: "🇪🇺", GBP: "🇬🇧" };

export type AccountSummary = { exists: boolean; assetCount: number | null };
export type AccountBalance = {
  asset: string;
  name: string;
  logoUrl: string;
  color: string;
  network: string;
  status: string;
  available: string | number;
  total: string | number;
};
export type FiatProvider = { id: string; name: string; status: string; enabled: boolean; currencies: string[] };
export type Offer = { id: string; title: string; subtitle: string; badge: string };

export type MoneyDashboardCache = {
  userId: string | number | undefined;
  dashboardLoaded: boolean;
  portfolio: Record<string, unknown> | null;
  portfolioError: string;
  displayCurrency: string;
  cashAccount: AccountSummary | null;
  cryptoAccount: AccountSummary | null;
  cashBalances: AccountBalance[];
  cryptoBalances: AccountBalance[];
  accountsError: string;
  fiatProviders: FiatProvider[];
  providersError: string;
  offers: Offer[];
  offersError: string;
  transactions: HistoryTransaction[];
  transactionErrors: string[];
  earnLoaded: boolean;
  earnPositionsCount: number | null;
  earnError: string;
};

export function createMoneyDashboardCache(userId?: string | number): MoneyDashboardCache {
  return {
    userId,
    dashboardLoaded: false,
    portfolio: null,
    portfolioError: "",
    displayCurrency: "NGN",
    cashAccount: null,
    cryptoAccount: null,
    cashBalances: [],
    cryptoBalances: [],
    accountsError: "",
    fiatProviders: [],
    providersError: "",
    offers: [],
    offersError: "",
    transactions: [],
    transactionErrors: [],
    earnLoaded: false,
    earnPositionsCount: null,
    earnError: "",
  };
}

type MoneyDashboardScreenProps = {
  active: boolean;
  activeTab: MoneyDashboardTab;
  cache: MoneyDashboardCache;
  loadPortfolio: (refresh?: boolean, baseCurrency?: string) => Promise<DashboardPortfolioLoadResult>;
  onTabChange: (tab: MoneyDashboardTab) => void;
  onModeChange: (mode: HomeMode) => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onOpenNotifications: () => void;
  onOpenDeposit: () => void;
  onOpenTransfer: () => void;
  onOpenScan: () => void;
  onOpenExaPay: () => void;
  onOpenExaCard: () => void;
  onOpenConvert: () => void;
  onOpenStaking: () => void;
  onOpenExaAi: () => void;
  onOpenAssets: () => void;
  onOpenAccountAsset: (asset: string, account: "funding" | "unified_trading") => void;
  onOpenTransactions: () => void;
  onOpenGiftCards: () => void;
  onOpenP2P: () => void;
  onOpenServices: () => void;
  onOpenBillPayments: () => void;
};

function asRecord(value: unknown): RecordValue | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : null;
}

function unwrap(value: unknown): unknown {
  const record = asRecord(value);
  return record && Object.prototype.hasOwnProperty.call(record, "data") ? record.data : value;
}

function stringValue(record: RecordValue, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "This service is temporarily unavailable.";
}

function formatAccountBalance(value: unknown, asset: string): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Unavailable";
  if (["NGN", "USD", "EUR", "GBP"].includes(asset)) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: asset, maximumFractionDigits: 2 }).format(amount);
    } catch {
      // Fall through to the asset-code representation when no currency formatter exists.
    }
  }
  const formatted = new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(amount);
  return `${formatted} ${asset}`;
}

function formatPortfolioAmount(value: unknown, currency: string): string {
  if (value === null || value === undefined || value === "") return "Unavailable";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Unavailable";
  if (["USD", "NGN", "EUR", "GBP"].includes(currency)) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
    } catch {
      // Fall through to an explicit currency code if this locale cannot format the currency.
    }
  }
  const fractionDigits = currency === "BTC" ? 8 : 2;
  const formatted = new Intl.NumberFormat(undefined, { maximumFractionDigits: fractionDigits }).format(amount);
  return `${formatted} ${currency}`;
}

function validAmount(value: unknown): string | number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return value;
  return null;
}

function accountSummary(payload: unknown, key: string): AccountSummary | null {
  const data = asRecord(unwrap(payload));
  if (!data) return null;

  const accounts = data.accounts;
  const accountMap = asRecord(accounts);
  const accountList = Array.isArray(accounts) ? accounts.map(asRecord).filter((item): item is RecordValue => Boolean(item)) : [];
  const exists = accountMap
    ? Boolean(accountMap[key])
    : accountList.some((item) => stringValue(item, "key", "type", "slug").toLowerCase() === key);
  if (!exists) return { exists: false, assetCount: null };

  const assets = Array.isArray(data.assets) ? data.assets.map(asRecord).filter((item): item is RecordValue => Boolean(item)) : [];
  const assetCount = assets.filter((asset) => {
    const bucket = asRecord(asset[key]);
    if (!bucket) return false;
    const amount = Number(bucket.total ?? bucket.available);
    return Number.isFinite(amount) && amount > 0;
  }).length;
  return { exists: true, assetCount };
}

function accountBalances(payload: unknown, key: string): AccountBalance[] {
  const data = asRecord(unwrap(payload));
  const assets = Array.isArray(data?.assets)
    ? data.assets.map(asRecord).filter((asset): asset is RecordValue => Boolean(asset))
    : [];
  return assets.flatMap((asset) => {
    const balance = asRecord(asset[key]);
    const assetCode = stringValue(asset, "asset").toUpperCase();
    if (!balance || !assetCode) return [];
    const recordedTotal = validAmount(balance.total) ?? validAmount(balance.available);
    const total = Number(recordedTotal);
    if (recordedTotal === null || !Number.isFinite(total) || total <= 0) return [];
    const available = validAmount(balance.available) ?? recordedTotal;
    const metadata = getAssetMetadata(asset);
    return [{
      asset: assetCode,
      name: metadata.name,
      logoUrl: metadata.logoUrl,
      color: metadata.color,
      network: stringValue(balance, "network", "chain", "payment_network")
        || stringValue(asset, "network", "chain", "payment_network"),
      status: stringValue(balance, "status", "availability_status", "state"),
      available,
      total: recordedTotal,
    }];
  }).sort((left, right) => {
    const priority = Number(right.asset === "NGN") - Number(left.asset === "NGN");
    return priority || left.asset.localeCompare(right.asset);
  });
}

function accountSubtitle(summary: AccountSummary | null, loading: boolean, error: string, label: string): string {
  if (!summary) return loading ? "Loading account…" : error ? "Unavailable" : "No account data";
  if (!summary.exists) return "Not returned by the account service";
  return `${summary.assetCount ?? "—"} assets · ${label}`;
}

function parseFiatProviders(payload: unknown): FiatProvider[] {
  const data = asRecord(unwrap(payload));
  const methods = Array.isArray(data?.fiat_methods) ? data.fiat_methods : [];
  return methods
    .map(asRecord)
    .filter((method): method is RecordValue => Boolean(method))
    .map((method, index) => {
      const enabled = method.enabled !== false && method.is_enabled !== false;
      const name = stringValue(method, "name", "label", "provider", "id") || `Provider ${index + 1}`;
      const status = stringValue(method, "status") || (enabled ? "Available" : "Unavailable");
      return {
        id: stringValue(method, "id", "code") || `${name}-${index}`,
        name,
        status,
        enabled,
        currencies: Array.isArray(method.currencies)
          ? method.currencies.filter((currency): currency is string => typeof currency === "string").map((currency) => currency.toUpperCase())
          : [],
      };
    });
}

function parseOffers(payload: unknown): Offer[] {
  const value = unwrap(payload);
  if (!Array.isArray(value)) return [];
  return value
    .map(asRecord)
    .filter((item): item is RecordValue => Boolean(item))
    .map((item, index) => ({
      id: stringValue(item, "id", "uuid") || `offer-${index}`,
      title: stringValue(item, "title", "name") || "ExaEarn offer",
      subtitle: stringValue(item, "subtitle", "description", "body"),
      badge: stringValue(item, "badge", "category", "type"),
    }));
}

function transactionAmount(transaction: HistoryTransaction): string {
  const amount = Number(transaction.amount);
  if (!Number.isFinite(amount)) return transaction.amount || "Amount unavailable";
  const sign = transaction.direction === "credit" ? "+" : transaction.direction === "debit" ? "−" : "";
  const formatted = new Intl.NumberFormat(undefined, { maximumFractionDigits: 8 }).format(Math.abs(amount));
  return `${sign}${formatted}${transaction.asset ? ` ${transaction.asset}` : ""}`;
}

function transactionDate(value: string): string {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime())
    ? "Date unavailable"
    : timestamp.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "EE";
}

function SectionHeading({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <AnimatedPressable onPress={onAction} accessibilityRole="button">
          <Text style={styles.sectionAction}>{action}</Text>
        </AnimatedPressable>
      ) : null}
    </View>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
  primary = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <AnimatedPressable style={styles.quickAction} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[styles.quickActionIcon, primary ? styles.quickActionIconPrimary : null]}>
        <Ionicons name={icon} size={19} color={primary ? colors.cosmic950 : "#6F8FAF"} />
      </View>
      <Text style={styles.quickActionLabel}>{label}</Text>
    </AnimatedPressable>
  );
}

function AccountBalanceRow({
  asset,
  name,
  logoUrl,
  color,
  network,
  status,
  available,
  hidden,
  onPress,
}: {
  asset: string;
  name: string;
  logoUrl: string;
  color: string;
  network: string;
  status: string;
  available: string | number;
  hidden: boolean;
  onPress: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const flag = currencyFlags[asset];
  return (
    <AnimatedPressable style={styles.accountBalanceRow} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open ${name} (${asset}) account`}>
      <View style={[styles.accountAssetMark, { backgroundColor: `${color}22` }]}>
        {flag ? (
          <Text style={styles.accountAssetFlag}>{flag}</Text>
        ) : logoUrl && !imageFailed ? (
          <Image source={{ uri: logoUrl }} style={styles.accountAssetLogo} onError={() => setImageFailed(true)} />
        ) : (
          <Text style={[styles.accountAssetMarkText, { color }]}>{asset.slice(0, 1)}</Text>
        )}
      </View>
      <View style={styles.accountBalanceCopy}>
        <Text style={styles.accountTitle} numberOfLines={1}>{name} · {asset}</Text>
        <Text style={styles.accountSubtitle}>{[network, status].filter(Boolean).join(" · ") || "Available balance"}</Text>
      </View>
      <Text style={styles.accountBalanceValue} numberOfLines={1}>{hidden ? "••••" : formatAccountBalance(available, asset)}</Text>
      <Ionicons name="chevron-forward" size={14} color="#728097" />
    </AnimatedPressable>
  );
}

function ServiceTile({
  icon,
  title,
  status,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  status: string;
  onPress?: () => void;
  disabled?: boolean;
}) {
  return (
    <AnimatedPressable
      style={[styles.serviceTile, disabled ? styles.serviceTileDisabled : null]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${status}`}
      accessibilityState={{ disabled: Boolean(disabled) }}
    >
      <View style={styles.serviceIcon}>
        <Ionicons name={icon} size={17} color={disabled ? "#778497" : "#6F8FAF"} />
      </View>
      <View style={styles.serviceCopy}>
        <Text style={styles.serviceTitle}>{title}</Text>
        <Text style={styles.serviceStatus}>{status}</Text>
      </View>
      {!disabled ? <Ionicons name="chevron-forward" size={15} color="#728097" /> : null}
    </AnimatedPressable>
  );
}

export default function MoneyDashboardScreen({
  active,
  activeTab,
  cache,
  loadPortfolio,
  onTabChange,
  onModeChange,
  onOpenProfile,
  onOpenSettings,
  onOpenNotifications,
  onOpenDeposit,
  onOpenTransfer,
  onOpenScan,
  onOpenExaPay,
  onOpenExaCard,
  onOpenConvert,
  onOpenStaking,
  onOpenExaAi,
  onOpenAssets,
  onOpenAccountAsset,
  onOpenTransactions,
  onOpenGiftCards,
  onOpenP2P,
  onOpenServices,
  onOpenBillPayments,
}: MoneyDashboardScreenProps) {
  const insets = useSafeAreaInsets();
  const { request, user } = useAuth();
  const { isSensitiveHidden, toggleSensitiveReveal } = useSecurityPreferences();
  const loadSequence = useRef(0);
  const portfolioCurrencySequence = useRef(0);
  const isMounted = useRef(true);
  const hasLoadedDashboard = useRef(cache.dashboardLoaded);
  const hasLoadedEarn = useRef(cache.earnLoaded);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<"Cash" | "Crypto" | "Savings">("Cash");
  const [displayCurrency, setDisplayCurrency] = useState(cache.displayCurrency || "NGN");
  const [currencySheetOpen, setCurrencySheetOpen] = useState(false);
  const [currencyLoading, setCurrencyLoading] = useState(false);
  const [portfolio, setPortfolio] = useState<RecordValue | null>(cache.portfolio);
  const [portfolioError, setPortfolioError] = useState(cache.portfolioError);
  const [cashAccount, setCashAccount] = useState<AccountSummary | null>(cache.cashAccount);
  const [cryptoAccount, setCryptoAccount] = useState<AccountSummary | null>(cache.cryptoAccount);
  const [cashBalances, setCashBalances] = useState<AccountBalance[]>(cache.cashBalances);
  const [cryptoBalances, setCryptoBalances] = useState<AccountBalance[]>(cache.cryptoBalances);
  const [accountsError, setAccountsError] = useState(cache.accountsError);
  const [fiatProviders, setFiatProviders] = useState<FiatProvider[]>(cache.fiatProviders);
  const [providersError, setProvidersError] = useState(cache.providersError);
  const [offers, setOffers] = useState<Offer[]>(cache.offers);
  const [offersError, setOffersError] = useState(cache.offersError);
  const [transactions, setTransactions] = useState<HistoryTransaction[]>(cache.transactions);
  const [transactionErrors, setTransactionErrors] = useState<string[]>(cache.transactionErrors);
  const [earnPositionsCount, setEarnPositionsCount] = useState<number | null>(cache.earnPositionsCount);
  const [earnLoading, setEarnLoading] = useState(false);
  const [earnError, setEarnError] = useState(cache.earnError);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (!user) return;
    const sequence = ++loadSequence.current;
    setLoading(true);
    if (isRefresh) setRefreshing(true);

    const [portfolioResult, accountsResult, providersResult, offersResult, historyResult] = await Promise.allSettled([
      loadPortfolio(isRefresh, displayCurrency),
      request<unknown>("/api/accounts", { method: "GET" }),
      request<unknown>("/api/wallet/deposit/meta", { method: "GET" }),
      request<unknown>("/api/personalized-content/dashboard", { method: "GET" }),
      fetchUnifiedTransactionHistory(request, user.id),
    ]);

    if (sequence !== loadSequence.current) return;

    const portfolioValue = portfolioResult.status === "fulfilled" ? portfolioResult.value.data : null;
    const portfolioFailure = portfolioResult.status === "rejected"
      ? errorText(portfolioResult.reason)
      : portfolioResult.value.error;
    const portfolioCurrencyValue = stringValue(portfolioValue ?? {}, "currency") || displayCurrency;
    const cashValue = accountsResult.status === "fulfilled" ? accountSummary(accountsResult.value, "funding") : null;
    const cryptoValue = accountsResult.status === "fulfilled" ? accountSummary(accountsResult.value, "unified_trading") : null;
    const cashBalanceValues = accountsResult.status === "fulfilled" ? accountBalances(accountsResult.value, "funding") : [];
    const cryptoBalanceValues = accountsResult.status === "fulfilled" ? accountBalances(accountsResult.value, "unified_trading") : [];
    const accountsFailure = accountsResult.status === "rejected"
      ? errorText(accountsResult.reason)
      : cashValue || cryptoValue ? "" : "Account data is unavailable.";
    const providerValues = providersResult.status === "fulfilled" ? parseFiatProviders(providersResult.value) : [];
    const providersFailure = providersResult.status === "rejected" ? errorText(providersResult.reason) : "";
    const offerValues = offersResult.status === "fulfilled" ? parseOffers(offersResult.value) : [];
    const offerFailure = offersResult.status === "rejected" ? errorText(offersResult.reason) : "";
    const transactionValues = historyResult.status === "fulfilled" ? historyResult.value.items.slice(0, 4) : [];
    const historyFailures = historyResult.status === "fulfilled"
      ? historyResult.value.errors
      : [errorText(historyResult.reason)];

    Object.assign(cache, {
      dashboardLoaded: true,
      portfolio: portfolioValue,
      portfolioError: portfolioFailure,
      displayCurrency: portfolioCurrencyValue,
      cashAccount: cashValue,
      cryptoAccount: cryptoValue,
      cashBalances: cashBalanceValues,
      cryptoBalances: cryptoBalanceValues,
      accountsError: accountsFailure,
      fiatProviders: providerValues,
      providersError: providersFailure,
      offers: offerValues,
      offersError: offerFailure,
      transactions: transactionValues,
      transactionErrors: historyFailures,
    });
    if (!isMounted.current) return;
    setPortfolio(portfolioValue);
    setPortfolioError(portfolioFailure);
    setDisplayCurrency(portfolioCurrencyValue);
    setCashAccount(cashValue);
    setCryptoAccount(cryptoValue);
    setCashBalances(cashBalanceValues);
    setCryptoBalances(cryptoBalanceValues);
    setAccountsError(accountsFailure);
    setFiatProviders(providerValues);
    setProvidersError(providersFailure);
    setOffers(offerValues);
    setOffersError(offerFailure);
    setTransactions(transactionValues);
    setTransactionErrors(historyFailures);
    setLoading(false);
    setRefreshing(false);
  }, [cache, displayCurrency, isMounted, loadPortfolio, request, user]);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      portfolioCurrencySequence.current += 1;
    };
  }, []);

  async function selectDisplayCurrency(currency: string) {
    setCurrencySheetOpen(false);
    if (currency === displayCurrency) return;
    const sequence = ++portfolioCurrencySequence.current;
    setCurrencyLoading(true);
    try {
      let snapshot = await loadPortfolio(false, currency);
      if (!snapshot.data) snapshot = await loadPortfolio(true, currency);
      if (!snapshot.data) throw new Error(snapshot.error || "Portfolio data is unavailable.");
      if (!isMounted.current || sequence !== portfolioCurrencySequence.current) return;
      const actualCurrency = stringValue(snapshot.data, "currency") || currency;
      cache.portfolio = snapshot.data;
      cache.portfolioError = "";
      cache.displayCurrency = actualCurrency;
      setPortfolio(snapshot.data);
      setPortfolioError("");
      setDisplayCurrency(actualCurrency);
    } catch (error) {
      if (isMounted.current && sequence === portfolioCurrencySequence.current) {
        setPortfolioError(errorText(error));
      }
    } finally {
      if (isMounted.current && sequence === portfolioCurrencySequence.current) setCurrencyLoading(false);
    }
  }

  useEffect(() => {
    if (!active || hasLoadedDashboard.current || cache.dashboardLoaded) return;
    hasLoadedDashboard.current = true;
    void loadDashboard();
  }, [active, cache.dashboardLoaded, loadDashboard]);

  const loadEarnPortfolio = useCallback(async () => {
    setEarnLoading(true);
    setEarnError("");
    cache.earnLoaded = true;
    try {
      const response = await request<unknown>("/api/v1/staking/portfolio", { method: "GET" });
      const value = unwrap(response);
      const nested = asRecord(value);
      const rows = Array.isArray(value) ? value : Array.isArray(nested?.positions) ? nested.positions : Array.isArray(nested?.data) ? nested.data : null;
      if (!rows) throw new Error("Earn portfolio data is unavailable.");
      cache.earnPositionsCount = rows.length;
      cache.earnError = "";
      if (isMounted.current) setEarnPositionsCount(rows.length);
      hasLoadedEarn.current = true;
    } catch (error) {
      const message = errorText(error);
      cache.earnPositionsCount = null;
      cache.earnError = message;
      if (isMounted.current) {
        setEarnPositionsCount(null);
        setEarnError(message);
      }
    } finally {
      if (isMounted.current) setEarnLoading(false);
    }
  }, [cache, isMounted, request]);

  useEffect(() => {
    if (!active || activeTab !== "Earn" || hasLoadedEarn.current || cache.earnLoaded || earnLoading) return;
    hasLoadedEarn.current = true;
    void loadEarnPortfolio();
  }, [active, activeTab, cache.earnLoaded, earnLoading, loadEarnPortfolio]);

  const portfolioCurrency = stringValue(portfolio ?? {}, "currency", "asset") || displayCurrency;
  const totalAssets = portfolio?.total_value ?? portfolio?.total ?? portfolio?.balance;
  const dayPnl = portfolio?.day_pnl ?? portfolio?.pnl_24h;
  const dayPnlNumber = Number(dayPnl);
  const hasDayPnl = dayPnl !== null && dayPnl !== undefined && dayPnl !== "" && Number.isFinite(dayPnlNumber);
  const dayPnlPercent = portfolio?.day_pnl_percent ?? portfolio?.pnl_24h_percent;
  const dayPnlPercentNumber = Number(dayPnlPercent);
  const hasDayPnlPercent = dayPnlPercent !== null && dayPnlPercent !== undefined && dayPnlPercent !== ""
    && Number.isFinite(dayPnlPercentNumber);
  const displayName = stringValue(asRecord(user) ?? {}, "name", "display_name", "email") || "ExaEarn member";
  const tabs: Array<{ key: MoneyDashboardTab; icon: keyof typeof Ionicons.glyphMap }> = [
    { key: "Home", icon: "home-outline" },
    { key: "Convert", icon: "swap-horizontal-outline" },
    { key: "Cards", icon: "card-outline" },
    { key: "Earn", icon: "trending-up-outline" },
  ];

  return (
    <LinearGradient colors={["#090f19", "#0b1321", "#090f19"]} style={styles.fill}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[
          styles.scrollContent,
          {
            maxWidth: 760,
            paddingTop: insets.top + 10,
            paddingBottom: insets.bottom + 104,
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadDashboard(true)}
            tintColor={colors.auric400}
            colors={[colors.auric400]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <AnimatedPressable style={styles.avatar} onPress={onOpenProfile} accessibilityRole="button" accessibilityLabel="Open profile">
            <Text style={styles.avatarText}>{initialsFor(displayName)}</Text>
          </AnimatedPressable>
          <View style={styles.headerSpacer} />
          <AnimatedPressable style={styles.headerIcon} onPress={onOpenSettings} accessibilityRole="button" accessibilityLabel="Open settings">
            <Ionicons name="settings-outline" size={18} color="#a8b5c5" />
          </AnimatedPressable>
          <AnimatedPressable style={styles.headerIcon} onPress={onOpenNotifications} accessibilityRole="button" accessibilityLabel="Open notifications">
            <Ionicons name="notifications-outline" size={18} color="#a8b5c5" />
          </AnimatedPressable>
        </View>
        <View style={styles.modeSwitcherRow}>
          <ModeSwitcher mode="money" onChange={onModeChange} />
        </View>

        {activeTab === "Home" ? (
          <>
            <View style={styles.welcomeRow}>
              <View style={styles.welcomeCopy}>
                <Text style={styles.eyebrow}>EXAEARN · MONEY</Text>
                <Text style={styles.pageTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Your money, in one place</Text>
              </View>
              <View style={styles.liveTag}>
                <View style={styles.liveDot} />
                <Text style={styles.liveTagText}>Overview</Text>
              </View>
            </View>

            <View style={styles.assetsOverview}>
              <View style={styles.assetsCardTop}>
                <View>
                  <Text style={styles.assetsLabel}>Total assets</Text>
                  <Text style={styles.assetsSource}>Portfolio service estimate</Text>
                </View>
                <AnimatedPressable
                  style={styles.visibilityButton}
                  onPress={() => void toggleSensitiveReveal()}
                  accessibilityRole="button"
                  accessibilityLabel={isSensitiveHidden ? "Reveal total assets" : "Hide total assets"}
                >
                  <Ionicons name={isSensitiveHidden ? "eye-off-outline" : "eye-outline"} size={18} color="#bac5d3" />
                </AnimatedPressable>
              </View>
              <Text style={styles.assetsValue} accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                {isSensitiveHidden ? "******" : loading || currencyLoading ? "Loading…" : portfolioError ? "Unavailable" : formatPortfolioAmount(totalAssets, portfolioCurrency)}
              </Text>
              {portfolioError ? <Text style={styles.inlineError}>{portfolioError}</Text> : null}
              {hasDayPnl || hasDayPnlPercent ? (
                <View style={styles.pnlRow}>
                  <Text style={styles.assetsSource}>Today</Text>
                  {!isSensitiveHidden && hasDayPnl ? (
                    <Text style={[styles.pnlValue, dayPnlNumber < 0 ? styles.pnlNegative : styles.pnlPositive]}>
                      {dayPnlNumber > 0 ? "+" : ""}{formatPortfolioAmount(dayPnl, portfolioCurrency)}
                    </Text>
                  ) : null}
                  {isSensitiveHidden ? (
                    <Text style={styles.pnlValue}>****</Text>
                  ) : hasDayPnlPercent ? (
                    <Text style={[styles.pnlPercent, dayPnlPercentNumber < 0 ? styles.pnlNegative : styles.pnlPositive]}>
                      {dayPnlPercentNumber > 0 ? "+" : ""}{dayPnlPercentNumber.toFixed(2)}%
                    </Text>
                  ) : null}
                </View>
              ) : null}
              <View style={styles.assetsOverviewActions}>
                <AnimatedPressable
                  style={styles.currencySelector}
                  onPress={() => setCurrencySheetOpen(true)}
                  disabled={currencyLoading}
                  accessibilityRole="button"
                  accessibilityLabel={`Change display currency, currently ${portfolioCurrency}`}
                >
                  {currencyLoading ? <ActivityIndicator size="small" color={colors.auric400} /> : null}
                  <Text style={styles.currencySelectorText}>{portfolioCurrency}</Text>
                  <Ionicons name="chevron-down" size={13} color="#aeb9c7" />
                </AnimatedPressable>
                <AnimatedPressable style={styles.portfolioLink} onPress={onOpenAssets} accessibilityRole="button">
                  <Text style={styles.portfolioLinkText}>View accounts</Text>
                  <Ionicons name="arrow-forward" size={14} color={colors.auric400} />
                </AnimatedPressable>
              </View>
            </View>

            <View style={styles.quickActions}>
              <QuickAction icon="add-outline" label="Add" onPress={onOpenDeposit} primary />
              <QuickAction icon="paper-plane-outline" label="Send" onPress={onOpenTransfer} />
              <QuickAction icon="scan-outline" label="Scan" onPress={onOpenScan} />
              <QuickAction icon="card-outline" label="Pay" onPress={onOpenExaPay} />
            </View>

            <SectionHeading title="Accounts" action="All accounts" onAction={onOpenAssets} />
            <View style={styles.accountTabs} accessibilityLabel="Account types">
              {(["Cash", "Crypto", "Savings"] as const).map((account) => {
                const selected = selectedAccount === account;
                return (
                  <AnimatedPressable
                    key={account}
                    style={[styles.accountTab, selected ? styles.accountTabSelected : null]}
                    onPress={() => setSelectedAccount(account)}
                    accessibilityRole="button"
                    accessibilityLabel={`${account} accounts`}
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.accountTabText, selected ? styles.accountTabTextSelected : null]}>{account}</Text>
                  </AnimatedPressable>
                );
              })}
            </View>
            <View style={styles.accountBalancesCard}>
              {selectedAccount === "Savings" ? (
                <>
                  <Text style={styles.accountEmptyTitle}>Explore existing Earn</Text>
                  <Text style={styles.mutedBody}>Savings products are available through ExaEarn’s existing Earn services. No separate savings balance is reported here.</Text>
                  <AnimatedPressable style={styles.accountExploreButton} onPress={() => onTabChange("Earn")} accessibilityRole="button">
                    <Text style={styles.accountExploreText}>View Earn</Text>
                    <Ionicons name="arrow-forward" size={14} color={colors.auric400} />
                  </AnimatedPressable>
                </>
              ) : (
                <>
                  <Text style={styles.accountPanelMeta}>
                    {selectedAccount === "Cash"
                      ? accountSubtitle(cashAccount, loading, accountsError, "Funding")
                      : accountSubtitle(cryptoAccount, loading, accountsError, "Trading")}
                  </Text>
                  {(selectedAccount === "Cash" ? cashBalances : cryptoBalances).length ? (
                    (selectedAccount === "Cash" ? cashBalances : cryptoBalances).map((balance) => (
                      <AccountBalanceRow
                        key={`${selectedAccount}-${balance.asset}`}
                        asset={balance.asset}
                        name={balance.name}
                        logoUrl={balance.logoUrl}
                        color={balance.color}
                        network={balance.network}
                        status={balance.status}
                        available={balance.available}
                        hidden={isSensitiveHidden}
                        onPress={() => onOpenAccountAsset(
                          balance.asset,
                          selectedAccount === "Cash" ? "funding" : "unified_trading",
                        )}
                      />
                    ))
                  ) : loading ? (
                    <ActivityIndicator size="small" color={colors.auric400} style={styles.inlineSpinner} />
                  ) : accountsError ? (
                    <Text style={styles.mutedBody}>Account balances could not be loaded: {accountsError}</Text>
                  ) : (
                    <Text style={styles.mutedBody}>No {selectedAccount.toLowerCase()} balances were returned by the account service.</Text>
                  )}
                </>
              )}
            </View>
            <View style={styles.providersCard}>
              <View style={styles.providersTitleRow}>
                <Ionicons name="globe-outline" size={16} color={colors.auric400} />
                <Text style={styles.providersTitle}>Fiat funding methods</Text>
                <AnimatedPressable onPress={onOpenDeposit} accessibilityRole="button" accessibilityLabel="Open deposit">
                  <Text style={styles.sectionAction}>Add funds</Text>
                </AnimatedPressable>
              </View>
              {loading && fiatProviders.length === 0 && !providersError ? (
                <ActivityIndicator size="small" color={colors.auric400} style={styles.inlineSpinner} />
              ) : fiatProviders.length ? (
                <View style={styles.providerList}>
                  {fiatProviders.map((provider) => (
                    <View key={provider.id} style={styles.providerPill}>
                      <Text style={styles.providerName}>{provider.name}</Text>
                      <Text style={[styles.providerStatus, !provider.enabled ? styles.providerStatusDisabled : null]}>{provider.status}</Text>
                      {provider.currencies.length ? <Text style={styles.providerCurrencies}>{provider.currencies.join(" · ")}</Text> : null}
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.mutedBody}>{providersError ? `Provider availability could not be loaded: ${providersError}` : "No fiat funding methods were returned for this account."}</Text>
              )}
            </View>

            <SectionHeading title="Featured" />
            <View style={styles.featuredProducts}>
              <AnimatedPressable style={styles.cardProduct} onPress={onOpenExaCard} accessibilityRole="button" accessibilityLabel="Open ExaCard options">
                <View style={styles.cardProductVisual}>
                  <View style={styles.cardProductTop}>
                    <Text style={styles.cardBrand}>EXAEARN</Text>
                    <Ionicons name="sparkles" size={15} color={colors.auric300} />
                  </View>
                  <View style={styles.cardChip}>
                    <View style={styles.cardChipLine} />
                    <View style={styles.cardChipLineShort} />
                  </View>
                  <View style={styles.cardProductBottom}>
                    <Text style={styles.cardProductType}>VIRTUAL · PHYSICAL</Text>
                    <Ionicons name="wifi-outline" size={15} color="#bac6d3" />
                  </View>
                </View>
                <View style={styles.featuredProductCopy}>
                  <Text style={styles.featureEyebrow}>EXACARD</Text>
                  <Text style={styles.featureTitle}>Card options</Text>
                  <Text style={styles.featureBody}>Check availability and eligibility.</Text>
                </View>
              </AnimatedPressable>

              <View style={styles.aiProduct}>
                <View style={styles.aiProductVisual}>
                  <View style={styles.aiProductOrb}>
                    <Ionicons name="sparkles" size={21} color="#8fb0d2" />
                  </View>
                  <Text style={styles.aiProductEyebrow}>EXAAI MONEY</Text>
                  <Text style={styles.aiProductTitle}>Financial insights</Text>
                  <Text style={styles.aiProductBody}>Spending insights and budgeting are coming soon.</Text>
                </View>
                <View style={styles.aiProductFooter}>
                  <Text style={styles.aiComingSoon}>Coming soon</Text>
                  <AnimatedPressable onPress={onOpenExaAi} accessibilityRole="button" accessibilityLabel="Open ExaAI trading tools">
                    <Text style={styles.featuredProductAction}>Trading tools</Text>
                  </AnimatedPressable>
                </View>
              </View>
            </View>

            <SectionHeading title="Services" action="View all" onAction={onOpenServices} />
            <View style={styles.servicesGrid}>
              <ServiceTile icon="flash-outline" title="ExaPay" status="Simulation mode" onPress={onOpenExaPay} />
              <ServiceTile icon="card-outline" title="ExaCard" status="Eligibility in app" onPress={onOpenExaCard} />
              <ServiceTile icon="gift-outline" title="Gift Cards" status="Existing service" onPress={onOpenGiftCards} />
              <ServiceTile icon="trending-up-outline" title="Savings & Earn" status="Existing products" onPress={onOpenStaking} />
              <ServiceTile icon="people-outline" title="P2P" status="Existing service" onPress={onOpenP2P} />
              <ServiceTile icon="receipt-outline" title="Bill Payments" status="Preview · no live provider" onPress={onOpenBillPayments} />
            </View>

            <SectionHeading title="Recent transactions" action="See all" onAction={onOpenTransactions} />
            <View style={styles.listCard}>
              {loading && transactions.length === 0 && transactionErrors.length === 0 ? (
                <ActivityIndicator size="small" color={colors.auric400} style={styles.listLoading} />
              ) : transactions.length ? (
                transactions.map((transaction) => (
                  <AnimatedPressable
                    key={transaction.id}
                    style={styles.transactionRow}
                    onPress={onOpenTransactions}
                    accessibilityRole="button"
                    accessibilityLabel={`${transaction.title}, ${transactionAmount(transaction)}, ${transaction.status}`}
                  >
                    <View style={styles.transactionIcon}>
                      <Ionicons name="swap-horizontal-outline" size={16} color={colors.auric400} />
                    </View>
                    <View style={styles.transactionCopy}>
                      <Text style={styles.transactionTitle} numberOfLines={1}>{transaction.title}</Text>
                      <Text style={styles.transactionMeta}>{transaction.sourceLabel} · {transactionDate(transaction.timestamp)}</Text>
                    </View>
                    <View style={styles.transactionAmountBlock}>
                      <Text style={styles.transactionAmount}>{isSensitiveHidden ? "••••" : transactionAmount(transaction)}</Text>
                      <Text style={styles.transactionStatus}>{transaction.status}</Text>
                    </View>
                  </AnimatedPressable>
                ))
              ) : (
                <Text style={styles.mutedBody}>
                  {transactionErrors.length ? "Transaction sources are temporarily unavailable. Open history to retry." : "No recent transactions were returned."}
                </Text>
              )}
            </View>

            <SectionHeading title="For you" action={offers.length ? "Explore services" : undefined} onAction={onOpenServices} />
            {offers.length ? (
              offers.slice(0, 3).map((offer) => (
                <AnimatedPressable key={offer.id} style={styles.offerCard} onPress={onOpenServices} accessibilityRole="button">
                  <View style={styles.offerIcon}>
                    <Ionicons name="sparkles-outline" size={16} color={colors.auric400} />
                  </View>
                  <View style={styles.offerCopy}>
                    {offer.badge ? <Text style={styles.offerBadge}>{offer.badge}</Text> : null}
                    <Text style={styles.offerTitle}>{offer.title}</Text>
                    {offer.subtitle ? <Text style={styles.offerSubtitle} numberOfLines={2}>{offer.subtitle}</Text> : null}
                  </View>
                  <Ionicons name="chevron-forward" size={15} color="#8190a3" />
                </AnimatedPressable>
              ))
            ) : (
              <Text style={styles.mutedBody}>
                {offersError ? `Personalized offers are unavailable: ${offersError}` : "No personalized offers are available right now."}
              </Text>
            )}
          </>
        ) : activeTab === "Convert" ? (
          <FeatureLanding
            icon="swap-horizontal-outline"
            eyebrow="MONEY · CONVERT"
            title="Convert with confidence"
            description="Use ExaEarn’s existing conversion flow. Review the live quote and details before confirming."
            button="Open converter"
            onPress={onOpenConvert}
          />
        ) : activeTab === "Cards" ? (
          <FeatureLanding
            icon="card-outline"
            eyebrow="MONEY · CARDS"
            title="Your ExaCard"
            description="Explore virtual and physical card options in the existing ExaCard service. Issuer eligibility is checked there."
            button="View ExaCard"
            onPress={onOpenExaCard}
          />
        ) : (
          <View style={styles.tabContent}>
            <FeatureLanding
              icon="trending-up-outline"
              eyebrow="MONEY · EARN"
              title="Savings & Earn"
              description="Review existing staking and Earn products. No balance or position is estimated here."
              button="Explore Earn"
              onPress={onOpenStaking}
            />
            <View style={styles.earnStatusCard}>
              <Text style={styles.earnStatusTitle}>Your Earn activity</Text>
              {earnLoading ? (
                <ActivityIndicator size="small" color={colors.auric400} style={styles.earnSpinner} />
              ) : earnError ? (
                <>
                  <Text style={styles.inlineError}>{earnError}</Text>
                  <AnimatedPressable onPress={() => void loadEarnPortfolio()} accessibilityRole="button">
                    <Text style={styles.sectionAction}>Try again</Text>
                  </AnimatedPressable>
                </>
              ) : earnPositionsCount === null ? (
                <Text style={styles.mutedBody}>Earn activity has not been loaded.</Text>
              ) : (
                <Text style={styles.mutedBody}>{earnPositionsCount === 0 ? "No Earn positions were returned." : `${earnPositionsCount} position${earnPositionsCount === 1 ? "" : "s"} returned by your account.`}</Text>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={[styles.bottomNav, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {tabs.map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <AnimatedPressable
              key={tab.key}
              style={styles.bottomNavItem}
              onPress={() => onTabChange(tab.key)}
              accessibilityRole="button"
              accessibilityLabel={`${tab.key} tab`}
              accessibilityState={{ selected }}
            >
              <Ionicons name={tab.icon} size={19} color={selected ? colors.auric400 : "#8290a1"} />
              <Text style={[styles.bottomNavLabel, selected ? styles.bottomNavLabelSelected : null]}>{tab.key}</Text>
            </AnimatedPressable>
          );
        })}
      </View>

      <Modal
        visible={currencySheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCurrencySheetOpen(false)}
      >
        <View style={styles.currencyModalRoot}>
          <AnimatedPressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCurrencySheetOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close display currency selector"
          >
            <View />
          </AnimatedPressable>
          <View style={[styles.currencySheet, { paddingBottom: Math.max(insets.bottom, 18) }]}>
            <View style={styles.currencySheetHandle} />
            <View style={styles.currencySheetHeading}>
              <View>
                <Text style={styles.currencySheetTitle}>Display currency</Text>
                <Text style={styles.currencySheetSubtitle}>Portfolio totals use the existing valuation service.</Text>
              </View>
              <AnimatedPressable onPress={() => setCurrencySheetOpen(false)} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={19} color="#a8b5c5" />
              </AnimatedPressable>
            </View>
            {displayCurrencyOptions.map((currency) => {
              const selected = currency === portfolioCurrency;
              return (
                <AnimatedPressable
                  key={currency}
                  style={[styles.currencyOption, selected ? styles.currencyOptionSelected : null]}
                  onPress={() => void selectDisplayCurrency(currency)}
                  disabled={currencyLoading}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: currencyLoading }}
                >
                  <Text style={[styles.currencyOptionText, selected ? styles.currencyOptionTextSelected : null]}>{currency}</Text>
                  {selected ? <Ionicons name="checkmark" size={17} color={colors.auric400} /> : null}
                </AnimatedPressable>
              );
            })}
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
}

function FeatureLanding({
  icon,
  eyebrow,
  title,
  description,
  button,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  eyebrow: string;
  title: string;
  description: string;
  button: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.featureLanding}>
      <View style={styles.featureLandingIcon}>
        <Ionicons name={icon} size={25} color={colors.auric400} />
      </View>
      <Text style={styles.eyebrow}>{eyebrow}</Text>
      <Text style={styles.featureLandingTitle}>{title}</Text>
      <Text style={styles.featureLandingBody}>{description}</Text>
      <AnimatedPressable style={styles.primaryButton} onPress={onPress} accessibilityRole="button">
        <Text style={styles.primaryButtonText}>{button}</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.cosmic950} />
      </AnimatedPressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrollContent: {
    width: "100%",
    alignSelf: "center",
    paddingHorizontal: 16,
    gap: 16,
  },
  headerRow: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatar: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "rgba(234,185,95,0.42)",
    backgroundColor: "rgba(234,185,95,0.12)",
  },
  avatarText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 12 },
  headerSpacer: { flex: 1 },
  headerIcon: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#253246",
    borderRadius: 13,
    backgroundColor: "#111b2a",
  },
  modeSwitcherRow: { alignItems: "center", marginTop: -4, marginBottom: 1 },
  welcomeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  welcomeCopy: { flex: 1, gap: 5 },
  eyebrow: { color: "#8c9aad", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.4 },
  pageTitle: { color: "#f0f3f8", fontFamily: fonts.display, fontSize: 18, lineHeight: 24 },
  liveTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(234,185,95,0.2)",
    borderRadius: 20,
    backgroundColor: "rgba(234,185,95,0.06)",
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.auric400 },
  liveTagText: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 9 },
  assetsOverview: { gap: 7, paddingVertical: 3 },
  assetsCardTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
  assetsLabel: { color: "#b4c0ce", fontFamily: fonts.medium, fontSize: 12 },
  assetsSource: { marginTop: 4, color: "#7f8ea2", fontFamily: fonts.body, fontSize: 10 },
  visibilityButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: "rgba(255,255,255,0.06)" },
  assetsValue: { marginTop: 3, color: "#f6f7fa", fontFamily: fonts.display, fontSize: 28, lineHeight: 34, fontVariant: ["tabular-nums"] },
  pnlRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 1 },
  pnlValue: { color: "#e5ebf2", fontFamily: fonts.semibold, fontSize: 10 },
  pnlPercent: { fontFamily: fonts.semibold, fontSize: 10 },
  pnlPositive: { color: "#72c99b" },
  pnlNegative: { color: "#ef8b91" },
  assetsOverviewActions: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
  currencySelector: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: "#29384c", borderRadius: 10, backgroundColor: "#101927" },
  currencySelectorText: { color: "#dce4ec", fontFamily: fonts.semibold, fontSize: 10 },
  inlineError: { marginTop: 5, color: "#f1a4a8", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  portfolioLink: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start" },
  portfolioLinkText: { color: colors.auric400, fontFamily: fonts.semibold, fontSize: 11 },
  quickActions: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 6, paddingVertical: 2 },
  quickAction: { flex: 1, alignItems: "center", gap: 7 },
  quickActionIcon: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#2b3b50",
    borderRadius: 16,
    backgroundColor: "#121d2b",
  },
  quickActionIconPrimary: { borderColor: colors.auric400, backgroundColor: colors.auric400 },
  quickActionLabel: { color: "#c5cfda", fontFamily: fonts.medium, fontSize: 10 },
  sectionHeading: { minHeight: 24, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 2 },
  sectionTitle: { color: "#edf1f6", fontFamily: fonts.semibold, fontSize: 14 },
  sectionAction: { color: colors.auric400, fontFamily: fonts.medium, fontSize: 10 },
  accountTabs: {
    flexDirection: "row",
    gap: 7,
    padding: 4,
    borderWidth: 1,
    borderColor: "#26364b",
    borderRadius: 13,
    backgroundColor: "#0d1624",
  },
  accountTab: { minHeight: 34, flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  accountTabSelected: { backgroundColor: "#202d40" },
  accountTabText: { color: "#8996a8", fontFamily: fonts.medium, fontSize: 10 },
  accountTabTextSelected: { color: colors.auric300, fontFamily: fonts.semibold },
  accountBalancesCard: {
    gap: 10,
    padding: 13,
    borderWidth: 1,
    borderColor: "#26364b",
    borderRadius: 14,
    backgroundColor: "#101927",
  },
  accountTitle: { color: "#e5ebf1", fontFamily: fonts.semibold, fontSize: 11 },
  accountSubtitle: { color: "#8290a2", fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  accountPanelMeta: { color: "#8491a2", fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  accountBalanceRow: {
    minHeight: 49,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#273448",
  },
  accountAssetMark: { width: 32, height: 32, alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: 16 },
  accountAssetMarkText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 12 },
  accountAssetFlag: { fontSize: 18, lineHeight: 22 },
  accountAssetLogo: { width: 21, height: 21 },
  accountBalanceCopy: { minWidth: 0, flex: 1, gap: 3 },
  accountBalanceValue: { color: "#e5ebf2", fontFamily: fonts.semibold, fontSize: 10, fontVariant: ["tabular-nums"] },
  accountEmptyTitle: { color: "#e5ebf1", fontFamily: fonts.semibold, fontSize: 11 },
  accountExploreButton: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 3 },
  accountExploreText: { color: colors.auric400, fontFamily: fonts.semibold, fontSize: 10 },
  providersCard: { gap: 12, padding: 14, borderWidth: 1, borderColor: "#26364b", borderRadius: 15, backgroundColor: "#101927" },
  providersTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  providersTitle: { flex: 1, color: "#dce4ec", fontFamily: fonts.semibold, fontSize: 11 },
  inlineSpinner: { alignSelf: "flex-start", marginVertical: 2 },
  providerList: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  providerPill: { gap: 2, paddingHorizontal: 9, paddingVertical: 7, borderWidth: 1, borderColor: "#2b3a4d", borderRadius: 10, backgroundColor: "#131f30" },
  providerName: { color: "#c9d2dc", fontFamily: fonts.medium, fontSize: 9 },
  providerStatus: { color: "#8ba994", fontFamily: fonts.body, fontSize: 8 },
  providerCurrencies: { color: "#7f8ea2", fontFamily: fonts.body, fontSize: 8 },
  providerStatusDisabled: { color: "#9b8490" },
  mutedBody: { color: "#8491a2", fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  featuredProducts: { flexDirection: "row", gap: 10 },
  cardProduct: { minWidth: 0, flex: 1, overflow: "hidden", borderWidth: 1, borderColor: "#29384c", borderRadius: 15, backgroundColor: "#101927" },
  cardProductVisual: { height: 118, justifyContent: "space-between", padding: 12, backgroundColor: "#1a2a3e" },
  cardProductTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardBrand: { color: "#edf1f6", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.1 },
  cardChip: { width: 26, height: 19, justifyContent: "center", gap: 2, paddingHorizontal: 5, borderWidth: 1, borderColor: "rgba(210,222,235,0.42)", borderRadius: 5, backgroundColor: "rgba(207,219,232,0.12)" },
  cardChipLine: { height: 1, backgroundColor: "rgba(219,228,237,0.55)" },
  cardChipLineShort: { width: 9, height: 1, backgroundColor: "rgba(219,228,237,0.4)" },
  cardProductBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardProductType: { color: "#c5d0dc", fontFamily: fonts.medium, fontSize: 7, letterSpacing: 0.6 },
  featuredProductCopy: { gap: 5, padding: 11 },
  aiProduct: { minWidth: 0, flex: 1, justifyContent: "space-between", padding: 12, borderWidth: 1, borderColor: "#29384c", borderRadius: 15, backgroundColor: "#101927" },
  aiProductVisual: { minHeight: 118, justifyContent: "center", gap: 7 },
  aiProductOrb: { width: 38, height: 38, alignItems: "center", justifyContent: "center", marginBottom: 2, borderWidth: 1, borderColor: "#34465d", borderRadius: 13, backgroundColor: "#1b2a3e" },
  aiProductEyebrow: { color: "#8faed0", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1.1 },
  aiProductTitle: { color: "#edf1f6", fontFamily: fonts.semibold, fontSize: 12 },
  aiProductBody: { color: "#8996a8", fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  aiProductFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 5, paddingTop: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#29384c" },
  aiComingSoon: { color: "#8996a8", fontFamily: fonts.medium, fontSize: 8 },
  featuredProductAction: { color: colors.auric400, fontFamily: fonts.semibold, fontSize: 9 },
  featureEyebrow: { color: colors.auric400, fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1.1 },
  featureTitle: { color: "#e8edf3", fontFamily: fonts.semibold, fontSize: 12 },
  featureBody: { color: "#8996a8", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  servicesGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  serviceTile: {
    minWidth: "47%",
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    padding: 11,
    borderWidth: 1,
    borderColor: "#26364b",
    borderRadius: 13,
    backgroundColor: "#111b2a",
  },
  serviceTileDisabled: { opacity: 0.62 },
  serviceIcon: { width: 33, height: 33, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "#1a293b" },
  serviceCopy: { minWidth: 0, flex: 1, gap: 3 },
  serviceTitle: { color: "#d9e1eb", fontFamily: fonts.semibold, fontSize: 10 },
  serviceStatus: { color: "#8996a8", fontFamily: fonts.body, fontSize: 8 },
  listCard: { gap: 1, paddingHorizontal: 12, borderWidth: 1, borderColor: "#26364b", borderRadius: 15, backgroundColor: "#101927" },
  listLoading: { marginVertical: 20 },
  transactionRow: { minHeight: 59, flexDirection: "row", alignItems: "center", gap: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#273448" },
  transactionIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "rgba(234,185,95,0.08)" },
  transactionCopy: { minWidth: 0, flex: 1, gap: 4 },
  transactionTitle: { color: "#dbe3ec", fontFamily: fonts.medium, fontSize: 10 },
  transactionMeta: { color: "#8491a3", fontFamily: fonts.body, fontSize: 8 },
  transactionAmountBlock: { maxWidth: "42%", alignItems: "flex-end", gap: 4 },
  transactionAmount: { color: "#e5ebf2", fontFamily: fonts.semibold, fontSize: 9, fontVariant: ["tabular-nums"] },
  transactionStatus: { color: "#8491a3", fontFamily: fonts.body, fontSize: 8, textTransform: "capitalize" },
  offerCard: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1, borderColor: "#26364b", borderRadius: 14, backgroundColor: "#111b2a" },
  offerIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "rgba(234,185,95,0.08)" },
  offerCopy: { minWidth: 0, flex: 1, gap: 3 },
  offerBadge: { color: colors.auric400, fontFamily: fonts.semibold, fontSize: 8, textTransform: "uppercase" },
  offerTitle: { color: "#dce4ed", fontFamily: fonts.semibold, fontSize: 10 },
  offerSubtitle: { color: "#8794a5", fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  tabContent: { gap: 15 },
  featureLanding: { minHeight: 330, justifyContent: "center", alignItems: "flex-start", padding: 22, borderWidth: 1, borderColor: "#2b394d", borderRadius: 20, backgroundColor: "#111b2a" },
  featureLandingIcon: { width: 54, height: 54, alignItems: "center", justifyContent: "center", marginBottom: 20, borderWidth: 1, borderColor: "rgba(234,185,95,0.24)", borderRadius: 17, backgroundColor: "rgba(234,185,95,0.08)" },
  featureLandingTitle: { marginTop: 8, color: "#f1f3f7", fontFamily: fonts.display, fontSize: 22, lineHeight: 29 },
  featureLandingBody: { marginTop: 9, color: "#9aa7b8", fontFamily: fonts.body, fontSize: 12, lineHeight: 19 },
  primaryButton: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 22, paddingHorizontal: 15, borderRadius: 12, backgroundColor: colors.auric400 },
  primaryButtonText: { color: colors.cosmic950, fontFamily: fonts.semibold, fontSize: 11 },
  earnStatusCard: { gap: 10, padding: 15, borderWidth: 1, borderColor: "#26364b", borderRadius: 15, backgroundColor: "#101927" },
  earnStatusTitle: { color: "#e3e9f0", fontFamily: fonts.semibold, fontSize: 12 },
  earnSpinner: { alignSelf: "flex-start" },
  bottomNav: {
    position: "absolute",
    right: 0,
    bottom: 0,
    left: 0,
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#243247",
    backgroundColor: "rgba(10,16,26,0.97)",
  },
  bottomNavItem: { minWidth: 64, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 4 },
  bottomNavLabel: { color: "#8290a1", fontFamily: fonts.medium, fontSize: 9 },
  bottomNavLabelSelected: { color: colors.auric400, fontFamily: fonts.semibold },
  currencyModalRoot: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(3,8,15,0.68)" },
  currencySheet: { width: "100%", maxWidth: 760, alignSelf: "center", gap: 4, paddingHorizontal: 20, paddingTop: 12, borderTopWidth: 1, borderColor: "#2b3a4d", borderTopLeftRadius: 20, borderTopRightRadius: 20, backgroundColor: "#101927" },
  currencySheetHandle: { width: 34, height: 4, alignSelf: "center", marginBottom: 8, borderRadius: 2, backgroundColor: "#46566a" },
  currencySheetHeading: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 8 },
  currencySheetTitle: { color: "#edf1f6", fontFamily: fonts.semibold, fontSize: 14 },
  currencySheetSubtitle: { marginTop: 4, color: "#8290a2", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  currencyOption: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, borderRadius: 9 },
  currencyOptionSelected: { backgroundColor: "#202d40" },
  currencyOptionText: { color: "#b3bfcd", fontFamily: fonts.medium, fontSize: 11 },
  currencyOptionTextSelected: { color: colors.auric300, fontFamily: fonts.semibold },
});
