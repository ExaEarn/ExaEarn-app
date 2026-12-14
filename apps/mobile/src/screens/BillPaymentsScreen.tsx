import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useSecurityPreferences } from "../context/SecurityPreferencesContext";
import type { DashboardPortfolioLoadResult } from "./DashboardScreen";
import {
  billCategories,
  searchBillCategories,
  validateBillPaymentDetails,
  type BillCategory,
  type BillCategoryId,
} from "../services/billPaymentsModel";
import { colors, fonts } from "../theme/colors";

type Props = {
  fontsReady: boolean;
  initialCurrency: string;
  initialPortfolio: Record<string, unknown> | null;
  initialPortfolioError: string;
  initialPortfolioLoaded: boolean;
  loadPortfolio: (refresh?: boolean, baseCurrency?: string) => Promise<DashboardPortfolioLoadResult>;
  onBack: () => void;
  onAddMoney: () => void;
  onSupport: () => void;
};

type Panel = "home" | "service" | "review" | "history";
type BillHistoryFilter = "all" | "processing" | "completed" | "failed";

type BillPaymentPalette = {
  background: string;
  surface: string;
  surfaceRaised: string;
  border: string;
  text: string;
  muted: string;
  subtle: string;
  icon: string;
  gold: string;
  goldText: string;
  disabled: string;
  error: string;
};

const darkPalette: BillPaymentPalette = {
  background: "#0b111d",
  surface: "#121b29",
  surfaceRaised: "#101824",
  border: "#263447",
  text: "#f5f7f9",
  muted: "#9aa5b2",
  subtle: "#78889b",
  icon: "#6F8FAF",
  gold: colors.auric300,
  goldText: "#14110a",
  disabled: "#8490a0",
  error: colors.statusError,
};

const balanceCurrencies = ["NGN", "USD", "EUR", "GBP", "USDT", "BTC"];
const unsupportedFeatures = [
  "Scheduled payments",
  "Auto-renewals",
  "Bill reminders",
  "Cashback & rewards",
  "International bills",
  "Country & bill currency selection",
];
const planPeriods = ["Daily", "Weekly", "Monthly", "Other"] as const;
const historyFilters: { id: BillHistoryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "processing", label: "Processing" },
  { id: "completed", label: "Completed" },
  { id: "failed", label: "Failed" },
];
const historyDateFilters = ["Any time", "7 days", "30 days", "Custom"] as const;
const historyCategoryFilters = ["All services", ...billCategories.map((category) => category.title)];

