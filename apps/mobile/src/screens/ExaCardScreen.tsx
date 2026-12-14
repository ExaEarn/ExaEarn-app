import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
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
import {
  ExaCard,
  ExaCardActivity,
  ExaCardProduct,
  ExaCardQuote,
  fetchExaCardAuthorizations,
  fetchExaCardProducts,
  fetchExaCardRealtimeReplay,
  fetchExaCardTransactions,
  fetchExaCards,
  freezeExaCard,
  fundExaCard,
  getExaCardDetailsToken,
  issueExaCard,
  quoteExaCardFunding,
  reportExaCardLostOrStolen,
  unloadExaCard,
  unfreezeExaCard,
  updateExaCardControls,
  updateExaCardLimits,
} from "../services/exaCardApi";
import { colors, fonts } from "../theme/colors";

type ExaCardScreenProps = {
  fontsReady: boolean;
  onBack: () => void;
  onOpenTransactions: () => void;
};

const ACTIVITY_FILTERS = ["All", "Completed", "Pending", "Declined"] as const;
const FINAL_AUTHORIZATION_STATUSES = new Set(["DECLINED", "COMPLETED", "CANCELED"]);
const PENDING_ACTIVITY_STATUSES = new Set(["PENDING", "AUTHORIZED", "PROCESSING", "INITIATED"]);
const DECLINED_ACTIVITY_STATUSES = new Set(["DECLINED", "FAILED", "CANCELED"]);

function money(value: unknown, currency = "USD") {
  const numeric = Number(value);
  return `${currency} ${Number.isFinite(numeric) ? numeric.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "0.00"}`;
}

function cardFrozen(card?: ExaCard) {
  return ["FROZEN", "BLOCKED"].includes(String(card?.status || "").toUpperCase());
}

