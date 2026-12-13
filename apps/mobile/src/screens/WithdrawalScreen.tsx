import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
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

type Props = {
  fontsReady: boolean;
  onBack: () => void;
  onOpenFiatWithdrawal: () => void;
  onOpenP2P: () => void;
  onOpenTransactions: () => void;
};
type RecordValue = Record<string, unknown>;
type WithdrawType = "on_chain" | "internal";
type WithdrawalNetwork = {
  id: string;
  name: string;
  standard: string;
  fee: string;
  memoRequired: boolean;
  minimumWithdrawal: string;
  estimatedArrival: string;
  status: string;
};
type WithdrawalAsset = {
  symbol: string;
  name: string;
  withdrawableBalance: string;
  withdrawEnabled: boolean;
  internalTransferEnabled: boolean;
  supportedNetworks: WithdrawalNetwork[];
};
type WithdrawalMeta = {
  methods: RecordValue[];
  assets: WithdrawalAsset[];
  recipientTypes: { id: string; label: string; enabled: boolean }[];
  preferredFiatCurrency: string;
  limits: RecordValue;
};

const defaultMethods = [
  { id: "crypto", title: "Crypto Withdrawal", description: "Choose a coin and open its dedicated withdrawal page.", enabled: true },
  { id: "sell_fiat", title: "Fiat Withdrawal", description: "Withdraw fiat from your Funding Wallet to a supported bank or payout destination.", enabled: true },
  { id: "p2p", title: "P2P Trading", description: "Open P2P Sell to sell crypto directly to verified users.", enabled: true },
];

function asRecord(value: unknown): RecordValue | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : null;
}

function unwrap(value: unknown): RecordValue {
  const record = asRecord(value);
  return asRecord(record?.data) || record || {};
}

function asText(value: unknown, fallback = "") {
  return value === null || value === undefined ? fallback : String(value);
}

function toNumber(value: unknown) {
  if (value === null || value === undefined || value === "") return Number.NaN;
  const number = Number(value);
  return Number.isFinite(number) ? number : Number.NaN;
}

function formatAsset(value: unknown, symbol: string) {
  const number = toNumber(value);
  if (!Number.isFinite(number)) return `-- ${symbol}`;
  const digits = number >= 1000 ? 2 : number >= 1 ? 4 : 8;
  return `${number.toLocaleString(undefined, { maximumFractionDigits: digits })} ${symbol}`;
}

function statusText(value: unknown) {
  const raw = asRecord(value);
  return asText(raw?.label ?? value, "Processing").replace(/_/g, " ");
}

function isConfirmedStatus(value: unknown) {
  return ["complete", "completed", "confirmed", "paid", "settled", "success", "successful", "succeeded"]
    .includes(statusText(value).toLowerCase());
}

function normalizeMeta(payload: unknown): WithdrawalMeta {
  const data = unwrap(payload);
  const assets = Array.isArray(data.assets) ? data.assets.map(asRecord).filter((row): row is RecordValue => row !== null) : [];
  const recipientTypes = Array.isArray(data.recipient_types)
    ? data.recipient_types.map(asRecord).filter((row): row is RecordValue => row !== null).map((row) => ({
      id: asText(row.id),
      label: asText(row.label, asText(row.id)),
      enabled: row.enabled !== false,
    }))
    : [];
  return {
    methods: Array.isArray(data.methods) ? data.methods.map(asRecord).filter((row): row is RecordValue => row !== null) : defaultMethods,
    assets: assets.map((row) => ({
      symbol: asText(row.symbol).toUpperCase(),
      name: asText(row.name, asText(row.symbol)),
      withdrawableBalance: asText(row.withdrawableBalance ?? row.availableBalance, "0"),
      withdrawEnabled: row.withdrawEnabled !== false,
      internalTransferEnabled: row.internalTransferEnabled !== false,
      supportedNetworks: Array.isArray(row.supportedNetworks)
        ? row.supportedNetworks.map(asRecord).filter((network): network is RecordValue => network !== null).map((network) => ({
          id: asText(network.id),
          name: asText(network.name, asText(network.id)),
          standard: asText(network.standard),
          fee: asText(network.fee, "0"),
          memoRequired: network.memoRequired === true,
          minimumWithdrawal: asText(network.minimumWithdrawal, "0"),
          estimatedArrival: asText(network.estimatedArrival, "--"),
          status: asText(network.status, "Available"),
        }))
        : [],
    })),
    recipientTypes,
    preferredFiatCurrency: asText(data.preferred_fiat_currency, "NGN"),
    limits: asRecord(data.limits) || {},
  };
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailLine}>
      <Text style={styles.mutedText}>{label}</Text>
      <Text style={styles.detailValue}>{value || "--"}</Text>
    </View>
  );
}

function IconButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <AnimatedPressable onPress={onPress} style={styles.iconButton} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={19} color="#c6ced8" />
    </AnimatedPressable>
  );
}

