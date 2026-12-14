import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import Svg, { Line, Path, Rect } from "react-native-svg";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { fonts } from "../theme/colors";

type ConvertAsset = {
  code: string;
  name?: string;
  type?: string;
  network?: string;
  convert_enabled?: boolean;
  available_balance?: string | number;
  decimals?: number;
  conversion_capacity?: {
    available_conversion_capacity?: string | number;
    status?: string;
  } | null;
};

type ConvertAssetType = "crypto" | "fiat";
type ConvertPreferences = { favorites: string[]; recentCodes: string[] };

const CONVERT_FAVORITES_KEY = "exaearn_convert_favorites";
const CONVERT_RECENT_KEY = "exaearn_convert_recent";
const CRYPTO_ASSET_NAMES: Record<string, string> = {
  BTC: "Bitcoin",
  ETH: "Ethereum",
  USDT: "Tether",
  USDC: "USD Coin",
  BNB: "BNB",
  TRX: "Tron",
  SOL: "Solana",
  XRP: "XRP",
  EXA: "ExaToken",
  TON: "Toncoin",
  MATIC: "Polygon",
};
const FIAT_CURRENCIES: Array<{ code: string; name: string; symbol: string }> = [
  { code: "NGN", name: "Nigerian Naira", symbol: "₦" },
  { code: "USD", name: "US Dollar", symbol: "$" },
  { code: "EUR", name: "Euro", symbol: "€" },
  { code: "GBP", name: "British Pound", symbol: "£" },
  { code: "CAD", name: "Canadian Dollar", symbol: "CA$" },
  { code: "AUD", name: "Australian Dollar", symbol: "A$" },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF" },
  { code: "JPY", name: "Japanese Yen", symbol: "¥" },
  { code: "CNY", name: "Chinese Yuan", symbol: "¥" },
  { code: "ZAR", name: "South African Rand", symbol: "R" },
  { code: "KES", name: "Kenyan Shilling", symbol: "KSh" },
  { code: "GHS", name: "Ghanaian Cedi", symbol: "GH₵" },
  { code: "UGX", name: "Ugandan Shilling", symbol: "USh" },
  { code: "TZS", name: "Tanzanian Shilling", symbol: "TSh" },
  { code: "RWF", name: "Rwandan Franc", symbol: "FRw" },
  { code: "AED", name: "UAE Dirham", symbol: "د.إ" },
  { code: "SAR", name: "Saudi Riyal", symbol: "SAR" },
  { code: "INR", name: "Indian Rupee", symbol: "₹" },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$" },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$" },
  { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$" },
  { code: "SEK", name: "Swedish Krona", symbol: "kr" },
  { code: "NOK", name: "Norwegian Krone", symbol: "kr" },
  { code: "DKK", name: "Danish Krone", symbol: "kr" },
  { code: "PLN", name: "Polish Zloty", symbol: "zł" },
  { code: "TRY", name: "Turkish Lira", symbol: "TRY" },
  { code: "BRL", name: "Brazilian Real", symbol: "R$" },
  { code: "MXN", name: "Mexican Peso", symbol: "MX$" },
];

function convertAssetType(asset: ConvertAsset | null | undefined): ConvertAssetType {
  return asset?.type === "fiat" ? "fiat" : "crypto";
}

function convertAssetName(asset: ConvertAsset | null | undefined): string {
  if (!asset) return "Select an asset";
  if (asset.name) return asset.name;
  return asset.type === "fiat"
    ? FIAT_CURRENCIES.find((item) => item.code === asset.code)?.name || asset.code
    : CRYPTO_ASSET_NAMES[asset.code] || asset.code;
}

function formatConvertAmount(value: string | number | undefined, maximumFractionDigits = 8): string {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "--";
  return amount.toLocaleString(undefined, {
    minimumFractionDigits: amount > 0 && amount < 1 ? Math.min(maximumFractionDigits, 2) : 0,
    maximumFractionDigits,
  });
}

function formatConvertFiat(code: string, value: string | number | undefined): string {
  const amount = Number(value);
  const currency = FIAT_CURRENCIES.find((item) => item.code === code);
  if (!Number.isFinite(amount)) return `${currency?.symbol || code}0.00`;
  return `${currency?.symbol || `${code} `}${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatConvertBalance(asset: ConvertAsset | null): string {
  if (!asset) return "--";
  return convertAssetType(asset) === "fiat"
    ? formatConvertFiat(asset.code, asset.available_balance)
    : `${formatConvertAmount(asset.available_balance)} ${asset.code}`;
}

function parseConvertCodes(raw: string | null, label: string, limit: number): string[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Saved Convert ${label} are invalid and could not be loaded.`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`Saved Convert ${label} have an unsupported format.`);
  }
  const codes: string[] = [];
  for (const item of parsed) {
    if (typeof item !== "string" || !item.trim()) {
      throw new Error(`Saved Convert ${label} have an unsupported format.`);
    }
    codes.push(item);
  }
  return [...new Set(codes)].slice(0, limit);
}

function convertLocalStorage(): Storage {
  const storage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
  if (!storage) throw new Error("Browser storage is unavailable; Convert preferences could not be saved.");
  return storage;
}

async function loadConvertPreferences(): Promise<ConvertPreferences> {
  let favorites: string | null;
  let recentCodes: string | null;
  if (Platform.OS === "web") {
    favorites = convertLocalStorage().getItem(CONVERT_FAVORITES_KEY);
    recentCodes = convertLocalStorage().getItem(CONVERT_RECENT_KEY);
  } else {
    if (!await SecureStore.isAvailableAsync()) throw new Error("Secure storage is unavailable; Convert preferences could not be loaded.");
    [favorites, recentCodes] = await Promise.all([
      SecureStore.getItemAsync(CONVERT_FAVORITES_KEY),
      SecureStore.getItemAsync(CONVERT_RECENT_KEY),
    ]);
  }
  return {
    favorites: parseConvertCodes(favorites, "favorites", 12),
    recentCodes: parseConvertCodes(recentCodes, "recent assets", 8),
  };
}

async function saveConvertPreferences(preferences: ConvertPreferences): Promise<void> {
  const favorites = JSON.stringify(preferences.favorites);
  const recentCodes = JSON.stringify(preferences.recentCodes);
  if (Platform.OS === "web") {
    const storage = convertLocalStorage();
    storage.setItem(CONVERT_FAVORITES_KEY, favorites);
    storage.setItem(CONVERT_RECENT_KEY, recentCodes);
    return;
  }
  if (!await SecureStore.isAvailableAsync()) throw new Error("Secure storage is unavailable; Convert preferences could not be saved.");
  await Promise.all([
    SecureStore.setItemAsync(CONVERT_FAVORITES_KEY, favorites),
    SecureStore.setItemAsync(CONVERT_RECENT_KEY, recentCodes),
  ]);
}

type ConvertQuote = {
  quote_id: string;
  receive_amount: string | number;
  rate: string | number;
  fee: string | number;
  route?: string;
  expires_in?: number;
};

type ConvertHistoryItem = {
  swap_id?: string;
  from_currency?: string;
  to_currency?: string;
  amount_sent?: string | number;
  amount_received?: string | number;
  status?: string;
  created_at?: string;
};

type FuturesMarket = {
  symbol: string;
  lastPrice: number;
  change24h: number;
  quoteVolume: number;
  minLeverage: number;
  maxLeverage: number;
  tradeable: boolean;
};

type FuturesAccountRow = {
  id: string;
  symbol: string;
  side: string;
  quantity: string;
  status: string;
  orderUuid?: string;
  type?: string;
  price?: string;
  filledQuantity?: string;
  leverage?: string;
  entryPrice?: string;
  markPrice?: string;
  liquidationPrice?: string;
  margin?: string;
  unrealizedPnl?: string;
  marginType?: string;
};

type FuturesValidation = {
  can_place?: boolean;
  errors?: string[];
  required_margin?: string | number;
  notional_value?: string | number;
  execution_price?: string | number;
};
type FuturesCandle = { time: number; open: number; high: number; low: number; close: number; volume: number };
type FuturesBook = { bids: Array<[string, string]>; asks: Array<[string, string]> };
type FuturesPublicTrade = { price: number; quantity: number; time: number; buyerIsMaker: boolean };
type FuturesOrderType = "market" | "limit" | "stop-market" | "stop-limit";
type FuturesChartType = "candles" | "line" | "area";
type FuturesAccountTab = "positions" | "openOrders" | "assets";

const DEFAULT_FUTURES_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "ADAUSDT"];
const FUTURES_TIMEFRAMES = ["1m", "3m", "5m", "15m", "30m", "1h", "4h", "1d"] as const;
const FUTURES_FAVORITES_KEY = "exaearn.futures.favorites.v1";

const formatAmount = (value: string | number | undefined, maximumFractionDigits = 8) => {
  const parsed = Number(value);
  return Number.isFinite(parsed)
    ? parsed.toLocaleString(undefined, { maximumFractionDigits })
    : "--";
};

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function responseRows(value: unknown): unknown[] {
  const outer = objectValue(value);
  if (!outer) return [];
  if (Array.isArray(outer.data)) return outer.data;
  const nested = objectValue(outer.data);
  return Array.isArray(nested?.data) ? nested.data : [];
}

function futuresFavoritesStorage(): Storage {
  const storage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
  if (!storage) throw new Error("Browser storage is unavailable; Futures favorites could not be saved.");
  return storage;
}

function parseFuturesFavorites(value: string | null): string[] {
  if (value === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Saved Futures favorites are invalid and could not be loaded.");
  }
  if (!Array.isArray(parsed) || parsed.some((symbol) => typeof symbol !== "string" || !/^[A-Z0-9]{2,24}USDT$/.test(symbol))) {
    throw new Error("Saved Futures favorites have an unsupported format.");
  }
  return [...new Set(parsed)];
}

