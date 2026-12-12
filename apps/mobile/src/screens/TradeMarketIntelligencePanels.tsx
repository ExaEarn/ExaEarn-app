import { Ionicons } from "@expo/vector-icons";
import Svg, { Line, Path } from "react-native-svg";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from "react-native";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { fonts } from "../theme/colors";

type OptionContract = {
  symbol: string;
  underlying: string;
  type: "CALL" | "PUT";
  strike_price: string | number;
  expiration: number;
  bid_price?: string | number | null;
  ask_price?: string | number | null;
  last_price?: string | number | null;
  mark_price?: string | number | null;
  implied_volatility?: string | number | null;
  volume_24h?: string | number | null;
  volume_quote_24h?: string | number | null;
  underlying_price?: string | number | null;
  greeks?: { delta?: string | number | null; gamma?: string | number | null; theta?: string | number | null; vega?: string | number | null };
};
type OptionMarket = { contracts: OptionContract[]; stale?: boolean; updated_at?: string; source?: string };
type OpenInterestRow = { symbol: string; sumOpenInterest?: string | number; sumOpenInterestUsd?: string | number };
type Book = { bids: Array<[string, string]>; asks: Array<[string, string]>; stale?: boolean };
type Candle = { time: number; open: number; high: number; low: number; close: number };
type SmartMoneyEvent = {
  wallet_address: string;
  signature: string;
  explorer_url: string;
  timestamp: number | null;
  type: string;
  classification: string;
  native_sol_amount: number | null;
  native_sol_direction: string;
  token_inputs: Array<{ mint?: string; symbol?: string; amount?: string | number }>;
  token_outputs: Array<{ mint?: string; symbol?: string; amount?: string | number }>;
  token_transfers: Array<{ mint?: string; symbol?: string; amount?: string | number; direction?: string }>;
};
type SmartMoneyResponse = {
  status?: string;
  reason?: string;
  source?: string;
  tracked_wallet_count?: number;
  stale?: boolean;
  whale_threshold?: { amount?: number; asset?: string };
  whale_activity?: SmartMoneyEvent[];
  on_chain_activity?: SmartMoneyEvent[];
  verified_smart_money?: SmartMoneyEvent[];
  verification?: { message?: string; criteria?: string[] };
  networks?: Record<string, { provider?: string; status?: string }>;
};

const asNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const formatNumber = (value: unknown, digits = 4) => {
  const parsed = asNumber(value);
  return parsed === null ? "—" : parsed.toLocaleString(undefined, { maximumFractionDigits: digits });
};
const expirationCode = (timestamp: number) => new Date(Number(timestamp)).toISOString().slice(2, 10).replace(/-/g, "");

