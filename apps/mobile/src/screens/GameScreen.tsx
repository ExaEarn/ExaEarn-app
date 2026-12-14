import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type GameScreenProps = {
  fontsReady: boolean;
  onBack: () => void;
};

type JsonRecord = Record<string, unknown>;
type GameRound = {
  roundUuid: string;
  roundNumber: number | null;
  status: string;
  asset: string;
  currentMultiplier: string;
  crashMultiplier: string | null;
  growthRate: string;
  startsAt: string | null;
  crashesAt: string | null;
  players: number;
  totalStake: string;
  serverSeedHash: string;
  serverSeed?: string | null;
  settledAt: string | null;
};
type GameBet = {
  betUuid: string;
  roundUuid: string;
  roundNumber: number | null;
  panelSlot: number;
  asset: string;
  stake: string;
  autoCashout: string | null;
  status: string;
  cashoutMultiplier: string | null;
  payout: string;
  placedAt: string | null;
  settledAt: string | null;
  player: string;
};
type GameSettings = {
  enabledAssets: string[];
  defaultAsset: string;
  minStake: string;
  maxStake: string;
  productControl: JsonRecord;
  responsibleGaming: JsonRecord;
};
type GameState = {
  serverTime: string | null;
  round: GameRound;
  history: GameRound[];
  liveBets: GameBet[];
  myBets: GameBet[];
  settings: GameSettings;
};
type EntryPanel = { amount: string; autoCollect: string };
type Balance = { asset: string; available: string };

const initialPanels: EntryPanel[] = [
  { amount: "10", autoCollect: "2.00" },
  { amount: "10", autoCollect: "2.00" },
];

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function responseData(value: unknown): JsonRecord {
  const record = asRecord(value);
  const data = asRecord(record?.data);
  if (data) return data;
  if (record) return record;
  throw new Error("The game service returned an invalid response.");
}

function stringValue(record: JsonRecord, key: string, fallback = ""): string {
  const value = record[key];
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

function numberValue(value: unknown, fallback = 0): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : fallback;
}

function parseRound(value: unknown): GameRound {
  const row = asRecord(value);
  if (!row || typeof row.round_uuid !== "string" || typeof row.status !== "string") {
    throw new Error("The game service returned an invalid round.");
  }
  return {
    roundUuid: row.round_uuid,
    roundNumber: Number.isFinite(Number(row.round_number)) ? Number(row.round_number) : null,
    status: row.status,
    asset: stringValue(row, "asset"),
    currentMultiplier: stringValue(row, "current_multiplier", "1"),
    crashMultiplier: optionalString(row.crash_multiplier),
    growthRate: stringValue(row, "growth_rate", "0"),
    startsAt: optionalString(row.starts_at),
    crashesAt: optionalString(row.crashes_at),
    players: numberValue(row.players),
    totalStake: stringValue(row, "total_stake", "0"),
    serverSeedHash: stringValue(row, "server_seed_hash"),
    serverSeed: optionalString(row.server_seed),
    settledAt: optionalString(row.settled_at),
  };
}

function parseBet(value: unknown): GameBet | null {
  const row = asRecord(value);
  if (!row || typeof row.bet_uuid !== "string") return null;
  return {
    betUuid: row.bet_uuid,
    roundUuid: stringValue(row, "round_uuid"),
    roundNumber: Number.isFinite(Number(row.round_number)) ? Number(row.round_number) : null,
    panelSlot: numberValue(row.panel_slot),
    asset: stringValue(row, "asset"),
    stake: stringValue(row, "stake", "0"),
    autoCashout: optionalString(row.auto_cashout),
    status: stringValue(row, "status"),
    cashoutMultiplier: optionalString(row.cashout_multiplier),
    payout: stringValue(row, "payout", "0"),
    placedAt: optionalString(row.placed_at),
    settledAt: optionalString(row.settled_at),
    player: stringValue(row, "player", "Pilot"),
  };
}

function parseGameState(payload: unknown): GameState {
  const data = responseData(payload);
  const settings = asRecord(data.settings) ?? {};
  const control = asRecord(settings.product_control) ?? {};
  const responsibleGaming = asRecord(settings.responsible_gaming) ?? {};
  const enabledAssets = Array.isArray(settings.enabled_assets)
    ? settings.enabled_assets.filter((asset): asset is string => typeof asset === "string" && asset.length > 0)
    : [];
  const history = Array.isArray(data.history) ? data.history.map(parseRound) : [];
  const liveBets = Array.isArray(data.live_bets)
    ? data.live_bets.map(parseBet).filter((bet): bet is GameBet => bet !== null)
    : [];
  const myBets = Array.isArray(data.my_bets)
    ? data.my_bets.map(parseBet).filter((bet): bet is GameBet => bet !== null)
    : [];

  return {
    serverTime: optionalString(data.server_time),
    round: parseRound(data.round),
    history,
    liveBets,
    myBets,
    settings: {
      enabledAssets,
      defaultAsset: stringValue(settings, "default_asset"),
      minStake: stringValue(settings, "min_stake", "1"),
      maxStake: stringValue(settings, "max_stake", "1000"),
      productControl: control,
      responsibleGaming,
    },
  };
}

function cleanInput(value: string): string {
  const normalized = value.replace(/[^0-9.]/g, "");
  const [whole, ...fraction] = normalized.split(".");
  return fraction.length ? `${whole}.${fraction.join("")}` : whole;
}

function formatMoney(value: unknown, asset = "USDT"): string {
  const amount = numberValue(value);
  return `${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 8 })} ${asset}`;
}

function formatMultiplier(value: unknown): string {
  return `${numberValue(value, 1).toFixed(2)}×`;
}