async function fetchFuturesPublic(path: string): Promise<unknown> {
  const response = await fetch(`https://fapi.binance.com${path}`, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Public Futures data request failed (${response.status}).`);
  return response.json();
}

export function TradeConvertPanel() {
  const { request, user } = useAuth();
  const [assets, setAssets] = useState<ConvertAsset[]>([]);
  const [history, setHistory] = useState<ConvertHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [fromCode, setFromCode] = useState("");
  const [toCode, setToCode] = useState("");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState<ConvertQuote | null>(null);
  const [quotedRequestKey, setQuotedRequestKey] = useState("");
  const [quoteExpiresAt, setQuoteExpiresAt] = useState(0);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [loading, setLoading] = useState(true);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selector, setSelector] = useState<"from" | "to" | null>(null);
  const [selectorSearch, setSelectorSearch] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [submitResult, setSubmitResult] = useState<Record<string, unknown> | null>(null);
  const [refreshSequence, setRefreshSequence] = useState(0);
  const [quoteRefreshSequence, setQuoteRefreshSequence] = useState(0);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentCodes, setRecentCodes] = useState<string[]>([]);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [preferencesError, setPreferencesError] = useState("");
  const preferencesRef = useRef<ConvertPreferences>({ favorites: [], recentCodes: [] });
  const preferencesTouched = useRef(false);
  const executeLock = useRef(false);

  const fromAsset = useMemo(() => assets.find((item) => item.code === fromCode) ?? null, [assets, fromCode]);
  const toAsset = useMemo(() => assets.find((item) => item.code === toCode) ?? null, [assets, toCode]);
  const fromType = convertAssetType(fromAsset);
  const toType = convertAssetType(toAsset);
  const amountValue = Number(amount);
  const quoteRequestKey = JSON.stringify([fromCode, toCode, amountValue.toString()]);
  const activeQuote = quote && quotedRequestKey === quoteRequestKey ? quote : null;
  const availableBalance = Number(fromAsset?.available_balance ?? 0);
  const insufficientBalance = Number.isFinite(amountValue) && amountValue > availableBalance;
  const sameAsset = Boolean(fromCode && toCode && fromCode === toCode);
  const supportedFiat = useMemo(() => assets.filter((item) => item.type === "fiat"), [assets]);
  const selectorType = selector === "to" ? toType : fromType;
  const selectorAssets = useMemo(() => {
    const term = selectorSearch.trim().toLowerCase();
    return assets.filter((asset) => {
      if (convertAssetType(asset) !== selectorType) return false;
      return !term
        || asset.code.toLowerCase().includes(term)
        || convertAssetName(asset).toLowerCase().includes(term);
    });
  }, [assets, selectorSearch, selectorType]);
  const favoriteAssets = selectorAssets.filter((asset) => favorites.includes(asset.code));
  const recentAssets = selectorAssets.filter((asset) => recentCodes.includes(asset.code));
  const referenceFiat = useMemo(() => {
    const supportedCodes = new Set(supportedFiat.map((asset) => asset.code));
    return FIAT_CURRENCIES.filter((currency) => !supportedCodes.has(currency.code));
  }, [supportedFiat]);
  const receiveDisplay = activeQuote
    ? toType === "fiat" ? formatConvertFiat(toCode, activeQuote.receive_amount) : `${formatConvertAmount(activeQuote.receive_amount)} ${toCode}`
    : toType === "fiat" ? formatConvertFiat(toCode || "USD", 0) : `0 ${toCode || ""}`.trim();
  const feeDisplay = activeQuote
    ? fromType === "fiat" ? formatConvertFiat(fromCode, activeQuote.fee) : `${formatConvertAmount(activeQuote.fee)} ${fromCode}`
    : fromType === "fiat" ? formatConvertFiat(fromCode || "USD", 0) : `0 ${fromCode || ""}`.trim();
  const rateDisplay = activeQuote
    ? toType === "fiat" ? `1 ${fromCode} ≈ ${formatConvertFiat(toCode, activeQuote.rate)}` : `1 ${fromCode} ≈ ${formatConvertAmount(activeQuote.rate)} ${toCode}`
    : "--";
  const capacityDisplay = toType === "fiat" || !toAsset?.conversion_capacity
    ? "Internal settlement"
    : `${formatConvertAmount(toAsset.conversion_capacity.available_conversion_capacity)} ${toCode} capacity · ${String(toAsset.conversion_capacity.status || "available").replaceAll("_", " ").toLowerCase()}`;
  const disabledReason = !user
    ? "Sign in to use Convert."
    : loading
      ? "Loading supported assets..."
      : !fromAsset || !toAsset
        ? "Select supported source and destination assets."
        : sameAsset
          ? "Choose two different assets."
          : toAsset.convert_enabled === false
            ? "Conversion capacity is temporarily unavailable for the destination asset."
            : !amount.trim()
              ? "Enter an amount to continue."
              : !Number.isFinite(amountValue) || amountValue <= 0
                ? "Enter an amount greater than zero."
                : insufficientBalance
                  ? `Insufficient available ${fromCode} balance.`
                  : quoteLoading
                    ? "Fetching best rate..."
                    : error
                      ? error
                      : !activeQuote?.quote_id
                        ? "Quote unavailable right now."
                        : secondsRemaining <= 0
                          ? "Quote expired. Refresh the rate."
                          : "";
  const canRequestQuote = Boolean(
    user
    && !loading
    && fromAsset
    && toAsset
    && !sameAsset
    && Number.isFinite(amountValue)
    && amountValue > 0
    && fromAsset.convert_enabled !== false
    && toAsset.convert_enabled !== false
    && !insufficientBalance,
  );

  useEffect(() => {
    let active = true;
    void loadConvertPreferences()
      .then((preferences) => {
        if (!active || preferencesTouched.current) return;
        preferencesRef.current = preferences;
        setFavorites(preferences.favorites);
        setRecentCodes(preferences.recentCodes);
        setPreferencesError("");
      })
      .catch((loadError: unknown) => {
        if (active) setPreferencesError(loadError instanceof Error ? loadError.message : "Convert preferences could not be loaded.");
      })
      .finally(() => {
        if (active) setPreferencesLoaded(true);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      setAssets([]);
      setHistory([]);
      setHistoryLoading(false);
      setHistoryError("");
      setLoading(false);
      setError("Sign in to access Convert.");
      return () => { cancelled = true; };
    }

    setLoading(true);
    setError("");
    setHistoryLoading(true);
    setHistoryError("");
    void Promise.all([
      request<{ data?: { assets?: ConvertAsset[]; defaults?: { from_currency?: string; to_currency?: string } } }>("/api/swap/meta", { method: "GET" }),
      request<{ data?: Array<Record<string, unknown>> }>("/api/wallet/balances", { method: "GET" }),
    ]).then(([metaPayload, balancesPayload]) => {
      if (cancelled) return;
      const walletBalances = new Map<string, Record<string, unknown>>();
      (Array.isArray(balancesPayload.data) ? balancesPayload.data : []).forEach((item) => {
        walletBalances.set(String(item.currency ?? item.asset ?? "").toUpperCase(), item);
      });
      const nextAssets = (Array.isArray(metaPayload.data?.assets) ? metaPayload.data.assets : []).map((asset) => {
        const walletBalance = walletBalances.get(asset.code.toUpperCase());
        const walletAvailableBalance = walletBalance?.balance ?? walletBalance?.available_balance;
        return {
          ...asset,
          name: convertAssetName(asset),
          available_balance: typeof walletAvailableBalance === "string" || typeof walletAvailableBalance === "number"
            ? walletAvailableBalance
            : asset.available_balance ?? 0,
        };
      });
      setAssets(nextAssets);
      const availableCodes = nextAssets.map((item) => item.code);
      const preferredRecent = preferencesRef.current.recentCodes.filter((code) => availableCodes.includes(code));
      const defaultFrom = metaPayload.data?.defaults?.from_currency;
      const defaultTo = metaPayload.data?.defaults?.to_currency;
      const nextFrom = preferredRecent[0]
        || (defaultFrom && availableCodes.includes(defaultFrom) ? defaultFrom : "")
        || nextAssets[0]?.code
        || "";
      const nextTo = preferredRecent.find((code) => code !== nextFrom)
        || (defaultTo && defaultTo !== nextFrom && availableCodes.includes(defaultTo) ? defaultTo : "")
        || nextAssets.find((asset) => asset.code !== nextFrom)?.code
        || "";
      setFromCode((current) => current && availableCodes.includes(current) ? current : nextFrom);
      setToCode((current) => current && availableCodes.includes(current) && current !== nextFrom ? current : nextTo);
    }).catch((loadError: unknown) => {
      if (!cancelled) {
        setAssets([]);
        setFromCode("");
        setToCode("");
        setError(loadError instanceof Error ? loadError.message : "Unable to load Convert data.");
      }
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    void request<{ data?: { data?: ConvertHistoryItem[] } }>("/api/swap/history?per_page=10", { method: "GET" })
      .then((historyPayload) => {
        if (!cancelled) setHistory(Array.isArray(historyPayload.data?.data) ? historyPayload.data.data : []);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setHistory([]);
          setHistoryError(loadError instanceof Error ? loadError.message : "Unable to load conversion history.");
        }
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });

    return () => { cancelled = true; };
  }, [refreshSequence, request, user]);

  const persistPreferences = (next: ConvertPreferences) => {
    preferencesTouched.current = true;
    preferencesRef.current = next;
    setFavorites(next.favorites);
    setRecentCodes(next.recentCodes);
    void saveConvertPreferences(next)
      .then(() => setPreferencesError(""))
      .catch((saveError: unknown) => {
        setPreferencesError(saveError instanceof Error ? saveError.message : "Convert preferences could not be saved.");
      });
  };

  const toggleFavorite = (code: string) => {
    const nextFavorites = favorites.includes(code)
      ? favorites.filter((item) => item !== code)
      : [code, ...favorites].slice(0, 12);
    persistPreferences({ favorites: nextFavorites, recentCodes });
  };

  const selectAsset = (asset: ConvertAsset) => {
    if (selector === "from") {
      setFromCode(asset.code);
      if (asset.code === toCode) setToCode(assets.find((item) => item.code !== asset.code)?.code ?? "");
    } else if (selector === "to") {
      setToCode(asset.code);
      if (asset.code === fromCode) setFromCode(assets.find((item) => item.code !== asset.code)?.code ?? "");
    }
    const activePair = selector === "from" ? [asset.code, toCode] : [fromCode, asset.code];
    const nextRecentCodes = [...new Set([...activePair, ...recentCodes].filter(Boolean))].slice(0, 8);
    persistPreferences({ favorites, recentCodes: nextRecentCodes });
    setQuote(null);
    setError("");
    setSelector(null);
    setSelectorSearch("");
  };

  const handleTypeChange = (role: "from" | "to", type: ConvertAssetType) => {
    const currentAsset = role === "from" ? fromAsset : toAsset;
    if (convertAssetType(currentAsset) === type) return;
    const otherCode = role === "from" ? toCode : fromCode;
    const candidates = assets.filter((asset) => convertAssetType(asset) === type);
    const nextAsset = candidates.find((asset) => asset.code !== otherCode && asset.convert_enabled !== false)
      || candidates.find((asset) => asset.code !== otherCode);
    if (!nextAsset) {
      setQuote(null);
      setQuotedRequestKey("");
      setQuoteExpiresAt(0);
      setSecondsRemaining(0);
      setQuoteLoading(false);
      setError(candidates.length
        ? `Choose a different asset on the other side to select a distinct ${type} asset.`
        : `No supported ${type} assets are available for this conversion.`);
      return;
    }
    if (role === "from") setFromCode(nextAsset.code);
    else setToCode(nextAsset.code);
    setQuote(null);
    setQuotedRequestKey("");
    setQuoteExpiresAt(0);
    setSecondsRemaining(0);
    setError("");
  };

  const handleReverse = () => {
    if (!fromCode || !toCode || sameAsset) return;
    setFromCode(toCode);
    setToCode(fromCode);
    setQuote(null);
    setError("");
  };

  const setPercentage = (percentage: number) => {
    if (!fromAsset) return;
    const balance = Number(fromAsset.available_balance);
    if (!Number.isFinite(balance) || balance < 0) return;
    const maxDecimals = fromType === "fiat" ? 2 : 8;
    const decimals = Number(fromAsset.decimals ?? maxDecimals);
    const precision = Number.isFinite(decimals) ? Math.min(Math.max(0, Math.trunc(decimals)), maxDecimals) : maxDecimals;
    const factor = 10 ** Math.max(0, precision);
    setAmount(String(Math.floor((balance * percentage / 100) * factor + Number.EPSILON) / factor));
  };

  useEffect(() => {
    setQuote(null);
    setQuotedRequestKey("");
    setQuoteExpiresAt(0);
    setSecondsRemaining(0);
    if (!user || loading) {
      setQuoteLoading(false);
      return;
    }
    if (!amount.trim()) {
      setQuoteLoading(false);
      setError("");
      return;
    }
    if (!fromAsset || !toAsset) {
      setQuoteLoading(false);
      return;
    }
    setError("");
    if (fromCode === toCode) {
      setQuoteLoading(false);
      setError("Choose two different assets.");
      return;
    }
    if (!Number.isFinite(amountValue) || amountValue <= 0) {
      setQuoteLoading(false);
      setError("Enter a valid amount.");
      return;
    }
    if (fromAsset.convert_enabled === false || toAsset.convert_enabled === false) {
      setQuoteLoading(false);
      setError("Conversion is currently unavailable for this asset.");
      return;
    }
    if (amountValue > availableBalance) {
      setQuoteLoading(false);
      setError(`Insufficient available ${fromCode} balance.`);
      return;
    }

    let cancelled = false;
    setQuoteLoading(true);
    const timer = setTimeout(() => {
      void request<{ data?: ConvertQuote } | ConvertQuote>("/api/swap/quote", {
        method: "POST",
        body: JSON.stringify({ from_currency: fromCode, to_currency: toCode, amount: amountValue.toString() }),
      }).then((payload) => {
        if (cancelled) return;
        const nextQuote = ("data" in payload && payload.data ? payload.data : payload) as ConvertQuote;
        setQuote(nextQuote);
        setQuotedRequestKey(JSON.stringify([fromCode, toCode, amountValue.toString()]));
        setQuoteExpiresAt(Date.now() + Math.max(0, Number(nextQuote.expires_in) || 0) * 1000);
        setError("");
      }).catch((quoteError: unknown) => {
        if (!cancelled) setError(quoteError instanceof Error ? quoteError.message : "Unable to request a conversion quote.");
      }).finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });
    }, 100);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [amount, amountValue, availableBalance, fromAsset, fromCode, loading, quoteRefreshSequence, request, toAsset, toCode, user]);

  useEffect(() => {
    if (!quoteExpiresAt) return;
    const updateRemaining = () => setSecondsRemaining(Math.max(0, Math.ceil((quoteExpiresAt - Date.now()) / 1000)));
    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [quoteExpiresAt]);

  const executeConversion = async () => {
    if (!activeQuote?.quote_id || secondsRemaining <= 0 || executeLock.current) return;
    executeLock.current = true;
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const response = await request<Record<string, unknown>>("/api/swap/execute", {
        method: "POST",
        headers: { "X-Idempotency-Key": `mobile-convert-${activeQuote.quote_id}` },
        body: JSON.stringify({ quote_id: activeQuote.quote_id }),
      });
      setSubmitResult(objectValue(response.data) || response);
      setReviewOpen(false);
      setAmount("");
      setQuote(null);
      setNotice("Conversion submitted. Check your Convert history for settlement status.");
      setRefreshSequence((value) => value + 1);
    } catch (executeError) {
      setError(executeError instanceof Error ? executeError.message : "Conversion was not accepted.");
      setReviewOpen(false);
    } finally {
      executeLock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.panel}>
      <View style={styles.panelHeading}>
        <View>
          <Text style={styles.label}>Convert</Text>
          <Text style={styles.title}>Swap assets instantly</Text>
        </View>
        <AnimatedPressable onPress={() => setDetailsOpen(true)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Rate and fee details">
          <Ionicons name="options-outline" size={17} color="#cbd5e1" />
        </AnimatedPressable>
      </View>

      {loading ? <ActivityIndicator color="#d6b45f" style={styles.loader} /> : null}
      {!user ? <Text style={styles.infoMessage}>Sign in to request live conversion quotes.</Text> : null}
      {error ? <Text style={styles.errorMessage} accessibilityRole="alert">{error}</Text> : null}
      {notice ? <Text style={styles.successMessage} accessibilityLiveRegion="polite">{notice}</Text> : null}

      <View style={styles.assetCard}>
        <View style={styles.convertCardHeader}>
          <View style={styles.assetPanelHeading}>
            <Text style={styles.label}>From</Text>
            <Text style={styles.balance}>Available: {formatConvertBalance(fromAsset)}</Text>
          </View>
          <View style={styles.typeToggle}>
            {(["crypto", "fiat"] as const).map((type) => (
              <AnimatedPressable key={type} onPress={() => handleTypeChange("from", type)} disabled={loading || !assets.length} style={[styles.typeButton, fromType === type ? styles.typeButtonActive : null, loading || !assets.length ? styles.disabled : null]} accessibilityRole="button" accessibilityState={{ selected: fromType === type, disabled: loading || !assets.length }}>
                <Text style={[styles.typeButtonText, fromType === type ? styles.typeButtonTextActive : null]}>{type === "crypto" ? "Crypto" : "Fiat"}</Text>
              </AnimatedPressable>
            ))}
          </View>
        </View>
        <View style={styles.amountInputShell}>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" inputMode="decimal" placeholder="0.00" placeholderTextColor="#64748b" style={styles.amountInput} editable={Boolean(user && !loading)} accessibilityLabel="Amount to convert" />
          <AnimatedPressable onPress={() => setSelector("from")} style={styles.assetSelector} disabled={!assets.length} accessibilityRole="button" accessibilityLabel={`Select source asset, currently ${fromCode || "none"}`}>
            <View>
              <Text style={styles.assetCode}>{fromCode || "Select"}</Text>
              <Text style={styles.assetName}>{convertAssetName(fromAsset)}</Text>
            </View>
            <Ionicons name="chevron-down-outline" size={14} color="#9aa4b2" />
          </AnimatedPressable>
        </View>
        <View style={styles.balancePercentRow}>
          <Text style={styles.balance}>Available: {formatConvertBalance(fromAsset)}</Text>
          <View style={styles.percentageRow}>
            {[25, 50, 75, 100].map((percentage) => (
              <AnimatedPressable key={percentage} onPress={() => setPercentage(percentage)} disabled={!fromAsset} style={[styles.percentageButton, !fromAsset ? styles.disabled : null]} accessibilityRole="button" accessibilityLabel={`Use ${percentage} percent of balance`}>
                <Text style={styles.percentageText}>{percentage === 100 ? "MAX" : `${percentage}%`}</Text>
              </AnimatedPressable>
            ))}
          </View>
        </View>
      </View>

      <AnimatedPressable onPress={handleReverse} disabled={!fromCode || !toCode || sameAsset} style={[styles.switchButton, !fromCode || !toCode || sameAsset ? styles.disabled : null]} accessibilityRole="button" accessibilityLabel="Reverse conversion direction">
        <Ionicons name="swap-vertical-outline" size={18} color="#f0c96b" />
      </AnimatedPressable>

      <View style={styles.assetCard}>
        <View style={styles.convertCardHeader}>
          <View style={styles.assetPanelHeading}><Text style={styles.label}>To</Text><Text style={styles.balance}>Estimated receive</Text></View>
          <View style={styles.typeToggle}>
            {(["crypto", "fiat"] as const).map((type) => (
              <AnimatedPressable key={type} onPress={() => handleTypeChange("to", type)} disabled={loading || !assets.length} style={[styles.typeButton, toType === type ? styles.typeButtonActive : null, loading || !assets.length ? styles.disabled : null]} accessibilityRole="button" accessibilityState={{ selected: toType === type, disabled: loading || !assets.length }}>
                <Text style={[styles.typeButtonText, toType === type ? styles.typeButtonTextActive : null]}>{type === "crypto" ? "Crypto" : "Fiat"}</Text>
              </AnimatedPressable>
            ))}
          </View>
        </View>
        <View style={styles.amountInputShell}>
          <View style={styles.receiveCopy}>
            <Text style={styles.receiveAmount}>{receiveDisplay}</Text>
            <Text style={styles.assetName}>{convertAssetName(toAsset)}</Text>
          </View>
          <AnimatedPressable onPress={() => setSelector("to")} style={styles.assetSelector} disabled={!assets.length} accessibilityRole="button" accessibilityLabel={`Select destination asset, currently ${toCode || "none"}`}>
            <View>
              <Text style={styles.assetCode}>{toCode || "Select"}</Text>
              <Text style={styles.assetName}>{convertAssetName(toAsset)}</Text>
            </View>
            <Ionicons name="chevron-down-outline" size={14} color="#9aa4b2" />
          </AnimatedPressable>
        </View>
        {quoteLoading ? <Text style={styles.quoteDetail}>Fetching best rate…</Text> : activeQuote ? <Text style={styles.quoteDetail}>{rateDisplay} · Fee {feeDisplay}</Text> : <Text style={styles.quoteDetail}>A live quote appears when the amount is valid.</Text>}
        {activeQuote ? <Text style={styles.quoteDetail}>Route: {activeQuote.route || "Best available route"} · {secondsRemaining > 0 ? `Rate expires in ${secondsRemaining}s` : "Quote expired"}</Text> : null}
        {toAsset?.conversion_capacity && toType !== "fiat" ? <Text style={styles.quoteDetail}>{capacityDisplay}</Text> : null}
      </View>

      <View style={styles.convertSummary}>
        <ConvertSummaryLine label="Rate" value={rateDisplay} />
        <ConvertSummaryLine label="Fee" value={feeDisplay} />
        <ConvertSummaryLine label="Capacity" value={capacityDisplay} />
        <ConvertSummaryLine label="You receive" value={receiveDisplay} emphasis />
        <AnimatedPressable onPress={() => setDetailsOpen(true)} style={styles.detailsLink} accessibilityRole="button">
          <Text style={styles.detailsLinkText}>Rate & fee details ›</Text>
        </AnimatedPressable>
      </View>

      <AnimatedPressable disabled={!canRequestQuote || !activeQuote?.quote_id || secondsRemaining <= 0 || quoteLoading} onPress={() => setReviewOpen(true)} style={[styles.primaryButton, (!canRequestQuote || !activeQuote?.quote_id || secondsRemaining <= 0 || quoteLoading) ? styles.disabled : null]} accessibilityRole="button">
        <Text style={styles.primaryButtonText}>{quoteLoading ? "Fetching best rate…" : "Review Conversion"}</Text>
      </AnimatedPressable>
      {canRequestQuote && !quoteLoading && (!activeQuote || secondsRemaining <= 0)
        ? <AnimatedPressable onPress={() => setQuoteRefreshSequence((value) => value + 1)} style={styles.refreshQuoteButton} accessibilityRole="button"><Text style={styles.refreshQuoteText}>Refresh rate</Text></AnimatedPressable>
        : !error && disabledReason ? <Text style={styles.disabledReason}>{disabledReason}</Text> : null}

      <View style={styles.historyCard}>
        <View style={styles.convertSectionHeading}>
          <View><Text style={styles.label}>Recent</Text><Text style={styles.sectionTitle}>Recent conversions</Text></View>
          <Ionicons name="sparkles-outline" size={16} color="#f0c96b" />
        </View>
        {historyError ? <Text style={styles.errorMessage}>{historyError}</Text> : null}
        {history.length ? history.slice(0, 6).map((item, index) => (
          <View key={item.swap_id || `${item.created_at}-${index}`} style={styles.historyRow}>
            <View style={styles.historyCopy}>
              <Text style={styles.historyTitle}>{formatConvertAmount(item.amount_sent)} {item.from_currency} → {formatConvertAmount(item.amount_received)} {item.to_currency}</Text>
              <Text style={styles.historySubtext}>{item.created_at ? new Date(item.created_at).toLocaleString() : "Recent conversion"}</Text>
            </View>
            <Text style={styles.historyStatus}>{String(item.status || "--").toUpperCase()}</Text>
          </View>
        )) : <Text style={styles.quoteDetail}>{historyLoading ? "Loading history…" : historyError ? "Conversion history is unavailable." : "No recent conversions. Your latest convert activity will appear here."}</Text>}
      </View>

      <View style={styles.supportedCard}>
        <View style={styles.convertSectionHeading}>
          <View><Text style={styles.label}>Supported</Text><Text style={styles.sectionTitle}>Active convert assets</Text></View>
          <AnimatedPressable onPress={() => setRefreshSequence((value) => value + 1)} disabled={loading} style={styles.supportedRefresh} accessibilityRole="button" accessibilityLabel="Refresh supported assets">
            {loading ? <ActivityIndicator size="small" color="#f0c96b" /> : <Text style={styles.refreshQuoteText}>Refresh</Text>}
          </AnimatedPressable>
        </View>
        <View style={styles.supportedAssets}>
          {assets.slice(0, 12).map((asset) => <View key={asset.code} style={styles.supportedChip}><Text style={styles.supportedChipText}>{asset.code}</Text></View>)}
          {!assets.length && !loading ? <Text style={styles.quoteDetail}>No supported assets are currently available.</Text> : null}
        </View>
      </View>

      <Modal visible={Boolean(selector)} transparent animationType="slide" onRequestClose={() => { setSelector(null); setSelectorSearch(""); }}>
        <View style={styles.selectorBackdrop}>
          <View style={styles.selectorModalCard}>
            <View style={styles.modalHeading}>
              <View><Text style={styles.label}>Select</Text><Text style={styles.sectionTitle}>{selector === "from" ? "Select source asset" : "Select destination asset"}</Text></View>
              <AnimatedPressable onPress={() => { setSelector(null); setSelectorSearch(""); }} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close asset selector">
                <Ionicons name="close-outline" size={18} color="#cbd5e1" />
              </AnimatedPressable>
            </View>
            <View style={styles.selectorSearch}>
              <Ionicons name="search-outline" size={17} color="#7f8b9b" />
              <TextInput value={selectorSearch} onChangeText={setSelectorSearch} placeholder="Search asset or currency" placeholderTextColor="#718091" style={styles.selectorSearchInput} accessibilityLabel="Search asset or currency" />
              {selectorSearch ? <AnimatedPressable onPress={() => setSelectorSearch("")} style={styles.clearButton} accessibilityRole="button" accessibilityLabel="Clear asset search"><Ionicons name="close" size={15} color="#aeb9c6" /></AnimatedPressable> : null}
            </View>
            {preferencesError ? <Text style={styles.preferenceWarning} accessibilityRole="alert">{preferencesError}</Text> : null}
            <ScrollView style={styles.assetList} keyboardShouldPersistTaps="handled">
              {favoriteAssets.length ? <ConvertAssetSection title="Favorites">
                {favoriteAssets.map((asset) => <ConvertSelectorRow key={`favorite-${asset.code}`} asset={asset} favorite favoritesReady={preferencesLoaded} onSelect={selectAsset} onToggleFavorite={toggleFavorite} />)}
              </ConvertAssetSection> : null}
              {recentAssets.length ? <ConvertAssetSection title="Recently used">
                {recentAssets.map((asset) => <ConvertSelectorRow key={`recent-${asset.code}`} asset={asset} favorite={favorites.includes(asset.code)} favoritesReady={preferencesLoaded} onSelect={selectAsset} onToggleFavorite={toggleFavorite} />)}
              </ConvertAssetSection> : null}
              <ConvertAssetSection title="Available now">
                {selectorAssets.length ? selectorAssets.map((asset) => <ConvertSelectorRow key={`available-${asset.code}`} asset={asset} favorite={favorites.includes(asset.code)} favoritesReady={preferencesLoaded} onSelect={selectAsset} onToggleFavorite={toggleFavorite} />) : <Text style={styles.quoteDetail}>No supported assets match your search.</Text>}
              </ConvertAssetSection>
              {selectorType === "fiat" && referenceFiat.length ? <ConvertAssetSection title="Global currencies coming soon">
                {referenceFiat.map((currency) => <View key={currency.code} style={[styles.referenceCurrencyRow, styles.disabled]}>
                  <View style={styles.convertAssetBadge}><Text style={styles.convertAssetBadgeText}>{currency.code}</Text></View>
                  <View style={styles.referenceCurrencyCopy}><Text style={styles.assetCode}>{currency.code}</Text><Text style={styles.historySubtext}>{currency.name}</Text></View>
                  <Text style={styles.comingSoon}>Coming soon</Text>
                </View>)}
              </ConvertAssetSection> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={detailsOpen} transparent animationType="slide" onRequestClose={() => setDetailsOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeading}><Text style={styles.sectionTitle}>Rate & fee details</Text><AnimatedPressable onPress={() => setDetailsOpen(false)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close rate and fee details"><Ionicons name="close-outline" size={18} color="#cbd5e1" /></AnimatedPressable></View>
            <ConvertSummaryLine label="Indicative rate" value={rateDisplay} />
            <ConvertSummaryLine label="ExaEarn fee" value={feeDisplay} />
            <ConvertSummaryLine label="Route" value={activeQuote?.route || "Best available route"} />
            <ConvertSummaryLine label="Destination capacity" value={capacityDisplay} />
            <ConvertSummaryLine label="Quote validity" value={secondsRemaining > 0 ? `${secondsRemaining}s remaining` : "Awaiting fresh rate"} />
            <ConvertSummaryLine label="Settlement" value={toType === "fiat" ? `${toCode} wallet settlement` : `${toCode} wallet credit`} />
            <Text style={styles.convertDisclosure}>Convert is an internal ExaEarn ledger conversion. Blockchain network fees apply only when you withdraw assets externally.</Text>
          </View>
        </View>
      </Modal>

      <Modal visible={reviewOpen} transparent animationType="fade" onRequestClose={() => setReviewOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeading}><Text style={styles.sectionTitle}>Review conversion</Text><AnimatedPressable onPress={() => setReviewOpen(false)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close conversion review"><Ionicons name="close-outline" size={18} color="#cbd5e1" /></AnimatedPressable></View>
            <ConvertSummaryLine label="Convert" value={`${amount || "0"} ${fromCode}`.trim()} />
            <ConvertSummaryLine label="Receive" value={receiveDisplay} />
            <ConvertSummaryLine label="Rate" value={rateDisplay} />
            <ConvertSummaryLine label="Fees" value={feeDisplay} />
            <ConvertSummaryLine label="Network fee" value="0 for internal Convert" />
            <ConvertSummaryLine label="Destination" value={`${toCode} Funding wallet`} />
            <ConvertSummaryLine label="Quote" value={secondsRemaining > 0 ? `Rate locked for ${secondsRemaining}s` : "Refresh required"} />
            <Text style={styles.convertDisclosure}>The final conversion uses the backend-confirmed quote only, and expired quotes cannot execute.</Text>
            <View style={styles.reviewActions}>
              <AnimatedPressable onPress={() => setReviewOpen(false)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Cancel</Text></AnimatedPressable>
              <AnimatedPressable disabled={!canRequestQuote || !activeQuote?.quote_id || secondsRemaining <= 0 || submitting} onPress={() => void executeConversion()} style={[styles.primaryButton, styles.reviewPrimary, (!canRequestQuote || !activeQuote?.quote_id || secondsRemaining <= 0 || submitting) ? styles.disabled : null]} accessibilityRole="button">
                {submitting ? <ActivityIndicator color="#1d1707" /> : <Text style={styles.primaryButtonText}>Confirm</Text>}
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(submitResult)} transparent animationType="slide" onRequestClose={() => setSubmitResult(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeading}><Text style={styles.sectionTitle}>Conversion submitted</Text><AnimatedPressable onPress={() => setSubmitResult(null)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close conversion result"><Ionicons name="close-outline" size={18} color="#cbd5e1" /></AnimatedPressable></View>
            <ConvertSummaryLine label="Reference" value={String(submitResult?.swap_id || "--")} />
            <ConvertSummaryLine label="Status" value={String(submitResult?.status || "Submitted").toUpperCase()} />
            <ConvertSummaryLine label="From" value={`${submitResult?.amount_sent ?? "--"} ${submitResult?.from_currency ?? ""}`.trim()} />
            <ConvertSummaryLine label="To" value={`${submitResult?.amount_received ?? "--"} ${submitResult?.to_currency ?? ""}`.trim()} />
            <Text style={styles.convertDisclosure}>The conversion was submitted to the existing ExaEarn swap engine. Check Convert history for its latest settlement status.</Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function ConvertAssetSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.convertAssetSection}>
      <Text style={styles.convertSectionTitle}>{title}</Text>
      <View style={styles.convertAssetSectionRows}>{children}</View>
    </View>
  );
}

function ConvertSelectorRow({
  asset,
  favorite,
  favoritesReady,
  onSelect,
  onToggleFavorite,
}: {
  asset: ConvertAsset;
  favorite: boolean;
  favoritesReady: boolean;
  onSelect: (asset: ConvertAsset) => void;
  onToggleFavorite: (code: string) => void;
}) {
  return (
    <View style={styles.convertSelectorRow}>
      <AnimatedPressable
        onPress={() => onSelect(asset)}
        disabled={asset.convert_enabled === false}
        style={[styles.convertSelectorMain, asset.convert_enabled === false ? styles.disabled : null]}
        accessibilityRole="button"
        accessibilityLabel={`${asset.code}, ${convertAssetName(asset)}, available ${formatConvertBalance(asset)}${asset.convert_enabled === false ? ", conversion unavailable" : ""}`}
      >
        <View style={styles.convertAssetBadge}><Text style={styles.convertAssetBadgeText}>{asset.code.slice(0, 3)}</Text></View>
        <View style={styles.referenceCurrencyCopy}>
          <Text style={styles.assetCode}>{asset.code}</Text>
          <Text style={styles.historySubtext}>{convertAssetName(asset)}{asset.convert_enabled === false ? " · unavailable" : ""}</Text>
        </View>
        <Text style={styles.selectorBalance}>{formatConvertBalance(asset)}</Text>
      </AnimatedPressable>
      <AnimatedPressable
        onPress={() => onToggleFavorite(asset.code)}
        disabled={!favoritesReady}
        style={[styles.favoriteButton, !favoritesReady ? styles.disabled : null]}
        accessibilityRole="button"
        accessibilityLabel={`${favorite ? "Remove" : "Add"} ${asset.code} ${favorite ? "from" : "to"} favorites`}
        accessibilityState={{ selected: favorite }}
      >
        <Ionicons name={favorite ? "star" : "star-outline"} size={17} color={favorite ? "#f0c96b" : "#7f8b9b"} />
      </AnimatedPressable>
    </View>
  );
}

function ConvertSummaryLine({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <View style={styles.convertSummaryRow}>
      <Text style={styles.convertSummaryLabel}>{label}</Text>
      <Text style={[styles.convertSummaryValue, emphasis ? styles.convertSummaryEmphasis : null]}>{value}</Text>
    </View>
  );
}

type MarginAssetRow = { asset?: string; amount?: string | number; adjusted_collateral?: string | number };
type MarginAccountRow = {
  account_uuid: string;
  mode: string;
  market_symbol?: string | null;
  health?: {
    status?: string;
    equity?: string | number;
    health_factor?: string | number;
    gross_asset_value?: string | number;
    gross_liability_value?: string | number;
    assets?: MarginAssetRow[];
  };
};
type MarginLoanRow = {
  loan_uuid: string;
  asset?: string;
  principal?: string | number;
  accrued_interest?: string | number;
  status?: string;
};
type MarginOrderRow = {
  margin_order_uuid: string;
  pair?: string;
  side?: string;
  amount?: string | number;
  borrow_mode?: string;
  status?: string;
  spot_order?: { status?: string };
};
type MarginPoolRow = { asset?: string; available_liquidity?: string | number; borrowed_liquidity?: string | number };
type MarginOverview = {
  accounts?: MarginAccountRow[];
  loans?: MarginLoanRow[];
  orders?: MarginOrderRow[];
  pools?: MarginPoolRow[];
};

export function TradeMarginManagementPanel({
  selectedAccountUuid,
  onSelectAccount,
  onRefresh,
}: {
  selectedAccountUuid: string;
  onSelectAccount: (accountUuid: string) => void;
  onRefresh: () => void;
}) {
  const { request, user } = useAuth();
  const [overview, setOverview] = useState<MarginOverview | null>(null);
  const [accountMode, setAccountMode] = useState<"CROSS" | "ISOLATED">("CROSS");
  const [isolatedPair, setIsolatedPair] = useState("BTC/USDT");
  const [transferDirection, setTransferDirection] = useState<"IN" | "OUT">("IN");
  const [transferAsset, setTransferAsset] = useState("USDT");
  const [transferAmount, setTransferAmount] = useState("");
  const [borrowAsset, setBorrowAsset] = useState("USDT");
  const [borrowAmount, setBorrowAmount] = useState("");
  const [repayLoanUuid, setRepayLoanUuid] = useState("");
  const [repayAmount, setRepayAmount] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshSequence, setRefreshSequence] = useState(0);
  const actionKeys = useRef(new Map<string, string>());

  const accounts = overview?.accounts ?? [];
  const loans = overview?.loans ?? [];
  const orders = overview?.orders ?? [];
  const pools = overview?.pools ?? [];
  const selectedAccount = accounts.find((item) => item.account_uuid === selectedAccountUuid) ?? accounts[0];
  const activeLoan = loans.find((item) => item.loan_uuid === repayLoanUuid) ?? loans[0];

  useEffect(() => {
    let active = true;
    if (!user) {
      setOverview(null);
      setLoading(false);
      setError("Sign in to manage Margin accounts.");
      return () => { active = false; };
    }

    const load = async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const payload = await request<MarginOverview>("/api/margin/overview", { method: "GET" });
        if (!active) return;
        setOverview(payload);
        const rows = Array.isArray(payload.accounts) ? payload.accounts : [];
        if (!rows.some((item) => item.account_uuid === selectedAccountUuid)) {
          onSelectAccount(rows[0]?.account_uuid ?? "");
        }
        if (!rows.length) setError("No Margin account is available. Create one to continue.");
        else setError("");
        const nextLoans = Array.isArray(payload.loans) ? payload.loans : [];
        if (!nextLoans.some((item) => item.loan_uuid === repayLoanUuid)) {
          setRepayLoanUuid(nextLoans[0]?.loan_uuid ?? "");
        }
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Unable to load Margin account.");
      } finally {
        if (active && !silent) setLoading(false);
      }
    };

    void load();
    const timer = setInterval(() => { void load(true); }, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [onSelectAccount, refreshSequence, repayLoanUuid, request, selectedAccountUuid, user]);

  const performAction = async (label: string, fingerprint: string, action: (idempotencyKey: string) => Promise<void>) => {
    if (busy) return;
    let idempotencyKey = actionKeys.current.get(fingerprint);
    if (!idempotencyKey) {
      idempotencyKey = `mobile-margin-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      actionKeys.current.set(fingerprint, idempotencyKey);
      if (actionKeys.current.size > 8) {
        const oldestKey = actionKeys.current.keys().next().value;
        if (oldestKey) actionKeys.current.delete(oldestKey);
      }
    }
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await action(idempotencyKey);
      actionKeys.current.delete(fingerprint);
      setNotice(`${label} completed.`);
      setRefreshSequence((value) => value + 1);
      onRefresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : `${label} failed.`);
    } finally {
      setBusy("");
    }
  };

  const createAccount = () => performAction("Account setup", JSON.stringify(["account", accountMode, isolatedPair]), async () => {
    const payload = await request<unknown>("/api/margin/accounts", {
      method: "POST",
      body: JSON.stringify({ mode: accountMode, market_symbol: isolatedPair }),
    });
    const outer = objectValue(payload);
    const account = objectValue(outer?.data) ?? outer;
    const accountUuid = String(account?.account_uuid ?? "");
    if (!accountUuid) throw new Error("Margin account setup returned no account identifier.");
    onSelectAccount(accountUuid);
  });

  const transferFunds = () => performAction("Transfer", JSON.stringify(["transfer", selectedAccount?.account_uuid, transferDirection, transferAsset, transferAmount]), async (idempotencyKey) => {
    if (!selectedAccount) throw new Error("Select a Margin account before transferring collateral.");
    await request("/api/margin/transfer", {
      method: "POST",
      body: JSON.stringify({
        account_uuid: selectedAccount.account_uuid,
        direction: transferDirection,
        asset: transferAsset,
        amount: transferAmount,
        source_account: "funding",
        destination_account: "funding",
        idempotency_key: idempotencyKey,
      }),
    });
  });

  const borrowFunds = () => performAction("Borrow", JSON.stringify(["borrow", selectedAccount?.account_uuid, borrowAsset, borrowAmount]), async (idempotencyKey) => {
    if (!selectedAccount) throw new Error("Select a Margin account before borrowing.");
    await request("/api/margin/borrow", {
      method: "POST",
      body: JSON.stringify({
        account_uuid: selectedAccount.account_uuid,
        asset: borrowAsset,
        amount: borrowAmount,
        idempotency_key: idempotencyKey,
      }),
    });
  });

  const repayFunds = () => performAction("Repay", JSON.stringify(["repay", activeLoan?.loan_uuid, repayAmount]), async (idempotencyKey) => {
    if (!activeLoan) throw new Error("Select an active loan before repaying.");
    await request(`/api/margin/loans/${encodeURIComponent(activeLoan.loan_uuid)}/repay`, {
      method: "POST",
      body: JSON.stringify({ amount: repayAmount, idempotency_key: idempotencyKey }),
    });
  });

  const cancelOrder = (orderUuid: string) => performAction("Cancel order", `cancel:${orderUuid}`, async () => {
    await request(`/api/margin/orders/${encodeURIComponent(orderUuid)}/cancel`, { method: "POST" });
  });

  return (
    <View style={styles.marginManagementPanel}>
      <View style={styles.panelHeading}>
        <View><Text style={styles.title}>Margin Account</Text><Text style={styles.subtitle}>Manage collateral, loans, health and open orders.</Text></View>
        <AnimatedPressable onPress={() => setRefreshSequence((value) => value + 1)} style={styles.iconButton} accessibilityLabel="Refresh Margin account"><Ionicons name="refresh-outline" size={17} color="#cbd5e1" /></AnimatedPressable>
      </View>
      {loading ? <ActivityIndicator color="#d6b45f" style={styles.loader} /> : null}
      {error ? <Text style={styles.errorMessage}>{error}</Text> : null}
      {notice ? <Text style={styles.successMessage}>{notice}</Text> : null}

      <View style={styles.controlRow}>
        {accounts.map((account) => <AnimatedPressable key={account.account_uuid} onPress={() => onSelectAccount(account.account_uuid)} style={[styles.smallChip, selectedAccount?.account_uuid === account.account_uuid ? styles.smallChipActive : null]}><Text style={styles.smallChipText}>{account.mode === "CROSS" ? "Cross" : account.market_symbol || "Isolated"}</Text></AnimatedPressable>)}
      </View>
      {selectedAccount?.health ? <View style={styles.marginMetricGrid}>
        <MarginMetric label="Equity" value={formatAmount(selectedAccount.health.equity)} />
        <MarginMetric label="Health" value={formatAmount(selectedAccount.health.health_factor)} />
        <MarginMetric label="Assets" value={formatAmount(selectedAccount.health.gross_asset_value)} />
        <MarginMetric label="Debt" value={formatAmount(selectedAccount.health.gross_liability_value)} />
        <Text style={styles.quoteDetail}>Risk status: {selectedAccount.health.status || "UNKNOWN"} · calculated by ExaEarn.</Text>
      </View> : null}

      <View style={styles.marginActionCard}>
        <Text style={styles.sectionTitle}>Account Setup</Text>
        <View style={styles.controlRow}>
          {(["CROSS", "ISOLATED"] as const).map((mode) => <AnimatedPressable key={mode} onPress={() => setAccountMode(mode)} style={[styles.smallChip, accountMode === mode ? styles.smallChipActive : null]}><Text style={styles.smallChipText}>{mode === "CROSS" ? "Cross" : "Isolated"}</Text></AnimatedPressable>)}
        </View>
        {accountMode === "ISOLATED" ? <TextInput value={isolatedPair} onChangeText={setIsolatedPair} autoCapitalize="characters" placeholder="BTC/USDT" placeholderTextColor="#64748b" style={styles.tradeInput} /> : null}
        <AnimatedPressable disabled={!user || Boolean(busy)} onPress={() => void createAccount()} style={[styles.secondaryButton, (!user || Boolean(busy)) ? styles.disabled : null]}><Text style={styles.secondaryButtonText}>{busy === "Account setup" ? "Working..." : "Create / Select Account"}</Text></AnimatedPressable>
      </View>

      <View style={styles.marginActionCard}>
        <Text style={styles.sectionTitle}>Transfer Collateral</Text>
        <View style={styles.controlRow}>{(["IN", "OUT"] as const).map((direction) => <AnimatedPressable key={direction} onPress={() => setTransferDirection(direction)} style={[styles.smallChip, transferDirection === direction ? styles.smallChipActive : null]}><Text style={styles.smallChipText}>{direction === "IN" ? "Funding to Margin" : "Margin to Funding"}</Text></AnimatedPressable>)}</View>
        <TextInput value={transferAsset} onChangeText={(value) => setTransferAsset(value.toUpperCase())} placeholder="Asset" placeholderTextColor="#64748b" autoCapitalize="characters" style={styles.tradeInput} />
        <TextInput value={transferAmount} onChangeText={setTransferAmount} keyboardType="decimal-pad" placeholder="Amount" placeholderTextColor="#64748b" style={styles.tradeInput} />
        <AnimatedPressable disabled={!selectedAccount || Number(transferAmount) <= 0 || Boolean(busy)} onPress={() => void transferFunds()} style={[styles.primaryButton, (!selectedAccount || Number(transferAmount) <= 0 || Boolean(busy)) ? styles.disabled : null]}><Text style={styles.primaryButtonText}>{busy === "Transfer" ? "Checking risk..." : "Transfer"}</Text></AnimatedPressable>
      </View>

      <View style={styles.marginActionCard}>
        <Text style={styles.sectionTitle}>Borrow</Text>
        <TextInput value={borrowAsset} onChangeText={(value) => setBorrowAsset(value.toUpperCase())} placeholder="Asset" placeholderTextColor="#64748b" autoCapitalize="characters" style={styles.tradeInput} />
        <TextInput value={borrowAmount} onChangeText={setBorrowAmount} keyboardType="decimal-pad" placeholder="Amount" placeholderTextColor="#64748b" style={styles.tradeInput} />
        <AnimatedPressable disabled={!selectedAccount || Number(borrowAmount) <= 0 || Boolean(busy)} onPress={() => void borrowFunds()} style={[styles.primaryButton, (!selectedAccount || Number(borrowAmount) <= 0 || Boolean(busy)) ? styles.disabled : null]}><Text style={styles.primaryButtonText}>{busy === "Borrow" ? "Borrowing..." : "Borrow Asset"}</Text></AnimatedPressable>
      </View>

      <View style={styles.marginActionCard}>
        <Text style={styles.sectionTitle}>Repay Loan</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.contractRow}>
          {loans.map((loan) => <AnimatedPressable key={loan.loan_uuid} onPress={() => setRepayLoanUuid(loan.loan_uuid)} style={[styles.smallChip, activeLoan?.loan_uuid === loan.loan_uuid ? styles.smallChipActive : null]}><Text style={styles.smallChipText}>{loan.asset} · {loan.status}</Text></AnimatedPressable>)}
        </ScrollView>
        <TextInput value={repayAmount} onChangeText={setRepayAmount} keyboardType="decimal-pad" placeholder="Repayment amount" placeholderTextColor="#64748b" style={styles.tradeInput} />
        <AnimatedPressable disabled={!activeLoan || Number(repayAmount) <= 0 || Boolean(busy)} onPress={() => void repayFunds()} style={[styles.primaryButton, (!activeLoan || Number(repayAmount) <= 0 || Boolean(busy)) ? styles.disabled : null]}><Text style={styles.primaryButtonText}>{busy === "Repay" ? "Repaying..." : "Repay Loan"}</Text></AnimatedPressable>
      </View>

      <View style={styles.historyCard}>
        <Text style={styles.sectionTitle}>Margin Assets</Text>
        {(selectedAccount?.health?.assets ?? []).length ? selectedAccount?.health?.assets?.map((asset, index) => <View key={`${asset.asset}-${index}`} style={styles.historyRow}><Text style={styles.historyTitle}>{asset.asset || "Asset"} · {formatAmount(asset.amount)}</Text><Text style={styles.historySubtext}>Collateral {formatAmount(asset.adjusted_collateral)}</Text></View>) : <Text style={styles.quoteDetail}>No margin assets reported.</Text>}
      </View>
      <View style={styles.historyCard}>
        <Text style={styles.sectionTitle}>Loans</Text>
        {loans.length ? loans.map((loan) => <View key={loan.loan_uuid} style={styles.historyRow}><Text style={styles.historyTitle}>{loan.asset} · Principal {formatAmount(loan.principal)}</Text><Text style={styles.historyStatus}>{loan.status || "Unknown"}</Text></View>) : <Text style={styles.quoteDetail}>No active loans.</Text>}
      </View>
      <View style={styles.historyCard}>
        <Text style={styles.sectionTitle}>Margin Orders</Text>
        {orders.length ? orders.map((order) => {
          const status = order.spot_order?.status || order.status || "unknown";
          const canCancel = ["open", "accepted", "partially_filled", "SUBMITTED"].includes(status);
          return <View key={order.margin_order_uuid} style={styles.historyRow}>
            <View><Text style={styles.historyTitle}>{order.pair} · {(order.side || "").toUpperCase()} · {order.amount}</Text><Text style={styles.historySubtext}>{order.borrow_mode} · {status}</Text></View>
            {canCancel ? <AnimatedPressable disabled={Boolean(busy)} onPress={() => void cancelOrder(order.margin_order_uuid)} style={styles.cancelOrderButton}><Text style={styles.cancelOrderText}>Cancel</Text></AnimatedPressable> : null}
          </View>;
        }) : <Text style={styles.quoteDetail}>No Margin orders yet.</Text>}
      </View>
      <View style={styles.historyCard}>
        <Text style={styles.sectionTitle}>Lending Pools</Text>
        {pools.length ? pools.map((pool, index) => <View key={`${pool.asset}-${index}`} style={styles.historyRow}><Text style={styles.historyTitle}>{pool.asset || "Asset"}</Text><Text style={styles.historySubtext}>Available {formatAmount(pool.available_liquidity)} · Borrowed {formatAmount(pool.borrowed_liquidity)}</Text></View>) : <Text style={styles.quoteDetail}>No funded lending pools.</Text>}
      </View>
    </View>
  );
}

