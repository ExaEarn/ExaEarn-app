import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import QRCode from "react-native-qrcode-svg";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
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
import { getAssetMetadata } from "@exaearn/config";
import { fonts } from "../theme/colors";

type Props = { fontsReady: boolean; onBack: () => void; onOpenP2P: () => void };
type RecordValue = Record<string, unknown>;
type DepositView = "hub" | "crypto-list" | "crypto-detail" | "exa-pay" | "fiat-list" | "fiat-detail" | "fiat-review";
type HistoryFilter = "all" | "pending" | "completed" | "failed";

const historyFilters: { id: HistoryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "completed", label: "Credited" },
  { id: "failed", label: "Failed" },
];

const statusColors: Record<string, { border: string; background: string; text: string }> = {
  credited: { border: "rgba(52,211,153,0.28)", background: "rgba(52,211,153,0.1)", text: "#91e4bf" },
  confirming: { border: "rgba(234,179,8,0.28)", background: "rgba(234,179,8,0.1)", text: "#efd38b" },
  waiting: { border: "rgba(56,189,248,0.28)", background: "rgba(56,189,248,0.1)", text: "#9bdcf5" },
  failed: { border: "rgba(251,113,133,0.28)", background: "rgba(251,113,133,0.1)", text: "#ffabb8" },
  review: { border: "rgba(167,139,250,0.28)", background: "rgba(167,139,250,0.1)", text: "#c5b5ff" },
};

function asRecord(value: unknown): RecordValue | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : null;
}

function unwrap(value: unknown): RecordValue {
  const record = asRecord(value);
  return asRecord(record?.data) || record || {};
}

function rows(value: unknown): RecordValue[] {
  return Array.isArray(value) ? value.map(asRecord).filter((row): row is RecordValue => row !== null) : [];
}

