import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type Props = { fontsReady: boolean; onBack: () => void };
type DataRecord = Record<string, unknown>;
type TabName = "Overview" | "Start" | "Strategies" | "Performance" | "Positions" | "History" | "Plans";
type TradingMode = "paper" | "shadow" | "live";
type Period = "24h" | "7d" | "30d" | "90d" | "all";

const TABS: TabName[] = ["Overview", "Start", "Strategies", "Performance", "Positions", "History", "Plans"];
const PERIODS: Period[] = ["24h", "7d", "30d", "90d", "all"];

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

function amount(value: unknown, asset?: string): string {
  const numeric = Number(value);
  const formatted = Number.isFinite(numeric)
    ? numeric.toLocaleString(undefined, { maximumFractionDigits: 4 })
    : "—";
  return asset ? `${formatted} ${asset}` : formatted;
}

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function ExaCard({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

function SectionTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {detail ? <Text style={styles.mutedText}>{detail}</Text> : null}
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  disabled,
  secondary = false,
  danger = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.actionButton,
        secondary && styles.secondaryButton,
        danger && styles.dangerButton,
        disabled && styles.disabledButton,
      ]}
    >
      <Text style={[styles.actionButtonText, secondary && styles.secondaryButtonText, danger && styles.dangerButtonText]}>
        {label}
      </Text>
    </Pressable>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text numberOfLines={1} style={styles.metricValue}>{value}</Text>
      {note ? <Text style={styles.metricNote}>{note}</Text> : null}
    </View>
  );
}

