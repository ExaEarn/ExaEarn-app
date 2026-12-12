import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Switch, Text, View } from "react-native";
import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";
import {
  fetchAccountNotificationPreferences,
  updateAccountNotificationPreference,
  type AccountNotificationChannel,
  type AccountNotificationPreference,
} from "../services/p2pPreferencesApi";

type Props = {
  fontsReady: boolean;
  onBack: () => void;
};

const channelOptions: Array<{ key: AccountNotificationChannel; label: string }> = [
  { key: "in_app_enabled", label: "In-app" },
  { key: "push_enabled", label: "Push" },
  { key: "email_enabled", label: "Email" },
];

const scopeLabels: Record<string, { title: string; detail: string }> = {
  transactions: {
    title: "Orders and financial updates",
    detail: "Critical order and settlement notices required by account policy stay enabled.",
  },
  payments: {
    title: "Payment updates",
    detail: "Updates related to payment activity and confirmation.",
  },
  trading: {
    title: "Trading activity",
    detail: "P2P trading activity and communications.",
  },
  security: {
    title: "Security and compliance",
    detail: "Important security and compliance alerts required by account policy.",
  },
  support: {
    title: "Customer support",
    detail: "Replies and updates from customer support.",
  },
};

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function displayScope(scope: string): { title: string; detail: string } {
  return scopeLabels[scope] ?? {
    title: scope.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
    detail: "Notification preference managed by your account settings.",
  };
}

