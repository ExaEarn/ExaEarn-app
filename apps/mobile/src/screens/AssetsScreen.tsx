import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { useSecurityPreferences } from "../context/SecurityPreferencesContext";
import { getAssetMetadata } from "@exaearn/config";
import { fonts } from "../theme/colors";

type Props = {
  fontsReady: boolean;
  onBack: () => void;
  onOpenTransactions: () => void;
  onOpenTrade: () => void;
  onOpenSend: (asset?: string) => void;
  onOpenWithdraw: () => void;
  onOpenDeposit: () => void;
  initialAsset?: string | null;
  initialAccount?: "funding" | "unified_trading";
};

type RecordValue = Record<string, unknown>;
type AssetCategory = "overview" | "spot" | "funding" | "earn";
type AssetRow = {
  code: string;
  name: string;
  type: string;
  logoUrl: string;
  color: string;
  decimals: number;
  total: number;
  available: number;
  locked: number;
  totalValue: number;
  availableValue: number;
  lockedValue: number;
  balanceNote?: string;
};
type AccountAsset = {
  asset: string;
  available: string;
  locked: string;
  total: string;
  transferable: string;
  inUse: string;
  futuresAvailable: string;
  futuresMargin: string;
  spotAvailable: string;
  spotLocked: string;
};
type AccountRow = {
  key: string;
  label: string;
  description: string;
  assets: AccountAsset[];
  assetCount: number;
};
type Portfolio = {
  total_value?: unknown;
  currency?: string;
  day_pnl?: unknown;
  day_pnl_percent?: unknown;
  pnl_24h?: unknown;
  pnl_24h_percent?: unknown;
  breakdown: RecordValue[];
};

const currencies = ["USD", "USDT", "NGN", "EUR", "GBP", "BTC"] as const;
const categories: { key: AssetCategory; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "spot", label: "Spot" },
  { key: "funding", label: "Funding" },
  { key: "earn", label: "Earn" },
];
const accountDefaults = [
  { key: "funding", label: "Funding Account", description: "Deposits, withdrawals and receive flows." },
  { key: "unified_trading", label: "Unified Trading Account", description: "Shared collateral for Spot and Futures." },
];

function asRecord(value: unknown): RecordValue | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as RecordValue
    : null;
}

function responseData(value: unknown) {
  return asRecord(asRecord(value)?.data);
}

