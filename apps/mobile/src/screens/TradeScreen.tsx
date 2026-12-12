import { Ionicons } from "@expo/vector-icons";
import Svg, { Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { mapBackendTransactionResult, type TransactionResult } from "../services/transactionResultMapper";
import { colors, fonts } from "../theme/colors";
import { TradeOptionsPanel, TradeSmartMoneyPanel } from "./TradeMarketIntelligencePanels";
import { TradeConvertPanel, TradeFuturesPanel, TradeMarginManagementPanel, TradeProductUnavailablePanel } from "./TradeProductPanels";
import TransactionResultScreen from "./TransactionResultScreen";

type TradeScreenProps = { fontsReady: boolean; onBack: () => void; onOpenTransactions: () => void; onOpenAssets: () => void; initialProductTab?: "Convert" | "Spot" | "Futures"; initialPair?: string | null; initialSide?: "buy" | "sell" };
type TradePair = { pair: string; base: string; quote: string; name: string; colorA: string; last: number; change24h: number; high24h?: number; low24h?: number; volume24h?: number; takerFee?: number; minAmount?: number; maxAmount?: number };
type OrderBookEntry = { price: number; amount: number; depth: number };
type MarginAccount = { account_uuid: string; mode: string; market_symbol?: string | null; status: string };
type WalletBalance = { currency: string; balance: number; locked: number };
type Candle = { time?: number; open: number; high: number; low: number; close: number; volume?: number };
type RecentTrade = { trade_uuid?: string; price: string | number; amount: string | number; executed_at?: string; side?: string };
type UserOrder = { order_uuid: string; pair: string; side: string; type: string; price: string | number; amount: string | number; status: string; created_at?: string };
const productTabs = ["Convert", "Spot", "Margin", "Futures", "Options", "TradFi", "Smart Money"] as const;
const timeframes = ["1m", "3m", "5m", "15m", "30m", "1h", "4h", "1d"] as const;
const chartTypes = ["candles", "line", "area"] as const;
const orderTypes = ["Market", "Limit", "Stop Loss"] as const;
const percentages = [25, 50, 75, 100] as const;
const createClientOrderId = () => `mobile-trade-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

type Mode = "Spot" | "Margin";
type OrderType = (typeof orderTypes)[number];
type ChartType = (typeof chartTypes)[number];
type ProductTab = (typeof productTabs)[number];
type AccountTab = "openOrders" | "tradeHistory" | "assets";
type DepthTab = "book" | "trades";

function PairBadge({ pair, compact = false }: { pair: TradePair; compact?: boolean }) {
  return <View style={[styles.badge, compact ? styles.badgeCompact : null, { backgroundColor: pair.colorA }]}><Text style={[styles.badgeText, compact ? styles.badgeTextCompact : null]}>{pair.base[0]}</Text></View>;
}

function BookRow({ item, side }: { item: OrderBookEntry; side: "buy" | "sell" }) {
  const isBuy = side === "buy";
  return (
    <View style={styles.bookRowShell}>
      <View style={[styles.bookRowBar, { width: `${Math.min(100, item.depth)}%`, backgroundColor: isBuy ? "rgba(24,192,108,0.2)" : "rgba(255,91,107,0.2)" }]} />
      <View style={styles.bookRowContent}>
        <Text style={[styles.bookPrice, isBuy ? styles.bookBuy : styles.bookSell]}>{item.price.toFixed(4)}</Text>
        <Text style={styles.bookAmount}>{item.amount.toFixed(3)}</Text>
      </View>
    </View>
  );
}

function NativeTradingChart({ candles, chartType }: { candles: Candle[]; chartType: ChartType }) {
  const [width, setWidth] = useState(360);
  const rows = candles.slice(-60);
  const height = 300;
  const left = 8;
  const right = Math.max(left + 120, width - 48);
  const top = 14;
  const priceBottom = height - 76;
  const volumeBottom = height - 26;
  const volumeTop = priceBottom + 14;
  const low = rows.length ? Math.min(...rows.map((row) => row.low)) : 0;
  const high = rows.length ? Math.max(...rows.map((row) => row.high)) : 0;
  const range = high - low || Math.max(Math.abs(high) * 0.01, 0.000001);
  const xAt = (index: number) => left + (rows.length <= 1 ? 0 : index * ((right - left) / (rows.length - 1)));
  const yAt = (price: number) => priceBottom - ((price - low) / range) * (priceBottom - top);
  const linePath = rows.map((row, index) => `${index === 0 ? "M" : "L"} ${xAt(index)} ${yAt(row.close)}`).join(" ");
  const areaPath = rows.length
    ? `M ${xAt(0)} ${priceBottom} ${rows.map((row, index) => `L ${xAt(index)} ${yAt(row.close)}`).join(" ")} L ${xAt(rows.length - 1)} ${priceBottom} Z`
    : "";
  const maxVolume = Math.max(1, ...rows.map((row) => Number(row.volume) || 0));
  const priceDigits = high >= 1000 ? 2 : high >= 1 ? 4 : 6;

  if (!rows.length) return <View style={styles.chartDataEmpty}><Text style={styles.chartEmptyText}>Waiting for verified market candles</Text></View>;

  return (
    <View style={styles.chartDataShell} onLayout={(event) => {
      const nextWidth = Math.floor(event.nativeEvent.layout.width);
      if (nextWidth > 100 && nextWidth !== width) setWidth(nextWidth);
    }}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        {[0, 1, 2, 3, 4].map((index) => {
          const y = top + index * ((priceBottom - top) / 4);
          const value = high - (index * range) / 4;
          return <Fragment key={`grid-${index}`}>
            <Line x1={left} x2={right} y1={y} y2={y} stroke="rgba(148,163,184,0.12)" strokeWidth={1} />
            <SvgText x={right + 5} y={y + 3} fill="#8390a1" fontSize={9}>{value.toFixed(priceDigits)}</SvgText>
          </Fragment>;
        })}
        <Line x1={right + 1} x2={right + 1} y1={top} y2={volumeBottom} stroke="rgba(148,163,184,0.16)" strokeWidth={1} />
        {chartType === "area" ? <Path d={areaPath} fill="rgba(245,158,11,0.12)" stroke="#f59e0b" strokeWidth={2} /> : null}
        {chartType === "line" ? <Path d={linePath} fill="none" stroke="#f59e0b" strokeWidth={2} /> : null}
        {chartType === "candles" ? rows.map((row, index) => {
          const x = xAt(index);
          const openY = yAt(row.open);
          const closeY = yAt(row.close);
          const rising = row.close >= row.open;
          const color = rising ? "#16a34a" : "#ef4444";
          const candleWidth = Math.max(2, Math.min(7, ((right - left) / rows.length) * 0.62));
          return <Fragment key={`candle-${index}`}>
            <Line x1={x} x2={x} y1={yAt(row.high)} y2={yAt(row.low)} stroke={color} strokeWidth={1} />
            <Rect x={x - candleWidth / 2} y={Math.min(openY, closeY)} width={candleWidth} height={Math.max(1.5, Math.abs(closeY - openY))} fill={color} />
          </Fragment>;
        }) : null}
        {rows.map((row, index) => {
          const volumeHeight = (Math.max(0, Number(row.volume) || 0) / maxVolume) * (volumeBottom - volumeTop);
          return <Rect
            key={`volume-${index}`}
            x={xAt(index) - Math.max(1, ((right - left) / rows.length) * 0.3)}
            y={volumeBottom - volumeHeight}
            width={Math.max(2, ((right - left) / rows.length) * 0.6)}
            height={volumeHeight}
            fill={row.close >= row.open ? "rgba(22,163,74,0.35)" : "rgba(239,68,68,0.35)"}
          />;
        })}
        <Line x1={left} x2={right} y1={priceBottom + 7} y2={priceBottom + 7} stroke="rgba(148,163,184,0.12)" strokeWidth={1} />
        <SvgText x={left} y={height - 7} fill="#8390a1" fontSize={9}>
          {rows[0].time ? new Date(Number(rows[0].time) > 9999999999 ? Number(rows[0].time) : Number(rows[0].time) * 1000).toLocaleDateString() : ""}
        </SvgText>
        <SvgText x={right - 42} y={height - 7} fill="#8390a1" fontSize={9}>
          {rows[rows.length - 1].time ? new Date(Number(rows[rows.length - 1].time) > 9999999999 ? Number(rows[rows.length - 1].time) : Number(rows[rows.length - 1].time) * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
        </SvgText>
      </Svg>
    </View>
  );
}

function MarketDepthPanel({ depthTab, onDepthTab, asks, bids, trades, activePrice, bookPrecision, onBookPrecision, onSelectPrice }: {
  depthTab: DepthTab; onDepthTab: (tab: DepthTab) => void; asks: OrderBookEntry[]; bids: OrderBookEntry[];
  trades: RecentTrade[]; activePrice: number; bookPrecision: number; onBookPrecision: (step: number) => void; onSelectPrice: (price: number) => void;
}) {
  const priceDigits = bookPrecision === 0.01 ? 4 : bookPrecision === 0.1 ? 2 : 0;
  const aggregate = (rows: OrderBookEntry[], descending: boolean) => {
    const grouped = new Map<number, number>();
    rows.forEach((row) => {
      const price = Math.round(row.price / bookPrecision) * bookPrecision;
      grouped.set(price, (grouped.get(price) || 0) + row.amount);
    });
    const levels = [...grouped.entries()].map(([price, amount]) => ({ price, amount, depth: 0 })).sort((a, b) => descending ? b.price - a.price : a.price - b.price);
    const total = levels.reduce((sum, level) => sum + level.amount, 0) || 1;
    let cumulative = 0;
    return levels.map((level) => { cumulative += level.amount; return { ...level, depth: Math.min(100, (cumulative / total) * 100) }; });
  };
  const aggregatedAsks = aggregate(asks, false);
  const aggregatedBids = aggregate(bids, true);
  return (
    <View style={styles.orderBookCard}>
      <View style={styles.depthHeader}>
        <View style={styles.depthTabShell}>
          {(["book", "trades"] as const).map((tab) => <AnimatedPressable key={tab} onPress={() => onDepthTab(tab)} style={[styles.depthTabButton, depthTab === tab ? styles.depthTabButtonActive : null]}><Text style={[styles.depthTabText, depthTab === tab ? styles.depthTabTextActive : null]}>{tab === "book" ? "Order Book" : "Trades"}</Text></AnimatedPressable>)}
        </View>
        {depthTab === "book" ? <View style={styles.precisionShell}>{([0.01, 0.1, 1] as const).map((step) => <AnimatedPressable key={step} onPress={() => onBookPrecision(step)} style={[styles.precisionButton, bookPrecision === step ? styles.precisionButtonActive : null]}><Text style={[styles.precisionText, bookPrecision === step ? styles.precisionTextActive : null]}>{step}</Text></AnimatedPressable>)}</View> : null}
      </View>
      {depthTab === "book" ? <View style={styles.orderBookList}>
        <View style={styles.bookColumnLabels}><Text style={styles.infoLabel}>Price</Text><Text style={styles.infoLabel}>Quantity</Text></View>
        {aggregatedAsks.length ? aggregatedAsks.slice(0, 6).reverse().map((item, index) => <AnimatedPressable key={`ask-${index}`} onPress={() => onSelectPrice(item.price)}><BookRow item={item} side="sell" /></AnimatedPressable>) : <Text style={styles.chartEmptyText}>No ask data</Text>}
        <View style={styles.midPricePill}><Text style={styles.midPricePillText}>{activePrice > 0 ? activePrice.toFixed(priceDigits) : "--"}</Text></View>
        {aggregatedBids.length ? aggregatedBids.slice(0, 6).map((item, index) => <AnimatedPressable key={`bid-${index}`} onPress={() => onSelectPrice(item.price)}><BookRow item={item} side="buy" /></AnimatedPressable>) : <Text style={styles.chartEmptyText}>No bid data</Text>}
      </View> : <View style={styles.tradePrintList}>
        <View style={styles.tradePrintHeader}><Text style={styles.infoLabel}>Price</Text><Text style={styles.infoLabel}>Amount</Text><Text style={styles.infoLabel}>Time</Text></View>
        {trades.length ? trades.slice(0, 12).map((trade, index) => <View key={trade.trade_uuid || `${trade.price}-${trade.executed_at}-${index}`} style={styles.tradePrintRow}><Text style={[styles.tradePrintPrice, trade.side === "sell" ? styles.bookSell : styles.bookBuy]}>{Number(trade.price).toFixed(priceDigits)}</Text><Text style={styles.bookAmount}>{Number(trade.amount).toFixed(5)}</Text><Text style={styles.infoLabel}>{trade.executed_at ? new Date(trade.executed_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--"}</Text></View>) : <Text style={styles.chartEmptyText}>No recent trades</Text>}
      </View>}
    </View>
  );
}

function AccountDataPanel({ tab, onTab, loading, orders, history, balances, selectedMarket, onCancel }: {
  tab: AccountTab; onTab: (tab: AccountTab) => void; loading: boolean; orders: UserOrder[]; history: RecentTrade[];
  balances: WalletBalance[]; selectedMarket: TradePair | null; onCancel: (uuid: string) => void;
}) {
  const tabs: { id: AccountTab; title: string }[] = [{ id: "openOrders", title: `Open Orders (${orders.length})` }, { id: "tradeHistory", title: "Trade History" }, { id: "assets", title: "Assets" }];
  return (
    <View style={styles.accountPanel}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.accountTabRow}>{tabs.map((item) => <AnimatedPressable key={item.id} onPress={() => onTab(item.id)} style={[styles.accountTabButton, tab === item.id ? styles.accountTabButtonActive : null]}><Text style={[styles.accountTabText, tab === item.id ? styles.accountTabTextActive : null]}>{item.title}</Text></AnimatedPressable>)}</ScrollView>
      {loading ? <Text style={styles.chartEmptyText}>Loading account data...</Text> : tab === "openOrders" ? orders.length ? orders.map((order) => <View key={order.order_uuid} style={styles.accountRow}><View style={styles.accountRowMain}><Text style={styles.accountRowTitle}>{order.pair} | {order.side.toUpperCase()}</Text><Text style={styles.infoLabel}>{order.type} | {order.amount} @ {order.price} | {order.status}</Text></View><AnimatedPressable onPress={() => onCancel(order.order_uuid)} style={styles.cancelOrderButton}><Text style={styles.cancelOrderText}>Cancel</Text></AnimatedPressable></View>) : <Text style={styles.chartEmptyText}>No open orders</Text> : tab === "tradeHistory" ? history.length ? history.slice(0, 12).map((trade, index) => <View key={trade.trade_uuid || `${trade.price}-${index}`} style={styles.accountRow}><Text style={styles.accountRowTitle}>{trade.side?.toUpperCase() || "TRADE"} | {trade.price}</Text><Text style={styles.infoLabel}>{trade.amount} | {trade.executed_at ? new Date(trade.executed_at).toLocaleString() : "--"}</Text></View>) : <Text style={styles.chartEmptyText}>No trade history yet</Text> : balances.length ? balances.map((balance) => <View key={balance.currency} style={[styles.accountRow, (balance.currency === selectedMarket?.base || balance.currency === selectedMarket?.quote) ? styles.accountRowHighlight : null]}><Text style={styles.accountRowTitle}>{balance.currency}</Text><Text style={styles.accountRowValue}>{Math.max(0, balance.balance - balance.locked).toFixed(6)} available</Text></View>) : <Text style={styles.chartEmptyText}>No account assets available</Text>}
    </View>
  );
}

function BottomNavItem({ label, icon, active = false, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; active?: boolean; onPress?: () => void }) {
  return <AnimatedPressable onPress={onPress} style={styles.bottomNavItem}><View style={[styles.bottomNavIconWrap, active ? styles.bottomNavIconWrapActive : null]}><Ionicons name={icon} size={16} color={active ? "#ffffff" : "#9aa4b2"} /></View><Text style={[styles.bottomNavLabel, active ? styles.bottomNavLabelActive : null]}>{label}</Text></AnimatedPressable>;
}

export default function TradeScreen({ fontsReady, onBack, onOpenTransactions, onOpenAssets, initialProductTab = "Spot", initialPair, initialSide = "buy" }: TradeScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { request, user } = useAuth();
  const [markets, setMarkets] = useState<TradePair[]>([]);
  const [balances, setBalances] = useState<WalletBalance[]>([]);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [recentTrades, setRecentTrades] = useState<RecentTrade[]>([]);
  const [openOrders, setOpenOrders] = useState<UserOrder[]>([]);
  const [tradeHistory, setTradeHistory] = useState<RecentTrade[]>([]);
  const [marketsLoading, setMarketsLoading] = useState(true);
  const [marketUnavailable, setMarketUnavailable] = useState(false);
  const [marketError, setMarketError] = useState("");
  const [marketConnection, setMarketConnection] = useState<"live" | "reconnecting">("live");
  const [pair, setPair] = useState("");
  const [showPairMenu, setShowPairMenu] = useState(false);
  const [marketSearch, setMarketSearch] = useState("");
  const [quoteFilter, setQuoteFilter] = useState("ALL");
  const [mobileView, setMobileView] = useState<"chart" | "trade">("trade");
  const [timeframe, setTimeframe] = useState<(typeof timeframes)[number]>("15m");
  const [chartType, setChartType] = useState<ChartType>("candles");
  const [depthTab, setDepthTab] = useState<DepthTab>("book");
  const [accountTab, setAccountTab] = useState<AccountTab>("openOrders");
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [bookPrecision, setBookPrecision] = useState(0.01);
  const [favoritePairs, setFavoritePairs] = useState<string[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [refreshSequence, setRefreshSequence] = useState(0);
  const [accountRefresh, setAccountRefresh] = useState(0);
  const [productTab, setProductTab] = useState<ProductTab>(initialProductTab);
  const [mode, setMode] = useState<Mode>("Spot");
  const [side, setSide] = useState<"buy" | "sell">(initialSide);
  const [orderType, setOrderType] = useState<OrderType>("Market");
  const [price, setPrice] = useState("");
  const [stopPrice, setStopPrice] = useState("");
  const [amount, setAmount] = useState("");
  const [selectedPct, setSelectedPct] = useState(0);
  const [showConfirm, setShowConfirm] = useState(false);
  const [showChartModal, setShowChartModal] = useState(false);
  const [pricePulse, setPricePulse] = useState(false);
  const [marginAccounts, setMarginAccounts] = useState<MarginAccount[]>([]);
  const [selectedMarginAccount, setSelectedMarginAccount] = useState("");
  const [borrowMode, setBorrowMode] = useState<"NORMAL" | "AUTO_BORROW" | "AUTO_REPAY">("NORMAL");
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [transactionResult, setTransactionResult] = useState<TransactionResult | null>(null);
  const [orderMessage, setOrderMessage] = useState("");
  const [orderError, setOrderError] = useState("");
  const orderLock = useRef(false);
  const clientOrderId = useRef<{ fingerprint: string; id: string } | null>(null);
  const [midPrice, setMidPrice] = useState(0);
  const [change24h, setChange24h] = useState(0);
  const [askOrders, setAskOrders] = useState<OrderBookEntry[]>([]);
  const [bidOrders, setBidOrders] = useState<OrderBookEntry[]>([]);
  const selectedPair = useMemo(() => markets.find((item) => item.pair === pair) ?? null, [markets, pair]);
  const marketDataReady = Boolean(selectedPair && midPrice > 0 && !marketUnavailable && marketConnection === "live");
  const getClientOrderId = (fingerprint: string) => {
    if (clientOrderId.current?.fingerprint !== fingerprint) {
      clientOrderId.current = { fingerprint, id: createClientOrderId() };
    }
    return clientOrderId.current.id;
  };
  const clearClientOrderId = (id: string) => {
    if (clientOrderId.current?.id === id) clientOrderId.current = null;
  };
  const twoColumnLayout = width >= 1100;
  const isSpotOrMargin = productTab === "Spot" || productTab === "Margin";
  const availableBalance = useMemo(() => {
    if (!selectedPair) return null;
    const row = balances.find((item) => item.currency === (side === "buy" ? selectedPair.quote : selectedPair.base));
    return row ? Math.max(0, row.balance - row.locked) : null;
  }, [balances, selectedPair, side]);
  const estimatedCost = useMemo(() => ((orderType === "Market" ? midPrice : Number(price || 0)) * Number(amount || 0)) || 0, [amount, midPrice, orderType, price]);
  const fee = useMemo(() => selectedPair?.takerFee == null ? null : estimatedCost * selectedPair.takerFee, [estimatedCost, selectedPair]);
  const filteredMarkets = useMemo(() => markets.filter((item) => {
    const term = marketSearch.trim().toUpperCase();
    const matchesTerm = !term || item.pair.includes(term) || item.name.toUpperCase().includes(term);
    const matchesQuote = quoteFilter === "ALL" || item.quote === quoteFilter || item.base === quoteFilter;
    const matchesFavorite = !favoritesOnly || favoritePairs.includes(item.pair);
    return matchesTerm && matchesQuote && matchesFavorite;
  }), [favoritePairs, favoritesOnly, marketSearch, markets, quoteFilter]);

  useEffect(() => {
    if (!isSpotOrMargin) return;
    let cancelled = false;
    const normalizeMarket = (item: any): TradePair | null => {
      const source = String(item?.pair || item?.symbol || "").trim().toUpperCase().replace("-", "/");
      const knownQuotes = ["USDT", "USDC", "BTC", "ETH", "EXA"];
      const quoteSuffix = knownQuotes.find((quote) => source.endsWith(quote) && source.length > quote.length);
      const rawPair = source.includes("/") ? source : quoteSuffix ? `${source.slice(0, -quoteSuffix.length)}/${quoteSuffix}` : source;
      const [base, quote] = rawPair.split("/");
      if (!base || !quote || item?.status === "inactive" || item?.status === "disabled") return null;
      const last = Number(item?.last ?? item?.last_price ?? item?.reference_price ?? 0);
      return {
        pair: rawPair, base, quote, name: String(item?.name || base),
        colorA: "#253247", last: Number.isFinite(last) ? last : 0,
        change24h: Number(item?.change24h ?? item?.price_change_percent ?? 0) || 0,
        high24h: Number(item?.high24h ?? item?.high_24h ?? item?.highPrice ?? 0) || undefined,
        low24h: Number(item?.low24h ?? item?.low_24h ?? item?.lowPrice ?? 0) || undefined,
        volume24h: Number(item?.volume ?? item?.quote_volume_24h ?? item?.quoteVolume ?? 0) || undefined,
        takerFee: Number.isFinite(Number(item?.taker_fee)) ? Number(item.taker_fee) : undefined,
        minAmount: Number.isFinite(Number(item?.min_order_size)) ? Number(item.min_order_size) : undefined,
        maxAmount: Number.isFinite(Number(item?.max_order_size)) ? Number(item.max_order_size) : undefined,
      };
    };
    const pairPath = pair.replace("/", "-");
    const normalizeRows = (rows: unknown[]): OrderBookEntry[] => {
      const max = Math.max(1, ...rows.map((row: any) => Number(row?.quantity ?? row?.amount ?? row?.[1] ?? 0)));
      return rows.slice(0, 8).map((row: any) => {
        const amountValue = Number(row?.quantity ?? row?.amount ?? row?.[1] ?? 0);
        return {
          price: Number(row?.price ?? row?.[0] ?? 0),
          amount: Number.isFinite(amountValue) ? amountValue : 0,
          depth: Math.max(4, Math.min(100, (amountValue / max) * 100)),
        };
      }).filter((item) => item.price > 0 && item.amount > 0);
    };

    const loadMarketData = async () => {
      try {
        if (!markets.length) {
          const marketPayload = await request<{ data?: unknown[] }>("/api/v1/market/tickers", { method: "GET" });
          const rows = Array.isArray(marketPayload.data) ? marketPayload.data : [];
          const activeMarkets = rows.map(normalizeMarket).filter((item): item is TradePair => Boolean(item));
          if (cancelled) return;
          setMarkets(activeMarkets);
          setMarketUnavailable(activeMarkets.length === 0);
          setMarketError(activeMarkets.length ? "" : "No active Spot markets are configured on the API.");
          setPair((current) => activeMarkets.some((item) => item.pair === current)
            ? current
            : activeMarkets.find((item) => item.pair === initialPair)?.pair ?? activeMarkets[0]?.pair ?? "");
          setMarketsLoading(false);
          setMarketConnection("live");
          return;
        }
        if (!pairPath) return;
        const [tickerPayload, bookPayload, candlePayload, tradesPayload] = await Promise.all([
          request<{ data?: Record<string, unknown> }>(`/api/v1/market/ticker/${pairPath}`, { method: "GET" }),
          request<{ data?: { bids?: unknown[]; asks?: unknown[] } }>(`/api/v1/market/order-book/${pairPath}?limit=8`, { method: "GET" }),
          request<{ data?: unknown[] }>(`/api/v1/market/klines/${pairPath}?interval=${timeframe}&limit=48`, { method: "GET" }),
          request<{ data?: RecentTrade[] }>(`/api/v1/market/trades/${pairPath}?limit=40`, { method: "GET" }),
        ]);
        if (cancelled) return;

        const ticker = tickerPayload.data || {};
        const nextPrice = Number(ticker.last_price ?? ticker.reference_price ?? 0);
        const nextChange = Number(ticker.price_change_percent ?? 0);
        setMidPrice(Number.isFinite(nextPrice) ? nextPrice : 0);
        setChange24h(Number.isFinite(nextChange) ? nextChange : 0);
        setMarketError("");
        setMarkets((current) => current.map((item) => item.pair === pair ? { ...item, last: nextPrice, change24h: nextChange, high24h: Number(ticker.high24h ?? ticker.high_24h ?? ticker.highPrice ?? item.high24h) || undefined, low24h: Number(ticker.low24h ?? ticker.low_24h ?? ticker.lowPrice ?? item.low24h) || undefined, volume24h: Number(ticker.volume ?? ticker.quote_volume_24h ?? ticker.quoteVolume ?? item.volume24h) || undefined } : item));
        setMarketConnection("live");
        setAskOrders(normalizeRows(bookPayload.data?.asks ?? []));
        setBidOrders(normalizeRows(bookPayload.data?.bids ?? []));
        const rawCandles = Array.isArray(candlePayload.data) ? candlePayload.data : [];
        setCandles(rawCandles.map((row: any) => ({ time: Number(row.time ?? row.open_time ?? row.timestamp ?? 0), open: Number(row.open), high: Number(row.high), low: Number(row.low), close: Number(row.close), volume: Number(row.volume ?? 0) })).filter((row: Candle) => [row.open, row.high, row.low, row.close].every(Number.isFinite)));
        setRecentTrades(Array.isArray(tradesPayload.data) ? tradesPayload.data : []);
        setPricePulse(true);
        setTimeout(() => setPricePulse(false), 260);
      } catch (marketLoadError: unknown) {
        if (cancelled) return;
        setMarketConnection("reconnecting");
        setMarketError(marketLoadError instanceof Error ? marketLoadError.message : "Unable to load current Spot market data.");
        setAskOrders([]);
        setBidOrders([]);
        if (!markets.length) {
          setMarketUnavailable(true);
          setMarketsLoading(false);
        }
      }
    };

    void loadMarketData();
    const timer = setInterval(loadMarketData, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isSpotOrMargin, markets.length, pair, request, refreshSequence, timeframe]);

  useEffect(() => {
    if (!isSpotOrMargin || !user) {
      setBalances([]);
      setOpenOrders([]);
      setTradeHistory([]);
      setAccountLoading(false);
      setAccountError("");
      return;
    }
    let cancelled = false;
    setAccountLoading(true);
    const unwrapRows = (value: any) => Array.isArray(value?.data?.data) ? value.data.data : Array.isArray(value?.data) ? value.data : [];
    void Promise.allSettled([
      request<{ data?: unknown[] }>("/api/wallet/balances", { method: "GET" }),
      request<any>("/api/trade/orders", { method: "GET" }),
      request<any>("/api/trade/history", { method: "GET" }),
    ]).then((results) => {
      if (cancelled) return;
      const errors: string[] = [];
      if (results[0].status === "fulfilled") {
        setBalances(unwrapRows(results[0].value).map((row: any) => ({
          currency: String(row.currency ?? row.asset ?? "").toUpperCase(),
          balance: Number(row.balance ?? row.total ?? 0),
          locked: Number(row.locked ?? row.locked_balance ?? 0),
        })).filter((row: WalletBalance) => row.currency && Number.isFinite(row.balance) && Number.isFinite(row.locked)));
      } else {
        setBalances([]);
        errors.push(results[0].reason instanceof Error ? results[0].reason.message : "Unable to load wallet balances.");
      }
      if (results[1].status === "fulfilled") setOpenOrders(unwrapRows(results[1].value));
      else {
        setOpenOrders([]);
        errors.push(results[1].reason instanceof Error ? results[1].reason.message : "Unable to load open orders.");
      }
      if (results[2].status === "fulfilled") setTradeHistory(unwrapRows(results[2].value));
      else {
        setTradeHistory([]);
        errors.push(results[2].reason instanceof Error ? results[2].reason.message : "Unable to load trade history.");
      }
      setAccountError(errors.join(" "));
      setAccountLoading(false);
    });
    return () => { cancelled = true; };
  }, [accountRefresh, isSpotOrMargin, request, user]);

  useEffect(() => {
    if (orderType === "Market" && midPrice > 0) setPrice(midPrice.toFixed(6));
  }, [midPrice, orderType]);

  useEffect(() => {
    if (mode !== "Margin") return;
    if (!user) {
      setMarginAccounts([]);
      setSelectedMarginAccount("");
      return;
    }

    let cancelled = false;
    const loadMarginOverview = async () => {
      try {
        const payload = await request<{ accounts?: MarginAccount[] }>("/api/margin/overview", { method: "GET" });
        if (cancelled) return;
        const accounts = Array.isArray(payload.accounts) ? payload.accounts : [];
        setMarginAccounts(accounts);
        setSelectedMarginAccount((current) => current || accounts[0]?.account_uuid || "");
      } catch (error) {
        if (cancelled) return;
        setOrderError(error instanceof Error ? error.message : "Unable to load Margin account.");
      }
    };

    void loadMarginOverview();
    return () => {
      cancelled = true;
    };
  }, [accountRefresh, mode, request, user]);

  const submitMarginOrder = async () => {
    if (orderLock.current) return;
    setOrderMessage("");
    setOrderError("");

    if (!selectedPair || !user || !marketDataReady) {
      setOrderError("A signed-in account and verified live market data are required to place an order.");
      return;
    }

    if (!selectedMarginAccount) {
      setOrderError("Open a Margin account before submitting a Margin order.");
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setOrderError("Enter a valid order amount.");
      return;
    }
    if (orderType !== "Limit") {
      setOrderError("Margin mobile orders currently require Limit type with explicit price protection.");
      return;
    }

    const orderId = getClientOrderId(JSON.stringify({
      product: "margin",
      account: selectedMarginAccount,
      pair: selectedPair.pair,
      side,
      amount,
      price,
      borrowMode,
    }));
    orderLock.current = true;
    setOrderSubmitting(true);
    try {
      const response = await request<Record<string, unknown>>("/api/margin/orders", {
        method: "POST",
        body: JSON.stringify({
          account_uuid: selectedMarginAccount,
          client_order_id: orderId,
          pair,
          side,
          type: "limit",
          amount,
          price,
          borrow_mode: borrowMode,
        }),
      });
      setTransactionResult(mapBackendTransactionResult(response, {
        type: `${mode} ${side} order`,
        fallbackReference: orderId,
        amount,
        asset: selectedPair.base,
        precision: 8,
        source: "Margin account",
        destination: selectedPair.pair,
      }));
      setShowConfirm(false);
      clearClientOrderId(orderId);
      setOrderMessage("Margin order submitted.");
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : "Margin order was rejected.");
    } finally {
      orderLock.current = false;
      setOrderSubmitting(false);
    }
  };

  const submitSpotOrder = async () => {
    if (orderLock.current) return;
    setOrderMessage("");
    setOrderError("");
    if (!user) {
      setOrderError("Sign in to place an order.");
      return;
    }
    if (!selectedPair || !marketDataReady || availableBalance === null || !amount || Number(amount) <= 0) {
      setOrderError("A live market, available wallet balance and valid amount are required.");
      return;
    }
    if (selectedPair.minAmount && Number(amount) < selectedPair.minAmount) {
      setOrderError(`Minimum quantity is ${selectedPair.minAmount} ${selectedPair.base}.`);
      return;
    }
    if (selectedPair.maxAmount && Number(amount) > selectedPair.maxAmount) {
      setOrderError(`Maximum quantity is ${selectedPair.maxAmount} ${selectedPair.base}.`);
      return;
    }
    if (orderType === "Stop Loss" && (!Number(stopPrice) || Number(stopPrice) <= 0)) {
      setOrderError("Enter a valid stop price before confirming this order.");
      return;
    }
    const orderPrice = orderType === "Market" ? midPrice : Number(price);
    if (!Number.isFinite(orderPrice) || orderPrice <= 0) {
      setOrderError("Enter a valid price before confirming this order.");
      return;
    }
    if (side === "buy" && estimatedCost > availableBalance) {
      setOrderError(`Insufficient available ${selectedPair.quote} balance.`);
      return;
    }
    if (side === "sell" && Number(amount) > availableBalance) {
      setOrderError(`Insufficient available ${selectedPair.base} balance.`);
      return;
    }

    const orderId = getClientOrderId(JSON.stringify({
      product: "spot",
      pair: selectedPair.pair,
      side,
      type: orderType,
      amount,
      price,
      stopPrice,
    }));
    orderLock.current = true;
    setOrderSubmitting(true);
    try {
      const response = await request<Record<string, unknown>>("/api/trade/orders", {
        method: "POST",
        headers: { "X-Idempotency-Key": orderId },
        body: JSON.stringify({
          client_order_id: orderId,
          pair: selectedPair.pair,
          side,
          type: orderType === "Market" ? "market" : orderType === "Limit" ? "limit" : "stop_loss",
          amount,
          ...(orderType !== "Market" ? { price: orderPrice } : {}),
          ...(orderType === "Stop Loss" ? { stop_price: Number(stopPrice) } : {}),
        }),
      });
      setTransactionResult(mapBackendTransactionResult(response, {
        type: `Spot ${side} order`,
        fallbackReference: orderId,
        amount,
        asset: selectedPair.base,
        precision: 8,
        source: "Spot wallet",
        destination: selectedPair.pair,
      }));
      setShowConfirm(false);
      clearClientOrderId(orderId);
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : "Order was rejected by the trading service.");
    } finally {
      orderLock.current = false;
      setOrderSubmitting(false);
    }
  };

  const cancelOrder = async (uuid: string) => {
    try {
      await request(`/api/trade/orders/${encodeURIComponent(uuid)}`, { method: "DELETE" });
      setAccountRefresh((value) => value + 1);
    } catch (error) {
      setOrderError(error instanceof Error ? error.message : "Unable to cancel this order.");
    }
  };

  if (transactionResult) {
    return (
      <TransactionResultScreen
        fontsReady={fontsReady}
        transaction={transactionResult}
        returnLabel="Back to Trading"
        onReturn={() => {
          setTransactionResult(null);
          setAmount("");
          clientOrderId.current = null;
        }}
      />
    );
  }

  if (!fontsReady) return <View style={styles.fill} />;
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 92 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.shell, { paddingTop: insets.top + 16 }]}> 
          <View style={[styles.headerShell, isSpotOrMargin ? null : styles.hidden]}>
            <View style={styles.headerRow}>
              <AnimatedPressable onPress={onBack} style={styles.headerIconButton} accessibilityRole="button" accessibilityLabel="Back to previous screen"><Ionicons name="arrow-back-outline" size={17} color="#cbd5e1" /></AnimatedPressable>
              <View style={styles.headerCenter}>
                <AnimatedPressable onPress={() => setShowPairMenu(true)} style={styles.pairSelectorButton}>{selectedPair ? <PairBadge pair={selectedPair} compact /> : <Ionicons name="stats-chart-outline" size={15} color="#9aa4b2" />}<Text style={styles.pairSelectorText}>{selectedPair?.pair || "Select market"}</Text><Ionicons name="chevron-down-outline" size={15} color="#9aa4b2" /></AnimatedPressable>
              </View>
              <View style={styles.headerIconRow}>
                <AnimatedPressable style={styles.headerIconButton} onPress={() => { if (!pair) return; setFavoritePairs((current) => current.includes(pair) ? current.filter((item) => item !== pair) : [...current, pair]); }} accessibilityRole="button" accessibilityLabel={favoritePairs.includes(pair) ? "Remove market from favorites" : "Add market to favorites"}><Ionicons name={favoritePairs.includes(pair) ? "star" : "star-outline"} size={16} color={favoritePairs.includes(pair) ? "#ffb900" : "#9aa4b2"} /></AnimatedPressable>
                <AnimatedPressable style={styles.headerIconButton} onPress={onOpenTransactions} accessibilityRole="button" accessibilityLabel="Transaction history"><Ionicons name="receipt-outline" size={16} color="#9aa4b2" /></AnimatedPressable>
              </View>
            </View>
            <View style={styles.headerPriceRow}>
              <View style={styles.headerPriceInfo}>
                <Text style={[styles.livePriceText, pricePulse ? styles.livePricePulse : null]}>{midPrice > 0 ? midPrice.toFixed(4) : "--"}</Text>
                <Text style={[styles.changeText, midPrice > 0 ? (change24h >= 0 ? styles.changePositive : styles.changeNegative) : null]}>{midPrice > 0 ? `${change24h >= 0 ? "+" : ""}${change24h.toFixed(2)}%` : "--"}</Text>
              </View>
              <View style={styles.headerMarketStats}><View style={styles.headerMarketStat}><Text style={styles.infoLabel}>High</Text><Text style={styles.headerMarketValue}>{selectedPair?.high24h?.toFixed(4) || "--"}</Text></View><View style={styles.headerMarketStat}><Text style={styles.infoLabel}>Low</Text><Text style={styles.headerMarketValue}>{selectedPair?.low24h?.toFixed(4) || "--"}</Text></View><View style={styles.headerMarketStat}><Text style={styles.infoLabel}>24h Vol</Text><Text style={styles.headerMarketValue}>{selectedPair?.volume24h ? selectedPair.volume24h.toLocaleString(undefined, { notation: "compact", maximumFractionDigits: 2 }) : "--"}</Text></View></View>
            </View>
            <View style={styles.connectionStatusRow}><Ionicons name={marketConnection === "live" && midPrice > 0 ? "wifi-outline" : "cloud-offline-outline"} size={13} color={marketConnection === "live" && midPrice > 0 ? "#18c06c" : "#ffb900"} /><Text style={styles.connectionStatusText}>{marketConnection === "reconnecting" ? "Live data reconnecting..." : midPrice > 0 ? "Live data" : "Market data unavailable"}</Text><View style={styles.headerToolbarSpacer} /><AnimatedPressable onPress={() => setShowChartModal(true)} accessibilityRole="button" accessibilityLabel="Expand chart"><Ionicons name="expand-outline" size={15} color="#9aa4b2" /></AnimatedPressable></View>
            {marketError ? <Text style={styles.orderErrorText}>{marketError}</Text> : null}
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.productTabsRow}>
            {productTabs.map((item) => {
              const active = item === productTab;
              return <AnimatedPressable key={item} onPress={() => {
                setProductTab(item);
                if (item === "Spot" || item === "Margin") {
                  setMode(item);
                  if (item === "Margin") setOrderType("Limit");
                }
              }} style={[styles.productTab, active ? styles.productTabActive : null]}><Text style={[styles.productTabText, active ? styles.productTabTextActive : null]}>{item}</Text></AnimatedPressable>;
            })}
          </ScrollView>
          {productTab === "Convert" ? <TradeConvertPanel /> : null}
          {productTab === "Options" ? <TradeOptionsPanel /> : null}
          {productTab === "TradFi" ? <TradeProductUnavailablePanel
            title="TradFi Markets"
            description="TradFi market access is separate from digital-asset options and on-chain analytics."
            icon="business-outline"
            sectionTitle="TradFi Market Data"
            metrics={[
              { label: "TradFi instruments", icon: "business-outline" },
              { label: "Market status", icon: "pulse-outline" },
            ]}
            statusMessage="TradFi feeds and execution are unavailable until an authorized market-data provider and backend trading contract are integrated."
          /> : null}
          {productTab === "Smart Money" ? <TradeSmartMoneyPanel /> : null}
          {productTab === "Futures" ? <TradeFuturesPanel onBack={onBack} /> : null}
          {productTab === "Margin" ? <TradeMarginManagementPanel
            selectedAccountUuid={selectedMarginAccount}
            onSelectAccount={setSelectedMarginAccount}
            onRefresh={() => setAccountRefresh((value) => value + 1)}
          /> : null}
          {isSpotOrMargin ? <>
          <View style={styles.viewSwitchShell}>{(["chart", "trade"] as const).map((view) => <AnimatedPressable key={view} onPress={() => setMobileView(view)} style={[styles.viewSwitchButton, mobileView === view ? styles.viewSwitchButtonActive : null]}><Text style={[styles.viewSwitchText, mobileView === view ? styles.viewSwitchTextActive : null]}>{view === "chart" ? "Chart" : "Trade"}</Text></AnimatedPressable>)}</View>
          {mode === "Margin" ? <View style={styles.marginOrderToolbar}><Text style={styles.marginOrderLabel}>Borrow Mode</Text><View style={styles.marginTypeShell}>{(["NORMAL", "AUTO_BORROW", "AUTO_REPAY"] as const).map((item) => <AnimatedPressable key={item} onPress={() => setBorrowMode(item)} style={[styles.marginTypeButton, borrowMode === item ? styles.marginTypeButtonActive : null]}><Text style={[styles.marginTypeText, borrowMode === item ? styles.marginTypeTextActive : null]}>{item.replace("_", " ")}</Text></AnimatedPressable>)}</View></View> : null}
          {mobileView === "chart" ? <View style={styles.chartCard}>
            <View style={styles.chartToolbar}><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeframeRow}>{timeframes.map((item) => <AnimatedPressable key={item} onPress={() => setTimeframe(item)} style={[styles.timeframeButton, timeframe === item ? styles.timeframeButtonActive : null]}><Text style={[styles.timeframeText, timeframe === item ? styles.timeframeTextActive : null]}>{item}</Text></AnimatedPressable>)}</ScrollView><AnimatedPressable onPress={() => setRefreshSequence((value) => value + 1)} style={styles.refreshButton} accessibilityLabel="Refresh market data"><Ionicons name="refresh-outline" size={16} color="#cbd5e1" /></AnimatedPressable></View>
            <View style={styles.chartTypeRow}>{chartTypes.map((item) => <AnimatedPressable key={item} onPress={() => setChartType(item)} style={[styles.chartTypeButton, chartType === item ? styles.chartTypeButtonActive : null]}><Text style={[styles.chartTypeText, chartType === item ? styles.chartTypeTextActive : null]}>{item === "candles" ? "Candles" : item === "line" ? "Line" : "Area"}</Text></AnimatedPressable>)}<View style={styles.chartToolbarSpacer} /><Text style={styles.chartMarketLabel}>{pair || "Market"}</Text></View>
            {marketUnavailable && !marketsLoading ? <View style={styles.marketEmptyState}><Ionicons name="cloud-offline-outline" size={21} color="#aab5c4" /><Text style={styles.marketEmptyTitle}>No active markets</Text><Text style={styles.marketEmptyCopy}>{marketError || "The trading service has not published an active market. Chart and order data will appear when verified market data is available."}</Text></View> : <NativeTradingChart candles={candles} chartType={chartType} />}
            <AnimatedPressable onPress={() => setMobileView("trade")} style={styles.chartTradeCta}><Ionicons name="swap-horizontal-outline" size={16} color="#0B0F1A" /><Text style={styles.chartTradeCtaText}>Open Trade</Text></AnimatedPressable>
          </View> : <View style={[styles.mainGrid, twoColumnLayout ? styles.mainGridDesktop : styles.mainGridMobile]}>
            <View style={styles.leftColumn}><View style={styles.orderCard}>
              <View style={styles.buySellShell}><AnimatedPressable onPress={() => setSide("buy")} style={[styles.buySellButton, side === "buy" ? styles.buySellButtonBuyActive : null]}><Text style={styles.buySellText}>Buy</Text></AnimatedPressable><AnimatedPressable onPress={() => setSide("sell")} style={[styles.buySellButton, side === "sell" ? styles.buySellButtonSellActive : null]}><Text style={styles.buySellText}>Sell</Text></AnimatedPressable></View>
              <View style={styles.fieldBlock}><Text style={styles.fieldLabel}>Order Type</Text><View style={styles.inlineOptionsWrap}>{orderTypes.map((item) => <AnimatedPressable key={item} onPress={() => setOrderType(item)} style={[styles.inlineOption, orderType === item ? styles.inlineOptionActive : null]}><Text style={[styles.inlineOptionText, orderType === item ? styles.inlineOptionTextActive : null]}>{item}</Text></AnimatedPressable>)}</View></View>
              {orderType === "Stop Loss" ? <View style={styles.fieldBlock}><Text style={styles.fieldLabel}>Stop Price</Text><TextInput value={stopPrice} onChangeText={setStopPrice} placeholder="0.00" placeholderTextColor="#64748b" style={styles.tradeInput} keyboardType="decimal-pad" /></View> : null}
              <View style={styles.fieldBlock}><Text style={styles.fieldLabel}>Price</Text><TextInput value={price} onChangeText={setPrice} editable={orderType !== "Market"} style={[styles.tradeInput, orderType === "Market" ? styles.tradeInputDisabled : null]} placeholder={orderType === "Market" ? (midPrice > 0 ? midPrice.toFixed(6) : "Waiting for market data") : "0.00"} placeholderTextColor="#64748b" keyboardType="decimal-pad" /></View>
              <View style={styles.fieldBlock}><Text style={styles.fieldLabel}>Amount {selectedPair ? `(${selectedPair.base})` : ""}</Text><TextInput value={amount} onChangeText={setAmount} placeholder="0.00" placeholderTextColor="#64748b" style={styles.tradeInput} keyboardType="decimal-pad" /></View>
              <View style={styles.percentagesRow}>{percentages.map((percent) => <AnimatedPressable key={percent} disabled={availableBalance === null || !selectedPair} onPress={() => { if (availableBalance === null) return; setSelectedPct(percent); const numericPrice = orderType === "Market" ? midPrice : Number(price || 0); const maxAmount = side === "buy" ? (numericPrice ? availableBalance / numericPrice : 0) : availableBalance; setAmount(((maxAmount * percent) / 100).toFixed(6)); }} style={[styles.percentageButton, selectedPct === percent ? styles.percentageButtonActive : null, availableBalance === null ? styles.disabledControl : null]}><Text style={[styles.percentageButtonText, selectedPct === percent ? styles.percentageButtonTextActive : null]}>{percent}%</Text></AnimatedPressable>)}</View>
              <View style={styles.summaryCard}><Text style={styles.summaryLine}>Available: {availableBalance === null ? "Unavailable" : `${availableBalance.toFixed(6)} ${side === "buy" ? selectedPair?.quote : selectedPair?.base}`}</Text><Text style={styles.summaryLine}>Est. total: {selectedPair ? `${estimatedCost.toFixed(6)} ${selectedPair.quote}` : "Unavailable"}</Text><Text style={styles.summaryLine}>Fee: {fee === null ? "Calculated by server" : `${fee.toFixed(6)} ${selectedPair?.quote}`}</Text>{mode === "Margin" ? <Text style={styles.summaryLine}>Margin account: {selectedMarginAccount ? "Connected" : "Unavailable"}</Text> : null}</View>
              {orderMessage ? <Text style={styles.orderSuccessText}>{orderMessage}</Text> : null}{orderError ? <Text style={styles.orderErrorText}>{orderError}</Text> : null}
              <AnimatedPressable disabled={!marketDataReady || !user || availableBalance === null || !amount || orderSubmitting} onPress={() => setShowConfirm(true)} style={[styles.submitButton, side === "buy" ? styles.submitButtonBuy : styles.submitButtonSell, (!marketDataReady || !user || availableBalance === null || !amount || orderSubmitting) ? styles.disabledControl : null]}><Text style={[styles.submitButtonText, side === "buy" ? styles.submitButtonTextBuy : styles.submitButtonTextSell]}>{!user ? "Sign in to trade" : !marketDataReady ? "Trading unavailable" : mode === "Margin" ? "Review Margin Order" : side === "buy" ? "Buy / Long" : "Sell / Short"}</Text></AnimatedPressable>
            </View></View>
            <View style={styles.rightColumn}><MarketDepthPanel depthTab={depthTab} onDepthTab={setDepthTab} asks={askOrders} bids={bidOrders} trades={recentTrades} activePrice={midPrice} bookPrecision={bookPrecision} onBookPrecision={setBookPrecision} onSelectPrice={(nextPrice) => { setPrice(nextPrice.toString()); setOrderType("Limit"); }} /></View>
          </View>}
          {mobileView === "chart" ? <MarketDepthPanel depthTab={depthTab} onDepthTab={setDepthTab} asks={askOrders} bids={bidOrders} trades={recentTrades} activePrice={midPrice} bookPrecision={bookPrecision} onBookPrecision={setBookPrecision} onSelectPrice={(nextPrice) => { setPrice(nextPrice.toString()); setOrderType("Limit"); setMobileView("trade"); }} /> : null}
          {accountError ? <Text style={styles.orderErrorText}>{accountError}</Text> : null}
          <AccountDataPanel tab={accountTab} onTab={setAccountTab} loading={accountLoading} orders={openOrders} history={tradeHistory} balances={balances} selectedMarket={selectedPair} onCancel={cancelOrder} />
          <Text style={styles.riskText}>Trading involves risk. Market prices and account balances are provided by ExaEarn services. Review every order before submission.</Text>
          </> : null}
        </View>
      </ScrollView>

      <View style={[styles.bottomNavShell, { paddingBottom: insets.bottom }]}><View style={styles.bottomNav}><BottomNavItem label="Home" icon="home-outline" onPress={onBack} /><BottomNavItem label="Markets" icon="bar-chart-outline" onPress={() => { setProductTab("Spot"); setMode("Spot"); setShowPairMenu(true); }} /><BottomNavItem label="Trade" icon="diamond-outline" active={productTab === "Spot" || productTab === "Margin"} onPress={() => { setProductTab("Spot"); setMode("Spot"); }} /><BottomNavItem label="Futures" icon="stats-chart-outline" active={productTab === "Futures"} onPress={() => setProductTab("Futures")} /><BottomNavItem label="Assets" icon="wallet-outline" onPress={onOpenAssets} /></View></View>

      <Modal visible={showPairMenu} transparent animationType="fade" onRequestClose={() => setShowPairMenu(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Select Market</Text>
              <AnimatedPressable onPress={() => setShowPairMenu(false)} style={styles.modalCloseButton}>
                <Ionicons name="close-outline" size={16} color="#9aa4b2" />
              </AnimatedPressable>
            </View>
            <TextInput value={marketSearch} onChangeText={setMarketSearch} placeholder="Search assets" placeholderTextColor="#64748b" style={styles.marketSearchInput} autoCapitalize="characters" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quoteFilterRow}>
              {["ALL", ...new Set(markets.map((item) => item.quote))].map((quote) => (
                <AnimatedPressable key={quote} onPress={() => setQuoteFilter(quote)} style={[styles.quoteFilterChip, quoteFilter === quote ? styles.quoteFilterChipActive : null]}>
                  <Text style={[styles.quoteFilterText, quoteFilter === quote ? styles.quoteFilterTextActive : null]}>{quote}</Text>
                </AnimatedPressable>
              ))}
              <AnimatedPressable onPress={() => setFavoritesOnly((current) => !current)} style={[styles.quoteFilterChip, favoritesOnly ? styles.quoteFilterChipActive : null]} accessibilityLabel={favoritesOnly ? "Show all markets" : "Show favorite markets"}>
                <Text style={[styles.quoteFilterText, favoritesOnly ? styles.quoteFilterTextActive : null]}>★</Text>
              </AnimatedPressable>
            </ScrollView>
            <ScrollView style={styles.pairMenuScroll} contentContainerStyle={styles.pairMenuList}>
              {marketsLoading ? <Text style={styles.chartEmptyText}>Loading active markets...</Text> : filteredMarkets.length ? filteredMarkets.map((item) => (
                <AnimatedPressable key={item.pair} onPress={() => { setPair(item.pair); setMarketSearch(""); setShowPairMenu(false); }} style={[styles.pairMenuItem, item.pair === pair ? styles.pairMenuItemActive : null]}>
                  <View style={styles.pairMenuIdentity}>
                    <PairBadge pair={item} />
                    <View>
                      <Text style={styles.pairMenuPair}>{item.pair}</Text>
                      <Text style={styles.pairMenuName}>{item.name}</Text>
                    </View>
                  </View>
                  <Text style={styles.pairMenuBase}>{item.base}</Text>
                </AnimatedPressable>
              )) : <Text style={styles.chartEmptyText}>{markets.length ? "No markets match this search." : "No active markets are available."}</Text>}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={showConfirm} transparent animationType="fade" onRequestClose={() => setShowConfirm(false)}><View style={styles.modalBackdrop}><View style={styles.confirmCard}><Text style={styles.modalTitle}>Confirm Order</Text><View style={styles.confirmLines}><Text style={styles.confirmLine}>Mode: {mode}</Text><Text style={styles.confirmLine}>Pair: {pair || "Unavailable"}</Text><Text style={styles.confirmLine}>Side: {side === "buy" ? "Buy / Long" : "Sell / Short"}</Text><Text style={styles.confirmLine}>Type: {orderType}</Text>{mode === "Margin" ? <Text style={styles.confirmLine}>Borrow Mode: {borrowMode.replace("_", " ")}</Text> : null}<Text style={styles.confirmLine}>Price: {orderType === "Market" ? (midPrice > 0 ? midPrice.toFixed(6) : "Unavailable") : price || "Unavailable"}</Text><Text style={styles.confirmLine}>Amount: {amount || "0"}</Text><Text style={styles.confirmLine}>Fee: {fee === null ? "Calculated by server" : `${fee.toFixed(6)} ${selectedPair?.quote || ""}`}</Text><Text style={styles.confirmTotal}>Total: {selectedPair ? `${estimatedCost.toFixed(6)} ${selectedPair.quote}` : "Unavailable"}</Text></View><View style={styles.confirmActions}><AnimatedPressable onPress={() => setShowConfirm(false)} style={styles.confirmCancelButton}><Text style={styles.confirmCancelText}>Cancel</Text></AnimatedPressable><AnimatedPressable onPress={mode === "Margin" ? submitMarginOrder : submitSpotOrder} disabled={!marketDataReady || !user || availableBalance === null || orderSubmitting} style={styles.confirmPrimaryButton}><Text style={styles.confirmPrimaryText}>{orderSubmitting ? "Submitting..." : "Confirm"}</Text></AnimatedPressable></View></View></View></Modal>
      <Modal visible={showChartModal} transparent animationType="fade" onRequestClose={() => setShowChartModal(false)}><View style={styles.chartModalBackdrop}><View style={styles.chartModalCard}><View style={styles.modalHeaderRow}><Text style={styles.modalTitle}>{pair || "Market"} Chart</Text><AnimatedPressable onPress={() => setShowChartModal(false)} style={styles.modalCloseButton}><Text style={styles.chartCloseText}>Close</Text></AnimatedPressable></View><NativeTradingChart candles={candles} chartType={chartType} /></View></View></Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: "#0B0F1A" },
  shell: { width: "100%", maxWidth: 1200, alignSelf: "center", paddingHorizontal: 16 },
  headerShell: { borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.10)", backgroundColor: "rgba(11,15,26,0.95)", paddingBottom: 12 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  backButton: { borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#111827", paddingHorizontal: 10, paddingVertical: 7 },
  backButtonText: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 11 },
  headerCenter: { flex: 1, alignItems: "center" },
  pairSelectorButton: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#111827", paddingHorizontal: 10, paddingVertical: 7 },
  pairSelectorText: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 13 },
  headerIconRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  headerIconButton: { width: 34, height: 34, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#111827", alignItems: "center", justifyContent: "center" },
  headerPriceRow: { marginTop: 14, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 },
  headerPriceInfo: { minWidth: 100 },
  headerMarketStats: { flex: 1, flexDirection: "row", justifyContent: "flex-end", gap: 12 },
  headerMarketStat: { alignItems: "flex-end", gap: 3 },
  headerMarketValue: { color: "#e7ecf2", fontFamily: fonts.medium, fontSize: 10 },
  connectionStatusRow: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 6 },
  connectionStatusText: { color: "#738093", fontFamily: fonts.medium, fontSize: 10 },
  headerToolbarSpacer: { flex: 1 },
  livePriceText: { color: "#ffffff", fontFamily: fonts.display, fontSize: 28 },
  livePricePulse: { textShadowColor: "rgba(255,185,0,0.35)", textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 12 },
  changeText: { marginTop: 3, fontFamily: fonts.medium, fontSize: 12 },
  changePositive: { color: "#18c06c" },
  changeNegative: { color: "#ff5b6b" },
  expandChartButton: { borderRadius: 10, backgroundColor: "#6b2cff", paddingHorizontal: 12, paddingVertical: 8 },
  expandChartButtonText: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 11 },
  chartCard: { marginTop: 16, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#111827", padding: 12 },
  productTabsRow: { marginTop: 14, gap: 20, paddingHorizontal: 2, alignItems: "center" },
  productTab: { minHeight: 40, justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent", paddingHorizontal: 2 },
  productTabActive: { borderBottomColor: "#ffb900" },
  productTabText: { color: "#8c98a9", fontFamily: fonts.medium, fontSize: 13 },
  productTabTextActive: { color: "#ffffff", fontFamily: fonts.semibold },
  viewSwitchShell: { marginTop: 12, flexDirection: "row", gap: 4, borderRadius: 12, backgroundColor: "#0d1424", padding: 4 },
  viewSwitchButton: { flex: 1, minHeight: 38, justifyContent: "center", alignItems: "center", borderRadius: 9 },
  viewSwitchButtonActive: { backgroundColor: "#1b2637" },
  viewSwitchText: { color: "#8895a7", fontFamily: fonts.medium, fontSize: 12 },
  viewSwitchTextActive: { color: "#ffffff", fontFamily: fonts.semibold },
  chartToolbar: { flexDirection: "row", alignItems: "center", gap: 8 },
  timeframeRow: { alignItems: "center", gap: 2 },
  timeframeButton: { minWidth: 34, minHeight: 34, justifyContent: "center", alignItems: "center", borderRadius: 8, paddingHorizontal: 6 },
  timeframeButtonActive: { backgroundColor: "#202c3d" },
  timeframeText: { color: "#8390a1", fontFamily: fonts.medium, fontSize: 10 },
  timeframeTextActive: { color: "#ffffff" },
  refreshButton: { width: 34, height: 34, borderRadius: 8, backgroundColor: "#0d1424", alignItems: "center", justifyContent: "center" },
  chartTypeRow: { marginTop: 6, flexDirection: "row", alignItems: "center", gap: 6 },
  chartTypeButton: { minHeight: 30, justifyContent: "center", borderRadius: 7, paddingHorizontal: 8 },
  chartTypeButtonActive: { backgroundColor: "#202c3d" },
  chartTypeText: { color: "#8390a1", fontFamily: fonts.medium, fontSize: 10 },
  chartTypeTextActive: { color: "#ffffff" },
  chartToolbarSpacer: { flex: 1 },
  chartMarketLabel: { color: "#aeb9c8", fontFamily: fonts.medium, fontSize: 10 },
  chartDataShell: { marginTop: 8, height: 300, justifyContent: "center", overflow: "hidden" },
  chartDataEmpty: { height: 300, justifyContent: "center", alignItems: "center" },
  chartTradeCta: { marginTop: 8, minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 10, backgroundColor: "#18c06c" },
  chartTradeCtaText: { color: "#0B0F1A", fontFamily: fonts.semibold, fontSize: 12 },
  chartCanvas: { height: 110, borderRadius: 14, backgroundColor: "#0d1424", padding: 10 },
  chartEmptyText: { flex: 1, color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 12, textAlign: "center", textAlignVertical: "center" },
  marketEmptyState: { marginTop: 16, alignItems: "center", gap: 8, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#111827", paddingHorizontal: 18, paddingVertical: 22 },
  marketEmptyTitle: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 15 },
  marketEmptyCopy: { maxWidth: 360, color: "#9aa4b2", fontFamily: fonts.body, fontSize: 12, lineHeight: 18, textAlign: "center" },
  disabledControl: { opacity: 0.5 },
  hidden: { display: "none" },
  chartBarsRow: { flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 4 },
  chartBar: { flex: 1, borderTopLeftRadius: 999, borderTopRightRadius: 999, backgroundColor: colors.auric500 },
  modeCard: { marginTop: 16, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#111827", padding: 12 },
  segmentShell: { flexDirection: "row", gap: 8, borderRadius: 14, backgroundColor: "#0d1424", padding: 6 },
  segmentButton: { flex: 1, borderRadius: 12, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  segmentButtonActive: { backgroundColor: "#6b2cff" },
  segmentButtonText: { color: "#9aa4b2", fontFamily: fonts.semibold, fontSize: 12 },
  segmentButtonTextActive: { color: "#ffffff" },
  futuresToolbar: { marginTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" },
  marginOrderToolbar: { marginTop: 12, gap: 8 },
  marginOrderLabel: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 11 },
  leverageRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  miniIconButton: { width: 28, height: 28, borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#0d1424", alignItems: "center", justifyContent: "center" },
  miniIconButtonText: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 13 },
  leverageBadge: { borderRadius: 10, backgroundColor: "#0d1424", paddingHorizontal: 12, paddingVertical: 7 },
  leverageBadgeText: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 12 },
  marginTypeShell: { flexDirection: "row", gap: 6, borderRadius: 12, backgroundColor: "#0d1424", padding: 4 },
  marginTypeButton: { borderRadius: 9, paddingHorizontal: 12, paddingVertical: 7 },
  marginTypeButtonActive: { backgroundColor: "rgba(107,44,255,0.30)" },
  marginTypeText: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 11 },
  marginTypeTextActive: { color: "#ffffff" },
  mainGrid: { marginTop: 16, gap: 16 },
  mainGridMobile: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  mainGridDesktop: { flexDirection: "row", alignItems: "flex-start" },
  leftColumn: { flex: 1.1, minWidth: 0, gap: 16 },
  rightColumn: { flex: 0.9, minWidth: 98 },
  orderCard: { borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#111827", padding: 12 },
  buySellShell: { flexDirection: "row", gap: 8, borderRadius: 14, backgroundColor: "#0d1424", padding: 6 },
  buySellButton: { flex: 1, borderRadius: 12, paddingVertical: 11, alignItems: "center" },
  buySellButtonBuyActive: { backgroundColor: "#18c06c" },
  buySellButtonSellActive: { backgroundColor: "#ff5b6b" },
  buySellText: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 14 },
  fieldBlock: { marginTop: 14 },
  fieldLabel: { marginBottom: 6, color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 11 },
  inlineOptionsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  inlineOption: { borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#0d1424", paddingHorizontal: 12, paddingVertical: 9 },
  inlineOptionActive: { borderColor: "transparent", backgroundColor: "#6b2cff" },
  inlineOptionText: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 12 },
  inlineOptionTextActive: { color: "#ffffff" },
  tradeInput: { borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#0d1424", paddingHorizontal: 14, paddingVertical: 12, color: "#ffffff", fontFamily: fonts.body, fontSize: 14 },
  tradeInputDisabled: { opacity: 0.72 },
  percentagesRow: { marginTop: 14, flexDirection: "row", gap: 8 },
  percentageButton: { flex: 1, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#0d1424", paddingVertical: 9, alignItems: "center" },
  percentageButtonActive: { borderColor: "transparent", backgroundColor: "#6b2cff" },
  percentageButtonText: { color: "#9aa4b2", fontFamily: fonts.semibold, fontSize: 11 },
  percentageButtonTextActive: { color: "#ffffff" },
  summaryCard: { marginTop: 14, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#0d1424", padding: 12, gap: 4 },
  summaryLine: { color: "#9aa4b2", fontFamily: fonts.body, fontSize: 12 },
  summaryWarning: { color: "#ffb900", fontFamily: fonts.medium, fontSize: 12, marginTop: 2 },
  orderSuccessText: { marginTop: 10, color: "#18c06c", fontFamily: fonts.medium, fontSize: 12 },
  orderErrorText: { marginTop: 10, color: "#ff7b89", fontFamily: fonts.medium, fontSize: 12 },
  submitButton: { marginTop: 16, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  submitButtonBuy: { backgroundColor: "#18c06c" },
  submitButtonSell: { backgroundColor: "#ff5b6b" },
  submitButtonText: { fontFamily: fonts.semibold, fontSize: 14 },
  submitButtonTextBuy: { color: "#0B0F1A" },
  submitButtonTextSell: { color: "#ffffff" },
  positionCard: { borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#111827", padding: 12 },
  sectionTitle: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 14 },
  positionGrid: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 10 },
  infoCell: { minWidth: 140, flexGrow: 1, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#0d1424", paddingHorizontal: 10, paddingVertical: 9 },
  infoLabel: { color: "#9aa4b2", fontFamily: fonts.body, fontSize: 11 },
  infoValue: { marginTop: 3, color: "#ffffff", fontFamily: fonts.semibold, fontSize: 12 },
  infoPositive: { color: "#18c06c" },
  closePositionButton: { minWidth: 140, flexGrow: 1, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,91,107,0.35)", backgroundColor: "rgba(255,91,107,0.15)", alignItems: "center", justifyContent: "center", paddingVertical: 11 },
  closePositionButtonText: { color: "#ff9aa8", fontFamily: fonts.semibold, fontSize: 12 },
  orderBookCard: { borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#111827", padding: 12 },
  depthHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  depthTabShell: { flexDirection: "row", gap: 4 },
  depthTabButton: { minHeight: 34, justifyContent: "center", borderRadius: 8, paddingHorizontal: 9 },
  depthTabButtonActive: { backgroundColor: "#202c3d" },
  depthTabText: { color: "#8390a1", fontFamily: fonts.medium, fontSize: 11 },
  depthTabTextActive: { color: "#ffffff", fontFamily: fonts.semibold },
  precisionShell: { flexDirection: "row", gap: 2, borderRadius: 8, backgroundColor: "#0d1424", padding: 3 },
  precisionButton: { minHeight: 26, justifyContent: "center", borderRadius: 6, paddingHorizontal: 6 },
  precisionButtonActive: { backgroundColor: "#29364a" },
  precisionText: { color: "#8390a1", fontFamily: fonts.medium, fontSize: 9 },
  precisionTextActive: { color: "#ffffff" },
  bookColumnLabels: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 10 },
  tradePrintList: { marginTop: 12, gap: 7 },
  tradePrintHeader: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4 },
  tradePrintRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 5, paddingHorizontal: 4 },
  tradePrintPrice: { fontFamily: fonts.medium, fontSize: 11 },
  accountPanel: { marginTop: 16, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#111827", padding: 12 },
  accountTabRow: { gap: 16, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)" },
  accountTabButton: { minHeight: 38, justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent", paddingHorizontal: 2 },
  accountTabButtonActive: { borderBottomColor: "#ffb900" },
  accountTabText: { color: "#8390a1", fontFamily: fonts.medium, fontSize: 11 },
  accountTabTextActive: { color: "#ffffff", fontFamily: fonts.semibold },
  accountRow: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)", paddingVertical: 8 },
  accountRowMain: { flex: 1, gap: 3 },
  accountRowTitle: { color: "#e5eaf1", fontFamily: fonts.medium, fontSize: 11 },
  accountRowValue: { color: "#b8c2cf", fontFamily: fonts.medium, fontSize: 11 },
  accountRowHighlight: { backgroundColor: "rgba(255,255,255,0.025)" },
  cancelOrderButton: { minWidth: 58, minHeight: 34, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: "rgba(255,91,107,0.12)" },
  cancelOrderText: { color: "#ff8995", fontFamily: fonts.medium, fontSize: 10 },
  orderBookList: { marginTop: 10, gap: 6 },
  bookRowShell: { overflow: "hidden", borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.05)", paddingHorizontal: 10, paddingVertical: 8 },
  bookRowBar: { position: "absolute", right: 0, top: 0, bottom: 0 },
  bookRowContent: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", zIndex: 1 },
  bookPrice: { fontFamily: fonts.medium, fontSize: 12 },
  bookBuy: { color: "#18c06c" },
  bookSell: { color: "#ff7b89" },
  bookAmount: { color: "#9aa4b2", fontFamily: fonts.body, fontSize: 12 },
  midPricePill: { marginVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,185,0,0.30)", backgroundColor: "rgba(255,185,0,0.10)", paddingVertical: 8, alignItems: "center" },
  midPricePillText: { color: "#ffde7a", fontFamily: fonts.semibold, fontSize: 14 },
  riskText: { marginTop: 16, color: "#9aa4b2", fontFamily: fonts.body, fontSize: 12, textAlign: "center" },
  badge: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  badgeCompact: { width: 20, height: 20, borderRadius: 10 },
  badgeText: { color: "#0B0F1A", fontFamily: fonts.semibold, fontSize: 11 },
  badgeTextCompact: { fontSize: 10 },
  bottomNavShell: { position: "absolute", left: 0, right: 0, bottom: 0 },
  bottomNav: { flexDirection: "row", borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.10)", backgroundColor: "rgba(17,24,39,0.96)", paddingHorizontal: 8, paddingTop: 8 },
  bottomNavItem: { flex: 1, alignItems: "center", gap: 4, paddingVertical: 6 },
  bottomNavIconWrap: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#0d1424", alignItems: "center", justifyContent: "center" },
  bottomNavIconWrapActive: { backgroundColor: "#6b2cff" },
  bottomNavLabel: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 10 },
  bottomNavLabelActive: { color: "#ffffff" },
  modalBackdrop: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.62)", padding: 16 },
  chartModalBackdrop: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.72)", padding: 12 },
  modalCard: { width: "100%", maxWidth: 420, alignSelf: "center", borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#111827", padding: 16 },
  confirmCard: { width: "100%", maxWidth: 380, alignSelf: "center", borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#111827", padding: 16 },
  chartModalCard: { width: "100%", maxWidth: 980, height: "78%", alignSelf: "center", borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#111827", padding: 16 },
  modalHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  modalTitle: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 16 },
  modalCloseButton: { minWidth: 32, height: 32, borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  chartCloseText: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 11 },
  pairMenuList: { marginTop: 12, gap: 8 },
  marketSearchInput: { marginTop: 14, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#0d1424", paddingHorizontal: 12, paddingVertical: 11, color: "#ffffff", fontFamily: fonts.body, fontSize: 13 },
  quoteFilterRow: { marginTop: 10, gap: 6 },
  quoteFilterChip: { minHeight: 30, justifyContent: "center", borderRadius: 8, backgroundColor: "#0d1424", paddingHorizontal: 10 },
  quoteFilterChipActive: { backgroundColor: "#263348" },
  quoteFilterText: { color: "#8491a2", fontFamily: fonts.medium, fontSize: 10 },
  quoteFilterTextActive: { color: "#ffffff" },
  pairMenuScroll: { maxHeight: 420 },
  pairMenuItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 10 },
  pairMenuItemActive: { backgroundColor: "rgba(107,44,255,0.18)" },
  pairMenuIdentity: { flexDirection: "row", alignItems: "center", gap: 10 },
  pairMenuPair: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 13 },
  pairMenuName: { color: "#9aa4b2", fontFamily: fonts.body, fontSize: 11, marginTop: 2 },
  pairMenuBase: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 11 },
  confirmLines: { marginTop: 12, gap: 4 },
  confirmLine: { color: "#9aa4b2", fontFamily: fonts.body, fontSize: 13 },
  confirmTotal: { color: "#ffde7a", fontFamily: fonts.semibold, fontSize: 13, marginTop: 4 },
  confirmActions: { marginTop: 16, flexDirection: "row", gap: 8 },
  confirmCancelButton: { flex: 1, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#0d1424", alignItems: "center", paddingVertical: 12 },
  confirmCancelText: { color: "#ffffff", fontFamily: fonts.medium, fontSize: 13 },
  confirmPrimaryButton: { flex: 1, borderRadius: 12, backgroundColor: "#6b2cff", alignItems: "center", paddingVertical: 12 },
  confirmPrimaryText: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 13 },
  advancedChartCanvas: { marginTop: 14, flex: 1, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#0d1424", padding: 12 },
  advancedBarsRow: { flex: 1, flexDirection: "row", alignItems: "flex-end", gap: 3 },
  advancedChartBar: { flex: 1, borderTopLeftRadius: 999, borderTopRightRadius: 999, backgroundColor: colors.auric500 },
});
