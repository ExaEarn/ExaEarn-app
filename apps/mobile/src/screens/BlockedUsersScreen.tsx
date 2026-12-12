import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";
import {
  blockP2PUser,
  fetchBlockedP2PUsers,
  reportP2PUser,
  unblockP2PUser,
  type BlockedP2PUser,
  type P2PPage,
  type P2PUserReportCategory,
} from "../services/p2pPreferencesApi";

type Props = {
  fontsReady: boolean;
  onBack: () => void;
  initialBlockTarget?: { userId: string; displayName: string } | null;
  onInitialBlockTargetConsumed?: () => void;
  initialReportTarget?: { userId: string; displayName: string } | null;
  onInitialReportTargetConsumed?: () => void;
};

const reasons = [
  "Suspicious activity",
  "Unprofessional behavior",
  "Payment issues",
  "Communication issues",
  "Unwanted interactions",
  "Other",
];
const reportCategories: Array<{ value: P2PUserReportCategory; label: string }> = [
  { value: "suspected_payment_fraud", label: "Suspected payment fraud" },
  { value: "fake_payment_receipt", label: "Fake payment receipt" },
  { value: "harassment", label: "Harassment" },
  { value: "suspicious_trading_activity", label: "Suspicious trading activity" },
  { value: "unauthorized_third_party_payment", label: "Unauthorized third-party payment" },
  { value: "unprofessional_conduct", label: "Unprofessional conduct" },
  { value: "attempted_off_platform_settlement", label: "Off-platform settlement" },
  { value: "other", label: "Other" },
];

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function displayDate(value?: string): string {
  if (!value) return "Date not provided";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date not provided" : date.toLocaleDateString();
}