function MarginMetric({ label, value }: { label: string; value: string }) {
  return <View style={styles.marginMetric}><Text style={styles.balance}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>;
}

function FuturesChart({ candles, chartType }: { candles: FuturesCandle[]; chartType: FuturesChartType }) {
  const [width, setWidth] = useState(360);
  const rows = candles.slice(-60);
  if (!rows.length) return <Text style={styles.quoteDetail}>No Futures candles are available.</Text>;

  const height = 190;
  const left = 5;
  const right = Math.max(left + 120, width - 48);
  const top = 8;
  const priceBottom = 135;
  const volumeBottom = height - 8;
  const volumeTop = priceBottom + 12;
  const low = Math.min(...rows.map((row) => row.low));
  const high = Math.max(...rows.map((row) => row.high));
  const range = high - low || Math.max(Math.abs(high) * 0.01, 0.000001);
  const xAt = (index: number) => left + (rows.length <= 1 ? 0 : index * ((right - left) / (rows.length - 1)));
  const yAt = (price: number) => priceBottom - ((price - low) / range) * (priceBottom - top);
  const maxVolume = Math.max(1, ...rows.map((row) => row.volume));
  const candleWidth = Math.max(2, Math.min(7, ((right - left) / rows.length) * 0.62));
  const linePath = rows.map((row, index) => `${index === 0 ? "M" : "L"} ${xAt(index)} ${yAt(row.close)}`).join(" ");
  const areaPath = `M ${xAt(0)} ${priceBottom} ${rows.map((row, index) => `L ${xAt(index)} ${yAt(row.close)}`).join(" ")} L ${xAt(rows.length - 1)} ${priceBottom} Z`;

  return (
    <View style={styles.futuresChart} onLayout={(event) => {
      const nextWidth = Math.floor(event.nativeEvent.layout.width);
      if (nextWidth > 100 && nextWidth !== width) setWidth(nextWidth);
    }}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        {[0, 1, 2, 3].map((index) => <Line key={`grid-${index}`} x1={left} x2={right} y1={top + index * ((priceBottom - top) / 3)} y2={top + index * ((priceBottom - top) / 3)} stroke="rgba(148,163,184,0.12)" strokeWidth={1} />)}
        {chartType === "area" ? <Path d={areaPath} fill="rgba(245,158,11,0.12)" stroke="#f59e0b" strokeWidth={2} /> : null}
        {chartType === "line" ? <Path d={linePath} fill="none" stroke="#f59e0b" strokeWidth={2} /> : null}
        {chartType === "candles" ? rows.map((row, index) => {
          const x = xAt(index);
          const openY = yAt(row.open);
          const closeY = yAt(row.close);
          const color = row.close >= row.open ? "#16a34a" : "#ef4444";
          return <Fragment key={`candle-${index}`}>
            <Line x1={x} x2={x} y1={yAt(row.high)} y2={yAt(row.low)} stroke={color} strokeWidth={1} />
            <Rect x={x - candleWidth / 2} y={Math.min(openY, closeY)} width={candleWidth} height={Math.max(1.5, Math.abs(closeY - openY))} fill={color} />
          </Fragment>;
        }) : null}
        {rows.map((row, index) => {
          const volumeHeight = (Math.max(0, row.volume) / maxVolume) * (volumeBottom - volumeTop);
          const volumeWidth = Math.max(2, ((right - left) / rows.length) * 0.6);
          return <Rect key={`volume-${index}`} x={xAt(index) - volumeWidth / 2} y={volumeBottom - volumeHeight} width={volumeWidth} height={volumeHeight} fill={row.close >= row.open ? "rgba(22,163,74,0.35)" : "rgba(239,68,68,0.35)"} />;
        })}
      </Svg>
      <Text style={styles.quoteDetail}>High {formatAmount(high, 5)} · Low {formatAmount(low, 5)}</Text>
    </View>
  );
}