export default function WithdrawalScreen({ fontsReady, onBack, onOpenFiatWithdrawal, onOpenP2P, onOpenTransactions }: Props) {
  const insets = useSafeAreaInsets();
  const { request } = useAuth();
  const [meta, setMeta] = useState<WithdrawalMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [activeView, setActiveView] = useState<"hub" | "crypto-list" | "crypto-detail" | "submitted">("hub");
  const [selectedAssetSymbol, setSelectedAssetSymbol] = useState("");
  const [hideZeroBalances, setHideZeroBalances] = useState(false);
  const [assetSearch, setAssetSearch] = useState("");
  const [withdrawType, setWithdrawType] = useState<WithdrawType>("on_chain");
  const [network, setNetwork] = useState("");
  const [address, setAddress] = useState("");
  const [memo, setMemo] = useState("");
  const [amount, setAmount] = useState("");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [recipientType, setRecipientType] = useState("email");
  const [recipientValue, setRecipientValue] = useState("");
  const [recipientMatch, setRecipientMatch] = useState<RecordValue | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState("");
  const [preview, setPreview] = useState<RecordValue | null>(null);
  const [previewFor, setPreviewFor] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [previewLoading, setPreviewLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [submission, setSubmission] = useState<RecordValue | null>(null);

  const loadMeta = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const nextMeta = normalizeMeta(await request<unknown>("/api/wallet/withdraw/meta", { method: "GET", timeoutMs: 30000 }));
      setMeta(nextMeta);
      setSelectedAssetSymbol((current) => current && nextMeta.assets.some((asset) => asset.symbol === current)
        ? current
        : nextMeta.assets[0]?.symbol || "");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "We could not load the withdrawal center right now.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [request]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const methods = meta?.methods.length ? meta.methods : defaultMethods;
  const assets = meta?.assets || [];
  const selectedAsset = useMemo(() => assets.find((asset) => asset.symbol === selectedAssetSymbol) || null, [assets, selectedAssetSymbol]);
  const filteredAssets = useMemo(() => {
    const needle = assetSearch.trim().toLowerCase();
    return assets.filter((asset) => {
      if (hideZeroBalances && toNumber(asset.withdrawableBalance) <= 0) return false;
      return !needle || asset.symbol.toLowerCase().includes(needle) || asset.name.toLowerCase().includes(needle);
    });
  }, [assetSearch, assets, hideZeroBalances]);
  const networks = selectedAsset?.supportedNetworks || [];
  const selectedNetwork = useMemo(() => networks.find((item) => item.id === network) || networks[0] || null, [network, networks]);
  const recipientTypes = meta?.recipientTypes.length ? meta.recipientTypes.filter((item) => item.enabled) : [{ id: "email", label: "Email", enabled: true }];
  const currentPreviewKey = `${withdrawType}:${selectedAsset?.symbol || ""}:${withdrawType === "on_chain" ? network : ""}:${amount}`;

  useEffect(() => {
    if (!networks.length) {
      setNetwork("");
      return;
    }
    if (!networks.some((item) => item.id === network)) setNetwork(networks[0].id);
  }, [network, networks]);

  useEffect(() => {
    if (!selectedAsset?.symbol || !amount || !Number.isFinite(toNumber(amount)) || toNumber(amount) <= 0) {
      setPreview(null);
      setPreviewFor("");
      setPreviewError("");
      setPreviewLoading(false);
      return;
    }
    let active = true;
    const requestKey = `${withdrawType}:${selectedAsset.symbol}:${withdrawType === "on_chain" ? network : ""}:${amount}`;
    setPreview(null);
    setPreviewFor("");
    setPreviewLoading(true);
    setPreviewError("");
    const timer = setTimeout(async () => {
      try {
        const payload = unwrap(await request<unknown>("/api/wallet/withdraw/preview", {
          method: "POST",
          body: JSON.stringify({
            flow: withdrawType,
            currency: selectedAsset.symbol,
            amount,
            network: withdrawType === "on_chain" ? network : undefined,
          }),
        }));
        if (active) {
          setPreview(payload);
          setPreviewFor(requestKey);
        }
      } catch (quoteError) {
        if (active) {
          setPreview(null);
          setPreviewError(quoteError instanceof Error ? quoteError.message : "Unable to calculate withdrawal quote.");
        }
      } finally {
        if (active) setPreviewLoading(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [amount, network, request, selectedAsset?.symbol, withdrawType]);

  useEffect(() => {
    if (!recipientValue.trim()) {
      setRecipientMatch(null);
      setLookupError("");
    }
  }, [recipientType, recipientValue]);

  const resetForm = () => {
    setAmount("");
    setAddress("");
    setMemo("");
    setTwoFactorCode("");
    setRecipientValue("");
    setRecipientMatch(null);
    setLookupError("");
    setPreview(null);
    setPreviewFor("");
    setPreviewError("");
  };

  const openMethod = (method: string) => {
    setSuccess("");
    setError("");
    if (method === "crypto") {
      resetForm();
      setActiveView("crypto-list");
    } else if (method === "sell_fiat") {
      onOpenFiatWithdrawal();
    } else if (method === "p2p") {
      onOpenP2P();
    } else {
      setError("This withdrawal method is not available.");
    }
  };

  const changeWithdrawType = (type: WithdrawType) => {
    setWithdrawType(type);
    setPreview(null);
    setPreviewFor("");
    setPreviewError("");
    setRecipientMatch(null);
    setLookupError("");
  };

  const useMaxAmount = () => {
    if (!selectedAsset) return;
    const available = toNumber(selectedAsset.withdrawableBalance);
    const fee = toNumber(preview?.fee ?? selectedNetwork?.fee ?? "0");
    const safeAmount = withdrawType === "internal" ? available : Math.max(available - (Number.isFinite(fee) ? fee : 0), 0);
    setAmount(safeAmount > 0 ? String(safeAmount) : "0");
  };

  const lookupRecipient = async () => {
    if (!recipientValue.trim()) return;
    setLookupBusy(true);
    setLookupError("");
    setRecipientMatch(null);
    try {
      const result = unwrap(await request<unknown>("/api/wallet/withdraw/internal-lookup", {
        method: "POST",
        body: JSON.stringify({ identifier_type: recipientType, identifier: recipientValue.trim() }),
      }));
      if (!result.id || !result.display_name) throw new Error("Recipient verification returned incomplete account details.");
      setRecipientMatch(result);
    } catch (lookupIssue) {
      setLookupError(lookupIssue instanceof Error ? lookupIssue.message : "We could not verify that ExaEarn recipient.");
    } finally {
      setLookupBusy(false);
    }
  };

  const canSubmit = Boolean(
    selectedAsset?.symbol
    && amount.trim()
    && Number.isFinite(toNumber(amount))
    && toNumber(amount) > 0
    && !previewLoading
    && preview
    && previewFor === currentPreviewKey
    && !previewError
    && (withdrawType === "internal"
      ? recipientValue.trim() && recipientMatch
      : network && address.trim() && (!selectedNetwork?.memoRequired || memo.trim())),
  );
  const headerDescription = activeView === "hub"
    ? "Choose a withdrawal route first, then continue into a dedicated page to complete the flow."
    : activeView === "submitted"
      ? "Your withdrawal status is reported by the ExaEarn backend."
      : "Select the asset, review the network or internal transfer details, and confirm securely.";

  const submitWithdrawal = async () => {
    if (!selectedAsset || !canSubmit) return;
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const path = withdrawType === "internal"
        ? "/api/wallet/withdraw/internal-transfer"
        : "/api/wallet/withdraw/on-chain";
      const body = withdrawType === "internal"
        ? {
          currency: selectedAsset.symbol,
          amount,
          identifier_type: recipientType,
          identifier: recipientValue.trim(),
          two_factor_code: twoFactorCode.trim() || undefined,
        }
        : {
          currency: selectedAsset.symbol,
          network,
          address: address.trim(),
          amount,
          memo: memo.trim() || undefined,
          two_factor_code: twoFactorCode.trim() || undefined,
        };
      const result = unwrap(await request<unknown>(path, { method: "POST", body: JSON.stringify(body) }));
      if (!result.reference) throw new Error("Withdrawal response did not include a reference; verify the transaction history before retrying.");
      setSubmission({
        reference: result.reference,
        status: result.status,
        currency: selectedAsset.symbol,
        amount: preview?.amount ?? amount,
        fee: preview?.fee ?? "0",
        amount_received: result.amount_received ?? preview?.amount_received ?? amount,
        recipient: withdrawType === "internal" ? recipientMatch?.display_name : address.trim(),
        network: withdrawType === "internal" ? "ExaEarn" : selectedNetwork?.name,
        kind: withdrawType,
      });
      setConfirmVisible(false);
      setActiveView("submitted");
      resetForm();
      await loadMeta(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "We could not submit this withdrawal safely.");
      setConfirmVisible(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.fill}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <View style={styles.headerRow}>
          <AnimatedPressable
            onPress={activeView === "hub" ? onBack : activeView === "submitted" ? onBack : () => setActiveView(activeView === "crypto-detail" ? "crypto-list" : "hub")}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel={activeView === "hub" || activeView === "submitted" ? "Back" : "Back to withdrawal methods"}
          >
            <Ionicons name="arrow-back" size={20} color="#eef2f6" />
          </AnimatedPressable>
          <Text style={[styles.title, !fontsReady ? styles.systemFont : null]} accessibilityRole="header">
            {activeView === "submitted" ? "Withdrawal status" : "Withdraw"}
          </Text>
          <View style={styles.headerActions}>
            <IconButton icon="receipt-outline" label="Transaction history" onPress={onOpenTransactions} />
            <AnimatedPressable onPress={() => void loadMeta(true)} disabled={refreshing} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Refresh withdrawal options">
              {refreshing || (loading && !meta) ? <ActivityIndicator size="small" color="#c6ced8" /> : <Ionicons name="refresh-outline" size={19} color="#c6ced8" />}
            </AnimatedPressable>
          </View>
        </View>
        <View style={styles.headerMeta}>
          <Text style={styles.headerDescription}>{headerDescription}</Text>
          <View style={styles.headerBadge}>
            <Ionicons name="shield-checkmark-outline" size={12} color="#efd781" />
            <Text style={styles.headerBadgeText}>Exchange-grade flow</Text>
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(28, insets.bottom + 24) }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadMeta(true)} tintColor="#f4d37d" />}
      >
        {error ? <Banner text={error} tone="error" /> : null}
        {success ? <Banner text={success} tone="success" /> : null}

        {loading && !meta ? (
          <View style={[styles.panel, styles.loadingPanel]}>
            <ActivityIndicator size="small" color="#efd781" />
            <Text style={styles.mutedText}>Loading withdrawal options…</Text>
          </View>
        ) : null}

        {activeView === "hub" && meta ? (
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>Withdrawal Center</Text>
            <Text style={styles.heading}>Choose how you want to withdraw</Text>
            <Text style={styles.bodyText}>Crypto withdrawals, fiat payouts, and P2P sell flows now open as dedicated exchange-grade pages.</Text>
            <View style={styles.methodList}>
              {methods.map((method) => {
                const methodId = asText(method.id);
                const title = methodId === "sell_fiat" ? "Fiat Withdrawal" : asText(method.title, "Withdrawal method");
                const icon = methodId === "crypto" ? "wallet-outline" : methodId === "sell_fiat" ? "business-outline" : "people-outline";
                return (
                  <AnimatedPressable
                    key={methodId}
                    onPress={() => openMethod(methodId)}
                    disabled={method.enabled === false}
                    style={[styles.methodCard, method.enabled === false ? styles.disabled : null]}
                    accessibilityRole="button"
                    accessibilityLabel={`${title}. ${asText(method.description)}`}
                  >
                    <View style={styles.methodIcon}><Ionicons name={icon} size={21} color="#e2c36e" /></View>
                    <View style={styles.methodCopy}>
                      <Text style={styles.methodTitle}>{title}</Text>
                      <Text style={styles.methodDescription}>{methodId === "p2p" ? "Open P2P Sell to sell crypto directly to verified users." : asText(method.description)}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={17} color="#7f8b9b" />
                  </AnimatedPressable>
                );
              })}
            </View>
          </View>
        ) : null}
        {activeView === "hub" && !meta && !loading ? (
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>Withdrawal Center</Text>
            <Text style={styles.heading}>Withdrawal options unavailable</Text>
            <Text style={styles.bodyText}>We could not load supported withdrawal routes. Try again before continuing.</Text>
            <AnimatedPressable onPress={() => void loadMeta()} style={styles.retryButton} accessibilityRole="button">
              <Text style={styles.retryText}>Retry</Text>
            </AnimatedPressable>
          </View>
        ) : null}

        {activeView === "crypto-list" ? (
          <View style={styles.panel}>
            <Text style={styles.eyebrow}>Crypto Withdrawal</Text>
            <Text style={styles.heading}>Choose a coin to open its withdrawal page</Text>
            <AnimatedPressable onPress={() => setHideZeroBalances((value) => !value)} style={styles.checkboxRow} accessibilityRole="checkbox" accessibilityState={{ checked: hideZeroBalances }}>
              <View style={[styles.checkbox, hideZeroBalances ? styles.checkboxOn : null]}>{hideZeroBalances ? <Ionicons name="checkmark" size={12} color="#151108" /> : null}</View>
              <Text style={styles.mutedText}>Hide zero balances</Text>
            </AnimatedPressable>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={17} color="#7f8b9b" />
              <TextInput value={assetSearch} onChangeText={setAssetSearch} placeholder="Search asset" placeholderTextColor="#718091" style={styles.textInput} />
              {assetSearch ? <AnimatedPressable onPress={() => setAssetSearch("")} style={styles.clearButton} accessibilityRole="button" accessibilityLabel="Clear asset search"><Ionicons name="close" size={16} color="#aeb9c6" /></AnimatedPressable> : null}
            </View>
            {filteredAssets.map((asset) => {
              const metadata = getAssetMetadata({ currency: asset.symbol });
              return (
                <AnimatedPressable
                  key={asset.symbol}
                  onPress={() => {
                    setSelectedAssetSymbol(asset.symbol);
                    setWithdrawType("on_chain");
                    setNetwork(asset.supportedNetworks[0]?.id || "");
                    resetForm();
                    setActiveView("crypto-detail");
                  }}
                  style={styles.assetCard}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${asset.name}, available ${formatAsset(asset.withdrawableBalance, asset.symbol)}`}
                >
                  <View style={[styles.assetMark, { backgroundColor: metadata.color }]}><Text style={styles.assetMarkText}>{asset.symbol.slice(0, 3)}</Text></View>
                  <View style={styles.assetCopy}><Text style={styles.assetSymbol}>{asset.symbol}</Text><Text style={styles.assetName}>{asset.name}</Text></View>
                  <View style={styles.assetBalance}><Text style={styles.assetAmount}>{formatAsset(asset.withdrawableBalance, asset.symbol)}</Text><Text style={styles.assetName}>Available</Text></View>
                </AnimatedPressable>
              );
            })}
            {!filteredAssets.length ? <EmptyState title="No withdrawable assets found" body="Try another search or check your available wallet balance." /> : null}
          </View>
        ) : null}

        {activeView === "crypto-detail" && selectedAsset ? (
          <View style={styles.detailLayout}>
            <View style={styles.panel}>
              <Text style={styles.eyebrow}>Selected asset</Text>
              <View style={styles.detailHeadingRow}>
                <View><Text style={styles.heading}>{selectedAsset.symbol} withdrawal</Text><Text style={styles.bodyText}>{selectedAsset.name}</Text></View>
                <AnimatedPressable onPress={() => setActiveView("crypto-list")} style={styles.changeButton} accessibilityRole="button"><Text style={styles.changeText}>Change asset</Text></AnimatedPressable>
              </View>
              <View style={styles.modeButtons}>
                <ModeButton selected={withdrawType === "on_chain"} title="Crypto withdrawal" body="Send to an external blockchain address." icon="globe-outline" onPress={() => changeWithdrawType("on_chain")} />
                <ModeButton selected={withdrawType === "internal"} title="Send to ExaEarn user" body="Transfer instantly within ExaEarn." icon="people-outline" onPress={() => changeWithdrawType("internal")} />
              </View>
            </View>

            {withdrawType === "on_chain" ? (
              <View style={styles.panel}>
                <Text style={styles.eyebrow}>Withdrawal details</Text>
                <Text style={styles.sectionTitle}>External wallet transfer</Text>
                <Field label="Address">
                  <TextInput value={address} onChangeText={setAddress} placeholder="Enter or paste withdrawal address" placeholderTextColor="#718091" style={styles.fieldInput} autoCapitalize="none" autoCorrect={false} />
                </Field>
                <Field label="Network">
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {networks.map((item) => (
                      <AnimatedPressable key={item.id} onPress={() => setNetwork(item.id)} style={[styles.chip, network === item.id ? styles.chipSelected : null]} accessibilityRole="button" accessibilityState={{ selected: network === item.id }}>
                        <Text style={[styles.chipText, network === item.id ? styles.chipTextSelected : null]}>{item.name} ({item.standard})</Text>
                      </AnimatedPressable>
                    ))}
                  </ScrollView>
                </Field>
                <Field label="Amount">
                  <View style={styles.amountRow}>
                    <TextInput value={amount} onChangeText={setAmount} placeholder="0.00" placeholderTextColor="#718091" keyboardType="decimal-pad" style={styles.amountInput} />
                    <AnimatedPressable onPress={useMaxAmount} style={styles.maxButton} accessibilityRole="button"><Text style={styles.maxText}>MAX</Text></AnimatedPressable>
                  </View>
                  <Text style={styles.fieldHint}>Available: {formatAsset(selectedAsset.withdrawableBalance, selectedAsset.symbol)}</Text>
                </Field>
                {selectedNetwork?.memoRequired ? (
                  <Field label="Destination tag / memo">
                    <TextInput value={memo} onChangeText={setMemo} placeholder="Enter required memo or destination tag" placeholderTextColor="#718091" style={styles.fieldInput} />
                  </Field>
                ) : null}
                <Field label="Security code (if enabled)">
                  <TextInput value={twoFactorCode} onChangeText={setTwoFactorCode} placeholder="Enter 2FA or security code" placeholderTextColor="#718091" style={styles.fieldInput} keyboardType="number-pad" secureTextEntry />
                </Field>
              </View>
            ) : (
              <View style={styles.panel}>
                <Text style={styles.eyebrow}>Transfer details</Text>
                <Text style={styles.sectionTitle}>Send to another ExaEarn user</Text>
                <Text style={styles.formLabel}>Recipient type</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {recipientTypes.map((type) => (
                    <AnimatedPressable key={type.id} onPress={() => { setRecipientType(type.id); setRecipientMatch(null); setLookupError(""); }} style={[styles.chip, recipientType === type.id ? styles.chipSelected : null]} accessibilityRole="button" accessibilityState={{ selected: recipientType === type.id }}>
                      <Text style={[styles.chipText, recipientType === type.id ? styles.chipTextSelected : null]}>{type.label}</Text>
                    </AnimatedPressable>
                  ))}
                </ScrollView>
                <Field label="Recipient">
                  <View style={styles.amountRow}>
                    <TextInput value={recipientValue} onChangeText={(value) => { setRecipientValue(value); setRecipientMatch(null); }} placeholder={`Enter recipient ${recipientType.replace("_", " ")}`} placeholderTextColor="#718091" style={styles.amountInput} autoCapitalize="none" autoCorrect={false} />
                    <AnimatedPressable onPress={() => void lookupRecipient()} disabled={lookupBusy || !recipientValue.trim()} style={[styles.verifyButton, lookupBusy || !recipientValue.trim() ? styles.disabled : null]} accessibilityRole="button">
                      {lookupBusy ? <ActivityIndicator size="small" color="#f4d37d" /> : <Text style={styles.verifyText}>Verify</Text>}
                    </AnimatedPressable>
                  </View>
                </Field>
                {lookupError ? <Banner text={lookupError} tone="error" /> : null}
                {recipientMatch ? (
                  <View style={styles.recipientCard}>
                    <Text style={styles.recipientTitle}>Recipient confirmed</Text>
                    <Text style={styles.recipientName}>{asText(recipientMatch.display_name)}</Text>
                    <Text style={styles.recipientMeta}>{asText(recipientMatch.exaearn_id)} · {asText(recipientMatch.masked_email)}</Text>
                  </View>
                ) : null}
                <Field label="Amount">
                  <View style={styles.amountRow}>
                    <TextInput value={amount} onChangeText={setAmount} placeholder="0.00" placeholderTextColor="#718091" keyboardType="decimal-pad" style={styles.amountInput} />
                    <AnimatedPressable onPress={useMaxAmount} style={styles.maxButton} accessibilityRole="button"><Text style={styles.maxText}>MAX</Text></AnimatedPressable>
                  </View>
                  <Text style={styles.fieldHint}>Available: {formatAsset(selectedAsset.withdrawableBalance, selectedAsset.symbol)}</Text>
                </Field>
                <Field label="Security code (if enabled)">
                  <TextInput value={twoFactorCode} onChangeText={setTwoFactorCode} placeholder="Enter 2FA or security code" placeholderTextColor="#718091" style={styles.fieldInput} keyboardType="number-pad" secureTextEntry />
                </Field>
              </View>
            )}

            <View style={styles.panel}>
              <Text style={styles.eyebrow}>Summary</Text>
              <Text style={styles.sectionTitle}>{withdrawType === "internal" ? "Internal Transfer" : `${selectedAsset.symbol} On-Chain`}</Text>
              <DetailLine label="Available" value={formatAsset(selectedAsset.withdrawableBalance, selectedAsset.symbol)} />
              {withdrawType === "on_chain"
                ? <DetailLine label="Network" value={selectedNetwork ? `${selectedNetwork.name} (${selectedNetwork.standard})` : "Select network"} />
                : <DetailLine label="Recipient" value={asText(recipientMatch?.display_name, "Verify recipient")} />}
              <DetailLine label={withdrawType === "internal" ? "Transfer fee" : "Network fee"} value={previewLoading ? "Calculating…" : formatAsset(preview?.fee ?? (withdrawType === "internal" ? "0" : selectedNetwork?.fee), selectedAsset.symbol)} />
              <DetailLine label="Amount received" value={previewLoading ? "Calculating…" : formatAsset(preview?.amount_received ?? amount, selectedAsset.symbol)} />
              <DetailLine label="Daily limit" value={formatAsset(meta?.limits.daily_limit ?? meta?.limits.max_per_request, selectedAsset.symbol)} />
              {previewError ? <Text style={styles.inlineError} accessibilityRole="alert">{previewError}</Text> : null}
              <View style={styles.securityWarning}>
                <Text style={styles.warningTitle}>Security note</Text>
                <Text style={styles.warningText}>Funds sent to the wrong address or network may be permanently lost. Check every detail before confirming.</Text>
              </View>
              <AnimatedPressable onPress={() => setConfirmVisible(true)} disabled={!canSubmit || submitting} style={[styles.primaryButton, (!canSubmit || submitting) ? styles.disabled : null]} accessibilityRole="button">
                {submitting ? <ActivityIndicator color="#1d1608" /> : <Text style={styles.primaryButtonText}>{withdrawType === "internal" ? "Review transfer" : "Review withdrawal"}</Text>}
              </AnimatedPressable>
            </View>
          </View>
        ) : null}

        {activeView === "submitted" && submission ? (
          <View style={styles.panel}>
            <View style={[styles.successIcon, !isConfirmedStatus(submission.status) ? styles.pendingIcon : null]}>
              <Ionicons name={isConfirmedStatus(submission.status) ? "checkmark" : "time-outline"} size={27} color={isConfirmedStatus(submission.status) ? "#06140e" : "#1d1608"} />
            </View>
            <Text style={styles.heading}>
              {submission.kind === "internal"
                ? isConfirmedStatus(submission.status) ? "Transfer completed" : "Transfer processing"
                : isConfirmedStatus(submission.status) ? "Withdrawal completed" : "Withdrawal submitted"}
            </Text>
            <Text style={styles.bodyText}>The backend reports this request as {statusText(submission.status).toLowerCase()}. Check transaction history for subsequent status updates.</Text>
            <DetailLine label="Reference" value={asText(submission.reference)} />
            <DetailLine label="Status" value={statusText(submission.status)} />
            <DetailLine label="Recipient" value={asText(submission.recipient)} />
            <DetailLine label="Network" value={asText(submission.network)} />
            <DetailLine label="Amount" value={formatAsset(submission.amount, asText(submission.currency))} />
            <DetailLine label="Fee" value={formatAsset(submission.fee, asText(submission.currency))} />
            <DetailLine label="Amount received" value={formatAsset(submission.amount_received, asText(submission.currency))} />
            <AnimatedPressable onPress={onOpenTransactions} style={styles.secondaryButton} accessibilityRole="button"><Text style={styles.secondaryButtonText}>View transaction history</Text></AnimatedPressable>
            <AnimatedPressable onPress={onBack} style={styles.primaryButton} accessibilityRole="button"><Text style={styles.primaryButtonText}>Back to wallet</Text></AnimatedPressable>
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={confirmVisible} transparent animationType="fade" onRequestClose={() => setConfirmVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>{withdrawType === "internal" ? "Confirm transfer" : "Confirm withdrawal"}</Text>
            <Text style={styles.confirmBody}>Review the destination and amount carefully. This action cannot be undone.</Text>
            <DetailLine label="Asset" value={selectedAsset?.symbol || "--"} />
            <DetailLine label="Destination" value={withdrawType === "internal" ? asText(recipientMatch?.display_name) : address.trim()} />
            <DetailLine label="Network" value={withdrawType === "internal" ? "ExaEarn" : `${selectedNetwork?.name || ""} (${selectedNetwork?.standard || ""})`} />
            <DetailLine label="Amount" value={formatAsset(preview?.amount ?? amount, selectedAsset?.symbol || "")} />
            <DetailLine label="Fee" value={formatAsset(preview?.fee ?? (withdrawType === "internal" ? "0" : selectedNetwork?.fee), selectedAsset?.symbol || "")} />
            {error ? <Banner text={error} tone="error" /> : null}
            <View style={styles.confirmActions}>
              <AnimatedPressable onPress={() => setConfirmVisible(false)} disabled={submitting} style={styles.secondaryButton} accessibilityRole="button"><Text style={styles.secondaryButtonText}>Cancel</Text></AnimatedPressable>
              <AnimatedPressable onPress={() => void submitWithdrawal()} disabled={submitting || !canSubmit} style={[styles.primaryButton, submitting ? styles.disabled : null]} accessibilityRole="button">
                {submitting ? <ActivityIndicator color="#1d1608" /> : <Text style={styles.primaryButtonText}>Submit securely</Text>}
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ModeButton({ selected, title, body, icon, onPress }: { selected: boolean; title: string; body: string; icon: keyof typeof Ionicons.glyphMap; onPress: () => void }) {
  return (
    <AnimatedPressable onPress={onPress} style={[styles.modeButton, selected ? styles.modeButtonSelected : null]} accessibilityRole="button" accessibilityState={{ selected }}>
      <View style={styles.modeIcon}><Ionicons name={icon} size={18} color={selected ? "#f4d37d" : "#c6ced8"} /></View>
      <View style={styles.modeCopy}><Text style={styles.modeTitle}>{title}</Text><Text style={styles.modeBody}>{body}</Text></View>
      <Ionicons name="chevron-forward" size={15} color="#7f8b9b" />
    </AnimatedPressable>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <View style={styles.field}><Text style={styles.formLabel}>{label}</Text>{children}</View>;
}

function Banner({ text, tone }: { text: string; tone: "error" | "success" }) {
  return (
    <View style={[styles.banner, tone === "success" ? styles.bannerSuccess : styles.bannerError]} accessibilityRole="alert">
      <Text style={styles.bannerText}>{text}</Text>
    </View>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return <View style={styles.emptyState}><Ionicons name="alert-circle-outline" size={26} color="#677487" /><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.mutedText}>{body}</Text></View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#08090b" },
  header: { paddingHorizontal: 15, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: "rgba(226,232,240,0.13)", backgroundColor: "#14171b" },
  headerRow: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { flex: 1, color: "#f5f7fa", fontFamily: fonts.display, fontSize: 18, textAlign: "center" },
  systemFont: { fontFamily: fonts.semibold },
  headerMeta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 5, paddingLeft: 48 },
  headerDescription: { flex: 1, minWidth: 180, color: "#87909f", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  headerBadge: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderWidth: 1, borderColor: "rgba(214,178,75,0.46)", borderRadius: 18, backgroundColor: "rgba(214,178,75,0.1)" },
  headerBadgeText: { color: "#efd781", fontFamily: fonts.semibold, fontSize: 9 },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 2 },
  content: { width: "100%", maxWidth: 980, alignSelf: "center", gap: 13, paddingHorizontal: 14, paddingTop: 14 },
  panel: { gap: 11, padding: 15, borderWidth: 1, borderColor: "rgba(226,232,240,0.13)", borderRadius: 20, backgroundColor: "#14171b" },
  loadingPanel: { alignItems: "center", justifyContent: "center", minHeight: 115 },
  eyebrow: { color: "#8995a5", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.5, textTransform: "uppercase" },
  heading: { color: "#f7f8fa", fontFamily: fonts.display, fontSize: 18 },
  sectionTitle: { color: "#f1f3f5", fontFamily: fonts.semibold, fontSize: 15 },
  bodyText: { color: "#909eae", fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  mutedText: { color: "#9ba8b7", fontFamily: fonts.body, fontSize: 10 },
  methodList: { gap: 9, marginTop: 5 },
  methodCard: { minHeight: 76, flexDirection: "row", alignItems: "center", gap: 11, padding: 12, borderWidth: 1, borderColor: "rgba(226,232,240,0.13)", borderRadius: 16, backgroundColor: "#181c22" },
  methodIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: "rgba(209,171,85,0.1)" },
  methodCopy: { flex: 1, gap: 4 },
  methodTitle: { color: "#f2f4f6", fontFamily: fonts.semibold, fontSize: 12 },
  methodDescription: { color: "#929eac", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  retryButton: { minHeight: 34, alignItems: "center", justifyContent: "center", alignSelf: "flex-start", paddingHorizontal: 12, borderWidth: 1, borderColor: "rgba(214,178,75,0.46)", borderRadius: 10, backgroundColor: "rgba(214,178,75,0.1)" },
  retryText: { color: "#efd781", fontFamily: fonts.semibold, fontSize: 10 },
  disabled: { opacity: 0.45 },
  checkboxRow: { minHeight: 38, flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start" },
  checkbox: { width: 16, height: 16, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#667384", borderRadius: 4 },
  checkboxOn: { borderColor: "#f4d37d", backgroundColor: "#f4d37d" },
  searchBox: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 11, borderWidth: 1, borderColor: "rgba(226,232,240,0.13)", borderRadius: 12, backgroundColor: "#111419" },
  textInput: { flex: 1, minWidth: 0, color: "#f3f5f7", fontFamily: fonts.body, fontSize: 11 },
  clearButton: { width: 28, height: 32, alignItems: "center", justifyContent: "center" },
  assetCard: { minHeight: 67, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)" },
  assetMark: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 13 },
  assetMarkText: { color: "#10141a", fontFamily: fonts.semibold, fontSize: 9 },
  assetCopy: { flex: 1, minWidth: 0, gap: 3 },
  assetSymbol: { color: "#f3f5f7", fontFamily: fonts.semibold, fontSize: 12 },
  assetName: { color: "#8592a1", fontFamily: fonts.body, fontSize: 9 },
  assetBalance: { alignItems: "flex-end", gap: 3 },
  assetAmount: { color: "#f3f5f7", fontFamily: fonts.medium, fontSize: 10 },
  detailLayout: { gap: 12 },
  detailHeadingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  changeButton: { minHeight: 34, justifyContent: "center", paddingHorizontal: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 20, backgroundColor: "#121722" },
  changeText: { color: "#e8d18c", fontFamily: fonts.medium, fontSize: 9 },
  modeButtons: { gap: 8, marginTop: 3 },
  modeButton: { minHeight: 67, flexDirection: "row", alignItems: "center", gap: 9, padding: 10, borderWidth: 1, borderColor: "rgba(226,232,240,0.13)", borderRadius: 14, backgroundColor: "#111419" },
  modeButtonSelected: { borderColor: "rgba(214,178,75,0.46)", backgroundColor: "rgba(214,178,75,0.1)" },
  modeIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "rgba(255,255,255,0.04)" },
  modeCopy: { flex: 1, gap: 3 },
  modeTitle: { color: "#f2f4f6", fontFamily: fonts.semibold, fontSize: 10 },
  modeBody: { color: "#929eac", fontFamily: fonts.body, fontSize: 9 },
  field: { gap: 6, marginTop: 4 },
  formLabel: { color: "#8995a5", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 0.8, textTransform: "uppercase" },
  fieldInput: { minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderColor: "rgba(226,232,240,0.13)", borderRadius: 12, backgroundColor: "#111419", color: "#f4f6f8", fontFamily: fonts.body, fontSize: 11 },
  chipRow: { flexDirection: "row", gap: 6 },
  chip: { minHeight: 34, justifyContent: "center", paddingHorizontal: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", borderRadius: 10, backgroundColor: "#080c13" },
  chipSelected: { borderColor: "rgba(214,178,75,0.46)", backgroundColor: "rgba(214,178,75,0.1)" },
  chipText: { color: "#a8b3bf", fontFamily: fonts.medium, fontSize: 9 },
  chipTextSelected: { color: "#f4d37d" },
  amountRow: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, borderWidth: 1, borderColor: "rgba(226,232,240,0.13)", borderRadius: 12, backgroundColor: "#111419" },
  amountInput: { flex: 1, minWidth: 0, color: "#f4f6f8", fontFamily: fonts.medium, fontSize: 12 },
  maxButton: { minHeight: 29, justifyContent: "center", paddingHorizontal: 9, borderWidth: 1, borderColor: "rgba(214,178,75,0.46)", borderRadius: 16, backgroundColor: "rgba(214,178,75,0.1)" },
  maxText: { color: "#efd781", fontFamily: fonts.semibold, fontSize: 9 },
  fieldHint: { color: "#778493", fontFamily: fonts.body, fontSize: 9 },
  verifyButton: { minWidth: 58, minHeight: 33, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, borderRadius: 10, backgroundColor: "#1d2732" },
  verifyText: { color: "#e5d7aa", fontFamily: fonts.semibold, fontSize: 9 },
  recipientCard: { gap: 4, padding: 11, borderWidth: 1, borderColor: "rgba(75,211,154,0.25)", borderRadius: 12, backgroundColor: "rgba(75,211,154,0.08)" },
  recipientTitle: { color: "#86dfb5", fontFamily: fonts.semibold, fontSize: 10 },
  recipientName: { color: "#eff7f3", fontFamily: fonts.medium, fontSize: 11 },
  recipientMeta: { color: "#9ccab4", fontFamily: fonts.body, fontSize: 9 },
  detailLine: { minHeight: 29, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)" },
  detailValue: { flexShrink: 1, color: "#f1f3f5", fontFamily: fonts.medium, fontSize: 10, textAlign: "right" },
  inlineError: { color: "#ff9ba2", fontFamily: fonts.body, fontSize: 9 },
  securityWarning: { gap: 5, marginTop: 4, padding: 11, borderWidth: 1, borderColor: "rgba(234,179,8,0.22)", borderRadius: 12, backgroundColor: "rgba(234,179,8,0.08)" },
  warningTitle: { color: "#f2d394", fontFamily: fonts.semibold, fontSize: 10 },
  warningText: { color: "#e6ce9c", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  primaryButton: { minHeight: 46, alignItems: "center", justifyContent: "center", marginTop: 4, paddingHorizontal: 12, borderRadius: 13, backgroundColor: "#d1ab55" },
  primaryButtonText: { color: "#1d1608", fontFamily: fonts.semibold, fontSize: 11 },
  secondaryButton: { minHeight: 44, flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 12, backgroundColor: "#111722" },
  secondaryButtonText: { color: "#e4e9ee", fontFamily: fonts.semibold, fontSize: 10 },
  banner: { padding: 11, borderWidth: 1, borderRadius: 12 },
  bannerError: { borderColor: "rgba(244,63,94,0.25)", backgroundColor: "rgba(244,63,94,0.08)" },
  bannerSuccess: { borderColor: "rgba(52,211,153,0.25)", backgroundColor: "rgba(52,211,153,0.08)" },
  bannerText: { color: "#f3d9d9", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  emptyState: { alignItems: "center", gap: 8, paddingVertical: 28 },
  emptyTitle: { color: "#e5e9ed", fontFamily: fonts.semibold, fontSize: 11 },
  successIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", alignSelf: "center", borderRadius: 24, backgroundColor: "#58d99f" },
  pendingIcon: { backgroundColor: "#efd781" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.72)", padding: 12 },
  confirmCard: { gap: 8, padding: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 20, backgroundColor: "#0b0f18" },
  confirmTitle: { color: "#f5f7fa", fontFamily: fonts.display, fontSize: 17 },
  confirmBody: { color: "#9ba8b7", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  confirmActions: { flexDirection: "row", gap: 9, marginTop: 7 },
});