export default function P2PNotificationsScreen({ fontsReady, onBack }: Props) {
  const { request, sessionValidationState } = useAuth();
  const [preferences, setPreferences] = useState<AccountNotificationPreference[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [savingKey, setSavingKey] = useState("");
  const sessionVerified = sessionValidationState === "verified";

  const load = useCallback(async () => {
    if (!sessionVerified) {
      setLoading(false);
      setPreferences(null);
      setLoadingError("Verify your session to manage notification preferences.");
      return;
    }
    setLoading(true);
    setLoadingError("");
    try {
      setPreferences(await fetchAccountNotificationPreferences(request));
    } catch (error) {
      setPreferences(null);
      setLoadingError(errorText(error, "Notification preferences could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [request, sessionVerified]);

  useEffect(() => {
    void load();
  }, [load]);

  const updatePreference = async (
    scope: string,
    channel: AccountNotificationChannel,
    enabled: boolean,
  ) => {
    if (!preferences || savingKey) return;
    setSavingKey(`${scope}.${channel}`);
    setSaveError("");
    try {
      setPreferences(await updateAccountNotificationPreference(request, preferences, scope, channel, enabled));
    } catch (error) {
      setSaveError(errorText(error, "Notification preference was not saved."));
    } finally {
      setSavingKey("");
    }
  };

  return (
    <View style={styles.content}>
      <View style={styles.header}>
        <AnimatedPressable accessibilityLabel="Back to P2P settings" onPress={onBack} style={styles.backButton}>
          <Ionicons name="chevron-back" size={19} color={colors.violetText} />
        </AnimatedPressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>P2P PREFERENCES</Text>
          <Text style={[styles.title, fontsReady ? { fontFamily: fonts.display } : null]}>Notifications</Text>
        </View>
        {loading ? <ActivityIndicator size="small" color={colors.auric300} /> : null}
      </View>

      <View style={styles.notice}>
        <Ionicons name="information-circle-outline" size={18} color={colors.auric300} />
        <Text style={styles.noticeText}>
          These controls use your existing account notification preferences. Mandatory security and critical financial alerts cannot be turned off.
        </Text>
      </View>

      {loadingError ? (
        <View style={styles.errorPanel}>
          <Text style={styles.errorTitle}>Notifications unavailable</Text>
          <Text style={styles.errorText}>{loadingError}</Text>
          <AnimatedPressable onPress={() => void load()} style={styles.retryButton}>
            <Text style={styles.retryText}>Retry</Text>
          </AnimatedPressable>
        </View>
      ) : null}
      {saveError ? <Text accessibilityRole="alert" style={styles.errorText}>{saveError}</Text> : null}

      {preferences?.map((preference) => {
        const category = displayScope(preference.scope);
        return (
          <View key={preference.scope} style={styles.category}>
            <View style={styles.categoryHeading}>
              <Text style={styles.categoryTitle}>{category.title}</Text>
              <Text style={styles.categoryDetail}>{category.detail}</Text>
            </View>
            {channelOptions.map((channel) => {
              const enabled = preference[channel.key] || preference.mandatory;
              return (
                <View key={`${preference.scope}.${channel.key}`} style={styles.channelRow}>
                  <Text style={styles.channelLabel}>
                    {channel.label}{preference.mandatory ? " · Required" : ""}
                  </Text>
                  <Switch
                    value={enabled}
                    disabled={preference.mandatory || Boolean(savingKey)}
                    onValueChange={(next) => void updatePreference(preference.scope, channel.key, next)}
                    trackColor={{ false: "rgba(132,145,164,0.35)", true: "rgba(234,185,95,0.55)" }}
                    thumbColor={enabled ? colors.auric300 : "#d5d9e2"}
                    accessibilityLabel={`${category.title}, ${channel.label}`}
                  />
                </View>
              );
            })}
          </View>
        );
      })}

      {!loading && preferences && preferences.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="notifications-off-outline" size={22} color={colors.auric300} />
          <Text style={styles.categoryTitle}>No notification preferences available</Text>
          <Text style={styles.categoryDetail}>The notification service did not return any configurable categories.</Text>
        </View>
      ) : null}

      {preferences ? (
        <Text style={styles.footerText}>
          Separate Express, Block Trade, merchant-specific and SMS controls are not provided by the current notification API.
        </Text>
      ) : null}

      {savingKey ? (
        <View style={styles.savingRow}>
          <ActivityIndicator size="small" color={colors.auric300} />
          <Text style={styles.categoryDetail}>Saving notification preference…</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 38, gap: 12, maxWidth: 850, width: "100%", alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 11 },
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cosmic800, alignItems: "center", justifyContent: "center" },
  headerCopy: { flex: 1, gap: 2 },
  eyebrow: { color: colors.auric300, fontSize: 9, letterSpacing: 1.3, fontFamily: fonts.semibold },
  title: { color: colors.violetText, fontSize: 21, fontFamily: fonts.semibold },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 9, padding: 11, borderRadius: 10, borderWidth: 1, borderColor: "rgba(234,185,95,0.2)", backgroundColor: "rgba(234,185,95,0.06)" },
  noticeText: { flex: 1, color: colors.muted, fontSize: 10, lineHeight: 15, fontFamily: fonts.body },
  category: { padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(132,145,164,0.15)", backgroundColor: "rgba(20,18,31,0.92)", gap: 7 },
  categoryHeading: { gap: 3, paddingBottom: 5 },
  categoryTitle: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold },
  categoryDetail: { color: colors.muted, fontSize: 9, lineHeight: 14, fontFamily: fonts.body },
  channelRow: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderTopColor: "rgba(132,145,164,0.12)", borderTopWidth: StyleSheet.hairlineWidth },
  channelLabel: { flex: 1, color: colors.violetText, fontSize: 10, fontFamily: fonts.medium },
  errorPanel: { padding: 12, gap: 5, borderWidth: 1, borderColor: "rgba(239,90,103,0.28)", borderRadius: 10, backgroundColor: "rgba(239,90,103,0.07)" },
  errorTitle: { color: colors.danger, fontSize: 11, fontFamily: fonts.semibold },
  errorText: { color: colors.danger, fontSize: 10, lineHeight: 15, fontFamily: fonts.body },
  retryButton: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8, backgroundColor: "rgba(234,185,95,0.14)" },
  retryText: { color: colors.auric300, fontSize: 10, fontFamily: fonts.semibold },
  emptyState: { minHeight: 120, alignItems: "center", justifyContent: "center", padding: 18, gap: 7, borderRadius: 12, borderWidth: 1, borderColor: "rgba(132,145,164,0.15)", backgroundColor: "rgba(20,18,31,0.75)" },
  footerText: { color: colors.muted, fontSize: 9, lineHeight: 14, fontFamily: fonts.body },
  savingRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 },
});