export default function ExaAiTradingScreen({ fontsReady, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const { request } = useAuth();
  const [tab, setTab] = useState<TabName>("Overview");
  const [period, setPeriod] = useState<Period>("30d");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [overview, setOverview] = useState<DataRecord>({});
  const [plans, setPlans] = useState<DataRecord[]>([]);
  const [subscription, setSubscription] = useState<DataRecord | null>(null);
  const [strategies, setStrategies] = useState<DataRecord[]>([]);
  const [balances, setBalances] = useState<DataRecord[]>([]);
  const [balanceReadError, setBalanceReadError] = useState("");
  const [allocations, setAllocations] = useState<DataRecord[]>([]);
  const [activeAllocation, setActiveAllocation] = useState<DataRecord | null>(null);
  const [session, setSession] = useState<DataRecord | null>(null);
  const [positions, setPositions] = useState<DataRecord[]>([]);
  const [trades, setTrades] = useState<DataRecord[]>([]);
  const [performance, setPerformance] = useState<DataRecord>({});
  const [selectedPlan, setSelectedPlan] = useState("");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [asset, setAsset] = useState("");
  const [allocationAmount, setAllocationAmount] = useState("");
  const [strategyId, setStrategyId] = useState("");
  const [mode, setMode] = useState<TradingMode>("paper");
  const [duration, setDuration] = useState("30d");
  const [maxDailyLoss, setMaxDailyLoss] = useState("50");
  const [maxDrawdown, setMaxDrawdown] = useState("8");
  const [liveAuthorized, setLiveAuthorized] = useState(false);

  const loadData = useCallback(async () => {
    setError("");
    try {
      const optionalRequest = (path: string) => request(path).catch((requestError) => ({
        load_error: messageFrom(requestError, "This account data could not be loaded."),
      }));
      const [overviewResult, plansResult, subscriptionResult, strategiesResult, balancesResult, allocationsResult, activeAllocationResult, sessionResult, positionsResult, tradesResult, performanceResult] = await Promise.all([
        request("/api/exaai/overview"),
        request("/api/exaai/plans"),
        request("/api/exaai/subscription"),
        request("/api/exaai/strategies"),
        optionalRequest("/api/accounts/unified-trading/balances"),
        optionalRequest("/api/exaai/allocations"),
        optionalRequest("/api/exaai/allocations/active"),
        request("/api/exaai/sessions/current"),
        request("/api/exaai/positions"),
        request("/api/exaai/trades"),
        request(`/api/exaai/performance?period=${encodeURIComponent(period)}`),
      ]);

      const nextPlans = rowsOf(plansResult);
      const nextStrategies = rowsOf(strategiesResult);
      const nextBalances = rowsOf(balancesResult);
      const allocationData = dataOf(activeAllocationResult);
      const subscriptionData = dataOf(subscriptionResult);
      const sessionData = dataOf(sessionResult);
      const nextAllocations = rowsOf(allocationsResult);
      const balanceError = text(asRecord(balancesResult).load_error);
      const allocationError = text(asRecord(allocationsResult).load_error);
      const activeAllocationError = text(asRecord(activeAllocationResult).load_error);

      setOverview(asRecord(dataOf(overviewResult)));
      setPlans(nextPlans);
      setSubscription(subscriptionData && typeof subscriptionData === "object" ? asRecord(subscriptionData) : null);
      setStrategies(nextStrategies);
      setBalances(nextBalances);
      setBalanceReadError([balanceError, allocationError, activeAllocationError].filter(Boolean).join(" "));
      setAllocations(nextAllocations);
      setActiveAllocation(allocationData && typeof allocationData === "object" ? asRecord(allocationData) : null);
      setSession(sessionData && typeof sessionData === "object" ? asRecord(sessionData) : null);
      setPositions(rowsOf(positionsResult));
      setTrades(rowsOf(tradesResult));
      setPerformance(asRecord(dataOf(performanceResult)));

      setSelectedPlan((current) => current || text(nextPlans[0]?.code));
      setStrategyId((current) => current || text(nextStrategies[0]?.id));
      setAsset((current) => current || text(nextBalances.find((item) => text(item.asset).toUpperCase() === "USDT")?.asset, text(nextBalances[0]?.asset, "USDT")));
      if (allocationData && typeof allocationData === "object") {
        const allocationValue = text(asRecord(allocationData).amount);
        setAllocationAmount((current) => current || allocationValue);
      }
    } catch (loadError) {
      setError(messageFrom(loadError, "ExaAI data could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [period, request]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const status = asRecord(overview.status);
  const capital = asRecord(overview.capital);
  const overviewPerformance = asRecord(overview.performance);
  const equityCurve: unknown[] = Array.isArray(performance.equity_curve) ? performance.equity_curve : [];
  const currentBalance = balances.find((item) => text(item.asset).toUpperCase() === asset.toUpperCase());
  const availableBalance = Number(currentBalance?.transferable ?? currentBalance?.available ?? 0);
  const selectedStrategy = strategies.find((item) => text(item.id) === strategyId);
  const selectedPlanData = plans.find((item) => text(item.code) === selectedPlan);
  const subscriptionStatus = text(subscription?.status);
  const subscriptionActive = subscriptionStatus === "active";
  const subscriptionPresent = subscriptionActive || subscriptionStatus === "past_due";
  const isSessionActive = text(session?.status) === "active";
  const hasCurrentSession = isSessionActive || text(session?.status) === "paused";
  const sessionId = text(session?.id);
  const sessionMode = text(session?.mode, "paper");
  const sessionAllocation = asRecord(session?.allocation);
  const chosenAllocation = activeAllocation ?? allocations.find((item) => text(item.status) === "active") ?? null;

  const performAction = useCallback(async (path: string, body?: DataRecord) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setNotice("ExaAI action completed.");
      await loadData();
    } catch (actionError) {
      setError(messageFrom(actionError, "The ExaAI action could not be completed."));
    } finally {
      setBusy(false);
    }
  }, [loadData, request]);

  const subscribe = () => {
    if (!selectedPlanData || subscriptionPresent) return;
    const price = billingCycle === "annual" && selectedPlanData.annual_price != null
      ? selectedPlanData.annual_price
      : selectedPlanData.price;
    const priceAsset = text(selectedPlanData.settlement_asset, "USDT");
    Alert.alert(
      "Confirm ExaAI plan",
      `Activate ${text(selectedPlanData.name, selectedPlan)} for ${amount(price, priceAsset)} ${billingCycle === "annual" ? "per year" : "per month"}? This will debit your account.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm purchase",
          onPress: () => void performAction("/api/exaai/subscription", { plan_code: selectedPlan, billing_cycle: billingCycle }),
        },
      ],
    );
  };

  const allocateCapital = () => {
    const parsedAmount = Number(allocationAmount);
    if (!currentBalance || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > availableBalance) {
      setError("Enter an amount above zero and no greater than the available Unified Trading balance.");
      return;
    }
    Alert.alert(
      "Allocate trading capital",
      `Allocate ${amount(parsedAmount, asset)} to ExaAI?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Allocate",
          onPress: () => void performAction("/api/exaai/allocations", { asset, amount: allocationAmount }),
        },
      ],
    );
  };

  const startSession = () => {
    if (hasCurrentSession || !chosenAllocation || !selectedStrategy) {
      setError("Choose an active capital allocation and an available strategy before starting.");
      return;
    }
    if (mode === "live" && !liveAuthorized) {
      setError("Live mode requires explicit authorization.");
      return;
    }
    const summary = `${text(selectedStrategy.name, "Selected strategy")} · ${mode.toUpperCase()} mode · ${duration} duration. ${
      mode === "live" ? "Real orders may be submitted." : "This mode will not submit live orders."
    }`;
    Alert.alert(
      mode === "live" ? "Authorize live trading?" : `Start ${mode} session?`,
      summary,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: mode === "live" ? "Start live trading" : "Start session",
          style: mode === "live" ? "destructive" : "default",
          onPress: () => void performAction("/api/exaai/sessions", {
            allocation_id: Number(chosenAllocation.id),
            strategy_id: Number(strategyId),
            mode,
            live_authorization: mode === "live" && liveAuthorized,
            duration,
            max_daily_loss: maxDailyLoss,
            max_drawdown_percent: maxDrawdown,
            eligible_markets: ["BTC/USDT", "ETH/USDT", "SOL/USDT"],
          }),
        },
      ],
    );
  };

  const sessionControl = (action: "pause" | "resume" | "stop") => {
    if (!sessionId) return;
    const path = `/api/exaai/sessions/${sessionId}/${action}`;
    if (action === "stop") {
      Alert.alert("Stop ExaAI session?", "This will stop automated trading for this session.", [
        { text: "Keep running", style: "cancel" },
        { text: "Stop session", style: "destructive", onPress: () => void performAction(path) },
      ]);
    } else {
      void performAction(path);
    }
  };

  const renderOverview = () => (
    <>
      <ExaCard style={styles.heroCard}>
        <View style={styles.heroTop}>
          <View style={styles.aiMark}><Ionicons name="sparkles" size={18} color={colors.auric300} /></View>
          <View style={styles.heroCopy}>
            <Text style={styles.eyebrow}>EXAAI CONTROL CENTER</Text>
            <Text style={styles.heroTitle}>            {isSessionActive ? "Your strategy is running" : text(session?.status) === "paused" ? "Your strategy is paused" : "Put your strategy to work"}</Text>
            <Text style={styles.heroDescription}>
              {hasCurrentSession ? "Monitor and control your current automated trading session." : "Choose a plan, allocate capital, and configure your automated trading session."}
            </Text>
          </View>
        </View>
        <View style={styles.heroActions}>
          <ActionButton label={hasCurrentSession ? "Manage session" : "Set up trading"} onPress={() => setTab("Start")} />
          <ActionButton label="View performance" secondary onPress={() => setTab("Performance")} />
        </View>
      </ExaCard>

      <View style={styles.metricsGrid}>
        <Metric label="Total P/L" value={amount(overviewPerformance.total_pnl, "USDT")} note="Realized + unrealized" />
        <Metric label="Win rate" value={overviewPerformance.win_rate == null ? "—" : `${text(overviewPerformance.win_rate)}%`} note={`${text(overviewPerformance.completed_trades, "0")} completed trades`} />
        <Metric label="Allocated capital" value={amount(capital.allocated_capital, "USDT")} note={`Available ${amount(capital.available_exaai_capital, "USDT")}`} />
        <Metric label="Open positions" value={text(overviewPerformance.open_positions, "0")} note={`Today P/L ${amount(overviewPerformance.today_pnl, "USDT")}`} />
      </View>

      <ExaCard>
        <SectionTitle title="Session control" detail="Check status and take action" />
        {session ? (
          <>
            <View style={styles.sessionSummary}>
              <View style={[styles.statusDot, text(session.status) === "active" ? styles.activeDot : styles.pausedDot]} />
              <View style={styles.sessionSummaryText}>
                <Text style={styles.rowTitle}>{text(asRecord(session.strategy).name, "ExaAI strategy")}</Text>
                <Text style={styles.mutedText}>{text(session.status).toUpperCase()} · {sessionMode.toUpperCase()} · {text(asRecord(session.subscription).plan && asRecord(asRecord(session.subscription).plan).name, "Plan")}</Text>
              </View>
              <Text style={styles.sessionCapital}>{amount(sessionAllocation.amount, text(sessionAllocation.asset, "USDT"))}</Text>
            </View>
            <View style={styles.inlineActions}>
              {text(session.status) === "active"
                ? <ActionButton label={busy ? "Working…" : "Pause"} secondary disabled={busy} onPress={() => sessionControl("pause")} />
                : <ActionButton label={busy ? "Working…" : "Resume"} disabled={busy} onPress={() => sessionControl("resume")} />}
              <ActionButton label="Stop" danger secondary disabled={busy} onPress={() => sessionControl("stop")} />
            </View>
          </>
        ) : (
          <>
            <Text style={styles.bodyText}>No active session. Complete setup to choose a plan, capital allocation, strategy, and risk limits.</Text>
            <ActionButton label="Configure a session" onPress={() => setTab("Start")} />
          </>
        )}
      </ExaCard>

      <ExaCard>
        <SectionTitle title="Account readiness" detail="Based on your live account data" />
        <KeyValue label="Subscription" value={`${text(status.subscription_status, "inactive").toUpperCase()}${status.current_plan ? ` · ${text(status.current_plan)}` : ""}`} />
        <KeyValue label="Strategy" value={text(status.current_strategy, selectedStrategy ? text(selectedStrategy.name) : "Not selected")} />
        <KeyValue label="Maximum drawdown" value={`${text(overviewPerformance.max_drawdown_percent, "0")}%`} last />
      </ExaCard>
    </>
  );

  const renderStart = () => (
    <>
      <ExaCard>
        <SectionTitle title="Trading setup" detail="Complete these steps before activating ExaAI" />
        <SetupStep number="1" title="Subscription" complete={subscriptionActive}>
          {subscriptionActive ? (
            <Text style={styles.successText}>Active plan: {text(asRecord(subscription?.plan).name, "ExaAI plan")}</Text>
          ) : (
            <>
              <Text style={styles.bodyText}>Select a plan in Plans before allocating capital.</Text>
              <ActionButton label="Compare plans" secondary onPress={() => setTab("Plans")} />
            </>
          )}
        </SetupStep>
        <SetupStep number="2" title="Capital allocation" complete={!!chosenAllocation}>
          {chosenAllocation ? (
            <>
              <Text style={styles.bodyText}>Active allocation: {amount(chosenAllocation.amount, text(chosenAllocation.asset, "USDT"))}</Text>
              <Text style={styles.mutedText}>Available balance stays in your Unified Trading account and is validated by the API.</Text>
            </>
          ) : (
            <>
              <Text style={styles.bodyText}>Choose an asset and amount from your available Unified Trading balance.</Text>
              {balanceReadError ? <Text style={styles.warningText}>Account data could not be verified: {balanceReadError}</Text> : null}
              <View style={styles.choiceRow}>
                {balances.filter((item) => Number(item.transferable ?? item.available ?? 0) > 0).slice(0, 5).map((item) => {
                  const balanceAsset = text(item.asset, "USDT");
                  return (
                    <ChoiceChip key={balanceAsset} label={balanceAsset} selected={asset === balanceAsset} onPress={() => setAsset(balanceAsset)} />
                  );
                })}
              </View>
              {currentBalance ? <Text style={styles.balanceLine}>Available: {amount(currentBalance.transferable ?? currentBalance.available, asset)}</Text> : <Text style={styles.warningText}>No available balance found for this asset.</Text>}
              <TextInput
                accessibilityLabel="Capital allocation amount"
                keyboardType="decimal-pad"
                placeholder="Amount to allocate"
                placeholderTextColor="#798596"
                value={allocationAmount}
                onChangeText={setAllocationAmount}
                style={styles.input}
              />
              <ActionButton label={busy ? "Allocating…" : "Allocate capital"} disabled={busy || !subscriptionActive || !currentBalance} onPress={allocateCapital} />
              {!subscriptionActive ? <Text style={styles.warningText}>An active subscription is required before allocating capital.</Text> : null}
            </>
          )}
        </SetupStep>
        <SetupStep number="3" title="Strategy and risk" complete={!!selectedStrategy}>
          <Text style={styles.fieldLabel}>STRATEGY</Text>
          <View style={styles.choiceColumn}>
            {strategies.map((strategy) => (
              <ChoiceCard
                key={text(strategy.id)}
                title={text(strategy.name, "Strategy")}
                detail={`${text(strategy.risk_level, "Risk not rated")} risk · ${text(strategy.description, "Strategy details provided by ExaAI")}`}
                selected={strategyId === text(strategy.id)}
                onPress={() => setStrategyId(text(strategy.id))}
              />
            ))}
          </View>
          <Text style={styles.fieldLabel}>TRADING MODE</Text>
          <View style={styles.choiceRow}>
            {(["paper", "shadow", "live"] as TradingMode[]).map((value) => (
              <ChoiceChip key={value} label={value.toUpperCase()} selected={mode === value} onPress={() => {
                setMode(value);
                if (value !== "live") setLiveAuthorized(false);
              }} />
            ))}
          </View>
          <Text style={styles.modeDescription}>
            {mode === "paper" ? "Paper mode records simulated decisions and does not submit real orders." : mode === "shadow" ? "Shadow mode monitors strategy decisions without submitting real orders." : "Live mode can submit real orders and expose your capital to market risk."}
          </Text>
          {mode === "live" ? (
            <View style={styles.authorizationRow}>
              <View style={styles.authorizationCopy}>
                <Text style={styles.rowTitle}>Authorize live trading</Text>
                <Text style={styles.mutedText}>Required before a live session can be created.</Text>
              </View>
              <Switch
                accessibilityLabel="Authorize live trading"
                value={liveAuthorized}
                onValueChange={setLiveAuthorized}
                trackColor={{ false: "#384151", true: "#927127" }}
                thumbColor={liveAuthorized ? colors.auric300 : "#d1d5db"}
              />
            </View>
          ) : null}
          <Text style={styles.fieldLabel}>SESSION DURATION</Text>
          <View style={styles.choiceRow}>
            {["24h", "7d", "30d", "90d", "manual"].map((value) => (
              <ChoiceChip key={value} label={value} selected={duration === value} onPress={() => setDuration(value)} />
            ))}
          </View>
          <View style={styles.riskFields}>
            <View style={styles.riskField}>
              <Text style={styles.fieldLabel}>MAX DAILY LOSS (USDT)</Text>
              <TextInput keyboardType="decimal-pad" value={maxDailyLoss} onChangeText={setMaxDailyLoss} style={styles.input} />
            </View>
            <View style={styles.riskField}>
              <Text style={styles.fieldLabel}>MAX DRAWDOWN (%)</Text>
              <TextInput keyboardType="decimal-pad" value={maxDrawdown} onChangeText={setMaxDrawdown} style={styles.input} />
            </View>
          </View>
          <ActionButton
            label={busy ? "Starting…" : mode === "live" ? "Review and start live" : `Start ${mode} session`}
            disabled={busy || !subscriptionActive || !chosenAllocation || !selectedStrategy || hasCurrentSession || (mode === "live" && !liveAuthorized)}
            onPress={startSession}
          />
        </SetupStep>
      </ExaCard>
    </>
  );

  const renderStrategies = () => (
    <ExaCard>
      <SectionTitle title="Available strategies" detail="Select a strategy in setup to configure a session" />
      {strategies.length ? strategies.map((strategy) => (
        <ChoiceCard
          key={text(strategy.id)}
          title={text(strategy.name, "Strategy")}
          detail={`${text(strategy.risk_level, "Risk not rated")} risk · ${text(strategy.description, "Strategy details provided by ExaAI")}`}
          selected={strategyId === text(strategy.id)}
          onPress={() => {
            setStrategyId(text(strategy.id));
            setTab("Start");
          }}
        />
      )) : <EmptyState text="No strategies are currently available for your account." />}
    </ExaCard>
  );

  const renderPerformance = () => (
    <ExaCard>
      <SectionTitle title="Performance" detail="Reported by ExaAI for the selected period" />
      <View style={styles.choiceRow}>
        {PERIODS.map((value) => <ChoiceChip key={value} label={value} selected={period === value} onPress={() => setPeriod(value)} />)}
      </View>
      <View style={styles.metricsGrid}>
        <Metric label="Net P/L" value={amount(performance.net_pnl, "USDT")} />
        <Metric label="Realized P/L" value={amount(performance.realized_pnl, "USDT")} />
        <Metric label="Unrealized P/L" value={amount(performance.unrealized_pnl, "USDT")} />
        <Metric label="Win rate" value={performance.win_rate == null ? "—" : `${text(performance.win_rate)}%`} />
        <Metric label="Trades" value={text(performance.total_trades, "0")} />
        <Metric label="Trading fees" value={amount(performance.trading_fees, "USDT")} />
      </View>
      {equityCurve.length ? (
        <View style={styles.equityList}>
          <Text style={styles.fieldLabel}>EQUITY HISTORY</Text>
          {equityCurve.slice(-8).reverse().map((entry, index) => {
            const point = asRecord(entry);
            return <KeyValue key={`${text(point.date, text(point.created_at, "point"))}-${index}`} label={text(point.date, text(point.created_at, `Point ${index + 1}`))} value={amount(point.equity ?? point.pnl, "USDT")} last={index === Math.min(equityCurve.length, 8) - 1} />;
          })}
        </View>
      ) : <EmptyState text="No performance history is available for this period yet." />}
    </ExaCard>
  );

  const renderOrders = (items: DataRecord[], empty: string) => items.length ? items.map((item, index) => (
    <ExaCard key={text(item.id, `${text(item.pair, "order")}-${index}`)}>
      <View style={styles.orderTop}>
        <View>
          <Text style={styles.rowTitle}>{text(item.pair, text(item.symbol, "ExaAI order"))}</Text>
          <Text style={styles.mutedText}>{text(item.side, "—").toUpperCase()} · {text(item.status, "—").toUpperCase()}</Text>
        </View>
        <Text style={[styles.orderPnl, Number(item.unrealized_pnl ?? item.realized_pnl ?? 0) < 0 && styles.negativeText]}>
          {amount(item.unrealized_pnl ?? item.realized_pnl, text(item.quote_asset, "USDT"))}
        </Text>
      </View>
      <KeyValue label="Size" value={amount(item.quantity ?? item.amount, text(item.base_asset, ""))} />
      <KeyValue label="Entry price" value={amount(item.entry_price, text(item.quote_asset, "USDT"))} last />
    </ExaCard>
  )) : <ExaCard><EmptyState text={empty} /></ExaCard>;

  const renderPlans = () => (
    <>
      {subscriptionPresent ? (
        <ExaCard style={styles.currentPlanCard}>
          <Text style={styles.eyebrow}>CURRENT SUBSCRIPTION</Text>
          <Text style={styles.planName}>{text(asRecord(subscription?.plan).name, "ExaAI plan")}</Text>
        <Text style={styles.bodyText}>Status: {subscriptionStatus.toUpperCase()} · Renews {text(subscription?.renewal_at, "as shown in your account")}</Text>
        <Text style={styles.warningText}>A second plan purchase is disabled while this subscription is current.</Text>
        </ExaCard>
      ) : null}
      {plans.length ? plans.map((plan) => {
        const code = text(plan.code);
        const isSelected = selectedPlan === code;
        const price = billingCycle === "annual" && plan.annual_price != null ? plan.annual_price : plan.price;
        return (
          <Pressable key={code} onPress={() => setSelectedPlan(code)} style={[styles.planCard, isSelected && styles.selectedPlanCard]}>
            <View style={styles.planHeader}>
              <View>
                <Text style={styles.planName}>{text(plan.name, code)}</Text>
                <Text style={styles.mutedText}>{text(plan.execution_tier, "Standard")} execution · {text(plan.analytics_level, "Core")} analytics</Text>
              </View>
              <Ionicons name={isSelected ? "checkmark-circle" : "ellipse-outline"} size={21} color={isSelected ? colors.auric300 : "#6f7a8a"} />
            </View>
            <Text style={styles.planPrice}>{amount(price, text(plan.settlement_asset, "USDT"))}<Text style={styles.planInterval}> / {billingCycle === "annual" ? "year" : "month"}</Text></Text>
            <Text style={styles.mutedText}>Capital limit: {amount(plan.capital_limit, text(plan.settlement_asset, "USDT"))} · Up to {text(plan.max_open_positions, "—")} open positions</Text>
            {Array.isArray(plan.description) ? <Text style={styles.bodyText}>{plan.description.map((entry) => text(entry)).join(" · ")}</Text> : typeof plan.description === "string" ? <Text style={styles.bodyText}>{plan.description}</Text> : null}
          </Pressable>
        );
      }) : <ExaCard><EmptyState text="No ExaAI plans are currently available." /></ExaCard>}
      <ExaCard>
        <SectionTitle title="Billing cycle" />
        <View style={styles.choiceRow}>
          <ChoiceChip label="Monthly" selected={billingCycle === "monthly"} onPress={() => setBillingCycle("monthly")} />
          <ChoiceChip label="Annual" selected={billingCycle === "annual"} onPress={() => setBillingCycle("annual")} />
        </View>
        <Text style={styles.mutedText}>Plan activation debits the displayed amount from your account. Review the confirmation before purchasing.</Text>
        <ActionButton
          label={busy ? "Processing…" : subscriptionPresent ? "Plan already current" : "Review plan purchase"}
          disabled={busy || subscriptionPresent || !selectedPlanData}
          onPress={subscribe}
        />
      </ExaCard>
    </>
  );

  const content = tab === "Overview"
    ? renderOverview()
    : tab === "Start"
      ? renderStart()
      : tab === "Strategies"
        ? renderStrategies()
        : tab === "Performance"
          ? renderPerformance()
          : tab === "Positions"
            ? renderOrders(positions, "There are no open ExaAI positions.")
            : tab === "History"
              ? renderOrders(trades, "No ExaAI trade history is available yet.")
              : renderPlans();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to dashboard" onPress={onBack} style={styles.backButton}>
          <Ionicons name="chevron-back" size={22} color="#f4f6f8" />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={[styles.headerTitle, !fontsReady && styles.systemFont]}>ExaAI Trading</Text>
          <Text style={styles.headerSubtitle}>Automated strategy control</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh ExaAI data" onPress={() => void loadData()} style={styles.refreshButton}>
          <Ionicons name="refresh-outline" size={19} color={colors.auric300} />
        </Pressable>
      </View>
      {loading ? (
        <View style={styles.loadingState}><ActivityIndicator color={colors.auric300} /><Text style={styles.mutedText}>Loading ExaAI account data…</Text></View>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBar}>
            {TABS.map((name) => (
              <Pressable key={name} onPress={() => setTab(name)} style={[styles.tab, tab === name && styles.activeTab]}>
                <Text style={[styles.tabText, tab === name && styles.activeTabText]}>{name}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 14) + 18 }]} showsVerticalScrollIndicator={false}>
            {error ? (
              <View accessibilityRole="alert" style={styles.errorBanner}>
                <Ionicons name="alert-circle-outline" size={18} color="#fda4af" />
                <Text style={styles.errorText}>{error}</Text>
                <Pressable onPress={() => void loadData()}><Text style={styles.retryText}>Retry</Text></Pressable>
              </View>
            ) : null}
            {notice ? <View style={styles.successBanner}><Ionicons name="checkmark-circle-outline" size={17} color="#86efac" /><Text style={styles.successText}>{notice}</Text></View> : null}
            {content}
            <Text style={styles.disclaimer}>Automated trading involves risk. Review your mode, allocation, and risk limits before starting.</Text>
          </ScrollView>
          {busy ? <View style={styles.busyOverlay} pointerEvents="none"><ActivityIndicator color={colors.auric300} /></View> : null}
        </>
      )}
    </View>
  );
}