export function TradeOptionsPanel() {
  const { request } = useAuth();
  const [underlying, setUnderlying] = useState<"BTC" | "ETH">("BTC");
  const [market, setMarket] = useState<OptionMarket | null>(null);
  const [expiration, setExpiration] = useState(0);
  const [selectedSymbol, setSelectedSymbol] = useState("");
  const [sideFilter, setSideFilter] = useState<"ALL" | "CALL" | "PUT">("ALL");
  const [openInterest, setOpenInterest] = useState<OpenInterestRow[]>([]);
  const [interestError, setInterestError] = useState("");
  const [book, setBook] = useState<Book | null>(null);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [streamStatus, setStreamStatus] = useState("connecting");
  const [lastStreamAt, setLastStreamAt] = useState(0);
  const [refreshSequence, setRefreshSequence] = useState(0);

  const expirations = useMemo(() => [...new Set((market?.contracts ?? []).map((item) => item.expiration))]
    .sort((a, b) => a - b), [market]);
  const contracts = useMemo(() => (market?.contracts ?? []).filter((item) =>
    item.expiration === expiration && (sideFilter === "ALL" || item.type === sideFilter)
  ), [expiration, market, sideFilter]);
  const selected = useMemo(() =>
    contracts.find((item) => item.symbol === selectedSymbol) ?? contracts[0] ?? null,
  [contracts, selectedSymbol]);
  const openInterestBySymbol = useMemo(() =>
    new Map(openInterest.map((item) => [item.symbol, item])),
  [openInterest]);
  const volume = contracts.reduce((sum, item) => sum + (asNumber(item.volume_24h) ?? 0), 0);
  const callVolume = contracts.filter((item) => item.type === "CALL").reduce((sum, item) => sum + (asNumber(item.volume_24h) ?? 0), 0);
  const putVolume = contracts.filter((item) => item.type === "PUT").reduce((sum, item) => sum + (asNumber(item.volume_24h) ?? 0), 0);
  const interestUsd = openInterest.reduce((sum, item) => sum + (asNumber(item.sumOpenInterestUsd) ?? 0), 0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const payload = await request<{ data?: OptionMarket }>(`/api/v1/options/market?underlying=${underlying}`, { method: "GET" });
        if (!active) return;
        const nextMarket = payload.data ?? { contracts: [] };
        const rows = Array.isArray(nextMarket.contracts) ? nextMarket.contracts : [];
        const expiries = [...new Set(rows.map((item) => item.expiration))].sort((a, b) => a - b);
        setMarket({ ...nextMarket, contracts: rows });
        setExpiration((current) => expiries.includes(current) ? current : expiries[0] ?? 0);
        setSelectedSymbol((current) => rows.some((item) => item.symbol === current) ? current : rows[0]?.symbol ?? "");
        setError(rows.length ? "" : "No active Binance options contracts are available.");
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load Binance Options data.");
      } finally {
        if (active) setLoading(false);
      }
    };
    setLoading(true);
    void load();
    const interval = setInterval(() => { void load(); }, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [refreshSequence, request, underlying]);

  useEffect(() => {
    let active = true;
    if (!expiration) {
      setOpenInterest([]);
      return () => { active = false; };
    }
    setInterestError("");
    request<{ data?: { contracts?: OpenInterestRow[] } }>(
      `/api/v1/options/open-interest?underlying=${underlying}&expiration=${expirationCode(expiration)}`,
      { method: "GET" },
    ).then((payload) => {
      if (active) setOpenInterest(Array.isArray(payload.data?.contracts) ? payload.data.contracts : []);
    }).catch((loadError: unknown) => {
      if (active) {
        setOpenInterest([]);
        setInterestError(loadError instanceof Error ? loadError.message : "Unable to load open interest.");
      }
    });
    return () => { active = false; };
  }, [expiration, request, underlying]);

  useEffect(() => {
    let active = true;
    if (!selected?.symbol) {
      setBook(null);
      setCandles([]);
      return () => { active = false; };
    }
    setDetailsLoading(true);
    setDetailError("");
    const querySymbol = encodeURIComponent(selected.symbol);
    Promise.all([
      request<{ data?: Book }>(`/api/v1/options/order-book?symbol=${querySymbol}&limit=10`, { method: "GET" }),
      request<{ data?: { candles?: unknown[][] } }>(`/api/v1/options/candles?symbol=${querySymbol}&interval=1m&limit=80`, { method: "GET" }),
    ]).then(([bookPayload, candlePayload]) => {
      if (!active) return;
      setBook(bookPayload.data ?? null);
      const rows = Array.isArray(candlePayload.data?.candles) ? candlePayload.data.candles : [];
      setCandles(rows.map((row) => ({
        time: Number(row[0]),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
      })).filter((row) => Number.isFinite(row.time) && [row.open, row.high, row.low, row.close].every(Number.isFinite)));
    }).catch((loadError: unknown) => {
      if (active) {
        setBook(null);
        setCandles([]);
        setDetailError(loadError instanceof Error ? loadError.message : "Unable to load option chart and book.");
      }
    }).finally(() => {
      if (active) setDetailsLoading(false);
    });
    return () => { active = false; };
  }, [request, selected?.symbol]);

  useEffect(() => {
    if (!selected?.symbol || typeof WebSocket === "undefined") {
      setStreamStatus("unavailable");
      return undefined;
    }
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let retryDelay = 1000;
    const connect = () => {
      if (disposed) return;
      socket = new WebSocket(`wss://nbstream.binance.com/eoptions/ws/${selected.symbol.toLowerCase()}@ticker`);
      socket.onopen = () => {
        retryDelay = 1000;
        setStreamStatus("live");
      };
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data));
          const data = message?.data ?? message;
          if (data?.s !== selected.symbol) return;
          setMarket((current) => current ? ({
            ...current,
            contracts: current.contracts.map((item) => item.symbol === selected.symbol ? {
              ...item,
              last_price: data.c ?? data.lastPrice ?? item.last_price,
              bid_price: data.b ?? data.bidPrice ?? item.bid_price,
              ask_price: data.a ?? data.askPrice ?? item.ask_price,
              volume_24h: data.v ?? item.volume_24h,
              volume_quote_24h: data.A ?? data.amount ?? item.volume_quote_24h,
            } : item),
          }) : current);
          setLastStreamAt(Date.now());
        } catch {
          setStreamStatus("reconnecting");
        }
      };
      socket.onerror = () => socket?.close();
      socket.onclose = () => {
        if (disposed) return;
        setStreamStatus("reconnecting");
        reconnectTimer = setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30000);
      };
    };
    connect();
    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [selected?.symbol]);

  const statusText = market?.stale ? "Cached snapshot · checking provider" : streamStatus === "live" && Date.now() - lastStreamAt < 30000 ? "Live Binance WebSocket" : "REST snapshot · Binance";
  return (
    <View style={styles.panel}>
      <View style={styles.heading}>
        <View style={styles.headingCopy}><Text style={styles.title}>Options Market</Text><Text style={styles.subtitle}>{statusText} · execution disabled</Text></View>
        <AnimatedPressable style={styles.iconButton} onPress={() => setRefreshSequence((value) => value + 1)} accessibilityLabel="Refresh Options market"><Ionicons name="refresh-outline" size={17} color="#cbd5e1" /></AnimatedPressable>
      </View>
      <View style={styles.chipRow}>{(["BTC", "ETH"] as const).map((item) => <AnimatedPressable key={item} onPress={() => { setUnderlying(item); setMarket(null); }} style={[styles.chip, underlying === item ? styles.chipActive : null]}><Text style={[styles.chipText, underlying === item ? styles.chipTextActive : null]}>{item}</Text></AnimatedPressable>)}</View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading && !market ? <ActivityIndicator color="#f0c96b" style={styles.loader} /> : null}
      <View style={styles.metricRow}>
        <Metric label="Open interest · expiry" value={openInterest.length ? `$${formatNumber(interestUsd, 0)}` : "Unavailable"} />
        <Metric label="24h contracts" value={formatNumber(volume, 2)} />
        <Metric label="Put / call volume" value={callVolume > 0 ? formatNumber(putVolume / callVolume, 3) : "Unavailable"} />
      </View>
      <Text style={styles.label}>Expiration</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {expirations.map((item) => <AnimatedPressable key={item} onPress={() => setExpiration(item)} style={[styles.chip, expiration === item ? styles.chipActive : null]}><Text style={[styles.chipText, expiration === item ? styles.chipTextActive : null]}>{new Date(item).toLocaleDateString()}</Text></AnimatedPressable>)}
      </ScrollView>
      <View style={styles.chipRow}>{(["ALL", "CALL", "PUT"] as const).map((item) => <AnimatedPressable key={item} onPress={() => setSideFilter(item)} style={[styles.chip, sideFilter === item ? styles.chipActive : null]}><Text style={[styles.chipText, sideFilter === item ? styles.chipTextActive : null]}>{item === "ALL" ? "All" : item}</Text></AnimatedPressable>)}</View>
      {interestError ? <Text style={styles.error}>{interestError}</Text> : null}
      <Text style={styles.sectionTitle}>{underlying} Option Chain · {contracts.length} contracts</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.chainScroll}>
        <View style={styles.chainTable}>
          <View style={styles.chainHeader}>{["Type / Strike", "Bid / Ask", "Mark", "IV", "Δ / Γ", "Θ / V", "24h Vol", "OI"].map((item) => <Text key={item} style={styles.tableHeader}>{item}</Text>)}</View>
          {contracts.map((item) => {
            const oi = openInterestBySymbol.get(item.symbol);
            return <AnimatedPressable key={item.symbol} onPress={() => setSelectedSymbol(item.symbol)} style={[styles.chainRow, selected?.symbol === item.symbol ? styles.chainRowActive : null]}>
              <View style={styles.cell}><Text style={[styles.contractType, item.type === "CALL" ? styles.positive : styles.negative]}>{item.type}</Text><Text style={styles.cellText}>{formatNumber(item.strike_price, 2)}</Text></View>
              <View style={styles.cell}><Text style={[styles.cellText, styles.positive]}>{formatNumber(item.bid_price, 5)}</Text><Text style={[styles.cellText, styles.negative]}>{formatNumber(item.ask_price, 5)}</Text></View>
              <Cell value={item.mark_price} /><Cell value={asNumber(item.implied_volatility) === null ? null : `${(Number(item.implied_volatility) * 100).toFixed(2)}%`} />
              <View style={styles.cell}><Text style={styles.cellText}>{formatNumber(item.greeks?.delta, 4)}</Text><Text style={styles.cellText}>{formatNumber(item.greeks?.gamma, 6)}</Text></View>
              <View style={styles.cell}><Text style={styles.cellText}>{formatNumber(item.greeks?.theta, 4)}</Text><Text style={styles.cellText}>{formatNumber(item.greeks?.vega, 4)}</Text></View>
              <Cell value={item.volume_24h} />
              <Cell value={oi?.sumOpenInterest} />
            </AnimatedPressable>;
          })}
        </View>
      </ScrollView>
      {!contracts.length ? <Text style={styles.empty}>{loading ? "Loading live option chain…" : "No active contracts for this expiry."}</Text> : null}
      {selected ? <>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Selected Contract</Text>
          <Text style={styles.contractName}>{selected.symbol}</Text>
          <Text style={styles.detail}>Last premium {formatNumber(selected.last_price, 6)} USDT · underlying {formatNumber(selected.underlying_price, 2)}</Text>
          <Text style={styles.detail}>Expiration {new Date(selected.expiration).toLocaleString()}</Text>
          <Text style={styles.chartLabel}>1-minute option candles · Binance</Text>
          {detailsLoading && !candles.length ? <ActivityIndicator color="#f0c96b" style={styles.loader} /> : candles.length ? <OptionChart candles={candles} /> : <Text style={styles.empty}>{detailError || "No option candles are available."}</Text>}
          <AnimatedPressable disabled style={[styles.executionButton, styles.disabled]} accessibilityRole="button"><Text style={styles.executionText}>Options trading coming soon</Text></AnimatedPressable>
          <Text style={styles.detail}>Order placement and cancellation remain disabled until a real venue and ExaEarn order contract are integrated.</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Order Book · {selected.symbol}</Text>
          {detailError ? <Text style={styles.error}>{detailError}</Text> : null}
          <View style={styles.bookColumns}>
            <BookColumn title="Bid" rows={book?.bids ?? []} positive />
            <BookColumn title="Ask" rows={book?.asks ?? []} positive={false} />
          </View>
          <Text style={styles.detail}>{book?.stale ? "Cached book · stale" : book ? "Binance Options REST snapshot" : detailsLoading ? "Loading order book…" : "Order book unavailable."}</Text>
        </View>
      </> : null}
      <Text style={styles.disclaimer}>Options data is sourced from Binance. Missing Greeks, IV, volume or open-interest fields remain unavailable; no order is submitted by this screen.</Text>
    </View>
  );
}