function formatTime(value: string | null | undefined): string {
  if (!value) return "--";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function computeMultiplier(round: GameRound, nowMs: number): number {
  if (!round.startsAt || !round.growthRate) return numberValue(round.currentMultiplier, 1);
  const startMs = new Date(round.startsAt).getTime();
  const crashMs = round.crashesAt ? new Date(round.crashesAt).getTime() : Number.NaN;
  const crash = numberValue(round.crashMultiplier || round.currentMultiplier, 1);
  if (round.status === "completed" || (Number.isFinite(crashMs) && nowMs >= crashMs)) return crash;
  if (!Number.isFinite(startMs) || nowMs <= startMs) return 1;
  const elapsedSeconds = Math.max(0, (nowMs - startMs) / 1000);
  return Math.min(Math.exp(numberValue(round.growthRate) * elapsedSeconds), crash || 1);
}

function stageLabel(multiplier: number): string {
  if (multiplier >= 20) return "Orbit";
  if (multiplier >= 5) return "Stratosphere";
  if (multiplier >= 2) return "Cruising";
  return "Takeoff";
}

function roundHeadline(round: GameRound | null): string {
  if (!round) return "Preparing runway…";
  if (round.status === "betting") return "Boarding is open";
  if (round.status === "running") return "Round active";
  return `Flight completed at ${formatMultiplier(round.crashMultiplier || round.currentMultiplier)}`;
}

function entryStatus(status: string, roundStatus: string): string {
  if (status === "cashed_out") return "Collected";
  if (status === "lost") return "Round ended";
  if (status === "cancelled") return "Cancelled";
  if (status === "placed" && roundStatus === "running") return "Active";
  return status === "placed" ? "Waiting" : status;
}

function Scene({ multiplier, status }: { multiplier: number; status: string }) {
  const progress = status === "betting"
    ? 0.04
    : status === "running"
      ? Math.min(1, Math.log(Math.max(1, multiplier)) / Math.log(25))
      : 0;
  const stage = stageLabel(multiplier);
  const flight = status === "running";

  return (
    <LinearGradient
      colors={["#152650", "#0b1734", "#080e1d"]}
      style={styles.scene}
    >
      <View style={[styles.sceneStar, { top: "18%", left: "18%" }]} />
      <View style={[styles.sceneStar, { top: "24%", left: "62%" }]} />
      <View style={[styles.sceneStar, { top: "40%", left: "83%" }]} />
      <View style={[styles.sceneCloud, { left: "12%", bottom: "18%" }]} />
      <View style={[styles.sceneCloud, { right: "10%", bottom: "32%" }]} />
      <View
        style={[
          styles.sceneTrail,
          {
            width: `${18 + progress * 50}%`,
            bottom: `${20 + progress * 45}%`,
          },
        ]}
      />
      <View
        style={[
          styles.scenePlane,
          {
            left: `${10 + progress * 70}%`,
            bottom: `${18 + progress * 48}%`,
            transform: [{ rotate: flight ? "-18deg" : "-5deg" }, { scale: 1 + progress * 0.25 }],
          },
        ]}
      >
        <Ionicons name="airplane" size={34} color="#f8d77d" />
      </View>
      <View style={styles.sceneCaption}>
        <Ionicons name="sparkles-outline" size={14} color="#9fc3ff" />
        <Text style={styles.sceneCaptionText}>{stage} · Server-authoritative round</Text>
      </View>
    </LinearGradient>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryLine}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

export default function GameScreen({ fontsReady, onBack }: GameScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { request, user, authReady } = useAuth();
  const [game, setGame] = useState<GameState | null>(null);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [selectedAsset, setSelectedAsset] = useState("USDT");
  const [panels, setPanels] = useState<EntryPanel[]>(initialPanels);
  const [selectedHistory, setSelectedHistory] = useState<GameRound | null>(null);
  const [fairness, setFairness] = useState<JsonRecord | null>(null);
  const [serverOffset, setServerOffset] = useState(0);
  const [displayMultiplier, setDisplayMultiplier] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stateError, setStateError] = useState("");
  const [balanceError, setBalanceError] = useState("");
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const idempotencyKeys = useRef(new Map<string, string>());

  const refreshState = useCallback(async (showError = true) => {
    try {
      const next = parseGameState(await request<unknown>("/api/games/flight/state", {
        method: "GET",
        timeoutMs: 10000,
      }));
      setGame(next);
      setStateError("");
      if (next.serverTime) {
        setServerOffset(new Date(next.serverTime).getTime() - Date.now());
      }
      if (next.settings.enabledAssets.length) {
        setSelectedAsset((current) => (
          next.settings.enabledAssets.includes(current)
            ? current
            : next.settings.enabledAssets.includes(next.settings.defaultAsset)
              ? next.settings.defaultAsset
              : next.settings.enabledAssets[0]
        ));
      }
    } catch (error) {
      if (showError) {
        setStateError(error instanceof Error ? error.message : "Unable to load the current flight round.");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [request]);

  const fetchBalances = useCallback(async () => {
    if (!user) {
      setBalances([]);
      setBalanceError("");
      return;
    }
    try {
      const payload = await request<unknown>("/api/wallet/balances", {
        method: "GET",
        timeoutMs: 10000,
      });
      const data = asRecord(payload)?.data;
      if (!Array.isArray(data)) {
        throw new Error("The wallet service returned invalid balances.");
      }
      setBalances(data.flatMap((item): Balance[] => {
        const row = asRecord(item);
        const asset = row ? stringValue(row, "asset", stringValue(row, "currency", stringValue(row, "symbol"))).toUpperCase() : "";
        const available = row ? stringValue(row, "available", stringValue(row, "balance", "0")) : "0";
        return asset ? [{ asset, available }] : [];
      }));
      setBalanceError("");
    } catch (error) {
      setBalanceError(error instanceof Error ? error.message : "Unable to load your game balance.");
    }
  }, [request, user]);

  useEffect(() => {
    void refreshState();
    void fetchBalances();
    const stateTimer = setInterval(() => void refreshState(false), 4000);
    const balanceTimer = user ? setInterval(() => void fetchBalances(), 30000) : null;
    return () => {
      clearInterval(stateTimer);
      if (balanceTimer) clearInterval(balanceTimer);
    };
  }, [fetchBalances, refreshState, user]);

  useEffect(() => {
    if (!game?.round) {
      setDisplayMultiplier(1);
      return undefined;
    }
    const update = () => setDisplayMultiplier(computeMultiplier(game.round, Date.now() + serverOffset));
    update();
    const timer = setInterval(update, 80);
    return () => clearInterval(timer);
  }, [game?.round, serverOffset]);

  const round = game?.round ?? null;
  const enabledAssets = game?.settings.enabledAssets ?? [];
  const productControl = game?.settings.productControl ?? {};
  const entryMode = productControl.real_money_mode === "READY" ? "real" : "demo";
  const isRealMoneyReady = entryMode === "real";
  const selectedBalance = balances.find((item) => item.asset === selectedAsset);
  const assetBalance = numberValue(selectedBalance?.available);
  const displayBalance = isRealMoneyReady ? assetBalance : 1000;
  const historySelection = selectedHistory || game?.history[0] || null;
  const currentStage = stageLabel(displayMultiplier);
  const myOpenEntries = useMemo(
    () => (game?.myBets ?? []).filter((entry) => entry.roundUuid === round?.roundUuid),
    [game?.myBets, round?.roundUuid],
  );
  const wide = width >= 900;

  const updatePanel = (index: number, field: keyof EntryPanel, value: string) => {
    const nextValue = field === "amount" || field === "autoCollect" ? cleanInput(value) : value;
    setPanels((current) => current.map((panel, panelIndex) => (
      panelIndex === index ? { ...panel, [field]: nextValue } : panel
    )));
  };

  const panelError = (index: number): string => {
    const panel = panels[index];
    const amount = numberValue(panel.amount);
    if (!authReady) return "Checking your session…";
    if (!user) return "Sign in to enter a round.";
    if (!round || round.status !== "betting") return "This round is not accepting new entries.";
    if (!enabledAssets.includes(selectedAsset)) return "Select an asset enabled for this game.";
    if (!amount || amount <= 0) return "Enter a valid entry amount.";
    if (amount < numberValue(game?.settings.minStake, 1)) return `Minimum entry is ${game?.settings.minStake ?? "1"} ${selectedAsset}.`;
    if (amount > numberValue(game?.settings.maxStake, 1000)) return `Maximum entry is ${game?.settings.maxStake ?? "1000"} ${selectedAsset}.`;
    if (panel.autoCollect && numberValue(panel.autoCollect) < 1) return "Auto collect must be at least 1×.";
    if (isRealMoneyReady && balanceError) return "Game balance is unavailable; real-money entry is disabled.";
    if (isRealMoneyReady && amount > assetBalance) return `Available balance is ${formatMoney(assetBalance, selectedAsset)}.`;
    return "";
  };

  const enterRound = async (index: number) => {
    const issue = panelError(index);
    if (issue || !round || busy[`entry-${index}`]) {
      if (issue) setActionError(issue);
      return;
    }
    const panel = panels[index];
    const attemptFingerprint = `${round.roundUuid}:${index + 1}:${selectedAsset}:${panel.amount}:${panel.autoCollect}`;
    const idempotencyKey = idempotencyKeys.current.get(attemptFingerprint) ?? Crypto.randomUUID();
    idempotencyKeys.current.set(attemptFingerprint, idempotencyKey);
    setActionError("");
    setMessage("");
    setBusy((current) => ({ ...current, [`entry-${index}`]: true }));
    try {
      const payload = await request<unknown>("/api/games/flight/bets", {
        method: "POST",
        timeoutMs: 12000,
        headers: { "X-Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          asset: selectedAsset,
          stake: panel.amount,
          mode: entryMode,
          panel_slot: index + 1,
          auto_cashout: panel.autoCollect || null,
        }),
      });
      const data = responseData(payload);
      idempotencyKeys.current.delete(attemptFingerprint);
      setMessage(`${entryMode === "demo" ? "Demo e" : "E"}ntry confirmed for ${formatMoney(data.stake ?? panel.amount, selectedAsset)}.`);
      await Promise.all([refreshState(false), fetchBalances()]);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to enter this round.");
    } finally {
      setBusy((current) => ({ ...current, [`entry-${index}`]: false }));
    }
  };

  const collectReward = async (entry: GameBet) => {
    if (!user || busy[entry.betUuid]) return;
    setActionError("");
    setMessage("");
    setBusy((current) => ({ ...current, [entry.betUuid]: true }));
    try {
      const payload = await request<unknown>(`/api/games/flight/bets/${entry.betUuid}/cashout`, {
        method: "POST",
        timeoutMs: 12000,
      });
      const data = responseData(payload);
      setMessage(`Reward collected at ${formatMultiplier(data.cashout_multiplier || 1)}.`);
      await Promise.all([refreshState(false), fetchBalances()]);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to collect this reward.");
    } finally {
      setBusy((current) => ({ ...current, [entry.betUuid]: false }));
    }
  };

  const verifyFairness = async () => {
    const target = historySelection?.roundUuid || round?.roundUuid;
    if (!target) return;
    setActionError("");
    setBusy((current) => ({ ...current, fairness: true }));
    try {
      setFairness(responseData(await request<unknown>(`/api/games/flight/rounds/${target}/fairness`, {
        method: "GET",
        timeoutMs: 10000,
      })));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to verify the selected round.");
    } finally {
      setBusy((current) => ({ ...current, fairness: false }));
    }
  };

  const refresh = () => {
    setRefreshing(true);
    void Promise.all([refreshState(), fetchBalances()]);
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 28 },
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.auric400} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.shell, wide ? styles.shellWide : null]}>
          <View style={styles.header}>
            <AnimatedPressable
              style={styles.backButton}
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back from Games"
            >
              <Ionicons name="arrow-back" size={18} color="#e5e9f2" />
            </AnimatedPressable>
            <View style={styles.headerCopy}>
              <Text style={styles.eyebrow}>EXAEARN GAMES</Text>
              <Text style={[styles.title, fontsReady ? { fontFamily: fonts.display } : null]}>EXAEARN Aviation</Text>
            </View>
            <View style={styles.headerActions}>
              <View style={[styles.modeBadge, isRealMoneyReady ? styles.realBadge : styles.demoBadge]}>
                <Text style={styles.modeBadgeText}>{isRealMoneyReady ? "REAL-MONEY ENABLED" : "DEMO / FREE PLAY"}</Text>
              </View>
              <AnimatedPressable
                style={styles.refreshButton}
                onPress={refresh}
                accessibilityRole="button"
                accessibilityLabel="Refresh game state"
              >
                {refreshing ? (
                  <ActivityIndicator size="small" color={colors.auric300} />
                ) : (
                  <Ionicons name="refresh-outline" size={18} color="#dce3ed" />
                )}
              </AnimatedPressable>
            </View>
          </View>

          {stateError ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Ionicons name="alert-circle-outline" size={18} color="#f0a0a5" />
              <Text style={styles.errorText}>{stateError}</Text>
            </View>
          ) : null}
          {actionError ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <Ionicons name="alert-circle-outline" size={18} color="#f0a0a5" />
              <Text style={styles.errorText}>{actionError}</Text>
            </View>
          ) : null}
          {message ? (
            <View style={styles.successBanner} accessibilityRole="alert">
              <Ionicons name="checkmark-circle-outline" size={18} color="#8fe3b8" />
              <Text style={styles.successText}>{message}</Text>
            </View>
          ) : null}

          <View style={[styles.mainGrid, wide ? styles.mainGridWide : null]}>
            <View style={styles.mainColumn}>
              <View style={styles.card}>
                <View style={styles.balanceHeader}>
                  <View style={styles.balanceCopy}>
                    <Text style={styles.fieldEyebrow}>{isRealMoneyReady ? "GAME BALANCE" : "DEMO CREDITS"}</Text>
                    <Text style={styles.balanceValue}>
                      {isRealMoneyReady && balanceError ? "Unavailable" : formatMoney(displayBalance, selectedAsset)}
                    </Text>
                    {!isRealMoneyReady ? (
                      <Text style={styles.demoNote}>Demo credits have no withdrawal value and do not affect your ExaEarn balances.</Text>
                    ) : null}
                    {isRealMoneyReady && balanceError ? <Text style={styles.balanceError}>{balanceError}</Text> : null}
                  </View>
                  <View style={styles.walletIcon}>
                    <Ionicons name="wallet-outline" size={20} color={colors.auric300} />
                  </View>
                </View>
                <Text style={styles.sectionLabel}>Select asset</Text>
                <View style={styles.assetRow}>
                  {(enabledAssets.length ? enabledAssets : [selectedAsset]).map((asset) => (
                    <AnimatedPressable
                      key={asset}
                      style={[styles.assetChip, selectedAsset === asset ? styles.assetChipSelected : null]}
                      onPress={() => setSelectedAsset(asset)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: selectedAsset === asset }}
                    >
                      <Text style={[styles.assetChipText, selectedAsset === asset ? styles.assetChipTextSelected : null]}>{asset}</Text>
                    </AnimatedPressable>
                  ))}
                </View>
              </View>

              <View style={styles.card}>
                <View style={styles.gameHeading}>
                  <View>
                    <Text style={styles.fieldEyebrow}>LIVE ROUND</Text>
                    <Text style={styles.sectionTitle}>{roundHeadline(round)}</Text>
                  </View>
                  <View style={styles.liveBadge}>
                    <View style={styles.liveDot} />
                    <Text style={styles.liveBadgeText}>{round?.status === "running" ? "IN FLIGHT" : round?.status === "betting" ? "BOARDING" : "WAITING"}</Text>
                  </View>
                </View>

                <View style={styles.roundStats}>
                  <View style={styles.roundStat}>
                    <Text style={styles.statLabel}>ROUND</Text>
                    <Text style={styles.statValue}>#{round?.roundNumber ?? "--"}</Text>
                  </View>
                  <View style={styles.roundStat}>
                    <Text style={styles.statLabel}>ENTRIES</Text>
                    <Text style={styles.statValue}>{round?.players ?? 0}</Text>
                  </View>
                  <View style={styles.roundStat}>
                    <Text style={styles.statLabel}>TOTAL ENTRY VALUE</Text>
                    <Text style={styles.statValue}>{formatMoney(round?.totalStake ?? 0, round?.asset || selectedAsset)}</Text>
                  </View>
                </View>

                <View style={styles.multiplierCard}>
                  <View style={styles.stagePill}>
                    <Text style={styles.stageText}>{currentStage.toUpperCase()}</Text>
                  </View>
                  <Text style={styles.multiplier}>{formatMultiplier(displayMultiplier)}</Text>
                  <Text style={styles.roundStatus}>{roundHeadline(round)}</Text>
                  <Scene multiplier={displayMultiplier} status={round?.status ?? "betting"} />
                  <View style={styles.authoritativeNote}>
                    <Ionicons name="airplane-outline" size={15} color={colors.auric300} />
                    <Text style={styles.authoritativeText}>Round timing and outcomes are server-authoritative.</Text>
                  </View>
                </View>

                <Text style={styles.sectionLabel}>Recent rounds</Text>
                {game?.history.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.historyRow}>
                    {game.history.slice(0, 10).map((item) => (
                      <AnimatedPressable
                        key={item.roundUuid}
                        style={[styles.historyChip, historySelection?.roundUuid === item.roundUuid ? styles.historyChipSelected : null]}
                        onPress={() => {
                          setSelectedHistory(item);
                          setFairness(null);
                        }}
                        accessibilityRole="button"
                      >
                        <Text style={styles.historyChipText}>{formatMultiplier(item.crashMultiplier || item.currentMultiplier)}</Text>
                      </AnimatedPressable>
                    ))}
                  </ScrollView>
                ) : (
                  <Text style={styles.mutedText}>Round history will appear when rounds complete.</Text>
                )}
              </View>
            </View>

            <View style={styles.entryColumn}>
              {[0, 1].map((index) => {
                const panel = panels[index];
                const liveEntry = myOpenEntries.find((entry) => entry.panelSlot === index + 1);
                const isRunning = round?.status === "running";
                const issue = panelError(index);
                const entryAmount = numberValue(panel.amount);
                const previewMultiplier = numberValue(panel.autoCollect || displayMultiplier, 1);
                const previewReward = liveEntry?.status === "placed" && isRunning
                  ? numberValue(liveEntry.stake) * displayMultiplier
                  : entryAmount > 0 ? entryAmount * Math.max(1, previewMultiplier) : 0;
                const canCollect = Boolean(liveEntry?.status === "placed" && isRunning);
                const cta = liveEntry
                  ? canCollect ? `Collect ${formatMoney(numberValue(liveEntry.stake) * displayMultiplier, liveEntry.asset)}`
                    : liveEntry.status === "cashed_out" ? "Reward collected"
                      : liveEntry.status === "lost" ? "Round ended" : "Entry confirmed"
                  : !authReady ? "Checking session…"
                    : !user ? "Sign in to enter"
                      : round?.status === "running" ? "Round in flight"
                        : round?.status !== "betting" ? "Next round soon" : "Enter round";
                const entryBusy = Boolean(busy[`entry-${index}`] || (liveEntry && busy[liveEntry.betUuid]));

                return (
                  <View key={index} style={styles.entryCard}>
                    <View style={styles.entryHeading}>
                      <View>
                        <Text style={styles.fieldEyebrow}>ENTRY {index + 1}</Text>
                        <Text style={styles.entryAsset}>{selectedAsset}</Text>
                      </View>
                      <View style={styles.autoBadge}>
                        <Text style={styles.autoBadgeText}>AUTO {panel.autoCollect || "--"}×</Text>
                      </View>
                    </View>

                    <View style={styles.inputPanel}>
                      <View style={styles.inputLabelRow}>
                        <Text style={styles.inputLabel}>Entry amount</Text>
                        <Text style={styles.inputHint}>
                          {isRealMoneyReady ? `Available ${formatMoney(assetBalance, selectedAsset)}` : "Demo only"}
                        </Text>
                      </View>
                      <View style={styles.amountInputRow}>
                        <TextInput
                          value={panel.amount}
                          onChangeText={(value) => updatePanel(index, "amount", value)}
                          keyboardType="decimal-pad"
                          style={styles.amountInput}
                          accessibilityLabel={`Entry ${index + 1} amount`}
                          placeholder="10"
                          placeholderTextColor="#68738a"
                        />
                        <Text style={styles.inputAsset}>{selectedAsset}</Text>
                      </View>
                      <View style={styles.presetRow}>
                        {[1, 5, 10, 50].map((amount) => (
                          <AnimatedPressable
                            key={amount}
                            style={styles.presetButton}
                            onPress={() => updatePanel(index, "amount", String(numberValue(panel.amount) + amount))}
                            accessibilityRole="button"
                            accessibilityLabel={`Add ${amount} to entry amount`}
                          >
                            <Text style={styles.presetText}>+{amount}</Text>
                          </AnimatedPressable>
                        ))}
                      </View>
                    </View>

                    <View style={styles.inputPanel}>
                      <View style={styles.inputLabelRow}>
                        <Text style={styles.inputLabel}>Auto collect</Text>
                        <Text style={styles.inputHint}>Server-side execution</Text>
                      </View>
                      <View style={styles.amountInputRow}>
                        <TextInput
                          value={panel.autoCollect}
                          onChangeText={(value) => updatePanel(index, "autoCollect", value)}
                          keyboardType="decimal-pad"
                          style={[styles.amountInput, styles.autoInput]}
                          accessibilityLabel={`Entry ${index + 1} auto collect multiplier`}
                          placeholder="2.00"
                          placeholderTextColor="#68738a"
                        />
                        <Text style={styles.inputAsset}>×</Text>
                      </View>
                    </View>

                    <View style={styles.rewardPanel}>
                      <SummaryLine label="Potential reward" value={formatMoney(previewReward, selectedAsset)} />
                      <SummaryLine label="Current multiplier" value={formatMultiplier(displayMultiplier)} />
                      {liveEntry ? <SummaryLine label="Entry status" value={entryStatus(liveEntry.status, round?.status ?? "")} /> : null}
                    </View>
                    {issue && !liveEntry ? <Text style={styles.entryError}>{issue}</Text> : null}
                    <AnimatedPressable
                      style={[styles.primaryButton, canCollect ? styles.collectButton : null, (entryBusy || (!liveEntry && Boolean(issue))) ? styles.buttonDisabled : null]}
                      onPress={() => canCollect && liveEntry ? void collectReward(liveEntry) : void enterRound(index)}
                      disabled={entryBusy || (!liveEntry && Boolean(issue))}
                      accessibilityRole="button"
                    >
                      {entryBusy ? <ActivityIndicator size="small" color={canCollect ? "#07130d" : "#10151d"} /> : null}
                      <Text style={[styles.primaryButtonText, canCollect ? styles.collectButtonText : null]}>
                        {entryBusy ? (canCollect ? "Collecting…" : "Entering…") : cta}
                      </Text>
                    </AnimatedPressable>
                  </View>
                );
              })}
            </View>
          </View>

          <View style={[styles.lowerGrid, wide ? styles.lowerGridWide : null]}>
            <View style={styles.card}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Live round activity</Text>
                <Text style={styles.mutedText}>Realtime feed</Text>
              </View>
              {game?.liveBets.length ? game.liveBets.slice(0, 10).map((entry) => (
                <View key={entry.betUuid} style={styles.activityRow}>
                  <View style={styles.activityPlayer}>
                    <Text style={styles.activityPrimary}>{entry.player}</Text>
                    <Text style={styles.activitySecondary}>{entry.asset}</Text>
                  </View>
                  <Text style={styles.activityValue}>{formatMoney(entry.stake, entry.asset)}</Text>
                  <Text style={styles.activityValue}>{entry.cashoutMultiplier ? formatMultiplier(entry.cashoutMultiplier) : "--"}</Text>
                  <Text style={styles.activityStatus}>{entryStatus(entry.status, round?.status ?? "")}</Text>
                </View>
              )) : (
                <Text style={styles.emptyText}>No entries have been recorded for this round yet.</Text>
              )}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>My entries</Text>
              {(game?.myBets ?? []).length ? game?.myBets.map((entry) => (
                <View key={entry.betUuid} style={styles.myEntryCard}>
                  <View style={styles.sectionHeader}>
                    <Text style={styles.activityPrimary}>Round #{entry.roundNumber ?? "--"}</Text>
                    <Text style={styles.activityStatus}>{entryStatus(entry.status, round?.status ?? "")}</Text>
                  </View>
                  <SummaryLine label="Entry amount" value={formatMoney(entry.stake, entry.asset)} />
                  <SummaryLine label="Collect multiplier" value={entry.cashoutMultiplier ? formatMultiplier(entry.cashoutMultiplier) : "--"} />
                  <SummaryLine label="Reward" value={formatMoney(entry.payout, entry.asset)} />
                  <SummaryLine label="Time" value={formatTime(entry.settledAt || entry.placedAt)} />
                </View>
              )) : <Text style={styles.emptyText}>Your entries will appear here.</Text>}
            </View>
          </View>

          <View style={[styles.lowerGrid, wide ? styles.lowerGridWide : null]}>
            <View style={styles.card}>
              <View style={styles.sectionHeader}>
                <View style={styles.fairnessHeading}>
                  <Ionicons name="shield-checkmark-outline" size={19} color="#8fe3b8" />
                  <Text style={styles.sectionTitle}>Fairness verification</Text>
                </View>
                <Text style={styles.versionText}>{historySelection?.roundUuid ? `Round #${historySelection.roundNumber ?? "--"}` : "Current round"}</Text>
              </View>
              <Text style={styles.bodyText}>
                Completed rounds publish a server-seed hash before takeoff and reveal the seed after completion. This is a verification aid, not a claim of external audit.
              </Text>
              <View style={styles.fairnessBox}>
                <SummaryLine label="Seed hash" value={historySelection?.serverSeedHash || round?.serverSeedHash || "--"} />
                <SummaryLine label="Multiplier" value={historySelection?.crashMultiplier ? formatMultiplier(historySelection.crashMultiplier) : "Pending"} />
                <SummaryLine label="Completed" value={formatTime(historySelection?.settledAt)} />
                {fairness?.server_seed ? <SummaryLine label="Revealed seed" value={String(fairness.server_seed)} /> : null}
              </View>
              <AnimatedPressable
                style={[styles.secondaryButton, (!historySelection?.roundUuid && !round?.roundUuid) || busy.fairness ? styles.buttonDisabled : null]}
                onPress={() => void verifyFairness()}
                disabled={Boolean((!historySelection?.roundUuid && !round?.roundUuid) || busy.fairness)}
                accessibilityRole="button"
              >
                {busy.fairness ? <ActivityIndicator size="small" color="#e8eefb" /> : <Ionicons name="shield-checkmark-outline" size={16} color="#e8eefb" />}
                <Text style={styles.secondaryButtonText}>{busy.fairness ? "Verifying…" : "Verify selected round"}</Text>
              </AnimatedPressable>
            </View>

            <View style={styles.safetyCard}>
              <View style={styles.fairnessHeading}>
                <Ionicons name="information-circle-outline" size={19} color="#9fc3ff" />
                <Text style={styles.sectionTitle}>Play responsibly</Text>
              </View>
              <Text style={styles.bodyText}>
                {isRealMoneyReady
                  ? "Real-money participation is enabled by the server’s product controls. Entries are subject to account, eligibility, jurisdiction and responsible-gaming checks."
                  : "This is free play. Demo credits have no withdrawal value and never affect your ExaEarn balances."}
              </Text>
              <View style={styles.policyBox}>
                <Text style={styles.policyLabel}>PRODUCT CONTROL</Text>
                <Text style={styles.policyValue}>
                  {stringValue(productControl, "product_classification", "REGULATED_GAMBLING")} · {isRealMoneyReady ? "Real-money ready" : "Real-money disabled"}
                </Text>
              </View>
              {Object.entries(game?.settings.responsibleGaming ?? {}).map(([key, value]) => (
                <SummaryLine
                  key={key}
                  label={key.replace(/_/g, " ")}
                  value={String(value)}
                />
              ))}
            </View>
          </View>

          {loading && !game ? (
            <View style={styles.loadingState}>
              <ActivityIndicator color={colors.auric400} />
              <Text style={styles.mutedText}>Loading flight status…</Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#080d19" },
  scrollContent: { flexGrow: 1, paddingHorizontal: 14 },
  shell: { width: "100%", maxWidth: 1120, alignSelf: "center", gap: 12 },
  shellWide: { gap: 16 },
  header: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(151,173,220,0.16)",
    backgroundColor: "#111827",
    padding: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(151,173,220,0.2)",
    backgroundColor: "rgba(255,255,255,0.035)",
  },
  headerCopy: { flex: 1, minWidth: 0 },
  eyebrow: { color: "#91a0bf", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.8 },
  title: { color: "#f4f7ff", fontSize: 20, marginTop: 3 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 7 },
  modeBadge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 6 },
  demoBadge: { borderColor: "rgba(103,232,249,0.32)", backgroundColor: "rgba(103,232,249,0.09)" },
  realBadge: { borderColor: "rgba(52,211,153,0.32)", backgroundColor: "rgba(52,211,153,0.09)" },
  modeBadgeText: { color: "#c5eefa", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 0.4 },
  refreshButton: {
    width: 36,
    height: 36,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(151,173,220,0.18)",
  },
  errorBanner: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 14, borderWidth: 1, borderColor: "rgba(248,113,113,0.25)", backgroundColor: "rgba(248,113,113,0.09)", padding: 12 },
  errorText: { flex: 1, color: "#fecaca", fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  successBanner: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 14, borderWidth: 1, borderColor: "rgba(52,211,153,0.24)", backgroundColor: "rgba(52,211,153,0.08)", padding: 12 },
  successText: { flex: 1, color: "#bbf7d0", fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  mainGrid: { gap: 12 },
  mainGridWide: { flexDirection: "row", alignItems: "flex-start" },
  mainColumn: { flex: 1.3, minWidth: 0, gap: 12 },
  entryColumn: { flex: 0.9, minWidth: 0, gap: 12 },
  card: { borderRadius: 22, borderWidth: 1, borderColor: "rgba(151,173,220,0.15)", backgroundColor: "#111827", padding: 14 },
  balanceHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  balanceCopy: { flex: 1 },
  fieldEyebrow: { color: "#8e9bb7", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.5 },
  balanceValue: { color: "#f4f7ff", fontFamily: fonts.semibold, fontSize: 22, marginTop: 5 },
  demoNote: { color: "#a5eaf4", fontFamily: fonts.body, fontSize: 10, lineHeight: 15, marginTop: 5 },
  balanceError: { color: "#fecaca", fontFamily: fonts.body, fontSize: 10, marginTop: 4 },
  walletIcon: { width: 42, height: 42, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(248,200,74,0.08)" },
  sectionLabel: { color: "#91a0bf", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.2, marginTop: 15, marginBottom: 8, textTransform: "uppercase" },
  assetRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  assetChip: { borderRadius: 999, borderWidth: 1, borderColor: "rgba(151,173,220,0.17)", paddingHorizontal: 12, paddingVertical: 7, backgroundColor: "rgba(255,255,255,0.025)" },
  assetChipSelected: { borderColor: "rgba(248,200,74,0.6)", backgroundColor: "rgba(248,200,74,0.1)" },
  assetChipText: { color: "#9daac4", fontFamily: fonts.semibold, fontSize: 11 },
  assetChipTextSelected: { color: "#ffe6a3" },
  gameHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sectionTitle: { color: "#f2f5fc", fontFamily: fonts.semibold, fontSize: 15, marginTop: 3 },
  liveBadge: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, backgroundColor: "rgba(103,232,249,0.08)", paddingHorizontal: 9, paddingVertical: 6 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#5eead4" },
  liveBadgeText: { color: "#b7f4ef", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 0.6 },
  roundStats: { flexDirection: "row", gap: 7, marginTop: 15 },
  roundStat: { flex: 1, minWidth: 0, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.035)", padding: 9 },
  statLabel: { color: "#71809e", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 0.6 },
  statValue: { color: "#eaf0fb", fontFamily: fonts.semibold, fontSize: 11, marginTop: 5 },
  multiplierCard: { alignItems: "center", borderRadius: 20, borderWidth: 1, borderColor: "rgba(151,173,220,0.13)", backgroundColor: "#0b1222", marginTop: 14, padding: 12 },
  stagePill: { borderRadius: 999, borderWidth: 1, borderColor: "rgba(248,200,74,0.24)", backgroundColor: "rgba(248,200,74,0.07)", paddingHorizontal: 11, paddingVertical: 5 },
  stageText: { color: "#f7d889", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1.4 },
  multiplier: { color: "#f4f7ff", fontFamily: fonts.semibold, fontSize: 42, marginTop: 7 },
  roundStatus: { color: "#9aa7cf", fontFamily: fonts.body, fontSize: 11, marginBottom: 8 },
  scene: { width: "100%", height: 178, borderRadius: 15, overflow: "hidden", position: "relative" },
  sceneStar: { position: "absolute", width: 3, height: 3, borderRadius: 2, backgroundColor: "#d8e6ff" },
  sceneCloud: { position: "absolute", width: 42, height: 11, borderRadius: 10, backgroundColor: "rgba(198,218,255,0.13)" },
  sceneTrail: { position: "absolute", left: "8%", height: 3, borderRadius: 2, backgroundColor: "#e5b95e", transform: [{ rotate: "-22deg" }] },
  scenePlane: { position: "absolute", marginLeft: -17, marginBottom: -17 },
  sceneCaption: { position: "absolute", left: 10, bottom: 9, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 99, backgroundColor: "rgba(7,12,24,0.68)", paddingHorizontal: 9, paddingVertical: 6 },
  sceneCaptionText: { color: "#d0dcf3", fontFamily: fonts.body, fontSize: 8 },
  authoritativeNote: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 11 },
  authoritativeText: { color: "#a7b3cd", fontFamily: fonts.body, fontSize: 9, textAlign: "center" },
  historyRow: { flexDirection: "row", gap: 7, paddingBottom: 2 },
  historyChip: { borderRadius: 999, borderWidth: 1, borderColor: "rgba(151,173,220,0.17)", paddingHorizontal: 11, paddingVertical: 7, backgroundColor: "rgba(255,255,255,0.025)" },
  historyChipSelected: { borderColor: "rgba(248,200,74,0.55)" },
  historyChipText: { color: "#bdc8dc", fontFamily: fonts.semibold, fontSize: 10 },
  entryCard: { borderRadius: 22, borderWidth: 1, borderColor: "rgba(151,173,220,0.15)", backgroundColor: "#111827", padding: 13 },
  entryHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  entryAsset: { color: "#f2f5fc", fontFamily: fonts.semibold, fontSize: 17, marginTop: 4 },
  autoBadge: { borderRadius: 10, borderWidth: 1, borderColor: "rgba(151,173,220,0.15)", paddingHorizontal: 8, paddingVertical: 6, backgroundColor: "rgba(255,255,255,0.025)" },
  autoBadgeText: { color: "#9daac4", fontFamily: fonts.semibold, fontSize: 8 },
  inputPanel: { borderRadius: 14, borderWidth: 1, borderColor: "rgba(151,173,220,0.12)", backgroundColor: "#0d1423", marginTop: 11, padding: 10 },
  inputLabelRow: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  inputLabel: { color: "#aab6cb", fontFamily: fonts.semibold, fontSize: 10 },
  inputHint: { color: "#73809a", fontFamily: fonts.body, fontSize: 8, flexShrink: 1, textAlign: "right" },
  amountInputRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  amountInput: { flex: 1, color: "#f2f5fc", fontFamily: fonts.semibold, fontSize: 22, paddingVertical: 2 },
  autoInput: { fontSize: 18 },
  inputAsset: { color: "#9fb4ff", fontFamily: fonts.semibold, fontSize: 11 },
  presetRow: { flexDirection: "row", gap: 6, marginTop: 8 },
  presetButton: { borderRadius: 999, borderWidth: 1, borderColor: "rgba(151,173,220,0.14)", paddingHorizontal: 9, paddingVertical: 5 },
  presetText: { color: "#aab6cb", fontFamily: fonts.semibold, fontSize: 9 },
  rewardPanel: { borderRadius: 13, backgroundColor: "rgba(255,255,255,0.035)", padding: 10, marginTop: 11, gap: 8 },
  summaryLine: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  summaryLabel: { color: "#7f8ba4", fontFamily: fonts.body, fontSize: 9, flexShrink: 1 },
  summaryValue: { color: "#e8eefb", fontFamily: fonts.semibold, fontSize: 9, flexShrink: 1, textAlign: "right" },
  entryError: { color: "#fcd79a", fontFamily: fonts.body, fontSize: 9, lineHeight: 14, marginTop: 9 },
  primaryButton: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 14, backgroundColor: colors.auric400, marginTop: 12, paddingHorizontal: 10 },
  primaryButtonText: { color: "#10151d", fontFamily: fonts.semibold, fontSize: 11, textAlign: "center" },
  collectButton: { backgroundColor: "#19c37d" },
  collectButtonText: { color: "#04110b" },
  buttonDisabled: { opacity: 0.42 },
  lowerGrid: { gap: 12 },
  lowerGridWide: { flexDirection: "row", alignItems: "flex-start" },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 },
  mutedText: { color: "#8290aa", fontFamily: fonts.body, fontSize: 9 },
  activityRow: { flexDirection: "row", alignItems: "center", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(151,173,220,0.12)", gap: 6, paddingVertical: 10 },
  activityPlayer: { flex: 1, minWidth: 0 },
  activityPrimary: { color: "#e5ebf7", fontFamily: fonts.semibold, fontSize: 10 },
  activitySecondary: { color: "#75829d", fontFamily: fonts.body, fontSize: 8, marginTop: 2 },
  activityValue: { color: "#bec9dc", fontFamily: fonts.body, fontSize: 8, flexShrink: 1, textAlign: "right" },
  activityStatus: { color: "#aab6cb", fontFamily: fonts.semibold, fontSize: 8, textAlign: "right" },
  emptyText: { color: "#8290aa", fontFamily: fonts.body, fontSize: 10, lineHeight: 16, paddingVertical: 10 },
  myEntryCard: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(151,173,220,0.12)", paddingTop: 10, marginTop: 9, gap: 8 },
  fairnessHeading: { flexDirection: "row", alignItems: "center", gap: 7 },
  versionText: { color: "#8290aa", fontFamily: fonts.body, fontSize: 9 },
  bodyText: { color: "#9aa7bf", fontFamily: fonts.body, fontSize: 10, lineHeight: 16, marginTop: 4 },
  fairnessBox: { borderRadius: 13, borderWidth: 1, borderColor: "rgba(151,173,220,0.12)", backgroundColor: "#0d1423", padding: 10, marginTop: 11, gap: 9 },
  secondaryButton: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 13, borderWidth: 1, borderColor: "rgba(151,173,220,0.18)", backgroundColor: "rgba(255,255,255,0.035)", marginTop: 11, paddingHorizontal: 10 },
  secondaryButtonText: { color: "#e8eefb", fontFamily: fonts.semibold, fontSize: 10 },
  safetyCard: { flex: 1, borderRadius: 22, borderWidth: 1, borderColor: "rgba(103,232,249,0.14)", backgroundColor: "rgba(12,26,43,0.95)", padding: 14 },
  policyBox: { borderRadius: 13, borderWidth: 1, borderColor: "rgba(103,232,249,0.18)", backgroundColor: "rgba(103,232,249,0.06)", padding: 10, marginVertical: 11 },
  policyLabel: { color: "#91b9c9", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1.1 },
  policyValue: { color: "#d5ecf2", fontFamily: fonts.semibold, fontSize: 10, marginTop: 5 },
  loadingState: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, padding: 18 },
});