function KeyValue({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.keyValue, last && styles.lastKeyValue]}>
      <Text style={styles.keyLabel}>{label}</Text>
      <Text style={styles.keyValueText}>{value}</Text>
    </View>
  );
}

function SetupStep({ number, title, complete, children }: { number: string; title: string; complete: boolean; children: ReactNode }) {
  return (
    <View style={styles.setupStep}>
      <View style={styles.setupHeading}>
        <View style={[styles.stepNumber, complete && styles.completedStep]}><Text style={styles.stepNumberText}>{complete ? "✓" : number}</Text></View>
        <Text style={styles.setupTitle}>{title}</Text>
        <Text style={[styles.stepState, complete && styles.successText]}>{complete ? "READY" : "SETUP"}</Text>
      </View>
      <View style={styles.setupBody}>{children}</View>
    </View>
  );
}

function ChoiceChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.choiceChip, selected && styles.selectedChoiceChip]}>
      <Text style={[styles.choiceChipText, selected && styles.selectedChoiceChipText]}>{label}</Text>
    </Pressable>
  );
}

function ChoiceCard({ title, detail, selected, onPress }: { title: string; detail: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.choiceCard, selected && styles.selectedChoiceCard]}>
      <View style={styles.choiceCardCopy}><Text style={styles.rowTitle}>{title}</Text><Text style={styles.mutedText}>{detail}</Text></View>
      <Ionicons name={selected ? "radio-button-on" : "radio-button-off"} size={19} color={selected ? colors.auric300 : "#6f7a8a"} />
    </Pressable>
  );
}