export function TradeSmartMoneyPanel() {
  const { request } = useAuth();
  const [data, setData] = useState<SmartMoneyResponse | null>(null);
  const [section, setSection] = useState<"whales" | "activity" | "verified">("whales");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshSequence, setRefreshSequence] = useState(0);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const payload = await request<{ data?: SmartMoneyResponse }>("/api/v1/smart-money/solana/activity", { method: "GET" });
        if (active) {
          setData(payload.data ?? null);
          setError("");
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load Helius Solana activity.");
      } finally {
        if (active) setLoading(false);
      }
    };
    setLoading(true);
    void load();
    const timer = setInterval(() => { void load(); }, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [refreshSequence, request]);

  const rows = section === "whales" ? data?.whale_activity ?? [] : section === "activity" ? data?.on_chain_activity ?? [] : data?.verified_smart_money ?? [];
  const isConfigured = data?.status === "healthy" || data?.status === "stale";
  return (
    <View style={styles.panel}>
      <View style={styles.heading}>
        <View style={styles.headingCopy}><Text style={styles.title}>Smart Money</Text><Text style={styles.subtitle}>Solana · Helius · {data?.status ?? "connecting"}</Text></View>
        <AnimatedPressable style={styles.iconButton} onPress={() => setRefreshSequence((value) => value + 1)} accessibilityLabel="Refresh Smart Money activity"><Ionicons name="refresh-outline" size={17} color="#cbd5e1" /></AnimatedPressable>
      </View>
      <Text style={styles.detail}>Tracked wallets: {data?.tracked_wallet_count ?? "—"} · {data?.source ?? "Helius Enhanced Transactions API"}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {data?.stale ? <Text style={styles.warning}>Cached results are stale while the provider reconnects.</Text> : null}
      <View style={styles.chipRow}>{([
        ["whales", "Whale Activity"], ["activity", "On-Chain Activity"], ["verified", "Verified Smart Money"],
      ] as const).map(([key, label]) => <AnimatedPressable key={key} onPress={() => setSection(key)} style={[styles.chip, section === key ? styles.chipActive : null]}><Text style={[styles.chipText, section === key ? styles.chipTextActive : null]}>{label}</Text></AnimatedPressable>)}</View>
      <Text style={styles.sectionTitle}>{section === "whales" ? "Whale Activity" : section === "activity" ? "On-Chain Activity" : "Verified Smart Money"}</Text>
      {loading && !data ? <ActivityIndicator color="#f0c96b" style={styles.loader} /> : null}
      {!rows.length ? <View style={styles.card}>
        <Text style={styles.emptyTitle}>{section === "verified" ? "No verified Smart Money wallets" : section === "whales" ? "No qualifying Whale Activity" : "No on-chain activity available"}</Text>
        <Text style={styles.detail}>{section === "verified"
          ? data?.verification?.message || "Wallet rankings require independently verified historical realized P&L."
          : !isConfigured
            ? "Configure HELIUS_API_KEY and SMART_MONEY_SOLANA_WALLETS on the API server to load confirmed activity."
            : section === "whales"
              ? `Whale Activity requires a finalized native SOL transfer of at least ${data?.whale_threshold?.amount ?? 10} SOL.`
              : "The configured wallet addresses have no confirmed transactions in the current Helius result window."}</Text>
      </View> : rows.map((row) => <ActivityCard key={`${row.wallet_address}-${row.signature}`} item={row} />)}
      {section === "verified" ? <View style={styles.card}>
        <Text style={styles.sectionTitle}>Classification criteria</Text>
        {(data?.verification?.criteria ?? [
          "Requires complete historical swap inventory and realized P&L after fees.",
          "Requires at least 180 days of history and 50 independently valued swaps.",
          "Requires positive realized P&L and consistent profitable periods.",
        ]).map((criterion) => <Text key={criterion} style={styles.detail}>• {criterion}</Text>)}
        <Text style={styles.detail}>Wallet size and transfer volume are not evidence of profitability. Confidence is shown only when full historical evidence is available.</Text>
      </View> : null}
      <Text style={styles.sectionTitle}>Network providers</Text>
      {Object.entries(data?.networks ?? {
        solana: { provider: "Helius", status: "not_configured" },
        ethereum: { provider: "Alchemy", status: "not_configured" },
        bnb: { provider: "Alchemy", status: "not_configured" },
        base: { provider: "Alchemy", status: "not_configured" },
      }).map(([network, provider]) => <Text key={network} style={styles.networkLine}>{network.toUpperCase()} · {provider.provider} · {provider.status}</Text>)}
    </View>
  );
}

