import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { colors, fonts } from "../theme/colors";
import P2PSettingsScreen from "./P2PSettingsScreen";
import BlockedUsersScreen from "./BlockedUsersScreen";
import PreferredMerchantsScreen from "./PreferredMerchantsScreen";
import P2PNotificationsScreen from "./P2PNotificationsScreen";
import { addPreferredP2PMerchant, fetchP2PPreferences, type P2PPreferences } from "../services/p2pPreferencesApi";

type P2PMarketplaceScreenProps = {
  fontsReady: boolean;
  onBack: () => void;
  onOpenKyc?: () => void;
  onOpenSupport?: () => void;
  onOpenTradingGuidelines?: () => void;
  onOpenSecurity?: () => void;
  onOpenMerchantApplication?: () => void;
  initialTradeSide?: "buy" | "sell";
  initialTradingMode?: TradingMode;
};
type Tab = "market" | "trades" | "myAds" | "chat" | "profile";
type TradingMode = "express" | "p2p" | "blockTrade";
type OrderFilter = "ongoing" | "completed" | "cancelled" | "appealed";
type TradeSide = "buy" | "sell";
type AdvertisementSort = "none" | "low" | "high" | "completion" | "fastest";
type P2PAsset = { symbol: string; name?: string; icon_url?: string | null };
type P2PAd = {
  id: number | string;
  type: TradeSide;
  asset: string;
  fiat_currency: string;
  price: string | number;
  min_limit: string | number;
  max_limit: string | number;
  available_amount: string | number;
  payment_methods?: string[];
  merchant?: {
    id?: number | string;
    name?: string;
    email_verified?: boolean;
    verified_merchant?: boolean;
    completed_trades?: number;
    completion_rate?: number;
    avg_rating?: number | null;
  };
  payment_time_limit_minutes?: number;
  terms_of_trade?: string | null;
  status?: string;
};
type P2PCampaign = { title: string; description?: string; image_url?: string };
type ExpressQuote = {
  id: string;
  expires_at: string;
  fiat_amount: string;
  crypto_amount: string;
  rate: string;
  fee: string;
  payment_method: string;
};
type P2PTrade = {
  id?: number | string;
  trade_uuid: string;
  status: string;
  asset: string;
  fiat_currency: string;
  crypto_amount: string | number;
  fiat_amount: string | number;
  price?: string | number;
  payment_method: string;
  payment_deadline?: string | null;
  payment_sent_at?: string | null;
  completed_at?: string | null;
  created_at?: string | null;
  buyer?: { id?: number | string; name?: string };
  seller?: { id?: number | string; name?: string };
  metadata?: Record<string, unknown>;
};
type PaymentMethod = {
  id: number | string;
  method_type: string;
  display_name?: string;
  fiat_currency: string;
  bank_name?: string | null;
  account_name?: string | null;
  account_number?: string | null;
  masked_account_number?: string | null;
  payment_note?: string | null;
  is_default?: boolean;
  status?: string;
};
type PaymentMethodRegistryEntry = {
  method_type: string;
  provider_name: string;
  display_name: string;
  status: string;
  provider_approval_status: string;
};
type P2PMessage = { id?: number | string; message?: string; sender?: { name?: string } };
type AdForm = {
  type: TradeSide;
  asset: string;
  fiat_currency: string;
  price: string;
  min_limit: string;
  max_limit: string;
  available_amount: string;
  payment_methods: string[];
  payment_time_limit_minutes: number;
  terms_of_trade: string;
  requires_kyc: boolean;
  region: string;
};
type PaymentForm = {
  method_type: string;
  fiat_currency: string;
  display_name: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  payment_note: string;
  is_default: boolean;
};
type Confirmation = {
  title: string;
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
};

const initialAdForm: AdForm = {
  type: "sell",
  asset: "USDT",
  fiat_currency: "NGN",
  price: "",
  min_limit: "",
  max_limit: "",
  available_amount: "",
  payment_methods: [],
  payment_time_limit_minutes: 15,
  terms_of_trade: "",
  requires_kyc: false,
  region: "",
};
const initialPaymentForm: PaymentForm = {
  method_type: "",
  fiat_currency: "NGN",
  display_name: "",
  bank_name: "",
  account_name: "",
  account_number: "",
  payment_note: "",
  is_default: false,
};
function unwrapList<T>(payload: unknown): T[] {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as Record<string, unknown>).data;
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).data)) {
    return (data as { data: T[] }).data;
  }
  return [];
}

function unwrapData(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== "object") return {};
  const data = (payload as Record<string, unknown>).data;
  return data && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : {};
}

function readTrade(payload: unknown, fallback?: P2PTrade): P2PTrade {
  const data = unwrapData(payload);
  const tradeUuid = typeof data.trade_uuid === "string" ? data.trade_uuid : fallback?.trade_uuid;
  if (!tradeUuid) throw new Error("The P2P service returned incomplete order details.");
  return { ...fallback, ...data, trade_uuid: tradeUuid } as P2PTrade;
}

function formatAmount(value: unknown, maximumFractionDigits = 8): string {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? amount.toLocaleString(undefined, { maximumFractionDigits })
    : String(value ?? "--");
}

function formatDate(value?: string | null): string {
  if (!value) return "--";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "--" : date.toLocaleString();
}

function formatCountdown(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

function readErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function SegmentedButton({
  label,
  selected,
  onPress,
  tone = "gold",
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  tone?: "gold" | "green" | "red";
}) {
  return (
    <AnimatedPressable
      onPress={onPress}
      style={[
        styles.segmentButton,
        selected ? styles.segmentSelected : null,
        selected && tone === "green" ? styles.segmentGreen : null,
        selected && tone === "red" ? styles.segmentRed : null,
      ]}
    >
      <Text style={[styles.segmentText, selected ? styles.segmentTextSelected : null]}>{label}</Text>
    </AnimatedPressable>
  );
}

function ChoiceChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <AnimatedPressable onPress={onPress} style={[styles.choiceChip, selected ? styles.choiceChipSelected : null]}>
      <Text style={[styles.choiceChipText, selected ? styles.choiceChipTextSelected : null]}>{label}</Text>
    </AnimatedPressable>
  );
}

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = "default",
  multiline = false,
  secureTextEntry = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "numeric" | "decimal-pad" | "email-address";
  multiline?: boolean;
  secureTextEntry?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="rgba(245,240,255,0.38)"
        keyboardType={keyboardType}
        multiline={multiline}
        secureTextEntry={secureTextEntry}
        autoCapitalize="none"
        style={[styles.input, multiline ? styles.inputMultiline : null]}
      />
    </View>
  );
}

function SectionTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}
    </View>
  );
}