function EmptyState({ text: label }: { text: string }) {
  return <Text style={styles.emptyState}>{label}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080b12" },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 15, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)" },
  backButton: { width: 38, height: 38, borderRadius: 13, backgroundColor: "#111722", alignItems: "center", justifyContent: "center" },
  headerText: { flex: 1, marginLeft: 11 },
  headerTitle: { color: "#f5f7fa", fontFamily: fonts.display, fontSize: 17 },
  systemFont: { fontFamily: "System" },
  headerSubtitle: { color: "#8792a2", fontFamily: fonts.body, fontSize: 10, marginTop: 2 },
  refreshButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  tabBar: { paddingHorizontal: 14, paddingVertical: 10, gap: 7 },
  tab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: "#111722", borderWidth: 1, borderColor: "rgba(255,255,255,0.05)" },
  activeTab: { backgroundColor: "rgba(210,172,91,0.16)", borderColor: "rgba(210,172,91,0.38)" },
  tabText: { color: "#9aa5b3", fontFamily: fonts.medium, fontSize: 10 },
  activeTabText: { color: colors.auric300, fontFamily: fonts.semibold },
  content: { paddingHorizontal: 14, paddingTop: 3, gap: 11 },
  loadingState: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  card: { padding: 14, borderRadius: 17, backgroundColor: "#10151e", borderWidth: 1, borderColor: "rgba(255,255,255,0.065)", gap: 11 },
  heroCard: { backgroundColor: "#15151a", borderColor: "rgba(210,172,91,0.23)" },
  heroTop: { flexDirection: "row", gap: 11, alignItems: "flex-start" },
  aiMark: { width: 38, height: 38, borderRadius: 13, backgroundColor: "rgba(210,172,91,0.12)", alignItems: "center", justifyContent: "center" },
  heroCopy: { flex: 1 },
  eyebrow: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1.4 },
  heroTitle: { color: "#f5f7fa", fontFamily: fonts.display, fontSize: 18, marginTop: 4 },
  heroDescription: { color: "#a1abb9", fontFamily: fonts.body, fontSize: 10, lineHeight: 15, marginTop: 4 },
  heroActions: { flexDirection: "row", gap: 8, marginTop: 3 },
  actionButton: { flex: 1, minHeight: 40, paddingHorizontal: 11, borderRadius: 12, backgroundColor: colors.auric300, alignItems: "center", justifyContent: "center" },
  actionButtonText: { color: "#101216", fontFamily: fonts.semibold, fontSize: 10, textAlign: "center" },
  secondaryButton: { backgroundColor: "#171e29", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  secondaryButtonText: { color: "#e5e9ef" },
  dangerButton: { backgroundColor: "#35191d", borderColor: "rgba(244,114,132,0.25)" },
  dangerButtonText: { color: "#fda4af" },
  disabledButton: { opacity: 0.45 },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  metric: { width: "48%", minHeight: 82, padding: 11, borderRadius: 14, backgroundColor: "#10151e", borderWidth: 1, borderColor: "rgba(255,255,255,0.06)", justifyContent: "center" },
  metricLabel: { color: "#8995a5", fontFamily: fonts.medium, fontSize: 9 },
  metricValue: { color: "#f1f3f5", fontFamily: fonts.semibold, fontSize: 15, marginTop: 6 },
  metricNote: { color: "#758192", fontFamily: fonts.body, fontSize: 8, marginTop: 4 },
  sectionHeading: { gap: 3, marginBottom: 2 },
  sectionTitle: { color: "#f1f3f5", fontFamily: fonts.semibold, fontSize: 13 },
  mutedText: { color: "#8995a5", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  bodyText: { color: "#bdc6d0", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  sessionSummary: { flexDirection: "row", alignItems: "center", gap: 9 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  activeDot: { backgroundColor: "#4ade80" },
  pausedDot: { backgroundColor: "#fbbf24" },
  sessionSummaryText: { flex: 1 },
  rowTitle: { color: "#f2f4f7", fontFamily: fonts.semibold, fontSize: 11 },
  sessionCapital: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10 },
  inlineActions: { flexDirection: "row", gap: 8, marginTop: 3 },
  keyValue: { minHeight: 34, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 9, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.055)" },
  lastKeyValue: { borderBottomWidth: 0 },
  keyLabel: { color: "#8995a5", fontFamily: fonts.body, fontSize: 9 },
  keyValueText: { color: "#e5e9ef", fontFamily: fonts.medium, fontSize: 9, textAlign: "right", flexShrink: 1 },
  setupStep: { paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.07)" },
  setupHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepNumber: { width: 23, height: 23, borderRadius: 12, backgroundColor: "#252d39", alignItems: "center", justifyContent: "center" },
  completedStep: { backgroundColor: "rgba(74,222,128,0.16)" },
  stepNumberText: { color: "#d7dee7", fontFamily: fonts.semibold, fontSize: 9 },
  setupTitle: { flex: 1, color: "#e7ebef", fontFamily: fonts.semibold, fontSize: 11 },
  stepState: { color: "#798596", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 0.8 },
  setupBody: { gap: 9, paddingLeft: 31, paddingTop: 9 },
  successText: { color: "#86efac", fontFamily: fonts.medium, fontSize: 10 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  choiceChip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 18, backgroundColor: "#171e29", borderWidth: 1, borderColor: "rgba(255,255,255,0.07)" },
  selectedChoiceChip: { backgroundColor: "rgba(210,172,91,0.14)", borderColor: "rgba(210,172,91,0.45)" },
  choiceChipText: { color: "#a8b2bf", fontFamily: fonts.medium, fontSize: 9 },
  selectedChoiceChipText: { color: colors.auric300, fontFamily: fonts.semibold },
  choiceColumn: { gap: 7 },
  choiceCard: { flexDirection: "row", alignItems: "center", gap: 9, padding: 10, borderRadius: 12, backgroundColor: "#141a24", borderWidth: 1, borderColor: "rgba(255,255,255,0.065)" },
  selectedChoiceCard: { borderColor: "rgba(210,172,91,0.45)", backgroundColor: "rgba(210,172,91,0.06)" },
  choiceCardCopy: { flex: 1, gap: 3 },
  fieldLabel: { color: "#8995a5", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1 },
  balanceLine: { color: "#b9c3cf", fontFamily: fonts.medium, fontSize: 9 },
  warningText: { color: "#f2d394", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  input: { minHeight: 42, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.11)", backgroundColor: "#090e16", paddingHorizontal: 11, color: "#f1f3f5", fontFamily: fonts.medium, fontSize: 11 },
  modeDescription: { color: "#9aa5b3", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  authorizationRow: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 6 },
  authorizationCopy: { flex: 1, gap: 3 },
  riskFields: { flexDirection: "row", gap: 8 },
  riskField: { flex: 1, gap: 6 },
  equityList: { gap: 2, marginTop: 8 },
  emptyState: { color: "#8995a5", fontFamily: fonts.body, fontSize: 10, lineHeight: 15, textAlign: "center", paddingVertical: 14 },
  orderTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  orderPnl: { color: "#86efac", fontFamily: fonts.semibold, fontSize: 10 },
  negativeText: { color: "#fda4af" },
  currentPlanCard: { borderColor: "rgba(74,222,128,0.2)" },
  planCard: { padding: 14, borderRadius: 15, backgroundColor: "#10151e", borderWidth: 1, borderColor: "rgba(255,255,255,0.07)", gap: 8 },
  selectedPlanCard: { borderColor: "rgba(210,172,91,0.5)" },
  planHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  planName: { color: "#f1f3f5", fontFamily: fonts.display, fontSize: 15 },
  planPrice: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 17 },
  planInterval: { color: "#9aa5b3", fontFamily: fonts.body, fontSize: 9 },
  errorBanner: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12, backgroundColor: "rgba(244,63,94,0.1)", borderWidth: 1, borderColor: "rgba(244,63,94,0.2)" },
  errorText: { flex: 1, color: "#fda4af", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  retryText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 9 },
  successBanner: { flexDirection: "row", alignItems: "center", gap: 7, padding: 10, borderRadius: 12, backgroundColor: "rgba(74,222,128,0.08)" },
  disclaimer: { color: "#707c8c", fontFamily: fonts.body, fontSize: 8, lineHeight: 13, textAlign: "center", paddingHorizontal: 12, paddingVertical: 7 },
  busyOverlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(3,6,12,0.18)" },
});
