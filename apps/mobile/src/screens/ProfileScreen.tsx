import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type UserRecord = Record<string, unknown>;

type Props = {
  fontsReady: boolean;
  onBack: () => void;
  onOpenKyc: () => void;
  onOpenReferral: () => void;
  onOpenAbout: () => void;
  onOpenAppearance: () => void;
  onOpenLoginDevices: () => void;
  onOpenSecurity: () => void;
  onOpenChangePassword: () => void;
  onOpenNotifications: () => void;
  onOpenSupport: () => void;
  onOpenActivity: () => void;
  onOpenMerchant: () => void;
};

function record(value: unknown): UserRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as UserRecord : {};
}

function text(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function initialsFor(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "EX";
}

function resolveImageUrl(value: string, apiBaseUrl: string) {
  if (!value || /^(https?:|data:|blob:)/i.test(value)) return value;
  return `${apiBaseUrl.replace(/\/+$/, "")}${value.startsWith("/") ? value : `/${value}`}`;
}

function memberSince(value: unknown) {
  if (typeof value !== "string") return "Not available";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not available" : date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function maskPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length < 4) return value;
  return `${"*".repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

export default function ProfileScreen({
  fontsReady,
  onBack,
  onOpenKyc,
  onOpenReferral,
  onOpenAbout,
  onOpenAppearance,
  onOpenLoginDevices,
  onOpenSecurity,
  onOpenChangePassword,
  onOpenNotifications,
  onOpenSupport,
  onOpenActivity,
  onOpenMerchant,
}: Props) {
  const { user, request, apiBaseUrl, logout } = useAuth();
  const [account, setAccount] = useState<UserRecord>(record(user));
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [uidCopied, setUidCopied] = useState(false);
  const [uidCopyError, setUidCopyError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    void request<Record<string, unknown>>("/api/user", { method: "GET" })
      .then((payload) => {
        const freshUser = record(payload.user ?? record(payload.data).user);
        if (active && Object.keys(freshUser).length) setAccount(freshUser);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : "Account details could not be refreshed.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [request]);

  const name = text(account.name, "ExaEarn User");
  const uid = text(account.unique_user_id);
  const identity = record(account.profile_identity);
  const identityAvatar = record(identity.avatar);
  const profileImage = resolveImageUrl(
    text(identity.thumbnail_url, text(identity.image_url, text(account.picture))),
    apiBaseUrl,
  );
  const profileMark = text(identityAvatar.mark, text(identity.initials, initialsFor(name)));
  const kycLevel = Number(record(account.verification).kyc_level ?? account.kyc_level ?? 0);
  const accountStatus = account.email_verified_at
    ? kycLevel > 0 ? `Verified · KYC ${kycLevel}` : "Email verified"
    : "Verification pending";

  const copyUid = async () => {
    if (!uid) {
      setUidCopyError("UID is not available yet.");
      return;
    }
    setUidCopyError("");
    try {
      await Clipboard.setStringAsync(uid);
      setUidCopied(true);
    } catch (error: unknown) {
      setUidCopied(false);
      setUidCopyError(error instanceof Error ? error.message : "UID could not be copied.");
    }
  };

  const menuSections = useMemo(() => [
    {
      title: "Account",
      rows: [
        { title: "Profile Appearance", detail: "Photo, avatar and privacy", icon: "person-circle-outline" as const, action: onOpenAppearance },
        { title: "Security Settings", detail: "Devices, sessions and protections", icon: "shield-checkmark-outline" as const, action: onOpenSecurity },
        { title: "Verification (KYC)", detail: `Current status: ${accountStatus}`, icon: "ribbon-outline" as const, action: onOpenKyc },
        { title: "Merchant Application", detail: "Onboarding, eligibility and application status", icon: "business-outline" as const, action: onOpenMerchant },
        { title: "Referral Program", detail: text(account.referral_code, "Affiliate links, rewards and payouts"), icon: "people-outline" as const, action: onOpenReferral },
        { title: "Notifications", detail: "Manage account activity updates", icon: "notifications-outline" as const, action: onOpenNotifications },
        { title: "Help & Support", detail: "Contact ExaEarn support", icon: "help-circle-outline" as const, action: onOpenSupport },
        { title: "About ExaEarn", detail: "Mission, ecosystem and roadmap", icon: "information-circle-outline" as const, action: onOpenAbout },
      ],
    },
    {
      title: "Security",
      rows: [
        { title: "Change Password", detail: "Manage your account credentials", icon: "lock-closed-outline" as const, action: onOpenChangePassword },
        { title: "Login Devices", detail: "Review active sessions and devices", icon: "phone-portrait-outline" as const, action: onOpenLoginDevices },
        { title: "Activity Log", detail: "Review recent account activity", icon: "document-text-outline" as const, action: onOpenActivity },
      ],
    },
  ], [account.referral_code, accountStatus, onOpenAbout, onOpenActivity, onOpenAppearance, onOpenChangePassword, onOpenKyc, onOpenLoginDevices, onOpenMerchant, onOpenNotifications, onOpenReferral, onOpenSecurity, onOpenSupport]);

  const confirmLogout = () => {
    Alert.alert("Log out?", "You will need to sign in again to access your account.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log out",
        style: "destructive",
        onPress: () => {
          setLoggingOut(true);
          void logout({ fullSignOut: true }).finally(() => setLoggingOut(false));
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to dashboard">
          <Ionicons name="chevron-back" size={19} color={colors.violetText} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>Web3 Identity</Text>
          <Text style={[styles.title, fontsReady && { fontFamily: fonts.display }]}>ExaEarn Profile</Text>
        </View>
        {loading ? <ActivityIndicator size="small" color={colors.auric300} /> : null}
      </View>

      {loadError ? (
        <View style={styles.inlineNotice}>
          <Ionicons name="cloud-offline-outline" size={17} color={colors.statusWarning} />
          <Text style={styles.noticeText}>{loadError}</Text>
        </View>
      ) : null}

      <View style={styles.hero}>
        <View style={styles.heroGlow} />
        {profileImage ? (
          <Image source={{ uri: profileImage }} style={styles.avatar} />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.avatarText}>{profileMark}</Text>
          </View>
        )}
        <View style={styles.identityCopy}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <View style={styles.uidRow}>
            <Text style={styles.uid} numberOfLines={1}>UID {uid || "Pending"}</Text>
            <Pressable
              onPress={() => { void copyUid(); }}
              disabled={!uid}
              style={[styles.uidCopyButton, !uid ? styles.dim : null]}
              accessibilityRole="button"
              accessibilityLabel={uidCopied ? "UID copied" : "Copy UID"}
              accessibilityState={{ disabled: !uid }}
            >
              <Ionicons name={uidCopied ? "checkmark" : "copy-outline"} size={14} color={uidCopied ? colors.auric300 : colors.violetText} />
            </Pressable>
          </View>
          {uidCopyError ? <Text style={styles.uidCopyError}>{uidCopyError}</Text> : null}
          <View style={styles.kycBadge}>
            <Ionicons name="checkmark-circle" size={14} color={colors.auric300} />
            <Text style={styles.kycText}>KYC Level {Number.isFinite(kycLevel) ? kycLevel : 0}</Text>
          </View>
        </View>
        <Pressable onPress={onOpenAppearance} style={styles.editButton} accessibilityRole="button">
          <Ionicons name="create-outline" size={16} color={colors.cosmic950} />
          <Text style={styles.editButtonText}>Edit</Text>
        </Pressable>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Account Overview</Text>
        <View style={styles.overviewGrid}>
          <InfoCard label="Email address" value={text(account.email, "Not added")} icon="mail-outline" />
          <InfoCard label="Phone number" value={account.phone || account.phone_number ? maskPhone(String(account.phone ?? account.phone_number)) : "Not added"} icon="call-outline" />
          <InfoCard label="Account status" value={accountStatus} icon="shield-checkmark-outline" />
          <InfoCard label="Member since" value={memberSince(account.created_at)} icon="calendar-outline" />
        </View>
        <Pressable onPress={onOpenKyc} style={styles.verificationLink} accessibilityRole="button">
          <View style={styles.verificationLinkIcon}>
            <Ionicons name="ribbon-outline" size={18} color={colors.auric300} />
          </View>
          <View style={styles.verificationLinkCopy}>
            <Text style={styles.verificationLinkTitle}>Manage identity verification</Text>
            <Text style={styles.verificationLinkDetail}>KYC Level {Number.isFinite(kycLevel) ? kycLevel : 0} · {accountStatus}</Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color="rgba(245,240,255,0.42)" />
        </Pressable>
      </View>

      {menuSections.map((section) => (
        <View key={section.title} style={styles.section}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          <View style={styles.menu}>
            {section.rows.map((row, index) => (
              <Pressable
                key={row.title}
                onPress={() => { void row.action(); }}
                style={[styles.menuRow, index === section.rows.length - 1 ? styles.menuRowLast : null]}
                accessibilityRole="button"
              >
                <View style={styles.menuIcon}>
                  <Ionicons name={row.icon} size={18} color={colors.auric300} />
                </View>
                <View style={styles.menuCopy}>
                  <Text style={styles.menuTitle}>{row.title}</Text>
                  <Text style={styles.menuDetail} numberOfLines={1}>{row.detail}</Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color="rgba(245,240,255,0.42)" />
              </Pressable>
            ))}
          </View>
          {section.title === "Security" ? (
            <Text style={styles.securityNote}>Security features and backend availability are shown in the Security Center.</Text>
          ) : null}
        </View>
      ))}

      <Pressable onPress={confirmLogout} disabled={loggingOut} style={[styles.logoutButton, loggingOut ? styles.dim : null]}>
        {loggingOut ? <ActivityIndicator size="small" color="#fecdd3" /> : <Ionicons name="log-out-outline" size={18} color="#fecdd3" />}
        <Text style={styles.logoutText}>{loggingOut ? "Signing out..." : "Log out"}</Text>
      </Pressable>
    </ScrollView>
  );
}

function InfoCard({ label, value, icon }: { label: string; value: string; icon: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={styles.infoCard}>
      <View style={styles.infoHeading}>
        <Ionicons name={icon} size={14} color="rgba(245,240,255,0.52)" />
        <Text style={styles.infoLabel}>{label}</Text>
      </View>
      <Text style={styles.infoValue} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cosmic950 },
  content: { paddingHorizontal: 16, paddingTop: 52, paddingBottom: 36 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 18 },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.05)" },
  headerCopy: { flex: 1 },
  eyebrow: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 1.8, textTransform: "uppercase" },
  title: { marginTop: 3, color: colors.violetText, fontSize: 22, fontWeight: "700" },
  inlineNotice: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, marginBottom: 12, borderRadius: 14, borderWidth: 1, borderColor: "rgba(231,173,79,0.25)", backgroundColor: "rgba(231,173,79,0.08)" },
  noticeText: { flex: 1, color: colors.violetText, fontFamily: fonts.body, fontSize: 11 },
  hero: { position: "relative", flexDirection: "row", alignItems: "center", gap: 12, overflow: "hidden", padding: 15, borderRadius: 24, borderWidth: 1, borderColor: "rgba(249,226,173,0.24)", backgroundColor: "#151326" },
  heroGlow: { position: "absolute", right: -24, top: -40, width: 125, height: 125, borderRadius: 70, backgroundColor: "rgba(234,185,95,0.12)" },
  avatar: { width: 62, height: 62, borderRadius: 31, borderWidth: 2, borderColor: "rgba(249,226,173,0.55)" },
  avatarFallback: { width: 62, height: 62, alignItems: "center", justifyContent: "center", borderRadius: 31, borderWidth: 2, borderColor: "rgba(249,226,173,0.55)", backgroundColor: colors.cosmic700 },
  avatarText: { color: colors.auric300, fontFamily: fonts.display, fontSize: 20 },
  identityCopy: { flex: 1, minWidth: 0 },
  name: { color: colors.violetText, fontFamily: fonts.display, fontSize: 16 },
  uidRow: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 3 },
  uid: { flexShrink: 1, color: "rgba(245,240,255,0.58)", fontFamily: fonts.body, fontSize: 11 },
  uidCopyButton: { width: 27, height: 27, alignItems: "center", justifyContent: "center", borderRadius: 8, borderWidth: 1, borderColor: "rgba(249,226,173,0.2)", backgroundColor: "rgba(249,226,173,0.07)" },
  uidCopyError: { marginTop: 2, color: colors.statusWarning, fontFamily: fonts.body, fontSize: 9 },
  kycBadge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, marginTop: 6, borderRadius: 999, borderWidth: 1, borderColor: "rgba(249,226,173,0.22)", backgroundColor: "rgba(249,226,173,0.09)" },
  kycText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 9 },
  editButton: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, backgroundColor: colors.auric300 },
  editButtonText: { color: colors.cosmic950, fontFamily: fonts.semibold, fontSize: 11 },
  section: { marginTop: 20 },
  sectionTitle: { marginBottom: 10, color: "rgba(245,240,255,0.78)", fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.1, textTransform: "uppercase" },
  overviewGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  verificationLink: { minHeight: 62, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 11, marginTop: 10, borderRadius: 16, borderWidth: 1, borderColor: "rgba(249,226,173,0.2)", backgroundColor: "rgba(234,185,95,0.07)" },
  verificationLinkIcon: { width: 35, height: 35, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "rgba(249,226,173,0.09)" },
  verificationLinkCopy: { flex: 1, minWidth: 0 },
  verificationLinkTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  verificationLinkDetail: { marginTop: 3, color: "rgba(245,240,255,0.5)", fontFamily: fonts.body, fontSize: 9 },
  infoCard: { width: "48%", minHeight: 76, flexGrow: 1, padding: 11, borderRadius: 16, borderWidth: 1, borderColor: "rgba(139,167,255,0.12)", backgroundColor: "rgba(255,255,255,0.035)" },
  infoHeading: { flexDirection: "row", alignItems: "center", gap: 6 },
  infoLabel: { color: "rgba(245,240,255,0.49)", fontFamily: fonts.medium, fontSize: 9, textTransform: "uppercase" },
  infoValue: { marginTop: 8, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12 },
  menu: { overflow: "hidden", paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: "rgba(139,167,255,0.12)", backgroundColor: "rgba(10,16,28,0.88)" },
  menuRow: { minHeight: 65, flexDirection: "row", alignItems: "center", gap: 11, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.055)" },
  menuRowLast: { borderBottomWidth: 0 },
  menuIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "rgba(249,226,173,0.13)", backgroundColor: "rgba(249,226,173,0.06)" },
  menuCopy: { flex: 1, minWidth: 0 },
  menuTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12 },
  menuDetail: { marginTop: 3, color: "rgba(245,240,255,0.48)", fontFamily: fonts.body, fontSize: 10 },
  securityNote: { marginTop: 8, paddingHorizontal: 3, color: "rgba(245,240,255,0.42)", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  logoutButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 22, borderRadius: 15, borderWidth: 1, borderColor: "rgba(248,113,113,0.32)", backgroundColor: "rgba(248,113,113,0.07)" },
  logoutText: { color: "#fecdd3", fontFamily: fonts.semibold, fontSize: 12 },
  dim: { opacity: 0.6 },
});