function numericValue(value: unknown) {
  if (value === null || value === undefined || value === "") return Number.NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function numericOrZero(value: unknown) {
  const parsed = numericValue(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function textValue(value: unknown, fallback = "0") {
  return value === null || value === undefined || value === "" ? fallback : String(value);
}

function formatAmount(value: unknown, decimals = 8) {
  if (value === null || value === undefined || value === "") return "--";
  const raw = String(value).trim();
  const match = raw.match(/^(-?)(\d+)(?:\.(\d+))?$/);
  if (!match) {
    const parsed = numericValue(value);
    if (!Number.isFinite(parsed)) return "--";
    return parsed.toLocaleString(undefined, { maximumFractionDigits: Math.max(0, Math.min(20, decimals)) });
  }
  const places = Math.max(0, Math.min(30, Number.isInteger(decimals) ? decimals : 8));
  const whole = match[2].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = (match[3] || "").slice(0, places).replace(/0+$/, "");
  return `${match[1]}${whole}${fraction ? `.${fraction}` : ""}`;
}

function formatDisplayValue(value: unknown, currency: string, hidden: boolean) {
  if (hidden) return "••••••";
  const amount = numericValue(value);
  if (!Number.isFinite(amount)) return "--";
  if (currency === "BTC" || currency === "USDT") {
    return `${formatAmount(value, currency === "BTC" ? 8 : 2)} ${currency}`;
  }
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${formatAmount(value, 2)} ${currency}`;
  }
}

function mergeBalances(balances: RecordValue[], portfolio: Portfolio | null): AssetRow[] {
  const breakdown = new Map(
    portfolio?.breakdown.map((row) => [String(row.asset || "").toUpperCase(), row]) || [],
  );
  return balances.map((balance) => {
    const metadata = getAssetMetadata(balance);
    const total = numericValue(balance.total);
    const available = numericValue(balance.balance);
    const locked = numericValue(balance.locked);
    const portfolioRow = breakdown.get(metadata.code);
    const totalValue = numericValue(portfolioRow?.value ?? portfolioRow?.value_usdt);
    const unitValue = Number.isFinite(totalValue) && total > 0 ? totalValue / total : Number.NaN;
    return {
      code: metadata.code,
      name: metadata.name,
      type: String(balance.type || "crypto"),
      logoUrl: metadata.logoUrl,
      color: metadata.color,
      decimals: metadata.decimals,
      total,
      available,
      locked,
      totalValue,
      availableValue: Number.isFinite(unitValue) ? unitValue * available : Number.NaN,
      lockedValue: Number.isFinite(unitValue) ? unitValue * locked : Number.NaN,
    };
  });
}

function buildAccounts(accountData: RecordValue, mergedAssets: AssetRow[]): AccountRow[] {
  const accountSource = accountData.accounts;
  const assetRows = Array.isArray(accountData.assets) ? accountData.assets.map(asRecord).filter((row): row is RecordValue => row !== null) : [];
  const entries: RecordValue[] = Array.isArray(accountSource)
    ? accountSource.map((value) => asRecord(value) || {})
    : asRecord(accountSource)
      ? Object.entries(asRecord(accountSource)!).map(([key, value]) => ({ key, ...(asRecord(value) || {}) }))
      : accountDefaults.map((entry) => ({ ...entry }));
  const unitValues = new Map(
    mergedAssets.map((asset) => [asset.code, asset.total > 0 && Number.isFinite(asset.totalValue) ? asset.totalValue / asset.total : Number.NaN]),
  );

  return entries.map((entry) => {
    const key = String(entry.key || "").toLowerCase();
    const assets: AccountAsset[] = assetRows.flatMap((assetRow) => {
      const bucket = asRecord(assetRow[key]);
      if (!bucket) return [];
      const asset = String(assetRow.asset || "").toUpperCase();
      return [{
        asset,
        available: textValue(bucket.available),
        locked: textValue(bucket.locked),
        total: textValue(bucket.total),
        transferable: textValue(bucket.transferable ?? bucket.available),
        inUse: textValue(bucket.in_use ?? bucket.locked),
        futuresAvailable: textValue(bucket.futures_available),
        futuresMargin: textValue(bucket.futures_margin),
        spotAvailable: textValue(bucket.spot_available ?? bucket.available),
        spotLocked: textValue(bucket.spot_locked ?? bucket.locked),
      }];
    });
    const defaultAccount = accountDefaults.find((item) => item.key === key);
    return {
      key,
      label: String(entry.label || defaultAccount?.label || "Account"),
      description: String(entry.description || defaultAccount?.description || ""),
      assets,
      assetCount: assets.filter((asset) => numericOrZero(asset.total) > 0).length,
    };
  });
}

function assetFromAccount(entry: AccountAsset, base: AssetRow | undefined, category: "spot" | "funding"): AssetRow {
  const metadata = getAssetMetadata({ currency: entry.asset, decimals: base?.decimals, type: base?.type });
  const available = numericValue(category === "spot" ? entry.spotAvailable : entry.available);
  const locked = numericValue(category === "spot" ? entry.spotLocked : entry.locked);
  const total = category === "spot" ? available + locked : numericValue(entry.total);
  const unitValue = base && base.total > 0 && Number.isFinite(base.totalValue) ? base.totalValue / base.total : Number.NaN;
  return {
    code: entry.asset,
    name: base?.name || metadata.name,
    type: base?.type || "crypto",
    logoUrl: base?.logoUrl || metadata.logoUrl,
    color: base?.color || metadata.color,
    decimals: metadata.decimals,
    total,
    available,
    locked,
    totalValue: Number.isFinite(unitValue) ? unitValue * total : Number.NaN,
    availableValue: Number.isFinite(unitValue) ? unitValue * available : Number.NaN,
    lockedValue: Number.isFinite(unitValue) ? unitValue * locked : Number.NaN,
  };
}

function buildOverviewAssets(accounts: AccountRow[], mergedAssets: AssetRow[]): AssetRow[] {
  const balances = new Map<string, { available: number; locked: number }>();
  for (const account of accounts.filter((item) => item.key === "funding" || item.key === "unified_trading")) {
    for (const entry of account.assets) {
      const current = balances.get(entry.asset) || { available: 0, locked: 0 };
      current.available += numericValue(entry.available);
      current.locked += numericValue(entry.locked);
      balances.set(entry.asset, current);
    }
  }
  return Array.from(balances.entries()).map(([code, value]) => {
    const base = mergedAssets.find((asset) => asset.code === code);
    const metadata = getAssetMetadata({ currency: code, decimals: base?.decimals, type: base?.type });
    const available = value.available;
    const locked = value.locked;
    const total = available + locked;
    const unitValue = base && base.total > 0 && Number.isFinite(base.totalValue) ? base.totalValue / base.total : Number.NaN;
    return {
      code,
      name: base?.name || metadata.name,
      type: base?.type || "crypto",
      logoUrl: base?.logoUrl || metadata.logoUrl,
      color: base?.color || metadata.color,
      decimals: metadata.decimals,
      total,
      available,
      locked,
      totalValue: Number.isFinite(unitValue) ? unitValue * total : Number.NaN,
      availableValue: Number.isFinite(unitValue) ? unitValue * available : Number.NaN,
      lockedValue: Number.isFinite(unitValue) ? unitValue * locked : Number.NaN,
    };
  });
}

function sumValuedAssets(assets: AssetRow[], field: "availableValue" | "lockedValue") {
  if (assets.some((asset) => !Number.isFinite(asset.total) || (asset.total > 0 && !Number.isFinite(asset[field])))) return null;
  return assets.reduce((sum, asset) => sum + (Number.isFinite(asset[field]) ? asset[field] : 0), 0);
}

function idempotencyKey() {
  return `mobile-wallet-transfer-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function AssetAvatar({ asset }: { asset: AssetRow }) {
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <View style={[styles.assetAvatar, { backgroundColor: asset.color }]}>
      <Text style={styles.assetAvatarText}>{asset.code.slice(0, 2)}</Text>
      {asset.logoUrl && !imageFailed ? (
        <Image source={{ uri: asset.logoUrl }} style={styles.assetAvatarImage} onError={() => setImageFailed(true)} />
      ) : null}
    </View>
  );
}

function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close dialog" />
        <View style={[styles.sheet, { paddingBottom: Math.max(18, insets.bottom + 12) }]}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <AnimatedPressable onPress={onClose} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close dialog">
              <Ionicons name="close" size={19} color="#c6ced8" />
            </AnimatedPressable>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

export default function AssetsScreen({
  fontsReady,
  onBack,
  onOpenTransactions,
  onOpenTrade,
  onOpenSend,
  onOpenWithdraw,
  onOpenDeposit,
  initialAsset,
  initialAccount,
}: Props) {
  const insets = useSafeAreaInsets();
  const { request } = useAuth();
  const { preferences, isSensitiveHidden, updatePreference } = useSecurityPreferences();
  const [displayCurrency, setDisplayCurrency] = useState("NGN");
  const [activeTab, setActiveTab] = useState<AssetCategory>(initialAccount === "funding" ? "funding" : initialAccount === "unified_trading" ? "spot" : "overview");
  const [assetFilter, setAssetFilter] = useState<"all" | "crypto" | "fiat">("all");
  const [sortBy, setSortBy] = useState<"value" | "balance" | "asset">("value");
  const [hideSmallBalances, setHideSmallBalances] = useState(false);
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [balances, setBalances] = useState<RecordValue[]>([]);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [hasAccountData, setHasAccountData] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [selectedAsset, setSelectedAsset] = useState<string | null>(initialAsset ?? null);
  const [currencySheetOpen, setCurrencySheetOpen] = useState(false);
  const [transferSheetOpen, setTransferSheetOpen] = useState(false);
  const [transferPicker, setTransferPicker] = useState<"from" | "to" | "asset" | null>(null);
  const [fromAccount, setFromAccount] = useState("funding");
  const [toAccount, setToAccount] = useState("unified_trading");
  const [transferAsset, setTransferAsset] = useState("USDT");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferSubmitting, setTransferSubmitting] = useState(false);
  const [transferError, setTransferError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [earnPortfolio, setEarnPortfolio] = useState<RecordValue[]>([]);
  const [earnLoading, setEarnLoading] = useState(false);
  const [earnError, setEarnError] = useState("");

  const loadAssets = useCallback(async (mode: "full" | "refresh" = "full") => {
    if (mode === "full") setLoading(true);
    else setRefreshing(true);
    setError("");
    try {
      const [balanceResponse, portfolioResponse, accountResponse] = await Promise.all([
        request<unknown>("/api/wallet/balances", { method: "GET" }),
        request<unknown>(`/api/portfolio?base_currency=${encodeURIComponent(displayCurrency)}`, { method: "GET" }),
        request<unknown>("/api/accounts", { method: "GET" }),
      ]);
      const accountData = responseData(accountResponse);
      const accountSource = accountData?.accounts;
      const validAccounts = Array.isArray(accountSource) || asRecord(accountSource) !== null;
      if (!accountData || !validAccounts || !Array.isArray(accountData.assets)) {
        throw new Error("Wallet account balances are unavailable.");
      }
      const balancePayload = asRecord(balanceResponse);
      const balanceRows = Array.isArray(balancePayload?.data)
        ? balancePayload.data.map(asRecord).filter((row): row is RecordValue => row !== null)
        : [];
      const portfolioData = responseData(portfolioResponse);
      const normalizedPortfolio: Portfolio | null = portfolioData
        ? {
          total_value: portfolioData.total_value,
          currency: typeof portfolioData.currency === "string" ? portfolioData.currency : displayCurrency,
          day_pnl: portfolioData.day_pnl,
          day_pnl_percent: portfolioData.day_pnl_percent,
          pnl_24h: portfolioData.pnl_24h,
          pnl_24h_percent: portfolioData.pnl_24h_percent,
          breakdown: Array.isArray(portfolioData.breakdown)
            ? portfolioData.breakdown.map(asRecord).filter((row): row is RecordValue => row !== null)
            : [],
        }
        : null;
      const merged = mergeBalances(balanceRows, normalizedPortfolio);
      setBalances(balanceRows);
      setPortfolio(normalizedPortfolio);
      setAccounts(buildAccounts(accountData, merged));
      setHasAccountData(true);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load wallet balances.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [displayCurrency, request]);

  useEffect(() => {
    void loadAssets("full");
  }, [loadAssets]);

  const loadEarnPortfolio = useCallback(async () => {
    setEarnLoading(true);
    setEarnError("");
    try {
      const response = await request<unknown>("/api/v1/staking/portfolio", { method: "GET" });
      const payload = asRecord(response);
      const rows = payload?.data ?? response;
      if (!Array.isArray(rows)) throw new Error("Earn balances are unavailable.");
      setEarnPortfolio(rows.map(asRecord).filter((row): row is RecordValue => row !== null));
    } catch (loadError) {
      setEarnError(loadError instanceof Error ? loadError.message : "Unable to load Earn balances.");
    } finally {
      setEarnLoading(false);
    }
  }, [request]);

  useEffect(() => {
    if (activeTab === "earn") void loadEarnPortfolio();
  }, [activeTab, loadEarnPortfolio]);

  const mergedAssets = useMemo(() => mergeBalances(balances, portfolio), [balances, portfolio]);
  const overviewAssets = useMemo(() => buildOverviewAssets(accounts, mergedAssets), [accounts, mergedAssets]);
  const totals = useMemo(() => ({
    available: hasAccountData ? sumValuedAssets(overviewAssets, "availableValue") : null,
    locked: hasAccountData ? sumValuedAssets(overviewAssets, "lockedValue") : null,
  }), [accounts, hasAccountData, overviewAssets]);

  const earnAssets = useMemo(() => earnPortfolio.map((row) => {
    const code = String(row.symbol || "").toUpperCase();
    const base = mergedAssets.find((asset) => asset.code === code);
    const metadata = getAssetMetadata({ currency: row.symbol, decimals: base?.decimals, type: base?.type });
    const total = numericValue(row.active_stake ?? row.principal ?? 0);
    const unitValue = base && base.total > 0 && Number.isFinite(base.totalValue) ? base.totalValue / base.total : Number.NaN;
    return {
      code,
      name: base?.name || metadata.name,
      type: base?.type || "crypto",
      logoUrl: base?.logoUrl || metadata.logoUrl,
      color: base?.color || metadata.color,
      decimals: metadata.decimals,
      total,
      available: total,
      locked: 0,
      totalValue: Number.isFinite(unitValue) ? unitValue * total : Number.NaN,
      availableValue: Number.isFinite(unitValue) ? unitValue * total : Number.NaN,
      lockedValue: 0,
      balanceNote: `Active stake ${formatAmount(row.active_stake ?? row.principal, metadata.decimals)} · Pending stake ${formatAmount(row.pending_stake, metadata.decimals)} · Pending unstake ${formatAmount(row.pending_unstake, metadata.decimals)}`,
    } satisfies AssetRow;
  }), [earnPortfolio, mergedAssets]);

  const categoryAssets = useMemo(() => {
    if (activeTab === "spot" || activeTab === "funding") {
      const account = accounts.find((item) => item.key === (activeTab === "spot" ? "unified_trading" : "funding"));
      return (account?.assets || []).map((entry) => assetFromAccount(entry, mergedAssets.find((asset) => asset.code === entry.asset), activeTab));
    }
    return activeTab === "earn" ? earnAssets : overviewAssets;
  }, [accounts, activeTab, earnAssets, mergedAssets, overviewAssets]);

  const filteredAssets = useMemo(() => {
    let rows = [...categoryAssets];
    if (assetFilter === "crypto") rows = rows.filter((asset) => asset.type !== "fiat");
    if (assetFilter === "fiat") rows = rows.filter((asset) => asset.type === "fiat");
    if (hideSmallBalances) rows = rows.filter((asset) => !Number.isFinite(asset.totalValue) || asset.totalValue >= 1);
    if (search.trim()) {
      const needle = search.trim().toLowerCase();
      rows = rows.filter((asset) => asset.code.toLowerCase().includes(needle) || asset.name.toLowerCase().includes(needle));
    }
    rows.sort((left, right) => {
      if (sortBy === "asset") return left.code.localeCompare(right.code);
      if (sortBy === "balance") return (Number.isFinite(right.total) ? right.total : -1) - (Number.isFinite(left.total) ? left.total : -1);
      return (Number.isFinite(right.totalValue) ? right.totalValue : -1) - (Number.isFinite(left.totalValue) ? left.totalValue : -1);
    });
    return rows;
  }, [assetFilter, categoryAssets, hideSmallBalances, search, sortBy]);

  const selectedAssetRow = useMemo(
    () => filteredAssets.find((asset) => asset.code === selectedAsset)
      || categoryAssets.find((asset) => asset.code === selectedAsset)
      || mergedAssets.find((asset) => asset.code === selectedAsset)
      || null,
    [categoryAssets, filteredAssets, mergedAssets, selectedAsset],
  );
  const transferAccounts = accounts.filter((account) => account.key);
  const sourceAccount = accounts.find((account) => account.key === fromAccount);
  const sourceTransferAsset = sourceAccount?.assets.find((asset) => asset.asset === transferAsset);
  const transferOptions = useMemo(
    () => sourceAccount?.assets.length
      ? sourceAccount.assets.map((asset) => asset.asset)
      : Array.from(new Set(mergedAssets.map((asset) => asset.code))).filter(Boolean).sort(),
    [mergedAssets, sourceAccount],
  );
  const listLoading = activeTab === "earn" ? earnLoading : loading;
  const listError = activeTab === "earn" ? earnError : error;
  const portfolioCurrency = portfolio?.currency || displayCurrency;
  const portfolioValue = formatDisplayValue(portfolio?.total_value, portfolioCurrency, isSensitiveHidden);
  const dayPnl = portfolio?.day_pnl ?? portfolio?.pnl_24h;
  const dayPnlPercent = portfolio?.day_pnl_percent ?? portfolio?.pnl_24h_percent;
  const dayPnlNumber = numericValue(dayPnl);

  useEffect(() => {
    if (transferOptions.length && !transferOptions.includes(transferAsset)) setTransferAsset(transferOptions[0]);
  }, [transferAsset, transferOptions]);

  const togglePrivacy = async () => {
    setError("");
    try {
      await updatePreference("hideBalances", !isSensitiveHidden);
    } catch (preferenceError) {
      setError(preferenceError instanceof Error ? preferenceError.message : "Balance privacy preference could not be saved.");
    }
  };

  const handleTransfer = async () => {
    const amount = numericValue(transferAmount);
    if (!/^\d+(?:\.\d+)?$/.test(transferAmount) || !Number.isFinite(amount) || amount <= 0 || fromAccount === toAccount || !transferAsset) {
      setTransferError("Enter a valid amount and choose different source and destination accounts.");
      return;
    }
    setTransferSubmitting(true);
    setTransferError("");
    try {
      await request("/api/accounts/transfer", {
        method: "POST",
        body: JSON.stringify({
          from_account: fromAccount,
          to_account: toAccount,
          asset: transferAsset,
          amount: transferAmount,
          idempotency_key: idempotencyKey(),
        }),
      });
      setTransferSheetOpen(false);
      setTransferAmount("");
      setActionMessage("Wallet transfer completed. Refresh balances to confirm the updated account totals.");
      await loadAssets("refresh");
    } catch (transferError) {
      setTransferError(transferError instanceof Error ? transferError.message : "Unable to complete wallet transfer.");
    } finally {
      setTransferSubmitting(false);
    }
  };

  const openUnavailableAction = (action: string) => {
    setActionMessage(`${action} is not available in the mobile app yet. Your wallet balance has not been changed.`);
  };

  return (
    <View style={styles.fill}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <AnimatedPressable onPress={onBack} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back to dashboard">
          <Ionicons name="arrow-back" size={20} color="#eef2f6" />
        </AnimatedPressable>
        <Text style={[styles.title, !fontsReady ? styles.systemFont : null]} accessibilityRole="header">Assets</Text>
        <View style={styles.headerActions}>
          <AnimatedPressable onPress={onOpenTransactions} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Transaction history">
            <Ionicons name="receipt-outline" size={19} color="#c3ccd6" />
          </AnimatedPressable>
          <AnimatedPressable onPress={() => void loadAssets("refresh")} disabled={refreshing} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Refresh balances">
            {refreshing ? <ActivityIndicator size="small" color="#c3ccd6" /> : <Ionicons name="refresh-outline" size={19} color="#c3ccd6" />}
          </AnimatedPressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(24, insets.bottom + 18) }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadAssets("refresh")} tintColor="#34d6a0" />}
      >
        {error ? (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <Ionicons name="warning-outline" size={17} color="#f0b5b5" />
            <Text style={styles.errorText}>{error}</Text>
            <AnimatedPressable onPress={() => void loadAssets("refresh")} style={styles.retryButton} accessibilityRole="button">
              <Text style={styles.retryText}>Retry</Text>
            </AnimatedPressable>
          </View>
        ) : null}

        <View style={styles.portfolioTop}>
          <View style={styles.portfolioBalance}>
            <View style={styles.balanceLabelRow}>
              <Text style={styles.mutedText}>Total estimated balance</Text>
              <AnimatedPressable onPress={() => void togglePrivacy()} style={styles.inlineIcon} accessibilityRole="button" accessibilityLabel={isSensitiveHidden ? "Show balances" : "Hide balances"}>
                <Ionicons name={isSensitiveHidden ? "eye-off-outline" : "eye-outline"} size={17} color="#a8b4c0" />
              </AnimatedPressable>
            </View>
            {loading ? <View style={styles.balanceSkeleton} /> : <Text style={styles.totalValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{portfolioValue}</Text>}
          </View>
          <AnimatedPressable onPress={() => setCurrencySheetOpen(true)} style={styles.currencyButton} accessibilityRole="button" accessibilityLabel={`Change display currency, currently ${portfolioCurrency}`}>
            <Text style={styles.currencyText}>{portfolioCurrency}</Text>
            <Ionicons name="chevron-down" size={14} color="#c2ccd6" />
          </AnimatedPressable>
        </View>
        <View style={styles.pnlRow}>
          <Text style={styles.mutedText}>Today's P&amp;L</Text>
          <Text style={[styles.pnlValue, Number.isFinite(dayPnlNumber) ? (dayPnlNumber < 0 ? styles.pnlNegative : styles.pnlPositive) : null]}>
            {isSensitiveHidden ? "••••••" : formatDisplayValue(dayPnl, portfolioCurrency, false)}
          </Text>
          {!isSensitiveHidden && dayPnlPercent !== null && dayPnlPercent !== undefined && Number.isFinite(numericValue(dayPnlPercent)) ? (
            <Text style={[styles.pnlPercent, numericValue(dayPnlPercent) < 0 ? styles.pnlNegative : styles.pnlPositive]}>
              {numericValue(dayPnlPercent) > 0 ? "+" : ""}{numericValue(dayPnlPercent).toFixed(2)}%
            </Text>
          ) : null}
        </View>

        <View style={styles.actionsRow}>
          <WalletAction icon="add-circle-outline" label="Add Funds" primary onPress={onOpenDeposit} />
          <WalletAction icon="send-outline" label="Send" onPress={() => onOpenSend()} />
          <WalletAction icon="swap-horizontal-outline" label="Swap" onPress={onOpenTrade} />
          <WalletAction icon="arrow-up-circle-outline" label="Withdraw" onPress={onOpenWithdraw} />
        </View>

        <View style={styles.summaryCard}>
          <SummaryValue label="Available balance" value={loading ? "..." : formatDisplayValue(totals.available, portfolioCurrency, isSensitiveHidden)} />
          <View style={styles.summaryDivider} />
          <SummaryValue label="In use" value={loading ? "..." : formatDisplayValue(totals.locked, portfolioCurrency, isSensitiveHidden)} />
        </View>

        <View style={styles.tabs} accessibilityRole="tablist">
          {categories.map((category) => (
            <AnimatedPressable
              key={category.key}
              onPress={() => setActiveTab(category.key)}
              style={[styles.tab, activeTab === category.key ? styles.activeTab : null]}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === category.key }}
            >
              <Text style={[styles.tabText, activeTab === category.key ? styles.activeTabText : null]}>{category.label}</Text>
            </AnimatedPressable>
          ))}
        </View>

        <View style={styles.listHeading}>
          <Text style={styles.listTitle}>My assets{refreshing ? " · Refreshing" : ""}</Text>
          <View style={styles.listTools}>
            <AnimatedPressable
              onPress={() => { setSearchOpen((value) => !value); setSearch(""); }}
              style={[styles.iconButton, searchOpen ? styles.selectedIconButton : null]}
              accessibilityRole="button"
              accessibilityLabel={searchOpen ? "Close asset search" : "Search assets"}
            >
              <Ionicons name="search-outline" size={18} color="#aeb9c6" />
            </AnimatedPressable>
            <AnimatedPressable
              onPress={() => setFiltersVisible((value) => !value)}
              style={[styles.iconButton, filtersVisible ? styles.selectedIconButton : null]}
              accessibilityRole="button"
              accessibilityLabel="Filter and sort assets"
              accessibilityState={{ expanded: filtersVisible }}
            >
              <Ionicons name="options-outline" size={18} color="#aeb9c6" />
            </AnimatedPressable>
          </View>
        </View>

        {searchOpen ? (
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={16} color="#8996a5" />
            <TextInput value={search} onChangeText={setSearch} placeholder="Search assets" placeholderTextColor="#718091" style={styles.searchInput} autoFocus />
            <AnimatedPressable onPress={() => setSearch("")} style={styles.clearSearch} accessibilityRole="button" accessibilityLabel="Clear asset search">
              <Ionicons name="close-circle" size={17} color="#8996a5" />
            </AnimatedPressable>
          </View>
        ) : null}

        <AnimatedPressable
          onPress={() => setHideSmallBalances((value) => !value)}
          style={styles.hideSmallRow}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: hideSmallBalances }}
        >
          <View style={[styles.checkbox, hideSmallBalances ? styles.checkboxSelected : null]}>
            {hideSmallBalances ? <Ionicons name="checkmark" size={12} color="#0b1510" /> : null}
          </View>
          <Text style={styles.filterText}>Hide small balances</Text>
          <Text style={styles.smallBalanceHint}>Under 1 {portfolioCurrency}</Text>
        </AnimatedPressable>

        {filtersVisible ? (
          <View style={styles.filterPanel}>
            <View style={styles.filterChips}>
              {(["all", "crypto", "fiat"] as const).map((filter) => (
                <AnimatedPressable key={filter} onPress={() => setAssetFilter(filter)} style={[styles.filterChip, assetFilter === filter ? styles.filterChipSelected : null]}>
                  <Text style={[styles.filterChipText, assetFilter === filter ? styles.filterChipTextSelected : null]}>
                    {filter === "all" ? "All assets" : filter === "crypto" ? "Crypto" : "Fiat"}
                  </Text>
                </AnimatedPressable>
              ))}
            </View>
            <View style={styles.sortRow}>
              <Text style={styles.filterText}>Sort</Text>
              {(["value", "balance", "asset"] as const).map((sort) => (
                <AnimatedPressable key={sort} onPress={() => setSortBy(sort)} style={[styles.sortChip, sortBy === sort ? styles.sortChipSelected : null]}>
                  <Text style={[styles.sortChipText, sortBy === sort ? styles.sortChipTextSelected : null]}>
                    {sort === "value" ? "Value" : sort === "balance" ? "Balance" : "Asset"}
                  </Text>
                </AnimatedPressable>
              ))}
            </View>
          </View>
        ) : null}

        {listError ? (
          <View style={styles.listError}>
            <Ionicons name="warning-outline" size={20} color="#e5b968" />
            <Text style={styles.listErrorText}>{listError}</Text>
            <AnimatedPressable onPress={() => activeTab === "earn" ? void loadEarnPortfolio() : void loadAssets("refresh")} style={styles.retryButton}>
              <Text style={styles.retryText}>Retry</Text>
            </AnimatedPressable>
          </View>
        ) : listLoading ? (
          <View style={styles.loadingList}>
            {[0, 1, 2, 3].map((item) => <View key={item} style={styles.loadingRow} />)}
          </View>
        ) : filteredAssets.length ? (
          <View style={styles.assetList}>
            {filteredAssets.map((asset) => (
              <AnimatedPressable key={`${activeTab}-${asset.code}`} onPress={() => setSelectedAsset(asset.code)} style={styles.assetRow} accessibilityRole="button" accessibilityLabel={`View ${asset.name} wallet details`}>
                <View style={styles.assetIdentity}>
                  <AssetAvatar asset={asset} />
                  <View style={styles.assetName}>
                    <Text style={styles.assetCode}>{asset.code}</Text>
                    <Text style={styles.assetMuted} numberOfLines={1}>{asset.name}</Text>
                  </View>
                </View>
                <View style={styles.assetValues}>
                  <Text style={styles.assetTotal} numberOfLines={1}>
                    {isSensitiveHidden ? `•••• ${asset.code}` : `${formatAmount(asset.total, asset.decimals)} ${asset.code}`}
                  </Text>
                  <Text style={styles.assetMuted} numberOfLines={1}>
                    {isSensitiveHidden ? "••••••" : asset.balanceNote || `${activeTab === "earn" ? "Active stake" : "Available"} ${formatAmount(asset.available, asset.decimals)} ${asset.code}`}
                  </Text>
                  <Text style={styles.assetValue} numberOfLines={1}>{formatDisplayValue(asset.totalValue, portfolioCurrency, isSensitiveHidden)}</Text>
                </View>
              </AnimatedPressable>
            ))}
          </View>
        ) : (
          <View style={styles.emptyState}>
            <Ionicons name="alert-circle-outline" size={30} color="#637184" />
            <Text style={styles.emptyTitle}>No assets found</Text>
            <Text style={styles.emptyText}>Try another filter or check your wallet balances again.</Text>
          </View>
        )}
      </ScrollView>

      <Sheet visible={currencySheetOpen} title="Display currency" onClose={() => setCurrencySheetOpen(false)}>
        <View style={styles.sheetOptions}>
          {currencies.map((currency) => (
            <AnimatedPressable key={currency} onPress={() => { setDisplayCurrency(currency); setCurrencySheetOpen(false); }} style={[styles.currencyOption, displayCurrency === currency ? styles.currencyOptionSelected : null]}>
              <Text style={[styles.currencyOptionText, displayCurrency === currency ? styles.filterChipTextSelected : null]}>{currency}</Text>
              {displayCurrency === currency ? <Ionicons name="checkmark" size={17} color="#65e0b4" /> : null}
            </AnimatedPressable>
          ))}
        </View>
      </Sheet>

      <Sheet visible={Boolean(selectedAssetRow)} title={selectedAssetRow?.code || "Asset"} onClose={() => setSelectedAsset(null)}>
        {selectedAssetRow ? (
          <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailContent}>
            <View style={styles.detailIdentity}>
              <AssetAvatar asset={selectedAssetRow} />
              <View>
                <Text style={styles.detailName}>{selectedAssetRow.name}</Text>
                <Text style={styles.assetMuted}>{selectedAssetRow.code}</Text>
              </View>
            </View>
            <View style={styles.detailRows}>
              <DetailRow label="Total" value={isSensitiveHidden ? `•••• ${selectedAssetRow.code}` : `${formatAmount(selectedAssetRow.total, selectedAssetRow.decimals)} ${selectedAssetRow.code}`} />
              <DetailRow label="Available" value={isSensitiveHidden ? `•••• ${selectedAssetRow.code}` : `${formatAmount(selectedAssetRow.available, selectedAssetRow.decimals)} ${selectedAssetRow.code}`} />
              <DetailRow label="In use" value={isSensitiveHidden ? `•••• ${selectedAssetRow.code}` : `${formatAmount(selectedAssetRow.locked, selectedAssetRow.decimals)} ${selectedAssetRow.code}`} />
              <DetailRow label="Value" value={formatDisplayValue(selectedAssetRow.totalValue, portfolioCurrency, isSensitiveHidden)} />
            </View>
            <View style={styles.detailActions}>
              <DetailAction label="Add Funds" onPress={() => { setSelectedAsset(null); onOpenDeposit(); }} />
              <DetailAction label="Send" onPress={() => { const asset = selectedAssetRow.code; setSelectedAsset(null); onOpenSend(asset); }} />
              <DetailAction label="Withdraw" onPress={() => { setSelectedAsset(null); onOpenWithdraw(); }} />
              <DetailAction label="Convert" onPress={() => { setSelectedAsset(null); onOpenTrade(); }} />
              <DetailAction label="Transfer" onPress={() => { setSelectedAsset(null); setTransferAsset(selectedAssetRow.code); setTransferError(""); setTransferPicker(null); setTransferSheetOpen(true); }} />
              <DetailAction label="Trade" onPress={() => { setSelectedAsset(null); onOpenTrade(); }} />
            </View>
          </ScrollView>
        ) : null}
      </Sheet>

      <Sheet visible={transferSheetOpen} title="Transfer between accounts" onClose={() => { setTransferSheetOpen(false); setTransferPicker(null); setTransferError(""); }}>
        <ScrollView style={styles.detailScroll} contentContainerStyle={styles.transferContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.sheetDescription}>Move funds between your Funding and Unified Trading accounts.</Text>
          <Text style={styles.formLabel}>From account</Text>
          <AnimatedPressable
            onPress={() => setTransferPicker((current) => current === "from" ? null : "from")}
            style={styles.transferSelect}
            accessibilityRole="button"
            accessibilityState={{ expanded: transferPicker === "from" }}
          >
            <Text style={styles.transferSelectText}>{sourceAccount?.label || "Select account"}</Text>
            <Ionicons name={transferPicker === "from" ? "chevron-up" : "chevron-down"} size={16} color="#aeb9c6" />
          </AnimatedPressable>
          {transferPicker === "from" ? (
            <View style={styles.transferOptions}>
              {transferAccounts.map((account) => (
                <AnimatedPressable
                  key={`from-${account.key}`}
                  onPress={() => {
                    if (account.key === toAccount) return;
                    setFromAccount(account.key);
                    const nextAsset = account.assets[0]?.asset;
                    if (nextAsset) setTransferAsset(nextAsset);
                    setTransferPicker(null);
                  }}
                  disabled={account.key === toAccount}
                  style={[styles.transferOption, fromAccount === account.key ? styles.transferOptionSelected : null, account.key === toAccount ? styles.transferOptionDisabled : null]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: fromAccount === account.key, disabled: account.key === toAccount }}
                >
                  <Text style={[styles.transferOptionText, fromAccount === account.key ? styles.transferOptionTextSelected : null]}>{account.label}</Text>
                  {fromAccount === account.key ? <Ionicons name="checkmark" size={16} color="#65e0b4" /> : null}
                </AnimatedPressable>
              ))}
            </View>
          ) : null}
          <AnimatedPressable onPress={() => { setFromAccount(toAccount); setToAccount(fromAccount); setTransferPicker(null); }} style={styles.directionButton} accessibilityRole="button" accessibilityLabel="Swap transfer direction">
            <Ionicons name="swap-vertical-outline" size={18} color="#65e0b4" />
          </AnimatedPressable>
          <Text style={styles.formLabel}>To account</Text>
          <AnimatedPressable
            onPress={() => setTransferPicker((current) => current === "to" ? null : "to")}
            style={styles.transferSelect}
            accessibilityRole="button"
            accessibilityState={{ expanded: transferPicker === "to" }}
          >
            <Text style={styles.transferSelectText}>{accounts.find((account) => account.key === toAccount)?.label || "Select account"}</Text>
            <Ionicons name={transferPicker === "to" ? "chevron-up" : "chevron-down"} size={16} color="#aeb9c6" />
          </AnimatedPressable>
          {transferPicker === "to" ? (
            <View style={styles.transferOptions}>
              {transferAccounts.map((account) => (
                <AnimatedPressable
                  key={`to-${account.key}`}
                  onPress={() => {
                    if (account.key === fromAccount) return;
                    setToAccount(account.key);
                    setTransferPicker(null);
                  }}
                  disabled={account.key === fromAccount}
                  style={[styles.transferOption, toAccount === account.key ? styles.transferOptionSelected : null, account.key === fromAccount ? styles.transferOptionDisabled : null]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: toAccount === account.key, disabled: account.key === fromAccount }}
                >
                  <Text style={[styles.transferOptionText, toAccount === account.key ? styles.transferOptionTextSelected : null]}>{account.label}</Text>
                  {toAccount === account.key ? <Ionicons name="checkmark" size={16} color="#65e0b4" /> : null}
                </AnimatedPressable>
              ))}
            </View>
          ) : null}
          <Text style={styles.formLabel}>Asset</Text>
          <AnimatedPressable
            onPress={() => setTransferPicker((current) => current === "asset" ? null : "asset")}
            style={styles.transferSelect}
            accessibilityRole="button"
            accessibilityState={{ expanded: transferPicker === "asset" }}
          >
            <Text style={styles.transferSelectText}>{transferAsset || "Select asset"}</Text>
            <Ionicons name={transferPicker === "asset" ? "chevron-up" : "chevron-down"} size={16} color="#aeb9c6" />
          </AnimatedPressable>
          {transferPicker === "asset" ? (
            <View style={styles.transferOptions}>
              {transferOptions.map((asset) => (
                <AnimatedPressable
                  key={asset}
                  onPress={() => { setTransferAsset(asset); setTransferPicker(null); }}
                  style={[styles.transferOption, transferAsset === asset ? styles.transferOptionSelected : null]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: transferAsset === asset }}
                >
                  <Text style={[styles.transferOptionText, transferAsset === asset ? styles.transferOptionTextSelected : null]}>{asset}</Text>
                  {transferAsset === asset ? <Ionicons name="checkmark" size={16} color="#65e0b4" /> : null}
                </AnimatedPressable>
              ))}
            </View>
          ) : null}
          <Text style={styles.formLabel}>Amount</Text>
          <View style={styles.amountInputShell}>
            <TextInput value={transferAmount} onChangeText={setTransferAmount} placeholder="0.00" placeholderTextColor="#718091" keyboardType="decimal-pad" style={styles.amountInput} accessibilityLabel="Transfer amount" />
            <AnimatedPressable onPress={() => setTransferAmount(sourceTransferAsset?.transferable || "0")} style={styles.maxButton} accessibilityRole="button">
              <Text style={styles.maxButtonText}>Max</Text>
            </AnimatedPressable>
            <Text style={styles.transferAssetCode}>{transferAsset}</Text>
          </View>
          <View style={styles.transferBalanceRow}>
            <Text style={styles.transferBalanceText}>{fromAccount === "funding" ? "Available" : "Transferable"}: {isSensitiveHidden ? "••••" : formatAmount(sourceTransferAsset?.transferable, 8)} {transferAsset}</Text>
            <Text style={styles.transferBalanceText}>In use: {isSensitiveHidden ? "••••" : formatAmount(sourceTransferAsset?.inUse, 8)} {transferAsset}</Text>
          </View>
          {transferError ? <Text style={styles.transferError} accessibilityRole="alert">{transferError}</Text> : null}
          <AnimatedPressable
            onPress={() => void handleTransfer()}
            disabled={transferSubmitting || transferAccounts.length < 2 || !transferAmount.trim() || fromAccount === toAccount}
            style={[styles.submitTransfer, (transferSubmitting || transferAccounts.length < 2 || !transferAmount.trim() || fromAccount === toAccount) ? styles.disabledButton : null]}
            accessibilityRole="button"
          >
            {transferSubmitting
              ? <><ActivityIndicator color="#0b1510" /><Text style={styles.submitTransferText}>Transferring...</Text></>
              : <Text style={styles.submitTransferText}>Transfer now</Text>}
          </AnimatedPressable>
        </ScrollView>
      </Sheet>

      <Sheet visible={Boolean(actionMessage)} title="Wallet action" onClose={() => setActionMessage("")}>
        <Text style={styles.actionMessage}>{actionMessage}</Text>
      </Sheet>
    </View>
  );
}