function ActivityCard({ item }: { item: SmartMoneyEvent }) {
  const openExplorer = () => {
    void Linking.openURL(item.explorer_url).catch((error: unknown) => {
      console.error("Unable to open Solana explorer link.", error);
    });
  };
  const swap = item.type === "SWAP";
  return <View style={styles.card}>
    <Text style={styles.contractName}>{swap ? `Token ${item.classification}` : item.native_sol_direction.replace(/_/g, " ")}</Text>
    <Text style={styles.detail}>{item.wallet_address}</Text>
    <Text style={styles.detail}>{item.timestamp ? new Date(item.timestamp * 1000).toLocaleString() : "Timestamp unavailable"} · {item.native_sol_amount == null ? "SOL amount unavailable" : `${formatNumber(item.native_sol_amount, 6)} SOL moved`}</Text>
    {swap ? <TokenList title="Inputs" items={item.token_inputs} /> : null}
    {swap ? <TokenList title="Outputs" items={item.token_outputs} /> : null}
    {!swap && item.token_transfers.length ? <TokenList title="Token transfers" items={item.token_transfers} /> : null}
    <AnimatedPressable onPress={openExplorer} style={styles.explorerButton}><Ionicons name="open-outline" size={14} color="#f0c96b" /><Text style={styles.explorerText}>View transaction on Solscan</Text></AnimatedPressable>
    <Text numberOfLines={2} style={styles.signature}>{item.signature}</Text>
  </View>;
}