export default function P2PMarketplaceScreen({ fontsReady, onBack, onOpenKyc, onOpenSupport, onOpenTradingGuidelines, onOpenSecurity, onOpenMerchantApplication, initialTradeSide = "buy", initialTradingMode }: P2PMarketplaceScreenProps) {
  const insets = useSafeAreaInsets();
  const { request, requestPublic, retrySessionValidation, user, sessionValidationState, hasStoredSession } = useAuth();
  const countryCode = String(user?.country_code ?? user?.country ?? "").trim().toUpperCase();
  const prefersNgn = ["NG", "NGA", "NIGERIA"].includes(countryCode);
  const [tab, setTab] = useState<Tab>("market");
  const [tradingMode, setTradingMode] = useState<TradingMode>(initialTradingMode ?? "p2p");
  const [tradeSide, setTradeSide] = useState<TradeSide>(initialTradeSide);
  const [selectedAsset, setSelectedAsset] = useState("USDT");
  const [fiatCurrency, setFiatCurrency] = useState(prefersNgn ? "NGN" : "");
  const [paymentMethod, setPaymentMethod] = useState("All Methods");
  const [amountFilter, setAmountFilter] = useState("");
  const [verifiedMerchantsOnly, setVerifiedMerchantsOnly] = useState(false);
  const [minimumCompletionRate, setMinimumCompletionRate] = useState("");
  const [minimumAvailableAmount, setMinimumAvailableAmount] = useState("");
  const [advertisementSort, setAdvertisementSort] = useState<AdvertisementSort>("none");
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("ongoing");
  const [adStatusFilter, setAdStatusFilter] = useState<"active" | "inactive" | "history">("active");
  const [profileView, setProfileView] = useState<"overview" | "paymentMethods" | "p2pSettings" | "notifications" | "blockedUsers" | "preferredMerchants">("overview");
  const [fiatPickerVisible, setFiatPickerVisible] = useState(false);
  const [fiatSearch, setFiatSearch] = useState("");
  const [advancedFiltersVisible, setAdvancedFiltersVisible] = useState(false);
  const [expressPayAmount, setExpressPayAmount] = useState("");
  const [expressReceiveAmount, setExpressReceiveAmount] = useState("");
  const [blockTradeAmount, setBlockTradeAmount] = useState("");
  const [blockTradeQuantity, setBlockTradeQuantity] = useState("");
  const [blockTradePrice, setBlockTradePrice] = useState("");
  const [blockTradeMinimum, setBlockTradeMinimum] = useState("");
  const [blockTradeMaximum, setBlockTradeMaximum] = useState("");
  const [blockTradePricingMode, setBlockTradePricingMode] = useState<"fixed" | "floating" | "negotiated">("negotiated");
  const [expressQuote, setExpressQuote] = useState<ExpressQuote | null>(null);
  const [expressQuoteRemainingMs, setExpressQuoteRemainingMs] = useState<number | null>(null);
  const [ads, setAds] = useState<P2PAd[]>([]);
  const [myAds, setMyAds] = useState<P2PAd[]>([]);
  const [trades, setTrades] = useState<P2PTrade[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [assets, setAssets] = useState<P2PAsset[]>([]);
  const [fiatCurrencies, setFiatCurrencies] = useState<string[]>([]);
  const [methodTypes, setMethodTypes] = useState<string[]>([]);
  const [paymentMethodRegistry, setPaymentMethodRegistry] = useState<PaymentMethodRegistryEntry[]>([]);
  const [campaign, setCampaign] = useState<P2PCampaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preferenceLoadError, setPreferenceLoadError] = useState("");
  const [modal, setModal] = useState<"openTrade" | "createAd" | "paymentMethod" | null>(null);
  const [selectedAd, setSelectedAd] = useState<P2PAd | null>(null);
  const [tradeAmount, setTradeAmount] = useState("");
  const [tradePaymentMethod, setTradePaymentMethod] = useState("");
  const [adForm, setAdForm] = useState<AdForm>(() => ({ ...initialAdForm, fiat_currency: prefersNgn ? "NGN" : "" }));
  const [paymentForm, setPaymentForm] = useState<PaymentForm>(() => ({ ...initialPaymentForm, fiat_currency: prefersNgn ? "NGN" : "" }));
  const [adError, setAdError] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const [paymentReturnToAd, setPaymentReturnToAd] = useState(false);
  const [activeTrade, setActiveTrade] = useState<P2PTrade | null>(null);
  const [tradeMessages, setTradeMessages] = useState<P2PMessage[]>([]);
  const [chatMessage, setChatMessage] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [paymentProofFile, setPaymentProofFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [paymentProofUploading, setPaymentProofUploading] = useState(false);
  const [pendingBlockTarget, setPendingBlockTarget] = useState<{ userId: string; displayName: string } | null>(null);
  const [pendingReportTarget, setPendingReportTarget] = useState<{ userId: string; displayName: string } | null>(null);
  const [preferredActionBusyId, setPreferredActionBusyId] = useState("");

  const query = useMemo(() => {
    const params = new URLSearchParams({
      type: tradeSide === "buy" ? "sell" : "buy",
      asset: selectedAsset,
      fiat_currency: fiatCurrency,
      per_page: "30",
    });
    if (paymentMethod !== "All Methods") params.set("payment_method", paymentMethod);
    return params.toString();
  }, [fiatCurrency, paymentMethod, selectedAsset, tradeSide]);

  const loadP2P = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError("");
    let publicLoadFailed = false;
    try {
      try {
        const [metaPayload, adPayload] = await Promise.all([
          requestPublic<unknown>(`/api/p2p/meta?fiat_currency=${encodeURIComponent(fiatCurrency)}`, { method: "GET" }),
          requestPublic<unknown>(`/api/p2p/ads?${query}`, { method: "GET" }),
        ]);
        const meta = unwrapData(metaPayload);
        const nextAssets = Array.isArray(meta.assets)
          ? (meta.assets as Array<Record<string, unknown>>)
              .map((asset) => ({
                symbol: String(asset.symbol ?? "").toUpperCase(),
                name: typeof asset.name === "string" ? asset.name : undefined,
                icon_url: typeof (asset.icon_url ?? asset.icon) === "string" ? String(asset.icon_url ?? asset.icon) : null,
              }))
              .filter((asset) => asset.symbol)
          : [];
        const nextFiat = Array.isArray(meta.fiat_currencies)
          ? meta.fiat_currencies.map((currency) => String(currency).toUpperCase())
          : [];
        const nextMethods = Array.isArray(meta.payment_method_types)
          ? meta.payment_method_types.map((method) => String(method)).filter(Boolean)
          : [];
        const nextRegistry = Array.isArray(meta.payment_method_registry)
          ? meta.payment_method_registry
              .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
              .map((entry) => ({
                method_type: String(entry.method_type ?? ""),
                provider_name: String(entry.provider_name ?? ""),
                display_name: String(entry.display_name ?? ""),
                status: String(entry.status ?? ""),
                provider_approval_status: String(entry.provider_approval_status ?? ""),
              }))
              .filter((entry) => entry.method_type)
          : [];
        const activeCampaign = meta.active_campaign;
        const nextCampaign = activeCampaign && typeof activeCampaign === "object"
          ? activeCampaign as Record<string, unknown>
          : null;
        setAssets(nextAssets);
        setFiatCurrencies(nextFiat);
        setMethodTypes(nextMethods);
        setPaymentMethodRegistry(nextRegistry);
        setCampaign(nextCampaign?.active === true && typeof nextCampaign.title === "string"
          ? {
              title: nextCampaign.title,
              ...(typeof nextCampaign.description === "string" ? { description: nextCampaign.description } : {}),
              ...(typeof nextCampaign.image_url === "string" ? { image_url: nextCampaign.image_url } : {}),
            }
          : null);
        setAds(unwrapList<P2PAd>(adPayload));
      } catch (loadError) {
        publicLoadFailed = true;
        setError(readErrorMessage(loadError, "Unable to load P2P marketplace."));
        setAds([]);
      }

      if (sessionValidationState === "verified") {
        const protectedResults = await Promise.allSettled([
          request<unknown>("/api/p2p/ads/mine", { method: "GET" }),
          request<unknown>("/api/p2p/trades/mine", { method: "GET" }),
          request<unknown>("/api/p2p/payment-methods", { method: "GET" }),
        ]);
        if (protectedResults[0].status === "fulfilled") setMyAds(unwrapList<P2PAd>(protectedResults[0].value));
        if (protectedResults[1].status === "fulfilled") setTrades(unwrapList<P2PTrade>(protectedResults[1].value));
        if (protectedResults[2].status === "fulfilled") setPaymentMethods(unwrapList<PaymentMethod>(protectedResults[2].value));
        const failedRequest = protectedResults.find((result) => result.status === "rejected");
        if (failedRequest?.status === "rejected" && !publicLoadFailed) {
          setError(readErrorMessage(failedRequest.reason, "Unable to load your P2P account data."));
        }
      } else {
        setMyAds([]);
        setTrades([]);
        setPaymentMethods([]);
      }
    } finally {
      setLoading(false);
    }
  }, [query, request, requestPublic, sessionValidationState]);

  useEffect(() => {
    void loadP2P();
  }, [loadP2P]);

  useEffect(() => {
    if (assets.length && !assets.some((asset) => asset.symbol === selectedAsset)) {
      setSelectedAsset(assets[0].symbol);
    }
  }, [assets, selectedAsset]);

  useEffect(() => {
    if (assets.length && !assets.some((asset) => asset.symbol === adForm.asset)) {
      setAdForm((current) => ({ ...current, asset: assets[0].symbol }));
    }
  }, [adForm.asset, assets]);

  useEffect(() => {
    if (fiatCurrencies.length && !fiatCurrencies.includes(fiatCurrency)) {
      setFiatCurrency(prefersNgn && fiatCurrencies.includes("NGN") ? "NGN" : fiatCurrencies[0]);
    }
  }, [fiatCurrency, fiatCurrencies, prefersNgn]);

  useEffect(() => {
    if (fiatCurrencies.length && !fiatCurrencies.includes(adForm.fiat_currency)) {
      setAdForm((current) => ({
        ...current,
        fiat_currency: prefersNgn && fiatCurrencies.includes("NGN") ? "NGN" : fiatCurrencies[0],
        payment_methods: [],
      }));
    }
  }, [adForm.fiat_currency, fiatCurrencies, prefersNgn]);

  useEffect(() => {
    if (fiatCurrencies.length && !fiatCurrencies.includes(paymentForm.fiat_currency)) {
      setPaymentForm((current) => ({
        ...current,
        fiat_currency: prefersNgn && fiatCurrencies.includes("NGN") ? "NGN" : fiatCurrencies[0],
      }));
    }
  }, [fiatCurrencies, paymentForm.fiat_currency, prefersNgn]);

  useEffect(() => {
    if (methodTypes.length && !methodTypes.includes(paymentForm.method_type)) {
      setPaymentForm((current) => ({ ...current, method_type: methodTypes[0] }));
    }
  }, [methodTypes, paymentForm.method_type]);

  useEffect(() => {
    if (!expressQuote) {
      setExpressQuoteRemainingMs(null);
      return;
    }
    const updateRemaining = () => {
      const expiry = Date.parse(expressQuote.expires_at);
      setExpressQuoteRemainingMs(Number.isFinite(expiry) ? Math.max(0, expiry - Date.now()) : 0);
    };
    updateRemaining();
    const interval = setInterval(updateRemaining, 1000);
    return () => clearInterval(interval);
  }, [expressQuote]);

  const availableAssets = useMemo<P2PAsset[]>(
    () => assets,
    [assets],
  );
  const paymentOptions = useMemo(() => ["All Methods", ...methodTypes], [methodTypes]);
  const shownAds = useMemo(() => {
    const filteredAds = ads.filter((ad) => String(ad.asset).toUpperCase() === selectedAsset);
    const amount = Number(amountFilter);
    const minAmount = Number(minimumAvailableAmount);
    const minRate = Number(minimumCompletionRate);
    const visibleAds = filteredAds.filter((ad) => {
      if (verifiedMerchantsOnly && !ad.merchant?.verified_merchant) return false;
      if (minimumCompletionRate && Number.isFinite(minRate) && Number(ad.merchant?.completion_rate ?? 0) < minRate) return false;
      if (minimumAvailableAmount && Number.isFinite(minAmount) && Number(ad.available_amount) < minAmount) return false;
      if (amountFilter.trim() && Number.isFinite(amount) && amount > 0) {
        return amount >= Number(ad.min_limit) && amount <= Number(ad.max_limit);
      }
      return true;
    });
    if (advertisementSort === "none") return visibleAds;
    return [...visibleAds].sort((a, b) => {
      if (advertisementSort === "low") return Number(a.price) - Number(b.price);
      if (advertisementSort === "high") return Number(b.price) - Number(a.price);
      if (advertisementSort === "completion") return Number(b.merchant?.completion_rate ?? 0) - Number(a.merchant?.completion_rate ?? 0);
      return Number(a.payment_time_limit_minutes ?? Number.MAX_SAFE_INTEGER) - Number(b.payment_time_limit_minutes ?? Number.MAX_SAFE_INTEGER);
    });
  }, [ads, amountFilter, minimumAvailableAmount, minimumCompletionRate, selectedAsset, advertisementSort, verifiedMerchantsOnly]);
  const filteredFiatCurrencies = useMemo(
    () => fiatCurrencies.filter((currency) => currency.toLowerCase().includes(fiatSearch.trim().toLowerCase())),
    [fiatCurrencies, fiatSearch],
  );
  const filteredTrades = useMemo(() => {
    if (orderFilter === "ongoing") return trades.filter((trade) => ["pending", "payment_sent", "disputed"].includes(trade.status));
    if (orderFilter === "completed") return trades.filter((trade) => ["released", "completed"].includes(trade.status));
    if (orderFilter === "cancelled") return trades.filter((trade) => trade.status === "cancelled");
    return trades.filter((trade) => ["disputed", "appealed"].includes(trade.status));
  }, [orderFilter, trades]);
  const filteredMyAds = useMemo(() => myAds.filter((ad) => {
    if (adStatusFilter === "active") return ad.status === "active";
    if (adStatusFilter === "inactive") return ad.status === "paused";
    return ["closed", "completed"].includes(String(ad.status));
  }), [adStatusFilter, myAds]);
  const availableMethodsForAd = useMemo(
    () => paymentMethods.filter((method) =>
      method.status !== "disabled" && method.fiat_currency.toUpperCase() === adForm.fiat_currency.toUpperCase(),
    ),
    [adForm.fiat_currency, paymentMethods],
  );
  const userId = String(user?.id ?? "");
  const sessionVerified = sessionValidationState === "verified";
  const applyP2PPreferences = useCallback((
    preferences: P2PPreferences,
    capabilities: { blockTradeEligible: boolean },
  ) => {
    const trading = preferences.trading ?? {};
    if (typeof trading.default_asset === "string" && assets.some((asset) => asset.symbol === trading.default_asset)) {
      setSelectedAsset(trading.default_asset);
    }
    if (typeof trading.default_fiat === "string" && fiatCurrencies.includes(trading.default_fiat)) {
      setFiatCurrency(trading.default_fiat);
    }
    if (trading.default_direction === "buy" || trading.default_direction === "sell") {
      setTradeSide(trading.default_direction);
    }
    if (initialTradingMode) {
      setTradingMode(initialTradingMode === "blockTrade" && !capabilities.blockTradeEligible ? "p2p" : initialTradingMode);
    } else {
      if (trading.default_mode === "p2p" || trading.default_mode === "express") setTradingMode(trading.default_mode);
      if (trading.default_mode === "block_trade") {
        setTradingMode(capabilities.blockTradeEligible ? "blockTrade" : "p2p");
      }
    }
    if (trading.verified_merchants_only === true || trading.verified_merchants_only === false) {
      setVerifiedMerchantsOnly(trading.verified_merchants_only);
    }
    if (trading.advertisement_sort === "best_price") {
      setAdvertisementSort(trading.default_direction === "sell" ? "high" : "low");
    } else if (trading.advertisement_sort === "completion_rate") setAdvertisementSort("completion");
    else if (trading.advertisement_sort === "fastest_settlement") setAdvertisementSort("fastest");
    const preferredMethods = Array.isArray(trading.preferred_payment_methods)
      ? trading.preferred_payment_methods
      : [];
    const preferredMethod = preferredMethods.find((method): method is string => typeof method === "string" && methodTypes.includes(method));
    if (preferredMethod) setPaymentMethod(preferredMethod);
  }, [assets, fiatCurrencies, initialTradingMode, methodTypes]);
  const loadSavedPreferences = useCallback(async () => {
    if (!sessionVerified) return;
    try {
      const saved = await fetchP2PPreferences(request);
      setPreferenceLoadError("");
      applyP2PPreferences(saved, { blockTradeEligible: false });
    } catch (preferenceError) {
      setPreferenceLoadError(readErrorMessage(preferenceError, "Saved P2P preferences could not be loaded."));
    }
  }, [applyP2PPreferences, request, sessionVerified]);
  useEffect(() => {
    void loadSavedPreferences();
  }, [loadSavedPreferences]);
  const requireVerifiedSession = (action: string) => {
    if (sessionVerified) return true;
    setError(`Verify your ExaEarn session before ${action}.`);
    return false;
  };
  const startBlockingUser = (targetUserId: string | number | undefined, displayName: string) => {
    const normalizedId = String(targetUserId ?? "").trim();
    if (!requireVerifiedSession("blocking a P2P counterparty")) return;
    if (!normalizedId) {
      setError("This counterparty cannot be blocked because the P2P service did not provide an account reference.");
      return;
    }
    closeTradeRoom();
    setPendingBlockTarget({ userId: normalizedId, displayName });
    setTab("profile");
    setProfileView("blockedUsers");
  };
  const startReportingUser = (targetUserId: string | number | undefined, displayName: string) => {
    const normalizedId = String(targetUserId ?? "").trim();
    if (!requireVerifiedSession("reporting a P2P counterparty")) return;
    if (!normalizedId) {
      setError("This counterparty cannot be reported because the P2P service did not provide an account reference.");
      return;
    }
    closeTradeRoom();
    setPendingReportTarget({ userId: normalizedId, displayName });
    setTab("profile");
    setProfileView("blockedUsers");
  };
  const addPreferredMerchant = async (merchantId: string | number, displayName: string) => {
    if (!requireVerifiedSession("saving a preferred merchant")) return;
    const id = String(merchantId);
    setPreferredActionBusyId(id);
    setError("");
    try {
      await addPreferredP2PMerchant(request, id);
      setNotice(`${displayName} added to Preferred Merchants.`);
    } catch (preferredError) {
      setError(readErrorMessage(preferredError, "The merchant was not added to your preferred list."));
    } finally {
      setPreferredActionBusyId("");
    }
  };
  const closeModal = () => {
    if (modal === "paymentMethod" && paymentReturnToAd) {
      setPaymentReturnToAd(false);
      setModal("createAd");
      return;
    }
    setModal(null);
  };

  const openTradeComposer = (ad: P2PAd) => {
    if (!requireVerifiedSession("starting a P2P order")) return;
    setSelectedAd(ad);
    setTradeAmount("");
    setTradePaymentMethod(ad.payment_methods?.[0] ?? "");
    setError("");
    setNotice("");
    setModal("openTrade");
  };

  const openTradeRoom = async (trade: P2PTrade) => {
    if (!trade.trade_uuid) return;
    setBusy(true);
    setError("");
    try {
      const [tradePayload, messagePayload] = await Promise.all([
        request<unknown>(`/api/p2p/trades/${trade.trade_uuid}`, { method: "GET" }),
        request<unknown>(`/api/p2p/trades/${trade.trade_uuid}/messages`, { method: "GET" }),
      ]);
      setActiveTrade(readTrade(tradePayload, trade));
      setPaymentProofFile(null);
      setTradeMessages(unwrapList<P2PMessage>(messagePayload));
    } catch (roomError) {
      setError(readErrorMessage(roomError, "Unable to open this P2P order."));
    } finally {
      setBusy(false);
    }
  };

  const refreshTradeRoom = async () => {
    if (!activeTrade?.trade_uuid) return;
    const [tradePayload, messagePayload] = await Promise.all([
      request<unknown>(`/api/p2p/trades/${activeTrade.trade_uuid}`, { method: "GET" }),
      request<unknown>(`/api/p2p/trades/${activeTrade.trade_uuid}/messages`, { method: "GET" }),
    ]);
    setActiveTrade(readTrade(tradePayload, activeTrade));
    setTradeMessages(unwrapList<P2PMessage>(messagePayload));
  };

  const submitTrade = async () => {
    if (!requireVerifiedSession("opening a P2P order")) return;
    if (!selectedAd) return;
    const requestedAmount = Number(tradeAmount);
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
      setError("Enter a valid fiat amount.");
      return;
    }
    if (requestedAmount < Number(selectedAd.min_limit) || requestedAmount > Number(selectedAd.max_limit)) {
      setError(`Amount must be between ${formatAmount(selectedAd.min_limit, 2)} and ${formatAmount(selectedAd.max_limit, 2)} ${selectedAd.fiat_currency}.`);
      return;
    }
    if (!tradePaymentMethod) {
      setError("Choose one of the payment methods on this offer.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const payload = await request<unknown>(`/api/p2p/ads/${selectedAd.id}/trades`, {
        method: "POST",
        body: JSON.stringify({ fiat_amount: tradeAmount.trim(), payment_method: tradePaymentMethod }),
      });
      const openedTrade = readTrade(payload);
      setModal(null);
      setSelectedAd(null);
      setNotice("Order opened. Crypto is held in escrow. Complete payment only using the details shown inside the order.");
      setTab("trades");
      await loadP2P(true);
      if (openedTrade.trade_uuid) await openTradeRoom(openedTrade);
    } catch (openError) {
      setError(readErrorMessage(openError, "Unable to open this P2P order."));
    } finally {
      setBusy(false);
    }
  };

  const updateTrade = async (
    trade: P2PTrade,
    action: "payment-sent" | "release" | "cancel" | "disputes",
    payload: Record<string, unknown> = {},
  ) => {
    if (!requireVerifiedSession("updating a P2P order")) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await request(`/api/p2p/trades/${trade.trade_uuid}/${action}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setNotice("P2P order updated.");
      await loadP2P(true);
      if (activeTrade?.trade_uuid === trade.trade_uuid) await refreshTradeRoom();
    } catch (actionError) {
      setError(readErrorMessage(actionError, "Unable to update this P2P order."));
    } finally {
      setBusy(false);
    }
  };

  const confirmTradeAction = (trade: P2PTrade, action: "payment-sent" | "release" | "cancel" | "disputes") => {
    const copy = {
      "payment-sent": {
        title: "Confirm payment",
        message: "Only continue after you have actually sent the fiat payment to the account shown in this order. False payment claims may restrict your account.",
        label: "I have paid",
      },
      release: {
        title: "Release crypto",
        message: "Release only after you have personally confirmed the fiat has arrived in your real bank or payment account. Screenshots and SMS messages are not proof of receipt.",
        label: "Payment received - release",
      },
      cancel: {
        title: "Cancel order",
        message: "Cancel this P2P order? The server will check whether cancellation is still allowed.",
        label: "Cancel order",
      },
      disputes: {
        title: "Open an appeal",
        message: "Open an appeal for ExaEarn support to review this order and its payment status.",
        label: "Open appeal",
      },
    }[action];
    setConfirmation({
      title: copy.title,
      message: copy.message,
      confirmLabel: copy.label,
      destructive: action === "cancel",
      onConfirm: () => {
        const body = action === "disputes"
          ? { reason: "User opened a P2P order appeal from the mobile order room.", evidence: [] }
          : {};
        void updateTrade(trade, action, body);
      },
    });
  };

  const sendMessage = async () => {
    const message = chatMessage.trim();
    if (!requireVerifiedSession("sending a P2P message")) return;
    if (!activeTrade || !message) return;
    setBusy(true);
    setError("");
    try {
      await request(`/api/p2p/trades/${activeTrade.trade_uuid}/messages`, {
        method: "POST",
        body: JSON.stringify({ message }),
      });
      setChatMessage("");
      await refreshTradeRoom();
    } catch (messageError) {
      setError(readErrorMessage(messageError, "Unable to send your message."));
    } finally {
      setBusy(false);
    }
  };

  const choosePaymentProof = async () => {
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const file = result.assets[0];
      if (!file) return;
      if (file.size !== undefined && file.size > 5 * 1024 * 1024) {
        setError("Payment proof must be 5 MB or smaller.");
        return;
      }
      const allowedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
      if (file.mimeType && !allowedTypes.includes(file.mimeType)) {
        setError("Choose a JPEG, PNG, WebP, or PDF payment proof.");
        return;
      }
      setPaymentProofFile(file);
    } catch (pickerError) {
      setError(readErrorMessage(pickerError, "Unable to choose a payment proof file."));
    }
  };

  const uploadPaymentProof = async () => {
    if (!activeTrade || !paymentProofFile) return;
    setPaymentProofUploading(true);
    setError("");
    try {
      const formData = new FormData();
      if (Platform.OS === "web" && paymentProofFile.file) {
        formData.append("proof", paymentProofFile.file, paymentProofFile.name);
      } else {
        const fileResponse = await fetch(paymentProofFile.uri);
        if (!fileResponse.ok) throw new Error("Unable to read the selected payment proof file.");
        formData.append("proof", await fileResponse.blob(), paymentProofFile.name);
      }
      await request(`/api/p2p/trades/${activeTrade.trade_uuid}/payment-proof`, {
        method: "POST",
        body: formData,
        timeoutMs: 30_000,
      });
      setPaymentProofFile(null);
      setNotice("Payment proof uploaded. The seller must still verify that the payment arrived.");
      await refreshTradeRoom();
    } catch (uploadError) {
      setError(readErrorMessage(uploadError, "Unable to upload payment proof."));
    } finally {
      setPaymentProofUploading(false);
    }
  };

  const createAd = async () => {
    if (!requireVerifiedSession("publishing an advertisement")) return;
    if (!availableAssets.some((asset) => asset.symbol === adForm.asset)) {
      setAdError("Supported assets are not available. Refresh marketplace data before continuing.");
      return;
    }
    if (!fiatCurrencies.includes(adForm.fiat_currency)) {
      setAdError("Choose a fiat currency supported by the P2P service.");
      return;
    }
    const numericFields = [
      ["Price", adForm.price],
      ["Available amount", adForm.available_amount],
      ["Minimum limit", adForm.min_limit],
      ["Maximum limit", adForm.max_limit],
    ] as const;
    const invalidField = numericFields.find(([, value]) => !Number.isFinite(Number(value)) || Number(value) <= 0);
    if (invalidField) {
      setAdError(`${invalidField[0]} must be greater than zero.`);
      return;
    }
    if (Number(adForm.max_limit) < Number(adForm.min_limit)) {
      setAdError("Maximum limit must be greater than or equal to the minimum limit.");
      return;
    }
    if (!adForm.payment_methods.length) {
      setAdError(`Add and select at least one active payment method for ${adForm.fiat_currency}.`);
      return;
    }
    setBusy(true);
    setAdError("");
    try {
      await request("/api/p2p/ads", {
        method: "POST",
        body: JSON.stringify({
          ...adForm,
          asset: adForm.asset.toUpperCase(),
          fiat_currency: adForm.fiat_currency.toUpperCase(),
        }),
      });
      setModal(null);
      setNotice("Your P2P advert has been created.");
      setTab("myAds");
      setAdForm((current) => ({ ...initialAdForm, asset: current.asset, fiat_currency: current.fiat_currency, type: current.type }));
      await loadP2P(true);
    } catch (adSaveError) {
      setAdError(readErrorMessage(adSaveError, "Unable to create your P2P advert."));
    } finally {
      setBusy(false);
    }
  };

  const savePaymentMethod = async () => {
    if (!requireVerifiedSession("saving a payment method")) return;
    const required: Array<[keyof PaymentForm, string]> = [
      ["method_type", "Choose a payment method."],
      ["fiat_currency", "Choose a fiat currency."],
      ["display_name", "Enter a display name."],
      ["bank_name", "Enter the bank or provider name."],
      ["account_name", "Enter the account holder name."],
      ["account_number", "Enter the account number."],
    ];
    const missing = required.find(([key]) => !String(paymentForm[key]).trim());
    if (missing) {
      setPaymentError(missing[1]);
      return;
    }
    if (!methodTypes.includes(paymentForm.method_type) || !fiatCurrencies.includes(paymentForm.fiat_currency)) {
      setPaymentError("Choose a payment method and fiat currency supported by the P2P service.");
      return;
    }
    setBusy(true);
    setPaymentError("");
    try {
      await request("/api/p2p/payment-methods", {
        method: "POST",
        body: JSON.stringify({ ...paymentForm, fiat_currency: paymentForm.fiat_currency.toUpperCase() }),
      });
      setNotice("Payment method saved.");
      setModal(paymentReturnToAd ? "createAd" : null);
      setPaymentReturnToAd(false);
      await loadP2P(true);
    } catch (saveError) {
      setPaymentError(readErrorMessage(saveError, "Unable to save this payment method."));
    } finally {
      setBusy(false);
    }
  };

  const removePaymentMethod = (method: PaymentMethod) => {
    if (!requireVerifiedSession("removing a payment method")) return;
    setConfirmation({
      title: "Remove payment method",
      message: `Remove ${method.display_name || method.method_type}?`,
      confirmLabel: "Remove",
      destructive: true,
      onConfirm: () => {
        void request(`/api/p2p/payment-methods/${method.id}`, { method: "DELETE" })
          .then(async () => {
            setNotice("Payment method removed.");
            await loadP2P(true);
          })
          .catch((removeError: unknown) => setError(readErrorMessage(removeError, "Unable to remove payment method.")));
      },
    });
  };

  const copyValue = async (value: string, label: string) => {
    if (!value || value === "--") return;
    try {
      await Clipboard.setStringAsync(value);
      setNotice(`${label} copied.`);
    } catch {
      setError(`Unable to copy ${label.toLowerCase()}.`);
    }
  };

  const updateAdStatus = async (ad: P2PAd) => {
    if (!requireVerifiedSession("changing an advertisement")) return;
    const action = ad.status === "active" ? "pause" : "resume";
    setBusy(true);
    setError("");
    try {
      await request(`/api/v1/p2p/ads/${ad.id}/${action}`, { method: "POST" });
      setNotice(action === "pause" ? "Advertisement paused." : "Advertisement resumed.");
      await loadP2P(true);
    } catch (statusError) {
      setError(readErrorMessage(statusError, "Unable to update this advertisement."));
    } finally {
      setBusy(false);
    }
  };

  const closeTradeRoom = () => {
    setActiveTrade(null);
    setPaymentProofFile(null);
    setChatMessage("");
  };

  const renderAdCard = (ad: P2PAd, actionLabel: string, onPress?: () => void, manage = false) => (
    <View key={String(ad.id)} style={styles.card}>
      <View style={styles.cardTopRow}>
        <View style={styles.merchantBadge}>
          <Text style={styles.merchantInitial}>{String(ad.merchant?.name || "?").trim().slice(0, 1).toUpperCase()}</Text>
        </View>
        <View style={styles.merchantDetails}>
          <Text style={styles.cardTitle}>{ad.merchant?.name || "P2P Merchant"}</Text>
          <Text style={styles.mutedText}>
            {ad.merchant?.verified_merchant ? "Verified merchant" : ad.merchant?.email_verified ? "Email verified" : "Community advertiser"}
            {typeof ad.merchant?.completed_trades === "number" ? ` · ${ad.merchant.completed_trades} orders` : ""}
            {typeof ad.merchant?.completion_rate === "number" ? ` · ${formatAmount(ad.merchant.completion_rate, 1)}%` : ""}
          </Text>
        </View>
        <Text style={[styles.typeBadge, ad.type === "sell" ? styles.sellBadge : styles.buyBadge]}>{ad.type.toUpperCase()}</Text>
      </View>
      <View style={styles.adMetrics}>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Price</Text>
          <Text style={styles.metricValue}>{formatAmount(ad.price, 4)} {ad.fiat_currency}</Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Available</Text>
          <Text style={styles.metricValue}>{formatAmount(ad.available_amount)} {ad.asset}</Text>
        </View>
        <View style={styles.metricCell}>
          <Text style={styles.metricLabel}>Limits</Text>
          <Text style={styles.metricValueSmall}>
            {formatAmount(ad.min_limit, 2)} - {formatAmount(ad.max_limit, 2)} {ad.fiat_currency}
          </Text>
        </View>
      </View>
      <View style={styles.badgesRow}>
        {(ad.payment_methods ?? []).map((method) => <View key={method} style={styles.methodBadge}><Text style={styles.methodBadgeText}>{method}</Text></View>)}
      </View>
      {ad.payment_time_limit_minutes ? <Text style={styles.mutedText}>Payment window · {ad.payment_time_limit_minutes} min</Text> : null}
      {ad.terms_of_trade ? <Text style={styles.termsText} numberOfLines={2}>{ad.terms_of_trade}</Text> : null}
      {onPress ? (
        <AnimatedPressable disabled={!sessionVerified || busy} onPress={onPress} style={[styles.primaryButton, !sessionVerified ? styles.disabledAction : null]}>
          <Text style={styles.primaryButtonText}>{actionLabel} {ad.asset}</Text>
        </AnimatedPressable>
      ) : null}
      {!manage && ad.merchant?.id != null && String(ad.merchant.id) !== userId ? (
        <>
          <View style={styles.buttonRow}>
          <AnimatedPressable
            disabled={!sessionVerified || preferredActionBusyId === String(ad.merchant.id)}
            onPress={() => {
              const merchantId = ad.merchant?.id;
              if (merchantId != null) void addPreferredMerchant(merchantId, ad.merchant?.name || "P2P Merchant");
            }}
            style={[styles.secondaryButton, styles.flexButton, !sessionVerified ? styles.disabledAction : null]}
          >
            <Text style={styles.secondaryButtonText}>{preferredActionBusyId === String(ad.merchant.id) ? "Saving…" : "Prefer merchant"}</Text>
          </AnimatedPressable>
          <AnimatedPressable disabled={!sessionVerified} onPress={() => startBlockingUser(ad.merchant?.id, ad.merchant?.name || "P2P counterparty")} style={[styles.secondaryButton, styles.flexButton, !sessionVerified ? styles.disabledAction : null]}>
            <Text style={styles.secondaryButtonText}>Block user</Text>
          </AnimatedPressable>
          </View>
          <View style={styles.buttonRow}>
          <AnimatedPressable disabled={!sessionVerified} onPress={() => startReportingUser(ad.merchant?.id, ad.merchant?.name || "P2P counterparty")} style={[styles.secondaryButton, styles.flexButton, !sessionVerified ? styles.disabledAction : null]}>
            <Text style={styles.secondaryButtonText}>Report user</Text>
          </AnimatedPressable>
          </View>
        </>
      ) : null}
      {manage ? (
        <View style={styles.buttonRow}>
          {ad.status === "active" || ad.status === "paused" ? (
            <AnimatedPressable disabled={busy} onPress={() => void updateAdStatus(ad)} style={[styles.secondaryButton, styles.flexButton]}>
              <Text style={styles.secondaryButtonText}>{ad.status === "active" ? "Pause ad" : "Resume ad"}</Text>
            </AnimatedPressable>
          ) : null}
          <View style={[styles.secondaryButton, styles.flexButton, styles.disabledAction]}>
            <Text style={styles.secondaryButtonText}>Edit unavailable</Text>
          </View>
        </View>
      ) : null}
    </View>
  );

  const renderTradeCard = (trade: P2PTrade) => {
    const buyer = String(trade.buyer?.id ?? "") === userId;
    const counterparty = buyer ? trade.seller : trade.buyer;
    return (
      <View key={trade.trade_uuid} style={styles.card}>
        <View style={styles.cardTopRow}>
          <View style={styles.tradeAssetIcon}><Ionicons name="swap-horizontal" size={18} color={colors.auric300} /></View>
          <View style={styles.merchantDetails}>
            <Text style={styles.cardTitle}>{formatAmount(trade.crypto_amount)} {trade.asset}</Text>
            <Text style={styles.mutedText}>{buyer ? "Buy order" : "Sell order"} · {trade.trade_uuid}</Text>
          </View>
          <Text style={[styles.statusBadge, trade.status === "released" ? styles.statusDone : null]}>{trade.status.replaceAll("_", " ")}</Text>
        </View>
        <Text style={styles.tradeSummary}>
          {formatAmount(trade.fiat_amount, 2)} {trade.fiat_currency} · {trade.payment_method}
        </Text>
        <Text style={styles.mutedText}>Created {formatDate(trade.created_at)}</Text>
        <View style={styles.buttonRow}>
          <AnimatedPressable disabled={!sessionVerified || busy} onPress={() => void openTradeRoom(trade)} style={[styles.secondaryButton, styles.flexButton, !sessionVerified ? styles.disabledAction : null]}>
            <Text style={styles.secondaryButtonText}>Order details</Text>
          </AnimatedPressable>
          {counterparty?.id != null ? (
            <AnimatedPressable disabled={!sessionVerified || busy} onPress={() => startBlockingUser(counterparty.id, counterparty.name || "P2P counterparty")} style={[styles.secondaryButton, styles.flexButton, !sessionVerified ? styles.disabledAction : null]}>
              <Text style={styles.secondaryButtonText}>Block user</Text>
            </AnimatedPressable>
          ) : null}
          {buyer && trade.status === "pending" ? (
            <AnimatedPressable disabled={busy} onPress={() => confirmTradeAction(trade, "payment-sent")} style={[styles.primaryButton, styles.flexButton]}>
              <Text style={styles.primaryButtonText}>I have paid</Text>
            </AnimatedPressable>
          ) : null}
          {!buyer && trade.status === "payment_sent" ? (
            <AnimatedPressable disabled={busy} onPress={() => confirmTradeAction(trade, "release")} style={[styles.primaryButton, styles.flexButton, styles.releaseButton]}>
              <Text style={styles.primaryButtonText}>Verify & release</Text>
            </AnimatedPressable>
          ) : null}
        </View>
        {counterparty?.id != null ? (
          <AnimatedPressable disabled={!sessionVerified || busy} onPress={() => startReportingUser(counterparty.id, counterparty.name || "P2P counterparty")} style={[styles.secondaryButton, !sessionVerified ? styles.disabledAction : null]}>
            <Text style={styles.secondaryButtonText}>Report user</Text>
          </AnimatedPressable>
        ) : null}
      </View>
    );
  };

  const renderPicker = (label: string, options: string[], selected: string, onSelect: (value: string) => void) => (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {options.map((option) => (
          <ChoiceChip key={option} label={option} selected={selected === option} onPress={() => onSelect(option)} />
        ))}
      </ScrollView>
    </View>
  );

  const orderMetadata = activeTrade?.metadata ?? {};
  const paymentDetails = (orderMetadata.seller_payment_details && typeof orderMetadata.seller_payment_details === "object"
    ? orderMetadata.seller_payment_details
    : {}) as Record<string, unknown>;
  const paymentProof = (orderMetadata.payment_proof && typeof orderMetadata.payment_proof === "object"
    ? orderMetadata.payment_proof
    : {}) as Record<string, unknown>;
  const isBuyer = String(activeTrade?.buyer?.id ?? "") === userId;
  const canMarkPaid = isBuyer && activeTrade?.status === "pending";
  const canRelease = !isBuyer && activeTrade?.status === "payment_sent";
  const canCancel = activeTrade?.status === "pending";
  const canDispute = activeTrade ? ["pending", "payment_sent"].includes(activeTrade.status) : false;
  const activeCounterparty = activeTrade ? (isBuyer ? activeTrade.seller : activeTrade.buyer) : undefined;
  const completedOrders = trades.filter((trade) => ["released", "completed"].includes(trade.status)).length;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.modeHeader}>
        <AnimatedPressable accessibilityLabel="Back" onPress={onBack} style={styles.iconButton}>
          <Ionicons name="arrow-back" size={20} color={colors.violetText} />
        </AnimatedPressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeTabs}>
          {([
            ["express", "Express"],
            ["p2p", "P2P"],
            ["blockTrade", "Block Trade"],
          ] as const).map(([key, label]) => (
            <AnimatedPressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: tradingMode === key }}
              onPress={() => { setTradingMode(key); setTab("market"); }}
              style={[styles.modeTab, tradingMode === key ? styles.modeTabActive : null]}
            >
              <Text style={[styles.modeTabText, tradingMode === key ? styles.modeTabTextActive : null]}>{label}</Text>
            </AnimatedPressable>
          ))}
        </ScrollView>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={`Fiat currency ${fiatCurrency}; choose currency`}
          onPress={() => { setFiatSearch(""); setFiatPickerVisible(true); }}
          style={styles.currencyButton}
        >
          <Text style={styles.currencyButtonText}>{fiatCurrency || "—"}</Text>
          <Ionicons name="chevron-down" size={14} color={colors.auric300} />
        </AnimatedPressable>
      </View>

      {campaign ? (
        <View style={styles.campaignBanner}>
          {campaign.image_url
            ? <Image source={{ uri: campaign.image_url }} style={styles.campaignImage} accessibilityLabel="P2P campaign artwork" />
            : <Ionicons name="megaphone-outline" size={18} color={colors.auric300} />}
          <View style={styles.campaignCopy}>
            <Text numberOfLines={1} style={styles.campaignTitle}>{campaign.title}</Text>
            {campaign.description ? <Text numberOfLines={1} style={styles.mutedText}>{campaign.description}</Text> : null}
          </View>
        </View>
      ) : null}

      <View style={styles.securityStrip}>
        <Ionicons name="shield-checkmark-outline" size={15} color={colors.statusConnectivity} />
        <Text style={styles.securityText}>Keep chats in ExaEarn. Confirm payment in your account before releasing crypto.</Text>
        {onOpenTradingGuidelines ? (
          <AnimatedPressable accessibilityRole="button" onPress={onOpenTradingGuidelines} style={styles.guidelinesLink}>
            <Text style={styles.guidelinesLinkText}>Guidelines</Text>
            <Ionicons name="chevron-forward" size={12} color={colors.auric300} />
          </AnimatedPressable>
        ) : null}
      </View>

      {!sessionVerified ? (
        <View style={styles.sessionStrip}>
          <Ionicons name={hasStoredSession ? "time-outline" : "person-circle-outline"} size={16} color={colors.statusWarning} />
          <Text style={styles.sessionText}>
            {sessionValidationState === "revalidating"
              ? "Verifying saved session. Account actions are paused."
              : sessionValidationState === "offline_cached"
                ? "Reconnect to verify your saved session."
                : "Public market view. Verify your session to trade or manage your P2P account."}
          </Text>
          {hasStoredSession && sessionValidationState !== "signed_out" ? (
            <AnimatedPressable accessibilityLabel="Retry session verification" onPress={retrySessionValidation} style={styles.retryButton}>
              <Text style={styles.retryText}>Retry</Text>
            </AnimatedPressable>
          ) : null}
        </View>
      ) : null}

      {notice ? <View style={styles.notice}><Ionicons name="checkmark-circle" size={17} color="#78d8a8" /><Text style={styles.noticeText}>{notice}</Text></View> : null}
      {error ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={17} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
          <AnimatedPressable accessibilityLabel="Retry P2P request" onPress={() => void loadP2P()} style={styles.retryButton}>
            <Text style={styles.retryText}>Retry</Text>
          </AnimatedPressable>
        </View>
      ) : null}
      {preferenceLoadError && sessionVerified ? (
        <View style={styles.warningPanel}>
          <Ionicons name="information-circle-outline" size={17} color={colors.auric300} />
          <Text style={styles.warningText}>Saved P2P preferences are unavailable; current market filters have not been changed. {preferenceLoadError}</Text>
          <AnimatedPressable accessibilityRole="button" onPress={() => { setTab("profile"); setProfileView("p2pSettings"); }} style={styles.retryButton}>
            <Text style={styles.retryText}>Settings</Text>
          </AnimatedPressable>
        </View>
      ) : null}

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentInner}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void loadP2P()} tintColor={colors.auric300} />}
        keyboardShouldPersistTaps="handled"
      >
        {tab === "market" && tradingMode === "p2p" ? (
          <>
            <View style={styles.marketControls}>
              <View style={styles.segmentRow}>
                <SegmentedButton label="Buy" selected={tradeSide === "buy"} onPress={() => setTradeSide("buy")} tone="green" />
                <SegmentedButton label="Sell" selected={tradeSide === "sell"} onPress={() => setTradeSide("sell")} tone="red" />
                <AnimatedPressable accessibilityLabel="Refresh marketplace" disabled={loading} onPress={() => void loadP2P()} style={styles.refreshButton}>
                  {loading ? <ActivityIndicator size="small" color={colors.auric300} /> : <Ionicons name="refresh" size={17} color={colors.violetText} />}
                </AnimatedPressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterToolbar}>
                {availableAssets.map((asset) => (
                  <ChoiceChip key={asset.symbol} label={asset.symbol} selected={selectedAsset === asset.symbol} onPress={() => setSelectedAsset(asset.symbol)} />
                ))}
                <TextInput
                  accessibilityLabel={`Fiat amount filter in ${fiatCurrency}`}
                  value={amountFilter}
                  onChangeText={setAmountFilter}
                  placeholder="Amount"
                  placeholderTextColor="rgba(245,240,255,0.42)"
                  keyboardType="decimal-pad"
                  style={styles.filterAmountInput}
                />
                {paymentOptions.map((option) => (
                  <ChoiceChip key={option} label={option} selected={paymentMethod === option} onPress={() => setPaymentMethod(option)} />
                ))}
                <AnimatedPressable accessibilityLabel="Advanced P2P filters" onPress={() => setAdvancedFiltersVisible(true)} style={styles.filterIconButton}>
                  <Ionicons name="options-outline" size={17} color={colors.auric300} />
                </AnimatedPressable>
              </ScrollView>
              <View style={styles.marketActionRow}>
                <Text style={styles.marketIntro}>Escrow-protected trades with ExaEarn users.</Text>
                <AnimatedPressable
                  disabled={!sessionVerified}
                  onPress={() => { if (requireVerifiedSession("publishing an advertisement")) { setAdError(""); setModal("createAd"); } }}
                  style={[styles.postAdButton, !sessionVerified ? styles.disabledAction : null]}
                >
                  <Ionicons name="add" size={17} color="#161019" />
                  <Text style={styles.postAdText}>Post Ad</Text>
                </AnimatedPressable>
              </View>
            </View>
            <SectionTitle title={tradeSide === "buy" ? `Buy ${selectedAsset}` : `Sell ${selectedAsset}`} detail={`${shownAds.length} offers`} />
            {loading && !ads.length ? <View style={styles.skeletonList}><AdSkeleton /><AdSkeleton /><AdSkeleton /></View> : null}
            {!loading && !error && shownAds.length === 0 ? (
              <View style={styles.emptyPanel}>
                <Ionicons name="search-outline" size={30} color={colors.muted} />
                <Text style={styles.emptyTitle}>No ads available</Text>
                <Text style={styles.mutedText}>Try another filter or post an advertisement to increase trading opportunities.</Text>
                <AnimatedPressable disabled={!sessionVerified} onPress={() => { if (requireVerifiedSession("publishing an advertisement")) { setAdError(""); setModal("createAd"); } }} style={[styles.primaryButton, styles.emptyAction, !sessionVerified ? styles.disabledAction : null]}>
                  <Text style={styles.primaryButtonText}>+ Post Ad</Text>
                </AnimatedPressable>
              </View>
            ) : null}
            {shownAds.map((ad) => renderAdCard(ad, tradeSide === "buy" ? "Buy" : "Sell", () => openTradeComposer(ad)))}
          </>
        ) : null}

        {tab === "market" && tradingMode === "express" ? (
          <View style={styles.modePanel}>
            <SectionTitle title="Express" detail="Quick P2P matching" />
            <View style={styles.segmentRow}>
              <SegmentedButton label="Buy" selected={tradeSide === "buy"} onPress={() => setTradeSide("buy")} tone="green" />
              <SegmentedButton label="Sell" selected={tradeSide === "sell"} onPress={() => setTradeSide("sell")} tone="red" />
            </View>
            <FormField label={`You Pay · ${fiatCurrency}`} value={expressPayAmount} onChangeText={setExpressPayAmount} placeholder="Enter amount" keyboardType="decimal-pad" />
            <FormField label={`You Receive · ${selectedAsset}`} value={expressReceiveAmount} onChangeText={setExpressReceiveAmount} placeholder="Available after quote service is connected" keyboardType="decimal-pad" />
            <View style={styles.selectorRow}>
              <AnimatedPressable onPress={() => { setFiatSearch(""); setFiatPickerVisible(true); }} style={styles.modeSelector}>
                <Text style={styles.fieldLabel}>Fiat</Text><Text style={styles.modeSelectorValue}>{fiatCurrency || "—"}  ⌄</Text>
              </AnimatedPressable>
              <View style={styles.modeSelector}>
                <Text style={styles.fieldLabel}>Crypto</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                  {availableAssets.map((asset) => <ChoiceChip key={asset.symbol} label={asset.symbol} selected={selectedAsset === asset.symbol} onPress={() => setSelectedAsset(asset.symbol)} />)}
                </ScrollView>
              </View>
            </View>
            {renderPicker("Payment method", methodTypes, paymentMethod === "All Methods" ? (methodTypes[0] ?? "") : paymentMethod, setPaymentMethod)}
            <View style={styles.quoteSummary}>
              <QuoteRow label="Available balance" value={sessionVerified ? "Not provided by P2P service" : "Verify your session"} />
              <QuoteRow label="Estimated rate" value={expressQuote ? `${expressQuote.rate} ${fiatCurrency}/${selectedAsset}` : "Unavailable"} />
              <QuoteRow label="Applicable fee" value={expressQuote?.fee ?? "Shown when a live quote is available"} />
              <QuoteRow
                label="Quote expires"
                value={!expressQuote
                  ? "No active quote"
                  : expressQuoteRemainingMs === null
                    ? formatDate(expressQuote.expires_at)
                    : expressQuoteRemainingMs > 0
                      ? formatCountdown(expressQuoteRemainingMs)
                      : "Expired"}
              />
            </View>
            <View style={styles.warningPanel}>
              <Ionicons name="information-circle-outline" size={18} color={colors.auric300} />
              <Text style={styles.warningText}>Express matching and quote APIs are not available yet. No rate, fee, or transaction is being simulated.</Text>
            </View>
            <AnimatedPressable disabled style={[styles.primaryButton, styles.disabledAction]}>
              <Text style={styles.primaryButtonText}>Preview transaction · unavailable</Text>
            </AnimatedPressable>
          </View>
        ) : null}

        {tab === "market" && tradingMode === "blockTrade" ? (
          <View style={styles.modePanel}>
            <SectionTitle title="Block Trade" detail="Large-volume trading" />
            <Text style={styles.marketIntro}>Discuss high-volume trades with verified institutional merchants. Minimums and eligibility are set by the platform and will appear here when configured.</Text>
            <View style={styles.segmentRow}>
              <SegmentedButton label="Buy" selected={tradeSide === "buy"} onPress={() => setTradeSide("buy")} tone="green" />
              <SegmentedButton label="Sell" selected={tradeSide === "sell"} onPress={() => setTradeSide("sell")} tone="red" />
            </View>
            {renderPicker("Cryptocurrency", availableAssets.map((asset) => asset.symbol), selectedAsset, setSelectedAsset)}
            <View style={styles.selectorRow}>
              <AnimatedPressable onPress={() => { setFiatSearch(""); setFiatPickerVisible(true); }} style={styles.modeSelector}>
                <Text style={styles.fieldLabel}>Fiat currency</Text><Text style={styles.modeSelectorValue}>{fiatCurrency || "—"}  ⌄</Text>
              </AnimatedPressable>
              <View style={styles.modeSelector}><Text style={styles.fieldLabel}>Trade limits</Text><Text style={styles.modeSelectorValue}>Not configured</Text></View>
            </View>
            <FormField label="Trade amount" value={blockTradeAmount} onChangeText={setBlockTradeAmount} placeholder="Enter amount filter" keyboardType="decimal-pad" />
            {renderPicker("Payment method", methodTypes, paymentMethod === "All Methods" ? (methodTypes[0] ?? "") : paymentMethod, setPaymentMethod)}
            <View style={styles.emptyPanel}>
              <Ionicons name="business-outline" size={25} color={colors.muted} />
              <Text style={styles.emptyTitle}>Institutional marketplace unavailable</Text>
              <Text style={styles.mutedText}>No block-trade ads or verified institutional merchants are supplied by the current API.</Text>
            </View>
            <SectionTitle title="Block Trade advertisement" detail="Draft only" />
            <FormField label={`Available quantity (${selectedAsset})`} value={blockTradeQuantity} onChangeText={setBlockTradeQuantity} placeholder="Not submitted" keyboardType="decimal-pad" />
            {renderPicker("Pricing model", ["fixed", "floating", "negotiated"], blockTradePricingMode, (value) => setBlockTradePricingMode(value as "fixed" | "floating" | "negotiated"))}
            <FormField label={`Target price (${fiatCurrency})`} value={blockTradePrice} onChangeText={setBlockTradePrice} placeholder="Not submitted" keyboardType="decimal-pad" />
            <View style={styles.selectorRow}>
              <View style={styles.flexButton}><FormField label={`Minimum (${fiatCurrency})`} value={blockTradeMinimum} onChangeText={setBlockTradeMinimum} placeholder="Platform-defined" keyboardType="decimal-pad" /></View>
              <View style={styles.flexButton}><FormField label={`Maximum (${fiatCurrency})`} value={blockTradeMaximum} onChangeText={setBlockTradeMaximum} placeholder="Platform-defined" keyboardType="decimal-pad" /></View>
            </View>
            <View style={styles.warningPanel}>
              <Ionicons name="information-circle-outline" size={18} color={colors.auric300} />
              <Text style={styles.warningText}>Quote matching, negotiated pricing, trade limits, merchant eligibility, and ad publishing require dedicated backend support. Draft values are not submitted.</Text>
            </View>
            <View style={styles.buttonRow}>
              <AnimatedPressable disabled style={[styles.secondaryButton, styles.flexButton, styles.disabledAction]}>
                <Text style={styles.secondaryButtonText}>Request a quote · unavailable</Text>
              </AnimatedPressable>
              <AnimatedPressable disabled style={[styles.primaryButton, styles.flexButton, styles.disabledAction]}>
                <Text style={styles.primaryButtonText}>Publish ad · unavailable</Text>
              </AnimatedPressable>
            </View>
          </View>
        ) : null}

        {tab === "trades" ? (
          <>
            <SectionTitle title="Orders" detail={`${trades.length} total`} />
            <View style={styles.segmentRow}>
              {([
                ["ongoing", "Ongoing"],
                ["completed", "Completed"],
                ["cancelled", "Cancelled"],
                ["appealed", "Appealed"],
              ] as const).map(([key, label]) => (
                <AnimatedPressable key={key} onPress={() => setOrderFilter(key)} style={[styles.smallSegment, orderFilter === key ? styles.smallSegmentActive : null]}>
                  <Text style={[styles.smallSegmentText, orderFilter === key ? styles.smallSegmentTextActive : null]}>{label}</Text>
                </AnimatedPressable>
              ))}
            </View>
            {!sessionVerified ? <AccessNotice text="Verify your session to view P2P orders." /> : null}
            {sessionVerified && filteredTrades.length ? filteredTrades.map(renderTradeCard) : sessionVerified ? (
              <View style={styles.emptyPanel}>
                <Ionicons name="receipt-outline" size={30} color={colors.muted} />
                <Text style={styles.emptyTitle}>No {orderFilter} orders</Text>
                <Text style={styles.mutedText}>Orders in this category will appear here.</Text>
              </View>
            ) : null}
          </>
        ) : null}

        {tab === "myAds" ? (
          <>
            <SectionTitle title="Ads" detail={`${myAds.length} total`} />
            <View style={styles.segmentRow}>
              {([
                ["active", "Active"],
                ["inactive", "Inactive"],
                ["history", "History"],
              ] as const).map(([key, label]) => (
                <AnimatedPressable key={key} onPress={() => setAdStatusFilter(key)} style={[styles.smallSegment, adStatusFilter === key ? styles.smallSegmentActive : null]}>
                  <Text style={[styles.smallSegmentText, adStatusFilter === key ? styles.smallSegmentTextActive : null]}>{label}</Text>
                </AnimatedPressable>
              ))}
            </View>
            {!sessionVerified ? <AccessNotice text="Verify your session to manage advertisements." /> : null}
            {sessionVerified && filteredMyAds.length ? filteredMyAds.map((ad) => renderAdCard(ad, "", undefined, true)) : sessionVerified ? (
              <View style={styles.emptyPanel}>
                <Ionicons name="megaphone-outline" size={30} color={colors.muted} />
                <Text style={styles.emptyTitle}>No {adStatusFilter} ads</Text>
                <Text style={styles.mutedText}>Create an advertisement to start trading.</Text>
                <AnimatedPressable disabled={!sessionVerified} onPress={() => { if (requireVerifiedSession("publishing an advertisement")) { setAdError(""); setModal("createAd"); } }} style={[styles.primaryButton, styles.emptyAction]}>
                  <Text style={styles.primaryButtonText}>+ Post Ad</Text>
                </AnimatedPressable>
              </View>
            ) : null}
          </>
        ) : null}

        {tab === "chat" ? (
          <>
            <SectionTitle title="Chat" detail="Order-linked conversations" />
            {!sessionVerified ? <AccessNotice text="Verify your session to view order conversations." /> : null}
            {sessionVerified && trades.length ? trades.map((trade) => (
              <AnimatedPressable key={trade.trade_uuid} onPress={() => void openTradeRoom(trade)} style={styles.chatPreview}>
                <View style={styles.tradeAssetIcon}><Ionicons name="chatbubble-ellipses-outline" size={17} color={colors.auric300} /></View>
                <View style={styles.merchantDetails}>
                  <Text style={styles.cardTitle}>{trade.asset} · {trade.trade_uuid}</Text>
                  <Text style={styles.mutedText}>{trade.status.replaceAll("_", " ")} · {trade.payment_method}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.muted} />
              </AnimatedPressable>
            )) : sessionVerified ? (
              <View style={styles.emptyPanel}>
                <Ionicons name="chatbubble-ellipses-outline" size={28} color={colors.muted} />
                <Text style={styles.emptyTitle}>No conversations</Text>
                <Text style={styles.mutedText}>Order conversations appear here after you start a P2P trade.</Text>
              </View>
            ) : null}
          </>
        ) : null}

        {tab === "profile" ? (
          <>
            {profileView === "overview" ? (
              <>
                <SectionTitle title="P2P Profile" />
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>{user?.name || "ExaEarn user"}</Text>
                  <Text style={styles.mutedText}>{sessionVerified ? "Session verified" : "Session not verified"}</Text>
                  <View style={styles.profileStats}>
                    <QuoteRow label="Orders loaded" value={!sessionVerified ? "—" : loading ? "Loading" : String(trades.length)} />
                    <QuoteRow label="Completed orders" value={!sessionVerified ? "—" : loading ? "Loading" : String(completedOrders)} />
                  </View>
                </View>
                <ProfileAction title="Payment methods" detail="Manage saved receiving accounts" icon="card-outline" onPress={() => setProfileView("paymentMethods")} />
                <ProfileAction title="Merchant Center" detail="Manage your P2P advertisements and trading activity" icon="business-outline" onPress={() => setTab("myAds")} />
                <ProfileAction title="Identity verification" detail="Manage your ExaEarn verification" icon="shield-checkmark-outline" onPress={() => onOpenKyc?.()} />
                <ProfileAction title="Merchant application" detail="Become or track merchant status" icon="business-outline" onPress={() => onOpenMerchantApplication?.()} />
                <ProfileAction title="P2P Settings" detail="Trading preferences, notifications, privacy and safety" icon="settings-outline" onPress={() => setProfileView("p2pSettings")} />
                <ProfileAction title="Blocked Users" detail="Manage restricted P2P counterparties" icon="person-remove-outline" onPress={() => setProfileView("blockedUsers")} />
                <ProfileAction title="Preferred Merchants" detail="Manage trusted merchant discovery preferences" icon="star-outline" onPress={() => setProfileView("preferredMerchants")} />
                <ProfileAction title="Trading guidelines" detail="Trading safety, payments, escrow and appeals" icon="document-text-outline" onPress={onOpenTradingGuidelines} disabled={!onOpenTradingGuidelines} />
                <ProfileAction title="Help & support" detail="Contact ExaEarn support" icon="help-circle-outline" onPress={() => onOpenSupport?.()} />
              </>
            ) : profileView === "paymentMethods" ? (
              <>
                <View style={styles.profileHeader}>
                  <AnimatedPressable accessibilityLabel="Back to P2P profile" onPress={() => setProfileView("overview")} style={styles.smallIconButton}>
                    <Ionicons name="arrow-back" size={17} color={colors.violetText} />
                  </AnimatedPressable>
                  <SectionTitle title="Payment methods" detail="Used for your P2P adverts" />
                </View>
                <Text style={styles.helpText}>Your account number is hidden in this list. It is shared only with a counterparty after an order is opened.</Text>
                {!sessionVerified ? <AccessNotice text="Verify your session to view payment methods." /> : null}
                {sessionVerified ? paymentMethods.map((method) => (
                  <View key={String(method.id)} style={styles.card}>
                    <View style={styles.cardTopRow}>
                      <View style={styles.tradeAssetIcon}><Ionicons name="card-outline" size={17} color={colors.auric300} /></View>
                      <View style={styles.merchantDetails}>
                        <Text style={styles.cardTitle}>{method.display_name || method.method_type}</Text>
                        <Text style={styles.mutedText}>{method.method_type} · {method.fiat_currency}</Text>
                        <Text style={styles.mutedText}>{method.bank_name || "Payment provider"} · {method.account_name || ""}</Text>
                        <Text style={styles.mutedText}>{method.masked_account_number || "Account number saved securely"}</Text>
                      </View>
                      <AnimatedPressable accessibilityLabel="Remove payment method" onPress={() => removePaymentMethod(method)} style={styles.smallIconButton}>
                        <Ionicons name="trash-outline" size={17} color={colors.danger} />
                      </AnimatedPressable>
                    </View>
                    {method.is_default ? <Text style={styles.defaultLabel}>Default payment method</Text> : null}
                  </View>
                )) : null}
                {sessionVerified && !paymentMethods.length ? (
                  <View style={styles.emptyPanel}>
                    <Ionicons name="card-outline" size={30} color={colors.muted} />
                    <Text style={styles.emptyTitle}>No payment methods saved</Text>
                    <Text style={styles.mutedText}>{methodTypes.length ? "Add a receiving account before publishing an advert." : "Payment methods are unavailable until provider approval is complete."}</Text>
                  </View>
                ) : null}
                {sessionVerified && methodTypes.length ? (
                  <AnimatedPressable onPress={() => { setPaymentError(""); setPaymentReturnToAd(false); setPaymentForm({ ...initialPaymentForm, fiat_currency: fiatCurrency, method_type: methodTypes[0] ?? "" }); setModal("paymentMethod"); }} style={styles.primaryButton}>
                    <Ionicons name="add" size={17} color="#171018" /><Text style={styles.primaryButtonText}>Add payment method</Text>
                  </AnimatedPressable>
                ) : null}
                {!methodTypes.length && paymentMethodRegistry.length ? (
                  <View style={styles.emptyInline}>
                    {paymentMethodRegistry.filter((entry) => entry.status !== "ACTIVE" || entry.provider_approval_status !== "APPROVED").map((entry) => (
                      <Text key={entry.method_type} style={styles.mutedText}>
                        {entry.display_name || entry.provider_name} · {entry.provider_approval_status !== "APPROVED" ? "Awaiting provider approval" : entry.status === "TEMPORARILY_UNAVAILABLE" ? "Temporarily unavailable" : entry.status === "RESTRICTED" ? "Restricted" : "Disabled"}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </>
            ) : profileView === "p2pSettings" ? (
              <P2PSettingsScreen
                fontsReady={fontsReady}
                assets={assets.map((asset) => asset.symbol)}
                fiatCurrencies={fiatCurrencies}
                paymentMethods={methodTypes}
                onBack={() => setProfileView("overview")}
                onOpenNotifications={() => setProfileView("notifications")}
                onOpenBlockedUsers={() => setProfileView("blockedUsers")}
                onOpenPreferredMerchants={() => setProfileView("preferredMerchants")}
                onOpenSecurity={() => onOpenSecurity?.()}
                onOpenSupport={() => onOpenSupport?.()}
                onOpenTradingGuidelines={() => onOpenTradingGuidelines?.()}
                onPreferencesLoaded={applyP2PPreferences}
              />
            ) : profileView === "notifications" ? (
              <P2PNotificationsScreen
                fontsReady={fontsReady}
                onBack={() => setProfileView("p2pSettings")}
              />
            ) : profileView === "blockedUsers" ? (
              <BlockedUsersScreen
                fontsReady={fontsReady}
                onBack={() => setProfileView("p2pSettings")}
                initialBlockTarget={pendingBlockTarget}
                onInitialBlockTargetConsumed={() => setPendingBlockTarget(null)}
                initialReportTarget={pendingReportTarget}
                onInitialReportTargetConsumed={() => setPendingReportTarget(null)}
              />
            ) : (
              <PreferredMerchantsScreen fontsReady={fontsReady} onBack={() => setProfileView("p2pSettings")} />
            )}
          </>
        ) : null}

      </ScrollView>

      <View style={[styles.bottomNavigation, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        {([
          ["market", "P2P", "people-outline"],
          ["trades", "Orders", "receipt-outline"],
          ["myAds", "Ads", "megaphone-outline"],
          ["chat", "Chat", "chatbubble-ellipses-outline"],
          ["profile", "Profile", "person-outline"],
        ] as const).map(([key, label, icon]) => (
          <AnimatedPressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === key }}
            onPress={() => setTab(key)}
            style={styles.bottomNavItem}
          >
            <Ionicons name={icon} size={19} color={tab === key ? colors.auric300 : colors.muted} />
            <Text style={[styles.bottomNavText, tab === key ? styles.bottomNavTextActive : null]}>{label}</Text>
          </AnimatedPressable>
        ))}
      </View>

      <Modal visible={modal !== null} transparent animationType="slide" onRequestClose={() => !busy && closeModal()}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, fontsReady ? { fontFamily: fonts.display } : null]}>
                {modal === "openTrade" ? "Open P2P Order" : modal === "createAd" ? "Create P2P Ad" : "Add Payment Method"}
              </Text>
              <AnimatedPressable disabled={busy} accessibilityLabel="Close" onPress={closeModal} style={styles.smallIconButton}>
                <Ionicons name="close" size={20} color={colors.violetText} />
              </AnimatedPressable>
            </View>
            <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalBodyContent} keyboardShouldPersistTaps="handled">
              {modal === "openTrade" && selectedAd ? (
                <>
                  <Text style={styles.modalIntro}>
                    {selectedAd.asset} at {formatAmount(selectedAd.price, 4)} {selectedAd.fiat_currency} · Limits {formatAmount(selectedAd.min_limit, 2)}–{formatAmount(selectedAd.max_limit, 2)} {selectedAd.fiat_currency}
                  </Text>
                  <FormField label={`Fiat amount (${selectedAd.fiat_currency})`} value={tradeAmount} onChangeText={setTradeAmount} placeholder={`${selectedAd.min_limit} - ${selectedAd.max_limit}`} keyboardType="decimal-pad" />
                  {renderPicker("Payment method", selectedAd.payment_methods ?? [], tradePaymentMethod, setTradePaymentMethod)}
                  <View style={styles.warningPanel}>
                    <Ionicons name="shield-checkmark" size={18} color={colors.auric300} />
                    <Text style={styles.warningText}>ExaEarn escrow holds the crypto while you complete payment. Pay only to the account shown inside the order.</Text>
                  </View>
                </>
              ) : null}

              {modal === "createAd" ? (
                <>
                  {renderPicker("Advert type", ["sell", "buy"], adForm.type, (value) => setAdForm((current) => ({ ...current, type: value as TradeSide })))}
                  {renderPicker("Asset", availableAssets.map((asset) => asset.symbol), adForm.asset, (value) => setAdForm((current) => ({ ...current, asset: value })))}
                  <AnimatedPressable onPress={() => { setFiatSearch(""); setFiatPickerVisible(true); }} style={styles.modeSelector}>
                    <Text style={styles.fieldLabel}>Fiat currency</Text><Text style={styles.modeSelectorValue}>{adForm.fiat_currency}  ⌄</Text>
                  </AnimatedPressable>
                  <View style={styles.pricingModeRow}>
                    <Ionicons name="information-circle-outline" size={16} color={colors.statusConnectivity} />
                    <Text style={styles.helpText}>Fixed pricing is supported. Floating pricing is not available in the current API.</Text>
                  </View>
                  <FormField label="Price" value={adForm.price} onChangeText={(value) => setAdForm((current) => ({ ...current, price: value }))} placeholder="1500" keyboardType="decimal-pad" />
                  <FormField label="Available crypto amount" value={adForm.available_amount} onChangeText={(value) => setAdForm((current) => ({ ...current, available_amount: value }))} placeholder="250" keyboardType="decimal-pad" />
                  <FormField label={`Minimum order (${adForm.fiat_currency})`} value={adForm.min_limit} onChangeText={(value) => setAdForm((current) => ({ ...current, min_limit: value }))} placeholder="10000" keyboardType="decimal-pad" />
                  <FormField label={`Maximum order (${adForm.fiat_currency})`} value={adForm.max_limit} onChangeText={(value) => setAdForm((current) => ({ ...current, max_limit: value }))} placeholder="100000" keyboardType="decimal-pad" />
                  {renderPicker("Payment window (minutes)", ["15", "30", "45", "60"], String(adForm.payment_time_limit_minutes), (value) => setAdForm((current) => ({ ...current, payment_time_limit_minutes: Number(value) })))}
                  <Text style={styles.fieldLabel}>Available payment methods</Text>
                  {availableMethodsForAd.length ? availableMethodsForAd.map((method) => {
                    const selected = adForm.payment_methods.includes(method.method_type);
                    return (
                      <AnimatedPressable
                        key={String(method.id)}
                        onPress={() => setAdForm((current) => ({
                          ...current,
                          payment_methods: selected
                            ? current.payment_methods.filter((item) => item !== method.method_type)
                            : [...current.payment_methods, method.method_type],
                        }))}
                        style={[styles.methodSelectRow, selected ? styles.methodSelectRowActive : null]}
                      >
                        <View style={styles.merchantDetails}>
                          <Text style={styles.cardTitle}>{method.display_name || method.method_type}</Text>
                          <Text style={styles.mutedText}>{method.method_type} · {method.account_name || method.masked_account_number}</Text>
                        </View>
                        <Ionicons name={selected ? "checkmark-circle" : "ellipse-outline"} size={20} color={selected ? colors.auric300 : colors.muted} />
                      </AnimatedPressable>
                    );
                  }) : (
                    <View style={styles.emptyInline}>
                      <Text style={styles.mutedText}>No active payment method for {adForm.fiat_currency}.</Text>
                      {methodTypes.length ? (
                        <AnimatedPressable
                          onPress={() => {
                            setPaymentForm({ ...initialPaymentForm, fiat_currency: adForm.fiat_currency, method_type: methodTypes[0] ?? "" });
                            setPaymentError("");
                            setPaymentReturnToAd(true);
                            setModal("paymentMethod");
                          }}
                          style={styles.linkButton}
                        >
                          <Text style={styles.linkButtonText}>Add one</Text>
                        </AnimatedPressable>
                      ) : (
                        <Text style={styles.mutedText}>Provider options are pending approval or unavailable.</Text>
                      )}
                    </View>
                  )}
                  <FormField label="Terms / instructions (optional)" value={adForm.terms_of_trade} onChangeText={(value) => setAdForm((current) => ({ ...current, terms_of_trade: value }))} placeholder="Payment instructions for counterparties" multiline />
                  <FormField label="Region (optional)" value={adForm.region} onChangeText={(value) => setAdForm((current) => ({ ...current, region: value.toUpperCase() }))} placeholder="Country or region code" />
                  <AnimatedPressable onPress={() => setAdForm((current) => ({ ...current, requires_kyc: !current.requires_kyc }))} style={styles.defaultToggle}>
                    <Ionicons name={adForm.requires_kyc ? "checkbox" : "square-outline"} size={20} color={colors.auric300} />
                    <Text style={styles.bodyText}>Require verified identity from counterparties</Text>
                  </AnimatedPressable>
                  {adForm.type === "sell" ? <Text style={styles.helpText}>Sell adverts are checked against your live available wallet balance before publishing.</Text> : null}
                  <View style={styles.adPreview}>
                    <Text style={styles.fieldLabel}>Advertisement preview</Text>
                    <Text style={styles.cardTitle}>{adForm.type.toUpperCase()} {adForm.asset} · {adForm.price || "—"} {adForm.fiat_currency}</Text>
                    <Text style={styles.mutedText}>Limits: {adForm.min_limit || "—"}–{adForm.max_limit || "—"} {adForm.fiat_currency} · Available: {adForm.available_amount || "—"} {adForm.asset}</Text>
                  </View>
                  {adError ? <Text style={styles.errorText}>{adError}</Text> : null}
                </>
              ) : null}

              {modal === "paymentMethod" ? (
                <>
                  {renderPicker("Method", methodTypes, paymentForm.method_type, (value) => setPaymentForm((current) => ({ ...current, method_type: value })))}
                  <AnimatedPressable onPress={() => { setFiatSearch(""); setFiatPickerVisible(true); }} style={styles.modeSelector}>
                    <Text style={styles.fieldLabel}>Fiat currency</Text><Text style={styles.modeSelectorValue}>{paymentForm.fiat_currency}  ⌄</Text>
                  </AnimatedPressable>
                  <FormField label="Display name" value={paymentForm.display_name} onChangeText={(value) => setPaymentForm((current) => ({ ...current, display_name: value }))} placeholder="My bank account" />
                  <FormField label="Bank / provider name" value={paymentForm.bank_name} onChangeText={(value) => setPaymentForm((current) => ({ ...current, bank_name: value }))} placeholder="Bank or payment provider" />
                  <FormField label="Account holder name" value={paymentForm.account_name} onChangeText={(value) => setPaymentForm((current) => ({ ...current, account_name: value }))} placeholder="Name on the account" />
                  <FormField label="Account number" value={paymentForm.account_number} onChangeText={(value) => setPaymentForm((current) => ({ ...current, account_number: value }))} placeholder="Account number" keyboardType="numeric" />
                  <FormField label="Payment note (optional)" value={paymentForm.payment_note} onChangeText={(value) => setPaymentForm((current) => ({ ...current, payment_note: value }))} placeholder="Optional instructions" multiline />
                  <AnimatedPressable onPress={() => setPaymentForm((current) => ({ ...current, is_default: !current.is_default }))} style={styles.defaultToggle}>
                    <Ionicons name={paymentForm.is_default ? "checkbox" : "square-outline"} size={20} color={colors.auric300} />
                    <Text style={styles.bodyText}>Set as default method</Text>
                  </AnimatedPressable>
                  {paymentError ? <Text style={styles.errorText}>{paymentError}</Text> : null}
                </>
              ) : null}
            </ScrollView>
            <View style={styles.modalFooter}>
              <AnimatedPressable disabled={busy} onPress={closeModal} style={[styles.secondaryButton, styles.flexButton]}>
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </AnimatedPressable>
              {modal === "openTrade" ? (
                <AnimatedPressable disabled={!sessionVerified || busy || !tradeAmount || !tradePaymentMethod} onPress={() => void submitTrade()} style={[styles.primaryButton, styles.flexButton, !sessionVerified ? styles.disabledAction : null]}>
                  {busy ? <ActivityIndicator size="small" color="#171018" /> : <Text style={styles.primaryButtonText}>Open Order</Text>}
                </AnimatedPressable>
              ) : modal === "createAd" ? (
                <AnimatedPressable disabled={busy || !sessionVerified} onPress={() => setConfirmation({
                  title: "Publish advertisement",
                  message: `${adForm.type.toUpperCase()} ${adForm.asset} at ${adForm.price || "—"} ${adForm.fiat_currency}. Publish this ad using the selected payment methods?`,
                  confirmLabel: "Publish",
                  onConfirm: () => void createAd(),
                })} style={[styles.primaryButton, styles.flexButton, !sessionVerified ? styles.disabledAction : null]}>
                  {busy ? <ActivityIndicator size="small" color="#171018" /> : <Text style={styles.primaryButtonText}>Review & publish</Text>}
                </AnimatedPressable>
              ) : (
                <AnimatedPressable disabled={busy || !methodTypes.length} onPress={() => void savePaymentMethod()} style={[styles.primaryButton, styles.flexButton, !methodTypes.length ? styles.disabledAction : null]}>
                  {busy ? <ActivityIndicator size="small" color="#171018" /> : <Text style={styles.primaryButtonText}>Save Method</Text>}
                </AnimatedPressable>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={fiatPickerVisible} transparent animationType="slide" onRequestClose={() => setFiatPickerVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, styles.pickerModalCard]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, fontsReady ? { fontFamily: fonts.display } : null]}>Choose fiat currency</Text>
              <AnimatedPressable accessibilityLabel="Close currency picker" onPress={() => setFiatPickerVisible(false)} style={styles.smallIconButton}>
                <Ionicons name="close" size={20} color={colors.violetText} />
              </AnimatedPressable>
            </View>
            <TextInput
              accessibilityLabel="Search fiat currencies"
              value={fiatSearch}
              onChangeText={setFiatSearch}
              placeholder="Search currencies"
              placeholderTextColor="rgba(245,240,255,0.42)"
              style={[styles.input, styles.currencySearch]}
              autoCapitalize="characters"
            />
            <ScrollView style={styles.currencyList} keyboardShouldPersistTaps="handled">
              {filteredFiatCurrencies.map((currency) => (
                <AnimatedPressable
                  key={currency}
                  onPress={() => {
                    setFiatCurrency(currency);
                    setAdForm((current) => ({ ...current, fiat_currency: currency, payment_methods: [] }));
                    setPaymentForm((current) => ({ ...current, fiat_currency: currency }));
                    setExpressQuote(null);
                    setFiatPickerVisible(false);
                  }}
                  style={styles.currencyOption}
                >
                  <Text style={styles.cardTitle}>{currency}</Text>
                  {currency === fiatCurrency ? <Ionicons name="checkmark" size={18} color={colors.auric300} /> : null}
                </AnimatedPressable>
              ))}
              {!filteredFiatCurrencies.length ? <Text style={styles.mutedText}>No supported fiat currencies match your search.</Text> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={advancedFiltersVisible} transparent animationType="slide" onRequestClose={() => setAdvancedFiltersVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, styles.pickerModalCard]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, fontsReady ? { fontFamily: fonts.display } : null]}>Advanced filters</Text>
              <AnimatedPressable accessibilityLabel="Close advanced filters" onPress={() => setAdvancedFiltersVisible(false)} style={styles.smallIconButton}>
                <Ionicons name="close" size={20} color={colors.violetText} />
              </AnimatedPressable>
            </View>
            <View style={styles.modalBodyContent}>
              <AnimatedPressable onPress={() => setVerifiedMerchantsOnly((current) => !current)} style={styles.defaultToggle}>
                <Ionicons name={verifiedMerchantsOnly ? "checkbox" : "square-outline"} size={20} color={colors.auric300} />
                <Text style={styles.bodyText}>Verified merchants only</Text>
              </AnimatedPressable>
              <FormField label="Minimum completion rate (%)" value={minimumCompletionRate} onChangeText={setMinimumCompletionRate} placeholder="Optional" keyboardType="decimal-pad" />
              <FormField label={`Minimum available amount (${selectedAsset})`} value={minimumAvailableAmount} onChangeText={setMinimumAvailableAmount} placeholder="Optional" keyboardType="decimal-pad" />
              <Text style={styles.fieldLabel}>Sort advertisements</Text>
              <View style={styles.segmentRow}>
                <SegmentedButton label="Default" selected={advertisementSort === "none"} onPress={() => setAdvertisementSort("none")} />
                <SegmentedButton label="Lowest" selected={advertisementSort === "low"} onPress={() => setAdvertisementSort("low")} />
                <SegmentedButton label="Highest" selected={advertisementSort === "high"} onPress={() => setAdvertisementSort("high")} />
              </View>
              <View style={styles.segmentRow}>
                <SegmentedButton label="Completion" selected={advertisementSort === "completion"} onPress={() => setAdvertisementSort("completion")} />
                <SegmentedButton label="Fastest settlement" selected={advertisementSort === "fastest"} onPress={() => setAdvertisementSort("fastest")} />
              </View>
              <Text style={styles.helpText}>Merchant activity and fiat amount ranges are filtered only when supplied by the marketplace data.</Text>
            </View>
            <View style={styles.modalFooter}>
              <AnimatedPressable onPress={() => { setVerifiedMerchantsOnly(false); setMinimumCompletionRate(""); setMinimumAvailableAmount(""); setAdvertisementSort("none"); }} style={[styles.secondaryButton, styles.flexButton]}>
                <Text style={styles.secondaryButtonText}>Clear</Text>
              </AnimatedPressable>
              <AnimatedPressable onPress={() => setAdvancedFiltersVisible(false)} style={[styles.primaryButton, styles.flexButton]}>
                <Text style={styles.primaryButtonText}>Apply filters</Text>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(activeTrade)} transparent animationType="slide" onRequestClose={closeTradeRoom}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, styles.orderRoomCard]}>
            <View style={styles.modalHeader}>
              <View style={styles.headerText}>
                <Text style={[styles.modalTitle, fontsReady ? { fontFamily: fonts.display } : null]}>P2P Order</Text>
                <Text style={styles.subtitle}>{activeTrade?.trade_uuid}</Text>
              </View>
              <AnimatedPressable accessibilityLabel="Close order details" onPress={closeTradeRoom} style={styles.smallIconButton}>
                <Ionicons name="close" size={20} color={colors.violetText} />
              </AnimatedPressable>
            </View>
            {activeTrade ? (
              <>
                <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalBodyContent} keyboardShouldPersistTaps="handled">
                  <View style={styles.orderSummary}>
                    <Text style={styles.metricLabel}>Order status</Text>
                    <Text style={styles.orderStatus}>{activeTrade.status.replaceAll("_", " ")}</Text>
                    <Text style={styles.metricValue}>{formatAmount(activeTrade.crypto_amount)} {activeTrade.asset}</Text>
                    <Text style={styles.bodyText}>{formatAmount(activeTrade.fiat_amount, 2)} {activeTrade.fiat_currency} · {activeTrade.payment_method}</Text>
                  </View>
                  <SectionTitle title={isBuyer ? "Pay the seller" : "Payment verification"} />
                  {isBuyer ? (
                    <>
                      <CopyDetail label="Bank / provider" value={String(paymentDetails.bank_name || paymentDetails.display_name || "Details pending")} onCopy={() => void copyValue(String(paymentDetails.bank_name || paymentDetails.display_name || ""), "Bank details")} />
                      <CopyDetail label="Account number" value={String(paymentDetails.account_number || paymentDetails.masked_account_number || "--")} onCopy={() => void copyValue(String(paymentDetails.account_number || ""), "Account number")} />
                      <CopyDetail label="Account name" value={String(paymentDetails.account_name || "--")} onCopy={() => void copyValue(String(paymentDetails.account_name || ""), "Account name")} />
                      {typeof paymentDetails.payment_note === "string" && paymentDetails.payment_note ? <Text style={styles.helpText}>{paymentDetails.payment_note}</Text> : null}
                      <View style={styles.warningPanel}>
                        <Ionicons name="warning-outline" size={18} color={colors.auric300} />
                        <Text style={styles.warningText}>Only pay to the account shown inside this order. Do not rely on details sent outside ExaEarn.</Text>
                      </View>
                    </>
                  ) : (
                    <>
                      <CopyDetail label="Buyer" value={activeTrade.buyer?.name || "Buyer"} />
                      <CopyDetail label="Expected amount" value={`${formatAmount(activeTrade.fiat_amount, 2)} ${activeTrade.fiat_currency}`} />
                      <View style={[styles.warningPanel, styles.dangerPanel]}>
                        <Ionicons name="warning-outline" size={18} color={colors.danger} />
                        <Text style={[styles.warningText, styles.dangerText]}>Check your bank or payment account directly before releasing crypto. Screenshots, SMS alerts, and buyer claims are not proof.</Text>
                      </View>
                    </>
                  )}
                  <View style={styles.proofPanel}>
                    <Text style={styles.cardTitle}>Payment proof</Text>
                    <Text style={styles.mutedText}>Evidence supports review; the seller must still verify the payment independently.</Text>
                    {typeof paymentProof.file_name === "string" ? (
                      <Text style={styles.helpText}>
                        Uploaded: {paymentProof.file_name}{paymentProof.uploaded_at ? ` · ${formatDate(String(paymentProof.uploaded_at))}` : ""}
                      </Text>
                    ) : <Text style={styles.mutedText}>No proof uploaded yet.</Text>}
                    {isBuyer && ["pending", "payment_sent", "disputed"].includes(activeTrade.status) ? (
                      <>
                        <AnimatedPressable disabled={!sessionVerified || paymentProofUploading} onPress={() => void choosePaymentProof()} style={[styles.secondaryButton, !sessionVerified ? styles.disabledAction : null]}>
                          <Text style={styles.secondaryButtonText}>{paymentProofFile?.name || "Choose image or PDF"}</Text>
                        </AnimatedPressable>
                        {paymentProofFile ? (
                          <AnimatedPressable disabled={!sessionVerified || paymentProofUploading} onPress={() => void uploadPaymentProof()} style={[styles.primaryButton, !sessionVerified ? styles.disabledAction : null]}>
                            {paymentProofUploading ? <ActivityIndicator size="small" color="#171018" /> : <Text style={styles.primaryButtonText}>Upload payment proof</Text>}
                          </AnimatedPressable>
                        ) : null}
                      </>
                    ) : null}
                  </View>
                  <CopyDetail label="Payment deadline" value={formatDate(activeTrade.payment_deadline)} />
                  <CopyDetail label="Created" value={formatDate(activeTrade.created_at)} />
                  {activeTrade.completed_at ? <CopyDetail label="Completed" value={formatDate(activeTrade.completed_at)} /> : null}
                  {activeCounterparty?.id != null ? (
                    <>
                      <SectionTitle title="Counterparty safety" />
                      <AnimatedPressable
                        disabled={!sessionVerified}
                        onPress={() => startBlockingUser(activeCounterparty.id, activeCounterparty.name || "P2P counterparty")}
                        style={[styles.secondaryButton, !sessionVerified ? styles.disabledAction : null]}
                      >
                        <Text style={styles.secondaryButtonText}>Block this user</Text>
                      </AnimatedPressable>
                      <AnimatedPressable
                        disabled={!sessionVerified}
                        onPress={() => startReportingUser(activeCounterparty.id, activeCounterparty.name || "P2P counterparty")}
                        style={[styles.secondaryButton, !sessionVerified ? styles.disabledAction : null]}
                      >
                        <Text style={styles.secondaryButtonText}>Report this user</Text>
                      </AnimatedPressable>
                    </>
                  ) : null}

                  <SectionTitle title="Order chat" detail="Keep communication in ExaEarn" />
                  {tradeMessages.length ? tradeMessages.map((message, index) => (
                    <View key={String(message.id ?? index)} style={styles.messageBubble}>
                      <Text style={styles.messageSender}>{message.sender?.name || "System"}</Text>
                      <Text style={styles.bodyText}>{message.message || "Attachment"}</Text>
                    </View>
                  )) : <Text style={styles.mutedText}>No messages yet.</Text>}
                  <View style={styles.chatComposer}>
                    <TextInput
                      accessibilityLabel="Message your P2P counterparty"
                      value={chatMessage}
                      onChangeText={setChatMessage}
                      placeholder="Type a message"
                      placeholderTextColor="rgba(245,240,255,0.4)"
                      style={[styles.input, styles.chatInput]}
                      maxLength={4000}
                    />
                    <AnimatedPressable disabled={!sessionVerified || busy || !chatMessage.trim()} onPress={() => void sendMessage()} style={[styles.sendButton, !sessionVerified ? styles.disabledAction : null]}>
                      <Ionicons name="send" size={17} color="#171018" />
                    </AnimatedPressable>
                  </View>
                </ScrollView>
                <View style={styles.orderActions}>
                  {canMarkPaid ? <AnimatedPressable disabled={!sessionVerified || busy} onPress={() => confirmTradeAction(activeTrade, "payment-sent")} style={[styles.primaryButton, styles.fullButton, !sessionVerified ? styles.disabledAction : null]}><Text style={styles.primaryButtonText}>I Have Paid</Text></AnimatedPressable> : null}
                  {canRelease ? <AnimatedPressable disabled={!sessionVerified || busy} onPress={() => confirmTradeAction(activeTrade, "release")} style={[styles.primaryButton, styles.fullButton, styles.releaseButton, !sessionVerified ? styles.disabledAction : null]}><Text style={styles.primaryButtonText}>Payment Received - Release</Text></AnimatedPressable> : null}
                  <View style={styles.buttonRow}>
                    {canCancel ? <AnimatedPressable disabled={!sessionVerified || busy} onPress={() => confirmTradeAction(activeTrade, "cancel")} style={[styles.secondaryButton, styles.flexButton, !sessionVerified ? styles.disabledAction : null]}><Text style={styles.secondaryButtonText}>Cancel order</Text></AnimatedPressable> : null}
                    {canDispute ? <AnimatedPressable disabled={!sessionVerified || busy} onPress={() => confirmTradeAction(activeTrade, "disputes")} style={[styles.disputeButton, styles.flexButton, !sessionVerified ? styles.disabledAction : null]}><Text style={styles.disputeButtonText}>Appeal</Text></AnimatedPressable> : null}
                  </View>
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(confirmation)} transparent animationType="fade" onRequestClose={() => setConfirmation(null)}>
        <View style={styles.confirmationOverlay}>
          <View style={styles.confirmationCard}>
            <Text style={[styles.modalTitle, fontsReady ? { fontFamily: fonts.display } : null]}>{confirmation?.title}</Text>
            <Text style={styles.bodyText}>{confirmation?.message}</Text>
            <View style={styles.modalFooter}>
              <AnimatedPressable onPress={() => setConfirmation(null)} style={[styles.secondaryButton, styles.flexButton]}>
                <Text style={styles.secondaryButtonText}>Not now</Text>
              </AnimatedPressable>
              <AnimatedPressable
                onPress={() => {
                  const onConfirm = confirmation?.onConfirm;
                  setConfirmation(null);
                  onConfirm?.();
                }}
                style={[styles.primaryButton, styles.flexButton, confirmation?.destructive ? styles.destructiveButton : null]}
              >
                <Text style={[styles.primaryButtonText, confirmation?.destructive ? styles.destructiveButtonText : null]}>{confirmation?.confirmLabel}</Text>
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function QuoteRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.quoteRow}>
      <Text style={styles.mutedText}>{label}</Text>
      <Text style={styles.quoteValue}>{value}</Text>
    </View>
  );
}

function AccessNotice({ text }: { text: string }) {
  return (
    <View style={styles.accessNotice}>
      <Ionicons name="lock-closed-outline" size={17} color={colors.statusWarning} />
      <Text style={styles.mutedText}>{text}</Text>
    </View>
  );
}

function ProfileAction({
  title,
  detail,
  icon,
  onPress,
  disabled = false,
}: {
  title: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  disabled?: boolean;
}) {
  const content = (
    <>
      <View style={styles.tradeAssetIcon}><Ionicons name={icon} size={17} color={colors.auric300} /></View>
      <View style={styles.merchantDetails}>
        <Text style={styles.cardTitle}>{title}</Text>
        <Text style={styles.mutedText}>{detail}</Text>
      </View>
      <Ionicons name={disabled ? "lock-closed-outline" : "chevron-forward"} size={16} color={colors.muted} />
    </>
  );

  return disabled ? (
    <View style={[styles.profileAction, styles.disabledAction]}>{content}</View>
  ) : (
    <AnimatedPressable onPress={onPress} style={styles.profileAction}>{content}</AnimatedPressable>
  );
}

function AdSkeleton() {
  return (
    <View style={styles.skeletonCard} accessibilityLabel="Loading advertisement">
      <View style={styles.skeletonHeader}>
        <View style={styles.skeletonAvatar} />
        <View style={styles.skeletonMerchant}>
          <View style={styles.skeletonLine} />
          <View style={[styles.skeletonLine, styles.skeletonLineShort]} />
        </View>
      </View>
      <View style={styles.skeletonMetrics}>
        <View style={styles.skeletonLine} />
        <View style={styles.skeletonLine} />
        <View style={styles.skeletonLine} />
      </View>
      <View style={[styles.skeletonLine, styles.skeletonAction]} />
    </View>
  );
}

function CopyDetail({ label, value, onCopy }: { label: string; value: string; onCopy?: () => void }) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailText}>
        <Text style={styles.metricLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
      {onCopy && value !== "--" ? (
        <AnimatedPressable accessibilityLabel={`Copy ${label}`} onPress={onCopy} style={styles.copyButton}>
          <Ionicons name="copy-outline" size={15} color={colors.auric300} />
        </AnimatedPressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cosmic950 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  modeHeader: { width: "100%", maxWidth: 960, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)" },
  modeTabs: { flexDirection: "row", alignItems: "center", gap: 3, paddingRight: 4 },
  modeTab: { minHeight: 38, justifyContent: "center", paddingHorizontal: 9, borderBottomWidth: 2, borderBottomColor: "transparent" },
  modeTabActive: { borderBottomColor: colors.auric300 },
  modeTabText: { color: colors.muted, fontSize: 12, fontFamily: fonts.medium },
  modeTabTextActive: { color: colors.violetText, fontFamily: fonts.semibold },
  currencyButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: 38, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.04)" },
  currencyButtonText: { color: colors.violetText, fontSize: 11, fontFamily: fonts.semibold },
  campaignBanner: { flexDirection: "row", alignItems: "center", gap: 9, marginHorizontal: 12, marginTop: 8, paddingHorizontal: 11, paddingVertical: 9, borderRadius: 11, borderWidth: 1, borderColor: "rgba(244,207,126,0.22)", backgroundColor: "rgba(234,185,95,0.08)" },
  campaignCopy: { flex: 1, minWidth: 0 },
  campaignImage: { width: 38, height: 38, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.06)" },
  campaignTitle: { color: colors.violetText, fontSize: 11, fontFamily: fonts.semibold },
  campaignIndicators: { flexDirection: "row", alignItems: "center", gap: 4 },
  campaignIndicatorActive: { width: 10, height: 4, borderRadius: 3, backgroundColor: colors.auric300 },
  campaignIndicator: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.muted },
  securityStrip: { width: "100%", maxWidth: 960, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 7, marginTop: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9, backgroundColor: "rgba(101,169,238,0.08)" },
  securityText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 13, fontFamily: fonts.medium },
  guidelinesLink: { flexDirection: "row", alignItems: "center", gap: 2, paddingVertical: 3, paddingLeft: 4 },
  guidelinesLinkText: { color: colors.auric300, fontSize: 9, fontFamily: fonts.semibold },
  sessionStrip: { width: "100%", maxWidth: 960, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 7, marginTop: 7, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 9, borderWidth: 1, borderColor: "rgba(231,173,79,0.2)", backgroundColor: "rgba(231,173,79,0.07)" },
  sessionText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 13, fontFamily: fonts.body },
  retryButton: { paddingHorizontal: 7, paddingVertical: 4 },
  retryText: { color: colors.auric300, fontSize: 10, fontFamily: fonts.semibold },
  iconButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.045)" },
  headerText: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { color: colors.violetText, fontSize: 20, fontFamily: fonts.display },
  subtitle: { color: colors.muted, fontSize: 11, marginTop: 2, fontFamily: fonts.body },
  escrowPill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: "rgba(244,207,126,0.28)", backgroundColor: "rgba(234,185,95,0.1)" },
  escrowText: { color: colors.auric300, fontSize: 10, fontFamily: fonts.semibold },
  headerActions: { alignItems: "flex-end", paddingHorizontal: 16, paddingBottom: 10 },
  postAdButton: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: colors.auric300, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 9 },
  postAdText: { color: "#171018", fontSize: 12, fontFamily: fonts.semibold },
  tabs: { alignItems: "center", gap: 7, paddingHorizontal: 16, paddingVertical: 9, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  tabButton: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 11, paddingVertical: 9, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.04)" },
  tabButtonActive: { backgroundColor: colors.auric300 },
  tabText: { color: colors.muted, fontSize: 11, fontFamily: fonts.semibold },
  tabTextActive: { color: "#171018" },
  notice: { flexDirection: "row", gap: 8, alignItems: "center", marginHorizontal: 16, marginTop: 10, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: "rgba(82,183,136,0.3)", backgroundColor: "rgba(82,183,136,0.1)" },
  noticeText: { flex: 1, color: "#a7edc8", fontSize: 12, fontFamily: fonts.body },
  errorBanner: { flexDirection: "row", gap: 8, alignItems: "center", marginHorizontal: 16, marginTop: 10, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: "rgba(253,164,175,0.28)", backgroundColor: "rgba(239,90,103,0.1)" },
  errorText: { flex: 1, color: colors.danger, fontSize: 12, fontFamily: fonts.medium },
  content: { flex: 1 },
  contentInner: { width: "100%", maxWidth: 960, alignSelf: "center", padding: 12, paddingBottom: 12, gap: 12 },
  skeletonList: { gap: 10 },
  skeletonCard: { gap: 15, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "rgba(25,25,34,0.62)" },
  skeletonHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  skeletonAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.1)" },
  skeletonMerchant: { flex: 1, gap: 7 },
  skeletonMetrics: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  skeletonLine: { width: "42%", height: 9, borderRadius: 5, backgroundColor: "rgba(255,255,255,0.09)" },
  skeletonLineShort: { width: "26%" },
  skeletonAction: { width: "100%", height: 36, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.075)" },
  card: { padding: 14, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(25,25,34,0.88)", gap: 11 },
  marketControls: { gap: 9, padding: 11, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(25,25,34,0.72)" },
  filterToolbar: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
  filterAmountInput: { width: 96, minHeight: 37, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", color: colors.violetText, backgroundColor: "rgba(7,5,15,0.48)", fontSize: 11, fontFamily: fonts.body },
  filterIconButton: { width: 38, height: 37, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "rgba(244,207,126,0.28)", backgroundColor: "rgba(234,185,95,0.08)" },
  refreshButton: { width: 41, height: 41, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.04)" },
  marketActionRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  pricingModeRow: { flexDirection: "row", alignItems: "flex-start", gap: 7 },
  adPreview: { gap: 6, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(7,5,15,0.38)" },
  modePanel: { gap: 13, padding: 14, borderRadius: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(25,25,34,0.78)" },
  selectorRow: { flexDirection: "row", gap: 8 },
  modeSelector: { flex: 1, minWidth: 0, gap: 7, padding: 10, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.035)" },
  modeSelectorValue: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold },
  quoteSummary: { gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(7,5,15,0.38)" },
  quoteRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  quoteValue: { flexShrink: 1, color: colors.violetText, fontSize: 10, textAlign: "right", fontFamily: fonts.medium },
  disabledAction: { opacity: 0.58 },
  smallSegment: { flex: 1, minHeight: 35, alignItems: "center", justifyContent: "center", paddingHorizontal: 5, borderRadius: 9, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.025)" },
  smallSegmentActive: { borderColor: "rgba(244,207,126,0.4)", backgroundColor: "rgba(234,185,95,0.12)" },
  smallSegmentText: { color: colors.muted, fontSize: 9, fontFamily: fonts.medium },
  smallSegmentTextActive: { color: colors.auric300, fontFamily: fonts.semibold },
  profileStats: { gap: 9, marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" },
  profileAction: { flexDirection: "row", alignItems: "center", gap: 10, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(25,25,34,0.72)" },
  profileHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
  chatPreview: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(25,25,34,0.72)" },
  accessNotice: { flexDirection: "row", alignItems: "center", gap: 8, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: "rgba(231,173,79,0.2)", backgroundColor: "rgba(231,173,79,0.06)" },
  bottomNavigation: { width: "100%", maxWidth: 960, alignSelf: "center", flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingTop: 8, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.1)", backgroundColor: colors.cosmic900 },
  bottomNavItem: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, minHeight: 47 },
  bottomNavText: { color: colors.muted, fontSize: 9, fontFamily: fonts.medium },
  bottomNavTextActive: { color: colors.auric300, fontFamily: fonts.semibold },
  marketIntro: { color: colors.muted, fontSize: 12, lineHeight: 18, fontFamily: fonts.body },
  segmentRow: { flexDirection: "row", gap: 8 },
  segmentButton: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.04)" },
  segmentSelected: { borderColor: "rgba(244,207,126,0.56)", backgroundColor: colors.auric300 },
  segmentGreen: { backgroundColor: "#73d6a5", borderColor: "#73d6a5" },
  segmentRed: { backgroundColor: "#f39b9f", borderColor: "#f39b9f" },
  segmentText: { color: colors.muted, fontSize: 13, fontFamily: fonts.semibold, textTransform: "capitalize" },
  segmentTextSelected: { color: "#171018" },
  choiceChip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.11)", backgroundColor: "rgba(255,255,255,0.04)" },
  choiceChipSelected: { borderColor: "rgba(244,207,126,0.48)", backgroundColor: "rgba(234,185,95,0.14)" },
  choiceChipText: { color: colors.muted, fontSize: 11, fontFamily: fonts.medium, textTransform: "capitalize" },
  choiceChipTextSelected: { color: colors.auric300, fontFamily: fonts.semibold },
  field: { gap: 7 },
  fieldLabel: { color: "rgba(245,240,255,0.75)", fontSize: 11, fontFamily: fonts.medium },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.13)", color: colors.violetText, backgroundColor: "rgba(7,5,15,0.48)", fontSize: 13, fontFamily: fonts.body },
  inputMultiline: { minHeight: 78, textAlignVertical: "top" },
  chipRow: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 2 },
  sectionTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 3 },
  sectionTitle: { color: colors.violetText, fontSize: 15, fontFamily: fonts.semibold },
  sectionDetail: { color: colors.muted, fontSize: 10, fontFamily: fonts.body },
  cardTopRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  merchantBadge: { width: 37, height: 37, borderRadius: 19, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(234,185,95,0.16)" },
  merchantInitial: { color: colors.auric300, fontSize: 13, fontFamily: fonts.semibold },
  merchantDetails: { flex: 1, minWidth: 0, gap: 3 },
  cardTitle: { color: colors.violetText, fontSize: 13, fontFamily: fonts.semibold },
  mutedText: { color: colors.muted, fontSize: 10, lineHeight: 15, fontFamily: fonts.body },
  typeBadge: { overflow: "hidden", borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5, fontSize: 9, fontFamily: fonts.semibold },
  sellBadge: { color: "#ffb5b7", backgroundColor: "rgba(239,90,103,0.12)" },
  buyBadge: { color: "#a7edc8", backgroundColor: "rgba(82,183,136,0.12)" },
  adMetrics: { flexDirection: "row", gap: 5, paddingVertical: 8 },
  metricCell: { flex: 1, minWidth: 0, gap: 5 },
  metricLabel: { color: colors.muted, fontSize: 9, fontFamily: fonts.body },
  metricValue: { color: colors.auric300, fontSize: 12, fontFamily: fonts.semibold },
  metricValueSmall: { color: colors.violetText, fontSize: 10, fontFamily: fonts.medium },
  badgesRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  methodBadge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 9, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.04)" },
  methodBadgeText: { color: colors.muted, fontSize: 9, fontFamily: fonts.medium },
  termsText: { color: colors.muted, fontSize: 10, lineHeight: 15, fontFamily: fonts.body },
  primaryButton: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 13, borderRadius: 11, backgroundColor: colors.auric300 },
  primaryButtonText: { color: "#171018", fontSize: 12, fontFamily: fonts.semibold },
  secondaryButton: { minHeight: 42, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", backgroundColor: "rgba(255,255,255,0.045)" },
  secondaryButtonText: { color: colors.violetText, fontSize: 11, fontFamily: fonts.semibold },
  releaseButton: { backgroundColor: "#72d69d" },
  flexButton: { flex: 1 },
  fullButton: { width: "100%" },
  buttonRow: { flexDirection: "row", gap: 8 },
  tradeAssetIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "rgba(234,185,95,0.12)" },
  statusBadge: { maxWidth: 100, overflow: "hidden", color: colors.auric300, backgroundColor: "rgba(234,185,95,0.12)", borderRadius: 9, paddingHorizontal: 8, paddingVertical: 5, fontSize: 9, textTransform: "capitalize", fontFamily: fonts.semibold },
  statusDone: { color: "#a7edc8", backgroundColor: "rgba(82,183,136,0.12)" },
  tradeSummary: { color: colors.violetText, fontSize: 12, fontFamily: fonts.medium },
  emptyPanel: { alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 18, paddingVertical: 30, borderRadius: 16, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.16)", backgroundColor: "rgba(255,255,255,0.025)" },
  emptyTitle: { color: colors.violetText, fontSize: 13, fontFamily: fonts.semibold, textAlign: "center" },
  emptyAction: { alignSelf: "stretch", marginTop: 6 },
  helpText: { color: colors.muted, fontSize: 10, lineHeight: 15, fontFamily: fonts.body },
  smallIconButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  defaultLabel: { color: colors.auric300, fontSize: 10, fontFamily: fonts.semibold },
  modalOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(2,3,8,0.78)" },
  confirmationOverlay: { flex: 1, justifyContent: "center", padding: 22, backgroundColor: "rgba(2,3,8,0.78)" },
  confirmationCard: { gap: 14, padding: 18, borderRadius: 19, borderWidth: 1, borderColor: "rgba(255,255,255,0.13)", backgroundColor: colors.cosmic900 },
  modalCard: { maxHeight: "92%", borderTopLeftRadius: 23, borderTopRightRadius: 23, borderWidth: 1, borderColor: "rgba(255,255,255,0.13)", backgroundColor: colors.cosmic900, overflow: "hidden" },
  pickerModalCard: { paddingBottom: 16 },
  currencySearch: { marginHorizontal: 16, marginTop: 12 },
  currencyList: { maxHeight: 360, marginTop: 6, paddingHorizontal: 16 },
  currencyOption: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 46, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)" },
  orderRoomCard: { flex: 1, maxHeight: "96%", marginTop: 30, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  modalHeader: { flexDirection: "row", alignItems: "center", gap: 10, justifyContent: "space-between", paddingHorizontal: 17, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.09)" },
  modalTitle: { color: colors.violetText, fontSize: 17, fontFamily: fonts.display },
  modalBody: { flexShrink: 1 },
  modalBodyContent: { padding: 16, gap: 13 },
  modalIntro: { color: colors.violetText, fontSize: 12, lineHeight: 18, fontFamily: fonts.medium },
  modalFooter: { flexDirection: "row", gap: 8, padding: 13, paddingBottom: 17, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.09)" },
  warningPanel: { flexDirection: "row", alignItems: "flex-start", gap: 9, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(244,207,126,0.25)", backgroundColor: "rgba(234,185,95,0.1)" },
  warningText: { flex: 1, color: colors.auric300, fontSize: 10, lineHeight: 15, fontFamily: fonts.medium },
  dangerPanel: { borderColor: "rgba(253,164,175,0.28)", backgroundColor: "rgba(239,90,103,0.09)" },
  dangerText: { color: colors.danger },
  methodSelectRow: { flexDirection: "row", alignItems: "center", gap: 9, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  methodSelectRowActive: { borderColor: "rgba(244,207,126,0.48)", backgroundColor: "rgba(234,185,95,0.09)" },
  emptyInline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingVertical: 7 },
  linkButton: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, backgroundColor: "rgba(234,185,95,0.14)" },
  linkButtonText: { color: colors.auric300, fontSize: 11, fontFamily: fonts.semibold },
  bodyText: { color: colors.violetText, fontSize: 11, lineHeight: 16, fontFamily: fonts.body },
  defaultToggle: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  orderSummary: { alignItems: "center", gap: 6, padding: 16, borderRadius: 15, borderWidth: 1, borderColor: "rgba(244,207,126,0.25)", backgroundColor: "rgba(234,185,95,0.08)" },
  proofPanel: { gap: 9, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  orderStatus: { color: colors.auric300, fontSize: 12, fontFamily: fonts.semibold, textTransform: "capitalize" },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.035)" },
  detailText: { flex: 1, gap: 4 },
  detailValue: { color: colors.violetText, fontSize: 11, fontFamily: fonts.semibold },
  copyButton: { width: 31, height: 31, alignItems: "center", justifyContent: "center", borderRadius: 9, borderWidth: 1, borderColor: "rgba(244,207,126,0.22)" },
  messageBubble: { padding: 10, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.06)", gap: 4 },
  messageSender: { color: colors.muted, fontSize: 9, fontFamily: fonts.semibold },
  chatComposer: { flexDirection: "row", gap: 8, alignItems: "center" },
  chatInput: { flex: 1 },
  sendButton: { width: 43, height: 43, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: colors.auric300 },
  orderActions: { gap: 8, paddingHorizontal: 14, paddingVertical: 10, paddingBottom: 16, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.09)" },
  disputeButton: { minHeight: 42, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1, borderColor: "rgba(253,164,175,0.35)", backgroundColor: "rgba(239,90,103,0.08)" },
  disputeButtonText: { color: colors.danger, fontSize: 11, fontFamily: fonts.semibold },
  destructiveButton: { backgroundColor: "rgba(239,90,103,0.16)", borderWidth: 1, borderColor: "rgba(253,164,175,0.35)" },
  destructiveButtonText: { color: colors.danger },
});