function amountLabel(value: unknown, currency: string): string {
  if (value === null || value === undefined || value === "") return "Unavailable";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Unavailable";
  if (["NGN", "USD", "EUR", "GBP"].includes(currency)) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
    } catch {
      return `${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${currency}`;
    }
  }
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 8 })} ${currency}`;
}

function categoryRecipientLabel(category: BillCategoryId): string {
  if (category === "airtime" || category === "mobile-data") return "Phone number";
  if (category === "electricity") return "Meter number";
  if (category === "cable-tv") return "Smartcard / IUC number";
  return "Account or recipient reference";
}

function categoryRecipientPlaceholder(category: BillCategoryId): string {
  if (category === "airtime" || category === "mobile-data") return "Enter phone number";
  if (category === "electricity") return "Enter meter number";
  if (category === "cable-tv") return "Enter smartcard or IUC number";
  return "Enter provider account reference";
}

function currencyBalance(value: unknown, currency: string): string {
  if (value === null || value === undefined || value === "") return "Unavailable";
  return amountLabel(value, currency);
}

function categoryFromId(id: BillCategoryId | null): BillCategory | null {
  return id ? billCategories.find((category) => category.id === id) || null : null;
}

function normalizePortfolio(payload: Record<string, unknown> | null, currency: string): { amount: unknown; currency: string } {
  if (!payload) return { amount: null, currency };
  const actualCurrency = typeof payload.currency === "string" && payload.currency.trim()
    ? payload.currency.toUpperCase()
    : currency;
  return {
    amount: payload.total_value ?? payload.total ?? payload.balance ?? null,
    currency: actualCurrency,
  };
}

export default function BillPaymentsScreen({
  fontsReady,
  initialCurrency,
  initialPortfolio,
  initialPortfolioError,
  initialPortfolioLoaded,
  loadPortfolio,
  onBack,
  onAddMoney,
  onSupport,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { isSensitiveHidden, toggleSensitiveReveal } = useSecurityPreferences();
  const palette = darkPalette;
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [panel, setPanel] = useState<Panel>("home");
  const [historyReturnPanel, setHistoryReturnPanel] = useState<Panel>("home");
  const [search, setSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<BillCategoryId | null>(null);
  const [selectedProvider, setSelectedProvider] = useState("");
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [meterType, setMeterType] = useState<"Prepaid" | "Postpaid">("Prepaid");
  const [planPeriod, setPlanPeriod] = useState<(typeof planPeriods)[number]>("Monthly");
  const [dataPlanSelected, setDataPlanSelected] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState<BillHistoryFilter>("all");
  const [historyDateFilter, setHistoryDateFilter] = useState<(typeof historyDateFilters)[number]>("Any time");
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState("All services");
  const [currency, setCurrency] = useState(initialCurrency || "NGN");
  const [portfolio, setPortfolio] = useState<Record<string, unknown> | null>(initialPortfolio);
  const [portfolioError, setPortfolioError] = useState(initialPortfolioError);
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [currencySheetOpen, setCurrencySheetOpen] = useState(false);
  const [loadAttempted, setLoadAttempted] = useState(initialPortfolioLoaded);

  const selectedCategory = categoryFromId(selectedCategoryId);
  const filteredCategories = useMemo(() => searchBillCategories(search), [search]);
  const shellWidth = Math.min(width - 32, 820);
  const numberOfColumns = width >= 980 ? 6 : width >= 640 ? 5 : 4;
  const contentWidth = shellWidth - 32;
  const categoryTileWidth = (contentWidth - 8 * (numberOfColumns - 1)) / numberOfColumns;
  const portfolioSummary = normalizePortfolio(portfolio, currency);

  const refreshPortfolio = useCallback(async (nextCurrency = currency) => {
    setPortfolioLoading(true);
    setPortfolioError("");
    try {
      const result = await loadPortfolio(false, nextCurrency);
      if (!result.data) {
        setPortfolioError(result.error || "Wallet balance is unavailable.");
        setPortfolio(null);
        return;
      }
      setPortfolio(result.data);
      setCurrency(normalizePortfolio(result.data, nextCurrency).currency);
    } catch (error) {
      setPortfolioError(error instanceof Error ? error.message : "Wallet balance is unavailable.");
      setPortfolio(null);
    } finally {
      setPortfolioLoading(false);
    }
  }, [currency, loadPortfolio]);

  useEffect(() => {
    if (loadAttempted) return;
    setLoadAttempted(true);
    void refreshPortfolio(initialCurrency || "NGN");
  }, [initialCurrency, loadAttempted, refreshPortfolio]);

  const openCategory = (category: BillCategory) => {
    setSelectedCategoryId(category.id);
    setSelectedProvider("");
    setRecipient("");
    setAmount("");
    setDataPlanSelected(false);
    setDetailsError("");
    setPanel("service");
  };

  const openHistory = () => {
    setHistoryReturnPanel(panel === "history" ? "home" : panel);
    setPanel("history");
  };

  const returnToHome = () => {
    setPanel("home");
    setDetailsError("");
  };

  const openReview = () => {
    if (!selectedCategory) return;
    const error = validateBillPaymentDetails(
      selectedCategory.id,
      recipient,
      amount,
      selectedProvider,
      dataPlanSelected,
    );
    setDetailsError(error || "");
    if (!error) setPanel("review");
  };

  const chooseCurrency = async (nextCurrency: string) => {
    setCurrencySheetOpen(false);
    if (nextCurrency === currency) return;
    setCurrency(nextCurrency);
    await refreshPortfolio(nextCurrency);
  };

  if (!fontsReady) {
    return <View style={[styles.fill, { backgroundColor: palette.background }]} />;
  }

  return (
    <View style={[styles.fill, { backgroundColor: palette.background }]}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[
            styles.pageContent,
            {
              width: shellWidth,
              paddingTop: insets.top + 6,
              paddingBottom: insets.bottom + 28,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <AnimatedPressable
              onPress={panel === "home" ? onBack : panel === "service" ? returnToHome : panel === "history" ? () => setPanel(historyReturnPanel) : () => setPanel("service")}
              style={[styles.headerButton, { borderColor: palette.border }]}
              accessibilityLabel={panel === "home" ? "Back" : "Back to bill payments"}
            >
              <Ionicons name="arrow-back" size={19} color={palette.text} />
            </AnimatedPressable>
            <View style={styles.headerTitleBlock}>
              <Text style={[styles.headerEyebrow, { color: palette.gold }]}>EXAEARN · MONEY</Text>
              <Text style={[styles.headerTitle, { color: palette.text }]}>
                {panel === "home" ? "Bill Payments" : panel === "history" ? "Payment history" : panel === "review" ? "Review payment" : selectedCategory?.title || "Bill service"}
              </Text>
            </View>
            <View style={styles.headerActions}>
              <AnimatedPressable
                  onPress={openHistory}
                style={[styles.headerButton, { borderColor: palette.border }]}
                accessibilityLabel="Bill payment history"
              >
                <Ionicons name="time-outline" size={18} color={palette.icon} />
              </AnimatedPressable>
              <AnimatedPressable
                onPress={onSupport}
                style={[styles.headerButton, { borderColor: palette.border }]}
                accessibilityLabel="Contact customer support"
              >
                <Ionicons name="headset-outline" size={18} color={palette.icon} />
              </AnimatedPressable>
            </View>
          </View>

          {panel === "home" ? (
            <>
              <View style={[styles.balanceCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <View style={styles.balanceTopRow}>
                  <View>
                    <Text style={[styles.sectionLabel, { color: palette.muted }]}>Available balance</Text>
                    <Text style={[styles.balanceValue, { color: palette.text }]}>
                      {portfolioLoading ? "Loading…" : isSensitiveHidden ? "••••••" : portfolioError ? "Unavailable" : currencyBalance(portfolioSummary.amount, portfolioSummary.currency)}
                    </Text>
                  </View>
                  <View style={styles.balanceTools}>
                    <AnimatedPressable
                      onPress={() => void toggleSensitiveReveal()}
                      style={[styles.visibilityButton, { borderColor: palette.border }]}
                      accessibilityLabel={isSensitiveHidden ? "Show available balance" : "Hide available balance"}
                    >
                      <Ionicons name={isSensitiveHidden ? "eye-off-outline" : "eye-outline"} size={17} color={palette.muted} />
                    </AnimatedPressable>
                    <AnimatedPressable
                      onPress={() => setCurrencySheetOpen(true)}
                      style={[styles.currencyButton, { borderColor: palette.border }]}
                      accessibilityLabel={`Choose balance currency, currently ${currency}`}
                    >
                      <Text style={[styles.currencyButtonText, { color: palette.text }]}>{currency}</Text>
                      <Ionicons name="chevron-down" size={14} color={palette.muted} />
                    </AnimatedPressable>
                  </View>
                </View>
                {portfolioError ? (
                  <View style={styles.balanceErrorRow}>
                    <Text style={[styles.smallCopy, { color: palette.error }]}>{portfolioError}</Text>
                    <AnimatedPressable onPress={() => void refreshPortfolio()} accessibilityRole="button">
                      <Text style={[styles.linkText, { color: palette.gold }]}>Retry</Text>
                    </AnimatedPressable>
                  </View>
                ) : null}
                <View style={styles.balanceFooter}>
                  <View style={styles.balanceSource}>
                    <Ionicons name="shield-checkmark-outline" size={14} color={palette.icon} />
                    <Text style={[styles.smallCopy, { color: palette.muted }]}>From your ExaEarn wallet</Text>
                  </View>
                  <AnimatedPressable
                    onPress={onAddMoney}
                    style={[styles.addMoneyButton, { backgroundColor: palette.gold }]}
                    accessibilityRole="button"
                  >
                    <Ionicons name="add" size={17} color={palette.goldText} />
                    <Text style={[styles.addMoneyText, { color: palette.goldText }]}>Add Money</Text>
                  </AnimatedPressable>
                </View>
              </View>

              <View style={[styles.previewNotice, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }]}>
                <Ionicons name="information-circle-outline" size={17} color={palette.icon} />
                <Text style={[styles.previewNoticeText, { color: palette.muted }]}>
                  Bill providers are not connected yet. You can explore the payment preview, but no payment or wallet deduction is available.
                </Text>
              </View>

              <View style={[styles.searchBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <Ionicons name="search" size={17} color={palette.subtle} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Search bills, services or providers"
                  placeholderTextColor={palette.subtle}
                  style={[styles.searchInput, { color: palette.text }]}
                  accessibilityLabel="Search bills, services or providers"
                  returnKeyType="search"
                />
                {search ? (
                  <AnimatedPressable onPress={() => setSearch("")} accessibilityLabel="Clear bill search">
                    <Ionicons name="close-circle" size={18} color={palette.subtle} />
                  </AnimatedPressable>
                ) : null}
              </View>

              <View style={styles.sectionHeading}>
                <View>
                  <Text style={[styles.sectionTitle, { color: palette.text }]}>Pay a bill</Text>
                  <Text style={[styles.sectionDescription, { color: palette.muted }]}>Choose a service to explore its setup status.</Text>
                </View>
                <Text style={[styles.countLabel, { color: palette.subtle }]}>{filteredCategories.length} services</Text>
              </View>

              {filteredCategories.length ? (
                <View style={[styles.categoryGrid, { gap: 8 }]}>
                  {filteredCategories.map((category) => (
                    <AnimatedPressable
                      key={category.id}
                      onPress={() => openCategory(category)}
                      style={[
                        styles.categoryTile,
                        {
                          width: categoryTileWidth,
                          backgroundColor: palette.surface,
                          borderColor: palette.border,
                        },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={`${category.title}. Provider connection coming soon.`}
                    >
                      <View style={[styles.categoryIcon, { backgroundColor: `${palette.icon}20` }]}>
                        <Ionicons name={category.icon} size={19} color={palette.icon} />
                      </View>
                      <Text style={[styles.categoryTitle, { color: palette.text }]} numberOfLines={2}>{category.title}</Text>
                      <Text style={[styles.comingSoonLabel, { color: palette.subtle }]}>Coming soon</Text>
                    </AnimatedPressable>
                  ))}
                </View>
              ) : (
                <View style={[styles.emptyCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                  <Ionicons name="search-outline" size={22} color={palette.icon} />
                  <Text style={[styles.emptyTitle, { color: palette.text }]}>No matching services</Text>
                  <Text style={[styles.bodyCopy, { color: palette.muted }]}>Try a category name or one of the requested provider examples.</Text>
                </View>
              )}

              <View style={styles.sectionHeading}>
                <View>
                  <Text style={[styles.sectionTitle, { color: palette.text }]}>Recent payments</Text>
                  <Text style={[styles.sectionDescription, { color: palette.muted }]}>Your bill receipts will appear here after provider integration.</Text>
                </View>
                <AnimatedPressable onPress={openHistory} accessibilityRole="button">
                  <Text style={[styles.linkText, { color: palette.gold }]}>History</Text>
                </AnimatedPressable>
              </View>
              <View style={[styles.emptyCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <View style={[styles.emptyIcon, { backgroundColor: `${palette.icon}18` }]}>
                  <Ionicons name="receipt-outline" size={21} color={palette.icon} />
                </View>
                <Text style={[styles.emptyTitle, { color: palette.text }]}>No bill payments yet</Text>
                <Text style={[styles.bodyCopy, { color: palette.muted }]}>Saved beneficiaries and repeat payments will be available when bill transactions are supported.</Text>
              </View>

              <View style={styles.sectionHeading}>
                <View>
                  <Text style={[styles.sectionTitle, { color: palette.text }]}>Coming to Money</Text>
                  <Text style={[styles.sectionDescription, { color: palette.muted }]}>These features stay off until their services are ready.</Text>
                </View>
              </View>
              <View style={[styles.featureList, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                {unsupportedFeatures.map((feature, index) => (
                  <View key={feature} style={[styles.featureRow, index < unsupportedFeatures.length - 1 ? { borderBottomColor: palette.border, borderBottomWidth: StyleSheet.hairlineWidth } : null]}>
                    <Text style={[styles.featureName, { color: palette.text }]}>{feature}</Text>
                    <Text style={[styles.comingSoonLabel, { color: palette.subtle }]}>Coming soon</Text>
                  </View>
                ))}
              </View>
            </>
          ) : panel === "history" ? (
            <View style={styles.panelContent}>
              <Text style={[styles.bodyCopy, { color: palette.muted }]}>Bill payment history is loaded only from confirmed provider transactions. No bill-payment history service is connected.</Text>
              <View style={[styles.searchBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <Ionicons name="search" size={17} color={palette.subtle} />
                <TextInput
                  value={historySearch}
                  onChangeText={setHistorySearch}
                  placeholder="Search history"
                  placeholderTextColor={palette.subtle}
                  style={[styles.searchInput, { color: palette.text }]}
                  accessibilityLabel="Search bill payment history"
                />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {historyFilters.map((filter) => {
                  const selected = historyFilter === filter.id;
                  return (
                    <AnimatedPressable
                      key={filter.id}
                      onPress={() => setHistoryFilter(filter.id)}
                      style={[styles.filterChip, { borderColor: selected ? palette.gold : palette.border, backgroundColor: selected ? `${palette.gold}20` : palette.surface }]}
                      accessibilityState={{ selected }}
                    >
                      <Text style={[styles.filterText, { color: selected ? palette.gold : palette.muted }]}>{filter.label}</Text>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {historyDateFilters.map((filter) => {
                  const selected = historyDateFilter === filter;
                  return (
                    <AnimatedPressable
                      key={filter}
                      onPress={() => setHistoryDateFilter(filter)}
                      style={[styles.filterChip, { borderColor: selected ? palette.gold : palette.border, backgroundColor: selected ? `${palette.gold}20` : palette.surface }]}
                      accessibilityState={{ selected }}
                    >
                      <Text style={[styles.filterText, { color: selected ? palette.gold : palette.muted }]}>{filter}</Text>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                {historyCategoryFilters.map((filter) => {
                  const selected = historyCategoryFilter === filter;
                  return (
                    <AnimatedPressable
                      key={filter}
                      onPress={() => setHistoryCategoryFilter(filter)}
                      style={[styles.filterChip, { borderColor: selected ? palette.gold : palette.border, backgroundColor: selected ? `${palette.gold}20` : palette.surface }]}
                      accessibilityState={{ selected }}
                    >
                      <Text style={[styles.filterText, { color: selected ? palette.gold : palette.muted }]}>{filter}</Text>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>
              <View style={[styles.emptyCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <View style={[styles.emptyIcon, { backgroundColor: `${palette.icon}18` }]}>
                  <Ionicons name="time-outline" size={21} color={palette.icon} />
                </View>
                <Text style={[styles.emptyTitle, { color: palette.text }]}>No bill transactions</Text>
                <Text style={[styles.bodyCopy, { color: palette.muted }]}>
                  {historySearch || historyFilter !== "all" || historyDateFilter !== "Any time" || historyCategoryFilter !== "All services"
                    ? "No transactions match these filters."
                    : "Confirmed bill payments and receipts will be shown here when a live provider is connected."}
                </Text>
              </View>
              <Text style={[styles.smallCopy, { color: palette.subtle }]}>Date, category, and status filters will apply to provider-confirmed history.</Text>
            </View>
          ) : panel === "service" ? (
            <View style={styles.panelContent}>
              {selectedCategory ? (
                <>
                  <View style={[styles.previewNotice, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }]}>
                    <Ionicons name="construct-outline" size={17} color={palette.icon} />
                    <Text style={[styles.previewNoticeText, { color: palette.muted }]}>
                      Preview only · provider lookup, live pricing, and payment are not connected.
                    </Text>
                  </View>

                  <View style={styles.fieldGroup}>
                    <Text style={[styles.fieldLabel, { color: palette.text }]}>Provider</Text>
                    {selectedCategory.providerExamples.length ? (
                      <>
                        <Text style={[styles.smallCopy, { color: palette.muted }]}>Examples only—not connected providers or official brand assets.</Text>
                        <View style={styles.providerGrid}>
                          {selectedCategory.providerExamples.map((provider) => {
                            const selected = selectedProvider === provider;
                            return (
                              <AnimatedPressable
                                key={provider}
                                onPress={() => setSelectedProvider(provider)}
                                style={[styles.providerChoice, { backgroundColor: selected ? `${palette.gold}1A` : palette.surface, borderColor: selected ? palette.gold : palette.border }]}
                                accessibilityState={{ selected }}
                              >
                                <Ionicons name="radio-button-on" size={15} color={selected ? palette.gold : palette.subtle} />
                                <Text style={[styles.providerName, { color: palette.text }]}>{provider}</Text>
                                <Text style={[styles.previewTag, { color: palette.subtle }]}>Preview</Text>
                              </AnimatedPressable>
                            );
                          })}
                        </View>
                      </>
                    ) : (
                      <View style={[styles.unavailableProvider, { borderColor: palette.border, backgroundColor: palette.surface }]}>
                        <Ionicons name="business-outline" size={19} color={palette.icon} />
                        <View style={styles.flexOne}>
                          <Text style={[styles.providerName, { color: palette.text }]}>No provider catalogue</Text>
                          <Text style={[styles.smallCopy, { color: palette.muted }]}>Provider choices will come from a live service integration.</Text>
                        </View>
                        <Text style={[styles.comingSoonLabel, { color: palette.subtle }]}>Soon</Text>
                      </View>
                    )}
                  </View>

                  {selectedCategory.id === "electricity" ? (
                    <View style={styles.fieldGroup}>
                      <Text style={[styles.fieldLabel, { color: palette.text }]}>Meter type</Text>
                      <View style={styles.choiceRow}>
                        {(["Prepaid", "Postpaid"] as const).map((type) => (
                          <AnimatedPressable
                            key={type}
                            onPress={() => setMeterType(type)}
                            style={[styles.choiceChip, { backgroundColor: meterType === type ? `${palette.gold}1A` : palette.surface, borderColor: meterType === type ? palette.gold : palette.border }]}
                            accessibilityState={{ selected: meterType === type }}
                          >
                            <Text style={[styles.choiceText, { color: meterType === type ? palette.gold : palette.muted }]}>{type}</Text>
                          </AnimatedPressable>
                        ))}
                      </View>
                      <View style={[styles.verificationState, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }]}>
                        <Ionicons name="alert-circle-outline" size={16} color={palette.subtle} />
                        <Text style={[styles.smallCopy, { color: palette.muted }]}>Meter verification and customer details are unavailable until a provider is connected.</Text>
                      </View>
                    </View>
                  ) : null}

                  {selectedCategory.id === "cable-tv" ? (
                    <View style={[styles.verificationState, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }]}>
                      <Ionicons name="alert-circle-outline" size={16} color={palette.subtle} />
                      <Text style={[styles.smallCopy, { color: palette.muted }]}>Smartcard verification and subscription packages will be provided by the live TV provider.</Text>
                    </View>
                  ) : null}

                  {selectedCategory.id === "mobile-data" ? (
                    <View style={styles.fieldGroup}>
                      <Text style={[styles.fieldLabel, { color: palette.text }]}>Plan period</Text>
                      <View style={styles.choiceRow}>
                        {planPeriods.map((period) => (
                          <AnimatedPressable
                            key={period}
                            onPress={() => {
                              setPlanPeriod(period);
                              setDataPlanSelected(false);
                            }}
                            style={[styles.choiceChip, { backgroundColor: planPeriod === period ? `${palette.gold}1A` : palette.surface, borderColor: planPeriod === period ? palette.gold : palette.border }]}
                            accessibilityState={{ selected: planPeriod === period }}
                          >
                            <Text style={[styles.choiceText, { color: planPeriod === period ? palette.gold : palette.muted }]}>{period}</Text>
                          </AnimatedPressable>
                        ))}
                      </View>
                      <View style={[styles.unavailableProvider, { borderColor: palette.border, backgroundColor: palette.surface }]}>
                        <Ionicons name="wifi-outline" size={18} color={palette.icon} />
                        <View style={styles.flexOne}>
                          <Text style={[styles.providerName, { color: palette.text }]}>No live data plans</Text>
                          <Text style={[styles.smallCopy, { color: palette.muted }]}>{planPeriod} bundles, allowance, validity, and price require a provider catalogue.</Text>
                        </View>
                      </View>
                      <AnimatedPressable
                        onPress={() => setDataPlanSelected(false)}
                        disabled
                        style={[styles.secondaryButton, { borderColor: palette.border }]}
                        accessibilityState={{ disabled: true }}
                      >
                        <Text style={[styles.secondaryButtonText, { color: palette.disabled }]}>Plans unavailable</Text>
                      </AnimatedPressable>
                    </View>
                  ) : null}

                  <View style={styles.fieldGroup}>
                    <Text style={[styles.fieldLabel, { color: palette.text }]}>{categoryRecipientLabel(selectedCategory.id)}</Text>
                    <TextInput
                      value={recipient}
                      onChangeText={(value) => {
                        setRecipient(value);
                        setDetailsError("");
                      }}
                      placeholder={categoryRecipientPlaceholder(selectedCategory.id)}
                      placeholderTextColor={palette.subtle}
                      keyboardType={selectedCategory.id === "airtime" || selectedCategory.id === "mobile-data" || selectedCategory.id === "electricity" || selectedCategory.id === "cable-tv" ? "phone-pad" : "default"}
                      style={[styles.textInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface }]}
                      accessibilityLabel={categoryRecipientLabel(selectedCategory.id)}
                      maxLength={40}
                    />
                    {selectedCategory.id === "airtime" || selectedCategory.id === "mobile-data" ? (
                      <Text style={[styles.smallCopy, { color: palette.subtle }]}>Contact picker and automatic network lookup are not available in this build.</Text>
                    ) : null}
                  </View>

                  {selectedCategory.id !== "mobile-data" ? (
                    <View style={styles.fieldGroup}>
                      <Text style={[styles.fieldLabel, { color: palette.text }]}>Amount · NGN</Text>
                      <TextInput
                        value={amount}
                        onChangeText={(value) => {
                          setAmount(value.replace(/[^\d.]/g, ""));
                          setDetailsError("");
                        }}
                        placeholder="0.00"
                        placeholderTextColor={palette.subtle}
                        keyboardType="decimal-pad"
                        style={[styles.textInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.surface }]}
                        accessibilityLabel="Payment amount in NGN"
                      />
                      {selectedCategory.id === "airtime" ? (
                        <View style={styles.quickAmounts}>
                          {["100", "200", "500", "1000", "2000", "5000"].map((quickAmount) => (
                            <AnimatedPressable
                              key={quickAmount}
                              onPress={() => {
                                setAmount(quickAmount);
                                setDetailsError("");
                              }}
                              style={[styles.quickAmountChip, { borderColor: amount === quickAmount ? palette.gold : palette.border, backgroundColor: amount === quickAmount ? `${palette.gold}1A` : palette.surface }]}
                              accessibilityLabel={`Set amount to ${quickAmount} ${currency}`}
                            >
                              <Text style={[styles.quickAmountText, { color: amount === quickAmount ? palette.gold : palette.muted }]}>
                                ₦{Number(quickAmount).toLocaleString()}
                              </Text>
                            </AnimatedPressable>
                          ))}
                        </View>
                      ) : null}
                      {selectedCategory.id === "electricity" ? (
                        <Text style={[styles.smallCopy, { color: palette.muted }]}>Provider charges and total payable will be shown from the live quote.</Text>
                      ) : null}
                    </View>
                  ) : null}

                  {detailsError ? <Text style={[styles.errorText, { color: palette.error }]} accessibilityRole="alert">{detailsError}</Text> : null}

                  <View style={[styles.paymentMethodCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                    <View style={[styles.categoryIcon, { backgroundColor: `${palette.icon}20` }]}>
                      <Ionicons name="wallet-outline" size={18} color={palette.icon} />
                    </View>
                    <View style={styles.flexOne}>
                      <Text style={[styles.providerName, { color: palette.text }]}>Payment method</Text>
                      <Text style={[styles.smallCopy, { color: palette.muted }]}>Wallet options appear after the provider confirms supported funding methods.</Text>
                    </View>
                    <Ionicons name="lock-closed-outline" size={15} color={palette.subtle} />
                  </View>

                  <AnimatedPressable
                    onPress={openReview}
                    disabled={!selectedProvider || (selectedCategory.id === "mobile-data" && !dataPlanSelected)}
                    style={[styles.primaryButton, { backgroundColor: palette.gold }]}
                    accessibilityState={{ disabled: !selectedProvider || (selectedCategory.id === "mobile-data" && !dataPlanSelected) }}
                  >
                    <Text style={[styles.primaryButtonText, { color: palette.goldText }]}>Review payment</Text>
                    <Ionicons name="arrow-forward" size={16} color={palette.goldText} />
                  </AnimatedPressable>
                </>
              ) : null}
            </View>
          ) : (
            <View style={styles.panelContent}>
              {selectedCategory ? (
                <>
                  <View style={[styles.reviewCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                    <View style={styles.reviewHeading}>
                      <View style={[styles.categoryIcon, { backgroundColor: `${palette.icon}20` }]}>
                        <Ionicons name={selectedCategory.icon} size={19} color={palette.icon} />
                      </View>
                      <View style={styles.flexOne}>
                        <Text style={[styles.providerName, { color: palette.text }]}>{selectedCategory.title}</Text>
                        <Text style={[styles.smallCopy, { color: palette.muted }]}>{selectedProvider} · Preview only</Text>
                      </View>
                    </View>
                    <View style={[styles.reviewDivider, { backgroundColor: palette.border }]} />
                    <View style={styles.reviewLine}>
                      <Text style={[styles.smallCopy, { color: palette.muted }]}>Recipient</Text>
                      <Text style={[styles.reviewValue, { color: palette.text }]}>{recipient}</Text>
                    </View>
                    {selectedCategory.id === "electricity" ? (
                      <View style={styles.reviewLine}>
                        <Text style={[styles.smallCopy, { color: palette.muted }]}>Meter type</Text>
                        <Text style={[styles.reviewValue, { color: palette.text }]}>{meterType}</Text>
                      </View>
                    ) : null}
                    <View style={styles.reviewLine}>
                      <Text style={[styles.smallCopy, { color: palette.muted }]}>Payment amount</Text>
                      <Text style={[styles.reviewValue, { color: palette.text }]}>{amount ? amountLabel(amount, "NGN") : "Plan price unavailable"}</Text>
                    </View>
                    {selectedCategory.id === "mobile-data" ? (
                      <View style={styles.reviewLine}>
                        <Text style={[styles.smallCopy, { color: palette.muted }]}>Data plan</Text>
                        <Text style={[styles.reviewValue, { color: palette.text }]}>Unavailable · {planPeriod}</Text>
                      </View>
                    ) : null}
                    <View style={styles.reviewLine}>
                      <Text style={[styles.smallCopy, { color: palette.muted }]}>Service fee</Text>
                      <Text style={[styles.reviewValue, { color: palette.subtle }]}>Unavailable</Text>
                    </View>
                    <View style={styles.reviewLine}>
                      <Text style={[styles.smallCopy, { color: palette.muted }]}>Total payable</Text>
                      <Text style={[styles.reviewValue, { color: palette.subtle }]}>Unavailable</Text>
                    </View>
                    <View style={styles.reviewLine}>
                      <Text style={[styles.smallCopy, { color: palette.muted }]}>Funding wallet</Text>
                      <Text style={[styles.reviewValue, { color: palette.subtle }]}>Not available</Text>
                    </View>
                  </View>
                  <View style={[styles.previewNotice, { borderColor: palette.border, backgroundColor: palette.surfaceRaised }]}>
                    <Ionicons name="lock-closed-outline" size={17} color={palette.icon} />
                    <Text style={[styles.previewNoticeText, { color: palette.muted }]}>
                      No authorization or transaction was created. A live provider must return a verified quote and supported wallet before secure confirmation can be enabled.
                    </Text>
                  </View>
                  <AnimatedPressable
                    disabled
                    style={[styles.primaryButton, { backgroundColor: palette.surfaceRaised, borderColor: palette.border, borderWidth: 1 }]}
                    accessibilityState={{ disabled: true }}
                    accessibilityLabel="Payment authorization unavailable until a bill provider is connected"
                  >
                    <Text style={[styles.primaryButtonText, { color: palette.disabled }]}>Payment unavailable</Text>
                    <Ionicons name="lock-closed-outline" size={15} color={palette.disabled} />
                  </AnimatedPressable>
                  <AnimatedPressable onPress={() => setPanel("service")} style={styles.backToDetails} accessibilityRole="button">
                    <Text style={[styles.linkText, { color: palette.gold }]}>Back to details</Text>
                  </AnimatedPressable>
                </>
              ) : null}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={currencySheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCurrencySheetOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <AnimatedPressable style={StyleSheet.absoluteFill} onPress={() => setCurrencySheetOpen(false)} accessibilityLabel="Close currency selector">
            <View />
          </AnimatedPressable>
          <View style={[styles.currencySheet, { backgroundColor: palette.surface, borderColor: palette.border, paddingBottom: insets.bottom + 20 }]}>
            <View style={[styles.sheetHandle, { backgroundColor: palette.border }]} />
            <View style={styles.sheetHeading}>
              <View>
                <Text style={[styles.sheetTitle, { color: palette.text }]}>Balance currency</Text>
                <Text style={[styles.smallCopy, { color: palette.muted }]}>Uses your existing portfolio service.</Text>
              </View>
              <AnimatedPressable onPress={() => setCurrencySheetOpen(false)} accessibilityLabel="Close currency selector">
                <Ionicons name="close" size={22} color={palette.muted} />
              </AnimatedPressable>
            </View>
            {balanceCurrencies.map((item) => (
              <AnimatedPressable
                key={item}
                onPress={() => void chooseCurrency(item)}
                style={[styles.currencyOption, { borderBottomColor: palette.border }]}
                accessibilityState={{ selected: item === currency }}
              >
                <Text style={[styles.currencyOptionText, { color: palette.text }]}>{item}</Text>
                {item === currency ? <Ionicons name="checkmark-circle" size={19} color={palette.gold} /> : null}
              </AnimatedPressable>
            ))}
            {portfolioLoading ? <ActivityIndicator color={palette.gold} style={styles.sheetSpinner} /> : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function createStyles(palette: BillPaymentPalette) {
  return StyleSheet.create({
    fill: { flex: 1 },
    pageContent: { alignSelf: "center", gap: 16, paddingHorizontal: 16 },
    header: { flexDirection: "row", alignItems: "center", gap: 11, minHeight: 48 },
    headerTitleBlock: { flex: 1, minWidth: 0 },
    headerEyebrow: { fontFamily: fonts.semibold, fontSize: 8, letterSpacing: 1.15 },
    headerTitle: { marginTop: 2, fontFamily: fonts.display, fontSize: 18, lineHeight: 24 },
    headerActions: { flexDirection: "row", gap: 6 },
    headerButton: { width: 39, height: 39, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 12, backgroundColor: palette.surface },
    balanceCard: { gap: 14, padding: 16, borderWidth: 1, borderRadius: 16 },
    balanceTopRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
    balanceTools: { flexDirection: "row", alignItems: "center", gap: 6 },
    visibilityButton: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 9, backgroundColor: palette.surfaceRaised },
    sectionLabel: { fontFamily: fonts.medium, fontSize: 11 },
    balanceValue: { marginTop: 6, fontFamily: fonts.display, fontSize: 24, lineHeight: 30 },
    currencyButton: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, borderWidth: 1, borderRadius: 9, backgroundColor: palette.surfaceRaised },
    currencyButtonText: { fontFamily: fonts.semibold, fontSize: 11 },
    balanceFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingTop: 4 },
    balanceSource: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
    smallCopy: { fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
    addMoneyButton: { minHeight: 37, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 12, borderRadius: 10 },
    addMoneyText: { fontFamily: fonts.semibold, fontSize: 11 },
    balanceErrorRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    previewNotice: { flexDirection: "row", alignItems: "flex-start", gap: 9, padding: 11, borderWidth: 1, borderRadius: 12 },
    previewNoticeText: { flex: 1, fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
    searchBox: { minHeight: 45, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, borderWidth: 1, borderRadius: 11 },
    searchInput: { flex: 1, minWidth: 0, height: 42, fontFamily: fonts.body, fontSize: 12 },
    sectionHeading: { minHeight: 38, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 2 },
    sectionTitle: { fontFamily: fonts.semibold, fontSize: 14 },
    sectionDescription: { marginTop: 3, fontFamily: fonts.body, fontSize: 10, lineHeight: 14 },
    countLabel: { fontFamily: fonts.medium, fontSize: 9 },
    categoryGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-start", rowGap: 8 },
    categoryTile: { minHeight: 105, alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 3, paddingVertical: 9, borderWidth: 1, borderRadius: 12 },
    categoryIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 10 },
    categoryTitle: { maxWidth: "100%", fontFamily: fonts.medium, fontSize: 9, lineHeight: 12, textAlign: "center" },
    comingSoonLabel: { fontFamily: fonts.medium, fontSize: 8 },
    emptyCard: { minHeight: 150, alignItems: "center", justifyContent: "center", gap: 8, padding: 18, borderWidth: 1, borderRadius: 13 },
    emptyIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 12 },
    emptyTitle: { fontFamily: fonts.semibold, fontSize: 13, textAlign: "center" },
    bodyCopy: { maxWidth: 420, fontFamily: fonts.body, fontSize: 11, lineHeight: 17, textAlign: "center" },
    featureList: { overflow: "hidden", borderWidth: 1, borderRadius: 12 },
    featureRow: { minHeight: 43, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 13 },
    featureName: { fontFamily: fonts.medium, fontSize: 11 },
    panelContent: { gap: 15, paddingTop: 3 },
    fieldGroup: { gap: 8 },
    fieldLabel: { fontFamily: fonts.semibold, fontSize: 11 },
    providerGrid: { gap: 8 },
    providerChoice: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 11, borderWidth: 1, borderRadius: 11 },
    providerName: { fontFamily: fonts.semibold, fontSize: 11 },
    previewTag: { marginLeft: "auto", fontFamily: fonts.medium, fontSize: 8 },
    unavailableProvider: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1, borderRadius: 11 },
    flexOne: { flex: 1 },
    textInput: { minHeight: 46, paddingHorizontal: 12, borderWidth: 1, borderRadius: 10, fontFamily: fonts.body, fontSize: 12 },
    choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
    choiceChip: { minHeight: 34, alignItems: "center", justifyContent: "center", paddingHorizontal: 11, borderWidth: 1, borderRadius: 9 },
    choiceText: { fontFamily: fonts.medium, fontSize: 10 },
    verificationState: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 10, borderWidth: 1, borderRadius: 10 },
    quickAmounts: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    quickAmountChip: { minHeight: 32, justifyContent: "center", paddingHorizontal: 9, borderWidth: 1, borderRadius: 8 },
    quickAmountText: { fontFamily: fonts.medium, fontSize: 9 },
    secondaryButton: { minHeight: 38, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 9 },
    secondaryButtonText: { fontFamily: fonts.medium, fontSize: 10 },
    errorText: { fontFamily: fonts.medium, fontSize: 10 },
    paymentMethodCard: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 10, padding: 11, borderWidth: 1, borderRadius: 12 },
    primaryButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 11 },
    primaryButtonText: { fontFamily: fonts.semibold, fontSize: 12 },
    reviewCard: { gap: 13, padding: 14, borderWidth: 1, borderRadius: 14 },
    reviewHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
    reviewDivider: { height: StyleSheet.hairlineWidth },
    reviewLine: { minHeight: 23, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
    reviewValue: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 10, textAlign: "right" },
    backToDetails: { minHeight: 38, alignItems: "center", justifyContent: "center" },
    linkText: { fontFamily: fonts.semibold, fontSize: 10 },
    filterRow: { gap: 7 },
    filterChip: { minHeight: 35, alignItems: "center", justifyContent: "center", paddingHorizontal: 11, borderWidth: 1, borderRadius: 999 },
    filterText: { fontFamily: fonts.medium, fontSize: 9 },
    modalOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.62)" },
    currencySheet: { paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 1, borderTopLeftRadius: 19, borderTopRightRadius: 19 },
    sheetHandle: { width: 35, height: 4, alignSelf: "center", marginBottom: 15, borderRadius: 4 },
    sheetHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
    sheetTitle: { fontFamily: fonts.semibold, fontSize: 15 },
    currencyOption: { minHeight: 45, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth },
    currencyOptionText: { fontFamily: fonts.medium, fontSize: 12 },
    sheetSpinner: { marginTop: 12 },
  });
}