function TokenList({ title, items }: { title: string; items: Array<{ mint?: string; symbol?: string; amount?: string | number; direction?: string }> }) {
  return <View style={styles.tokenBlock}><Text style={styles.detail}>{title}</Text>{items.length
    ? items.map((item, index) => <Text key={`${item.mint}-${index}`} style={styles.tokenAmount}>{formatNumber(item.amount, 8)} {item.symbol || item.mint || "token"}{item.direction ? ` · ${item.direction}` : ""}</Text>)
    : <Text style={styles.tokenAmount}>Not provided by Helius</Text>}</View>;
}

function OptionChart({ candles }: { candles: Candle[] }) {
  const width = 340;
  const height = 130;
  const values = candles.slice(-50);
  if (!values.length) return null;
  const min = Math.min(...values.map((row) => row.low));
  const max = Math.max(...values.map((row) => row.high));
  const range = max - min || Math.max(Math.abs(max) * 0.01, 0.000001);
  const points = values.map((row, index) => {
    const x = 4 + (index / Math.max(1, values.length - 1)) * (width - 8);
    const y = height - 8 - ((row.close - min) / range) * (height - 16);
    return `${index ? "L" : "M"} ${x} ${y}`;
  }).join(" ");
  return <View style={styles.chart}><Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
    {[0, 1, 2, 3].map((index) => <Line key={index} x1={0} x2={width} y1={8 + index * 36} y2={8 + index * 36} stroke="rgba(148,163,184,0.12)" strokeWidth={1} />)}
    <Path d={points} fill="none" stroke="#f0c96b" strokeWidth={2} />
  </Svg><Text style={styles.detail}>High {formatNumber(max, 5)} · Low {formatNumber(min, 5)}</Text></View>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <View style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>;
}
function Cell({ value }: { value: unknown }) {
  const formatted = typeof value === "string" && value.endsWith("%") ? value : formatNumber(value, 5);
  return <View style={styles.cell}><Text style={styles.cellText}>{formatted}</Text></View>;
}
function BookColumn({ title, rows, positive }: { title: string; rows: Array<[string, string]>; positive: boolean }) {
  return <View style={styles.bookColumn}><Text style={styles.label}>{title}</Text>{rows.slice(0, 8).map(([price, amount], index) => <View key={`${title}-${index}`} style={styles.bookRow}><Text style={[styles.cellText, positive ? styles.positive : styles.negative]}>{formatNumber(price, 6)}</Text><Text style={styles.cellText}>{formatNumber(amount, 4)}</Text></View>)}
    {!rows.length ? <Text style={styles.detail}>No levels returned.</Text> : null}</View>;
}