function CardVisual({ card }: { card?: ExaCard }) {
  const status = String(card?.status || "ACTIVE").toUpperCase();
  const frozen = cardFrozen(card);
  const month = card?.expiry_month == null ? "" : String(card.expiry_month).padStart(2, "0");
  const year = card?.expiry_year == null ? "" : String(card.expiry_year).slice(-2);

  return (
    <View style={[styles.cardVisual, frozen ? styles.cardVisualFrozen : null]}>
      <View style={styles.cardTop}>
        <Text style={styles.cardBrand}>EXAEARN</Text>
        <Ionicons name="sparkles" size={19} color="#e8c77e" />
      </View>
      <View style={styles.cardNumberBlock}>
        <View style={styles.chip}>
          <View style={styles.chipLineVertical} />
          <View style={styles.chipLineHorizontal} />
        </View>
        <Text style={styles.cardNumber}>••••  ••••  ••••  {card?.last_four || "----"}</Text>
      </View>
      <View style={styles.cardBottom}>
        <View style={styles.cardholderBlock}>
          <Text style={styles.cardLabel}>Cardholder</Text>
          <Text style={styles.cardholder} numberOfLines={1}>{card?.nickname || "Your name"}</Text>
        </View>
        <View style={styles.expiryBlock}>
          <Text style={styles.cardLabel}>Valid thru</Text>
          <Text style={styles.cardMeta}>{month && year ? `${month}/${year}` : "--/--"}</Text>
        </View>
        <View style={styles.cardTypeBlock}>
          <Text style={styles.cardMeta}>{card?.type || "VIRTUAL"}</Text>
          {card?.network ? <Text style={styles.network}>{card.network}</Text> : null}
        </View>
      </View>
      {frozen ? (
        <View style={styles.frozenOverlay}>
          <Text style={styles.frozenLabel}>{status === "BLOCKED" ? "CARD BLOCKED" : "CARD FROZEN"}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Panel({ title, icon, children }: { title: string; icon?: keyof typeof Ionicons.glyphMap; children: ReactNode }) {
  return (
    <View style={styles.panel}>
      <View style={styles.panelHeading}>
        <Text style={styles.panelTitle}>{title}</Text>
        {icon ? <Ionicons name={icon} size={18} color={colors.auric300} /> : null}
      </View>
      {children}
    </View>
  );
}

function ActivityRow({ item, currency }: { item: ExaCardActivity; currency: string }) {
  const rawAmount = Number(item.billing_amount ?? item.amount ?? 0);
  const credited = String(item.type || "").toUpperCase().includes("FUND") || rawAmount < 0;
  const amountCurrency = item.billing_currency || item.currency || currency;
  const displayDate = item.created_at ? new Date(item.created_at).toLocaleDateString() : "Recently";

  return (
    <View style={styles.activityRow}>
      <View style={styles.activityIcon}>
        <Ionicons name="card-outline" size={16} color={colors.auric300} />
      </View>
      <View style={styles.activityCopy}>
        <Text style={styles.activityMerchant} numberOfLines={1}>
          {item.merchant || (item.type === "AUTHORIZATION" ? "Card authorization" : item.type || "Card activity")}
        </Text>
        <Text style={styles.activityDate}>{displayDate} · {item.status || "Processing"}</Text>
      </View>
      <Text style={[styles.activityAmount, credited ? styles.creditAmount : null]}>
        {credited ? "+" : "-"}{money(Math.abs(rawAmount), amountCurrency)}
      </Text>
    </View>
  );
}

export default function ExaCardScreen({ fontsReady, onBack, onOpenTransactions }: ExaCardScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { request } = useAuth();
  const sequenceRef = useRef(0);
  const [products, setProducts] = useState<ExaCardProduct[]>([]);
  const [cards, setCards] = useState<ExaCard[]>([]);
  const [selectedProduct, setSelectedProduct] = useState("USD_VIRTUAL");
  const [selectedCardUuid, setSelectedCardUuid] = useState("");
  const [transactions, setTransactions] = useState<ExaCardActivity[]>([]);
  const [authorizations, setAuthorizations] = useState<ExaCardActivity[]>([]);
  const [dailyLimit, setDailyLimit] = useState("");
  const [sourceAsset, setSourceAsset] = useState("USD");
  const [amount, setAmount] = useState("50");
  const [unloadAmount, setUnloadAmount] = useState("");
  const [quote, setQuote] = useState<ExaCardQuote | null>(null);
  const [activityFilter, setActivityFilter] = useState<(typeof ACTIVITY_FILTERS)[number]>("All");
  const [sheet, setSheet] = useState<"fund" | "more" | "unload" | "">("");
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activityError, setActivityError] = useState("");
  const [notice, setNotice] = useState("");
  const [realtimeState, setRealtimeState] = useState<"connecting" | "live" | "delayed">("connecting");

  const selectedCard = useMemo(
    () => cards.find((card) => card.card_uuid === selectedCardUuid) || cards[0],
    [cards, selectedCardUuid],
  );
  const product = useMemo(
    () => products.find((item) => item.product_code === selectedProduct) || products.find((item) => item.enabled) || products[0],
    [products, selectedProduct],
  );
  const enabledProducts = useMemo(() => products.filter((item) => item.enabled), [products]);
  const pendingAuthorizations = useMemo(
    () => authorizations.filter((item) => !FINAL_AUTHORIZATION_STATUSES.has(String(item.status || "").toUpperCase())),
    [authorizations],
  );
  const pendingTotal = useMemo(
    () => pendingAuthorizations.reduce((total, item) => total + Number(item.amount || item.billing_amount || 0), 0),
    [pendingAuthorizations],
  );
  const activity = useMemo(() => {
    const combined = [
      ...transactions,
      ...pendingAuthorizations.map((item) => ({
        ...item,
        transaction_uuid: item.authorization_uuid,
        billing_amount: item.amount,
        billing_currency: item.currency,
        type: "AUTHORIZATION",
      })),
    ];
    return combined.sort((left, right) => Date.parse(right.created_at || "") - Date.parse(left.created_at || ""));
  }, [pendingAuthorizations, transactions]);
  const filteredActivity = useMemo(() => activity.filter((item) => {
    if (activityFilter === "All") return true;
    const status = String(item.status || "").toUpperCase();
    if (activityFilter === "Completed") return status === "COMPLETED" || status === "SETTLED";
    if (activityFilter === "Pending") return PENDING_ACTIVITY_STATUSES.has(status);
    return DECLINED_ACTIVITY_STATUSES.has(status);
  }), [activity, activityFilter]);
  const shellWidth = Math.min(width - 24, 680);
  const status = String(selectedCard?.status || "").toUpperCase();
  const frozen = cardFrozen(selectedCard);
  const blocked = ["BLOCKED", "TERMINATED"].includes(status);
  const availableBalance = selectedCard?.balance?.available;
  const totalBalance = selectedCard?.balance?.total ?? availableBalance;

  async function loadCards(preferredCardUuid?: string) {
    setError("");
    try {
      const [productPayload, cardPayload] = await Promise.all([fetchExaCardProducts(request), fetchExaCards(request)]);
      const nextProducts = productPayload.products ?? [];
      const nextCards = Array.isArray(cardPayload) ? cardPayload : [];
      setProducts(nextProducts);
      setCards(nextCards);
      if (preferredCardUuid && nextCards.some((card) => card.card_uuid === preferredCardUuid)) {
        setSelectedCardUuid(preferredCardUuid);
      } else {
        setSelectedCardUuid((current) => nextCards.some((card) => card.card_uuid === current)
          ? current
          : nextCards[0]?.card_uuid || "");
      }
      setSelectedProduct((current) => nextProducts.some((item) => item.product_code === current && item.enabled)
        ? current
        : nextProducts.find((item) => item.enabled)?.product_code || nextProducts[0]?.product_code || "");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load your ExaCard.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCards();
  }, []);

  useEffect(() => {
    if (!selectedCard?.card_uuid) {
      setTransactions([]);
      setAuthorizations([]);
      setActivityError("");
      return;
    }
    let active = true;
    setActivityError("");
    Promise.all([
      fetchExaCardTransactions(request, selectedCard.card_uuid),
      fetchExaCardAuthorizations(request, selectedCard.card_uuid),
    ])
      .then(([nextTransactions, nextAuthorizations]) => {
        if (!active) return;
        setTransactions(Array.isArray(nextTransactions) ? nextTransactions : []);
        setAuthorizations(Array.isArray(nextAuthorizations) ? nextAuthorizations : []);
      })
      .catch((activityLoadError) => {
        if (active) {
          setActivityError(activityLoadError instanceof Error ? activityLoadError.message : "Card activity could not be loaded.");
        }
      });
    return () => {
      active = false;
    };
  }, [request, selectedCard?.card_uuid]);

  useEffect(() => {
    setDailyLimit(selectedCard?.limits?.daily == null ? "" : String(selectedCard.limits.daily));
  }, [selectedCard?.card_uuid, selectedCard?.limits?.daily]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polling = false;

    async function poll() {
      if (polling) return;
      polling = true;
      try {
        const replay = await fetchExaCardRealtimeReplay(request, sequenceRef.current);
        if (!active) return;
        const events = replay.events ?? [];
        sequenceRef.current = Math.max(sequenceRef.current, replay.latest_sequence ?? sequenceRef.current);
        if (replay.reconcile_required) {
          const nextCards = await fetchExaCards(request);
          if (!active) return;
          setCards(Array.isArray(nextCards) ? nextCards : []);
        } else {
          events.forEach((event) => {
            const updatedCard = event.payload?.card;
            if (!updatedCard?.card_uuid) return;
            setCards((current) => current.some((card) => card.card_uuid === updatedCard.card_uuid)
              ? current.map((card) => card.card_uuid === updatedCard.card_uuid ? updatedCard : card)
              : [updatedCard, ...current]);
          });
        }
        setRealtimeState(replay.reconcile_required ? "delayed" : "live");
      } catch {
        if (active) setRealtimeState("delayed");
      } finally {
        polling = false;
        if (active) timer = setTimeout(() => void poll(), 15000);
      }
    }

    void poll();
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        if (timer) clearTimeout(timer);
        void loadCards();
        void poll();
      }
    });
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      subscription.remove();
    };
  }, [request]);

  async function runAction(name: string, action: () => Promise<void>, success: string, preferredCardUuid?: string) {
    setBusy(name);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      await loadCards(preferredCardUuid);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "The card action could not be completed.");
    } finally {
      setBusy("");
    }
  }

  function handleIssue() {
    if (!product?.enabled) {
      setError("Choose an enabled card product before continuing.");
      return;
    }
    void runAction(
      "issue",
      async () => {
        const newCard = await issueExaCard(request, product.product_code);
        setSelectedCardUuid(newCard.card_uuid);
      },
      "Your ExaCard is ready.",
    );
  }

  function handleQuote() {
    if (!selectedCard) return;
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    void runAction(
      "quote",
      async () => {
        setQuote(await quoteExaCardFunding(request, selectedCard.card_uuid, sourceAsset, amount));
      },
      "Funding quote created.",
    );
  }

  function handleFund() {
    if (!quote) return;
    void runAction(
      "fund",
      async () => {
        await fundExaCard(request, quote.quote_uuid);
        setQuote(null);
        setSheet("");
      },
      "Funding submitted.",
    );
  }

  function toggleFreeze() {
    if (!selectedCard || blocked) return;
    const action = frozen
      ? unfreezeExaCard(request, selectedCard.card_uuid, "User requested unfreeze.")
      : freezeExaCard(request, selectedCard.card_uuid, "User requested temporary freeze.");
    void runAction("freeze", async () => { await action; }, frozen ? "Card unfrozen." : "Card frozen.");
  }

  function showDetails() {
    if (!selectedCard) return;
    void runAction(
      "details",
      async () => { await getExaCardDetailsToken(request, selectedCard.card_uuid); },
      "Secure card details requested. Follow the provider's secure display flow.",
    );
  }

  function saveDailyLimit() {
    if (!selectedCard) return;
    if (!Number.isFinite(Number(dailyLimit)) || Number(dailyLimit) <= 0) {
      setError("Enter a daily limit greater than zero.");
      return;
    }
    void runAction(
      "limits",
      async () => { await updateExaCardLimits(request, selectedCard.card_uuid, { daily: dailyLimit }); },
      "Spending limit updated.",
    );
  }

  function confirmReportLost() {
    if (!selectedCard) return;
    Alert.alert(
      "Report card lost or stolen?",
      "This will block the card. Only continue if you can no longer secure it.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Report and block",
          style: "destructive",
          onPress: () => void runAction(
            "lost",
            async () => {
              await reportExaCardLostOrStolen(request, selectedCard.card_uuid, "User reported card lost or stolen.");
              setSheet("");
            },
            "Card blocked and report recorded.",
          ),
        },
      ],
    );
  }

  function submitUnload() {
    if (!selectedCard) return;
    if (!Number.isFinite(Number(unloadAmount)) || Number(unloadAmount) <= 0) {
      setError("Enter an unload amount greater than zero.");
      return;
    }
    void runAction(
      "unload",
      async () => {
        await unloadExaCard(request, selectedCard.card_uuid, unloadAmount);
        setUnloadAmount("");
        setSheet("");
      },
      "Unload submitted.",
    );
  }

  function updateControl(control: "online" | "international" | "atm") {
    if (!selectedCard) return;
    void runAction(
      "controls",
      async () => {
        await updateExaCardControls(request, selectedCard.card_uuid, {
          [control]: !selectedCard.controls?.[control],
        });
      },
      "Card control updated.",
    );
  }

  function closeFundingSheet() {
    setSheet("");
    setQuote(null);
  }

  if (!fontsReady) return <LinearGradient colors={[colors.cosmic950, "#090b12", colors.cosmic900]} style={styles.fill} />;

  return (
    <View style={styles.fill}>
      <LinearGradient colors={[colors.cosmic950, "#090b12", colors.cosmic900]} style={StyleSheet.absoluteFill} />
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <View style={[styles.headerInner, { width: shellWidth }]}>
          <AnimatedPressable onPress={onBack} style={styles.backButton} accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={19} color={colors.auric300} />
          </AnimatedPressable>
          <View style={styles.headerCopy}>
            <Text style={styles.headerEyebrow}>EXAEARN</Text>
            <Text style={styles.headerTitle}>Your card</Text>
          </View>
          {selectedCard ? (
            <View style={[styles.statusBadge, status === "ACTIVE" ? styles.statusActive : styles.statusWarn]}>
              <Text style={[styles.statusBadgeText, status === "ACTIVE" ? styles.statusActiveText : styles.statusWarnText]}>{status || "UNKNOWN"}</Text>
            </View>
          ) : <View style={styles.headerSpacer} />}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { width: shellWidth, paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {error ? (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <AnimatedPressable onPress={() => setError("")} accessibilityLabel="Dismiss error">
              <Ionicons name="close" size={17} color="#fecaca" />
            </AnimatedPressable>
          </View>
        ) : null}
        {notice ? <Text style={styles.noticeBanner} accessibilityLiveRegion="polite">{notice}</Text> : null}

        {loading && !cards.length ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={colors.auric300} />
            <Text style={styles.mutedText}>Loading your ExaCard…</Text>
          </View>
        ) : null}

        {!loading && !cards.length ? (
          <View style={styles.emptyState}>
            <CardVisual />
            <View style={styles.emptyCopy}>
              <Text style={styles.eyebrow}>EXACARD</Text>
              <Text style={styles.emptyTitle}>Your ExaCard is waiting.</Text>
              <Text style={styles.mutedText}>Spend your ExaEarn balance wherever your ExaCard is supported.</Text>
              {enabledProducts.length ? (
                <View style={styles.productPicker}>
                  {enabledProducts.map((item) => {
                    const selected = item.product_code === product?.product_code;
                    return (
                      <AnimatedPressable
                        key={item.product_code}
                        onPress={() => setSelectedProduct(item.product_code)}
                        style={[styles.productOption, selected ? styles.productOptionSelected : null]}
                        accessibilityState={{ selected }}
                      >
                        <Ionicons name="card-outline" size={17} color={selected ? colors.auric300 : colors.muted} />
                        <Text style={[styles.productOptionTitle, selected ? styles.productOptionTitleSelected : null]}>
                          {item.currency || "USD"} virtual card
                        </Text>
                      </AnimatedPressable>
                    );
                  })}
                </View>
              ) : (
                <Text style={styles.mutedText}>No card products are currently available for this account.</Text>
              )}
              <AnimatedPressable
                onPress={handleIssue}
                disabled={!product?.enabled || Boolean(busy)}
                style={[styles.primaryButton, (!product?.enabled || Boolean(busy)) ? styles.buttonDisabled : null]}
              >
                {busy === "issue" ? <ActivityIndicator color={colors.cosmic950} /> : <Ionicons name="card-outline" size={18} color={colors.cosmic950} />}
                <Text style={styles.primaryButtonText}>{busy === "issue" ? "Preparing card…" : "Get ExaCard"}</Text>
              </AnimatedPressable>
              <Text style={styles.eligibilityNote}>Eligibility and verification requirements apply.</Text>
            </View>
          </View>
        ) : null}

        {selectedCard ? (
          <>
            <View style={styles.cardOverview}>
              <CardVisual card={selectedCard} />
              <View style={styles.balancePanel}>
                <Text style={styles.eyebrow}>AVAILABLE TO SPEND</Text>
                <Text style={styles.balanceValue}>
                  {availableBalance == null ? "--" : money(availableBalance, selectedCard.currency || "USD")}
                </Text>
                <Text style={styles.mutedText}>
                  {selectedCard.type === "VIRTUAL" ? "Virtual ExaCard" : "ExaCard"} · {selectedCard.currency || "USD"}
                </Text>
                <View style={styles.statsRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>Pending</Text>
                    <Text style={styles.statValue}>{money(pendingTotal, selectedCard.currency || "USD")}</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statLabel}>Card balance</Text>
                    <Text style={styles.statValue}>{totalBalance == null ? "--" : money(totalBalance, selectedCard.currency || "USD")}</Text>
                  </View>
                </View>
                <View style={styles.quickActions}>
                  <QuickAction label="Fund" icon="cash-outline" disabled={Boolean(busy)} onPress={() => { setQuote(null); setSheet("fund"); }} />
                  <QuickAction label="Details" icon="eye-outline" disabled={Boolean(busy)} onPress={showDetails} />
                  <QuickAction label={frozen ? "Unfreeze" : "Freeze"} icon="lock-closed-outline" disabled={Boolean(busy) || blocked} onPress={toggleFreeze} />
                  <QuickAction label="More" icon="ellipsis-horizontal" disabled={Boolean(busy)} onPress={() => setSheet("more")} />
                </View>
              </View>
            </View>

            {cards.length > 1 ? (
              <Panel title="Your cards">
                {cards.map((card) => {
                  const selected = card.card_uuid === selectedCard.card_uuid;
                  return (
                    <AnimatedPressable
                      key={card.card_uuid}
                      onPress={() => setSelectedCardUuid(card.card_uuid)}
                      style={[styles.cardSelector, selected ? styles.cardSelectorActive : null]}
                      accessibilityState={{ selected }}
                    >
                      <View style={styles.cardSelectorIcon}>
                        <Ionicons name="card-outline" size={18} color={colors.auric300} />
                      </View>
                      <View style={styles.cardSelectorCopy}>
                        <Text style={styles.controlLabel}>{card.network || "CARD"} **** {card.last_four || "----"}</Text>
                        <Text style={styles.controlState}>{money(card.balance?.available, card.currency || "USD")} available</Text>
                      </View>
                      <Text style={styles.cardSelectorStatus}>{card.status || "UNKNOWN"}</Text>
                    </AnimatedPressable>
                  );
                })}
              </Panel>
            ) : null}

            <View style={styles.contentGrid}>
              <Panel title="Recent activity">
                <View style={styles.panelHeadingAction}>
                  <Text style={styles.panelHint}>Transactions and authorizations</Text>
                  <AnimatedPressable onPress={onOpenTransactions} style={styles.textButton}>
                    <Text style={styles.textButtonLabel}>View all</Text>
                    <Ionicons name="chevron-forward" size={14} color={colors.auric300} />
                  </AnimatedPressable>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                  {ACTIVITY_FILTERS.map((filter) => {
                    const active = activityFilter === filter;
                    return (
                      <AnimatedPressable
                        key={filter}
                        onPress={() => setActivityFilter(filter)}
                        style={[styles.filterChip, active ? styles.filterChipActive : null]}
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.filterText, active ? styles.filterTextActive : null]}>{filter}</Text>
                      </AnimatedPressable>
                    );
                  })}
                </ScrollView>
                {activityError ? <Text style={styles.inlineError}>{activityError}</Text> : null}
                {filteredActivity.length ? filteredActivity.slice(0, 8).map((item, index) => (
                  <ActivityRow
                    key={item.transaction_uuid || item.authorization_uuid || `${item.created_at || "activity"}-${index}`}
                    item={item}
                    currency={selectedCard.currency || "USD"}
                  />
                )) : (
                  <View style={styles.emptyActivity}>
                    <Ionicons name="card-outline" size={22} color="#8793a3" />
                    <Text style={styles.mutedText}>Your card activity will appear here.</Text>
                  </View>
                )}
              </Panel>

              <View style={styles.sideColumn}>
                <Panel title="Card controls" icon="shield-checkmark-outline">
                  <ControlRow label="Online payments" enabled={selectedCard.controls?.online} disabled={Boolean(busy) || blocked} onPress={() => updateControl("online")} />
                  <ControlRow label="International payments" enabled={selectedCard.controls?.international} disabled={Boolean(busy) || blocked} onPress={() => updateControl("international")} />
                  <ControlRow label="ATM withdrawals" enabled={selectedCard.controls?.atm} disabled={Boolean(busy) || blocked} onPress={() => updateControl("atm")} />
                </Panel>

                <Panel title="Spending limits" icon="options-outline">
                  <LimitRow label="Daily spending" value={selectedCard.limits?.daily} />
                  <LimitRow label="Monthly spending" value={selectedCard.limits?.monthly} />
                  <Text style={styles.limitInputLabel}>Update daily limit</Text>
                  <View style={styles.limitForm}>
                    <TextInput
                      value={dailyLimit}
                      onChangeText={setDailyLimit}
                      keyboardType="decimal-pad"
                      style={styles.limitInput}
                      placeholder="Daily limit"
                      placeholderTextColor="#7d8999"
                      accessibilityLabel="Daily spending limit"
                    />
                    <AnimatedPressable
                      onPress={saveDailyLimit}
                      disabled={!dailyLimit || Boolean(busy)}
                      style={[styles.saveLimitButton, (!dailyLimit || Boolean(busy)) ? styles.buttonDisabled : null]}
                    >
                      {busy === "limits" ? <ActivityIndicator size="small" color={colors.cosmic950} /> : <Text style={styles.saveLimitText}>Save</Text>}
                    </AnimatedPressable>
                  </View>
                </Panel>
              </View>
            </View>
            {realtimeState === "delayed" ? <Text style={styles.realtimeNotice}>Card activity may be temporarily delayed.</Text> : null}
          </>
        ) : null}
      </ScrollView>

      <Modal visible={sheet === "fund"} transparent animationType="slide" onRequestClose={closeFundingSheet}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 18 }]}>
            <ModalHeading title="Fund ExaCard" onClose={closeFundingSheet} />
            {!quote ? (
              <>
                <Text style={styles.fieldLabel}>From</Text>
                <View style={styles.assetChoices}>
                  {["USD", "USDT", "USDC"].map((asset) => {
                    const selected = sourceAsset === asset;
                    return (
                      <AnimatedPressable key={asset} onPress={() => setSourceAsset(asset)} style={[styles.assetChip, selected ? styles.assetChipSelected : null]}>
                        <Text style={[styles.assetChipText, selected ? styles.assetChipTextSelected : null]}>{asset}</Text>
                      </AnimatedPressable>
                    );
                  })}
                </View>
                <Text style={[styles.fieldLabel, styles.fieldLabelSpaced]}>Amount</Text>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  style={styles.input}
                  accessibilityLabel="Funding amount"
                  placeholder="Amount"
                  placeholderTextColor="#7d8999"
                />
                <View style={styles.amountPresets}>
                  {["50", "100", "250", "500"].map((value) => (
                    <AnimatedPressable key={value} onPress={() => setAmount(value)} style={styles.presetChip}>
                      <Text style={styles.presetText}>${value}</Text>
                    </AnimatedPressable>
                  ))}
                </View>
                <PrimaryButton busy={busy === "quote"} disabled={!selectedCard || Boolean(busy)} label="Review funding" onPress={handleQuote} />
              </>
            ) : (
              <View style={styles.quoteSummary}>
                <SummaryRow label="You receive" value={money(quote.card_amount, quote.card_currency)} />
                <SummaryRow label="Fee" value={money(Number(quote.card_fee || 0) + Number(quote.provider_fee || 0), quote.source_asset)} />
                <SummaryRow label="Total debit" value={money(quote.total_debit, quote.source_asset)} />
                {quote.expires_at ? <Text style={styles.quoteExpiry}>Quote expires {new Date(quote.expires_at).toLocaleTimeString()}</Text> : null}
                <PrimaryButton busy={busy === "fund"} disabled={Boolean(busy)} label="Fund card" onPress={handleFund} icon="shield-checkmark-outline" />
                <AnimatedPressable onPress={() => setQuote(null)} style={styles.editQuoteButton}>
                  <Text style={styles.textButtonLabel}>Change amount</Text>
                </AnimatedPressable>
              </View>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={sheet === "more"} transparent animationType="slide" onRequestClose={() => setSheet("")}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 18 }]}>
            <ModalHeading title="Card management" onClose={() => setSheet("")} />
            <ManagementAction
              icon="wallet-outline"
              label="Unload card balance"
              onPress={() => { setSheet("unload"); setUnloadAmount(""); }}
            />
            <ManagementAction
              icon="warning-outline"
              label="Report lost or stolen"
              destructive
              disabled={Boolean(busy) || blocked}
              onPress={confirmReportLost}
            />
          </View>
        </View>
      </Modal>

      <Modal visible={sheet === "unload"} transparent animationType="slide" onRequestClose={() => setSheet("")}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 18 }]}>
            <ModalHeading title="Unload card balance" onClose={() => setSheet("")} />
            <Text style={styles.modalDescription}>Move available funds from your card back to your funding wallet.</Text>
            <Text style={[styles.fieldLabel, styles.fieldLabelSpaced]}>Amount ({selectedCard?.currency || "USD"})</Text>
            <TextInput
              value={unloadAmount}
              onChangeText={setUnloadAmount}
              keyboardType="decimal-pad"
              style={styles.input}
              placeholder="Amount"
              placeholderTextColor="#7d8999"
              accessibilityLabel="Unload amount"
            />
            <PrimaryButton busy={busy === "unload"} disabled={!unloadAmount || Boolean(busy)} label="Unload to funding wallet" onPress={submitUnload} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