export function TradeFuturesPanel({ onBack }: { onBack?: () => void }) {
  const { request, user } = useAuth();
  const [markets, setMarkets] = useState<FuturesMarket[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState("BTCUSDT");
  const [positions, setPositions] = useState<FuturesAccountRow[]>([]);
  const [orders, setOrders] = useState<FuturesAccountRow[]>([]);
  const [availableMargin, setAvailableMargin] = useState<number | null>(null);
  const [side, setSide] = useState<"long" | "short">("long");
  const [orderType, setOrderType] = useState<FuturesOrderType>("market");
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [stopPrice, setStopPrice] = useState("");
  const [leverageInput, setLeverageInput] = useState("5");
  const [marginMode, setMarginMode] = useState<"cross" | "isolated">("cross");
  const [reduceOnly, setReduceOnly] = useState(false);
  const [chartType, setChartType] = useState<FuturesChartType>("candles");
  const [viewMode, setViewMode] = useState<"chart" | "trade">("trade");
  const [accountTab, setAccountTab] = useState<FuturesAccountTab>("positions");
  const [marketSelectorVisible, setMarketSelectorVisible] = useState(false);
  const [marketSearch, setMarketSearch] = useState("");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoritesLoaded, setFavoritesLoaded] = useState(false);
  const [favoritesCanSave, setFavoritesCanSave] = useState(false);
  const [preferencesError, setPreferencesError] = useState("");
  const [validation, setValidation] = useState<FuturesValidation | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [refreshSequence, setRefreshSequence] = useState(0);
  const [timeframe, setTimeframe] = useState("15m");
  const [publicLastPrice, setPublicLastPrice] = useState(0);
  const [markPrice, setMarkPrice] = useState(0);
  const [indexPrice, setIndexPrice] = useState(0);
  const [fundingRate, setFundingRate] = useState(0);
  const [nextFundingTime, setNextFundingTime] = useState(0);
  const [futuresCandles, setFuturesCandles] = useState<FuturesCandle[]>([]);
  const [futuresBook, setFuturesBook] = useState<FuturesBook>({ bids: [], asks: [] });
  const [futuresTrades, setFuturesTrades] = useState<FuturesPublicTrade[]>([]);
  const [publicDataLoading, setPublicDataLoading] = useState(true);
  const [publicDataError, setPublicDataError] = useState("");
  const [error, setError] = useState("");
  const [accountError, setAccountError] = useState("");
  const [notice, setNotice] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [selectedPercentage, setSelectedPercentage] = useState(0);
  const submitLock = useRef(false);
  const pendingOrderId = useRef<{ fingerprint: string; value: string } | null>(null);

  const selectedMarket = markets.find((item) => item.symbol === selectedSymbol) ?? null;
  const activePrice = publicLastPrice || selectedMarket?.lastPrice || 0;
  const parsedQuantity = Number(quantity);
  const parsedPrice = orderType === "market" ? activePrice : Number(price);
  const parsedStopPrice = Number(stopPrice);
  const leverage = Number(leverageInput);
  const validLeverage = Number.isInteger(leverage) && Boolean(selectedMarket)
    && leverage >= (selectedMarket?.minLeverage ?? 1)
    && leverage <= (selectedMarket?.maxLeverage ?? 1);
  const needsStopPrice = orderType === "stop-market" || orderType === "stop-limit";
  const needsLimitPrice = orderType === "limit" || orderType === "stop-limit";
  const validationErrors = validation?.errors ?? [];
  const estimatedNotional = Number.isFinite(parsedQuantity * parsedPrice) ? parsedQuantity * parsedPrice : 0;
  const estimatedMargin = leverage > 0 ? estimatedNotional / leverage : 0;
  const filteredMarkets = useMemo(() => {
    const query = marketSearch.trim().toUpperCase();
    return [...markets]
      .filter((market) => !query || market.symbol.includes(query))
      .sort((left, right) => Number(favorites.includes(right.symbol)) - Number(favorites.includes(left.symbol)));
  }, [favorites, marketSearch, markets]);
  const canReview = Boolean(
    user
    && selectedMarket?.tradeable
    && publicLastPrice > 0
    && !publicDataLoading
    && !publicDataError
    && validation?.can_place === true
    && Number.isFinite(parsedQuantity)
    && parsedQuantity > 0
    && Number.isFinite(parsedPrice)
    && parsedPrice > 0
    && (!needsStopPrice || (Number.isFinite(parsedStopPrice) && parsedStopPrice > 0))
    && validLeverage
    && !submitting,
  );

  useEffect(() => {
    let active = true;
    const loadFavorites = async () => {
      try {
        let stored: string | null;
        if (Platform.OS === "web") {
          stored = futuresFavoritesStorage().getItem(FUTURES_FAVORITES_KEY);
        } else {
          if (!await SecureStore.isAvailableAsync()) throw new Error("Secure storage is unavailable; Futures favorites could not be loaded.");
          stored = await SecureStore.getItemAsync(FUTURES_FAVORITES_KEY);
        }
        if (active) {
          setFavorites(parseFuturesFavorites(stored));
          setFavoritesCanSave(true);
          setPreferencesError("");
        }
      } catch (loadError) {
        if (active) setPreferencesError(loadError instanceof Error ? loadError.message : "Unable to load Futures favorites.");
      } finally {
        if (active) setFavoritesLoaded(true);
      }
    };
    void loadFavorites();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!favoritesLoaded || !favoritesCanSave) return;
    const saveFavorites = async () => {
      try {
        const serialized = JSON.stringify([...new Set(favorites)]);
        if (Platform.OS === "web") {
          futuresFavoritesStorage().setItem(FUTURES_FAVORITES_KEY, serialized);
        } else {
          if (!await SecureStore.isAvailableAsync()) throw new Error("Secure storage is unavailable; Futures favorites could not be saved.");
          await SecureStore.setItemAsync(FUTURES_FAVORITES_KEY, serialized);
        }
        setPreferencesError("");
      } catch (saveError) {
        setPreferencesError(saveError instanceof Error ? saveError.message : "Unable to save Futures favorites.");
      }
    };
    void saveFavorites();
  }, [favorites, favoritesCanSave, favoritesLoaded]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const [marketResult, tickerResult] = await Promise.allSettled([
        request<{ data?: unknown }>("/api/futures/markets", { method: "GET" }),
        fetchFuturesPublic("/fapi/v1/ticker/24hr"),
      ]);
      if (cancelled) return;

      const publicTickers = new Map<string, Record<string, unknown>>();
      if (tickerResult.status === "fulfilled" && Array.isArray(tickerResult.value)) {
        tickerResult.value.forEach((raw) => {
          const item = objectValue(raw);
          const symbol = String(item?.symbol ?? "").toUpperCase();
          if (symbol && item) publicTickers.set(symbol, item);
        });
      }
      if (marketResult.status === "fulfilled") {
        const rows = responseRows(marketResult.value);
        const nextMarkets = rows.flatMap((raw): FuturesMarket[] => {
          const item = objectValue(raw);
          const symbol = String(item?.symbol ?? "").toUpperCase();
          const status = String(item?.status ?? "").toLowerCase();
          if (!symbol || status === "inactive" || status === "disabled") return [];
          const ticker = publicTickers.get(symbol);
          const lastPrice = Number(item?.mark_price ?? item?.last_price ?? item?.lastPrice ?? ticker?.lastPrice ?? 0);
          const maxLeverage = Number(item?.max_leverage ?? 20);
          const minLeverage = Number(item?.min_leverage ?? 1);
          return [{
            symbol,
            lastPrice: Number.isFinite(lastPrice) ? lastPrice : 0,
            change24h: Number(item?.price_change_percent ?? item?.change24h ?? ticker?.priceChangePercent ?? 0) || 0,
            quoteVolume: Number(item?.quote_volume ?? ticker?.quoteVolume ?? 0) || 0,
            minLeverage: Number.isFinite(minLeverage) ? Math.max(1, Math.min(100, minLeverage)) : 1,
            maxLeverage: Number.isFinite(maxLeverage) ? Math.max(1, Math.min(100, maxLeverage)) : 20,
            tradeable: status === "active",
          }];
        });
        if (nextMarkets.length) {
          setMarkets(nextMarkets);
          setSelectedSymbol((current) => nextMarkets.some((item) => item.symbol === current) ? current : nextMarkets.find((item) => item.symbol === "BTCUSDT")?.symbol ?? nextMarkets[0].symbol);
          setError(nextMarkets.some((item) => item.tradeable) ? "" : "ExaEarn has no active Futures contracts. Public contracts are read-only; order entry stays blocked.");
        } else {
          const fallbackMarkets = DEFAULT_FUTURES_SYMBOLS.map((symbol) => {
            const ticker = publicTickers.get(symbol);
            return {
              symbol,
              lastPrice: Number(ticker?.lastPrice ?? 0) || 0,
              change24h: Number(ticker?.priceChangePercent ?? 0) || 0,
              quoteVolume: Number(ticker?.quoteVolume ?? 0) || 0,
              minLeverage: 1,
              maxLeverage: 20,
              tradeable: false,
            };
          });
          setMarkets(fallbackMarkets);
          setSelectedSymbol((current) => fallbackMarkets.some((item) => item.symbol === current) ? current : fallbackMarkets[0].symbol);
          setError("ExaEarn has no active Futures contracts. Showing public reference markets as read-only.");
        }
      } else {
        const fallbackMarkets = DEFAULT_FUTURES_SYMBOLS.map((symbol) => {
          const ticker = publicTickers.get(symbol);
          return {
            symbol,
            lastPrice: Number(ticker?.lastPrice ?? 0) || 0,
            change24h: Number(ticker?.priceChangePercent ?? 0) || 0,
            quoteVolume: Number(ticker?.quoteVolume ?? 0) || 0,
            minLeverage: 1,
            maxLeverage: 20,
            tradeable: false,
          };
        });
        setMarkets(fallbackMarkets);
        setSelectedSymbol((current) => fallbackMarkets.some((item) => item.symbol === current) ? current : fallbackMarkets[0].symbol);
        setError("ExaEarn Futures market catalog is unavailable. Showing public reference markets as read-only.");
      }
      setLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [request, refreshSequence]);

  useEffect(() => {
    if (!user || !selectedSymbol) {
      setPositions([]);
      setOrders([]);
      setAvailableMargin(null);
      setAccountError("");
      return undefined;
    }

    let cancelled = false;
    const loadAccount = async () => {
      const [marginResult, positionsResult, ordersResult] = await Promise.allSettled([
        request<{ data?: Record<string, unknown> }>("/api/futures/margin/status", { method: "GET" }),
        request<{ data?: unknown }>(`/api/futures/positions?symbol=${encodeURIComponent(selectedSymbol)}&per_page=20`, { method: "GET" }),
        request<{ data?: unknown }>(`/api/futures/orders/open?symbol=${encodeURIComponent(selectedSymbol)}&per_page=20`, { method: "GET" }),
      ]);
      if (cancelled) return;
      const accountMessages: string[] = [];
      if (marginResult.status === "fulfilled") {
        const nextMargin = Number(marginResult.value.data?.available_margin ?? 0);
        setAvailableMargin(Number.isFinite(nextMargin) ? nextMargin : null);
      } else {
        setAvailableMargin(null);
        accountMessages.push(marginResult.reason instanceof Error ? marginResult.reason.message : "Unable to load Futures margin.");
      }
      if (positionsResult.status === "fulfilled") {
        setPositions(responseRows(positionsResult.value).map((raw, index) => {
          const item = objectValue(raw) ?? {};
          return {
            id: String(item.id ?? item.position_id ?? index),
            symbol: String(item.symbol ?? ""),
            side: String(item.side ?? ""),
            quantity: String(item.quantity ?? item.size ?? ""),
            status: String(item.status ?? ""),
            entryPrice: String(item.entry_price ?? item.entryPrice ?? ""),
            markPrice: String(item.mark_price ?? item.markPrice ?? ""),
            liquidationPrice: String(item.liquidation_price ?? item.liquidationPrice ?? ""),
            margin: String(item.margin ?? item.initial_margin ?? ""),
            unrealizedPnl: String(item.unrealized_pnl ?? item.unrealizedPnl ?? ""),
            leverage: String(item.leverage ?? ""),
            marginType: String(item.margin_type ?? item.marginType ?? ""),
          };
        }));
      } else {
        setPositions([]);
        accountMessages.push(positionsResult.reason instanceof Error ? positionsResult.reason.message : "Unable to load Futures positions.");
      }
      if (ordersResult.status === "fulfilled") {
        setOrders(responseRows(ordersResult.value).map((raw, index) => {
          const item = objectValue(raw) ?? {};
          const orderUuid = String(item.order_uuid ?? item.uuid ?? "");
          return {
            id: orderUuid || String(item.id ?? index),
            orderUuid,
            symbol: String(item.symbol ?? ""),
            side: String(item.side ?? ""),
            quantity: String(item.quantity ?? ""),
            status: String(item.status ?? ""),
            type: String(item.type ?? ""),
            price: String(item.price ?? ""),
            filledQuantity: String(item.filled_quantity ?? item.filledQuantity ?? "0"),
            leverage: String(item.leverage ?? ""),
          };
        }));
      } else {
        setOrders([]);
        accountMessages.push(ordersResult.reason instanceof Error ? ordersResult.reason.message : "Unable to load Futures orders.");
      }
      setAccountError(accountMessages.join(" "));
    };

    void loadAccount();
    const timer = setInterval(() => { void loadAccount(); }, 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [refreshSequence, request, selectedSymbol, user]);

  useEffect(() => {
    const positionMarginMode = positions.find((item) => item.symbol === selectedSymbol && item.status.toLowerCase() === "open")?.marginType?.toLowerCase();
    if (positionMarginMode === "cross" || positionMarginMode === "isolated") setMarginMode(positionMarginMode);
  }, [positions, selectedSymbol]);

  useEffect(() => {
    if (!selectedSymbol) {
      setPublicDataLoading(false);
      return undefined;
    }

    let active = true;
    setPublicDataLoading(true);
    setPublicDataError("");
    setPublicLastPrice(0);
    setMarkPrice(0);
    setIndexPrice(0);
    setFuturesCandles([]);
    setFuturesBook({ bids: [], asks: [] });
    setFuturesTrades([]);

    const loadPublicMarket = async () => {
      setPublicDataLoading(true);
      try {
        const symbol = encodeURIComponent(selectedSymbol);
        const [tickerPayload, premiumPayload, depthPayload, tradePayload, candlePayload] = await Promise.all([
          fetchFuturesPublic(`/fapi/v1/ticker/24hr?symbol=${symbol}`),
          fetchFuturesPublic(`/fapi/v1/premiumIndex?symbol=${symbol}`),
          fetchFuturesPublic(`/fapi/v1/depth?symbol=${symbol}&limit=20`),
          fetchFuturesPublic(`/fapi/v1/trades?symbol=${symbol}&limit=24`),
          fetchFuturesPublic(`/fapi/v1/klines?symbol=${symbol}&interval=${timeframe}&limit=180`),
        ]);
        if (!active) return;

        const ticker = objectValue(tickerPayload);
        const premium = objectValue(premiumPayload);
        const depth = objectValue(depthPayload);
        const lastPrice = Number(ticker?.lastPrice);
        if (!Number.isFinite(lastPrice) || lastPrice <= 0) throw new Error("Binance Futures did not return a valid market price.");
        const change = Number(ticker?.priceChangePercent ?? 0) || 0;
        const nextMarkPrice = Number(premium?.markPrice ?? 0) || 0;
        const nextIndexPrice = Number(premium?.indexPrice ?? 0) || 0;
        setPublicLastPrice(lastPrice);
        setMarkPrice(nextMarkPrice);
        setIndexPrice(nextIndexPrice);
        setFundingRate(Number(premium?.lastFundingRate ?? 0) || 0);
        setNextFundingTime(Number(premium?.nextFundingTime ?? 0) || 0);
        setMarkets((current) => current.map((item) => item.symbol === selectedSymbol
          ? { ...item, lastPrice, change24h: change, quoteVolume: Number(ticker?.quoteVolume ?? item.quoteVolume) || 0 }
          : item));

        const levels = (value: unknown): Array<[string, string]> => Array.isArray(value)
          ? value.flatMap((row): Array<[string, string]> => Array.isArray(row) && row.length >= 2
            ? [[String(row[0]), String(row[1])]]
            : [])
          : [];
        setFuturesBook({ bids: levels(depth?.bids), asks: levels(depth?.asks) });

        const tradeRows = Array.isArray(tradePayload) ? tradePayload : [];
        setFuturesTrades(tradeRows.flatMap((raw): FuturesPublicTrade[] => {
          const item = objectValue(raw);
          const tradePrice = Number(item?.price);
          const quantityValue = Number(item?.qty);
          const time = Number(item?.time);
          return Number.isFinite(tradePrice) && Number.isFinite(quantityValue) && Number.isFinite(time)
            ? [{ price: tradePrice, quantity: quantityValue, time, buyerIsMaker: Boolean(item?.isBuyerMaker) }]
            : [];
        }));

        const candleRows = Array.isArray(candlePayload) ? candlePayload : [];
        setFuturesCandles(candleRows.flatMap((raw): FuturesCandle[] => {
          if (!Array.isArray(raw) || raw.length < 6) return [];
          const candle = {
            time: Number(raw[0]),
            open: Number(raw[1]),
            high: Number(raw[2]),
            low: Number(raw[3]),
            close: Number(raw[4]),
            volume: Number(raw[5]),
          };
          return [candle.time, candle.open, candle.high, candle.low, candle.close, candle.volume].every(Number.isFinite)
            ? [{ ...candle, time: Math.floor(candle.time / 1000) }]
            : [];
        }));
        setPublicDataError("");
      } catch (loadError) {
        if (active) setPublicDataError(loadError instanceof Error ? loadError.message : "Unable to load public Futures market data.");
      } finally {
        if (active) {
          setPublicDataLoading(false);
        }
      }
    };

    void loadPublicMarket();
    const timer = setInterval(() => { void loadPublicMarket(); }, 7000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [refreshSequence, selectedSymbol, timeframe]);

  useEffect(() => {
    if (orderType !== "market" && activePrice > 0 && !price) setPrice(activePrice.toFixed(activePrice >= 1000 ? 2 : 4));
  }, [activePrice, orderType, price]);

  useEffect(() => {
    if (!selectedMarket) return;
    const currentLeverage = Number(leverageInput);
    if (!Number.isInteger(currentLeverage) || currentLeverage < selectedMarket.minLeverage || currentLeverage > selectedMarket.maxLeverage) {
      setLeverageInput(String(Math.min(selectedMarket.maxLeverage, Math.max(selectedMarket.minLeverage, Number.isFinite(currentLeverage) ? currentLeverage : selectedMarket.minLeverage))));
    }
  }, [selectedMarket]);

  useEffect(() => {
    setValidation(null);
    if (
      !user
      || !selectedMarket?.tradeable
      || !quantity.trim()
      || !Number.isFinite(parsedQuantity)
      || parsedQuantity <= 0
      || !validLeverage
      || (needsLimitPrice && (!Number.isFinite(Number(price)) || Number(price) <= 0))
      || (needsStopPrice && (!Number.isFinite(parsedStopPrice) || parsedStopPrice <= 0))
    ) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void request<{ data?: FuturesValidation }>("/api/futures/orders/validate", {
        method: "POST",
        body: JSON.stringify({
          symbol: selectedSymbol,
          type: orderType,
          side,
          quantity,
          leverage,
          price: orderType === "market" ? null : orderType === "stop-market" ? activePrice : price,
          ...(needsStopPrice ? { stop_price: stopPrice, trigger_source: "MARK" } : {}),
          reduce_only: reduceOnly,
          margin_mode: marginMode,
        }),
      }).then((payload) => {
        if (!cancelled) setValidation(payload.data ?? null);
      }).catch((validationError: unknown) => {
        if (!cancelled) {
          setValidation({ can_place: false, errors: [validationError instanceof Error ? validationError.message : "Unable to validate this Futures order."] });
        }
      });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [leverage, needsLimitPrice, needsStopPrice, orderType, parsedQuantity, parsedStopPrice, price, quantity, reduceOnly, request, selectedMarket, selectedSymbol, side, stopPrice, user, validLeverage]);

  const submitOrder = async () => {
    if (!canReview || submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    setError("");
    setNotice("");
    const fingerprint = JSON.stringify({ symbol: selectedSymbol, type: orderType, side, quantity, leverage, price, stopPrice, reduceOnly, marginMode });
    if (pendingOrderId.current?.fingerprint !== fingerprint) {
      pendingOrderId.current = { fingerprint, value: `mobile-futures-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` };
    }
    const clientOrderId = pendingOrderId.current.value;
    try {
      await request("/api/futures/orders", {
        method: "POST",
        headers: { "X-Idempotency-Key": clientOrderId },
        body: JSON.stringify({
          symbol: selectedSymbol,
          type: orderType,
          side,
          quantity,
          leverage,
          price: orderType === "market" || orderType === "stop-market" ? null : price,
          ...(needsStopPrice ? { stop_price: stopPrice, trigger_source: "MARK" } : {}),
          time_in_force: "GTC",
          reduce_only: reduceOnly,
          margin_mode: marginMode,
          client_order_id: clientOrderId,
          metadata: { source: "mobile_futures_terminal" },
        }),
      });
      pendingOrderId.current = null;
      setReviewOpen(false);
      setQuantity("");
      setStopPrice("");
      setReduceOnly(false);
      setSelectedPercentage(0);
      setNotice("Futures order submitted. Order and position status will refresh from ExaEarn.");
      setRefreshSequence((value) => value + 1);
    } catch (submitError) {
      setReviewOpen(false);
      setError(submitError instanceof Error ? submitError.message : "Futures order was rejected.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const cancelFuturesOrder = async (orderUuid: string) => {
    setError("");
    setNotice("");
    try {
      await request(`/api/futures/orders/${encodeURIComponent(orderUuid)}`, { method: "DELETE" });
      setNotice("Futures order cancelled.");
      setRefreshSequence((value) => value + 1);
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "Unable to cancel this Futures order.");
    }
  };

  const changeMarginMode = async (nextMode: "cross" | "isolated") => {
    if (nextMode === marginMode) return;
    const position = positions.find((item) => item.symbol === selectedSymbol && item.status.toLowerCase() === "open");
    if (!position) {
      setMarginMode(nextMode);
      setNotice(`New Futures orders will use ${nextMode} margin.`);
      return;
    }
    const positionId = Number(position.id);
    if (!Number.isInteger(positionId) || positionId <= 0) {
      setError("Cannot update margin mode because the open position has no valid ID.");
      return;
    }
    setError("");
    setNotice("");
    try {
      await request("/api/futures/margin/type", {
        method: "POST",
        body: JSON.stringify({ position_id: positionId, margin_type: nextMode }),
      });
      setMarginMode(nextMode);
      setNotice(`Margin mode updated to ${nextMode}.`);
      setRefreshSequence((value) => value + 1);
    } catch (modeError) {
      setError(modeError instanceof Error ? modeError.message : "Unable to update Futures margin mode.");
    }
  };

  const applyPercentage = (percentage: number) => {
    if (!availableMargin || availableMargin <= 0 || !activePrice || !validLeverage) return;
    const quantityValue = (availableMargin * (percentage / 100) * leverage * 0.985) / activePrice;
    if (!Number.isFinite(quantityValue) || quantityValue <= 0) {
      setError("Unable to calculate an order size from the available margin.");
      return;
    }
    setQuantity(quantityValue.toFixed(8).replace(/0+$/, "").replace(/\.$/, ""));
    setSelectedPercentage(percentage);
  };

  const selectMarket = (market: FuturesMarket) => {
    setSelectedSymbol(market.symbol);
    setPrice("");
    setStopPrice("");
    setSelectedPercentage(0);
    setValidation(null);
    setMarketSelectorVisible(false);
  };

  const toggleFavorite = (symbol: string) => {
    setFavorites((current) => current.includes(symbol)
      ? current.filter((item) => item !== symbol)
      : [...current, symbol]);
    setFavoritesCanSave(true);
  };

  const preparePositionClose = (position: FuturesAccountRow) => {
    setSide(position.side.toLowerCase() === "long" ? "short" : "long");
    setOrderType("market");
    setQuantity(position.quantity);
    setPrice("");
    setStopPrice("");
    setReduceOnly(true);
    setViewMode("trade");
  };

  return (
    <View style={styles.panel}>
      <View style={styles.panelHeading}>
        <View style={styles.futuresHeading}>
          {onBack ? <AnimatedPressable onPress={onBack} style={styles.iconButton} accessibilityLabel="Back to trading"><Ionicons name="arrow-back-outline" size={17} color="#cbd5e1" /></AnimatedPressable> : null}
          <View><Text style={styles.title}>Futures</Text><Text style={styles.subtitle}>Perpetual contracts · order entry is validated by ExaEarn.</Text></View>
        </View>
        <AnimatedPressable onPress={() => setRefreshSequence((value) => value + 1)} style={styles.iconButton} accessibilityLabel="Refresh Futures data"><Ionicons name="refresh-outline" size={17} color="#cbd5e1" /></AnimatedPressable>
      </View>
      {loading ? <ActivityIndicator color="#d6b45f" style={styles.loader} /> : null}
      {error ? <Text style={styles.errorMessage}>{error}</Text> : null}
      {accountError ? <Text style={styles.errorMessage}>{accountError}</Text> : null}
      {preferencesError ? <Text style={styles.errorMessage}>{preferencesError}</Text> : null}
      {publicDataError ? <Text style={styles.errorMessage}>{publicDataError}</Text> : null}
      {notice ? <Text style={styles.successMessage}>{notice}</Text> : null}
      {!user ? <Text style={styles.infoMessage}>Sign in to load account details and place Futures orders.</Text> : null}

      <View style={styles.contractHeader}>
        <AnimatedPressable onPress={() => setMarketSelectorVisible(true)} style={styles.marketSelectorButton}>
          <View><Text style={styles.contractName}>{selectedSymbol} PERP</Text><Text style={styles.quoteDetail}>USDT perpetual</Text></View>
          <Ionicons name="chevron-down-outline" size={17} color="#cbd5e1" />
        </AnimatedPressable>
        <AnimatedPressable onPress={() => toggleFavorite(selectedSymbol)} style={styles.iconButton} accessibilityLabel={favorites.includes(selectedSymbol) ? "Remove favorite contract" : "Favorite contract"}>
          <Ionicons name={favorites.includes(selectedSymbol) ? "star" : "star-outline"} size={16} color={favorites.includes(selectedSymbol) ? "#f0c96b" : "#cbd5e1"} />
        </AnimatedPressable>
      </View>

      {selectedMarket ? <>
        <View style={styles.futuresPriceCard}>
          <View style={styles.pricePrimary}>
            <Text style={styles.futuresPrice}>{formatAmount(activePrice, activePrice >= 1000 ? 2 : 5)}</Text>
            <Text style={[styles.contractChange, selectedMarket.change24h >= 0 ? styles.positive : styles.negative]}>{selectedMarket.change24h >= 0 ? "+" : ""}{selectedMarket.change24h.toFixed(2)}%</Text>
          </View>
          <View style={styles.priceMeta}>
            <Text style={styles.balance}>Mark {formatAmount(markPrice, 5)}</Text>
            <Text style={styles.balance}>Index {formatAmount(indexPrice, 5)}</Text>
            <Text style={[styles.contractChange, selectedMarket.tradeable ? styles.positive : styles.warningText]}>{selectedMarket.tradeable ? "EXAEARN ACTIVE" : "VIEW ONLY"}</Text>
          </View>
        </View>
        <View style={styles.futuresInfoCard}>
          <Text style={styles.quoteDetail}>Funding {(fundingRate * 100).toFixed(4)}% · Next {nextFundingTime ? new Date(nextFundingTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--"} · 24h volume {formatAmount(selectedMarket.quoteVolume, 0)} USDT</Text>
          <Text style={styles.quoteDetail}>Quotes: Binance USDⓈ-M public data · order validation and private account data: ExaEarn.</Text>
        </View>
        <View style={styles.viewModeSwitch}>
          {(["trade", "chart"] as const).map((mode) => <AnimatedPressable key={mode} onPress={() => setViewMode(mode)} style={[styles.viewModeButton, viewMode === mode ? styles.viewModeButtonActive : null]}><Text style={[styles.viewModeText, viewMode === mode ? styles.viewModeTextActive : null]}>{mode === "trade" ? "Trade" : "Chart"}</Text></AnimatedPressable>)}
        </View>

        {viewMode === "chart" ? <View style={styles.futuresChartCard}>
          <View style={styles.chartControlGroup}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chartControlRow}>
              {FUTURES_TIMEFRAMES.map((nextTimeframe) => <AnimatedPressable key={nextTimeframe} onPress={() => setTimeframe(nextTimeframe)} style={[styles.smallChip, timeframe === nextTimeframe ? styles.smallChipActive : null]}><Text style={styles.smallChipText}>{nextTimeframe}</Text></AnimatedPressable>)}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chartControlRow}>
              {(["candles", "line", "area"] as const).map((nextChartType) => <AnimatedPressable key={nextChartType} onPress={() => setChartType(nextChartType)} style={[styles.smallChip, chartType === nextChartType ? styles.smallChipActive : null]}><Text style={styles.smallChipText}>{nextChartType === "candles" ? "Candles" : nextChartType === "line" ? "Line" : "Area"}</Text></AnimatedPressable>)}
              <AnimatedPressable onPress={() => setRefreshSequence((value) => value + 1)} style={styles.smallChip}><Text style={styles.smallChipText}>Refresh</Text></AnimatedPressable>
            </ScrollView>
          </View>
          {publicDataLoading && !futuresCandles.length ? <ActivityIndicator color="#d6b45f" style={styles.loader} /> : null}
          <FuturesChart candles={futuresCandles} chartType={chartType} />
        </View> : <View style={styles.tradeLayout}>
          <View style={styles.futuresFormCard}>
            <View style={styles.sideSwitch}>
              {(["long", "short"] as const).map((nextSide) => <AnimatedPressable key={nextSide} onPress={() => setSide(nextSide)} style={[styles.sideButton, side === nextSide ? (nextSide === "long" ? styles.longActive : styles.shortActive) : null]}><Text style={styles.sideButtonText}>{nextSide === "long" ? "Buy / Long" : "Sell / Short"}</Text></AnimatedPressable>)}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.orderTypeRow}>
              {(["market", "limit", "stop-market", "stop-limit"] as const).map((nextType) => <AnimatedPressable key={nextType} onPress={() => { setOrderType(nextType); setValidation(null); }} style={[styles.smallChip, orderType === nextType ? styles.smallChipActive : null]}><Text style={styles.smallChipText}>{nextType === "market" ? "Market" : nextType === "limit" ? "Limit" : nextType === "stop-market" ? "Stop Market" : "Stop Limit"}</Text></AnimatedPressable>)}
            </ScrollView>
            <View style={styles.formLabelRow}><Text style={styles.label}>Price (USDT)</Text><Text style={styles.balance}>Last {formatAmount(activePrice, 5)}</Text></View>
            <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder={orderType === "market" ? "Market price" : "Order price"} placeholderTextColor="#64748b" style={[styles.tradeInput, orderType === "market" ? styles.inputDisabled : null]} editable={orderType !== "market"} />
            {needsStopPrice ? <>
              <Text style={styles.label}>Trigger price (mark)</Text>
              <TextInput value={stopPrice} onChangeText={setStopPrice} keyboardType="decimal-pad" placeholder="Stop trigger price" placeholderTextColor="#64748b" style={styles.tradeInput} />
            </> : null}
            <View style={styles.formLabelRow}><Text style={styles.label}>Quantity</Text><Text style={styles.balance}>Available margin {availableMargin === null ? "--" : formatAmount(availableMargin, 4)} USDT</Text></View>
            <TextInput value={quantity} onChangeText={(value) => { setQuantity(value); setSelectedPercentage(0); }} keyboardType="decimal-pad" placeholder="Quantity" placeholderTextColor="#64748b" style={styles.tradeInput} />
            <View style={styles.percentageRow}>
              {[25, 50, 75, 100].map((percentage) => <AnimatedPressable key={percentage} disabled={!availableMargin || !validLeverage || activePrice <= 0} onPress={() => applyPercentage(percentage)} style={[styles.percentageButton, selectedPercentage === percentage ? styles.smallChipActive : null]}><Text style={styles.smallChipText}>{percentage}%</Text></AnimatedPressable>)}
            </View>
            <View style={styles.formLabelRow}><Text style={styles.label}>Leverage</Text><Text style={styles.balance}>{selectedMarket.minLeverage}x–{selectedMarket.maxLeverage}x</Text></View>
            <TextInput value={leverageInput} onChangeText={setLeverageInput} onEndEditing={() => {
              const nextLeverage = Number(leverageInput);
              if (!Number.isInteger(nextLeverage) || nextLeverage < selectedMarket.minLeverage || nextLeverage > selectedMarket.maxLeverage) {
                setLeverageInput(String(Math.min(selectedMarket.maxLeverage, Math.max(selectedMarket.minLeverage, Number.isFinite(nextLeverage) ? nextLeverage : selectedMarket.minLeverage))));
              }
            }} keyboardType="number-pad" placeholder="Leverage" placeholderTextColor="#64748b" style={styles.tradeInput} />
            <View style={styles.formLabelRow}><Text style={styles.label}>Margin mode</Text><Text style={styles.balance}>Available {availableMargin === null ? "--" : formatAmount(availableMargin, 4)} USDT</Text></View>
            <View style={styles.modeRow}>{(["cross", "isolated"] as const).map((mode) => <AnimatedPressable key={mode} onPress={() => void changeMarginMode(mode)} style={[styles.modeButton, marginMode === mode ? styles.smallChipActive : null]}><Text style={styles.smallChipText}>{mode === "cross" ? "Cross" : "Isolated"}</Text></AnimatedPressable>)}</View>
            <AnimatedPressable onPress={() => setReduceOnly((current) => !current)} style={styles.toggleRow}>
              <View style={[styles.toggleIndicator, reduceOnly ? styles.toggleIndicatorActive : null]}>{reduceOnly ? <Ionicons name="checkmark" size={12} color="#1d1707" /> : null}</View>
              <Text style={styles.toggleLabel}>Reduce-only</Text>
              <Text style={styles.balance}>Close/reduce an existing position only</Text>
            </AnimatedPressable>
            <View style={styles.orderSummary}>
              <View style={styles.summaryRow}><Text style={styles.balance}>Estimated notional</Text><Text style={styles.summaryValue}>{formatAmount(estimatedNotional, 4)} USDT</Text></View>
              <View style={styles.summaryRow}><Text style={styles.balance}>Estimated margin</Text><Text style={styles.summaryValue}>{formatAmount(estimatedMargin, 4)} USDT</Text></View>
              <Text style={styles.quoteDetail}>Estimates only. ExaEarn backend validation is required before order review.</Text>
            </View>
            {!selectedMarket.tradeable ? <Text style={styles.warningText}>This public contract is view-only until ExaEarn marks it active.</Text> : null}
            {validationErrors.length ? <Text style={styles.errorMessage}>{validationErrors[0]}</Text> : validation?.can_place ? <Text style={styles.successMessage}>Order passes backend validation.</Text> : quantity ? <Text style={styles.quoteDetail}>Waiting for backend order validation…</Text> : null}
            <AnimatedPressable disabled={!canReview} onPress={() => setReviewOpen(true)} style={[styles.primaryButton, !canReview ? styles.disabled : null]}><Text style={styles.primaryButtonText}>Review Futures Order</Text></AnimatedPressable>
          </View>

          <View style={styles.futuresDataCard}>
            <Text style={styles.sectionTitle}>Order Book · Binance USDⓈ-M</Text>
            <View style={styles.futuresLevelColumns}>
              <View style={styles.futuresLevelColumn}>
                <Text style={styles.balance}>Bids</Text>
                {futuresBook.bids.slice(0, 6).map(([levelPrice, levelQuantity], index) => <AnimatedPressable key={`bid-${index}`} onPress={() => { setOrderType("limit"); setPrice(levelPrice); }} style={styles.futuresLevelRow}><Text style={styles.positive}>{formatAmount(levelPrice, 5)}</Text><Text style={styles.historySubtext}>{formatAmount(levelQuantity, 5)}</Text></AnimatedPressable>)}
                {!futuresBook.bids.length ? <Text style={styles.quoteDetail}>No bids available.</Text> : null}
              </View>
              <View style={styles.futuresLevelColumn}>
                <Text style={styles.balance}>Asks</Text>
                {futuresBook.asks.slice(0, 6).map(([levelPrice, levelQuantity], index) => <AnimatedPressable key={`ask-${index}`} onPress={() => { setOrderType("limit"); setPrice(levelPrice); }} style={styles.futuresLevelRow}><Text style={styles.negative}>{formatAmount(levelPrice, 5)}</Text><Text style={styles.historySubtext}>{formatAmount(levelQuantity, 5)}</Text></AnimatedPressable>)}
                {!futuresBook.asks.length ? <Text style={styles.quoteDetail}>No asks available.</Text> : null}
              </View>
            </View>
            <View style={styles.recentTradesHeading}><Text style={styles.sectionTitle}>Recent Trades</Text><Text style={styles.balance}>Latest public prints</Text></View>
            {futuresTrades.slice(-8).reverse().map((trade, index) => <View key={`${trade.time}-${index}`} style={styles.futuresLevelRow}><Text style={trade.buyerIsMaker ? styles.negative : styles.positive}>{trade.buyerIsMaker ? "SELL" : "BUY"} · {formatAmount(trade.price, 5)}</Text><Text style={styles.historySubtext}>{formatAmount(trade.quantity, 5)}</Text><Text style={styles.balance}>{new Date(trade.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</Text></View>)}
            {!futuresTrades.length ? <Text style={styles.quoteDetail}>No recent trades available.</Text> : null}
          </View>
        </View>}

        <View style={styles.accountCard}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.accountTabRow}>
            {(["positions", "openOrders", "assets"] as const).map((tab) => <AnimatedPressable key={tab} onPress={() => setAccountTab(tab)} style={[styles.accountTabButton, accountTab === tab ? styles.accountTabButtonActive : null]}><Text style={[styles.accountTabText, accountTab === tab ? styles.accountTabTextActive : null]}>{tab === "positions" ? `Positions (${positions.length})` : tab === "openOrders" ? `Open Orders (${orders.length})` : "Assets"}</Text></AnimatedPressable>)}
          </ScrollView>
          {!user ? <Text style={styles.quoteDetail}>Sign in to view Futures account data.</Text> : accountTab === "positions" ? positions.length ? positions.map((position) => <View key={position.id} style={styles.historyRow}>
            <View style={styles.accountRowMain}>
              <Text style={styles.historyTitle}>{position.symbol} · {position.side.toUpperCase()} · {position.leverage || "--"}x · {position.marginType || marginMode}</Text>
              <Text style={styles.historySubtext}>Qty {position.quantity} · Entry {formatAmount(position.entryPrice, 5)} · Mark {formatAmount(position.markPrice, 5)}</Text>
              <Text style={styles.historySubtext}>Liq. {formatAmount(position.liquidationPrice, 5)} · Margin {formatAmount(position.margin, 4)} · PnL {formatAmount(position.unrealizedPnl, 4)} USDT</Text>
            </View>
            <View style={styles.accountActionRow}>
              <Text style={styles.historyStatus}>{position.status}</Text>
              {position.status.toLowerCase() === "open" ? <AnimatedPressable onPress={() => preparePositionClose(position)} style={styles.cancelOrderButton}><Text style={styles.cancelOrderText}>Close</Text></AnimatedPressable> : null}
            </View>
          </View>) : <Text style={styles.quoteDetail}>No Futures positions for {selectedSymbol}.</Text> : accountTab === "openOrders" ? orders.length ? orders.map((order) => <View key={order.id} style={styles.historyRow}>
            <View style={styles.accountRowMain}>
              <Text style={styles.historyTitle}>{order.symbol} · {order.side.toUpperCase()} · {order.type || "order"}</Text>
              <Text style={styles.historySubtext}>Qty {order.quantity} · Filled {order.filledQuantity || "0"} · Price {formatAmount(order.price, 5)} · {order.status}</Text>
            </View>
            <View style={styles.accountActionRow}>
              <Text style={styles.historyStatus}>{order.status}</Text>
              {order.orderUuid && ["open", "accepted", "partially_filled", "submitted"].includes(order.status.toLowerCase()) ? <AnimatedPressable onPress={() => void cancelFuturesOrder(order.orderUuid || "")} style={styles.cancelOrderButton}><Text style={styles.cancelOrderText}>Cancel</Text></AnimatedPressable> : null}
            </View>
          </View>) : <Text style={styles.quoteDetail}>No open Futures orders for {selectedSymbol}.</Text> : <View style={styles.assetSummary}>
            <View style={styles.summaryRow}><Text style={styles.balance}>Available margin</Text><Text style={styles.summaryValue}>{availableMargin === null ? "--" : `${formatAmount(availableMargin, 4)} USDT`}</Text></View>
            <Text style={styles.quoteDetail}>Margin balance is supplied by the ExaEarn Futures API.</Text>
          </View>}
        </View>
      </> : !loading ? <Text style={styles.quoteDetail}>No Futures contract data is available.</Text> : null}

      <Modal visible={marketSelectorVisible} transparent animationType="slide" onRequestClose={() => setMarketSelectorVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.marketModalCard}>
            <View style={styles.modalHeading}>
              <View><Text style={styles.sectionTitle}>Select Futures contract</Text><Text style={styles.quoteDetail}>Favorites are shown first.</Text></View>
              <AnimatedPressable onPress={() => setMarketSelectorVisible(false)} style={styles.iconButton} accessibilityLabel="Close market selector"><Ionicons name="close-outline" size={19} color="#cbd5e1" /></AnimatedPressable>
            </View>
            <TextInput value={marketSearch} onChangeText={setMarketSearch} placeholder="Search symbol" placeholderTextColor="#64748b" autoCapitalize="characters" style={styles.tradeInput} />
            <ScrollView style={styles.marketList} keyboardShouldPersistTaps="handled">
              {filteredMarkets.map((market) => <View key={market.symbol} style={styles.marketOptionRow}>
                <AnimatedPressable onPress={() => selectMarket(market)} style={styles.marketOption}>
                  <Text style={styles.historyTitle}>{market.symbol} PERP</Text>
                  <Text style={styles.historySubtext}>{formatAmount(market.lastPrice, 5)} USDT · {market.change24h >= 0 ? "+" : ""}{market.change24h.toFixed(2)}% · {formatAmount(market.quoteVolume, 0)} volume</Text>
                  {!market.tradeable ? <Text style={styles.warningText}>View only</Text> : null}
                </AnimatedPressable>
                <AnimatedPressable onPress={() => toggleFavorite(market.symbol)} style={styles.iconButton} accessibilityLabel={favorites.includes(market.symbol) ? `Remove ${market.symbol} favorite` : `Favorite ${market.symbol}`}>
                  <Ionicons name={favorites.includes(market.symbol) ? "star" : "star-outline"} size={15} color={favorites.includes(market.symbol) ? "#f0c96b" : "#cbd5e1"} />
                </AnimatedPressable>
              </View>)}
              {!filteredMarkets.length ? <Text style={styles.quoteDetail}>No Futures contracts match this search.</Text> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={reviewOpen} transparent animationType="fade" onRequestClose={() => setReviewOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.sectionTitle}>Review Futures order</Text>
            <Text style={styles.reviewLine}>Contract: {selectedSymbol} PERP · {marginMode}</Text>
            <Text style={styles.reviewLine}>Side: {side === "long" ? "Buy / Long" : "Sell / Short"}{reduceOnly ? " · Reduce-only" : ""}</Text>
            <Text style={styles.reviewLine}>Type: {orderType}</Text>
            <Text style={styles.reviewLine}>Price: {orderType === "market" ? formatAmount(activePrice) : formatAmount(price, 5)}</Text>
            {needsStopPrice ? <Text style={styles.reviewLine}>Trigger: {formatAmount(stopPrice, 5)} MARK</Text> : null}
            <Text style={styles.reviewLine}>Quantity: {quantity}</Text>
            <Text style={styles.reviewLine}>Leverage: {leverage}x · Estimated margin {formatAmount(estimatedMargin, 4)} USDT</Text>
            <Text style={styles.quoteDetail}>The order is submitted only after this confirmation and backend validation. Market prices can move before execution.</Text>
            <View style={styles.reviewActions}>
              <AnimatedPressable onPress={() => setReviewOpen(false)} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Cancel</Text></AnimatedPressable>
              <AnimatedPressable disabled={!canReview || submitting} onPress={() => void submitOrder()} style={[styles.primaryButton, styles.reviewPrimary, !canReview || submitting ? styles.disabled : null]}>
                {submitting ? <ActivityIndicator color="#1d1707" /> : <Text style={styles.primaryButtonText}>Confirm</Text>}
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export function TradeProductUnavailablePanel({ title, description, icon, metrics, sectionTitle, statusMessage }: {
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  metrics: { label: string; icon: keyof typeof Ionicons.glyphMap }[];
  sectionTitle: string;
  statusMessage?: string;
}) {
  return (
    <View style={styles.panel}>
      <View style={styles.unavailableHeader}>
        <View style={styles.unavailableIcon}><Ionicons name={icon} size={22} color="#f0c96b" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{description}</Text>
        </View>
      </View>
      <View style={styles.metricGrid}>
        {metrics.map((metric) => (
          <View key={metric.label} style={styles.metricCard}>
            <View style={styles.metricIcon}><Ionicons name={metric.icon} size={15} color="#f0c96b" /></View>
            <Text style={styles.metricLabel}>{metric.label}</Text>
            <Text style={styles.metricValue}>—</Text>
          </View>
        ))}
      </View>
      <View style={styles.unavailableCard}>
        <Ionicons name="cloud-offline-outline" size={25} color="#f0c96b" />
        <Text style={styles.sectionTitle}>{sectionTitle}</Text>
        <Text style={styles.unavailableCopy}>{statusMessage || "The ExaEarn API does not currently publish verified live data for this feature. Quotes and activity are not simulated."}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginTop: 16, gap: 12, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#111827", padding: 14 },
  marginManagementPanel: { marginTop: 16, gap: 12, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#111827", padding: 14 },
  marginMetricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, borderRadius: 14, backgroundColor: "#0d1424", padding: 10 },
  marginMetric: { minWidth: "45%", flexGrow: 1, gap: 4, padding: 8 },
  marginActionCard: { gap: 8, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", padding: 12 },
  panelHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  futuresHeading: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  title: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 17 },
  subtitle: { marginTop: 3, color: "#9aa4b2", fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  iconButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#0d1424" },
  loader: { marginVertical: 8 },
  infoMessage: { color: "#cbd5e1", fontFamily: fonts.body, fontSize: 12 },
  errorMessage: { color: "#ff8995", fontFamily: fonts.medium, fontSize: 12, lineHeight: 17 },
  successMessage: { color: "#79f2b4", fontFamily: fonts.medium, fontSize: 12, lineHeight: 17 },
  warningText: { color: "#f0c96b", fontFamily: fonts.medium, fontSize: 10, lineHeight: 15 },
  contractRow: { gap: 8, paddingRight: 4 },
  contractChip: { minWidth: 118, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", padding: 10 },
  contractChipActive: { borderColor: "rgba(240,201,107,0.45)", backgroundColor: "rgba(240,201,107,0.08)" },
  contractName: { color: "#d7dde8", fontFamily: fonts.semibold, fontSize: 11 },
  contractPrice: { marginTop: 5, color: "#ffffff", fontFamily: fonts.semibold, fontSize: 12 },
  contractChange: { marginTop: 3, fontFamily: fonts.medium, fontSize: 10 },
  positive: { color: "#79f2b4" },
  negative: { color: "#ff9aa8" },
  contractHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  marketSelectorButton: { minHeight: 48, flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", paddingHorizontal: 12 },
  futuresPriceCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", padding: 12 },
  pricePrimary: { gap: 2 },
  priceMeta: { alignItems: "flex-end", gap: 4 },
  futuresInfoCard: { gap: 2, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", paddingHorizontal: 10, paddingVertical: 8 },
  futuresChartCard: { gap: 8, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", padding: 10 },
  futuresChart: { minHeight: 190, borderRadius: 10, backgroundColor: "#0a1020", padding: 4 },
  viewModeSwitch: { flexDirection: "row", gap: 6, borderRadius: 11, backgroundColor: "#0d1424", padding: 4 },
  viewModeButton: { flex: 1, minHeight: 34, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  viewModeButtonActive: { backgroundColor: "rgba(240,201,107,0.14)" },
  viewModeText: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 11 },
  viewModeTextActive: { color: "#f0c96b", fontFamily: fonts.semibold },
  chartControlGroup: { gap: 6 },
  chartControlRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 4 },
  tradeLayout: { gap: 10 },
  futuresDataCard: { gap: 8, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", padding: 12 },
  futuresLevelColumns: { flexDirection: "row", gap: 14 },
  futuresLevelColumn: { flex: 1, gap: 6 },
  futuresLevelRow: { flexDirection: "row", justifyContent: "space-between", gap: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)", paddingVertical: 5 },
  futuresPrice: { marginTop: 5, color: "#ffffff", fontFamily: fonts.semibold, fontSize: 17 },
  futuresFormCard: { gap: 10, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", padding: 12 },
  orderTypeRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingRight: 4 },
  formLabelRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  inputDisabled: { opacity: 0.6 },
  percentageRow: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  percentageButton: { minHeight: 30, flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#111827" },
  modeRow: { flexDirection: "row", gap: 8 },
  modeButton: { minHeight: 34, flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#111827" },
  toggleRow: { minHeight: 38, flexDirection: "row", alignItems: "center", gap: 8 },
  toggleIndicator: { width: 18, height: 18, alignItems: "center", justifyContent: "center", borderRadius: 5, borderWidth: 1, borderColor: "rgba(255,255,255,0.25)" },
  toggleIndicatorActive: { borderColor: "#d6b45f", backgroundColor: "#d6b45f" },
  toggleLabel: { color: "#d7dde8", fontFamily: fonts.medium, fontSize: 11 },
  orderSummary: { gap: 4, borderRadius: 10, backgroundColor: "#111827", padding: 10 },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  summaryValue: { color: "#ffffff", fontFamily: fonts.medium, fontSize: 11 },
  recentTradesHeading: { marginTop: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.06)", paddingTop: 8 },
  sideSwitch: { flexDirection: "row", gap: 8, borderRadius: 11, backgroundColor: "#111827", padding: 4 },
  sideButton: { flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  longActive: { backgroundColor: "#16a34a" },
  shortActive: { backgroundColor: "#ef4444" },
  sideButtonText: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 11 },
  controlRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 },
  smallChip: { minHeight: 30, justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#111827", paddingHorizontal: 10 },
  smallChipActive: { borderColor: "rgba(240,201,107,0.38)", backgroundColor: "rgba(240,201,107,0.12)" },
  smallChipText: { color: "#d7dde8", fontFamily: fonts.medium, fontSize: 10 },
  tradeInput: { minHeight: 44, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#111827", paddingHorizontal: 12, color: "#ffffff", fontFamily: fonts.body, fontSize: 13 },
  assetCard: { borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#0d1424", padding: 12 },
  assetPanelHeading: { alignItems: "flex-start", gap: 4 },
  convertCardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  typeToggle: { flexDirection: "row", borderRadius: 9, backgroundColor: "#080d19", padding: 3 },
  typeButton: { minHeight: 28, alignItems: "center", justifyContent: "center", borderRadius: 7, paddingHorizontal: 9 },
  typeButtonActive: { backgroundColor: "rgba(240,201,107,0.15)" },
  typeButtonText: { color: "#8390a1", fontFamily: fonts.medium, fontSize: 10 },
  typeButtonTextActive: { color: "#f0c96b", fontFamily: fonts.semibold },
  label: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 11 },
  balance: { color: "#8390a1", fontFamily: fonts.body, fontSize: 10 },
  assetInputRow: { marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  amountInputShell: { marginTop: 10, minHeight: 66, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderRadius: 11, backgroundColor: "#111827", paddingHorizontal: 10 },
  amountInput: { flex: 1, minWidth: 0, color: "#ffffff", fontFamily: fonts.semibold, fontSize: 22, paddingVertical: 4 },
  receiveAmount: { flex: 1, color: "#ffffff", fontFamily: fonts.semibold, fontSize: 22 },
  receiveCopy: { flex: 1, minWidth: 0 },
  assetSelector: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 7, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#0d1424", paddingHorizontal: 10 },
  assetCode: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 13 },
  assetName: { marginTop: 2, color: "#8390a1", fontFamily: fonts.body, fontSize: 9 },
  maxButton: { alignSelf: "flex-start", marginTop: 4, paddingVertical: 3, paddingRight: 8 },
  maxButtonText: { color: "#f0c96b", fontFamily: fonts.semibold, fontSize: 10 },
  balancePercentRow: { marginTop: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  percentageText: { color: "#cbd5e1", fontFamily: fonts.medium, fontSize: 9 },
  switchButton: { width: 36, height: 36, alignSelf: "center", alignItems: "center", justifyContent: "center", marginVertical: -8, zIndex: 1, borderRadius: 18, borderWidth: 1, borderColor: "rgba(240,201,107,0.30)", backgroundColor: "#111827" },
  quoteDetail: { marginTop: 8, color: "#9aa4b2", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  convertSummary: { gap: 8, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", padding: 12 },
  convertSummaryRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  convertSummaryLabel: { flex: 1, color: "#8390a1", fontFamily: fonts.body, fontSize: 10 },
  convertSummaryValue: { flex: 2, color: "#d7dde8", fontFamily: fonts.medium, fontSize: 10, textAlign: "right" },
  convertSummaryEmphasis: { color: "#f0c96b", fontFamily: fonts.semibold, fontSize: 12 },
  detailsLink: { alignSelf: "flex-end", paddingVertical: 4 },
  detailsLinkText: { color: "#f0c96b", fontFamily: fonts.medium, fontSize: 10 },
  disabledReason: { color: "#8390a1", fontFamily: fonts.body, fontSize: 10, textAlign: "center" },
  convertDisclosure: { marginTop: 12, color: "#9aa4b2", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  primaryButton: { minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "#d6b45f", paddingHorizontal: 14, paddingVertical: 12 },
  primaryButtonText: { color: "#1d1707", fontFamily: fonts.semibold, fontSize: 13 },
  refreshQuoteButton: { minHeight: 34, alignItems: "center", justifyContent: "center" },
  refreshQuoteText: { color: "#f0c96b", fontFamily: fonts.medium, fontSize: 11 },
  disabled: { opacity: 0.45 },
  historyCard: { marginTop: 4, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", paddingTop: 12 },
  convertSectionHeading: { marginBottom: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sectionTitle: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 13 },
  historyRow: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)", paddingVertical: 8 },
  historyCopy: { flex: 1, minWidth: 0 },
  accountActionRow: { alignItems: "flex-end", gap: 6 },
  cancelOrderButton: { minWidth: 58, minHeight: 34, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: "rgba(255,91,107,0.12)", paddingHorizontal: 10 },
  cancelOrderText: { color: "#ff8995", fontFamily: fonts.medium, fontSize: 10 },
  historyTitle: { color: "#d7dde8", fontFamily: fonts.medium, fontSize: 11 },
  historySubtext: { marginTop: 3, color: "#8390a1", fontFamily: fonts.body, fontSize: 10 },
  historyStatus: { color: "#f0c96b", fontFamily: fonts.medium, fontSize: 10, textTransform: "capitalize" },
  accountCard: { gap: 8, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", paddingTop: 10 },
  accountTabRow: { flexDirection: "row", gap: 6, paddingRight: 4 },
  accountTabButton: { minHeight: 34, justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", paddingHorizontal: 10 },
  accountTabButtonActive: { borderColor: "rgba(240,201,107,0.38)", backgroundColor: "rgba(240,201,107,0.12)" },
  accountTabText: { color: "#9aa4b2", fontFamily: fonts.medium, fontSize: 10 },
  accountTabTextActive: { color: "#f0c96b", fontFamily: fonts.semibold },
  accountRowMain: { flex: 1, minWidth: 0 },
  assetSummary: { gap: 6, borderRadius: 10, backgroundColor: "#0d1424", padding: 10 },
  modalBackdrop: { flex: 1, justifyContent: "center", backgroundColor: "rgba(0,0,0,0.68)", padding: 16 },
  modalCard: { width: "100%", maxWidth: 420, maxHeight: "80%", alignSelf: "center", borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#111827", padding: 16 },
  marketModalCard: { width: "100%", maxWidth: 460, maxHeight: "82%", alignSelf: "center", gap: 10, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#111827", padding: 16 },
  marketList: { maxHeight: 430 },
  marketOptionRow: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)", paddingVertical: 6 },
  marketOption: { flex: 1, minHeight: 48, justifyContent: "center" },
  modalHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  assetList: { marginTop: 10 },
  selectorBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.68)", padding: 12, paddingBottom: Platform.OS === "ios" ? 22 : 12 },
  selectorModalCard: { width: "100%", maxWidth: 480, height: "84%", alignSelf: "center", borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#111827", padding: 16 },
  selectorSearch: { minHeight: 42, marginTop: 12, flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", backgroundColor: "#0d1424", paddingHorizontal: 10 },
  selectorSearchInput: { flex: 1, color: "#ffffff", fontFamily: fonts.body, fontSize: 12, paddingVertical: 8 },
  clearButton: { width: 26, height: 26, alignItems: "center", justifyContent: "center" },
  preferenceWarning: { marginTop: 8, color: "#f0c96b", fontFamily: fonts.body, fontSize: 10 },
  convertAssetSection: { marginTop: 12 },
  convertSectionTitle: { marginBottom: 5, color: "#8390a1", fontFamily: fonts.semibold, fontSize: 10, textTransform: "uppercase" },
  convertAssetSectionRows: { borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.06)" },
  convertSelectorRow: { minHeight: 56, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)" },
  convertSelectorMain: { flex: 1, minWidth: 0, minHeight: 55, flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 7 },
  convertAssetBadge: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 17, borderWidth: 1, borderColor: "rgba(111,143,175,0.32)", backgroundColor: "rgba(111,143,175,0.12)" },
  convertAssetBadgeText: { color: "#b9c9d9", fontFamily: fonts.semibold, fontSize: 8 },
  referenceCurrencyCopy: { flex: 1, minWidth: 0 },
  selectorBalance: { color: "#cbd5e1", fontFamily: fonts.medium, fontSize: 10, textAlign: "right" },
  favoriteButton: { width: 38, height: 42, alignItems: "center", justifyContent: "center" },
  referenceCurrencyRow: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 9, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)", paddingVertical: 7 },
  comingSoon: { color: "#8390a1", fontFamily: fonts.medium, fontSize: 9 },
  supportedCard: { gap: 8, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", paddingTop: 12 },
  supportedRefresh: { minWidth: 52, minHeight: 30, alignItems: "center", justifyContent: "center" },
  supportedAssets: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  supportedChip: { borderRadius: 7, borderWidth: 1, borderColor: "rgba(111,143,175,0.25)", backgroundColor: "rgba(111,143,175,0.08)", paddingHorizontal: 8, paddingVertical: 5 },
  supportedChipText: { color: "#b9c9d9", fontFamily: fonts.medium, fontSize: 9 },
  assetOption: { minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)", paddingVertical: 8 },
  reviewLine: { marginTop: 10, color: "#d7dde8", fontFamily: fonts.body, fontSize: 12 },
  reviewActions: { flexDirection: "row", gap: 8, marginTop: 16 },
  secondaryButton: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "#0d1424" },
  secondaryButtonText: { color: "#ffffff", fontFamily: fonts.medium, fontSize: 12 },
  reviewPrimary: { flex: 1 },
  unavailableHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metricCard: { flexGrow: 1, flexBasis: "28%", minWidth: 120, gap: 5, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", padding: 12 },
  metricIcon: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#111827" },
  metricLabel: { color: "#9aa4b2", fontFamily: fonts.body, fontSize: 10 },
  metricValue: { color: "#ffffff", fontFamily: fonts.semibold, fontSize: 17 },
  unavailableIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: "rgba(240,201,107,0.22)", backgroundColor: "rgba(240,201,107,0.08)" },
  unavailableCard: { minHeight: 170, alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0d1424", padding: 18 },
  unavailableCopy: { maxWidth: 320, color: "#9aa4b2", fontFamily: fonts.body, fontSize: 11, lineHeight: 17, textAlign: "center" },
});
