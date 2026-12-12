import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type SendScreenProps = {
  fontsReady: boolean;
  initialAsset?: string | null;
  onBack: () => void;
};

type SendView = "methods" | "details" | "review" | "result";
type RecipientTypeId = "email" | "exaearn_id" | "username";
type SendAsset = {
  symbol: string;
  name: string;
  availableBalance: string;
  decimals: number;
};
type RecipientType = { id: RecipientTypeId; label: string };
type SendMeta = { assets: SendAsset[]; recipientTypes: RecipientType[] };
type VerifiedRecipient = {
  recipientToken: string;
  displayName: string;
  exaEarnId: string;
  maskedEmail: string;
};
type TransferPreview = {
  currency: string;
  amount: string;
  fee: string;
  total: string;
  availableBalance: string;
};
type TransferNotice = {
  reference: string;
  status: string;
  amount: string;
  currency: string;
};

const SEND_METHODS = [
  {
    id: "internal",
    title: "Send to ExaEarn user",
    description: "Send directly to a verified ExaEarn account. No network fee.",
    icon: "person-outline" as const,
    enabled: true,
  },
  {
    id: "external",
    title: "Send to external wallet",
    description: "External wallet dispatch is not currently configured.",
    icon: "arrow-up-outline" as const,
    enabled: false,
  },
  {
    id: "cross_chain",
    title: "Cross-chain transfer",
    description: "No supported bridge route is currently configured.",
    icon: "link-outline" as const,
    enabled: false,
  },
];

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function textField(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== "string" && typeof value !== "number") {
    throw new Error(`The send service returned an invalid ${key} value.`);
  }
  return String(value);
}

function responseData(payload: unknown): Record<string, unknown> {
  const envelope = asRecord(payload);
  const data = asRecord(envelope?.data);
  if (data) return data;
  if (envelope) return envelope;
  throw new Error("The send service returned an invalid response.");
}

function parseSendMeta(payload: unknown): SendMeta {
  const data = responseData(payload);
  if (!Array.isArray(data.assets) || !Array.isArray(data.recipient_types)) {
    throw new Error("The send service did not return available assets and recipient types.");
  }

  const assets = data.assets.map((value): SendAsset => {
    const row = asRecord(value);
    if (!row) throw new Error("The send service returned an invalid wallet asset.");
    const symbol = textField(row, "symbol").toUpperCase();
    const decimals = Number(row.decimals);
    return {
      symbol,
      name: typeof row.name === "string" && row.name.trim() ? row.name : symbol,
      availableBalance: textField(row, "available_balance"),
      decimals: Number.isInteger(decimals) && decimals >= 0 ? decimals : 8,
    };
  });

  const recipientTypes = data.recipient_types.flatMap((value): RecipientType[] => {
    const row = asRecord(value);
    if (!row) return [];
    const id = row.id;
    if (id !== "email" && id !== "exaearn_id" && id !== "username") return [];
    return [{ id, label: typeof row.label === "string" && row.label.trim() ? row.label : id }];
  });
  if (!recipientTypes.length) {
    throw new Error("The send service did not return supported recipient types.");
  }

  return { assets, recipientTypes };
}

function parseVerifiedRecipient(payload: unknown): VerifiedRecipient {
  const data = responseData(payload);
  return {
    recipientToken: textField(data, "recipient_token"),
    displayName: textField(data, "display_name"),
    exaEarnId: textField(data, "exaearn_id"),
    maskedEmail: textField(data, "masked_email"),
  };
}

function parseTransferPreview(payload: unknown): TransferPreview {
  const data = responseData(payload);
  return {
    currency: textField(data, "currency").toUpperCase(),
    amount: textField(data, "amount"),
    fee: textField(data, "fee"),
    total: textField(data, "total"),
    availableBalance: textField(data, "available_balance"),
  };
}

function parseTransferNotice(payload: unknown): TransferNotice {
  const data = responseData(payload);
  return {
    reference: textField(data, "reference"),
    status: textField(data, "status"),
    amount: textField(data, "amount"),
    currency: textField(data, "currency").toUpperCase(),
  };
}