function QuickAction({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <AnimatedPressable onPress={onPress} disabled={disabled} style={styles.quickAction}>
      <View style={styles.quickActionIcon}>
        <Ionicons name={icon} size={19} color={colors.auric300} />
      </View>
      <Text style={styles.quickActionLabel}>{label}</Text>
    </AnimatedPressable>
  );
}

function ControlRow({ label, enabled, disabled, onPress }: { label: string; enabled?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <View style={styles.controlRow}>
      <View style={styles.controlCopy}>
        <Text style={styles.controlLabel}>{label}</Text>
        <Text style={styles.controlState}>{enabled ? "Enabled" : "Disabled"}</Text>
      </View>
      <AnimatedPressable
        onPress={onPress}
        disabled={disabled}
        accessibilityLabel={`${label}: ${enabled ? "Enabled" : "Disabled"}`}
        accessibilityState={{ checked: Boolean(enabled), disabled }}
        style={[styles.toggle, enabled ? styles.toggleActive : null, disabled ? styles.buttonDisabled : null]}
      >
        <View style={[styles.toggleKnob, enabled ? styles.toggleKnobActive : null]} />
      </AnimatedPressable>
    </View>
  );
}

function LimitRow({ label, value }: { label: string; value?: string | number }) {
  const hasLimit = value != null && Number(value) > 0;
  return (
    <View style={styles.limitRow}>
      <View style={styles.limitHeading}>
        <Text style={styles.limitLabel}>{label}</Text>
        <Text style={styles.limitValue}>{hasLimit ? money(value) : "Not set"}</Text>
      </View>
      <View style={styles.limitTrack}>
        <View style={[styles.limitProgress, { width: hasLimit ? "100%" : "0%" }]} />
      </View>
    </View>
  );
}

