import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import { searchLanguages, supportedLanguages } from "@exaearn/config";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { colors, fonts } from "../theme/colors";

type PanelName = "language" | "currency" | "notifications" | "chart" | null;
type Currency = { code: string; name: string; symbol: string; type: "fiat" | "crypto"; region: string };
type NotificationPreference = {
  scope: string;
  mandatory?: boolean;
  in_app_enabled: boolean;
  email_enabled: boolean;
  push_enabled: boolean;
};
type NotificationChannel = "in_app_enabled" | "email_enabled" | "push_enabled";
type Props = {
  fontsReady: boolean;
  onBack: () => void;
  onOpenPersonalization: () => void;
  onOpenSecurity: () => void;
  onOpenLoginDevices: () => void;
  onOpenKyc: () => void;
  onOpenReferral: () => void;
  onOpenAbout: () => void;
  onOpenActivity: () => void;
  onOpenSupport: () => void;
  onOpenAssets: () => void;
};

const REGIONS = [
  { name: "Nigeria", currency: "Naira (NGN)", format: "DD/MM/YYYY · 24h" },
  { name: "United States", currency: "US Dollar (USD)", format: "MM/DD/YYYY · 12h" },
  { name: "United Kingdom", currency: "Pound Sterling (GBP)", format: "DD/MM/YYYY · 24h" },
  { name: "Canada", currency: "Canadian Dollar (CAD)", format: "YYYY-MM-DD · 12h" },
  { name: "European Union", currency: "Euro (EUR)", format: "DD/MM/YYYY · 24h" },
  { name: "Ghana", currency: "Cedi (GHS)", format: "DD/MM/YYYY · 24h" },
];

const CURRENCIES: Currency[] = [
  { code: "USD", name: "US Dollar", symbol: "$", type: "fiat", region: "US" },
  { code: "NGN", name: "Naira", symbol: "NGN", type: "fiat", region: "NG" },
  { code: "EUR", name: "Euro", symbol: "EUR", type: "fiat", region: "EU" },
  { code: "GBP", name: "Pound Sterling", symbol: "GBP", type: "fiat", region: "GB" },
  { code: "BTC", name: "Bitcoin", symbol: "BTC", type: "crypto", region: "" },
  { code: "ETH", name: "Ethereum", symbol: "ETH", type: "crypto", region: "" },
];

const TIME_ZONES = ["Auto Detect", "UTC", "UTC +1 (WAT)", "UTC +2", "UTC +3", "GMT"];
const LOCAL_REGION_KEY = "exaearn.settings.region";
const LOCAL_TIME_ZONE_KEY = "exaearn.settings.chart-timezone";

function messageFrom(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function readLocalValue(key: string) {
  if (Platform.OS === "web") {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch (error) {
      throw new Error(messageFrom(error, "Local preferences could not be read."));
    }
  }
  return SecureStore.getItemAsync(key);
}

async function writeLocalValue(key: string, value: string) {
  if (Platform.OS === "web") {
    try {
      globalThis.localStorage?.setItem(key, value);
      return;
    } catch (error) {
      throw new Error(messageFrom(error, "Local preferences could not be saved."));
    }
  }
  await SecureStore.setItemAsync(key, value);
}

function SettingSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.rowGroup}>{children}</View>
    </View>
  );
}

function SettingRow({
  icon,
  title,
  description,
  onPress,
  accent = false,
  unavailable = false,
  last = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
  onPress?: () => void;
  accent?: boolean;
  unavailable?: boolean;
  last?: boolean;
}) {
  const content = (
    <>
      <View style={[styles.rowIcon, accent ? styles.rowIconAccent : null]}>
        <Ionicons name={icon} size={17} color={accent ? colors.auric300 : "rgba(245,240,255,0.68)"} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={[styles.rowTitle, unavailable ? styles.unavailableText : null]}>{title}</Text>
        {description ? <Text style={styles.rowDescription}>{description}</Text> : null}
      </View>
      {unavailable ? (
        <Text style={styles.unavailableLabel}>Unavailable</Text>
      ) : (
        <Ionicons name="chevron-forward" size={16} color="rgba(245,240,255,0.4)" />
      )}
    </>
  );
  return onPress && !unavailable ? (
    <Pressable onPress={onPress} style={[styles.row, !last ? styles.rowDivider : null]} accessibilityRole="button">
      {content}
    </Pressable>
  ) : (
    <View style={[styles.row, !last ? styles.rowDivider : null]}>{content}</View>
  );
}

