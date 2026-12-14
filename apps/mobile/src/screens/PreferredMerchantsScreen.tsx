import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";
import {
  fetchPreferredP2PMerchants,
  removePreferredP2PMerchant,
  type P2PPage,
  type PreferredP2PMerchant,
} from "../services/p2pPreferencesApi";

type Props = {
  fontsReady: boolean;
  onBack: () => void;
};

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function PreferredMerchantsScreen({ fontsReady, onBack }: Props) {
  const { request, sessionValidationState } = useAuth();
  const [page, setPage] = useState<P2PPage<PreferredP2PMerchant>>({
    items: [],
    currentPage: 1,
    lastPage: 1,
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [removingId, setRemovingId] = useState("");
  const [confirmMerchant, setConfirmMerchant] = useState<PreferredP2PMerchant | null>(null);

  const load = useCallback(async () => {
    if (sessionValidationState !== "verified") {
      setLoading(false);
      setError("Verify your session to view preferred merchants.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      setPage(await fetchPreferredP2PMerchants(request, 1, ""));
    } catch (loadError) {
      setError(messageFrom(loadError, "Preferred merchants could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [request, sessionValidationState]);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async () => {
    if (!confirmMerchant || removingId) return;
    setRemovingId(confirmMerchant.id);
    setError("");
    try {
      await removePreferredP2PMerchant(request, confirmMerchant.id);
      setConfirmMerchant(null);
      await load();
    } catch (removeError) {
      setError(messageFrom(removeError, "The merchant was not removed from your preferences."));
    } finally {
      setRemovingId("");
    }
  };

  return (
    <View style={styles.content}>
      <View style={styles.header}>
        <AnimatedPressable accessibilityLabel="Back to P2P settings" onPress={onBack} style={styles.backButton}>
          <Ionicons name="chevron-back" size={19} color={colors.violetText} />
        </AnimatedPressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>P2P DISCOVERY</Text>
          <Text style={[styles.title, fontsReady ? { fontFamily: fonts.display } : null]}>Preferred Merchants</Text>
        </View>
        {loading ? <ActivityIndicator size="small" color={colors.auric300} /> : null}
      </View>
      <Text style={styles.intro}>Save merchants for easier discovery. Preferences never bypass eligibility, liquidity, blocked-user or risk controls.</Text>

      {error ? (
        <View style={styles.errorPanel}>
          <Text style={styles.errorTitle}>Preferred merchants unavailable</Text>
          <Text style={styles.errorText}>{error}</Text>
          <Text style={styles.rowDetail}>The app will not add or remove a merchant unless the server confirms the change. The preferred-merchant API is not currently registered in this backend.</Text>
          <AnimatedPressable onPress={() => void load()} style={styles.retryButton}><Text style={styles.retryText}>Retry</Text></AnimatedPressable>
        </View>
      ) : null}

      {!loading && !error && !page.items.length ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}><Ionicons name="star-outline" size={22} color={colors.auric300} /></View>
          <Text style={styles.emptyTitle}>No preferred merchants yet</Text>
          <Text style={styles.emptyText}>Add a merchant from their public P2P profile when that feature is available. Preferred status never changes the marketplace's safety checks.</Text>
        </View>
      ) : null}

      {page.items.map((merchant) => (
        <View key={merchant.id} style={styles.card}>
          <View style={styles.merchantTop}>
            {merchant.avatarUrl ? (
              <Image source={{ uri: merchant.avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}><Text style={styles.avatarText}>{merchant.displayName.trim().slice(0, 1).toUpperCase() || "M"}</Text></View>
            )}
            <View style={styles.merchantCopy}>
              <View style={styles.nameLine}>
                <Text style={styles.name} numberOfLines={1}>{merchant.displayName}</Text>
                {merchant.isVerified ? <Ionicons name="checkmark-circle" size={15} color={colors.auric300} /> : null}
              </View>
              <Text style={styles.rowDetail}>{merchant.availability || "Availability not provided"} · {merchant.isVerified ? "Verified merchant" : "Verification not provided"}</Text>
            </View>
          </View>
          <View style={styles.stats}>
            <View style={styles.stat}><Text style={styles.statValue}>{typeof merchant.completionRate === "number" ? `${merchant.completionRate.toFixed(1)}%` : "—"}</Text><Text style={styles.statLabel}>Completion rate</Text></View>
            <View style={styles.stat}><Text style={styles.statValue}>{typeof merchant.completedOrders === "number" ? merchant.completedOrders.toLocaleString() : "—"}</Text><Text style={styles.statLabel}>Completed orders</Text></View>
          </View>
          {merchant.tradingModes.length ? <Text style={styles.rowDetail}>Modes: {merchant.tradingModes.join(" · ")}</Text> : null}
          <AnimatedPressable disabled={Boolean(removingId)} onPress={() => setConfirmMerchant(merchant)} style={styles.removeButton}>
            <Ionicons name="remove-circle-outline" size={16} color={colors.danger} />
            <Text style={styles.removeText}>Remove from preferred</Text>
          </AnimatedPressable>
        </View>
      ))}

      {page.lastPage > 1 ? (
        <View style={styles.pagination}>
          <Text style={styles.rowDetail}>Page {page.currentPage} of {page.lastPage} · {page.total} merchants</Text>
          <AnimatedPressable onPress={() => void fetchPreferredP2PMerchants(request, Math.min(page.currentPage + 1, page.lastPage), "").then(setPage).catch((loadError: unknown) => setError(messageFrom(loadError, "Preferred merchants could not be loaded.")))} style={styles.retryButton}>
            <Text style={styles.retryText}>Next page</Text>
          </AnimatedPressable>
        </View>
      ) : null}

      {confirmMerchant ? (
        <View style={styles.confirmCard}>
          <Text style={styles.confirmTitle}>Remove preferred merchant?</Text>
          <Text style={styles.rowDetail}>{confirmMerchant.displayName} will no longer be prioritized in your discovery preferences. Mandatory eligibility and safety checks remain unchanged.</Text>
          <View style={styles.actions}>
            <AnimatedPressable disabled={Boolean(removingId)} onPress={() => setConfirmMerchant(null)} style={styles.secondaryButton}><Text style={styles.secondaryText}>Cancel</Text></AnimatedPressable>
            <AnimatedPressable disabled={Boolean(removingId)} onPress={() => void remove()} style={styles.primaryButton}>
              {removingId ? <ActivityIndicator size="small" color={colors.cosmic950} /> : <Text style={styles.primaryText}>Remove</Text>}
            </AnimatedPressable>
          </View>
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
  title: { color: colors.violetText, fontSize: 20, fontFamily: fonts.semibold },
  intro: { color: colors.muted, fontSize: 10, lineHeight: 15, fontFamily: fonts.body },
  errorPanel: { padding: 12, gap: 5, borderWidth: 1, borderColor: "rgba(239,90,103,0.28)", borderRadius: 10, backgroundColor: "rgba(239,90,103,0.07)" },
  errorTitle: { color: colors.danger, fontSize: 11, fontFamily: fonts.semibold },
  errorText: { color: colors.danger, fontSize: 9, lineHeight: 14, fontFamily: fonts.body },
  rowDetail: { color: colors.muted, fontSize: 9, lineHeight: 14, fontFamily: fonts.body },
  retryButton: { alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 6, backgroundColor: "rgba(234,185,95,0.12)", borderRadius: 7, marginTop: 3 },
  retryText: { color: colors.auric300, fontSize: 9, fontFamily: fonts.semibold },
  emptyState: { minHeight: 145, alignItems: "center", justifyContent: "center", padding: 22, gap: 7, borderRadius: 13, borderWidth: 1, borderColor: "rgba(132,145,164,0.15)", backgroundColor: "rgba(20,18,31,0.75)" },
  emptyIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(234,185,95,0.12)" },
  emptyTitle: { color: colors.violetText, fontSize: 13, fontFamily: fonts.semibold },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: "center", fontFamily: fonts.body, maxWidth: 380 },
  card: { padding: 12, gap: 10, borderRadius: 13, borderWidth: 1, borderColor: "rgba(132,145,164,0.15)", backgroundColor: "rgba(20,18,31,0.92)" },
  merchantTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  avatarFallback: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(111,143,175,0.2)" },
  avatarText: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold },
  merchantCopy: { flex: 1, gap: 3 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 5 },
  name: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold, flexShrink: 1 },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, padding: 8, borderRadius: 9, backgroundColor: "rgba(7,5,15,0.55)", gap: 3 },
  statValue: { color: colors.violetText, fontSize: 11, fontFamily: fonts.semibold },
  statLabel: { color: colors.muted, fontSize: 8, fontFamily: fonts.body },
  removeButton: { minHeight: 32, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5 },
  removeText: { color: colors.danger, fontSize: 9, fontFamily: fonts.medium },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  confirmCard: { padding: 13, gap: 8, borderRadius: 12, borderWidth: 1, borderColor: "rgba(234,185,95,0.24)", backgroundColor: colors.cosmic900 },
  confirmTitle: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold },
  actions: { flexDirection: "row", gap: 8, marginTop: 4 },
  secondaryButton: { flex: 1, minHeight: 36, borderWidth: 1, borderColor: "rgba(132,145,164,0.3)", borderRadius: 8, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: colors.violetText, fontSize: 9, fontFamily: fonts.medium },
  primaryButton: { flex: 1, minHeight: 36, borderRadius: 8, backgroundColor: colors.auric400, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.cosmic950, fontSize: 9, fontFamily: fonts.semibold },
});
