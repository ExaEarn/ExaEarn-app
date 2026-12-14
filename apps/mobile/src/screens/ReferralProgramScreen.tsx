import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as Crypto from "expo-crypto";
import QRCode from "react-native-qrcode-svg";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type Data = Record<string, unknown>;
type Tab = "Overview" | "Referrals" | "Earnings" | "Referral Tools" | "Payouts" | "Program / Tiers";
type Period = "today" | "7d" | "30d" | "90d" | "all";

const TABS: Tab[] = ["Overview", "Referrals", "Earnings", "Referral Tools", "Payouts", "Program / Tiers"];
const PERIODS: Array<{ value: Period; label: string }> = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7D" },
  { value: "30d", label: "30D" },
  { value: "90d", label: "90D" },
  { value: "all", label: "All Time" },
];
const GUARDRAILS = [
  "Only eligible product purchases create commission.",
  "No MLM, downlines or deposit-based rewards.",
  "Suspicious attribution and self-referrals can be disqualified.",
  "Payouts remain tied to your authenticated ExaEarn account.",
];
const PROGRAM_PRINCIPLES = [
  "Commission comes from approved product purchases.",
  "Referral attribution is verified server-side.",
  "Disqualified, cancelled or refunded activity does not earn commission.",
  "No recruitment chains or deposit-based payout mechanics.",
];

function record(value: unknown): Data {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
}