export default function SettingsScreen({
  fontsReady,
  onBack,
  onOpenPersonalization,
  onOpenSecurity,
  onOpenLoginDevices,
  onOpenKyc,
  onOpenReferral,
  onOpenAbout,
  onOpenActivity,
  onOpenSupport,
  onOpenAssets,
}: Props) {
  const insets = useSafeAreaInsets();
  const { request } = useAuth();
  const { language, languageCode, setLanguageCode, t } = useLanguage();
  const [panel, setPanel] = useState<PanelName>(null);
  const [languageQuery, setLanguageQuery] = useState("");
  const [selectedLanguage, setSelectedLanguage] = useState(languageCode);
  const [region, setRegion] = useState("Nigeria");
  const [displayCurrency, setDisplayCurrency] = useState("USD");
  const [transactionCurrency, setTransactionCurrency] = useState("USD");
  const [currencySearch, setCurrencySearch] = useState("");
  const [timeZone, setTimeZone] = useState("UTC +1 (WAT)");
  const [notificationPreferences, setNotificationPreferences] = useState<NotificationPreference[]>([]);
  const [loadingPanel, setLoadingPanel] = useState(false);
  const [savingPanel, setSavingPanel] = useState(false);
  const [panelError, setPanelError] = useState("");
  const [panelMessage, setPanelMessage] = useState("");
  const [currencySummary, setCurrencySummary] = useState("Display USD, Transaction USD");
  const [regionSummary, setRegionSummary] = useState(`${language.englishName}, Nigeria`);

  const filteredLanguages = useMemo(() => searchLanguages(languageQuery), [languageQuery]);
  const filteredCurrencies = useMemo(() => {
    const query = currencySearch.trim().toLowerCase();
    return query
      ? CURRENCIES.filter((item) => `${item.code} ${item.name} ${item.type}`.toLowerCase().includes(query))
      : CURRENCIES;
  }, [currencySearch]);
  const selectedRegion = REGIONS.find((item) => item.name === region) || REGIONS[0];

  useEffect(() => {
    let active = true;
    void Promise.all([
      readLocalValue(LOCAL_REGION_KEY),
      readLocalValue(LOCAL_TIME_ZONE_KEY),
      readLocalValue("exaearn.language"),
    ])
      .then(([storedRegion, storedTimeZone, storedLanguage]) => {
        if (!active) return;
        if (storedRegion && REGIONS.some((item) => item.name === storedRegion)) setRegion(storedRegion);
        if (storedTimeZone && TIME_ZONES.includes(storedTimeZone)) setTimeZone(storedTimeZone);
        if (storedLanguage && supportedLanguages.some((item) => item.code === storedLanguage)) {
          setSelectedLanguage(storedLanguage);
          setLanguageCode(storedLanguage);
        }
      })
      .catch((error: unknown) => {
        if (active) setPanelError(messageFrom(error, "Saved settings could not be loaded."));
      });
    void request<Record<string, unknown>>("/api/preferences/currency", { method: "GET" })
      .then((payload) => {
        if (!active) return;
        const data = payload.data && typeof payload.data === "object" ? payload.data as Record<string, unknown> : {};
        const display = typeof data.displayCurrency === "string" ? data.displayCurrency : "USD";
        const transaction = typeof data.transactionCurrency === "string" ? data.transactionCurrency : display;
        setDisplayCurrency(display);
        setTransactionCurrency(transaction);
        setCurrencySummary(`Display ${display}, Transaction ${transaction}`);
      })
      .catch(() => {
        if (active) setPanelError("Currency preferences could not be loaded from your account.");
      });
    return () => { active = false; };
  }, [request, setLanguageCode]);

  useEffect(() => {
    const regionName = REGIONS.find((item) => item.name === region)?.name || region;
    setRegionSummary(`${language.englishName}, ${regionName}`);
  }, [language.englishName, region]);

  const openPanel = (nextPanel: Exclude<PanelName, null>) => {
    setPanelError("");
    setPanelMessage("");
    setPanel(nextPanel);
    if (nextPanel === "language") {
      setSelectedLanguage(languageCode);
      setLanguageQuery("");
    }
    if (nextPanel === "currency") setCurrencySearch("");
    if (nextPanel === "currency") {
      setLoadingPanel(true);
      void request<Record<string, unknown>>("/api/preferences/currency", { method: "GET" })
        .then((payload) => {
          const data = payload.data && typeof payload.data === "object" ? payload.data as Record<string, unknown> : {};
          const display = typeof data.displayCurrency === "string" ? data.displayCurrency : "USD";
          const transaction = typeof data.transactionCurrency === "string" ? data.transactionCurrency : display;
          setDisplayCurrency(display);
          setTransactionCurrency(transaction);
          setCurrencySummary(`Display ${display}, Transaction ${transaction}`);
        })
        .catch((error: unknown) => setPanelError(messageFrom(error, "Currency preferences could not be loaded.")))
        .finally(() => setLoadingPanel(false));
    }
    if (nextPanel === "notifications") {
      setLoadingPanel(true);
      void request<Record<string, unknown>>("/api/notifications/preferences", { method: "GET" })
        .then((payload) => {
          const rows = Array.isArray(payload.data) ? payload.data : [];
          setNotificationPreferences(rows.filter((item): item is NotificationPreference => Boolean(item && typeof item === "object" && typeof (item as NotificationPreference).scope === "string")) as NotificationPreference[]);
        })
        .catch((error: unknown) => setPanelError(messageFrom(error, "Notification preferences could not be loaded.")))
        .finally(() => setLoadingPanel(false));
    }
  };

  const saveLanguageRegion = async () => {
    setSavingPanel(true);
    setPanelError("");
    try {
      await Promise.all([
        writeLocalValue(LOCAL_REGION_KEY, region),
        writeLocalValue("exaearn.language", selectedLanguage),
      ]);
      setLanguageCode(selectedLanguage);
      setRegionSummary(`${supportedLanguages.find((item) => item.code === selectedLanguage)?.englishName || language.englishName}, ${region}`);
      setPanelMessage("Language and region preferences saved.");
    } catch (error) {
      setPanelError(messageFrom(error, "Language and region preferences could not be saved."));
    } finally {
      setSavingPanel(false);
    }
  };

  const saveCurrency = async () => {
    setSavingPanel(true);
    setPanelError("");
    try {
      await request("/api/preferences/currency", {
        method: "PATCH",
        body: JSON.stringify({ displayCurrency, transactionCurrency }),
      });
      setCurrencySummary(`Display ${displayCurrency}, Transaction ${transactionCurrency}`);
      setPanelMessage("Currency preferences saved.");
    } catch (error) {
      setPanelError(messageFrom(error, "Currency preferences could not be saved."));
    } finally {
      setSavingPanel(false);
    }
  };

  const updateNotification = (scope: string, channel: NotificationChannel, enabled: boolean) => {
    setNotificationPreferences((current) => current.map((preference) =>
      preference.scope === scope && !preference.mandatory ? { ...preference, [channel]: enabled } : preference,
    ));
  };

  const saveNotifications = async () => {
    setSavingPanel(true);
    setPanelError("");
    try {
      const payload = await request<Record<string, unknown>>("/api/notifications/preferences", {
        method: "PUT",
        body: JSON.stringify({ preferences: notificationPreferences }),
      });
      if (Array.isArray(payload.data)) setNotificationPreferences(payload.data as NotificationPreference[]);
      setPanelMessage("Notification preferences updated.");
    } catch (error) {
      setPanelError(messageFrom(error, "Notification preferences could not be saved."));
    } finally {
      setSavingPanel(false);
    }
  };

  const saveChartTimeZone = async () => {
    setSavingPanel(true);
    setPanelError("");
    try {
      await writeLocalValue(LOCAL_TIME_ZONE_KEY, timeZone);
      setPanelMessage("Chart timezone saved on this device.");
    } catch (error) {
      setPanelError(messageFrom(error, "Chart timezone could not be saved."));
    } finally {
      setSavingPanel(false);
    }
  };

  const openThemeNotice = () => Alert.alert("Theme Mode", "The mobile app currently uses its dark theme. Light mode is not available in this mobile build.");
  const openPhoneNotice = () => Alert.alert("Phone Number Verification", "Phone verification is not available in this mobile settings flow yet.", [
    { text: "Close", style: "cancel" },
    { text: "Contact support", onPress: onOpenSupport },
  ]);
  const openUpdateNotice = () => Alert.alert("App updates", "Check your app store for the latest ExaEarn mobile release.");

  const prefRows = [
    { icon: "options-outline" as const, title: "Experience & Personalization", description: "Choose your dashboard experiences", onPress: onOpenPersonalization },
    { icon: "language-outline" as const, title: "Language & Region", description: regionSummary, onPress: () => openPanel("language") },
    { icon: "cash-outline" as const, title: "Currency Preference", description: currencySummary, onPress: () => openPanel("currency") },
    { icon: "time-outline" as const, title: "Change (%) & Chart Timezone", description: timeZone, onPress: () => openPanel("chart") },
    { icon: "notifications-outline" as const, title: "Notification Preferences", description: "In-app, Email, Push", onPress: () => openPanel("notifications") },
    { icon: "moon-outline" as const, title: "Theme Mode", description: "Dark", onPress: openThemeNotice },
  ];
  const paymentRows = [
    { icon: "business-outline" as const, title: "Institutional & VIP", unavailable: true },
    { icon: "cash-outline" as const, title: "Payment Currency", unavailable: true },
    { icon: "card-outline" as const, title: "Payment Methods", unavailable: true },
    { icon: "wallet-outline" as const, title: "Linked Wallets", onPress: onOpenAssets },
    { icon: "people-outline" as const, title: "P2P Payment Accounts", unavailable: true },
    { icon: "swap-horizontal-outline" as const, title: "Fiat On/Off-Ramp Settings", unavailable: true },
  ];
  const securityRows = [
    { icon: "shield-checkmark-outline" as const, title: "Security Center", description: "Account, device, privacy and financial security", onPress: onOpenSecurity, accent: true },
    { icon: "phone-portrait-outline" as const, title: "Phone Number Verification", description: "Secure account recovery", onPress: openPhoneNotice, accent: true },
    { icon: "ribbon-outline" as const, title: "Identity Verification (KYC)", description: "Review your verification level and complete KYC", onPress: onOpenKyc, accent: true },
    { icon: "phone-portrait-outline" as const, title: "Device Management", description: "Sessions and login-device records", onPress: onOpenLoginDevices },
    { icon: "document-text-outline" as const, title: "Activity Log", onPress: onOpenActivity },
    { icon: "globe-outline" as const, title: "Anti-Phishing Code", description: "Not available in the account API", unavailable: true },
  ];
  const ecosystemRows = [
    { icon: "logo-bitcoin" as const, title: "ExaToken Preferences", unavailable: true },
    { icon: "trending-up-outline" as const, title: "Staking Settings", unavailable: true },
    { icon: "business-outline" as const, title: "Crowdfunding Participation Settings", unavailable: true },
    { icon: "shield-outline" as const, title: "DAO Governance Preferences", unavailable: true },
    { icon: "gift-outline" as const, title: "Referral Program", description: "Affiliate links, earnings and payouts", onPress: onOpenReferral },
  ];
  const systemRows = [
    { icon: "trash-outline" as const, title: "Clear Cache", description: "OS-managed app data", unavailable: true },
    { icon: "help-circle-outline" as const, title: "Help & Support", onPress: onOpenSupport },
    { icon: "lock-closed-outline" as const, title: "Cookie Settings", description: "Not applicable to native app storage", unavailable: true },
    { icon: "shield-checkmark-outline" as const, title: "Privacy Center", onPress: onOpenSecurity },
    { icon: "information-circle-outline" as const, title: "About ExaEarn", onPress: onOpenAbout },
    { icon: "phone-portrait-outline" as const, title: "Check for Updates", description: "Managed by your app store", onPress: openUpdateNotice },
  ];

  return (
    <View style={styles.fill}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
      >
        <LinearGradient colors={["#111827", "#171326", "#101827"]} style={styles.header}>
          <Pressable onPress={onBack} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={18} color={colors.violetText} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Preferences</Text>
            <Text style={[styles.title, fontsReady && { fontFamily: fonts.display }]}>Settings</Text>
          </View>
          <Ionicons name="settings-outline" size={21} color={colors.auric300} />
        </LinearGradient>

        {panelError && !panel ? <Text style={styles.bannerError}>{panelError}</Text> : null}

        <SettingSection title="Preferences">
          {prefRows.map((row, index) => (
            <SettingRow key={row.title} {...row} last={index === prefRows.length - 1} />
          ))}
        </SettingSection>

        <SettingSection title="Payment & Wallet">
          {paymentRows.map((row, index) => (
            <SettingRow key={row.title} {...row} last={index === paymentRows.length - 1} />
          ))}
        </SettingSection>

        <SettingSection title="Security">
          {securityRows.map((row, index) => (
            <SettingRow key={row.title} {...row} last={index === securityRows.length - 1} />
          ))}
        </SettingSection>

        <SettingSection title="Ecosystem Settings">
          {ecosystemRows.map((row, index) => (
            <SettingRow key={row.title} {...row} last={index === ecosystemRows.length - 1} />
          ))}
        </SettingSection>

        <SettingSection title="System & Support">
          {systemRows.map((row, index) => (
            <SettingRow key={row.title} {...row} last={index === systemRows.length - 1} />
          ))}
        </SettingSection>
      </ScrollView>

      <Modal visible={panel !== null} transparent animationType="slide" onRequestClose={() => setPanel(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 14) }]}>
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderCopy}>
                <Text style={styles.modalEyebrow}>Settings</Text>
                <Text style={styles.modalTitle}>
                  {panel === "language" ? "Language & Region"
                    : panel === "currency" ? "Currency Preference"
                      : panel === "notifications" ? "Notification Preferences"
                        : "Change (%) & Chart Timezone"}
                </Text>
              </View>
              <Pressable onPress={() => setPanel(null)} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close settings">
                <Ionicons name="close" size={19} color={colors.violetText} />
              </Pressable>
            </View>

            {panel === "language" ? (
              <ScrollView style={styles.modalScroll} keyboardShouldPersistTaps="handled">
                <TextInput value={languageQuery} onChangeText={setLanguageQuery} placeholder="Search languages" placeholderTextColor="rgba(245,240,255,0.4)" style={styles.searchInput} />
                <Text style={styles.modalSectionTitle}>Language</Text>
                {filteredLanguages.slice(0, 40).map((item) => (
                  <Pressable key={item.code} onPress={() => setSelectedLanguage(item.code)} style={[styles.choiceRow, selectedLanguage === item.code ? styles.choiceSelected : null]}>
                    <View style={styles.choiceCopy}>
                      <Text style={styles.choiceTitle}>{item.englishName}</Text>
                      <Text style={styles.choiceDetail}>{item.nativeName} · {item.locale} · {item.direction.toUpperCase()}</Text>
                    </View>
                    {selectedLanguage === item.code ? <Ionicons name="checkmark-circle" size={18} color={colors.auric300} /> : null}
                  </Pressable>
                ))}
                <Text style={[styles.modalSectionTitle, styles.regionHeading]}>Region</Text>
                {REGIONS.map((item) => (
                  <Pressable key={item.name} onPress={() => setRegion(item.name)} style={[styles.choiceRow, region === item.name ? styles.choiceSelected : null]}>
                    <View style={styles.choiceCopy}>
                      <Text style={styles.choiceTitle}>{item.name}</Text>
                      <Text style={styles.choiceDetail}>{item.currency} · {item.format}</Text>
                    </View>
                    {region === item.name ? <Ionicons name="checkmark-circle" size={18} color={colors.auric300} /> : null}
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            {panel === "currency" ? (
              <ScrollView style={styles.modalScroll} keyboardShouldPersistTaps="handled">
                {loadingPanel ? <ActivityIndicator style={styles.loading} color={colors.auric300} /> : null}
                <TextInput value={currencySearch} onChangeText={setCurrencySearch} placeholder="Search currency" placeholderTextColor="rgba(245,240,255,0.4)" style={styles.searchInput} />
                <Text style={styles.modalSectionTitle}>Default Currency</Text>
                {filteredCurrencies.map((item) => (
                  <Pressable key={item.code} onPress={() => setDisplayCurrency(item.code)} style={[styles.choiceRow, displayCurrency === item.code ? styles.choiceSelected : null]}>
                    <View style={styles.choiceCopy}>
                      <Text style={styles.choiceTitle}>{item.code} · {item.name}</Text>
                      <Text style={styles.choiceDetail}>{item.symbol} · {item.type.toUpperCase()}{item.region ? ` · ${item.region}` : ""}</Text>
                    </View>
                    {displayCurrency === item.code ? <Ionicons name="checkmark-circle" size={18} color={colors.auric300} /> : null}
                  </Pressable>
                ))}
                <Text style={[styles.modalSectionTitle, styles.regionHeading]}>Transaction Currency</Text>
                <View style={styles.chipList}>
                  {CURRENCIES.map((item) => (
                    <Pressable key={item.code} onPress={() => setTransactionCurrency(item.code)} style={[styles.chip, transactionCurrency === item.code ? styles.chipActive : null]}>
                      <Text style={[styles.chipText, transactionCurrency === item.code ? styles.chipTextActive : null]}>{item.code}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.notice}>
                  <Ionicons name="information-circle-outline" size={16} color={colors.auric300} />
                  <Text style={styles.noticeText}>Currency selection changes display preferences only; it does not change asset balances or payment settlement currency.</Text>
                </View>
              </ScrollView>
            ) : null}

            {panel === "notifications" ? (
              <ScrollView style={styles.modalScroll}>
                <View style={styles.notice}>
                  <Ionicons name="shield-checkmark-outline" size={17} color={colors.auric300} />
                  <Text style={styles.noticeText}>Mandatory security, compliance and critical financial alerts cannot be disabled.</Text>
                </View>
                {loadingPanel ? <ActivityIndicator style={styles.loading} color={colors.auric300} /> : null}
                {!loadingPanel && !notificationPreferences.length && !panelError ? <Text style={styles.emptyText}>No notification preference categories were returned.</Text> : null}
                {notificationPreferences.map((preference) => (
                  <View key={preference.scope} style={styles.notificationCard}>
                    <View style={styles.notificationHeader}>
                      <Text style={styles.choiceTitle}>{preference.scope.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}</Text>
                      {preference.mandatory ? <Text style={styles.mandatoryBadge}>Mandatory</Text> : null}
                    </View>
                    <Text style={styles.choiceDetail}>{preference.scope === "marketing" ? "Product updates and promotional messages." : "Account and product updates for this category."}</Text>
                    <View style={styles.channelRow}>
                      {([
                        ["in_app_enabled", "In-app"],
                        ["email_enabled", "Email"],
                        ["push_enabled", "Push"],
                      ] as Array<[NotificationChannel, string]>).map(([key, label]) => (
                        <View key={key} style={styles.channel}>
                          <Text style={styles.channelLabel}>{label}</Text>
                          <Switch
                            value={preference[key]}
                            onValueChange={(enabled) => updateNotification(preference.scope, key, enabled)}
                            disabled={preference.mandatory === true || savingPanel || loadingPanel}
                            trackColor={{ false: "#36404d", true: "#39795d" }}
                            thumbColor={preference[key] ? "#72d3a0" : "#c2ccd6"}
                            accessibilityLabel={`${label} notifications for ${preference.scope}`}
                          />
                        </View>
                      ))}
                    </View>
                  </View>
                ))}
              </ScrollView>
            ) : null}

            {panel === "chart" ? (
              <ScrollView style={styles.modalScroll}>
                <Text style={styles.modalSectionTitle}>Chart Timezone</Text>
                <Text style={styles.choiceDetail}>Choose the timezone used to present chart times.</Text>
                <View style={styles.chipList}>
                  {TIME_ZONES.map((item) => (
                    <Pressable key={item} onPress={() => setTimeZone(item)} style={[styles.chip, timeZone === item ? styles.chipActive : null]}>
                      <Text style={[styles.chipText, timeZone === item ? styles.chipTextActive : null]}>{item}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.notice}>
                  <Ionicons name="information-circle-outline" size={16} color={colors.auric300} />
                  <Text style={styles.noticeText}>Percentage change display is currently controlled by the individual market chart.</Text>
                </View>
              </ScrollView>
            ) : null}

            {panelError ? <Text style={styles.error}>{panelError}</Text> : null}
            {panelMessage ? <Text style={styles.success}>{panelMessage}</Text> : null}
            {panel ? (
              <View style={styles.modalActions}>
                <Pressable onPress={() => setPanel(null)} style={styles.cancelButton}><Text style={styles.cancelText}>Close</Text></Pressable>
                <Pressable
                  onPress={() => {
                    if (panel === "language") void saveLanguageRegion();
                    if (panel === "currency") void saveCurrency();
                    if (panel === "notifications") void saveNotifications();
                    if (panel === "chart") void saveChartTimeZone();
                  }}
                  disabled={savingPanel || loadingPanel}
                  style={[styles.saveButton, savingPanel || loadingPanel ? styles.disabled : null]}
                >
                  {savingPanel ? <ActivityIndicator size="small" color={colors.cosmic950} /> : <Text style={styles.saveText}>Save Changes</Text>}
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cosmic950 },
  content: { paddingHorizontal: 15 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4, padding: 15, borderRadius: 19, borderWidth: 1, borderColor: "rgba(249,226,173,0.2)" },
  backButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.13)", backgroundColor: "rgba(255,255,255,0.05)" },
  headerCopy: { flex: 1 },
  eyebrow: { color: "rgba(245,240,255,0.52)", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.8, textTransform: "uppercase" },
  title: { marginTop: 3, color: colors.violetText, fontSize: 22, fontWeight: "700" },
  section: { marginTop: 17, padding: 8, borderRadius: 18, borderWidth: 1, borderColor: "rgba(139,167,255,0.13)", backgroundColor: "rgba(10,16,28,0.88)" },
  sectionTitle: { paddingHorizontal: 9, paddingTop: 5, paddingBottom: 7, color: "rgba(245,240,255,0.5)", fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 1.4, textTransform: "uppercase" },
  rowGroup: { gap: 1 },
  row: { minHeight: 55, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 7, paddingVertical: 8 },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.045)" },
  rowIcon: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.035)" },
  rowIconAccent: { borderColor: "rgba(249,226,173,0.29)", backgroundColor: "rgba(249,226,173,0.06)" },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 11 },
  rowDescription: { marginTop: 3, color: "rgba(245,240,255,0.46)", fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  unavailableText: { color: "rgba(245,240,255,0.52)" },
  unavailableLabel: { color: "rgba(245,240,255,0.34)", fontFamily: fonts.medium, fontSize: 8 },
  bannerError: { marginTop: 10, padding: 11, borderRadius: 12, color: "#fecdd3", fontFamily: fonts.body, fontSize: 11, backgroundColor: "rgba(248,113,113,0.08)" },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(2,6,15,0.8)" },
  modalSheet: { maxHeight: "92%", paddingHorizontal: 16, paddingTop: 16, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: "rgba(249,226,173,0.22)", backgroundColor: "#0d1220" },
  modalHeader: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 12 },
  modalHeaderCopy: { flex: 1 },
  modalEyebrow: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.4, textTransform: "uppercase" },
  modalTitle: { marginTop: 3, color: colors.violetText, fontFamily: fonts.display, fontSize: 19 },
  closeButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.07)" },
  modalScroll: { flexGrow: 0, maxHeight: "100%" },
  searchInput: { minHeight: 43, marginTop: 4, marginBottom: 11, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.04)", color: colors.violetText, fontFamily: fonts.body, fontSize: 12 },
  modalSectionTitle: { marginTop: 9, marginBottom: 7, color: "rgba(245,240,255,0.72)", fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 1.1, textTransform: "uppercase" },
  regionHeading: { marginTop: 15 },
  choiceRow: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "rgba(255,255,255,0.025)" },
  choiceSelected: { borderColor: "rgba(249,226,173,0.38)", backgroundColor: "rgba(249,226,173,0.07)" },
  choiceCopy: { flex: 1 },
  choiceTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  choiceDetail: { marginTop: 3, color: "rgba(245,240,255,0.48)", fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  chipList: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 9 },
  chip: { minHeight: 34, alignItems: "center", justifyContent: "center", paddingHorizontal: 11, borderRadius: 17, borderWidth: 1, borderColor: "rgba(255,255,255,0.11)", backgroundColor: "rgba(255,255,255,0.035)" },
  chipActive: { borderColor: "rgba(249,226,173,0.45)", backgroundColor: "rgba(249,226,173,0.1)" },
  chipText: { color: "rgba(245,240,255,0.65)", fontFamily: fonts.medium, fontSize: 10 },
  chipTextActive: { color: colors.auric300 },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginTop: 12, padding: 11, borderRadius: 13, backgroundColor: "rgba(249,226,173,0.07)" },
  noticeText: { flex: 1, color: "rgba(245,240,255,0.65)", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  notificationCard: { marginTop: 9, padding: 11, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "rgba(255,255,255,0.03)" },
  notificationHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  mandatoryBadge: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 8, textTransform: "uppercase" },
  channelRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 8 },
  channel: { alignItems: "center", gap: 2 },
  channelLabel: { color: "rgba(245,240,255,0.55)", fontFamily: fonts.medium, fontSize: 9 },
  loading: { marginTop: 18, marginBottom: 18 },
  emptyText: { paddingVertical: 18, color: "rgba(245,240,255,0.54)", fontFamily: fonts.body, fontSize: 11, textAlign: "center" },
  error: { marginTop: 8, padding: 10, borderRadius: 12, color: "#fecdd3", fontFamily: fonts.body, fontSize: 10, backgroundColor: "rgba(248,113,113,0.09)" },
  success: { marginTop: 8, padding: 10, borderRadius: 12, color: "#bbf7d0", fontFamily: fonts.body, fontSize: 10, backgroundColor: "rgba(74,222,128,0.09)" },
  modalActions: { flexDirection: "row", gap: 8, paddingTop: 12 },
  cancelButton: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  cancelText: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  saveButton: { flex: 1.5, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.auric300 },
  saveText: { color: colors.cosmic950, fontFamily: fonts.semibold, fontSize: 11 },
  disabled: { opacity: 0.5 },
});