export default function BlockedUsersScreen({
  fontsReady,
  onBack,
  initialBlockTarget = null,
  onInitialBlockTargetConsumed,
  initialReportTarget = null,
  onInitialReportTargetConsumed,
}: Props) {
  const { request, sessionValidationState } = useAuth();
  const [page, setPage] = useState<P2PPage<BlockedP2PUser>>({
    items: [],
    currentPage: 1,
    lastPage: 1,
    total: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [blockSheetVisible, setBlockSheetVisible] = useState(Boolean(initialBlockTarget));
  const [targetUserId, setTargetUserId] = useState(initialBlockTarget?.userId ?? "");
  const [targetDisplayName, setTargetDisplayName] = useState(initialBlockTarget?.displayName ?? "");
  const [reason, setReason] = useState("");
  const [selectedToUnblock, setSelectedToUnblock] = useState<BlockedP2PUser | null>(null);
  const [expandedReasonId, setExpandedReasonId] = useState("");
  const [busy, setBusy] = useState(false);
  const [reportingUser, setReportingUser] = useState<{ userId: string; displayName: string } | null>(null);
  const [reportCategory, setReportCategory] = useState<P2PUserReportCategory>("other");
  const [reportError, setReportError] = useState("");
  const [reportNotice, setReportNotice] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportConfirmed, setReportConfirmed] = useState(false);

  useEffect(() => {
    if (!initialBlockTarget) return;
    setTargetUserId(initialBlockTarget.userId);
    setTargetDisplayName(initialBlockTarget.displayName);
    setBlockSheetVisible(true);
    onInitialBlockTargetConsumed?.();
  }, [initialBlockTarget, onInitialBlockTargetConsumed]);

  useEffect(() => {
    if (!initialReportTarget) return;
    setReportingUser(initialReportTarget);
    setReportCategory("other");
    setReportError("");
    setReportConfirmed(false);
    onInitialReportTargetConsumed?.();
  }, [initialReportTarget, onInitialReportTargetConsumed]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setCurrentPage(1);
      setDebouncedSearch(search.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async (isRefresh = false) => {
    if (sessionValidationState !== "verified") {
      setLoading(false);
      setError("Verify your session to manage blocked users.");
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      setPage(await fetchBlockedP2PUsers(request, currentPage, debouncedSearch));
    } catch (loadError) {
      setError(messageFrom(loadError, "Blocked users could not be loaded."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [currentPage, debouncedSearch, request, sessionValidationState]);

  useEffect(() => {
    void load();
  }, [load]);

  const closeBlockSheet = () => {
    setBlockSheetVisible(false);
    setTargetUserId("");
    setTargetDisplayName("");
  };

  const closeReportSheet = () => {
    setReportingUser(null);
    setReportConfirmed(false);
    setReportError("");
  };

  const submitReport = async (blockAfterReport = false) => {
    if (!reportingUser || reportBusy) return;
    setReportBusy(true);
    setReportError("");
    setReportNotice("");
    let reportWasConfirmed = reportConfirmed;
    try {
      if (!reportWasConfirmed) {
        await reportP2PUser(request, reportingUser.userId, reportCategory);
        reportWasConfirmed = true;
        setReportConfirmed(true);
      }
      if (blockAfterReport) {
        await blockP2PUser(request, reportingUser.userId);
      }
      setReportNotice(blockAfterReport
        ? "Your report was received and the user was blocked."
        : "Your report was received by the service.");
      setReportingUser(null);
      setReportConfirmed(false);
      if (blockAfterReport) {
        setCurrentPage(1);
        void fetchBlockedP2PUsers(request, 1, debouncedSearch).then(setPage).catch((loadError: unknown) => {
          setError(messageFrom(loadError, "The user was blocked, but the list could not be refreshed."));
        });
      }
    } catch (reportError) {
      const message = messageFrom(reportError, "The report was not submitted.");
      setReportError(reportWasConfirmed && blockAfterReport
        ? `Your report was received, but blocking was not confirmed. ${message}`
        : message);
    } finally {
      setReportBusy(false);
    }
  };

  const submitBlock = async () => {
    const normalizedId = targetUserId.trim();
    if (!normalizedId || busy) return;
    setBusy(true);
    setError("");
    try {
      await blockP2PUser(request, normalizedId, reason);
      setBlockSheetVisible(false);
      setTargetUserId("");
      setTargetDisplayName("");
      setReason("");
      setCurrentPage(1);
      try {
        setPage(await fetchBlockedP2PUsers(request, 1, debouncedSearch));
      } catch (loadError) {
        setError(messageFrom(loadError, "The user was blocked, but the blocked-user list could not be refreshed."));
      }
    } catch (blockError) {
      setError(messageFrom(blockError, "The user was not blocked."));
    } finally {
      setBusy(false);
    }
  };

  const submitUnblock = async () => {
    if (!selectedToUnblock || busy) return;
    setBusy(true);
    setError("");
    try {
      await unblockP2PUser(request, selectedToUnblock.id);
      setSelectedToUnblock(null);
      setCurrentPage(1);
      setRefreshing(true);
      try {
        setPage(await fetchBlockedP2PUsers(request, 1, debouncedSearch));
      } catch (loadError) {
        setError(messageFrom(loadError, "The user was unblocked, but the blocked-user list could not be refreshed."));
      } finally {
        setRefreshing(false);
      }
    } catch (unblockError) {
      setError(messageFrom(unblockError, "The user was not unblocked."));
    } finally {
      setBusy(false);
    }
  };

  const apiUnavailable = /404|not found|not available|could not be loaded/i.test(error);

  return (
    <View style={styles.content}>
      <View style={styles.header}>
        <AnimatedPressable accessibilityLabel="Back to P2P profile" onPress={onBack} style={styles.backButton}>
          <Ionicons name="chevron-back" size={19} color={colors.violetText} />
        </AnimatedPressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>P2P SAFETY</Text>
          <Text style={[styles.title, fontsReady ? { fontFamily: fonts.display } : null]}>Blocked Users</Text>
        </View>
        {loading || refreshing ? <ActivityIndicator size="small" color={colors.auric300} /> : null}
      </View>
      <Text style={styles.intro}>Manage users you do not want to initiate new P2P trading interactions with.</Text>

      <View style={styles.countCard}>
        <View style={styles.countIcon}><Ionicons name="person-remove-outline" size={19} color={colors.auric300} /></View>
        <View style={styles.countCopy}>
          <Text style={styles.countLabel}>Total blocked users</Text>
          <Text style={styles.countValue}>{page.total}</Text>
        </View>
        <AnimatedPressable accessibilityRole="button" onPress={() => { setTargetUserId(""); setTargetDisplayName(""); setBlockSheetVisible(true); }} style={styles.primaryButton}>
          <Ionicons name="add" size={16} color={colors.cosmic950} />
          <Text style={styles.primaryText}>Block user</Text>
        </AnimatedPressable>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={17} color={colors.muted} />
        <TextInput
          accessibilityLabel="Search blocked users"
          value={search}
          onChangeText={setSearch}
          placeholder="Search blocked users"
          placeholderTextColor="rgba(245,240,255,0.42)"
          style={styles.searchInput}
          autoCapitalize="none"
          maxLength={100}
        />
        {search ? <AnimatedPressable accessibilityLabel="Clear search" onPress={() => setSearch("")}><Ionicons name="close-circle" size={17} color={colors.muted} /></AnimatedPressable> : null}
      </View>

      <View style={styles.protectionNotice}>
        <Ionicons name="information-circle-outline" size={18} color={colors.auric300} />
        <Text style={styles.noticeText}>Blocking applies to eligible future interactions. It does not cancel orders, release escrow, delete evidence, end disputes, or prevent required order and support communication.</Text>
      </View>

      {error ? (
        <View style={styles.errorPanel}>
          <Text style={styles.errorTitle}>{apiUnavailable ? "Blocked-user service unavailable" : "Could not update blocked users"}</Text>
          <Text style={styles.errorText}>{error}</Text>
          {apiUnavailable ? <Text style={styles.rowDetail}>The app will not report a block or unblock as successful until the backend confirms it.</Text> : null}
          <AnimatedPressable onPress={() => void load(true)} style={styles.retryButton}><Text style={styles.retryText}>Retry</Text></AnimatedPressable>
        </View>
      ) : null}
      {reportNotice ? <View style={styles.successNotice}><Ionicons name="checkmark-circle" size={16} color={colors.statusSuccess} /><Text style={styles.noticeText}>{reportNotice}</Text></View> : null}

      {!loading && !error && !page.items.length ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}><Ionicons name="people-outline" size={24} color={colors.auric300} /></View>
          <Text style={styles.emptyTitle}>{debouncedSearch ? "No matching users" : "No Blocked Users"}</Text>
          <Text style={styles.emptyText}>{debouncedSearch ? "Try a different search." : "Users you block will appear here. You can manage blocked trading counterparties at any time."}</Text>
        </View>
      ) : null}

      {page.items.map((person) => (
        <View key={person.id} style={styles.personCard}>
          <View style={styles.personTop}>
            {person.avatarUrl ? (
              <Image source={{ uri: person.avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}><Text style={styles.avatarText}>{person.displayName.trim().slice(0, 1).toUpperCase() || "P"}</Text></View>
            )}
            <View style={styles.personCopy}>
              <View style={styles.nameLine}>
                <Text style={styles.personName} numberOfLines={1}>{person.displayName}</Text>
                {person.isVerifiedMerchant ? <Ionicons name="checkmark-circle" size={15} color={colors.auric300} /> : null}
              </View>
              <Text style={styles.rowDetail}>{person.isVerifiedMerchant ? `${person.merchantClassification || "Verified merchant"} · ` : ""}Blocked {displayDate(person.blockedAt)}</Text>
            </View>
            <AnimatedPressable
              accessibilityLabel={expandedReasonId === person.id ? "Hide blocking reason" : "More options"}
              onPress={() => setExpandedReasonId((current) => current === person.id ? "" : person.id)}
              style={styles.moreButton}
            >
              <Ionicons name="ellipsis-horizontal" size={18} color={colors.muted} />
            </AnimatedPressable>
          </View>
          {expandedReasonId === person.id && person.reason ? (
            <Text style={styles.reasonText}>Private reason: {person.reason}</Text>
          ) : null}
          {expandedReasonId === person.id ? (
            <AnimatedPressable
              onPress={() => {
                setReportingUser({ userId: person.userId, displayName: person.displayName });
                setReportCategory("other");
                setReportError("");
                setReportConfirmed(false);
              }}
              style={styles.reportAction}
            >
              <Ionicons name="flag-outline" size={15} color={colors.statusWarning} />
              <Text style={styles.reportActionText}>Report User</Text>
            </AnimatedPressable>
          ) : null}
          <AnimatedPressable
            disabled={busy}
            onPress={() => setSelectedToUnblock(person)}
            style={styles.unblockButton}
          >
            <Text style={styles.unblockText}>Unblock</Text>
          </AnimatedPressable>
        </View>
      ))}

      {page.lastPage > 1 ? (
        <View style={styles.pagination}>
          <AnimatedPressable disabled={currentPage <= 1 || loading} onPress={() => setCurrentPage((value) => Math.max(1, value - 1))} style={[styles.pageButton, currentPage <= 1 ? styles.disabled : null]}>
            <Ionicons name="chevron-back" size={16} color={colors.violetText} />
            <Text style={styles.pageText}>Previous</Text>
          </AnimatedPressable>
          <Text style={styles.pageText}>{page.currentPage} / {page.lastPage}</Text>
          <AnimatedPressable disabled={currentPage >= page.lastPage || loading} onPress={() => setCurrentPage((value) => Math.min(page.lastPage, value + 1))} style={[styles.pageButton, currentPage >= page.lastPage ? styles.disabled : null]}>
            <Text style={styles.pageText}>Next</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.violetText} />
          </AnimatedPressable>
        </View>
      ) : null}

      <Modal visible={blockSheetVisible} transparent animationType="slide" onRequestClose={closeBlockSheet}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <View style={styles.sheetTitleGroup}>
                <Text style={[styles.sheetTitle, fontsReady ? { fontFamily: fonts.display } : null]}>Block this user?</Text>
                <Text style={styles.rowDetail}>Blocking prevents eligible new direct interactions and matching, subject to server policy.</Text>
              </View>
              <AnimatedPressable accessibilityLabel="Close block user sheet" onPress={closeBlockSheet} style={styles.closeButton}>
                <Ionicons name="close" size={20} color={colors.violetText} />
              </AnimatedPressable>
            </View>
            {targetDisplayName ? (
              <View style={styles.targetSummary}>
                <Text style={styles.fieldLabel}>Counterparty</Text>
                <Text style={styles.targetName}>{targetDisplayName}</Text>
              </View>
            ) : (
              <>
                <Text style={styles.fieldLabel}>Public P2P user ID</Text>
                <TextInput
                  accessibilityLabel="Public P2P user ID"
                  value={targetUserId}
                  onChangeText={setTargetUserId}
                  placeholder="Enter the user's public profile ID"
                  placeholderTextColor="rgba(245,240,255,0.4)"
                  style={styles.input}
                  autoCapitalize="none"
                  maxLength={120}
                />
              </>
            )}
            <Text style={styles.fieldLabel}>Optional reason</Text>
            <View style={styles.reasonChoices}>
              {reasons.map((item) => (
                <AnimatedPressable key={item} onPress={() => setReason((current) => current === item ? "" : item)} style={[styles.reasonChip, reason === item ? styles.reasonChipSelected : null]}>
                  <Text style={[styles.reasonChipText, reason === item ? styles.reasonChipTextSelected : null]}>{item}</Text>
                </AnimatedPressable>
              ))}
            </View>
            <View style={styles.protectionNotice}>
              <Ionicons name="shield-checkmark-outline" size={17} color={colors.auric300} />
              <Text style={styles.noticeText}>Existing orders, escrow, evidence, appeals and required communications remain available. Resolve active transactions through their normal order workflow.</Text>
            </View>
            {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
            <View style={styles.sheetActions}>
              <AnimatedPressable onPress={closeBlockSheet} style={styles.secondaryButton}><Text style={styles.secondaryText}>Cancel</Text></AnimatedPressable>
              <AnimatedPressable disabled={!targetUserId.trim() || busy} onPress={() => void submitBlock()} style={[styles.destructiveButton, (!targetUserId.trim() || busy) ? styles.disabled : null]}>
                {busy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.destructiveText}>Block User</Text>}
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(reportingUser)} transparent animationType="slide" onRequestClose={closeReportSheet}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <View style={styles.sheetTitleGroup}>
                <Text style={[styles.sheetTitle, fontsReady ? { fontFamily: fonts.display } : null]}>Report User</Text>
                <Text style={styles.rowDetail}>A report is a request for review, not proof of misconduct and not an automatic suspension.</Text>
              </View>
              <AnimatedPressable accessibilityLabel="Close report user sheet" onPress={closeReportSheet} style={styles.closeButton}>
                <Ionicons name="close" size={20} color={colors.violetText} />
              </AnimatedPressable>
            </View>
            <Text style={styles.fieldLabel}>Reason for report</Text>
            <View style={styles.reasonChoices}>
              {reportCategories.map((item) => (
                <AnimatedPressable key={item.value} onPress={() => setReportCategory(item.value)} style={[styles.reasonChip, reportCategory === item.value ? styles.reasonChipSelected : null]}>
                  <Text style={[styles.reasonChipText, reportCategory === item.value ? styles.reasonChipTextSelected : null]}>{item.label}</Text>
                </AnimatedPressable>
              ))}
            </View>
            <Text style={styles.rowDetail}>Supporting evidence upload is not available in the current P2P reporting API. Keep required order evidence in its order record.</Text>
            {reportConfirmed ? <Text style={styles.noticeText}>The report was received. You can still block this user separately.</Text> : null}
            {reportError ? <Text accessibilityRole="alert" style={styles.errorText}>{reportError}</Text> : null}
            <View style={styles.sheetActions}>
              <AnimatedPressable disabled={reportBusy} onPress={closeReportSheet} style={styles.secondaryButton}><Text style={styles.secondaryText}>Cancel</Text></AnimatedPressable>
              <AnimatedPressable disabled={reportBusy} onPress={() => void submitReport()} style={styles.primaryButton}>
                {reportBusy ? <ActivityIndicator size="small" color={colors.cosmic950} /> : <Text style={styles.primaryText}>{reportConfirmed ? "Report received" : "Report User"}</Text>}
              </AnimatedPressable>
              <AnimatedPressable disabled={reportBusy} onPress={() => void submitReport(true)} style={styles.destructiveButton}>
                {reportBusy ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.destructiveText}>{reportConfirmed ? "Block User" : "Report & Block"}</Text>}
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(selectedToUnblock)} transparent animationType="fade" onRequestClose={() => setSelectedToUnblock(null)}>
        <View style={styles.overlay}>
          <View style={styles.confirmCard}>
            <Text style={[styles.sheetTitle, fontsReady ? { fontFamily: fonts.display } : null]}>Unblock this user?</Text>
            <Text style={styles.rowDetail}>{selectedToUnblock?.displayName} may become eligible for future interactions again, subject to marketplace and compliance policies. Existing ads, orders or permissions will not be restored.</Text>
            {error ? <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text> : null}
            <View style={styles.sheetActions}>
              <AnimatedPressable disabled={busy} onPress={() => setSelectedToUnblock(null)} style={styles.secondaryButton}><Text style={styles.secondaryText}>Cancel</Text></AnimatedPressable>
              <AnimatedPressable disabled={busy} onPress={() => void submitUnblock()} style={styles.primaryButton}>
                {busy ? <ActivityIndicator size="small" color={colors.cosmic950} /> : <Text style={styles.primaryText}>Unblock User</Text>}
              </AnimatedPressable>
            </View>
          </View>
        </View>
      </Modal>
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
  intro: { color: colors.muted, fontSize: 11, lineHeight: 16, fontFamily: fonts.body },
  countCard: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, backgroundColor: "rgba(20,18,31,0.92)", borderRadius: 13, borderWidth: 1, borderColor: "rgba(132,145,164,0.15)" },
  countIcon: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(234,185,95,0.12)" },
  countCopy: { flex: 1, gap: 1 },
  countLabel: { color: colors.muted, fontSize: 9, fontFamily: fonts.body },
  countValue: { color: colors.violetText, fontSize: 18, fontFamily: fonts.semibold },
  primaryButton: { minHeight: 34, paddingHorizontal: 11, borderRadius: 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: colors.auric400 },
  primaryText: { color: colors.cosmic950, fontSize: 9, fontFamily: fonts.semibold },
  searchBox: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 11, borderRadius: 10, borderWidth: 1, borderColor: "rgba(132,145,164,0.2)", backgroundColor: "rgba(20,18,31,0.78)" },
  searchInput: { flex: 1, color: colors.violetText, fontSize: 11, fontFamily: fonts.body, paddingVertical: 8 },
  protectionNotice: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 11, borderRadius: 10, borderWidth: 1, borderColor: "rgba(234,185,95,0.2)", backgroundColor: "rgba(234,185,95,0.06)" },
  noticeText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14, fontFamily: fonts.body },
  personCard: { padding: 12, borderRadius: 13, backgroundColor: "rgba(20,18,31,0.92)", borderWidth: 1, borderColor: "rgba(132,145,164,0.15)", gap: 9 },
  personTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.cosmic800 },
  avatarFallback: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(111,143,175,0.2)", alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold },
  personCopy: { flex: 1, minWidth: 0, gap: 3 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 5 },
  personName: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold, flexShrink: 1 },
  rowDetail: { color: colors.muted, fontSize: 9, lineHeight: 14, fontFamily: fonts.body },
  moreButton: { padding: 6 },
  reasonText: { color: colors.muted, fontSize: 9, fontFamily: fonts.body },
  reportAction: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 5 },
  reportActionText: { color: colors.statusWarning, fontSize: 9, fontFamily: fonts.medium },
  unblockButton: { alignSelf: "flex-start", paddingHorizontal: 11, minHeight: 30, justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "rgba(111,143,175,0.4)" },
  unblockText: { color: colors.violetText, fontSize: 9, fontFamily: fonts.medium },
  emptyState: { minHeight: 150, alignItems: "center", justifyContent: "center", padding: 22, gap: 7, borderRadius: 13, borderWidth: 1, borderColor: "rgba(132,145,164,0.15)", backgroundColor: "rgba(20,18,31,0.75)" },
  emptyIcon: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(234,185,95,0.12)" },
  emptyTitle: { color: colors.violetText, fontSize: 13, fontFamily: fonts.semibold },
  emptyText: { color: colors.muted, fontSize: 10, lineHeight: 15, textAlign: "center", fontFamily: fonts.body, maxWidth: 360 },
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 5 },
  pageButton: { flexDirection: "row", alignItems: "center", gap: 4, padding: 7 },
  pageText: { color: colors.violetText, fontSize: 9, fontFamily: fonts.medium },
  disabled: { opacity: 0.45 },
  errorPanel: { padding: 12, gap: 5, borderWidth: 1, borderColor: "rgba(239,90,103,0.28)", borderRadius: 10, backgroundColor: "rgba(239,90,103,0.07)" },
  errorTitle: { color: colors.danger, fontSize: 11, fontFamily: fonts.semibold },
  errorText: { color: colors.danger, fontSize: 9, lineHeight: 14, fontFamily: fonts.body },
  successNotice: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 9, backgroundColor: "rgba(82,183,136,0.08)", borderWidth: 1, borderColor: "rgba(82,183,136,0.2)" },
  retryButton: { alignSelf: "flex-start", paddingHorizontal: 9, paddingVertical: 6, backgroundColor: "rgba(234,185,95,0.12)", borderRadius: 7, marginTop: 3 },
  retryText: { color: colors.auric300, fontSize: 9, fontFamily: fonts.semibold },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.modalOverlay },
  sheet: { gap: 11, padding: 16, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: colors.cosmic900, borderColor: "rgba(132,145,164,0.2)", borderWidth: 1, maxHeight: "90%" },
  sheetHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  sheetTitleGroup: { flex: 1, gap: 5 },
  sheetTitle: { color: colors.violetText, fontSize: 17, fontFamily: fonts.semibold },
  closeButton: { padding: 4 },
  fieldLabel: { color: colors.violetText, fontSize: 10, fontFamily: fonts.medium },
  targetSummary: { padding: 10, borderRadius: 9, backgroundColor: "rgba(132,145,164,0.1)", gap: 3 },
  targetName: { color: colors.violetText, fontSize: 11, fontFamily: fonts.semibold },
  input: { minHeight: 41, color: colors.violetText, fontSize: 11, borderWidth: 1, borderColor: "rgba(132,145,164,0.25)", borderRadius: 9, paddingHorizontal: 10, backgroundColor: "rgba(7,5,15,0.65)" },
  reasonChoices: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  reasonChip: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 14, borderWidth: 1, borderColor: "rgba(132,145,164,0.25)" },
  reasonChipSelected: { borderColor: "rgba(234,185,95,0.65)", backgroundColor: "rgba(234,185,95,0.12)" },
  reasonChipText: { color: colors.muted, fontSize: 9, fontFamily: fonts.body },
  reasonChipTextSelected: { color: colors.auric300 },
  sheetActions: { flexDirection: "row", gap: 9, marginTop: 3 },
  secondaryButton: { minHeight: 40, flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 9, borderWidth: 1, borderColor: "rgba(132,145,164,0.3)" },
  secondaryText: { color: colors.violetText, fontSize: 10, fontFamily: fonts.medium },
  destructiveButton: { minHeight: 40, flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: colors.statusError },
  destructiveText: { color: "#fff", fontSize: 10, fontFamily: fonts.semibold },
  confirmCard: { gap: 10, margin: 18, padding: 16, borderRadius: 15, backgroundColor: colors.cosmic900, borderColor: "rgba(132,145,164,0.2)", borderWidth: 1 },
});