function string(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function numberValue(value: unknown) {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function formatAsset(value: unknown, asset = "EXAPOINT") {
  if (value === undefined || value === null || value === "") return "--";
  const parsed = numberValue(value);
  if (parsed === null) return `${String(value)} ${asset}`;
  return `${parsed.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 8 })} ${asset}`;
}

function formatPercent(value: unknown) {
  const parsed = numberValue(value);
  return parsed === null ? "--" : `${parsed.toFixed(2)}%`;
}

function formatBps(value: unknown) {
  const parsed = numberValue(value);
  return parsed === null ? "--" : `${(parsed / 100).toFixed(2)}%`;
}

function formatDate(value: unknown) {
  if (typeof value !== "string" || !value) return "--";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "--" : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function listFrom(payload: Data): Data[] {
  const data = record(payload.data);
  const items = Array.isArray(data.data) ? data.data : Array.isArray(payload.data) ? payload.data : [];
  return items.map(record);
}

export default function ReferralProgramScreen({
  fontsReady,
  onBack,
}: {
  fontsReady: boolean;
  onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { request, user } = useAuth();
  const payoutLock = useRef(false);
  const [activeTab, setActiveTab] = useState<Tab>("Overview");
  const [period, setPeriod] = useState<Period>("30d");
  const [overview, setOverview] = useState<Data | null>(null);
  const [referrals, setReferrals] = useState<Data[]>([]);
  const [earnings, setEarnings] = useState<Data[]>([]);
  const [tools, setTools] = useState<Data | null>(null);
  const [payouts, setPayouts] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [payoutBusy, setPayoutBusy] = useState(false);
  const [payoutMessage, setPayoutMessage] = useState("");
  const [payoutError, setPayoutError] = useState("");

  const loadAffiliate = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError("");

    try {
      const [overviewPayload, referralsPayload, earningsPayload, toolsPayload, payoutsPayload] = await Promise.all([
        request<Data>(`/api/affiliate/overview?period=${encodeURIComponent(period)}`, { method: "GET" }),
        request<Data>("/api/affiliate/referrals?per_page=12", { method: "GET" }),
        request<Data>("/api/affiliate/earnings?per_page=12", { method: "GET" }),
        request<Data>("/api/affiliate/tools", { method: "GET" }),
        request<Data>("/api/affiliate/payouts", { method: "GET" }),
      ]);

      setOverview(record(overviewPayload.data));
      setReferrals(listFrom(referralsPayload));
      setEarnings(listFrom(earningsPayload));
      setTools(record(toolsPayload.data));
      setPayouts(record(payoutsPayload.data));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "The Affiliate Program could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [period, request]);

  useEffect(() => {
    void loadAffiliate();
  }, [loadAffiliate]);

  const profile = record(overview?.profile);
  const stats = record(overview?.stats);
  const funnel = record(overview?.funnel);
  const payoutSummary = record(payouts?.summary);
  const referralLink = string(tools?.referral_link, string(profile.referral_link));
  const referralCode = string(tools?.referral_code, string(profile.affiliate_code, string(user?.referral_code, "--")));
  const payoutAsset = string(payoutSummary.asset, string(profile.payout_asset, "EXAPOINT"));
  const shareCopy = string(tools?.share_copy, "Join ExaEarn through my affiliate link. Rewards apply only to eligible, settled activity.");
  const availablePayout = string(payoutSummary.withdrawable, "0");

  const copyText = async (value: string) => {
    if (!value) {
      setError("A referral link is not available yet.");
      return;
    }
    setError("");
    try {
      await Clipboard.setStringAsync(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (copyError) {
      setError(copyError instanceof Error ? copyError.message : "The referral link could not be copied.");
    }
  };

  const shareReferral = async () => {
    if (!referralLink) {
      setError("A referral link is not available yet.");
      return;
    }
    try {
      await Share.share({ message: `${shareCopy}\n${referralLink}` });
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : "The referral link could not be shared.");
    }
  };

  const openSignup = async () => {
    if (!referralLink) return;
    try {
      await Linking.openURL(referralLink);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : "The referral signup link could not be opened.");
    }
  };

  const performPayout = async () => {
    if (payoutLock.current || (numberValue(availablePayout) ?? 0) <= 0) return;
    payoutLock.current = true;
    setPayoutBusy(true);
    setPayoutMessage("");
    setPayoutError("");
    try {
      const response = await request<Data>("/api/affiliate/payouts", {
        method: "POST",
        body: JSON.stringify({
          amount: availablePayout,
          asset: payoutAsset,
          idempotency_key: Crypto.randomUUID(),
        }),
      });
      const payout = record(response.data);
      const status = string(payout.status, "submitted");
      const reference = string(payout.payout_uuid, string(payout.request_uuid));
      setPayoutMessage(`Payout ${status.toLowerCase()}${reference ? ` · ${reference}` : ""}.`);
      await loadAffiliate(true);
    } catch (requestError) {
      setPayoutError(requestError instanceof Error ? requestError.message : "The payout request could not be completed.");
    } finally {
      payoutLock.current = false;
      setPayoutBusy(false);
    }
  };

  const confirmPayout = () => {
    if ((numberValue(availablePayout) ?? 0) <= 0) return;
    Alert.alert(
      "Withdraw available earnings?",
      `The full available balance of ${formatAsset(availablePayout, payoutAsset)} will be credited to your ExaPoints rewards.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Confirm payout", onPress: () => void performPayout() },
      ],
    );
  };

  const metricCards = [
    { label: "Total Clicks", value: stats.total_clicks ?? "--", icon: "link-outline" as const, accent: false },
    { label: "Total Signups", value: stats.total_signups ?? "--", icon: "people-outline" as const, accent: false },
    { label: "Active Subscribers", value: stats.active_subscribers ?? "--", icon: "checkmark-circle-outline" as const, accent: false },
    { label: "Lifetime Earnings", value: formatAsset(stats.lifetime_earnings, payoutAsset), icon: "gift-outline" as const, accent: true },
    { label: "Withdrawable", value: formatAsset(stats.withdrawable_earnings, payoutAsset), icon: "wallet-outline" as const, accent: true },
    { label: "Conversion Rate", value: formatPercent(stats.conversion_rate), icon: "sparkles-outline" as const, accent: false },
  ];

  return (
    <View style={styles.fill}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable onPress={onBack} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back to profile">
            <Ionicons name="chevron-back" size={18} color={colors.violetText} />
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <View style={styles.headerBadge}>
            <Ionicons name="shield-checkmark-outline" size={14} color={colors.auric300} />
            <Text style={styles.headerBadgeText}>Affiliate Program</Text>
          </View>
          <Text style={[styles.title, fontsReady && { fontFamily: fonts.display }]}>ExaEarn Affiliate</Text>
          <Text style={styles.subtitle}>Earn rewards when eligible users join through your referral and purchase qualifying ExaEarn products.</Text>
          <View style={styles.profileGrid}>
            <InfoPill label="Affiliate Code" value={referralCode} />
            <InfoPill label="Tier" value={string(profile.tier_name, "Starter")} />
            <InfoPill label="Commission Rate" value={formatBps(profile.commission_rate_bps)} />
            <InfoPill label="Payout Asset" value={payoutAsset} />
          </View>
        </View>

        <View style={styles.periodToolbar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.periodList}>
            {PERIODS.map((item) => (
              <Pressable
                key={item.value}
                onPress={() => setPeriod(item.value)}
                style={[styles.periodChip, period === item.value ? styles.periodChipActive : null]}
                accessibilityRole="button"
                accessibilityState={{ selected: period === item.value }}
              >
                <Text style={[styles.periodText, period === item.value ? styles.periodTextActive : null]}>{item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable onPress={() => void loadAffiliate(true)} style={styles.refreshButton} disabled={refreshing} accessibilityRole="button">
            {refreshing ? <ActivityIndicator size="small" color={colors.auric300} /> : <Ionicons name="refresh-outline" size={17} color={colors.violetText} />}
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map((tab) => (
            <Pressable
              key={tab}
              onPress={() => setActiveTab(tab)}
              style={[styles.tab, activeTab === tab ? styles.tabActive : null]}
              accessibilityRole="button"
              accessibilityState={{ selected: activeTab === tab }}
            >
              <Text style={[styles.tabText, activeTab === tab ? styles.tabTextActive : null]}>{tab}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {error ? (
          <View style={styles.errorCard} accessibilityRole="alert">
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => void loadAffiliate()} style={styles.errorRetry} accessibilityRole="button">
              <Text style={styles.errorRetryText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator size="small" color={colors.auric300} />
            <Text style={styles.mutedText}>Loading affiliate data…</Text>
          </View>
        ) : (
          <>
            <View style={styles.metricsGrid}>
              {metricCards.map((item) => <MetricCard key={item.label} {...item} />)}
            </View>
            <Panel title="Performance Funnel" icon="sparkles-outline">
              <FunnelRow label="Link Clicks" value={funnel.clicks} />
              <FunnelRow label="Signups" value={funnel.signups} />
              <FunnelRow label="Eligible Users" value={funnel.eligible_users} />
              <FunnelRow label="Plan Purchases" value={funnel.plan_purchases} />
              <FunnelRow label="Commission Earned" value={formatAsset(funnel.commission_earned, payoutAsset)} accent />
            </Panel>
            {activeTab === "Overview" ? (
              <OverviewContent
                referralLink={referralLink}
                payoutAsset={payoutAsset}
                shareCopy={shareCopy}
                copied={copied}
                onCopy={() => void copyText(referralLink)}
                onOpenSignup={() => void openSignup()}
                onShare={() => void shareReferral()}
              />
            ) : null}
            {activeTab === "Referrals" ? <ReferralsContent items={referrals} /> : null}
            {activeTab === "Earnings" ? <EarningsContent items={earnings} payoutAsset={payoutAsset} /> : null}
            {activeTab === "Referral Tools" ? (
              <ReferralToolsContent
                link={referralLink}
                shareCopy={shareCopy}
                copied={copied}
                onCopy={() => void copyText(referralLink)}
                onShare={() => void shareReferral()}
              />
            ) : null}
            {activeTab === "Payouts" ? (
              <PayoutsContent
                payouts={payouts}
                payoutAsset={payoutAsset}
                busy={payoutBusy}
                message={payoutMessage}
                error={payoutError}
                onWithdraw={confirmPayout}
              />
            ) : null}
            {activeTab === "Program / Tiers" ? <ProgramContent profile={profile} /> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Panel({ title, icon, children }: { title: string; icon?: keyof typeof Ionicons.glyphMap; children: ReactNode }) {
  return (
    <View style={styles.panel}>
      {title ? (
        <View style={styles.panelHeading}>
          {icon ? <Ionicons name={icon} size={16} color={colors.auric300} /> : null}
          <Text style={styles.panelTitle}>{title}</Text>
        </View>
      ) : null}
      <View style={styles.panelBody}>{children}</View>
    </View>
  );
}

function InfoPill({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoPill}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>{value || "--"}</Text>
    </View>
  );
}

function MetricCard({ label, value, icon, accent }: { label: string; value: unknown; icon: keyof typeof Ionicons.glyphMap; accent: boolean }) {
  return (
    <View style={styles.metricCard}>
      <View style={[styles.metricIcon, accent ? styles.metricIconAccent : null]}>
        <Ionicons name={icon} size={17} color={accent ? colors.auric300 : "#d8e0ee"} />
      </View>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, accent ? styles.metricValueAccent : null]} numberOfLines={1}>{String(value)}</Text>
    </View>
  );
}

function FunnelRow({ label, value, accent = false }: { label: string; value: unknown; accent?: boolean }) {
  return (
    <View style={styles.funnelRow}>
      <Text style={styles.funnelLabel}>{label}</Text>
      <Text style={[styles.funnelValue, accent ? styles.metricValueAccent : null]}>{value === undefined || value === null ? "--" : String(value)}</Text>
    </View>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.sectionSubtitle}>{subtitle}</Text>
    </View>
  );
}

function OverviewContent({
  referralLink,
  payoutAsset,
  shareCopy,
  copied,
  onCopy,
  onOpenSignup,
  onShare,
}: {
  referralLink: string;
  payoutAsset: string;
  shareCopy: string;
  copied: boolean;
  onCopy: () => void;
  onOpenSignup: () => void;
  onShare: () => void;
}) {
  return (
    <>
      <Panel title="Overview">
        <SectionHeading title="Your Referral Link" subtitle="Share your program link with new ExaEarn users." />
        <View style={styles.linkCard}>
          <Text style={styles.eyebrow}>Referral Link</Text>
          <Text style={styles.linkValue} selectable>{referralLink || "Not available yet."}</Text>
          <View style={styles.actionRow}>
            <SmallAction label={copied ? "Copied" : "Copy Link"} icon={copied ? "checkmark-outline" : "copy-outline"} primary onPress={onCopy} />
            {referralLink ? <SmallAction label="Open Signup" icon="open-outline" onPress={onOpenSignup} /> : null}
          </View>
        </View>
        <View style={styles.linkCard}>
          <Text style={styles.eyebrow}>Reward Basis</Text>
          <Text style={styles.bodyText}>Commission is created only after eligible ExaAI subscriptions are successfully purchased and verified.</Text>
          <Text style={styles.detailText}>Primary payout asset: {payoutAsset}. {shareCopy}</Text>
        </View>
      </Panel>
      <ShareToolsCard link={referralLink} onShare={onShare} />
      <GuardrailsCard />
    </>
  );
}

function ReferralsContent({ items }: { items: Data[] }) {
  return (
    <Panel title="Referrals">
      <SectionHeading title="Attributed Referrals" subtitle="Privacy-safe view of referred users and their qualification state." />
      {items.length ? items.map((item, index) => (
        <View key={`${string(item.referral)}-${index}`} style={styles.dataCard}>
          <View style={styles.dataCardHeading}>
            <Text style={styles.dataCardTitle}>{string(item.referral, "Referral")}</Text>
            <Text style={styles.statusText}>{string(item.status, "--")}</Text>
          </View>
          <InfoPair label="Joined" value={formatDate(item.joined_date)} />
          <InfoPair label="Product" value={string(item.eligible_product, "--")} />
          <InfoPair label="Plan" value={string(item.plan, "--")} />
          <InfoPair label="Commission" value={string(item.commission_status, "--")} />
        </View>
      )) : <EmptyState text="No referrals have been attributed yet." />}
    </Panel>
  );
}

function EarningsContent({ items, payoutAsset }: { items: Data[]; payoutAsset: string }) {
  return (
    <Panel title="Earnings">
      <SectionHeading title="Affiliate Earnings" subtitle="Commission-level record of approved and paid rewards." />
      {items.length ? items.map((item, index) => (
        <View key={`${string(item.date)}-${index}`} style={styles.dataCard}>
          <View style={styles.dataCardHeading}>
            <Text style={styles.dataCardTitle}>{formatDate(item.date)}</Text>
            <Text style={styles.statusText}>{string(item.status, "--")}</Text>
          </View>
          <InfoPair label="Referral" value={string(item.referral, "--")} />
          <InfoPair label="Product" value={string(item.product, "--")} />
          <InfoPair label="Plan" value={string(item.plan, "--")} />
          <InfoPair label="Purchase" value={formatAsset(item.purchase_amount, payoutAsset)} />
          <InfoPair label="Commission" value={formatAsset(item.commission_amount, payoutAsset)} accent />
        </View>
      )) : <EmptyState text="No earnings have been generated yet." />}
    </Panel>
  );
}

function ReferralToolsContent({
  link,
  shareCopy,
  copied,
  onCopy,
  onShare,
}: {
  link: string;
  shareCopy: string;
  copied: boolean;
  onCopy: () => void;
  onShare: () => void;
}) {
  return (
    <>
      <Panel title="Referral Tools">
        <SectionHeading title="Share Your Link" subtitle="Use your link, QR code and native share actions." />
        <View style={styles.linkCard}>
          <Text style={styles.linkValue} selectable>{link || "No affiliate link available."}</Text>
          <View style={styles.actionRow}>
            <SmallAction label={copied ? "Copied" : "Copy"} icon={copied ? "checkmark-outline" : "copy-outline"} primary onPress={onCopy} />
            <SmallAction label="Share" icon="share-social-outline" onPress={onShare} />
          </View>
          <Text style={styles.detailText}>{shareCopy}</Text>
        </View>
      </Panel>
      <ShareToolsCard link={link} onShare={onShare} />
    </>
  );
}

function ShareToolsCard({ link, onShare }: { link: string; onShare: () => void }) {
  return (
    <Panel title="Share Tools" icon="qr-code-outline">
      {link ? (
        <View style={styles.qrContainer}>
          <QRCode value={link} size={172} backgroundColor="#ffffff" color="#0b1322" />
        </View>
      ) : (
        <EmptyState text="A QR code will appear when your referral link is available." />
      )}
      <Text style={styles.detailText}>Use your affiliate link in posts, campaigns and QR placements. Attribution remains server-verified.</Text>
      {link ? <SmallAction label="Share Referral Link" icon="share-social-outline" onPress={onShare} /> : null}
    </Panel>
  );
}

function PayoutsContent({
  payouts,
  payoutAsset,
  busy,
  message,
  error,
  onWithdraw,
}: {
  payouts: Data | null;
  payoutAsset: string;
  busy: boolean;
  message: string;
  error: string;
  onWithdraw: () => void;
}) {
  const summary = record(payouts?.summary);
  const items = Array.isArray(payouts?.items) ? payouts.items.map(record) : [];
  const withdrawable = numberValue(summary.withdrawable) ?? 0;
  return (
    <Panel title="Payouts">
      <SectionHeading title="Affiliate Payouts" subtitle="Withdrawable rewards and payout request history." />
      <View style={styles.payoutCard}>
        <Text style={styles.eyebrow}>Withdrawable Earnings</Text>
        <Text style={styles.payoutAmount}>{formatAsset(summary.withdrawable, payoutAsset)}</Text>
        <Text style={styles.detailText}>Already paid: {formatAsset(summary.paid, payoutAsset)}</Text>
        <SmallAction
          label={busy ? "Processing…" : "Withdraw Available Earnings"}
          icon="wallet-outline"
          primary
          disabled={busy || withdrawable <= 0}
          onPress={onWithdraw}
        />
        {message ? <Text style={styles.successText}>{message}</Text> : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
      <Text style={styles.tableTitle}>Payout History</Text>
      {items.length ? items.map((item, index) => (
        <View key={string(item.payout_uuid, `payout-${index}`)} style={styles.dataCard}>
          <View style={styles.dataCardHeading}>
            <Text style={styles.dataCardTitle}>{string(item.payout_uuid, string(item.request_uuid, "Payout"))}</Text>
            <Text style={styles.statusText}>{string(item.status, "--")}</Text>
          </View>
          <InfoPair label="Amount" value={formatAsset(item.amount, string(item.asset, payoutAsset))} />
          <InfoPair label="Date" value={formatDate(item.requested_at)} />
        </View>
      )) : <EmptyState text="No payout requests yet." />}
    </Panel>
  );
}

function ProgramContent({ profile }: { profile: Data }) {
  return (
    <Panel title="Program / Tiers">
      <SectionHeading title="Program / Tiers" subtitle="Current program rules and the tier visible on your affiliate profile." />
      <View style={styles.linkCard}>
        <Text style={styles.dataCardTitle}>Current Tier</Text>
        <Text style={styles.tierName}>{string(profile.tier_name, "Starter")}</Text>
        <Text style={styles.detailText}>Base commission rate: {formatBps(profile.commission_rate_bps)} on qualifying ExaAI subscriptions.</Text>
      </View>
      <View style={styles.linkCard}>
        <Text style={styles.dataCardTitle}>Program Principles</Text>
        {PROGRAM_PRINCIPLES.map((item) => <Bullet key={item} text={item} />)}
      </View>
    </Panel>
  );
}

function GuardrailsCard() {
  return (
    <Panel title="Program Guardrails" icon="shield-checkmark-outline">
      {GUARDRAILS.map((item) => <Bullet key={item} text={item} />)}
    </Panel>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <View style={styles.bulletRow}>
      <View style={styles.bullet} />
      <Text style={styles.bodyText}>{text}</Text>
    </View>
  );
}

function InfoPair({ label, value, accent = false }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.infoPair}>
      <Text style={styles.infoPairLabel}>{label}</Text>
      <Text style={[styles.infoPairValue, accent ? styles.metricValueAccent : null]} numberOfLines={2}>{value}</Text>
    </View>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <View style={styles.emptyState}>
      <Ionicons name="file-tray-outline" size={24} color="rgba(216,224,238,0.42)" />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

function SmallAction({
  label,
  icon,
  onPress,
  primary = false,
  disabled = false,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.smallAction, primary ? styles.smallActionPrimary : null, disabled ? styles.disabled : null]}
      accessibilityRole="button"
    >
      <Ionicons name={icon} size={15} color={primary ? colors.cosmic950 : colors.violetText} />
      <Text style={[styles.smallActionText, primary ? styles.smallActionTextPrimary : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#070B14" },
  content: { paddingHorizontal: 15, gap: 12 },
  header: { padding: 15, borderRadius: 22, borderWidth: 1, borderColor: "rgba(212,175,55,0.22)", backgroundColor: "#101827" },
  backButton: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 14, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.045)" },
  backText: { color: "#d8e0ee", fontFamily: fonts.medium, fontSize: 11 },
  headerBadge: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: "rgba(212,175,55,0.3)", backgroundColor: "rgba(212,175,55,0.1)" },
  headerBadgeText: { color: "#f3d88f", fontFamily: fonts.medium, fontSize: 10 },
  title: { marginTop: 10, color: "#f8f1de", fontSize: 25, fontWeight: "700" },
  subtitle: { marginTop: 5, color: "#aeb7c7", fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  profileGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  infoPill: { width: "48%", minHeight: 55, flexGrow: 1, padding: 9, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(12,20,36,0.82)" },
  infoLabel: { color: "#8a96aa", fontFamily: fonts.medium, fontSize: 9, textTransform: "uppercase" },
  infoValue: { marginTop: 4, color: "#f4f7fb", fontFamily: fonts.semibold, fontSize: 11 },
  periodToolbar: { flexDirection: "row", alignItems: "center", gap: 7 },
  periodList: { gap: 6, paddingVertical: 2 },
  periodChip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.055)" },
  periodChipActive: { backgroundColor: "#1f2a3d" },
  periodText: { color: "#9da8ba", fontFamily: fonts.medium, fontSize: 10 },
  periodTextActive: { color: "#f3d88f" },
  refreshButton: { minWidth: 38, minHeight: 38, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.11)", backgroundColor: "rgba(255,255,255,0.05)" },
  tabs: { gap: 7, paddingVertical: 1 },
  tab: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.04)" },
  tabActive: { borderColor: "#d4af37", backgroundColor: "#d4af37" },
  tabText: { color: "#c9d3e3", fontFamily: fonts.medium, fontSize: 10 },
  tabTextActive: { color: "#111827", fontFamily: fonts.semibold },
  loadingCard: { minHeight: 125, alignItems: "center", justifyContent: "center", gap: 9, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#101827" },
  mutedText: { color: "#9da8ba", fontFamily: fonts.body, fontSize: 11 },
  errorCard: { padding: 12, borderRadius: 14, borderWidth: 1, borderColor: "rgba(252,165,165,0.3)", backgroundColor: "rgba(58,16,22,0.3)" },
  errorText: { color: "#fbc4c4", fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  errorRetry: { alignSelf: "flex-start", paddingHorizontal: 11, paddingVertical: 7, marginTop: 9, borderRadius: 9, borderWidth: 1, borderColor: "rgba(255,255,255,0.13)" },
  errorRetryText: { color: "#fff", fontFamily: fonts.medium, fontSize: 10 },
  metricsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metricCard: { width: "48%", minHeight: 105, flexGrow: 1, padding: 11, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#101827" },
  metricIcon: { width: 31, height: 31, alignItems: "center", justifyContent: "center", marginBottom: 8, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.1)" },
  metricIconAccent: { backgroundColor: "rgba(212,175,55,0.15)" },
  metricLabel: { color: "#8a96aa", fontFamily: fonts.medium, fontSize: 9, textTransform: "uppercase" },
  metricValue: { marginTop: 5, color: "#f4f7fb", fontFamily: fonts.semibold, fontSize: 14 },
  metricValueAccent: { color: "#f3d88f" },
  panel: { padding: 13, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#101827" },
  panelHeading: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 11 },
  panelTitle: { color: "#f8f1de", fontFamily: fonts.semibold, fontSize: 14 },
  panelBody: { gap: 9 },
  funnelRow: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "#0b1322" },
  funnelLabel: { flex: 1, color: "#b7c2d6", fontFamily: fonts.body, fontSize: 11 },
  funnelValue: { color: "#f4f7fb", fontFamily: fonts.semibold, fontSize: 11 },
  sectionHeading: { gap: 4, marginBottom: 3 },
  sectionTitle: { color: "#f8f1de", fontFamily: fonts.semibold, fontSize: 14 },
  sectionSubtitle: { color: "#98a1b2", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  linkCard: { padding: 12, borderRadius: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#0b1322", gap: 8 },
  eyebrow: { color: "#8a96aa", fontFamily: fonts.medium, fontSize: 9, letterSpacing: 0.8, textTransform: "uppercase" },
  linkValue: { color: "#e5ebf5", fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  bodyText: { color: "#d7ddea", fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  detailText: { color: "#9da8ba", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  smallAction: { minHeight: 37, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 11, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#111827" },
  smallActionPrimary: { borderColor: "#d4af37", backgroundColor: "#d4af37" },
  smallActionText: { color: "#d8e0ee", fontFamily: fonts.medium, fontSize: 10 },
  smallActionTextPrimary: { color: "#111827", fontFamily: fonts.semibold },
  disabled: { opacity: 0.5 },
  qrContainer: { alignSelf: "center", padding: 12, borderRadius: 16, backgroundColor: "#fff" },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  bullet: { width: 6, height: 6, marginTop: 5, borderRadius: 3, backgroundColor: colors.auric300 },
  dataCard: { padding: 11, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "#0b1322", gap: 7 },
  dataCardHeading: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 1 },
  dataCardTitle: { flex: 1, color: "#f8f1de", fontFamily: fonts.semibold, fontSize: 11 },
  statusText: { color: "#d8e0ee", fontFamily: fonts.medium, fontSize: 10 },
  infoPair: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  infoPairLabel: { color: "#8a96aa", fontFamily: fonts.body, fontSize: 10 },
  infoPairValue: { flex: 1, color: "#e4eaf5", fontFamily: fonts.medium, fontSize: 10, textAlign: "right" },
  emptyState: { minHeight: 84, alignItems: "center", justifyContent: "center", gap: 8, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0b1322" },
  emptyText: { color: "#8d9ab0", fontFamily: fonts.body, fontSize: 10, textAlign: "center", lineHeight: 15 },
  payoutCard: { padding: 13, borderRadius: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#0b1322", gap: 9 },
  payoutAmount: { color: "#f3d88f", fontFamily: fonts.display, fontSize: 21 },
  tableTitle: { marginTop: 5, color: "#f8f1de", fontFamily: fonts.semibold, fontSize: 12 },
  successText: { color: "#86efac", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  tierName: { marginTop: 6, color: "#f3d88f", fontFamily: fonts.display, fontSize: 20 },
});