const styles = StyleSheet.create({
  panel: { paddingBottom: 20, gap: 12 },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  headingCopy: { flex: 1 },
  title: { color: "#f8fafc", fontFamily: fonts.semibold, fontSize: 20 },
  subtitle: { marginTop: 3, color: "#9aa4b2", fontFamily: fonts.body, fontSize: 11 },
  iconButton: { width: 38, height: 38, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#111827", alignItems: "center", justifyContent: "center" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 7 },
  chip: { borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#0d1424", borderRadius: 12, paddingHorizontal: 11, paddingVertical: 8 },
  chipActive: { borderColor: "#f0c96b", backgroundColor: "rgba(240,201,107,0.14)" },
  chipText: { color: "#cbd5e1", fontFamily: fonts.medium, fontSize: 11 },
  chipTextActive: { color: "#f0c96b" },
  metricRow: { flexDirection: "row", gap: 7 },
  metric: { flex: 1, minHeight: 68, padding: 9, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "#111827" },
  metricLabel: { color: "#9aa4b2", fontFamily: fonts.body, fontSize: 9 },
  metricValue: { marginTop: 6, color: "#f8fafc", fontFamily: fonts.semibold, fontSize: 14 },
  label: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 11 },
  sectionTitle: { color: "#f8fafc", fontFamily: fonts.semibold, fontSize: 14 },
  chainScroll: { minWidth: "100%" },
  chainTable: { minWidth: 730, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", overflow: "hidden" },
  chainHeader: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#111827", paddingVertical: 9, paddingHorizontal: 7 },
  tableHeader: { width: 88, color: "#8390a1", fontFamily: fonts.medium, fontSize: 9, textAlign: "center" },
  chainRow: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.05)", paddingVertical: 7, paddingHorizontal: 7 },
  chainRowActive: { backgroundColor: "rgba(240,201,107,0.1)" },
  cell: { width: 88, justifyContent: "center", alignItems: "center", gap: 2 },
  cellText: { color: "#cbd5e1", fontFamily: fonts.medium, fontSize: 10 },
  contractType: { fontFamily: fonts.semibold, fontSize: 9 },
  positive: { color: "#63d9a1" },
  negative: { color: "#ff8998" },
  card: { padding: 13, borderRadius: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "#111827", gap: 7 },
  contractName: { color: "#f8fafc", fontFamily: fonts.semibold, fontSize: 13 },
  detail: { color: "#9aa4b2", fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  error: { color: "#ff9aa8", fontFamily: fonts.medium, fontSize: 11 },
  warning: { color: "#ffde7a", fontFamily: fonts.medium, fontSize: 10 },
  loader: { paddingVertical: 14 },
  empty: { paddingVertical: 12, color: "#9aa4b2", fontFamily: fonts.body, fontSize: 11, textAlign: "center" },
  emptyTitle: { color: "#f8fafc", fontFamily: fonts.semibold, fontSize: 13 },
  chartLabel: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 10 },
  chart: { minHeight: 130, borderRadius: 12, backgroundColor: "#0d1424", padding: 4 },
  executionButton: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: "rgba(240,201,107,0.35)", backgroundColor: "rgba(240,201,107,0.1)", alignItems: "center", justifyContent: "center" },
  disabled: { opacity: 0.75 },
  executionText: { color: "#f0c96b", fontFamily: fonts.semibold, fontSize: 12 },
  disclaimer: { color: "#64748b", fontFamily: fonts.body, fontSize: 9, lineHeight: 14 },
  bookColumns: { flexDirection: "row", gap: 12 },
  bookColumn: { flex: 1, gap: 5 },
  bookRow: { flexDirection: "row", justifyContent: "space-between" },
  tokenBlock: { marginTop: 4, padding: 8, borderRadius: 9, backgroundColor: "#0d1424" },
  tokenAmount: { color: "#cbd5e1", fontFamily: fonts.body, fontSize: 9 },
  explorerButton: { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 5 },
  explorerText: { color: "#f0c96b", fontFamily: fonts.medium, fontSize: 10 },
  signature: { color: "#64748b", fontFamily: fonts.body, fontSize: 9 },
  networkLine: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 10 },
});