function errorText(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function formatAmount(value: string, currency: string) {
  return `${value} ${currency}`;
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryLine}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

export default function SendScreen({ fontsReady, initialAsset, onBack }: SendScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { request } = useAuth();
  const shellWidth = Math.min(width - 32, 1000);
  const [view, setView] = useState<SendView>("methods");
  const [meta, setMeta] = useState<SendMeta | null>(null);
  const [asset, setAsset] = useState("");
  const [recipientType, setRecipientType] = useState<RecipientTypeId>("email");
  const [recipient, setRecipient] = useState("");
  const [verifiedRecipient, setVerifiedRecipient] = useState<VerifiedRecipient | null>(null);
  const [amount, setAmount] = useState("");
  const [preview, setPreview] = useState<TransferPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<TransferNotice | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const selectedAsset = useMemo(
    () => meta?.assets.find((item) => item.symbol === asset) ?? null,
    [asset, meta],
  );
  const previewMatches = Boolean(
    selectedAsset
      && preview
      && preview.currency === selectedAsset.symbol
      && Number(preview.amount) === Number(amount),
  );
  const canReview = Boolean(
    selectedAsset
      && verifiedRecipient?.recipientToken
      && previewMatches
      && Number(amount) > 0
      && Number(amount) <= Number(selectedAsset.availableBalance),
  );

  const loadMeta = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const nextMeta = parseSendMeta(await request<unknown>("/api/wallet/send/meta", {
        method: "GET",
        timeoutMs: 20000,
      }));
      setMeta(nextMeta);
      setAsset((current) => {
        if (nextMeta.assets.some((item) => item.symbol === current)) return current;
        if (initialAsset && nextMeta.assets.some((item) => item.symbol === initialAsset.toUpperCase())) {
          return initialAsset.toUpperCase();
        }
        return nextMeta.assets[0]?.symbol ?? "";
      });
      setRecipientType((current) => (
        nextMeta.recipientTypes.some((item) => item.id === current)
          ? current
          : nextMeta.recipientTypes[0]?.id ?? "email"
      ));
    } catch (loadError) {
      setMeta(null);
      setAsset("");
      setError(errorText(loadError, "We could not load your current wallet balances."));
    } finally {
      setLoading(false);
    }
  }, [initialAsset, request]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    setVerifiedRecipient(null);
    setPreview(null);
    setIdempotencyKey("");
  }, [asset, recipient, recipientType]);

  useEffect(() => {
    if (!selectedAsset || !amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setPreview(null);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(() => {
      void request<unknown>("/api/wallet/send/preview", {
        method: "POST",
        body: JSON.stringify({ currency: selectedAsset.symbol, amount }),
      })
        .then((payload) => {
          if (active) setPreview(parseTransferPreview(payload));
        })
        .catch((previewError: unknown) => {
          if (active) {
            setPreview(null);
            setError(errorText(previewError, "Unable to quote this transfer."));
          }
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [amount, request, selectedAsset]);

  const verifyRecipient = async () => {
    setBusy(true);
    setError("");
    setVerifiedRecipient(null);
    try {
      const payload = await request<unknown>("/api/wallet/send/recipient-lookup", {
        method: "POST",
        body: JSON.stringify({
          identifier_type: recipientType,
          identifier: recipient.trim(),
        }),
      });
      const verified = parseVerifiedRecipient(payload);
      if (!verified.recipientToken) {
        throw new Error("The server did not return a verified recipient reference.");
      }
      setVerifiedRecipient(verified);
    } catch (lookupError) {
      setError(errorText(lookupError, "Recipient verification failed."));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!canReview || !selectedAsset || !verifiedRecipient || busy) return;
    const stableKey = idempotencyKey || Crypto.randomUUID();
    setIdempotencyKey(stableKey);
    setBusy(true);
    setError("");
    setNotice(null);
    try {
      const payload = await request<unknown>("/api/wallet/send/internal-transfer", {
        method: "POST",
        headers: { "Idempotency-Key": stableKey },
        body: JSON.stringify({
          currency: selectedAsset.symbol,
          amount,
          recipient_token: verifiedRecipient.recipientToken,
        }),
        timeoutMs: 30000,
      });
      const result = parseTransferNotice(payload);
      setNotice(result);
      setIdempotencyKey("");
      setAmount("");
      setPreview(null);
      await loadMeta();
      setView("result");
    } catch (sendError) {
      setError(errorText(sendError, "We could not confirm the transfer result. Retry safely with the same request."));
    } finally {
      setBusy(false);
    }
  };

  const back = () => {
    setError("");
    if (view === "methods") {
      onBack();
      return;
    }
    setView(view === "review" ? "details" : "methods");
  };

  const changeAmount = (value: string) => {
    setAmount(value);
    setPreview(null);
    setIdempotencyKey("");
    setError("");
  };

  const title = view === "methods"
    ? "Send"
    : view === "result"
      ? "Transfer status"
      : "Send to ExaEarn user";

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.shell, { width: shellWidth }]}>
          <View style={styles.header}>
            <AnimatedPressable
              style={styles.backButton}
              onPress={back}
              accessibilityRole="button"
              accessibilityLabel={view === "methods" ? "Back" : "Back to previous step"}
            >
              <Ionicons name="arrow-back" size={18} color="#dce3ed" />
            </AnimatedPressable>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>WALLET</Text>
              <Text style={[styles.title, fontsReady ? { fontFamily: fonts.display } : null]}>{title}</Text>
              <Text style={styles.subtitle}>
                {view === "methods"
                  ? "Choose how you want to send assets."
                  : "Review verified wallet information before confirming."}
              </Text>
            </View>
          </View>

          {error ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Ionicons name="alert-circle-outline" size={18} color="#f0a0a5" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {view === "methods" ? (
            <View style={styles.card}>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionTitle}>Choose a send method</Text>
                <Text style={styles.sectionDescription}>Available methods open their own transfer flow.</Text>
              </View>
              <View style={styles.methodsGrid}>
                {SEND_METHODS.map((method) => (
                  <AnimatedPressable
                    key={method.id}
                    style={[styles.methodCard, !method.enabled ? styles.methodDisabled : null]}
                    onPress={() => {
                      if (!method.enabled) return;
                      setError("");
                      setNotice(null);
                      setView("details");
                    }}
                    disabled={!method.enabled}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !method.enabled }}
                  >
                    <View style={styles.methodTop}>
                      <View style={styles.methodIcon}>
                        <Ionicons name={method.icon} size={19} color="#dce3ed" />
                      </View>
                      {method.enabled ? (
                        <Ionicons name="arrow-forward" size={16} color="#7f8998" />
                      ) : null}
                    </View>
                    <Text style={styles.methodTitle}>{method.title}</Text>
                    <Text style={styles.methodDescription}>{method.description}</Text>
                    <Text style={styles.methodStatus}>{method.enabled ? "Available" : "Unavailable"}</Text>
                  </AnimatedPressable>
                ))}
              </View>
            </View>
          ) : null}

          {view === "details" && loading ? (
            <View style={styles.loadingState}>
              <ActivityIndicator color={colors.auric400} />
              <Text style={styles.mutedText}>Loading verified wallet data…</Text>
            </View>
          ) : null}

          {view === "details" && !loading && !selectedAsset ? (
            <View style={styles.card}>
              <Text style={styles.emptyText}>No sendable assets are currently returned by the wallet API.</Text>
            </View>
          ) : null}

          {view === "details" && !loading && selectedAsset ? (
            <View style={[styles.detailsGrid, width >= 820 ? styles.detailsGridWide : null]}>
              <View style={styles.detailsMain}>
                <View style={styles.card}>
                  <View style={styles.balanceHeader}>
                    <View>
                      <Text style={styles.fieldEyebrow}>VERIFIED WALLET BALANCE</Text>
                      <Text style={styles.balanceValue}>
                        {selectedAsset.availableBalance} {selectedAsset.symbol}
                      </Text>
                    </View>
                    <Ionicons name="shield-checkmark-outline" size={19} color="#72d3a0" />
                  </View>
                  <Text style={styles.fieldLabel}>Asset</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.assetChipRow}>
                    {meta?.assets.map((item) => {
                      const selected = item.symbol === asset;
                      return (
                        <AnimatedPressable
                          key={item.symbol}
                          onPress={() => {
                            setAsset(item.symbol);
                            setPreview(null);
                            setError("");
                          }}
                          style={[styles.assetChip, selected ? styles.assetChipSelected : null]}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <Text style={[styles.assetChipSymbol, selected ? styles.assetChipSymbolSelected : null]}>
                            {item.symbol}
                          </Text>
                          <Text style={styles.assetChipBalance}>{item.availableBalance}</Text>
                        </AnimatedPressable>
                      );
                    })}
                  </ScrollView>
                </View>

                <View style={styles.card}>
                  <Text style={styles.fieldLabel}>Recipient type</Text>
                  <View style={styles.chipRow}>
                    {meta?.recipientTypes.map((item) => {
                      const selected = item.id === recipientType;
                      return (
                        <AnimatedPressable
                          key={item.id}
                          onPress={() => {
                            setRecipientType(item.id);
                            setError("");
                          }}
                          style={[styles.recipientTypeChip, selected ? styles.recipientTypeChipSelected : null]}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <Text style={[styles.recipientTypeText, selected ? styles.recipientTypeTextSelected : null]}>
                            {item.label}
                          </Text>
                        </AnimatedPressable>
                      );
                    })}
                  </View>
                  <Text style={[styles.fieldLabel, styles.fieldTopSpacing]}>Recipient</Text>
                  <TextInput
                    value={recipient}
                    onChangeText={(value) => {
                      setRecipient(value);
                      setError("");
                    }}
                    style={styles.input}
                    placeholder={recipientType === "email" ? "Email address" : recipientType === "username" ? "ExaEarn username" : "ExaEarn ID"}
                    placeholderTextColor="#657181"
                    autoComplete="off"
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType={recipientType === "email" ? "email-address" : "default"}
                    accessibilityLabel="Recipient identifier"
                  />
                  <AnimatedPressable
                    onPress={() => void verifyRecipient()}
                    disabled={!recipient.trim() || busy}
                    style={[styles.secondaryButton, (!recipient.trim() || busy) ? styles.disabledButton : null]}
                    accessibilityRole="button"
                  >
                    {busy ? (
                      <ActivityIndicator size="small" color="#e2e8f0" />
                    ) : (
                      <Ionicons name="search-outline" size={16} color="#e2e8f0" />
                    )}
                    <Text style={styles.secondaryButtonText}>Verify recipient</Text>
                  </AnimatedPressable>
                  {verifiedRecipient ? (
                    <View style={styles.verifiedCard} accessibilityRole="summary">
                      <Ionicons name="checkmark-circle-outline" size={19} color="#72d3a0" />
                      <View style={styles.verifiedCopy}>
                        <Text style={styles.verifiedTitle}>Recipient verified</Text>
                        <Text style={styles.verifiedDetail}>
                          {verifiedRecipient.displayName} · {verifiedRecipient.exaEarnId}
                        </Text>
                        <Text style={styles.verifiedDetail}>{verifiedRecipient.maskedEmail}</Text>
                      </View>
                    </View>
                  ) : null}
                </View>

                <View style={styles.card}>
                  <Text style={styles.fieldLabel}>Amount · {selectedAsset.symbol}</Text>
                  <TextInput
                    value={amount}
                    onChangeText={changeAmount}
                    style={styles.input}
                    placeholder="0.00"
                    placeholderTextColor="#657181"
                    keyboardType="decimal-pad"
                    accessibilityLabel={`Amount in ${selectedAsset.symbol}`}
                  />
                  <AnimatedPressable
                    onPress={() => changeAmount(selectedAsset.availableBalance)}
                    style={styles.availableButton}
                    accessibilityRole="button"
                  >
                    <Text style={styles.availableButtonText}>Use available balance</Text>
                  </AnimatedPressable>
                </View>
              </View>

              <View style={[styles.summaryCard, width >= 820 ? styles.summaryCardWide : null]}>
                <Text style={styles.summaryTitle}>Transfer summary</Text>
                <Line label="Recipient" value={verifiedRecipient?.displayName ?? "Verify recipient"} />
                <Line label="Amount" value={amount ? formatAmount(amount, asset) : "—"} />
                <Line label="Transfer fee" value={previewMatches && preview ? formatAmount(preview.fee, asset) : "Enter an amount"} />
                <Line label="Total" value={previewMatches && preview ? formatAmount(preview.total, asset) : "—"} />
                <Line
                  label="Available after send"
                  value={previewMatches && preview
                    ? `${Math.max(0, Number(preview.availableBalance) - Number(preview.total)).toFixed(8)} ${asset}`
                    : "—"}
                />
                <View style={styles.warningBox}>
                  <Ionicons name="alert-circle-outline" size={16} color="#e8b866" />
                  <Text style={styles.warningText}>
                    Confirm the verified recipient and amount carefully. Internal transfers settle immediately and may not be reversible.
                  </Text>
                </View>
                <AnimatedPressable
                  onPress={() => setView("review")}
                  disabled={!canReview || busy}
                  style={[styles.primaryButton, (!canReview || busy) ? styles.disabledButton : null]}
                  accessibilityRole="button"
                >
                  <Ionicons name="shield-checkmark-outline" size={17} color="#17140c" />
                  <Text style={styles.primaryButtonText}>Review transfer</Text>
                </AnimatedPressable>
              </View>
            </View>
          ) : null}

          {view === "review" ? (
            <View style={styles.reviewCard}>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionTitle}>Confirm internal transfer</Text>
                <Text style={styles.sectionDescription}>Check the recipient and amount before submitting.</Text>
              </View>
              <View style={styles.reviewSummary}>
                <Line
                  label="To"
                  value={`${verifiedRecipient?.displayName ?? ""} (${verifiedRecipient?.exaEarnId ?? ""})`}
                />
                <Line label="Asset" value={asset} />
                <Line label="Amount" value={`${preview?.amount ?? amount} ${asset}`} />
                <Line label="Fee" value={`${preview?.fee ?? "—"} ${asset}`} />
                <Line label="Total debit" value={`${preview?.total ?? "—"} ${asset}`} />
              </View>
              <Text style={styles.reviewNotice}>
                Your transfer is posted through ExaEarn’s existing wallet ledger. Repeated submissions use the same idempotency key.
              </Text>
              <AnimatedPressable
                onPress={() => void send()}
                disabled={!canReview || busy}
                style={[styles.primaryButton, styles.confirmButton, (!canReview || busy) ? styles.disabledButton : null]}
                accessibilityRole="button"
              >
                {busy ? (
                  <ActivityIndicator color="#17140c" />
                ) : (
                  <Ionicons name="shield-checkmark-outline" size={17} color="#17140c" />
                )}
                <Text style={styles.primaryButtonText}>{busy ? "Sending…" : "Confirm and send"}</Text>
              </AnimatedPressable>
            </View>
          ) : null}

          {view === "result" && notice ? (
            <View style={styles.resultCard}>
              <Ionicons name="checkmark-circle-outline" size={40} color="#72d3a0" />
              <Text style={styles.resultTitle}>Transfer recorded</Text>
              <Text style={styles.resultSubtitle}>
                {notice.amount} {notice.currency} · {notice.status}
              </Text>
              <Text style={styles.referenceText}>Reference: {notice.reference}</Text>
              <AnimatedPressable
                onPress={() => {
                  setView("methods");
                  setNotice(null);
                }}
                style={styles.doneButton}
                accessibilityRole="button"
              >
                <Text style={styles.doneButtonText}>Done</Text>
              </AnimatedPressable>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#090b12" },
  scrollContent: { alignItems: "center", flexGrow: 1 },
  shell: { alignSelf: "center", gap: 16 },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.09)",
    borderRadius: 22,
    backgroundColor: "#111720",
    padding: 16,
  },
  backButton: {
    width: 40,
    height: 40,
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.1)",
    borderRadius: 14,
    backgroundColor: "#151d28",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCopy: { flex: 1, gap: 3 },
  eyebrow: { color: "#7f8ea2", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.5 },
  title: { color: "#f4f6fa", fontSize: 22, lineHeight: 28 },
  subtitle: { color: "#9aa5b2", fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  errorBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(240,140,140,0.2)",
    borderRadius: 15,
    backgroundColor: "rgba(240,140,140,0.08)",
    padding: 13,
  },
  errorText: { flex: 1, color: "#f0c1c4", fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  card: {
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.09)",
    borderRadius: 22,
    backgroundColor: "#111720",
    padding: 16,
  },
  sectionHeading: { gap: 4, marginBottom: 2 },
  sectionTitle: { color: "#f3f5f8", fontFamily: fonts.semibold, fontSize: 16 },
  sectionDescription: { color: "#929eae", fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  methodsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  methodCard: {
    flexGrow: 1,
    flexBasis: 250,
    minHeight: 145,
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.09)",
    borderRadius: 18,
    backgroundColor: "#151d28",
    padding: 14,
  },
  methodDisabled: { opacity: 0.58 },
  methodTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  methodIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.055)",
    alignItems: "center",
    justifyContent: "center",
  },
  methodTitle: { color: "#f3f5f8", fontFamily: fonts.semibold, fontSize: 12 },
  methodDescription: { marginTop: 4, color: "#9aa5b2", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  methodStatus: { marginTop: 9, color: "#8d99a9", fontFamily: fonts.semibold, fontSize: 9 },
  loadingState: { minHeight: 150, alignItems: "center", justifyContent: "center", gap: 12 },
  mutedText: { color: "#9aa5b2", fontFamily: fonts.body, fontSize: 11 },
  emptyText: { color: "#cbd5e1", fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  detailsGrid: { gap: 14 },
  detailsGridWide: { flexDirection: "row", alignItems: "flex-start" },
  detailsMain: { flex: 1, gap: 12 },
  balanceHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  fieldEyebrow: { color: "#8794a5", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.1 },
  balanceValue: { marginTop: 5, color: "#f3f5f8", fontFamily: fonts.display, fontSize: 21, lineHeight: 28 },
  fieldLabel: { color: "#a7b0bd", fontFamily: fonts.semibold, fontSize: 10 },
  fieldTopSpacing: { marginTop: 8 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  assetChipRow: { flexDirection: "row", gap: 8 },
  assetChip: {
    minWidth: 100,
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.1)",
    borderRadius: 12,
    backgroundColor: "#0c1118",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  assetChipSelected: { borderColor: "rgba(230,196,107,0.52)", backgroundColor: "rgba(230,196,107,0.08)" },
  assetChipSymbol: { color: "#cbd5e1", fontFamily: fonts.semibold, fontSize: 10 },
  assetChipSymbolSelected: { color: colors.auric300 },
  assetChipBalance: { marginTop: 3, color: "#7f8ea2", fontFamily: fonts.body, fontSize: 9 },
  recipientTypeChip: {
    minHeight: 34,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.1)",
    borderRadius: 12,
    backgroundColor: "#0c1118",
    paddingHorizontal: 12,
  },
  recipientTypeChipSelected: { borderColor: "rgba(230,196,107,0.52)", backgroundColor: "rgba(230,196,107,0.08)" },
  recipientTypeText: { color: "#a9b5c3", fontFamily: fonts.medium, fontSize: 10 },
  recipientTypeTextSelected: { color: colors.auric300 },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.1)",
    borderRadius: 12,
    backgroundColor: "#0c1118",
    color: "#edf1f6",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  secondaryButton: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.13)",
    borderRadius: 12,
    backgroundColor: "#151d28",
    paddingHorizontal: 14,
  },
  secondaryButtonText: { color: "#e2e8f0", fontFamily: fonts.semibold, fontSize: 11 },
  disabledButton: { opacity: 0.45 },
  verifiedCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    borderWidth: 1,
    borderColor: "rgba(114,211,160,0.2)",
    borderRadius: 14,
    backgroundColor: "rgba(114,211,160,0.07)",
    padding: 12,
  },
  verifiedCopy: { flex: 1, gap: 3 },
  verifiedTitle: { color: "#b8ebd0", fontFamily: fonts.semibold, fontSize: 11 },
  verifiedDetail: { color: "#9eada4", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  availableButton: { alignSelf: "flex-start", paddingVertical: 2 },
  availableButtonText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10 },
  summaryCard: {
    gap: 12,
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.09)",
    borderRadius: 22,
    backgroundColor: "#111720",
    padding: 16,
  },
  summaryCardWide: { width: 320 },
  summaryTitle: { marginBottom: 2, color: "#f3f5f8", fontFamily: fonts.semibold, fontSize: 14 },
  summaryLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(224,232,241,0.08)",
    paddingBottom: 9,
  },
  summaryLabel: { flex: 1, color: "#8995a5", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  summaryValue: { flex: 1, color: "#edf1f6", fontFamily: fonts.medium, fontSize: 10, lineHeight: 15, textAlign: "right" },
  warningBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(232,184,102,0.18)",
    borderRadius: 12,
    backgroundColor: "rgba(232,184,102,0.06)",
    padding: 11,
  },
  warningText: { flex: 1, color: "#dfc58d", fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  primaryButton: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    backgroundColor: colors.auric400,
    paddingHorizontal: 16,
  },
  confirmButton: { marginTop: 18 },
  primaryButtonText: { color: "#17140c", fontFamily: fonts.semibold, fontSize: 11 },
  reviewCard: {
    gap: 14,
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.09)",
    borderRadius: 22,
    backgroundColor: "#111720",
    padding: 18,
  },
  reviewSummary: { gap: 12, borderRadius: 15, backgroundColor: "#0c1118", padding: 14 },
  reviewNotice: { color: "#8794a5", fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  resultCard: {
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(114,211,160,0.2)",
    borderRadius: 22,
    backgroundColor: "#111720",
    padding: 24,
  },
  resultTitle: { color: "#f3f5f8", fontFamily: fonts.semibold, fontSize: 18 },
  resultSubtitle: { color: "#cbd5e1", fontFamily: fonts.medium, fontSize: 12 },
  referenceText: { color: "#8995a5", fontFamily: fonts.body, fontSize: 10, textAlign: "center" },
  doneButton: {
    minWidth: 112,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(224,232,241,0.14)",
    borderRadius: 12,
    marginTop: 6,
  },
  doneButtonText: { color: "#e2e8f0", fontFamily: fonts.semibold, fontSize: 11 },
});