function WalletAction({ icon, label, primary = false, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; primary?: boolean; onPress: () => void }) {
  return (
    <AnimatedPressable onPress={onPress} style={styles.walletAction} accessibilityRole="button">
      <View style={[styles.walletActionIcon, primary ? styles.walletActionIconPrimary : null]}>
        <Ionicons name={icon} size={20} color={primary ? "#65e0b4" : "#c1cbd5"} />
      </View>
      <Text style={styles.walletActionLabel} numberOfLines={1}>{label}</Text>
    </AnimatedPressable>
  );
}

function SummaryValue({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryValue}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryAmount} numberOfLines={1}>{value}</Text>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.mutedText}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function DetailAction({ label, onPress }: { label: string; onPress: () => void }) {
  return <AnimatedPressable onPress={onPress} style={styles.detailAction} accessibilityRole="button"><Text style={styles.detailActionText}>{label}</Text></AnimatedPressable>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#0b111d" },
  header: { minHeight: 62, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 15, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)" },
  iconButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 2 },
  title: { flex: 1, color: "#f2f5f8", fontFamily: fonts.display, fontSize: 18, textAlign: "center" },
  systemFont: { fontFamily: fonts.semibold },
  content: { width: "100%", maxWidth: 880, alignSelf: "center", paddingHorizontal: 16, paddingTop: 16 },
  errorBanner: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10, padding: 11, borderRadius: 11, backgroundColor: "rgba(232,108,116,0.12)" },
  errorText: { flex: 1, color: "#ffd8db", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  retryButton: { minHeight: 34, justifyContent: "center", paddingHorizontal: 9, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.08)" },
  retryText: { color: "#e5d4a9", fontFamily: fonts.semibold, fontSize: 10 },
  portfolioTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  portfolioBalance: { flex: 1, minWidth: 0 },
  balanceLabelRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  mutedText: { color: "#9ba8b7", fontFamily: fonts.body, fontSize: 11 },
  inlineIcon: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  totalValue: { flexShrink: 1, marginTop: 4, color: "#f7f9fb", fontFamily: fonts.semibold, fontSize: 22, lineHeight: 29, letterSpacing: -0.4 },
  balanceSkeleton: { width: 190, height: 31, marginTop: 6, borderRadius: 5, backgroundColor: "#192433" },
  currencyButton: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 11, borderRadius: 9, backgroundColor: "#192433" },
  currencyText: { color: "#e8edf2", fontFamily: fonts.semibold, fontSize: 12 },
  pnlRow: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 9 },
  pnlValue: { fontFamily: fonts.medium, fontSize: 11 },
  pnlPercent: { fontFamily: fonts.medium, fontSize: 10 },
  pnlPositive: { color: "#34d6a0" },
  pnlNegative: { color: "#f08b91" },
  actionsRow: { flexDirection: "row", justifyContent: "space-around", gap: 7, marginTop: 8, marginBottom: 14 },
  walletAction: { flex: 1, minWidth: 0, minHeight: 76, alignItems: "center", gap: 6, paddingTop: 2 },
  walletActionIcon: { width: 46, height: 46, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#192433" },
  walletActionIconPrimary: { backgroundColor: "#12392f" },
  walletActionLabel: { maxWidth: "100%", color: "#b8c2ce", fontFamily: fonts.medium, fontSize: 10 },
  summaryCard: { minHeight: 76, flexDirection: "row", alignItems: "center", marginBottom: 17, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 11, backgroundColor: "#121b29" },
  summaryValue: { flex: 1, minWidth: 0, gap: 5 },
  summaryLabel: { color: "#93a0af", fontFamily: fonts.body, fontSize: 10 },
  summaryAmount: { color: "#f1f4f7", fontFamily: fonts.semibold, fontSize: 13 },
  summaryDivider: { width: 1, height: 38, marginHorizontal: 13, backgroundColor: "#202b39" },
  tabs: { flexDirection: "row", minHeight: 45, borderBottomWidth: 1, borderBottomColor: "#202b39" },
  tab: { position: "relative", flex: 1, minWidth: 0, minHeight: 44, alignItems: "center", justifyContent: "center" },
  activeTab: { borderBottomWidth: 2, borderBottomColor: "#34d6a0" },
  tabText: { color: "#8996a5", fontFamily: fonts.medium, fontSize: 11 },
  activeTabText: { color: "#f5f7f9", fontFamily: fonts.semibold },
  listHeading: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8 },
  listTitle: { color: "#f2f5f8", fontFamily: fonts.semibold, fontSize: 15 },
  listTools: { flexDirection: "row", gap: 1 },
  selectedIconButton: { backgroundColor: "#192433" },
  searchBox: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 7, paddingHorizontal: 10, borderRadius: 9, backgroundColor: "#121b29" },
  searchInput: { flex: 1, minWidth: 0, color: "#f3f5f7", fontFamily: fonts.body, fontSize: 12 },
  clearSearch: { width: 30, height: 36, alignItems: "center", justifyContent: "center" },
  hideSmallRow: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 8 },
  checkbox: { width: 16, height: 16, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#667384", borderRadius: 4 },
  checkboxSelected: { borderColor: "#34d6a0", backgroundColor: "#34d6a0" },
  filterText: { color: "#a3afbc", fontFamily: fonts.medium, fontSize: 10 },
  smallBalanceHint: { color: "#748292", fontFamily: fonts.body, fontSize: 9 },
  filterPanel: { gap: 10, paddingVertical: 8 },
  filterChips: { flexDirection: "row", gap: 6 },
  filterChip: { minHeight: 34, justifyContent: "center", paddingHorizontal: 11, borderRadius: 9, backgroundColor: "#192433" },
  filterChipSelected: { backgroundColor: "#25483e" },
  filterChipText: { color: "#9ca8b5", fontFamily: fonts.medium, fontSize: 10 },
  filterChipTextSelected: { color: "#65e0b4" },
  sortRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  sortChip: { minHeight: 31, justifyContent: "center", paddingHorizontal: 9, borderRadius: 8, backgroundColor: "#192433" },
  sortChipSelected: { backgroundColor: "#25483e" },
  sortChipText: { color: "#9ca8b5", fontFamily: fonts.medium, fontSize: 9 },
  sortChipTextSelected: { color: "#65e0b4" },
  assetList: { marginTop: 2 },
  assetRow: { minHeight: 72, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: "#202b39" },
  assetIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 9 },
  assetAvatar: { position: "relative", width: 36, height: 36, flex: 0, alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: 18 },
  assetAvatarText: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 10 },
  assetAvatarImage: { position: "absolute", width: 36, height: 36, borderRadius: 18, backgroundColor: "#fff" },
  assetName: { flex: 1, minWidth: 0, gap: 3 },
  assetCode: { color: "#eff3f6", fontFamily: fonts.semibold, fontSize: 12 },
  assetMuted: { color: "#8290a0", fontFamily: fonts.body, fontSize: 9 },
  assetValues: { flex: 0.95, minWidth: 0, alignItems: "flex-end", gap: 3 },
  assetTotal: { maxWidth: "100%", color: "#f2f5f7", fontFamily: fonts.medium, fontSize: 10, textAlign: "right" },
  assetValue: { color: "#9cabb8", fontFamily: fonts.medium, fontSize: 10, textAlign: "right" },
  loadingList: { gap: 1 },
  loadingRow: { height: 69, backgroundColor: "#121b29" },
  listError: { alignItems: "center", gap: 9, paddingVertical: 28, paddingHorizontal: 18 },
  listErrorText: { color: "#e6c58e", fontFamily: fonts.body, fontSize: 11, lineHeight: 17, textAlign: "center" },
  emptyState: { alignItems: "center", paddingVertical: 35, paddingHorizontal: 24 },
  emptyTitle: { marginTop: 10, color: "#edf1f5", fontFamily: fonts.semibold, fontSize: 14 },
  emptyText: { marginTop: 6, color: "#8995a5", fontFamily: fonts.body, fontSize: 10, lineHeight: 16, textAlign: "center" },
  modalRoot: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.68)" },
  sheet: { maxHeight: "88%", paddingHorizontal: 17, paddingTop: 9, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#0d1219" },
  sheetHeader: { minHeight: 55, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sheetTitle: { color: "#f2f5f8", fontFamily: fonts.display, fontSize: 16 },
  closeButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#171e28" },
  sheetOptions: { paddingBottom: 5 },
  currencyOption: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, borderRadius: 8 },
  currencyOptionSelected: { backgroundColor: "#17352e" },
  currencyOptionText: { color: "#dde3e8", fontFamily: fonts.medium, fontSize: 12 },
  detailScroll: { flexShrink: 1 },
  detailContent: { gap: 16, paddingBottom: 5 },
  detailIdentity: { flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 3 },
  detailName: { color: "#f3f5f7", fontFamily: fonts.semibold, fontSize: 15 },
  detailRows: { gap: 13, paddingVertical: 13, borderTopWidth: 1, borderTopColor: "#202b39", borderBottomWidth: 1, borderBottomColor: "#202b39" },
  detailRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  detailValue: { flexShrink: 1, color: "#f1f4f7", fontFamily: fonts.medium, fontSize: 11, textAlign: "right" },
  detailActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  detailAction: { minHeight: 42, minWidth: "30%", flexGrow: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 9, borderRadius: 8, backgroundColor: "#192433" },
  detailActionText: { color: "#d7dfe6", fontFamily: fonts.medium, fontSize: 10 },
  sheetDescription: { marginBottom: 12, color: "#8995a5", fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  transferContent: { paddingBottom: 4 },
  formLabel: { marginTop: 10, marginBottom: 7, color: "#c1cad5", fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 1.1, textTransform: "uppercase" },
  transferSelect: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 11, backgroundColor: "#111720" },
  transferSelectText: { color: "#edf1f6", fontFamily: fonts.body, fontSize: 12 },
  transferOptions: { gap: 4, marginTop: 5, padding: 5, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 11, backgroundColor: "#101720" },
  transferOption: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, borderRadius: 8, backgroundColor: "#121b29" },
  transferOptionSelected: { backgroundColor: "#17352e" },
  transferOptionDisabled: { opacity: 0.45 },
  transferOptionText: { color: "#dce3e8", fontFamily: fonts.medium, fontSize: 11 },
  transferOptionTextSelected: { color: "#65e0b4" },
  directionButton: { width: 38, height: 34, alignItems: "center", justifyContent: "center", alignSelf: "center", marginVertical: 3, borderRadius: 20, backgroundColor: "rgba(101,224,180,0.1)" },
  amountInputShell: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", borderRadius: 10, backgroundColor: "#111720" },
  amountInput: { flex: 1, minWidth: 0, color: "#f1f4f7", fontFamily: fonts.semibold, fontSize: 15 },
  transferAssetCode: { color: "#c6ced8", fontFamily: fonts.medium, fontSize: 10 },
  maxButton: { minHeight: 30, justifyContent: "center", paddingHorizontal: 8, borderRadius: 8, backgroundColor: "rgba(101,224,180,0.12)" },
  maxButtonText: { color: "#65e0b4", fontFamily: fonts.semibold, fontSize: 9 },
  transferBalanceRow: { flexDirection: "row", justifyContent: "space-between", gap: 10, marginTop: 7 },
  transferBalanceText: { flex: 1, color: "#8995a5", fontFamily: fonts.body, fontSize: 8 },
  transferError: { marginTop: 8, color: "#f08b91", fontFamily: fonts.body, fontSize: 10 },
  submitTransfer: { minHeight: 45, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 14, borderRadius: 11, backgroundColor: "#65e0b4" },
  submitTransferText: { color: "#0b1510", fontFamily: fonts.semibold, fontSize: 11 },
  disabledButton: { opacity: 0.45 },
  actionMessage: { paddingBottom: 6, color: "#c7d0da", fontFamily: fonts.body, fontSize: 12, lineHeight: 19 },
});