function stringRows(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function text(value: unknown, fallback = "") {
  return value === null || value === undefined ? fallback : String(value);
}

function formatAmount(value: unknown, suffix?: string) {
  if (value === null || value === undefined || value === "") return suffix ? `-- ${suffix}` : "--";
  const number = Number(value);
  if (!Number.isFinite(number)) return suffix ? `-- ${suffix}` : "--";
  const digits = number >= 1000 ? 2 : number >= 1 ? 4 : 8;
  const formatted = number.toLocaleString(undefined, { maximumFractionDigits: digits });
  return suffix ? `${formatted} ${suffix}` : formatted;
}

function formatFiatAmount(value: unknown, suffix: string) {
  if (value === null || value === undefined || value === "") return `-- ${suffix}`;
  const number = Number(value);
  if (!Number.isFinite(number)) return `-- ${suffix}`;
  return `${number.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${suffix}`;
}

function formatDate(value: unknown) {
  if (!value) return "--";
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return "--";
  return parsed.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function formatCountdown(value: unknown) {
  if (!value) return "--";
  const target = new Date(String(value)).getTime();
  if (!Number.isFinite(target)) return "--";
  const remaining = target - Date.now();
  if (remaining <= 0) return "Expired";
  const minutes = Math.floor(remaining / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes % 60}m`;
  return `${Math.max(minutes, 1)}m`;
}

function statusStyle(key: unknown) {
  return statusColors[text(key, "review")] || statusColors.review;
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailLine}>
      <Text style={styles.mutedText}>{label}</Text>
      <Text style={styles.detailValue}>{value || "--"}</Text>
    </View>
  );
}

function Banner({ message, tone = "error" }: { message: string; tone?: "error" | "success" | "warning" }) {
  const toneStyle = tone === "success" ? styles.bannerSuccess : tone === "warning" ? styles.bannerWarning : styles.bannerError;
  return <View style={[styles.banner, toneStyle]} accessibilityRole={tone === "error" ? "alert" : undefined}><Text style={styles.bannerText}>{message}</Text></View>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text>{children}</View>;
}

function EmptyState({ message, icon = "wallet-outline" }: { message: string; icon?: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={styles.emptyState}>
      <Ionicons name={icon} size={27} color="#c7a756" />
      <Text style={styles.emptyText}>{message}</Text>
    </View>
  );
}

export default function DepositScreen({ fontsReady, onBack, onOpenP2P }: Props) {
  const insets = useSafeAreaInsets();
  const { request, user } = useAuth();
  const [meta, setMeta] = useState<RecordValue | null>(null);
  const [history, setHistory] = useState<RecordValue[]>([]);
  const [selectedMethod, setSelectedMethod] = useState("deposit-crypto");
  const [activeView, setActiveView] = useState<DepositView>("hub");
  const [selectedAssetSymbol, setSelectedAssetSymbol] = useState("");
  const [selectedNetwork, setSelectedNetwork] = useState("");
  const [depositDetails, setDepositDetails] = useState<RecordValue | null>(null);
  const [search, setSearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [addressLoading, setAddressLoading] = useState(false);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [copied, setCopied] = useState("");
  const [selectedFiatMethodId, setSelectedFiatMethodId] = useState("");
  const [fiatCurrency, setFiatCurrency] = useState("");
  const [fiatAmount, setFiatAmount] = useState("");
  const [fiatReviewData, setFiatReviewData] = useState<RecordValue | null>(null);
  const [fiatReviewLoading, setFiatReviewLoading] = useState(false);
  const [fiatReviewError, setFiatReviewError] = useState("");
  const [markPaidLoading, setMarkPaidLoading] = useState(false);
  const [fiatPaymentReported, setFiatPaymentReported] = useState(false);
  const [notice, setNotice] = useState("");

  const loadMeta = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const nextMeta = unwrap(await request<unknown>("/api/wallet/deposit/meta", { method: "GET" }));
      setMeta(nextMeta);
      const nextAssets = rows(nextMeta.assets);
      setSelectedAssetSymbol((current) => current && nextAssets.some((asset) => text(asset.symbol) === current)
        ? current
        : text(nextAssets[0]?.symbol));
      const methods = rows(nextMeta.funding_methods);
      setSelectedMethod((current) => methods.some((method) => text(method.id) === current)
        ? current
        : text(methods[0]?.id, "deposit-crypto"));
      const fiatMethods = rows(nextMeta.fiat_methods);
      setSelectedFiatMethodId((current) => fiatMethods.some((method) => text(method.id ?? method.name) === current)
        ? current
        : text(fiatMethods[0]?.id ?? fiatMethods[0]?.name));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "We could not load deposit methods right now.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [request]);

  const loadHistory = useCallback(async (filter: HistoryFilter = historyFilter) => {
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const query = filter === "all" ? "" : `?status=${encodeURIComponent(filter)}`;
      const result = unwrap(await request<unknown>(`/api/wallet/deposit/history${query}`, { method: "GET" }));
      setHistory(rows(result.items));
    } catch (historyLoadError) {
      setHistoryError(historyLoadError instanceof Error ? historyLoadError.message : "We could not load your deposit activity.");
    } finally {
      setHistoryLoading(false);
    }
  }, [historyFilter, request]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadHistory(historyFilter);
  }, [historyFilter, loadHistory]);

  const assets = rows(meta?.assets);
  const methods = rows(meta?.funding_methods);
  const fiatMethods = rows(meta?.fiat_methods);
  const currentMethod = methods.find((method) => text(method.id) === selectedMethod) || methods[0] || null;
  const selectedAsset = assets.find((asset) => text(asset.symbol) === selectedAssetSymbol) || null;
  const selectedNetworks = rows(selectedAsset?.networks);
  const selectedNetworkDetails = selectedNetworks.find((item) => text(item.id) === selectedNetwork) || selectedNetworks[0] || null;
  const selectedFiatMethod = fiatMethods.find((item) => text(item.id ?? item.name) === selectedFiatMethodId) || fiatMethods[0] || null;
  const fiatCurrencies = Array.isArray(selectedFiatMethod?.currencies) ? selectedFiatMethod.currencies.map(String) : [];
  const receive = asRecord(meta?.receive) || {};
  const receiveUid = text(receive.exaearn_id ?? user?.unique_user_id ?? user?.id, "--");
  const receiveUsername = text(receive.username ?? user?.username ?? user?.name, "--");
  const receiveEmail = text(user?.email ?? receive.email, "--");
  const receiveLink = text(receive.share_link ?? receive.deep_link);
  const receiveQrValue = depositDetails?.address
    ? text(depositDetails.address)
    : receiveLink || "exaearn";

  const filteredAssets = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return assets.filter((asset) => !needle
      || text(asset.symbol).toLowerCase().includes(needle)
      || text(asset.name).toLowerCase().includes(needle));
  }, [assets, search]);

  useEffect(() => {
    if (!selectedAsset) {
      setSelectedNetwork("");
      setDepositDetails(null);
      return;
    }
    const networks = rows(selectedAsset.networks);
    setSelectedNetwork((current) => networks.some((item) => text(item.id) === current) ? current : text(networks[0]?.id));
    setDepositDetails(null);
  }, [selectedAssetSymbol]);

  useEffect(() => {
    setDepositDetails(null);
  }, [selectedNetwork]);

  useEffect(() => {
    if (!fiatCurrencies.length) {
      setFiatCurrency("");
      return;
    }
    setFiatCurrency((current) => fiatCurrencies.includes(current) ? current : fiatCurrencies[0]);
  }, [selectedFiatMethodId, meta]);

  const copyValue = async (key: string, value: string) => {
    if (!value || value === "--") return;
    try {
      await Clipboard.setStringAsync(value);
      setCopied(key);
      setNotice("");
      setTimeout(() => setCopied((current) => current === key ? "" : current), 1600);
    } catch (copyError) {
      setError(copyError instanceof Error ? copyError.message : "Could not copy this value to the clipboard.");
    }
  };

  const refreshPage = async () => {
    setRefreshing(true);
    await Promise.all([loadMeta(true), loadHistory(historyFilter)]);
    setRefreshing(false);
  };

  const generateAddress = async () => {
    if (!selectedAssetSymbol || !selectedNetwork) return;
    setAddressLoading(true);
    setError("");
    setNotice("");
    try {
      const nextDetails = unwrap(await request<unknown>("/api/wallet/deposit/address", {
        method: "POST",
        body: JSON.stringify({ currency: selectedAssetSymbol, network: selectedNetwork }),
      }));
      if (!nextDetails.address) throw new Error("The deposit service did not return an address. Please retry before sending funds.");
      setDepositDetails(nextDetails);
      await loadHistory(historyFilter);
    } catch (addressError) {
      setError(addressError instanceof Error ? addressError.message : "We could not prepare your deposit address safely.");
    } finally {
      setAddressLoading(false);
    }
  };

  const reviewFiatInstructions = async () => {
    if (!selectedFiatMethod || !fiatCurrency || Number(fiatAmount) <= 0 || selectedFiatMethod.enabled === false) return;
    setActiveView("fiat-review");
    setFiatReviewData(null);
    setFiatReviewLoading(true);
    setFiatReviewError("");
    setFiatPaymentReported(false);
    try {
      const nextReview = unwrap(await request<unknown>("/api/wallet/deposit/fiat-instructions", {
        method: "POST",
        body: JSON.stringify({
          method_id: text(selectedFiatMethod.id ?? selectedFiatMethod.name),
          currency: fiatCurrency,
          amount: fiatAmount,
        }),
      }));
      if (!nextReview.reference) throw new Error("The funding instruction response did not include a payment reference.");
      setFiatReviewData(nextReview);
      await loadHistory(historyFilter);
    } catch (reviewError) {
      setFiatReviewError(reviewError instanceof Error ? reviewError.message : "We could not prepare fiat funding instructions right now.");
    } finally {
      setFiatReviewLoading(false);
    }
  };

  const markFiatPaymentSent = async () => {
    const reference = text(fiatReviewData?.reference);
    if (!reference) return;
    setMarkPaidLoading(true);
    setFiatReviewError("");
    setNotice("");
    try {
      await request<unknown>(`/api/wallet/deposit/fiat-intents/${encodeURIComponent(reference)}/mark-paid`, { method: "POST" });
      setFiatPaymentReported(true);
      setNotice("Payment reported. It will remain pending until ExaEarn matches and confirms the incoming funds.");
      await loadHistory(historyFilter);
    } catch (markError) {
      setFiatReviewError(markError instanceof Error ? markError.message : "We could not mark this fiat payment for review yet.");
    } finally {
      setMarkPaidLoading(false);
    }
  };

  const openCheckout = async () => {
    const checkoutUrl = text(asRecord(fiatReviewData?.instructions)?.checkout_url);
    if (!checkoutUrl) return;
    try {
      await Linking.openURL(checkoutUrl);
    } catch (linkError) {
      setFiatReviewError(linkError instanceof Error ? linkError.message : "Could not open the secure payment checkout.");
    }
  };

  const openMethod = (methodId: string) => {
    setError("");
    setNotice("");
    setSelectedMethod(methodId);
    if (methodId === "p2p") {
      onOpenP2P();
      return;
    }
    if (methodId === "deposit-crypto") setActiveView("crypto-list");
    else if (methodId === "deposit-fiat") setActiveView("fiat-list");
    else if (methodId === "exa-pay") setActiveView("exa-pay");
    else setError("This deposit method is not available.");
  };

  const goBack = () => {
    if (activeView === "hub") onBack();
    else if (activeView === "crypto-list" || activeView === "exa-pay" || activeView === "fiat-list") setActiveView("hub");
    else if (activeView === "crypto-detail") setActiveView("crypto-list");
    else if (activeView === "fiat-detail") setActiveView("fiat-list");
    else setActiveView("fiat-detail");
  };

  const screenTitle = activeView === "fiat-review" ? "Funding instructions" : activeView === "hub" ? "Deposit" : "Deposit";
  const fiatCanReview = Boolean(selectedFiatMethod && selectedFiatMethod.enabled !== false && fiatCurrency && Number(fiatAmount) > 0);

  if (loading && !meta) {
    return (
      <View style={[styles.fill, styles.centered]}>
        <ActivityIndicator size="small" color="#f4d37d" />
        <Text style={styles.mutedText}>Loading deposit options…</Text>
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <AnimatedPressable onPress={goBack} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={activeView === "hub" ? "Back" : "Back to deposit options"}>
          <Ionicons name="arrow-back" size={20} color="#eef2f6" />
        </AnimatedPressable>
        <Text style={[styles.headerTitle, !fontsReady ? styles.systemFont : null]} accessibilityRole="header">{screenTitle}</Text>
        <AnimatedPressable onPress={() => void refreshPage()} disabled={refreshing} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Refresh deposit data">
          {refreshing ? <ActivityIndicator size="small" color="#c6ced8" /> : <Ionicons name="refresh-outline" size={19} color="#c6ced8" />}
        </AnimatedPressable>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(30, insets.bottom + 24) }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refreshPage()} tintColor="#f4d37d" />}
      >
        {error ? <Banner message={error} /> : null}
        {notice ? <Banner message={notice} tone="success" /> : null}

        {activeView === "hub" ? (
          <>
            <View style={styles.panel}>
              <Text style={styles.eyebrow}>Choose method</Text>
              <Text style={styles.heading}>How do you want to deposit?</Text>
              <Text style={styles.bodyText}>{text(currentMethod?.description, "Choose a method to open its dedicated funding screen.")}</Text>
              <View style={styles.methodList}>
                {methods.map((method) => {
                  const id = text(method.id);
                  const icon: keyof typeof Ionicons.glyphMap = id === "deposit-crypto" ? "wallet-outline" : id === "exa-pay" ? "qr-code-outline" : id === "deposit-fiat" ? "business-outline" : "people-outline";
                  return (
                    <AnimatedPressable key={id} onPress={() => openMethod(id)} disabled={method.enabled === false} style={[styles.methodCard, method.enabled === false ? styles.disabled : null]} accessibilityRole="button">
                      <View style={styles.methodIcon}><Ionicons name={icon} size={20} color="#e2c36e" /></View>
                      <View style={styles.methodCopy}>
                        <Text style={styles.methodTitle}>{text(method.title, "Deposit method")}</Text>
                        <Text style={styles.methodDescription}>{text(method.description)}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={17} color="#7f8b9b" />
                    </AnimatedPressable>
                  );
                })}
                {!methods.length ? <EmptyState message="No deposit methods were returned by the funding service." /> : null}
              </View>
            </View>

            <View style={styles.panel}>
              <View style={styles.sectionHeader}>
                <View><Text style={styles.eyebrow}>Deposit activity</Text><Text style={styles.sectionTitle}>Recent deposits</Text></View>
                <AnimatedPressable onPress={() => void loadHistory(historyFilter)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Reload deposit history">
                  {historyLoading ? <ActivityIndicator size="small" color="#c6ced8" /> : <Ionicons name="refresh-outline" size={18} color="#c6ced8" />}
                </AnimatedPressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {historyFilters.map((filter) => (
                  <Chip key={filter.id} label={filter.label} selected={historyFilter === filter.id} onPress={() => setHistoryFilter(filter.id)} />
                ))}
              </ScrollView>
              {historyError ? <Banner message={historyError} /> : null}
              {historyLoading ? <ActivityIndicator style={styles.historyLoading} color="#f4d37d" /> : null}
              {!historyLoading && !historyError && !history.length ? <EmptyState message="Your deposit history will appear here after ExaEarn detects or credits a deposit." /> : null}
              {!historyLoading ? history.slice(0, 10).map((item, index) => {
                const color = statusStyle(item.status_key);
                return (
                  <View key={text(item.id ?? item.reference ?? item.tx_hash, String(index))} style={styles.historyCard}>
                    <View style={styles.historyTop}>
                      <View style={styles.historyAsset}>
                        <AssetMark symbol={text(item.currency, "?")} small />
                        <View><Text style={styles.historyAmount}>{item.source === "fiat_intent" ? formatFiatAmount(item.amount, text(item.currency)) : formatAmount(item.amount, text(item.currency))}</Text><Text style={styles.historyMeta}>{text(item.network, "Deposit")} · {formatDate(item.created_at)}</Text></View>
                      </View>
                      <View style={[styles.statusPill, { borderColor: color.border, backgroundColor: color.background }]}><Text style={[styles.statusText, { color: color.text }]}>{text(item.status_label ?? item.status, "Needs Review")}</Text></View>
                    </View>
                    {item.tx_hash ? <DetailLine label="Tx hash" value={truncateMiddle(text(item.tx_hash))} /> : null}
                    <DetailLine label="Confirmations" value={`${text(item.confirmations, "0")} / ${text(item.required_confirmations, "--")}`} />
                    <DetailLine label="Reference" value={text(item.reference ?? item.transaction_id, "--")} />
                    {item.source === "fiat_intent" ? <DetailLine label="Net after fee" value={formatFiatAmount(item.net_amount, text(item.currency))} /> : null}
                    {item.source === "fiat_intent" ? <DetailLine label="Expires" value={`${formatDate(item.expires_at)} · ${formatCountdown(item.expires_at)}`} /> : null}
                  </View>
                );
              }) : null}
            </View>

            <View style={styles.panel}>
              <Text style={styles.eyebrow}>Safety checks</Text>
              <Text style={styles.sectionTitle}>Deposit safely</Text>
              <Safety icon="shield-checkmark-outline" title="Match the network" body="Only send funds through the exact network selected. Wrong-network deposits may be delayed or unrecoverable." />
              <Safety icon="checkmark-circle-outline" title="Wait for confirmations" body="Funds remain pending until the required network confirmations are reached and ExaEarn credits your funding wallet." />
              <Safety icon="alert-circle-outline" title="Memo or destination tag" body="Some assets such as XRP require a tag or memo as well as the address. Include it exactly when one is shown." />
            </View>
          </>
        ) : null}

        {activeView === "crypto-list" ? (
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>Deposit crypto</Text>
            <Text style={styles.heading}>Choose a crypto to open its deposit page</Text>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={17} color="#7f8b9b" />
              <TextInput value={search} onChangeText={setSearch} placeholder="Search crypto" placeholderTextColor="#718091" style={styles.searchInput} autoCapitalize="none" />
              {search ? <AnimatedPressable onPress={() => setSearch("")} style={styles.clearButton} accessibilityRole="button"><Ionicons name="close" size={17} color="#aeb9c6" /></AnimatedPressable> : null}
            </View>
            <Text style={styles.fieldHint}>{assets.length} supported assets · Choose one to view networks and deposit details.</Text>
            {filteredAssets.map((asset, index) => {
              const symbol = text(asset.symbol).toUpperCase();
              return (
                <AnimatedPressable key={`${symbol}-${index}`} onPress={() => { setSelectedAssetSymbol(symbol); setDepositDetails(null); setActiveView("crypto-detail"); }} style={styles.assetRow} accessibilityRole="button" accessibilityLabel={`View ${symbol} deposit details`}>
                  <AssetMark symbol={symbol} />
                  <View style={styles.assetCopy}><Text style={styles.assetSymbol}>{symbol}</Text><Text style={styles.assetName}>{text(asset.name, symbol)}</Text></View>
                  <View style={styles.assetAmountBox}><Text style={styles.balanceAmount}>{formatAmount(asset.availableBalance ?? asset.balance ?? "0", symbol)}</Text><Text style={styles.fieldHint}>Available</Text></View>
                  <Ionicons name="chevron-forward" size={16} color="#798596" />
                </AnimatedPressable>
              );
            })}
            {!filteredAssets.length ? <EmptyState message="No supported deposit assets match your search right now." /> : null}
            <View style={styles.subPanel}>
              <Text style={styles.sectionTitle}>How crypto deposits work</Text>
              <DetailLine label="Step 1" value="Pick the asset you want to receive." />
              <DetailLine label="Step 2" value="Choose the correct network." />
              <DetailLine label="Step 3" value="Generate and copy the address and any memo or tag." />
              <DetailLine label="Step 4" value="Send only the matching asset on that network." />
            </View>
          </View>
        ) : null}

        {activeView === "crypto-detail" ? (
          <View style={styles.panel}>
            <View style={styles.detailHeadingRow}>
              <View><Text style={styles.eyebrow}>Deposit crypto</Text><Text style={styles.heading}>{text(selectedAsset?.symbol, "Selected asset")} deposit details</Text></View>
              <AnimatedPressable onPress={() => { setActiveView("crypto-list"); setDepositDetails(null); }} style={styles.secondaryPill} accessibilityRole="button"><Text style={styles.secondaryPillText}>Change crypto</Text></AnimatedPressable>
            </View>
            <View style={styles.assetSummary}>
              <AssetMark symbol={text(selectedAsset?.symbol, "?")} />
              <View style={styles.assetCopy}><Text style={styles.assetSymbol}>{text(selectedAsset?.symbol, "Select asset")}</Text><Text style={styles.assetName}>{text(selectedAsset?.name, "Choose a supported deposit asset")}</Text></View>
              <Text style={styles.balanceAmount}>{formatAmount(selectedAsset?.availableBalance ?? selectedAsset?.balance ?? "0", text(selectedAsset?.symbol))}</Text>
            </View>
            <Field label="Available networks">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {selectedNetworks.map((item) => <Chip key={text(item.id)} label={text(item.name, text(item.id))} selected={text(item.id) === selectedNetwork} onPress={() => setSelectedNetwork(text(item.id))} />)}
              </ScrollView>
            </Field>
            {selectedNetworkDetails ? (
              <View style={styles.metricGrid}>
                <Metric label="Minimum deposit" value={formatAmount(selectedNetworkDetails.minimumDeposit, text(selectedAsset?.symbol))} />
                <Metric label="Confirmations" value={text(selectedNetworkDetails.depositConfirmations, "--")} />
                <Metric label="Estimated arrival" value={text(selectedNetworkDetails.estimatedArrival, "--")} />
                <Metric label="Unlocks after" value={text(selectedNetworkDetails.withdrawalUnlockConfirmations, "--")} />
              </View>
            ) : <EmptyState message="This asset does not have an active deposit network yet." />}
            <DetailLine label="Route destination" value={text(depositDetails?.route_to, "Funding")} />
            <DetailLine label="Memo needed" value={depositDetails?.memo ? "Yes" : selectedNetworkDetails?.memoRequired ? "Required" : "Only if shown"} />
            <DetailLine label="Address status" value={text(depositDetails?.status ?? selectedNetworkDetails?.status, "Active")} />
            <AnimatedPressable onPress={() => void generateAddress()} disabled={!selectedAssetSymbol || !selectedNetwork || addressLoading} style={[styles.primaryButton, (!selectedAssetSymbol || !selectedNetwork || addressLoading) ? styles.disabled : null]} accessibilityRole="button">
              {addressLoading ? <ActivityIndicator color="#1d1608" /> : <Text style={styles.primaryButtonText}>{depositDetails?.address ? "Refresh deposit address" : "Generate deposit address"}</Text>}
            </AnimatedPressable>

            {depositDetails?.address ? (
              <>
                <View style={styles.qrCard}>
                  <Text style={styles.eyebrow}>Deposit details</Text>
                  <Text style={styles.sectionTitle}>{text(selectedAsset?.symbol)} on {text(selectedNetworkDetails?.name, "Network")}</Text>
                  <View style={styles.qrFrame}><QRCode value={text(depositDetails.address)} size={208} backgroundColor="#ffffff" color="#111111" /></View>
                  <Text style={styles.label}>Deposit address</Text>
                  <Text selectable style={styles.addressText}>{text(depositDetails.address)}</Text>
                  <AnimatedPressable onPress={() => void copyValue("address", text(depositDetails.address))} style={styles.secondaryButton} accessibilityRole="button">
                    <Ionicons name="copy-outline" size={15} color="#e6d39a" /><Text style={styles.secondaryButtonText}>{copied === "address" ? "Copied" : "Copy address"}</Text>
                  </AnimatedPressable>
                  {depositDetails.memo ? (
                    <View style={styles.memoBox}>
                      <Text style={styles.warningTitle}>{text(depositDetails.memo_label, "Memo / tag")} required</Text>
                      <Text selectable style={styles.addressText}>{text(depositDetails.memo)}</Text>
                      <AnimatedPressable onPress={() => void copyValue("memo", text(depositDetails.memo))} style={styles.secondaryButton} accessibilityRole="button">
                        <Ionicons name="copy-outline" size={15} color="#e6d39a" /><Text style={styles.secondaryButtonText}>{copied === "memo" ? "Copied tag" : `Copy ${text(depositDetails.memo_label, "memo")}`}</Text>
                      </AnimatedPressable>
                      <Text style={styles.warningText}>Include this exactly or your deposit may need manual review before crediting.</Text>
                    </View>
                  ) : null}
                  <DetailLine label="Minimum deposit" value={formatAmount(asRecord(depositDetails.network)?.minimumDeposit, text(selectedAsset?.symbol))} />
                  <DetailLine label="Deposit confirmations" value={text(asRecord(depositDetails.network)?.depositConfirmations, "--")} />
                  <DetailLine label="Estimated arrival" value={text(asRecord(depositDetails.network)?.estimatedArrival, "--")} />
                  <Banner tone="warning" message={text(depositDetails.network_warning, `Only send ${text(selectedAsset?.symbol)} through the selected ${text(selectedNetworkDetails?.name)} network.`)} />
                </View>
              </>
            ) : (
              <EmptyState icon="qr-code-outline" message="Generate the deposit address to load its QR code, memo requirements, and network-specific instructions." />
            )}
          </View>
        ) : null}

        {activeView === "exa-pay" ? (
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>Receive via ExaEarn Pay</Text>
            <Text style={styles.heading}>Show your receive QR for internal transfers</Text>
            <Text style={styles.bodyText}>Another ExaEarn user can scan this code or search for you by UID, username, or email.</Text>
            <View style={styles.qrCard}>
              <View style={styles.qrFrame}><QRCode value={receiveQrValue} size={220} backgroundColor="#ffffff" color="#111111" /></View>
              <Text style={styles.bodyText}>Internal transfers route directly to your ExaEarn account.</Text>
            </View>
            <View style={styles.subPanel}>
              <Text style={styles.eyebrow}>Receive details</Text>
              <IdentityRow label="ExaEarn UID" value={receiveUid} copied={copied === "receive_uid"} onCopy={() => void copyValue("receive_uid", receiveUid)} />
              <IdentityRow label="Username" value={receiveUsername} copied={copied === "receive_username"} onCopy={() => void copyValue("receive_username", receiveUsername)} />
              <IdentityRow label="Email" value={receiveEmail} copied={copied === "receive_email"} onCopy={() => void copyValue("receive_email", receiveEmail)} />
              <IdentityRow label="Share link" value={receiveLink || "Not available"} copied={copied === "receive_link"} onCopy={() => void copyValue("receive_link", receiveLink)} />
            </View>
            <View style={styles.subPanel}>
              <Text style={styles.sectionTitle}>How it works</Text>
              <Text style={styles.bodyText}>The sender opens ExaEarn Pay, scans this QR or searches by UID, username, or email. After they confirm the transfer, funds route to your account.</Text>
              <DetailLine label="Transfer speed" value="Instant when approved" />
              <DetailLine label="Destination" value="Your ExaEarn account" />
            </View>
          </View>
        ) : null}

        {activeView === "fiat-list" ? (
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>Deposit fiat</Text>
            <Text style={styles.heading}>Choose a funding method</Text>
            <Text style={styles.bodyText}>Open a method to review its currencies, fees, processing time, and exact payment instructions.</Text>
            {fiatMethods.map((method, index) => {
              const available = method.enabled !== false;
              return (
                <AnimatedPressable key={text(method.id ?? method.name, String(index))} onPress={() => { setSelectedFiatMethodId(text(method.id ?? method.name)); setFiatReviewData(null); setActiveView("fiat-detail"); }} style={styles.fiatMethodCard} accessibilityRole="button">
                  <View style={styles.methodIcon}><Ionicons name="business-outline" size={20} color="#e2c36e" /></View>
                  <View style={styles.methodCopy}>
                    <Text style={styles.methodTitle}>{text(method.name ?? method.label, "Fiat method")}</Text>
                    <Text style={styles.methodDescription}>{text(method.description, "Follow ExaEarn funding instructions for this fiat rail.")}</Text>
                    <Text style={[styles.methodStatus, available ? styles.statusAvailable : styles.statusUnavailable]}>{text(method.status, available ? "available" : "coming soon").replace(/_/g, " ")}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={17} color="#7f8b9b" />
                </AnimatedPressable>
              );
            })}
            {!fiatMethods.length ? <EmptyState message="No fiat funding methods are currently available." icon="business-outline" /> : null}
            <AnimatedPressable onPress={onOpenP2P} style={styles.secondaryButton} accessibilityRole="button"><Ionicons name="people-outline" size={16} color="#e6d39a" /><Text style={styles.secondaryButtonText}>P2P option</Text></AnimatedPressable>
            <View style={styles.subPanel}>
              <Text style={styles.sectionTitle}>How fiat funding works</Text>
              <DetailLine label="Step 1" value="Choose a supported payment rail." />
              <DetailLine label="Step 2" value="Select the settlement currency and amount." />
              <DetailLine label="Step 3" value="Review the exact payment instructions." />
              <DetailLine label="Step 4" value="Send payment and mark it for review." />
            </View>
          </View>
        ) : null}

        {activeView === "fiat-detail" ? (
          <View style={styles.panel}>
            <View style={styles.detailHeadingRow}>
              <View><Text style={styles.eyebrow}>Deposit fiat</Text><Text style={styles.heading}>{text(selectedFiatMethod?.name ?? selectedFiatMethod?.label, "Funding details")}</Text></View>
              <AnimatedPressable onPress={() => setActiveView("fiat-list")} style={styles.secondaryPill} accessibilityRole="button"><Text style={styles.secondaryPillText}>Change method</Text></AnimatedPressable>
            </View>
            <View style={styles.subPanel}>
              <Text style={styles.label}>Settlement currency</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {fiatCurrencies.map((currency) => <Chip key={currency} label={currency} selected={fiatCurrency === currency} onPress={() => setFiatCurrency(currency)} />)}
              </ScrollView>
              {!fiatCurrencies.length ? <Text style={styles.fieldHint}>No settlement currencies are configured for this method.</Text> : null}
              <Field label={`Deposit amount (${fiatCurrency || "FIAT"})`}>
                <View style={styles.amountInputWrap}>
                  <TextInput value={fiatAmount} onChangeText={(value) => { setFiatAmount(value.replace(/[^\d.]/g, "")); setFiatReviewError(""); }} placeholder="0.00" placeholderTextColor="#718091" style={styles.amountInput} keyboardType="decimal-pad" />
                  <Text style={styles.assetSymbol}>{fiatCurrency || "FIAT"}</Text>
                </View>
              </Field>
              <AnimatedPressable onPress={() => void reviewFiatInstructions()} disabled={!fiatCanReview || fiatReviewLoading} style={[styles.primaryButton, (!fiatCanReview || fiatReviewLoading) ? styles.disabled : null]} accessibilityRole="button">
                {fiatReviewLoading ? <ActivityIndicator color="#1d1608" /> : <Text style={styles.primaryButtonText}>Review funding instructions</Text>}
              </AnimatedPressable>
            </View>
            <View style={styles.subPanel}>
              <Text style={styles.eyebrow}>Fiat funding overview</Text>
              <DetailLine label="Method" value={text(selectedFiatMethod?.name ?? selectedFiatMethod?.label, "--")} />
              <DetailLine label="Currency" value={fiatCurrency || "Select currency"} />
              <DetailLine label="Amount" value={fiatAmount ? formatFiatAmount(fiatAmount, fiatCurrency) : "Enter amount"} />
              <DetailLine label="Method status" value={text(selectedFiatMethod?.status, "Configured").replace(/_/g, " ")} />
              <DetailLine label="Processing time" value={text(selectedFiatMethod?.processing_time, "--")} />
              <Text style={styles.bodyText}>{text(selectedFiatMethod?.description, "Follow ExaEarn funding instructions for this fiat rail before sending funds.")}</Text>
            </View>
            <Banner tone="warning" message="Send fiat only through the selected ExaEarn method. Use the exact reference provided, and wait for confirmation before expecting funds in your wallet." />
          </View>
        ) : null}

        {activeView === "fiat-review" ? (
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>Review</Text>
            <Text style={styles.heading}>Fiat funding instructions</Text>
            <Text style={styles.bodyText}>Confirm the route, then follow the secure payment instructions shown below.</Text>
            {fiatReviewLoading && !fiatReviewData ? (
              <View style={styles.loadingCard}><ActivityIndicator color="#f4d37d" /><Text style={styles.bodyText}>Preparing your funding details…</Text></View>
            ) : null}
            {fiatReviewData ? (
              <>
                <View style={styles.subPanel}>
                  <Text style={styles.eyebrow}>Funding summary</Text>
                  <DetailLine label="Funding method" value={text(asRecord(fiatReviewData.method)?.name ?? selectedFiatMethod?.name, "--")} />
                  <DetailLine label="Settlement currency" value={text(fiatReviewData.currency ?? fiatCurrency, "--")} />
                      <DetailLine label="Amount" value={formatFiatAmount(fiatReviewData.amount, text(fiatReviewData.currency, fiatCurrency))} />
                      <DetailLine label="Fee" value={formatFiatAmount(fiatReviewData.fee_amount, text(fiatReviewData.currency, fiatCurrency))} />
                      <DetailLine label="Net funding after fee" value={formatFiatAmount(fiatReviewData.net_amount, text(fiatReviewData.currency, fiatCurrency))} />
                  <DetailLine label="Reference" value={text(fiatReviewData.reference, "--")} />
                  <DetailLine label="Route destination" value={text(fiatReviewData.route_destination, "Funding")} />
                </View>
                <View style={styles.warningBox}>
                  <Text style={styles.warningTitle}>Before you send fiat</Text>
                  <Text style={styles.warningText}>{stringRows(fiatReviewData.disclosures)[0] || "Send funds only through the selected ExaEarn fiat rail and use the exact payment reference shown here."}</Text>
                </View>
                {stringRows(fiatReviewData.disclosures).length > 1 ? <View style={styles.subPanel}>{stringRows(fiatReviewData.disclosures).slice(1).map((item, index) => <Text key={index} style={styles.bodyText}>• {item}</Text>)}</View> : null}
                <View style={styles.subPanel}>
                  <Text style={styles.sectionTitle}>Instruction details</Text>
                  <DetailLine label="Bank / provider" value={text(asRecord(fiatReviewData.instructions)?.bank_name ?? asRecord(fiatReviewData.instructions)?.provider ?? asRecord(fiatReviewData.method)?.name, "--")} />
                  <DetailLine label="Account name" value={text(asRecord(fiatReviewData.instructions)?.account_name, "--")} />
                  <DetailLine label="Account number" value={text(asRecord(fiatReviewData.instructions)?.account_number, "--")} />
                  <DetailLine label="Beneficiary code" value={text(asRecord(fiatReviewData.instructions)?.beneficiary_code, "--")} />
                  <DetailLine label="Checkout link" value={asRecord(fiatReviewData.instructions)?.checkout_url ? "Available" : selectedFiatMethod?.id === "card_payment" ? "Waiting for secure checkout link" : "--"} />
                  <DetailLine label="Processing time" value={text(asRecord(fiatReviewData.method)?.processing_time, "--")} />
                  <DetailLine label="Expires at" value={formatDate(fiatReviewData.expires_at)} />
                  <DetailLine label="Time remaining" value={formatCountdown(fiatReviewData.expires_at)} />
                  <Text style={styles.bodyText}>{text(asRecord(fiatReviewData.instructions)?.narrative ?? asRecord(fiatReviewData.method)?.description, "Follow the funding guidance supplied by ExaEarn before sending money.")}</Text>
                </View>
                {fiatReviewError ? <Banner message={fiatReviewError} /> : null}
                {fiatPaymentReported ? <Banner message={notice || "Payment reported. Waiting for ExaEarn confirmation."} tone="success" /> : null}
                <View style={styles.buttonRow}>
                  <AnimatedPressable onPress={() => setActiveView("fiat-detail")} style={styles.secondaryButton} accessibilityRole="button"><Text style={styles.secondaryButtonText}>Back to details</Text></AnimatedPressable>
                  {asRecord(fiatReviewData.instructions)?.checkout_url ? (
                    <AnimatedPressable onPress={() => void openCheckout()} style={styles.primaryButton} accessibilityRole="button"><Text style={styles.primaryButtonText}>{text(asRecord(fiatReviewData.instructions)?.action_label, "Continue to checkout")}</Text></AnimatedPressable>
                  ) : (
                    <AnimatedPressable onPress={() => void markFiatPaymentSent()} disabled={markPaidLoading || fiatPaymentReported} style={[styles.primaryButton, (markPaidLoading || fiatPaymentReported) ? styles.disabled : null]} accessibilityRole="button">
                      {markPaidLoading ? <ActivityIndicator color="#1d1608" /> : <Text style={styles.primaryButtonText}>{selectedFiatMethod?.id === "card_payment" ? "Waiting for checkout link" : "I've sent payment"}</Text>}
                    </AnimatedPressable>
                  )}
                </View>
              </>
            ) : null}
            {!fiatReviewLoading && !fiatReviewData && fiatReviewError ? <Banner message={fiatReviewError} /> : null}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <AnimatedPressable onPress={onPress} style={[styles.chip, selected ? styles.chipSelected : null]} accessibilityRole="button" accessibilityState={{ selected }}>
      <Text style={[styles.chipText, selected ? styles.chipTextSelected : null]}>{label}</Text>
    </AnimatedPressable>
  );
}

function AssetMark({ symbol, small = false }: { symbol: string; small?: boolean }) {
  const metadata = getAssetMetadata({ currency: symbol });
  return (
    <View style={[styles.assetMark, small ? styles.assetMarkSmall : null, { backgroundColor: metadata.color }]}>
      <Text style={[styles.assetMarkText, small ? styles.assetMarkTextSmall : null]}>{symbol.slice(0, 3)}</Text>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metricCard}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>{value || "--"}</Text></View>;
}

function Safety({ icon, title, body }: { icon: keyof typeof Ionicons.glyphMap; title: string; body: string }) {
  return (
    <View style={styles.safetyCard}>
      <View style={styles.safetyIcon}><Ionicons name={icon} size={17} color="#e2c36e" /></View>
      <View style={styles.safetyCopy}><Text style={styles.safetyTitle}>{title}</Text><Text style={styles.bodyText}>{body}</Text></View>
    </View>
  );
}

function IdentityRow({ label, value, copied, onCopy }: { label: string; value: string; copied: boolean; onCopy: () => void }) {
  return (
    <View style={styles.identityCard}>
      <View style={styles.identityCopy}><Text style={styles.label}>{label}</Text><Text selectable style={styles.identityValue}>{value || "--"}</Text></View>
      <AnimatedPressable onPress={onCopy} disabled={!value || value === "--" || value === "Not available"} style={styles.copyButton} accessibilityRole="button" accessibilityLabel={`Copy ${label}`}>
        <Ionicons name={copied ? "checkmark" : "copy-outline"} size={15} color="#e6d39a" /><Text style={styles.copyText}>{copied ? "Copied" : "Copy"}</Text>
      </AnimatedPressable>
    </View>
  );
}

function truncateMiddle(value: string, head = 9, tail = 8) {
  if (value.length <= head + tail + 3) return value;
  return `${value.slice(0, head)}...${value.slice(-tail)}`;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#05070c" },
  centered: { alignItems: "center", justifyContent: "center", gap: 12 },
  header: { minHeight: 62, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 15, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)", backgroundColor: "#080b12" },
  headerTitle: { flex: 1, color: "#f5f7fa", fontFamily: fonts.display, fontSize: 18, textAlign: "center" },
  systemFont: { fontFamily: fonts.semibold },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  content: { width: "100%", maxWidth: 980, alignSelf: "center", gap: 13, paddingHorizontal: 14, paddingTop: 14 },
  panel: { gap: 12, padding: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", borderRadius: 20, backgroundColor: "#0b0f18" },
  subPanel: { gap: 10, padding: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", borderRadius: 15, backgroundColor: "#080c13" },
  eyebrow: { color: "#8995a5", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.4, textTransform: "uppercase" },
  heading: { color: "#f7f8fa", fontFamily: fonts.display, fontSize: 18 },
  sectionTitle: { color: "#f1f3f5", fontFamily: fonts.semibold, fontSize: 14 },
  bodyText: { color: "#98a5b4", fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  mutedText: { color: "#9ba8b7", fontFamily: fonts.body, fontSize: 9 },
  methodList: { gap: 9, marginTop: 3 },
  methodCard: { minHeight: 74, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 15, backgroundColor: "#111722" },
  methodIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "rgba(209,171,85,0.1)" },
  methodCopy: { flex: 1, gap: 4 },
  methodTitle: { color: "#f2f4f6", fontFamily: fonts.semibold, fontSize: 11 },
  methodDescription: { color: "#929eac", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  disabled: { opacity: 0.45 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chipRow: { flexDirection: "row", gap: 7 },
  chip: { minHeight: 33, justifyContent: "center", paddingHorizontal: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", borderRadius: 18, backgroundColor: "#080c13" },
  chipSelected: { borderColor: "rgba(209,171,85,0.55)", backgroundColor: "rgba(209,171,85,0.12)" },
  chipText: { color: "#a8b3bf", fontFamily: fonts.medium, fontSize: 9 },
  chipTextSelected: { color: "#f4d37d" },
  historyLoading: { marginVertical: 18 },
  historyCard: { gap: 8, padding: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", borderRadius: 13, backgroundColor: "#080c13" },
  historyTop: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 9 },
  historyAsset: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  historyAmount: { color: "#f3f5f7", fontFamily: fonts.semibold, fontSize: 10 },
  historyMeta: { color: "#8390a0", fontFamily: fonts.body, fontSize: 9, marginTop: 3 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 5, borderWidth: 1, borderRadius: 18 },
  statusText: { fontFamily: fonts.medium, fontSize: 8 },
  detailLine: { minHeight: 27, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)" },
  detailValue: { flexShrink: 1, color: "#f1f3f5", fontFamily: fonts.medium, fontSize: 9, textAlign: "right" },
  safetyCard: { flexDirection: "row", gap: 10, padding: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", borderRadius: 13, backgroundColor: "#080c13" },
  safetyIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "rgba(209,171,85,0.1)" },
  safetyCopy: { flex: 1, gap: 4 },
  safetyTitle: { color: "#f1f3f5", fontFamily: fonts.semibold, fontSize: 10 },
  searchBox: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 12, backgroundColor: "#060910" },
  searchInput: { flex: 1, minWidth: 0, color: "#f3f5f7", fontFamily: fonts.body, fontSize: 11 },
  clearButton: { width: 28, height: 32, alignItems: "center", justifyContent: "center" },
  fieldHint: { color: "#778493", fontFamily: fonts.body, fontSize: 9 },
  assetRow: { minHeight: 63, flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)" },
  assetMark: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 13 },
  assetMarkSmall: { width: 29, height: 29, borderRadius: 10 },
  assetMarkText: { color: "#10141a", fontFamily: fonts.semibold, fontSize: 8 },
  assetMarkTextSmall: { fontSize: 7 },
  assetCopy: { flex: 1, minWidth: 0, gap: 3 },
  assetSymbol: { color: "#f2f4f6", fontFamily: fonts.semibold, fontSize: 11 },
  assetName: { color: "#8e9baa", fontFamily: fonts.body, fontSize: 9 },
  assetAmountBox: { alignItems: "flex-end", gap: 3 },
  balanceAmount: { color: "#edf0f3", fontFamily: fonts.medium, fontSize: 9 },
  emptyState: { alignItems: "center", gap: 8, paddingVertical: 18 },
  emptyText: { color: "#909eae", fontFamily: fonts.body, fontSize: 10, lineHeight: 15, textAlign: "center" },
  detailHeadingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  secondaryPill: { minHeight: 34, justifyContent: "center", paddingHorizontal: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 19, backgroundColor: "#121722" },
  secondaryPillText: { color: "#e8d18c", fontFamily: fonts.medium, fontSize: 9 },
  assetSummary: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 9, padding: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", borderRadius: 13, backgroundColor: "#080c13" },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metricCard: { flexGrow: 1, flexBasis: "45%", gap: 5, padding: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", borderRadius: 12, backgroundColor: "#080c13" },
  metricLabel: { color: "#8794a3", fontFamily: fonts.medium, fontSize: 8, textTransform: "uppercase" },
  metricValue: { color: "#f1f3f5", fontFamily: fonts.semibold, fontSize: 10 },
  primaryButton: { minHeight: 46, flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 12, borderRadius: 13, backgroundColor: "#d1ab55" },
  primaryButtonText: { color: "#1d1608", fontFamily: fonts.semibold, fontSize: 10, textAlign: "center" },
  qrCard: { gap: 12, alignItems: "center", padding: 14, borderWidth: 1, borderColor: "rgba(209,171,85,0.25)", borderRadius: 16, backgroundColor: "#10131a" },
  qrFrame: { width: 240, height: 240, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: "#ffffff" },
  label: { color: "#8995a5", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 0.8, textTransform: "uppercase" },
  addressText: { color: "#f4d37d", fontFamily: fonts.medium, fontSize: 10, lineHeight: 16, textAlign: "center" },
  secondaryButton: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 12, backgroundColor: "#111722" },
  secondaryButtonText: { color: "#e4e9ee", fontFamily: fonts.semibold, fontSize: 9, textAlign: "center" },
  memoBox: { width: "100%", gap: 8, padding: 11, borderWidth: 1, borderColor: "rgba(234,179,8,0.22)", borderRadius: 12, backgroundColor: "rgba(234,179,8,0.08)" },
  warningTitle: { color: "#f2d394", fontFamily: fonts.semibold, fontSize: 10 },
  warningText: { color: "#e6ce9c", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  field: { gap: 7 },
  fiatMethodCard: { minHeight: 78, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 14, backgroundColor: "#080c13" },
  methodStatus: { fontFamily: fonts.semibold, fontSize: 8, textTransform: "capitalize" },
  statusAvailable: { color: "#88ddb1" },
  statusUnavailable: { color: "#e0b576" },
  amountInputWrap: { minHeight: 47, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 12, backgroundColor: "#060910" },
  amountInput: { flex: 1, minWidth: 0, color: "#f4f6f8", fontFamily: fonts.semibold, fontSize: 15 },
  warningBox: { gap: 6, padding: 12, borderWidth: 1, borderColor: "rgba(234,179,8,0.22)", borderRadius: 13, backgroundColor: "rgba(234,179,8,0.08)" },
  buttonRow: { flexDirection: "row", gap: 9 },
  banner: { padding: 11, borderWidth: 1, borderRadius: 12 },
  bannerError: { borderColor: "rgba(244,63,94,0.25)", backgroundColor: "rgba(244,63,94,0.08)" },
  bannerSuccess: { borderColor: "rgba(52,211,153,0.25)", backgroundColor: "rgba(52,211,153,0.08)" },
  bannerWarning: { borderColor: "rgba(234,179,8,0.22)", backgroundColor: "rgba(234,179,8,0.08)" },
  bannerText: { color: "#f3d9d9", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  identityCard: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)" },
  identityCopy: { flex: 1, gap: 4 },
  identityValue: { color: "#f1f3f5", fontFamily: fonts.medium, fontSize: 10 },
  copyButton: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 17 },
  copyText: { color: "#e6d39a", fontFamily: fonts.medium, fontSize: 8 },
  loadingCard: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 13, backgroundColor: "#080c13" },
});
