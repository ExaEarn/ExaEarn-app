import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Switch, Text, View } from "react-native";
import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";
import {
  fetchP2PExpressMerchantSettings,
  fetchP2PPreferences,
  restoreP2PPreferences,
  updateP2PExpressMerchantSettings,
  updateP2PPreferenceGroup,
  type P2PExpressMerchantSettings,
  type P2PPreferenceGroup,
  type P2PPreferenceSection,
  type P2PPreferences,
} from "../services/p2pPreferencesApi";

type Props = {
  fontsReady: boolean;
  assets: string[];
  fiatCurrencies: string[];
  paymentMethods: string[];
  onBack: () => void;
  onOpenNotifications: () => void;
  onOpenBlockedUsers: () => void;
  onOpenPreferredMerchants: () => void;
  onOpenSecurity: () => void;
  onOpenSupport: () => void;
  onOpenTradingGuidelines: () => void;
  onPreferencesLoaded?: (
    preferences: P2PPreferences,
    capabilities: { blockTradeEligible: boolean },
  ) => void;
};

const policyOptions = [
  { value: "balanced", label: "Balanced" },
  { value: "best_price", label: "Best price" },
  { value: "fastest_settlement", label: "Fastest settlement" },
  { value: "merchant_reliability", label: "Merchant reliability" },
];

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function unwrap(value: unknown): Record<string, unknown> {
  const envelope = record(value);
  const data = record(envelope.data);
  return Object.keys(data).length ? data : envelope;
}

function isBlockTradeEligible(value: unknown): boolean {
  const data = unwrap(value);
  const profile = record(data.merchant_profile);
  return profile.is_enabled === true
    && ["active", "approved"].includes(String(profile.status ?? "").toLowerCase());
}

