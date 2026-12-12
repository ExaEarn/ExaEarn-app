import { Ionicons } from "@expo/vector-icons";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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

import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type Props = { fontsReady: boolean; onBack: () => void };
type DataRecord = Record<string, unknown>;
type ProductScope = "spot" | "futures";
type PageTab = "discover" | "portfolio";
type LeaderCategory = "top" | "trending" | "most_copied" | "low_risk" | "new";
type CopyTerm = { type: string; version: string; summary: string };

const LEADER_CATEGORIES: { id: LeaderCategory; label: string }[] = [
  { id: "top", label: "Top" },
  { id: "trending", label: "Trending" },
  { id: "most_copied", label: "Most copied" },
  { id: "low_risk", label: "Lower risk" },
  { id: "new", label: "New" },
];

function asRecord(value: unknown): DataRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as DataRecord : {};
}

function dataOf(value: unknown): unknown {
  return asRecord(value).data;
}

function rowsOf(value: unknown): DataRecord[] {
  const data = dataOf(value);
  if (Array.isArray(data)) return data.map(asRecord);
  const nested = asRecord(data).data;
  return Array.isArray(nested) ? nested.map(asRecord) : [];
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function numeric(value: unknown): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function amount(value: unknown, asset = "USDT"): string {
  return `${numeric(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${asset}`;
}

function prettyReason(value: string): string {
  return value
    .replace(/^TERMS_NOT_ACCEPTED:/, "Terms awaiting acceptance: ")
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function errorStatus(error: unknown): number {
  if (!error || typeof error !== "object" || !("status" in error)) return 0;
  return numeric((error as { status?: unknown }).status);
}

function messageFrom(error: unknown): string {
  if (errorStatus(error) === 403) {
    return "Copy Trading could not verify this request. Enter a current 6-digit 2FA code, or enable 2FA in Security if it is not set up.";
  }
  return error instanceof Error ? error.message : "The Copy Trading service could not complete this request.";
}

function twoFactorHeaders(code: string): Record<string, string> {
  const trimmedCode = code.trim();
  return trimmedCode ? { "X-2FA-Code": trimmedCode } : {};
}

function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active ? styles.chipActive : null]}>
      <Text style={[styles.chipText, active ? styles.chipTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

function Metric({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text numberOfLines={1} style={[styles.metricValue, accent ? styles.metricAccent : null]}>{value}</Text>
    </View>
  );
}

function CopyTradingScreen({ fontsReady, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const { request } = useAuth();
  const [tab, setTab] = useState<PageTab>("discover");
  const [productScope, setProductScope] = useState<ProductScope>("spot");
  const [category, setCategory] = useState<LeaderCategory>("top");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [leaders, setLeaders] = useState<DataRecord[]>([]);
  const [relationships, setRelationships] = useState<DataRecord[]>([]);
  const [positions, setPositions] = useState<DataRecord[]>([]);
  const [orders, setOrders] = useState<DataRecord[]>([]);
  const [terms, setTerms] = useState<CopyTerm[]>([]);
  const [eligibility, setEligibility] = useState<DataRecord | null>(null);
  const [pnl, setPnl] = useState<DataRecord>({});
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [followLeader, setFollowLeader] = useState<DataRecord | null>(null);
  const [allocation, setAllocation] = useState("");
  const [perTradeLimit, setPerTradeLimit] = useState("");
  const [symbolsInput, setSymbolsInput] = useState("");
  const [maxLeverage, setMaxLeverage] = useState("1");
  const [riskLevel, setRiskLevel] = useState<"low" | "medium" | "high">("low");
  const [termsChecked, setTermsChecked] = useState<Record<string, boolean>>({});
  const [riskAccepted, setRiskAccepted] = useState(false);

  const loadData = useCallback(async (
    scope: ProductScope = productScope,
    code = twoFactorCode,
    nextCategory: LeaderCategory = category,
  ) => {
    const headers = twoFactorHeaders(code);
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const suffix = `product_scope=${scope}`;
      const [eligibilityPayload, leadersPayload, termsPayload, relationshipsPayload, positionsPayload, ordersPayload, pnlPayload] = await Promise.all([
        request<Record<string, unknown>>(`/api/v1/copy-trading/eligibility?${suffix}`, { headers }),
        request<Record<string, unknown>>(`/api/v1/copy-trading/leaders?product=${scope}&category=${nextCategory}&per_page=30`, { headers }),
        request<Record<string, unknown>>(`/api/v1/copy-trading/terms?${suffix}`, { headers }),
        request<Record<string, unknown>>("/api/v1/copy-trading/relationships", { headers }),
        request<Record<string, unknown>>("/api/v1/copy-trading/positions", { headers }),
        request<Record<string, unknown>>("/api/v1/copy-trading/orders?per_page=30", { headers }),
        request<Record<string, unknown>>("/api/v1/copy-trading/pnl", { headers }),
      ]);

      const termsData = asRecord(dataOf(termsPayload));
      const termRows = Array.isArray(termsData.terms) ? termsData.terms.map(asRecord) : [];
      setEligibility(asRecord(dataOf(eligibilityPayload)));
      setLeaders(rowsOf(leadersPayload));
      setTerms(termRows.map((term) => ({
        type: text(term.type),
        version: text(term.version),
        summary: text(term.summary),
      })));
      setRelationships(rowsOf(relationshipsPayload));
      setPositions(rowsOf(positionsPayload));
      setOrders(rowsOf(ordersPayload));
      setPnl(asRecord(dataOf(pnlPayload)));
      setLoaded(true);
    } catch (loadError) {
      setError(messageFrom(loadError));
      setLoaded(false);
    } finally {
      setLoading(false);
    }
  }, [category, productScope, request, twoFactorCode]);

  const reasons = Array.isArray(eligibility?.reasons)
    ? eligibility.reasons.filter((reason): reason is string => typeof reason === "string")
    : [];
  const missingTerms = reasons
    .filter((reason) => reason.startsWith("TERMS_NOT_ACCEPTED:"))
    .map((reason) => reason.slice("TERMS_NOT_ACCEPTED:".length));
  const hardReasons = reasons.filter((reason) => !reason.startsWith("TERMS_NOT_ACCEPTED:"));
  const isEligible = ["ALLOWED", "ALLOWED_WITH_LIMITS"].includes(text(eligibility?.status));
  const termsReady = missingTerms.length > 0 && missingTerms.every((type) => {
    const term = terms.find((item) => item.type === type);
    return Boolean(term?.version && term.summary.trim() && termsChecked[type]);
  });
  const allocationNumber = Number(allocation);
  const perTradeNumber = Number(perTradeLimit);
  const maxAllowedLeverage = numeric(asRecord(eligibility?.limits).jurisdiction_max_leverage);
  const normalizedSymbols = symbolsInput
    .split(",")
    .map((symbol) => symbol.trim().toUpperCase().replace(/\//g, ""))
    .filter(Boolean);
  const followValidation = !allocation || !Number.isFinite(allocationNumber) || allocationNumber <= 0
    ? "Enter the total amount to allocate."
    : !perTradeLimit || !Number.isFinite(perTradeNumber) || perTradeNumber <= 0 || perTradeNumber > allocationNumber
      ? "Per-trade limit must be above zero and no greater than the allocation."
      : normalizedSymbols.length === 0
        ? "Enter at least one market symbol to copy."
        : productScope === "futures" && (!Number.isInteger(Number(maxLeverage)) || Number(maxLeverage) < 1 || maxAllowedLeverage < 1 || Number(maxLeverage) > maxAllowedLeverage)
          ? `Futures leverage must be between 1x and the server limit of ${maxAllowedLeverage || "—"}x.`
          : "";
  const leaderLabel = (leader: DataRecord) => text(leader.display_name, text(leader.name, `Lead #${text(leader.id, "—")}`));
  const termFor = (type: string) => terms.find((term) => term.type === type);

  const closeFollowModal = () => {
    if (busy) return;
    setFollowLeader(null);
    setTermsChecked({});
    setRiskAccepted(false);
    setError("");
  };

  const openFollowModal = (leader: DataRecord) => {
    setFollowLeader(leader);
    setAllocation("");
    setPerTradeLimit("");
    setSymbolsInput("");
    setMaxLeverage("1");
    setRiskLevel("low");
    setTermsChecked({});
    setRiskAccepted(false);
    setError("");
  };

  const acceptRequiredTerms = async () => {
    if (!termsReady || hardReasons.length > 0 || busy) return;
    setBusy(true);
    setError("");
    try {
      await request("/api/v1/copy-trading/terms/accept", {
        method: "POST",
        body: JSON.stringify({ types: missingTerms, "2fa_code": twoFactorCode.trim() || undefined }),
      });
      await loadData();
      setNotice("Terms accepted for their current published versions.");
    } catch (acceptError) {
      setError(messageFrom(acceptError));
    } finally {
      setBusy(false);
    }
  };

  const submitFollow = async () => {
    const traderId = numeric(followLeader?.id);
    if (!followLeader || traderId <= 0 || !isEligible || hardReasons.length > 0 || missingTerms.length > 0 || followValidation || !riskAccepted || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request("/api/v1/copy-trading/follow", {
        method: "POST",
        body: JSON.stringify({
          trader_id: traderId,
          amount_allocated: allocation,
          risk_level: riskLevel,
          product_scope: productScope,
          copy_mode: "fixed_amount",
          fixed_amount_per_trade: perTradeLimit,
          max_amount_per_trade: perTradeLimit,
          ...(productScope === "futures" ? { max_leverage: Number(maxLeverage), margin_preference: "isolated" } : {}),
          allowed_symbols: normalizedSymbols,
          "2fa_code": twoFactorCode.trim() || undefined,
        }),
      });
      setFollowLeader(null);
      setTab("portfolio");
      await loadData();
      setNotice(`Copy relationship created for ${leaderLabel(followLeader)}. Its current status and positions are shown in My Copy.`);
    } catch (followError) {
      setError(messageFrom(followError));
    } finally {
      setBusy(false);
    }
  };

  const confirmFollow = () => {
    if (!isEligible || missingTerms.length > 0 || hardReasons.length > 0 || followValidation || !riskAccepted) return;
    Alert.alert(
      "Start Copy Trading?",
      `Allocate ${amount(allocation)} to ${leaderLabel(followLeader || {})}. Each copied trade is limited to ${amount(perTradeLimit)} and restricted to the markets you selected. The server will verify balance and eligibility.`,
      [
        { text: "Review", style: "cancel" },
        { text: "Confirm allocation", onPress: () => void submitFollow() },
      ],
    );
  };

  const relationshipAction = async (relationship: DataRecord) => {
    const relationshipId = numeric(relationship.id);
    if (relationshipId <= 0 || busy) return;
    const currentStatus = text(relationship.status).toLowerCase();
    const resume = currentStatus === "paused";
    const doAction = async () => {
      setBusy(true);
      setError("");
      setNotice("");
      try {
        if (resume) {
          const eligibilityPayload = await request<Record<string, unknown>>(
            `/api/v1/copy-trading/eligibility?product_scope=${text(relationship.product_scope, "spot")}`,
            { headers: twoFactorHeaders(twoFactorCode) },
          );
          const result = asRecord(dataOf(eligibilityPayload));
          if (!["ALLOWED", "ALLOWED_WITH_LIMITS"].includes(text(result.status))) {
            const scope = text(relationship.product_scope) === "futures" ? "futures" : "spot";
            setTab("discover");
            setProductScope(scope);
            await loadData(scope, twoFactorCode);
            setError("This relationship cannot resume. Resolve the server eligibility requirements shown in Discover first.");
            return;
          }
          await request(`/api/v1/copy-trading/follow/${relationshipId}`, {
            method: "PATCH",
            body: JSON.stringify({ status: "active", "2fa_code": twoFactorCode.trim() || undefined }),
          });
        } else {
          await request(`/api/v1/copy-trading/follow/${relationshipId}`, {
            method: "DELETE",
            body: JSON.stringify({
              action: "STOP_NEW_TRADES",
              reason: "Follower requested pause from the mobile app.",
              "2fa_code": twoFactorCode.trim() || undefined,
            }),
          });
        }
        const actionNotice = resume
          ? "Copying resumed after the server rechecked eligibility."
          : "New copied trades are paused. Any existing copied positions remain open.";
        await loadData();
        setNotice(actionNotice);
      } catch (actionError) {
        setError(messageFrom(actionError));
      } finally {
        setBusy(false);
      }
    };

    Alert.alert(
      resume ? "Resume copying?" : "Pause new copied trades?",
      resume
        ? "The server will recheck eligibility before copying can resume."
        : "This pauses new copied trades only. Existing copied positions remain open.",
      [
        { text: "Cancel", style: "cancel" },
        { text: resume ? "Resume" : "Pause", onPress: () => void doAction() },
      ],
    );
  };

  const renderLeader = (leader: DataRecord) => {
    const supported = Array.isArray(leader.supported_products)
      ? leader.supported_products.map((item) => text(item).toLowerCase())
      : [];
    const supportsSelected = supported.includes(productScope);
    const leaderRisk = numeric(leader.risk_score);
    const leaderPerformance = numeric(leader.performance_score);
    return (
      <View key={text(leader.id, leaderLabel(leader))} style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={styles.leaderIdentity}>
            <View style={styles.avatar}><Ionicons name="person-outline" size={20} color={colors.auric300} /></View>
            <View style={styles.grow}>
              <Text style={styles.cardTitle}>{leaderLabel(leader)}</Text>
              <Text style={styles.mutedText}>{supported.length ? supported.join(" / ").toUpperCase() : "Product support not listed"}</Text>
            </View>
          </View>
          <View style={styles.scorePill}><Text style={styles.scoreText}>Risk {leaderRisk.toFixed(1)}</Text></View>
        </View>
        {text(leader.bio) ? <Text style={styles.bodyText} numberOfLines={3}>{text(leader.bio)}</Text> : null}
        <View style={styles.metricsRow}>
          <Metric label="Performance score" value={leaderPerformance.toFixed(2)} accent />
          <Metric label="Followers" value={numeric(leader.followers_count).toLocaleString()} />
          <Metric label="Profit share" value={`${(numeric(leader.profit_share_rate) * 100).toFixed(1)}%`} />
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={loading || !supportsSelected || hardReasons.length > 0}
          onPress={() => openFollowModal(leader)}
          style={[styles.primaryButton, (loading || !supportsSelected || hardReasons.length > 0) ? styles.disabledButton : null]}
        >
          <Text style={styles.primaryButtonText}>{supportsSelected ? "Review copy setup" : `Not available for ${productScope}`}</Text>
        </Pressable>
      </View>
    );
  };

  const renderRelationship = (relationship: DataRecord) => {
    const trader = asRecord(relationship.trader);
    const status = text(relationship.status, "unknown").toLowerCase();
    const traderName = leaderLabel({
      display_name: trader.display_name,
      name: trader.name,
      id: relationship.trader_id,
    });
    return (
      <View key={text(relationship.id, traderName)} style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={styles.grow}>
            <Text style={styles.cardTitle}>{traderName}</Text>
            <Text style={styles.mutedText}>{text(relationship.product_scope, "spot").toUpperCase()} · {status.replace(/_/g, " ")}</Text>
          </View>
          <View style={[styles.statusBadge, status === "active" ? styles.statusActive : styles.statusPaused]}>
            <Text style={styles.statusText}>{status.toUpperCase()}</Text>
          </View>
        </View>
        <View style={styles.metricsRow}>
          <Metric label="Allocated" value={amount(relationship.amount_allocated)} />
          <Metric label="Available" value={amount(relationship.copy_available)} />
          <Metric label="Reserved" value={amount(relationship.copy_locked)} />
        </View>
        <Text style={styles.mutedText}>
          {text(relationship.risk_level, "low").toUpperCase()} risk · {text(relationship.copy_mode, "fixed amount").replace(/_/g, " ")} · Per trade {amount(relationship.max_amount_per_trade || relationship.fixed_amount_per_trade)}
        </Text>
        {status === "active" || status === "paused" ? (
          <Pressable onPress={() => void relationshipAction(relationship)} disabled={busy} style={[styles.secondaryButton, busy ? styles.disabledButton : null]}>
            <Text style={styles.secondaryButtonText}>{status === "active" ? "Pause new copied trades" : "Resume copying"}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  const portfolioMetrics = useMemo(() => [
    { label: "Allocated", value: amount(pnl.allocated) },
    { label: "Available", value: amount(pnl.available) },
    { label: "Deployed", value: amount(pnl.deployed) },
    { label: "Realized P&L", value: amount(pnl.realized_pnl) },
  ], [pnl]);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: Math.max(insets.top, 12) + 10, paddingBottom: Math.max(insets.bottom, 24) + 24 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadData()} tintColor={colors.auric300} />}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to dashboard" style={styles.backButton}>
            <Ionicons name="arrow-back" size={20} color={colors.violetText} />
          </Pressable>
          <View style={styles.grow}>
            <Text style={[styles.eyebrow, fontsReady ? { fontFamily: fonts.semibold } : null]}>COPY TRADING</Text>
            <Text style={[styles.title, fontsReady ? { fontFamily: fonts.display } : null]}>Verified strategies</Text>
          </View>
          <View style={styles.headerIcon}><Ionicons name="people-outline" size={21} color={colors.auric300} /></View>
        </View>

        <View style={styles.noticeCard}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.auric300} />
          <Text style={styles.noticeText}>Copying is gated by server-side availability, account eligibility, active terms, market rules, and your risk limits. No copy action runs until you confirm it.</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Secure access</Text>
          <Text style={styles.mutedText}>Enter a current 6-digit authenticator code when your account has 2FA enabled. The code is sent only with each API request and is not saved.</Text>
          <View style={styles.accessRow}>
            <TextInput
              value={twoFactorCode}
              onChangeText={(value) => setTwoFactorCode(value.replace(/\D/g, "").slice(0, 6))}
              placeholder="2FA code"
              placeholderTextColor="rgba(245,240,255,0.38)"
              keyboardType="number-pad"
              secureTextEntry
              maxLength={6}
              accessibilityLabel="Two-factor authentication code"
              style={[styles.input, styles.codeInput]}
            />
            <Pressable onPress={() => void loadData()} disabled={loading} style={[styles.primaryButton, styles.accessButton, loading ? styles.disabledButton : null]}>
              {loading ? <ActivityIndicator color={colors.cosmic950} /> : <Text style={styles.primaryButtonText}>{loaded ? "Refresh" : "Check access"}</Text>}
            </Pressable>
          </View>
          {!loaded ? <Text style={styles.helperText}>Copy Trading data is not loaded until you check access.</Text> : null}
        </View>

        {error ? <View style={styles.errorBanner}><Ionicons name="alert-circle-outline" size={18} color={colors.danger} /><Text style={styles.errorText}>{error}</Text></View> : null}
        {notice ? <View style={styles.successBanner}><Ionicons name="checkmark-circle-outline" size={18} color="#86efac" /><Text style={styles.successText}>{notice}</Text></View> : null}

        <View style={styles.selectorCard}>
          <Text style={styles.sectionTitle}>Product</Text>
          <View style={styles.chipRow}>
            {(["spot", "futures"] as ProductScope[]).map((scope) => (
              <Chip
                key={scope}
                label={scope === "spot" ? "Spot" : "Futures"}
                active={productScope === scope}
                onPress={() => {
                  setProductScope(scope);
                  if (loaded) void loadData(scope, twoFactorCode);
                }}
              />
            ))}
          </View>
        </View>

        {loaded && eligibility ? (
          <View style={styles.eligibilityCard}>
            <View style={styles.rowBetween}>
              <View style={styles.grow}>
                <Text style={styles.sectionTitle}>Account eligibility</Text>
                <Text style={styles.mutedText}>{text(eligibility.product_scope, productScope).toUpperCase()} · {text(eligibility.mode, "MODE UNKNOWN").replace(/_/g, " ")}</Text>
              </View>
              <View style={[styles.statusBadge, isEligible ? styles.statusActive : styles.statusBlocked]}>
                <Text style={styles.statusText}>{text(eligibility.status, "UNKNOWN").replace(/_/g, " ")}</Text>
              </View>
            </View>
            {hardReasons.length ? (
              <View style={styles.reasonList}>
                {hardReasons.map((reason) => <Text key={reason} style={styles.reasonText}>• {prettyReason(reason)}</Text>)}
              </View>
            ) : missingTerms.length ? (
              <Text style={styles.helperText}>Review and accept the current term summaries before starting a copy relationship.</Text>
            ) : (
              <Text style={styles.helperText}>The server currently allows this product scope. Eligibility is checked again when you start or resume copying.</Text>
            )}
            {Object.keys(asRecord(eligibility.limits)).length ? (
              <Text style={styles.helperText}>Server limits: {Object.entries(asRecord(eligibility.limits)).map(([key, value]) => `${key.replace(/_/g, " ")} ${text(value)}`).join(" · ")}</Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.tabRow}>
          <Chip label="Discover" active={tab === "discover"} onPress={() => setTab("discover")} />
          <Chip label="My Copy" active={tab === "portfolio"} onPress={() => setTab("portfolio")} />
        </View>

        {!loaded ? (
          <View style={styles.emptyCard}>
            <Ionicons name="lock-closed-outline" size={30} color={colors.auric300} />
            <Text style={styles.cardTitle}>Check eligibility to continue</Text>
            <Text style={styles.mutedText}>Leaders, terms, balances, and copied activity are fetched from the authenticated Copy Trading API after the access check.</Text>
          </View>
        ) : tab === "discover" ? (
          <>
            <View style={styles.sectionHeading}>
              <View style={styles.grow}>
                <Text style={styles.sectionTitle}>Discover lead traders</Text>
                <Text style={styles.mutedText}>Only server-listed traders for the selected product are shown.</Text>
              </View>
              <Text style={styles.countText}>{leaders.length} leads</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {LEADER_CATEGORIES.map((item) => (
                <Chip
                  key={item.id}
                  label={item.label}
                  active={category === item.id}
                  onPress={() => {
                    setCategory(item.id);
                    void loadData(productScope, twoFactorCode, item.id);
                  }}
                />
              ))}
            </ScrollView>
            {leaders.length ? leaders.map(renderLeader) : (
              <View style={styles.emptyCard}>
                <Ionicons name="search-outline" size={28} color={colors.muted} />
                <Text style={styles.cardTitle}>No public leads available</Text>
                <Text style={styles.mutedText}>The server returned no active lead traders for this product and filter.</Text>
              </View>
            )}
          </>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Copy portfolio</Text>
            <View style={styles.card}>
              <View style={styles.metricsGrid}>
                {portfolioMetrics.map((metric) => <Metric key={metric.label} label={metric.label} value={metric.value} accent={metric.label === "Realized P&L"} />)}
              </View>
              <Text style={styles.helperText}>Portfolio values are reported by the Copy Trading API. Account funds and order availability are verified by the server.</Text>
            </View>

            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Relationships</Text>
              <Text style={styles.countText}>{relationships.length}</Text>
            </View>
            {relationships.length ? relationships.map(renderRelationship) : (
              <View style={styles.emptyCard}><Text style={styles.mutedText}>No copy relationships yet. Discover a lead to review a controlled setup.</Text></View>
            )}

            <Text style={styles.sectionTitle}>Copied positions</Text>
            {positions.length ? positions.slice(0, 20).map((position, index) => (
              <View key={text(position.id, `${text(position.symbol)}-${index}`)} style={styles.activityCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{text(position.symbol, "Market")}</Text>
                  <Text style={styles.statusText}>{text(position.product, "spot").toUpperCase()} · {text(position.side, "—").toUpperCase()}</Text>
                </View>
                <Text style={styles.mutedText}>Remaining {text(position.remaining_quantity, "—")} · Entry {amount(position.average_entry_price, text(position.asset, "USDT"))}</Text>
                <Text style={styles.mutedText}>Realized P&L {amount(position.realized_pnl, text(position.asset, "USDT"))} · {text(position.sync_status, "Status pending")}</Text>
              </View>
            )) : <View style={styles.emptyCard}><Text style={styles.mutedText}>No copied positions are reported.</Text></View>}

            <Text style={styles.sectionTitle}>Recent copy orders</Text>
            {orders.length ? orders.slice(0, 20).map((order, index) => (
              <View key={text(order.id, text(order.copy_order_uuid, `order-${index}`))} style={styles.activityCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.cardTitle}>{text(order.symbol, "Market")} · {text(order.side, "—").toUpperCase()}</Text>
                  <Text style={styles.statusText}>{text(order.status, "UNKNOWN").replace(/_/g, " ").toUpperCase()}</Text>
                </View>
                <Text style={styles.mutedText}>{text(order.product, "spot").toUpperCase()} · Filled {text(order.executed_quantity, "0")} · {text(order.reason_code, "Execution status from server")}</Text>
              </View>
            )) : <View style={styles.emptyCard}><Text style={styles.mutedText}>No copy orders are reported.</Text></View>}
          </>
        )}
      </ScrollView>

      <Modal visible={Boolean(followLeader)} transparent animationType="slide" onRequestClose={closeFollowModal}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { paddingBottom: Math.max(insets.bottom, 18) }]}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={styles.rowBetween}>
                <View style={styles.grow}>
                  <Text style={styles.eyebrow}>COPY SETUP REVIEW</Text>
                  <Text style={styles.modalTitle}>{followLeader ? leaderLabel(followLeader) : "Lead trader"}</Text>
                </View>
                <Pressable onPress={closeFollowModal} disabled={busy} style={styles.closeButton} accessibilityLabel="Close copy setup">
                  <Ionicons name="close" size={20} color={colors.violetText} />
                </Pressable>
              </View>
              <Text style={styles.bodyText}>Copying allocates real account funds. This setup caps each copied trade and limits it to selected markets. Copy trading can still lose the full allocation; the risk profile is not a guarantee or a daily-loss stop.</Text>

              {missingTerms.length ? (
                <View style={styles.modalSection}>
                  <Text style={styles.sectionTitle}>Required term summaries</Text>
                  {missingTerms.map((type) => {
                    const term = termFor(type);
                    return (
                      <Pressable
                        key={type}
                        onPress={() => setTermsChecked((current) => ({ ...current, [type]: !current[type] }))}
                        disabled={!term?.summary.trim()}
                        style={styles.termRow}
                      >
                        <Ionicons
                          name={termsChecked[type] ? "checkbox" : "square-outline"}
                          size={20}
                          color={termsChecked[type] ? colors.auric300 : colors.muted}
                        />
                        <View style={styles.grow}>
                          <Text style={styles.cardTitle}>{type.replace(/_/g, " ")} · {term?.version || "not published"}</Text>
                          <Text style={styles.mutedText}>{term?.summary?.trim() || "The active term summary is not available. Acceptance is disabled until it is published."}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                  <Pressable
                    disabled={!termsReady || hardReasons.length > 0 || busy}
                    onPress={() => void acceptRequiredTerms()}
                    style={[styles.secondaryButton, (!termsReady || hardReasons.length > 0 || busy) ? styles.disabledButton : null]}
                  >
                    {busy ? <ActivityIndicator color={colors.auric300} /> : <Text style={styles.secondaryButtonText}>Accept selected terms</Text>}
                  </Pressable>
                </View>
              ) : (
                <View style={styles.successBanner}>
                  <Ionicons name="checkmark-circle-outline" size={18} color="#86efac" />
                  <Text style={styles.successText}>All current required term versions are accepted for this product.</Text>
                </View>
              )}

              {hardReasons.length ? (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                  <Text style={styles.errorText}>{hardReasons.map(prettyReason).join(" · ")}</Text>
                </View>
              ) : null}

              <Text style={styles.inputLabel}>Total allocation (USDT)</Text>
              <TextInput value={allocation} onChangeText={setAllocation} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor="rgba(245,240,255,0.38)" style={styles.input} />
              <Text style={styles.inputLabel}>Maximum amount per copied trade (USDT)</Text>
              <TextInput value={perTradeLimit} onChangeText={setPerTradeLimit} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor="rgba(245,240,255,0.38)" style={styles.input} />
              <Text style={styles.inputLabel}>Markets to copy (comma separated)</Text>
              <TextInput value={symbolsInput} onChangeText={setSymbolsInput} autoCapitalize="characters" placeholder="BTCUSDT, ETHUSDT" placeholderTextColor="rgba(245,240,255,0.38)" style={styles.input} />

              {productScope === "futures" ? (
                <>
                  <Text style={styles.inputLabel}>Maximum leverage</Text>
                  <TextInput value={maxLeverage} onChangeText={(value) => setMaxLeverage(value.replace(/\D/g, "").slice(0, 3))} keyboardType="number-pad" placeholder="1" placeholderTextColor="rgba(245,240,255,0.38)" style={styles.input} />
                  <Text style={styles.helperText}>Jurisdiction limit: {maxAllowedLeverage || "unavailable"}x. The server applies the strictest market and account leverage cap.</Text>
                </>
              ) : null}

              <Text style={styles.inputLabel}>Risk profile</Text>
              <View style={styles.chipRow}>
                {(["low", "medium", "high"] as const).map((risk) => <Chip key={risk} label={risk.toUpperCase()} active={riskLevel === risk} onPress={() => setRiskLevel(risk)} />)}
              </View>

              <Pressable onPress={() => setRiskAccepted((value) => !value)} style={styles.termRow}>
                <Ionicons name={riskAccepted ? "checkbox" : "square-outline"} size={20} color={riskAccepted ? colors.auric300 : colors.muted} />
                <Text style={styles.bodyText}>I understand copy trading can lose the allocated funds. I have reviewed these limits and authorize the server to create this copy relationship.</Text>
              </Pressable>
              {followValidation ? <Text style={styles.errorText}>{followValidation}</Text> : null}
              {error ? <Text style={styles.errorText}>{error}</Text> : null}
              <View style={styles.actionRow}>
                <Pressable onPress={closeFollowModal} disabled={busy} style={[styles.secondaryButton, styles.halfButton]}>
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={confirmFollow}
                  disabled={!isEligible || missingTerms.length > 0 || hardReasons.length > 0 || Boolean(followValidation) || !riskAccepted || busy}
                  style={[styles.primaryButton, styles.halfButton, (!isEligible || missingTerms.length > 0 || hardReasons.length > 0 || Boolean(followValidation) || !riskAccepted || busy) ? styles.disabledButton : null]}
                >
                  {busy ? <ActivityIndicator color={colors.cosmic950} /> : <Text style={styles.primaryButtonText}>Start copying</Text>}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cosmic950 },
  content: { paddingHorizontal: 18, gap: 14 },
  grow: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 2 },
  backButton: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.04)" },
  headerIcon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(234,185,95,0.1)", borderWidth: 1, borderColor: "rgba(234,185,95,0.2)" },
  eyebrow: { color: colors.auric300, fontSize: 10, letterSpacing: 1.5, fontFamily: fonts.semibold },
  title: { color: colors.violetText, fontSize: 24, marginTop: 3, fontFamily: fonts.display },
  card: { padding: 16, borderRadius: 20, backgroundColor: "rgba(20,17,31,0.96)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", gap: 12 },
  noticeCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 14, borderRadius: 16, backgroundColor: "rgba(234,185,95,0.08)", borderWidth: 1, borderColor: "rgba(234,185,95,0.18)" },
  noticeText: { flex: 1, color: "rgba(245,240,255,0.78)", fontSize: 12, lineHeight: 18, fontFamily: fonts.body },
  sectionTitle: { color: colors.violetText, fontSize: 16, fontFamily: fonts.semibold },
  cardTitle: { color: colors.violetText, fontSize: 14, fontFamily: fonts.semibold },
  modalTitle: { color: colors.violetText, fontSize: 20, marginTop: 4, fontFamily: fonts.display },
  mutedText: { color: colors.muted, fontSize: 12, lineHeight: 17, fontFamily: fonts.body },
  bodyText: { color: "rgba(245,240,255,0.84)", fontSize: 13, lineHeight: 19, fontFamily: fonts.body },
  helperText: { color: "rgba(245,240,255,0.58)", fontSize: 11, lineHeight: 16, fontFamily: fonts.body },
  accessRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: { minHeight: 46, borderRadius: 12, paddingHorizontal: 13, color: colors.violetText, backgroundColor: "rgba(255,255,255,0.04)", borderWidth: 1, borderColor: "rgba(255,255,255,0.11)", fontSize: 14, fontFamily: fonts.body },
  codeInput: { flex: 1 },
  inputLabel: { color: "rgba(245,240,255,0.72)", fontSize: 11, marginTop: 3, fontFamily: fonts.medium },
  primaryButton: { minHeight: 46, paddingHorizontal: 15, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.auric400 },
  primaryButtonText: { color: colors.cosmic950, fontSize: 13, fontFamily: fonts.semibold },
  accessButton: { minWidth: 114 },
  secondaryButton: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(234,185,95,0.28)", backgroundColor: "rgba(234,185,95,0.08)" },
  secondaryButtonText: { color: colors.auric300, fontSize: 12, fontFamily: fonts.semibold },
  disabledButton: { opacity: 0.42 },
  selectorCard: { padding: 14, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.025)", borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", gap: 10 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 13, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.035)" },
  chipActive: { borderColor: "rgba(234,185,95,0.55)", backgroundColor: "rgba(234,185,95,0.14)" },
  chipText: { color: "rgba(245,240,255,0.68)", fontSize: 11, fontFamily: fonts.medium },
  chipTextActive: { color: colors.auric300, fontFamily: fonts.semibold },
  eligibilityCard: { padding: 15, borderRadius: 18, backgroundColor: "rgba(22,20,34,0.98)", borderWidth: 1, borderColor: "rgba(234,185,95,0.18)", gap: 10 },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999 },
  statusActive: { backgroundColor: "rgba(82,183,136,0.14)", borderWidth: 1, borderColor: "rgba(82,183,136,0.28)" },
  statusPaused: { backgroundColor: "rgba(231,173,79,0.12)", borderWidth: 1, borderColor: "rgba(231,173,79,0.24)" },
  statusBlocked: { backgroundColor: "rgba(239,90,103,0.12)", borderWidth: 1, borderColor: "rgba(239,90,103,0.25)" },
  statusText: { color: "rgba(245,240,255,0.78)", fontSize: 10, fontFamily: fonts.semibold },
  reasonList: { gap: 5 },
  reasonText: { color: "#ffc4c9", fontSize: 12, lineHeight: 17, fontFamily: fonts.body },
  tabRow: { flexDirection: "row", gap: 8, marginTop: 2 },
  sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 4 },
  countText: { color: colors.auric300, fontSize: 11, fontFamily: fonts.semibold },
  leaderIdentity: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(234,185,95,0.1)", borderWidth: 1, borderColor: "rgba(234,185,95,0.2)" },
  scorePill: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(163,119,255,0.12)" },
  scoreText: { color: "#ceb9ff", fontSize: 10, fontFamily: fonts.semibold },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  metricsRow: { flexDirection: "row", gap: 8 },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metric: { flex: 1, minWidth: 84, padding: 10, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.035)" },
  metricLabel: { color: "rgba(245,240,255,0.52)", fontSize: 9, lineHeight: 13, fontFamily: fonts.body },
  metricValue: { color: colors.violetText, fontSize: 12, marginTop: 4, fontFamily: fonts.semibold },
  metricAccent: { color: colors.auric300 },
  emptyCard: { alignItems: "center", padding: 22, borderRadius: 18, gap: 10, backgroundColor: "rgba(255,255,255,0.025)", borderWidth: 1, borderColor: "rgba(255,255,255,0.07)" },
  errorBanner: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, borderRadius: 12, backgroundColor: "rgba(239,90,103,0.09)", borderWidth: 1, borderColor: "rgba(239,90,103,0.2)" },
  errorText: { flex: 1, color: "#ffc4c9", fontSize: 12, lineHeight: 17, fontFamily: fonts.body },
  successBanner: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, borderRadius: 12, backgroundColor: "rgba(82,183,136,0.1)", borderWidth: 1, borderColor: "rgba(82,183,136,0.21)" },
  successText: { flex: 1, color: "#bbf7d0", fontSize: 12, lineHeight: 17, fontFamily: fonts.body },
  activityCard: { padding: 13, borderRadius: 14, gap: 7, backgroundColor: "rgba(255,255,255,0.03)", borderWidth: 1, borderColor: "rgba(255,255,255,0.07)" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.modalOverlay },
  modalCard: { maxHeight: "92%", paddingHorizontal: 18, paddingTop: 20, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: "#100d19", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", gap: 12 },
  modalSection: { padding: 13, borderRadius: 14, gap: 10, backgroundColor: "rgba(255,255,255,0.035)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  closeButton: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.06)" },
  termRow: { flexDirection: "row", alignItems: "flex-start", gap: 9, paddingVertical: 5 },
  actionRow: { flexDirection: "row", gap: 9, marginTop: 8, marginBottom: 12 },
  halfButton: { flex: 1 },
});

export default CopyTradingScreen;