function ModalHeading({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <View style={styles.modalHeading}>
      <Text style={styles.modalTitle}>{title}</Text>
      <AnimatedPressable onPress={onClose} style={styles.closeButton} accessibilityLabel="Close">
        <Ionicons name="close" size={19} color="#dce4ec" />
      </AnimatedPressable>
    </View>
  );
}

function ManagementAction({
  icon,
  label,
  onPress,
  destructive = false,
  disabled = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <AnimatedPressable onPress={onPress} disabled={disabled} style={[styles.managementAction, disabled ? styles.buttonDisabled : null]}>
      <Ionicons name={icon} size={19} color={destructive ? "#fda4af" : colors.auric300} />
      <Text style={[styles.managementLabel, destructive ? styles.destructiveText : null]}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color="#8793a3" />
    </AnimatedPressable>
  );
}

function PrimaryButton({
  label,
  onPress,
  busy,
  disabled,
  icon = "card-outline",
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <AnimatedPressable onPress={onPress} disabled={disabled} style={[styles.primaryButton, disabled ? styles.buttonDisabled : null]}>
      {busy ? <ActivityIndicator color={colors.cosmic950} /> : <Ionicons name={icon} size={18} color={colors.cosmic950} />}
      <Text style={styles.primaryButtonText}>{busy ? "Please wait…" : label}</Text>
    </AnimatedPressable>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.mutedText}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cosmic950 },
  header: { zIndex: 2, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.08)", backgroundColor: "rgba(7,5,15,0.96)" },
  headerInner: { minHeight: 58, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 2 },
  backButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.04)" },
  headerCopy: { flex: 1 },
  headerEyebrow: { color: "rgba(249,226,173,0.72)", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1.7 },
  headerTitle: { marginTop: 1, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 17 },
  headerSpacer: { width: 50 },
  statusBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  statusActive: { backgroundColor: "rgba(52,211,153,0.12)" },
  statusWarn: { backgroundColor: "rgba(251,191,36,0.12)" },
  statusBadgeText: { fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 0.6 },
  statusActiveText: { color: "#86efac" },
  statusWarnText: { color: "#fde68a" },
  cardSelector: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 10, marginTop: 9, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 14, backgroundColor: "rgba(255,255,255,0.035)", padding: 10 },
  cardSelectorActive: { borderColor: "rgba(249,226,173,0.42)", backgroundColor: "rgba(249,226,173,0.08)" },
  cardSelectorIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "rgba(249,226,173,0.1)" },
  cardSelectorCopy: { flex: 1 },
  cardSelectorStatus: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 9 },
  content: { alignSelf: "center", gap: 14, paddingHorizontal: 4, paddingTop: 16 },
  errorBanner: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "rgba(248,113,113,0.28)", borderRadius: 13, backgroundColor: "rgba(248,113,113,0.1)", padding: 12 },
  errorText: { flex: 1, color: "#fecaca", fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  noticeBanner: { borderWidth: 1, borderColor: "rgba(52,211,153,0.25)", borderRadius: 13, backgroundColor: "rgba(52,211,153,0.08)", padding: 12, color: "#bbf7d0", fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  loadingState: { minHeight: 200, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyState: { gap: 16, paddingTop: 4 },
  emptyCopy: { gap: 8, padding: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 20, backgroundColor: "rgba(12,16,25,0.9)" },
  eyebrow: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.5 },
  emptyTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 23, lineHeight: 29 },
  mutedText: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  productPicker: { gap: 8, marginTop: 6 },
  productOption: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 9, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.035)", paddingHorizontal: 12 },
  productOptionSelected: { borderColor: "rgba(249,226,173,0.45)", backgroundColor: "rgba(249,226,173,0.08)" },
  productOptionTitle: { color: colors.muted, fontFamily: fonts.medium, fontSize: 11 },
  productOptionTitleSelected: { color: colors.auric300 },
  primaryButton: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 12, borderRadius: 13, backgroundColor: colors.auric500, paddingHorizontal: 14 },
  primaryButtonText: { color: colors.cosmic950, fontFamily: fonts.semibold, fontSize: 12 },
  eligibilityNote: { marginTop: 3, color: "rgba(245,240,255,0.5)", fontFamily: fonts.body, fontSize: 10 },
  buttonDisabled: { opacity: 0.5 },
  cardOverview: { gap: 14 },
  cardVisual: { position: "relative", minHeight: 230, overflow: "hidden", justifyContent: "space-between", borderWidth: 1, borderColor: "rgba(214,166,76,0.38)", borderRadius: 24, backgroundColor: "#15130f", padding: 20, shadowColor: "#000", shadowOffset: { width: 0, height: 14 }, shadowOpacity: 0.3, shadowRadius: 28, elevation: 8 },
  cardVisualFrozen: { opacity: 0.8 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardBrand: { color: "#f8f4ea", fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 2.2 },
  cardNumberBlock: { marginTop: 20 },
  chip: { position: "relative", width: 37, height: 27, overflow: "hidden", borderWidth: 1, borderColor: "rgba(255,255,255,0.27)", borderRadius: 6, backgroundColor: "#c5a75f" },
  chipLineVertical: { position: "absolute", top: 0, bottom: 0, left: 12, width: 1, backgroundColor: "rgba(90,65,21,0.48)" },
  chipLineHorizontal: { position: "absolute", top: 12, right: 0, left: 0, height: 1, backgroundColor: "rgba(90,65,21,0.48)" },
  cardNumber: { marginTop: 14, color: "#f8f4ea", fontFamily: fonts.semibold, fontSize: 17, letterSpacing: 2.5 },
  cardBottom: { flexDirection: "row", alignItems: "flex-end", gap: 12, marginTop: 24 },
  cardholderBlock: { flex: 1 },
  expiryBlock: { minWidth: 55 },
  cardTypeBlock: { alignItems: "flex-end" },
  cardLabel: { color: "rgba(248,244,234,0.55)", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1.1, textTransform: "uppercase" },
  cardholder: { marginTop: 4, color: "#f8f4ea", fontFamily: fonts.semibold, fontSize: 11, textTransform: "uppercase" },
  cardMeta: { marginTop: 4, color: "#f8f4ea", fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 0.6 },
  network: { marginTop: 2, color: "#e8c77e", fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1.1 },
  frozenOverlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)" },
  frozenLabel: { borderWidth: 1, borderColor: "rgba(255,255,255,0.45)", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7, color: "#fff", fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.5 },
  balancePanel: { gap: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 18, backgroundColor: "rgba(12,16,25,0.9)", padding: 15 },
  balanceValue: { color: colors.violetText, fontFamily: fonts.display, fontSize: 27, letterSpacing: -0.5 },
  statsRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  statBox: { flex: 1, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 13, backgroundColor: "rgba(255,255,255,0.025)", padding: 11 },
  statLabel: { color: colors.muted, fontFamily: fonts.body, fontSize: 10 },
  statValue: { marginTop: 4, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  quickActions: { flexDirection: "row", justifyContent: "space-around", gap: 4, marginTop: 5 },
  quickAction: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  quickActionIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(214,166,76,0.28)", borderRadius: 999, backgroundColor: "rgba(214,166,76,0.1)" },
  quickActionLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 9 },
  contentGrid: { gap: 14 },
  sideColumn: { gap: 14 },
  panel: { borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 18, backgroundColor: "rgba(12,16,25,0.9)", padding: 14 },
  panelHeading: { minHeight: 26, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  panelTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 16 },
  panelHeadingAction: { minHeight: 30, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  panelHint: { color: colors.muted, fontFamily: fonts.body, fontSize: 9 },
  textButton: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 2 },
  textButtonLabel: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 10 },
  filterRow: { gap: 7, paddingVertical: 10 },
  filterChip: { minHeight: 32, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 999, paddingHorizontal: 12 },
  filterChipActive: { borderColor: colors.auric500, backgroundColor: colors.auric500 },
  filterText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 10 },
  filterTextActive: { color: colors.cosmic950, fontFamily: fonts.semibold },
  activityRow: { minHeight: 61, flexDirection: "row", alignItems: "center", gap: 9, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)", paddingVertical: 9 },
  activityIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "rgba(255,255,255,0.06)" },
  activityCopy: { flex: 1, minWidth: 0 },
  activityMerchant: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 10 },
  activityDate: { marginTop: 3, color: "rgba(245,240,255,0.55)", fontFamily: fonts.body, fontSize: 9 },
  activityAmount: { maxWidth: "42%", color: colors.violetText, fontFamily: fonts.semibold, fontSize: 10, textAlign: "right" },
  creditAmount: { color: "#86efac" },
  emptyActivity: { minHeight: 104, alignItems: "center", justifyContent: "center", gap: 8 },
  inlineError: { marginVertical: 8, color: colors.danger, fontFamily: fonts.body, fontSize: 10 },
  realtimeNotice: { color: "#fde68a", fontFamily: fonts.body, fontSize: 10 },
  controlRow: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)" },
  controlCopy: { flex: 1 },
  controlLabel: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 11 },
  controlState: { marginTop: 2, color: colors.muted, fontFamily: fonts.body, fontSize: 9 },
  toggle: { width: 42, height: 24, justifyContent: "center", borderRadius: 999, backgroundColor: "#3b3b3b", padding: 3 },
  toggleActive: { backgroundColor: colors.auric500 },
  toggleKnob: { width: 18, height: 18, borderRadius: 999, backgroundColor: "#b9b9b9" },
  toggleKnobActive: { alignSelf: "flex-end", backgroundColor: "#16130d" },
  limitRow: { marginTop: 12 },
  limitHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  limitLabel: { color: colors.muted, fontFamily: fonts.body, fontSize: 10 },
  limitValue: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 10 },
  limitTrack: { height: 5, marginTop: 8, overflow: "hidden", borderRadius: 99, backgroundColor: "rgba(255,255,255,0.08)" },
  limitProgress: { height: "100%", backgroundColor: colors.auric500 },
  limitInputLabel: { marginTop: 15, color: colors.muted, fontFamily: fonts.body, fontSize: 10 },
  limitForm: { flexDirection: "row", gap: 8, marginTop: 7 },
  limitInput: { minWidth: 0, minHeight: 42, flex: 1, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 11, backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 11, color: colors.violetText, fontFamily: fonts.body, fontSize: 11 },
  saveLimitButton: { minWidth: 58, minHeight: 42, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: colors.auric500, paddingHorizontal: 12 },
  saveLimitText: { color: colors.cosmic950, fontFamily: fonts.semibold, fontSize: 10 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(2,3,8,0.76)" },
  modalSheet: { width: "100%", maxWidth: 680, alignSelf: "center", borderWidth: 1, borderColor: "rgba(249,226,173,0.2)", borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: "#10121b", padding: 18 },
  modalHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16 },
  modalTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 18 },
  closeButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: 999 },
  modalDescription: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  fieldLabel: { color: colors.muted, fontFamily: fonts.semibold, fontSize: 10 },
  fieldLabelSpaced: { marginTop: 12 },
  assetChoices: { flexDirection: "row", gap: 8, marginTop: 8 },
  assetChip: { minHeight: 36, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 999, paddingHorizontal: 14 },
  assetChipSelected: { borderColor: colors.auric500, backgroundColor: "rgba(249,226,173,0.1)" },
  assetChipText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 10 },
  assetChipTextSelected: { color: colors.auric300 },
  input: { minHeight: 46, marginTop: 7, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 12, color: colors.violetText, fontFamily: fonts.body, fontSize: 12 },
  amountPresets: { flexDirection: "row", gap: 7, marginTop: 9 },
  presetChip: { minHeight: 32, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", borderRadius: 999, paddingHorizontal: 12 },
  presetText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 10 },
  quoteSummary: { gap: 10, borderWidth: 1, borderColor: "rgba(249,226,173,0.16)", borderRadius: 15, backgroundColor: "rgba(249,226,173,0.06)", padding: 13 },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingVertical: 4 },
  summaryValue: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  quoteExpiry: { marginTop: 4, color: "rgba(245,240,255,0.55)", fontFamily: fonts.body, fontSize: 9 },
  editQuoteButton: { minHeight: 36, alignItems: "center", justifyContent: "center" },
  managementAction: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 11, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)" },
  managementLabel: { flex: 1, color: colors.violetText, fontFamily: fonts.medium, fontSize: 11 },
  destructiveText: { color: "#fda4af" },
});