function Section({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}
      </View>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

function Row({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function ActionRow({
  title,
  detail,
  icon,
  onPress,
}: {
  title: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <AnimatedPressable onPress={onPress} style={styles.actionRow} accessibilityRole="button">
      <Ionicons name={icon} size={19} color={colors.auric300} />
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDetail}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.muted} />
    </AnimatedPressable>
  );
}

export default function P2PSettingsScreen({
  fontsReady,
  assets,
  fiatCurrencies,
  paymentMethods,
  onBack,
  onOpenNotifications,
  onOpenBlockedUsers,
  onOpenPreferredMerchants,
  onOpenSecurity,
  onOpenSupport,
  onOpenTradingGuidelines,
  onPreferencesLoaded,
}: Props) {
  const { request, sessionValidationState, user } = useAuth();
  const countryCode = String(user?.country_code ?? user?.country ?? "").trim().toUpperCase();
  const recommendsNgn = ["NG", "NGA", "NIGERIA"].includes(countryCode) && fiatCurrencies.includes("NGN");
  const sessionVerified = sessionValidationState === "verified";
  const [preferences, setPreferences] = useState<P2PPreferences | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [savingKey, setSavingKey] = useState("");
  const [blockTradeEligible, setBlockTradeEligible] = useState(false);
  const [merchantApproved, setMerchantApproved] = useState(false);
  const [expressMerchantSettings, setExpressMerchantSettings] = useState<P2PExpressMerchantSettings | null>(null);
  const [capabilityNotice, setCapabilityNotice] = useState("");
  const [resetConfirmation, setResetConfirmation] = useState(false);

  const load = useCallback(async () => {
    if (!sessionVerified) {
      setLoading(false);
      setPreferences(null);
      setBlockTradeEligible(false);
      setMerchantApproved(false);
      setExpressMerchantSettings(null);
      return;
    }
    setLoading(true);
    setLoadingError("");
    setPreferences(null);
    setBlockTradeEligible(false);
    setMerchantApproved(false);
    setExpressMerchantSettings(null);
    setSaveError("");
    setCapabilityNotice("");
    const [settingsOutcome, blockTradeOutcome, merchantOutcome] = await Promise.allSettled([
      fetchP2PPreferences(request),
      request<unknown>("/api/v1/p2p/block-trade/eligibility", { method: "GET" }),
      fetchP2PExpressMerchantSettings(request),
    ]);
    const blockTradeAllowed = blockTradeOutcome.status === "fulfilled" && isBlockTradeEligible(blockTradeOutcome.value);
    setBlockTradeEligible(blockTradeAllowed);
    if (settingsOutcome.status === "fulfilled") {
      setPreferences(settingsOutcome.value);
      onPreferencesLoaded?.(settingsOutcome.value, { blockTradeEligible: blockTradeAllowed });
    }
    else {
      setPreferences(null);
      setLoadingError(errorText(settingsOutcome.reason, "P2P settings could not be loaded."));
    }
    if (blockTradeOutcome.status !== "fulfilled") setCapabilityNotice("Some permission-based settings are hidden until the service confirms your eligibility.");
    if (merchantOutcome.status === "fulfilled") {
      setMerchantApproved(merchantOutcome.value.eligible);
      setExpressMerchantSettings(merchantOutcome.value.settings);
    } else {
      setMerchantApproved(false);
      setExpressMerchantSettings(null);
      setCapabilityNotice("Merchant-only settings stay hidden until the server confirms your merchant privileges.");
    }
    setLoading(false);
  }, [onPreferencesLoaded, request, sessionVerified, user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const updatePreference = useCallback(async (
    group: P2PPreferenceGroup,
    key: string,
    value: string | boolean | string[],
  ) => {
    if (!preferences || savingKey) return;
    setSavingKey(`${group}.${key}`);
    setSaveError("");
    try {
      const saved = await updateP2PPreferenceGroup(request, group, { [key]: value });
      const updated = { ...preferences, [group]: { ...preferences[group], ...saved } };
      setPreferences(updated);
      onPreferencesLoaded?.(updated, { blockTradeEligible });
    } catch (error) {
      setSaveError(errorText(error, "Your P2P preference was not saved."));
    } finally {
      setSavingKey("");
    }
  }, [blockTradeEligible, onPreferencesLoaded, preferences, request, savingKey]);

  const restoreDefaults = useCallback(async () => {
    if (!preferences || savingKey) return;
    setSavingKey("restore");
    setSaveError("");
    try {
      const restored = await restoreP2PPreferences(request);
      setPreferences(restored);
      onPreferencesLoaded?.(restored, { blockTradeEligible });
      setResetConfirmation(false);
    } catch (error) {
      setSaveError(errorText(error, "Default P2P preferences could not be restored."));
    } finally {
      setSavingKey("");
    }
  }, [blockTradeEligible, onPreferencesLoaded, preferences, request, savingKey]);

  const updateExpressParticipation = useCallback(async (enabled: boolean) => {
    if (!merchantApproved || !expressMerchantSettings || savingKey) return;
    setSavingKey("express-merchant-enabled");
    setSaveError("");
    try {
      const updated = await updateP2PExpressMerchantSettings(request, expressMerchantSettings, enabled);
      if (!updated.eligible || !updated.settings) {
        setMerchantApproved(false);
        setExpressMerchantSettings(null);
        throw new Error("The server no longer confirms your Express merchant eligibility.");
      }
      setExpressMerchantSettings(updated.settings);
    } catch (error) {
      setSaveError(errorText(error, "Express merchant participation was not updated."));
    } finally {
      setSavingKey("");
    }
  }, [expressMerchantSettings, merchantApproved, request, savingKey]);

  const selectedPaymentMethods = useMemo(() => {
    const selected = preferences?.trading?.preferred_payment_methods;
    return Array.isArray(selected) ? selected.filter((item): item is string => typeof item === "string") : [];
  }, [preferences]);

  const cycleChoice = (group: P2PPreferenceGroup, key: string, options: string[]) => {
    if (!options.length) return;
    const current = preferences?.[group]?.[key];
    const index = options.indexOf(typeof current === "string" ? current : "");
    const next = options[(index + 1) % options.length];
    void updatePreference(group, key, next);
  };

  const settingValue = (group: P2PPreferenceGroup, key: string, fallback = "Not configured") => {
    const value = preferences?.[group]?.[key];
    return typeof value === "string" && value.trim() ? value.replaceAll("_", " ") : fallback;
  };

  const toggleSetting = (group: P2PPreferenceGroup, key: string, title: string, detail: string) => {
    const value = preferences?.[group]?.[key];
    const enabled = value === true;
    return (
      <Row key={`${group}.${key}`} title={title} detail={detail}>
        <Switch
          value={enabled}
          disabled={!preferences || typeof value !== "boolean" || Boolean(savingKey)}
          onValueChange={(next) => void updatePreference(group, key, next)}
          trackColor={{ false: "rgba(132,145,164,0.35)", true: "rgba(234,185,95,0.55)" }}
          thumbColor={enabled ? colors.auric300 : "#d5d9e2"}
          accessibilityLabel={title}
        />
      </Row>
    );
  };

  const selector = (group: P2PPreferenceGroup, key: string, title: string, options: string[]) => {
    const value = settingValue(group, key);
    return (
      <AnimatedPressable
        key={`${group}.${key}`}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${value}. Tap to change.`}
        disabled={!preferences || !options.length || Boolean(savingKey)}
        onPress={() => cycleChoice(group, key, options)}
        style={[styles.selectorRow, (!preferences || !options.length) ? styles.disabled : null]}
      >
        <View style={styles.rowCopy}>
          <Text style={styles.rowTitle}>{title}</Text>
          <Text style={styles.rowDetail}>{options.length ? `Current: ${value} · Tap to cycle available options` : "No supported options supplied by the P2P service"}</Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={colors.muted} />
      </AnimatedPressable>
    );
  };

  const paymentMethodToggle = (method: string) => {
    const selected = selectedPaymentMethods.includes(method);
    return (
      <AnimatedPressable
        key={method}
        disabled={!preferences || Boolean(savingKey)}
        onPress={() => void updatePreference(
          "trading",
          "preferred_payment_methods",
          selected ? selectedPaymentMethods.filter((item) => item !== method) : [...selectedPaymentMethods, method],
        )}
        style={[styles.methodChip, selected ? styles.methodChipSelected : null, !preferences ? styles.disabled : null]}
      >
        <Text style={[styles.methodChipText, selected ? styles.methodChipTextSelected : null]}>{method}</Text>
      </AnimatedPressable>
    );
  };

  return (
    <View style={styles.content}>
      <View style={styles.header}>
        <AnimatedPressable accessibilityLabel="Back to P2P profile" onPress={onBack} style={styles.backButton}>
          <Ionicons name="chevron-back" size={19} color={colors.violetText} />
        </AnimatedPressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>P2P PROFILE</Text>
          <Text style={[styles.title, fontsReady ? { fontFamily: fonts.display } : null]}>P2P Settings</Text>
        </View>
        {loading ? <ActivityIndicator size="small" color={colors.auric300} /> : null}
      </View>

      {!sessionVerified ? (
        <View style={styles.notice}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.statusWarning} />
          <Text style={styles.noticeText}>Verify your session to view and update P2P preferences.</Text>
        </View>
      ) : null}
      {loadingError ? (
        <View style={styles.errorPanel}>
          <Text style={styles.errorTitle}>P2P preferences unavailable</Text>
          <Text style={styles.errorText}>{loadingError}</Text>
          <Text style={styles.rowDetail}>The P2P settings endpoint is not currently available. Changes are disabled until server-backed preferences can be loaded.</Text>
          <AnimatedPressable onPress={() => void load()} style={styles.retryButton}><Text style={styles.retryText}>Retry</Text></AnimatedPressable>
        </View>
      ) : null}
      {saveError ? <Text accessibilityRole="alert" style={styles.errorText}>{saveError}</Text> : null}
      {capabilityNotice ? <Text style={styles.rowDetail}>{capabilityNotice}</Text> : null}

      <Section title="Trading Preferences" detail="Supported values come from the P2P service.">
        {selector("trading", "default_asset", "Default asset", assets)}
        {selector("trading", "default_fiat", "Default fiat currency", fiatCurrencies)}
        {recommendsNgn && !preferences?.trading?.default_fiat ? <Text style={styles.suggestion}>NGN is recommended for your region when you choose a default.</Text> : null}
        {selector("trading", "default_direction", "Default direction", ["buy", "sell"])}
        {selector("trading", "default_mode", "Default trading mode", ["p2p", "express", ...(blockTradeEligible ? ["block_trade"] : [])])}
        {selector("trading", "advertisement_sort", "Advertisement sorting", ["best_price", "completion_rate", "fastest_settlement"])}
        {toggleSetting("trading", "verified_merchants_only", "Prefer verified merchants", "Filter eligible merchants by verification status.")}
        <View style={styles.methodChoices}>
          <Text style={styles.rowTitle}>Preferred payment methods</Text>
          <Text style={styles.rowDetail}>Selections are discovery preferences only; settlement rules still apply.</Text>
          <View style={styles.chipWrap}>{paymentMethods.map(paymentMethodToggle)}</View>
          {!paymentMethods.length ? <Text style={styles.rowDetail}>No supported payment methods are currently available.</Text> : null}
        </View>
      </Section>

      <Section title="Express Preferences" detail="A refreshed indication never reserves liquidity or accepts a quote.">
        {selector("express", "matching_policy", "Matching policy", policyOptions.map((option) => option.value))}
        {selector("express", "preferred_payment_method", "Preferred payment method", paymentMethods)}
        {toggleSetting("express", "verified_merchants_only", "Prefer verified merchants", "Matching remains subject to eligibility and risk checks.")}
        {toggleSetting("express", "remember_last_amount", "Remember last amount", "Stores only the amount preference returned by the server.")}
        {toggleSetting("express", "quote_expiration_notifications", "Quote expiration alerts", "Notify when a quote is nearing expiry.")}
        {toggleSetting("express", "auto_refresh_indicative_rates", "Refresh indicative rates", "Indicative rates only; refresh does not create liquidity reservations.")}
      </Section>

      {blockTradeEligible ? (
        <Section title="Block Trade Preferences" detail="Approved limits, eligibility and compliance controls always take priority.">
          {selector("block_trade", "default_asset", "Default asset", assets)}
          {selector("block_trade", "preferred_fiat", "Preferred fiat currency", fiatCurrencies)}
          {selector("block_trade", "settlement_method", "Preferred settlement method", paymentMethods)}
          {selector("block_trade", "quote_sort", "Quote sorting", ["best_price", "fastest_settlement", "merchant_reliability"])}
          {toggleSetting("block_trade", "rfq_response_notifications", "RFQ response alerts", "Receive updates when a counterparty responds.")}
          {toggleSetting("block_trade", "negotiation_notifications", "Negotiation alerts", "Keep negotiation messages in the app.")}
          {toggleSetting("block_trade", "quote_expiration_reminders", "Quote expiration reminders", "Reminders do not accept or execute a quote.")}
        </Section>
      ) : null}

      <Section title="Notifications" detail="Manage notification channels and mandatory account alerts.">
        <ActionRow
          title="Notification settings"
          detail="Orders, communication, trading and account alerts"
          icon="notifications-outline"
          onPress={onOpenNotifications}
        />
      </Section>

      <Section title="Privacy and Safety" detail="Required merchant and counterparty disclosures cannot be hidden.">
        {toggleSetting("privacy", "display_online_status", "Display online status", "Optional P2P presence visibility.")}
        {toggleSetting("privacy", "display_last_active", "Display last active time", "Optional activity visibility.")}
        {toggleSetting("privacy", "show_merchant_profile", "Show merchant profile information", "Mandatory verification and marketplace statistics remain visible.")}
        {toggleSetting("privacy", "allow_non_order_messages", "Allow permitted non-order messages", "Required order and dispute communications are not affected.")}
        {toggleSetting("privacy", "optional_profile_visibility", "Optional profile visibility", "Personal identity and financial details remain protected.")}
        <View style={styles.safetyNotice}>
          <Ionicons name="shield-checkmark-outline" size={18} color={colors.auric300} />
          <Text style={styles.rowDetail}>Never release cryptocurrency based on screenshots or off-platform messages. Verify payments inside your financial account and keep order evidence available.</Text>
        </View>
        <ActionRow title="Blocked Users" detail="Manage counterparties restricted from new interactions" icon="person-remove-outline" onPress={onOpenBlockedUsers} />
        <ActionRow title="Trusted devices and two-factor authentication" detail="Managed in Account Security" icon="phone-portrait-outline" onPress={onOpenSecurity} />
        <ActionRow title="Trading guidelines" detail="Review payment, escrow, security and appeal guidance" icon="document-text-outline" onPress={onOpenTradingGuidelines} />
        <ActionRow title="Help & support" detail="Get help with safe settlement, orders and appeals" icon="help-circle-outline" onPress={onOpenSupport} />
      </Section>

      {merchantApproved ? (
        <Section title="Merchant Settings" detail="Existing orders and settlement obligations continue when offline.">
          <Row title="Participate in Express matching" detail="The server enforces approved merchant limits and verification requirements.">
            <Switch
              value={expressMerchantSettings?.enabled === true}
              disabled={!expressMerchantSettings || Boolean(savingKey)}
              onValueChange={(enabled) => void updateExpressParticipation(enabled)}
              trackColor={{ false: "rgba(132,145,164,0.35)", true: "rgba(234,185,95,0.55)" }}
              thumbColor={expressMerchantSettings?.enabled ? colors.auric300 : "#d5d9e2"}
              accessibilityLabel="Participate in Express matching"
            />
          </Row>
          {expressMerchantSettings ? (
            <Text style={styles.rowDetail}>
              Approved: {expressMerchantSettings.supportedAssets.join(", ") || "no assets"} · {expressMerchantSettings.supportedFiatCurrencies.join(", ") || "no fiat"} · {expressMerchantSettings.supportedPaymentMethods.join(", ") || "no payment methods"} · Max {expressMerchantSettings.maxConcurrentOrders} concurrent orders
            </Text>
          ) : <Text style={styles.rowDetail}>Merchant settings are unavailable until an approved Express configuration is returned by the server.</Text>}
          <Text style={styles.rowDetail}>Operating schedules, vacation mode, pausing orders, automatic replies and liquidity alerts require additional backend endpoints; they are not simulated here.</Text>
        </Section>
      ) : null}

      <Section title="Account Management">
        <ActionRow title="Preferred Merchants" detail="Save approved merchants for easier discovery" icon="star-outline" onPress={onOpenPreferredMerchants} />
        <ActionRow title="Security settings" detail="Manage trusted devices and step-up verification" icon="lock-closed-outline" onPress={onOpenSecurity} />
        <AnimatedPressable
          disabled={!preferences || Boolean(savingKey)}
          onPress={() => setResetConfirmation(true)}
          style={[styles.resetAction, !preferences ? styles.disabled : null]}
        >
          <Ionicons name="refresh-outline" size={18} color={colors.danger} />
          <View style={styles.rowCopy}>
            <Text style={styles.resetTitle}>Restore Default Settings</Text>
            <Text style={styles.rowDetail}>Resets ordinary P2P preferences only; blocks, security rules, orders and merchant limits are unchanged.</Text>
          </View>
        </AnimatedPressable>
      </Section>

      {savingKey ? <View style={styles.savingRow}><ActivityIndicator size="small" color={colors.auric300} /><Text style={styles.rowDetail}>Saving changes…</Text></View> : null}
      {resetConfirmation ? (
        <View style={styles.resetConfirmation}>
          <Text style={styles.resetTitle}>Restore default P2P preferences?</Text>
          <Text style={styles.rowDetail}>Only ordinary trading, notification and privacy preferences are reset. Blocked users, mandatory alerts, orders, payment methods, limits and merchant approvals are not changed.</Text>
          <View style={styles.buttonRow}>
            <AnimatedPressable onPress={() => setResetConfirmation(false)} style={styles.secondaryButton}><Text style={styles.secondaryText}>Cancel</Text></AnimatedPressable>
            <AnimatedPressable disabled={Boolean(savingKey)} onPress={() => void restoreDefaults()} style={styles.primaryButton}>
              <Text style={styles.primaryText}>{savingKey === "restore" ? "Restoring…" : "Restore defaults"}</Text>
            </AnimatedPressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 38, gap: 12, maxWidth: 900, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 11, marginBottom: 3 },
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cosmic800, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1, gap: 2 },
  eyebrow: { color: colors.auric300, fontSize: 9, letterSpacing: 1.3, fontFamily: fonts.semibold },
  title: { color: colors.violetText, fontSize: 21, fontFamily: fonts.semibold },
  section: { backgroundColor: "rgba(20,18,31,0.92)", borderColor: "rgba(132,145,164,0.15)", borderWidth: 1, borderRadius: 15, paddingHorizontal: 13, paddingTop: 13, paddingBottom: 6, gap: 5 },
  sectionHeading: { gap: 3, paddingBottom: 6 },
  sectionTitle: { color: colors.violetText, fontSize: 14, fontFamily: fonts.semibold },
  sectionDetail: { color: colors.muted, fontSize: 10, lineHeight: 15, fontFamily: fonts.body },
  suggestion: { color: colors.statusConnectivity, fontSize: 9, lineHeight: 14, fontFamily: fonts.body, paddingVertical: 5 },
  sectionBody: { gap: 0 },
  row: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, borderTopColor: "rgba(132,145,164,0.12)", borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { color: colors.violetText, fontSize: 11, fontFamily: fonts.medium },
  rowDetail: { color: colors.muted, fontSize: 9, lineHeight: 14, fontFamily: fonts.body },
  selectorRow: { minHeight: 50, flexDirection: "row", alignItems: "center", borderTopColor: "rgba(132,145,164,0.12)", borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8, gap: 7 },
  disabled: { opacity: 0.55 },
  methodChoices: { gap: 5, paddingTop: 10, paddingBottom: 7, borderTopColor: "rgba(132,145,164,0.12)", borderTopWidth: StyleSheet.hairlineWidth },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  methodChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 15, borderWidth: 1, borderColor: "rgba(132,145,164,0.25)", backgroundColor: "rgba(132,145,164,0.08)" },
  methodChipSelected: { borderColor: "rgba(234,185,95,0.55)", backgroundColor: "rgba(234,185,95,0.12)" },
  methodChipText: { color: colors.muted, fontSize: 9, fontFamily: fonts.medium },
  methodChipTextSelected: { color: colors.auric300 },
  safetyNotice: { flexDirection: "row", alignItems: "flex-start", gap: 9, paddingVertical: 11, borderTopColor: "rgba(132,145,164,0.12)", borderTopWidth: StyleSheet.hairlineWidth },
  actionRow: { minHeight: 57, flexDirection: "row", alignItems: "center", gap: 10, borderTopColor: "rgba(132,145,164,0.12)", borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  resetAction: { flexDirection: "row", gap: 10, alignItems: "flex-start", borderTopColor: "rgba(132,145,164,0.12)", borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 12 },
  resetTitle: { color: colors.danger, fontSize: 11, fontFamily: fonts.semibold },
  notice: { flexDirection: "row", alignItems: "center", gap: 9, padding: 12, borderWidth: 1, borderColor: "rgba(231,173,79,0.28)", backgroundColor: "rgba(231,173,79,0.08)", borderRadius: 10 },
  noticeText: { color: colors.violetText, fontSize: 10, lineHeight: 15, flex: 1, fontFamily: fonts.body },
  errorPanel: { padding: 13, borderRadius: 11, borderWidth: 1, borderColor: "rgba(239,90,103,0.28)", backgroundColor: "rgba(239,90,103,0.07)", gap: 5 },
  errorTitle: { color: colors.danger, fontSize: 12, fontFamily: fonts.semibold },
  errorText: { color: colors.danger, fontSize: 10, lineHeight: 15, fontFamily: fonts.body },
  retryButton: { alignSelf: "flex-start", paddingVertical: 7, paddingHorizontal: 10, borderRadius: 8, backgroundColor: "rgba(234,185,95,0.14)", marginTop: 3 },
  retryText: { color: colors.auric300, fontSize: 10, fontFamily: fonts.semibold },
  savingRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  resetConfirmation: { borderWidth: 1, borderColor: "rgba(234,185,95,0.24)", borderRadius: 12, padding: 13, gap: 8, backgroundColor: colors.cosmic900 },
  buttonRow: { flexDirection: "row", gap: 8, marginTop: 5 },
  secondaryButton: { flex: 1, minHeight: 38, borderRadius: 9, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(132,145,164,0.3)" },
  secondaryText: { color: colors.violetText, fontSize: 10, fontFamily: fonts.medium },
  primaryButton: { flex: 1, minHeight: 38, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: colors.auric400 },
  primaryText: { color: colors.cosmic950, fontSize: 10, fontFamily: fonts.semibold },
});
