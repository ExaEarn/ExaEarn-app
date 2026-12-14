import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors, fonts } from "../theme/colors";

type Props = { fontsReady: boolean; onBack: () => void };

const STATS = [
  { label: "Total supply", value: "1,000,000,000 EXA", hint: "Fixed Genesis Supply" },
  { label: "Token type", value: "Utility / Governance", hint: "Multi-Use Across ExaEarn" },
  { label: "Chain strategy", value: "MULTI CHAIN", hint: "Ecosystem" },
  { label: "Token status", value: "Pre Launch", hint: "Initial deployment to be announced. Contract address not yet deployed." },
  {
    label: "Mission",
    value: "Ecosystem Value Engine",
    hint: "ExaToken is designed to reward contributions, stimulate ecosystem activity, and enable value exchange across the ExaEarn Labs ecosystem.",
  },
  { label: "Community & engagement", value: "Stay Connected", hint: "Join discussions, events, and campaigns to shape ExaEarn Labs." },
];

const UTILITIES = [
  { icon: "swap-horizontal-outline" as const, title: "Transaction Fees", description: "Use EXA for low-fee payments and internal protocol operations." },
  { icon: "business-outline" as const, title: "Staking Mechanism", description: "Stake EXA to secure ecosystem pools and unlock yield tiers." },
  { icon: "podium-outline" as const, title: "Governance & Voting", description: "Vote on treasury priorities, upgrades, and key DAO proposals." },
  { icon: "gift-outline" as const, title: "Rewards System", description: "Earn EXA from quests, campaign actions, referrals, and activity milestones." },
  { icon: "diamond-outline" as const, title: "NFT Payments", description: "Pay for NFT minting, listing, and premium assets using EXA." },
];

const ALLOCATIONS = [
  { label: "Public & Community", percentage: 40, color: "#e5bd63" },
  { label: "Staking Rewards", percentage: 20, color: "#a855f7" },
  { label: "Team & Advisors", percentage: 15, color: "#22d3ee" },
  { label: "Partnerships", percentage: 10, color: "#f97316" },
  { label: "Ecosystem Development", percentage: 10, color: "#ec4899" },
  { label: "Reserve & Liquidity", percentage: 5, color: "#a5b4fc" },
];

const COMMUNITIES = [
  { icon: "chatbubbles-outline" as const, name: "Discord", action: "Join Now" },
  { icon: "send-outline" as const, name: "Telegram", action: "Join Now" },
  { icon: "logo-twitter" as const, name: "Twitter", action: "Follow" },
];

function StatCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statHint}>{hint}</Text>
    </View>
  );
}

export default function TokenScreen({ fontsReady, onBack }: Props) {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.shell}>
          <View style={styles.header}>
            <Pressable onPress={onBack} style={styles.backButton} accessibilityRole="button">
              <Ionicons name="chevron-back" size={18} color={colors.auric300} />
              <Text style={styles.backText}>Back</Text>
            </Pressable>
            <View style={styles.heroRow}>
              <View style={styles.heroCopy}>
                <View style={styles.brandLine}>
                  <Text style={styles.brand}>Exa</Text>
                  <Text style={styles.brandToken}>Token</Text>
                </View>
                <Text style={styles.tagline}>Native token powering the ExaEarn Labs Ecosystem</Text>
                <Text style={styles.description}>
                  ExaToken aligns utility, rewards, and governance into one asset layer powering DeFi flows across staking, NFT activity, payments, and ecosystem participation.
                </Text>
                <View style={styles.launchNotice}>
                  <Ionicons name="information-circle-outline" size={16} color={colors.auric300} />
                  <Text style={styles.launchText}>Pre-launch: initial deployment and contract address have not been announced.</Text>
                </View>
              </View>
              <View style={styles.coinOuter}>
                <View style={styles.coinInner}>
                  <Ionicons name="diamond" size={48} color={colors.auric300} />
                  <Text style={styles.coinText}>EXA</Text>
                </View>
              </View>
            </View>
            {!fontsReady ? <Text style={styles.statHint}>Loading brand fonts...</Text> : null}
          </View>

          <View style={styles.statsGrid}>
            {STATS.map((item) => <StatCard key={item.label} {...item} />)}
          </View>

          <View style={styles.section}>
            <SectionHeading icon="cube-outline" title="Token Utility" />
            <View style={styles.utilityGrid}>
              {UTILITIES.map((item) => (
                <View key={item.title} style={styles.utilityCard}>
                  <View style={styles.utilityIcon}><Ionicons name={item.icon} size={20} color={colors.auric300} /></View>
                  <Text style={styles.utilityTitle}>{item.title}</Text>
                  <Text style={styles.utilityDescription}>{item.description}</Text>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.section}>
            <SectionHeading icon="scale-outline" title="Tokenomics" />
            <View style={styles.panel}>
              {ALLOCATIONS.map((item) => (
                <View key={item.label} style={styles.allocationCard}>
                  <View style={styles.allocationHeading}>
                    <Text style={styles.allocationLabel}>{item.label}</Text>
                    <Text style={styles.allocationPercent}>{item.percentage}%</Text>
                  </View>
                  <View style={styles.track}>
                    <View style={[styles.fill, { width: `${item.percentage}%`, backgroundColor: item.color }]} />
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.splitSection}>
            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Your ExaToken Rewards</Text>
              <View style={styles.balanceRow}>
                <Text style={styles.balanceLabel}>Token Balance</Text>
                <Text style={styles.balanceValue}>0.000 EXA</Text>
              </View>
              <View style={styles.balanceRow}>
                <Text style={styles.balanceLabel}>Rewards Earned</Text>
                <Text style={styles.balanceValue}>0.000 EXA</Text>
              </View>
              <View style={[styles.claimButton, styles.disabledButton]}>
                <Ionicons name="wallet-outline" size={18} color={colors.muted} />
                <Text style={styles.disabledButtonText}>Claiming unavailable before launch</Text>
              </View>
              <Text style={styles.statHint}>No EXA claim transaction is currently available.</Text>
            </View>

            <View style={styles.panel}>
              <Text style={styles.panelTitle}>Roadmap Access</Text>
              <Text style={styles.description}>
                Follow upcoming utility expansions, reward phases, exchange milestones, and governance releases.
              </Text>
              <View style={styles.roadmapButton}>
                <Ionicons name="compass-outline" size={18} color={colors.muted} />
                <Text style={styles.disabledButtonText}>Roadmap coming soon</Text>
                <Ionicons name="open-outline" size={17} color={colors.muted} />
              </View>
            </View>
          </View>

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Community & Engagement</Text>
            <Text style={styles.description}>Stay connected and be part of the ExaEarn Labs ecosystem.</Text>
            <Text style={styles.communityLead}>Join our growing community to:</Text>
            <View style={styles.bulletList}>
              <Bullet text="Receive updates about ExaToken launch and rewards." />
              <Bullet text="Participate in discussions, events, and campaigns." />
              <Bullet text="Share ideas and feedback to help shape the ecosystem." />
            </View>
            <View style={styles.communityGrid}>
              {COMMUNITIES.map((item) => (
                <View key={item.name} style={styles.communityButton}>
                  <View style={styles.communityIdentity}>
                    <View style={styles.socialIcon}><Ionicons name={item.icon} size={15} color={colors.auric300} /></View>
                    <Text style={styles.communityName}>{item.name}</Text>
                  </View>
                  <Text style={styles.comingSoon}>{item.action} · Soon</Text>
                </View>
              ))}
            </View>
            <View style={[styles.communityCta, styles.disabledButton]}>
              <Text style={styles.disabledButtonText}>Community links will be announced with the token launch.</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SectionHeading({ icon, title }: { icon: keyof typeof Ionicons.glyphMap; title: string }) {
  return (
    <View style={styles.sectionHeading}>
      <Ionicons name={icon} size={20} color={colors.auric300} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <View style={styles.bulletRow}>
      <View style={styles.bullet} />
      <Text style={styles.description}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cosmic950 },
  content: { padding: 14, paddingBottom: 34 },
  shell: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 24, padding: 13, gap: 20 },
  header: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 20, padding: 14, gap: 12 },
  backButton: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, paddingVertical: 4 },
  backText: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 11 },
  heroRow: { gap: 16 },
  heroCopy: { gap: 10 },
  brandLine: { flexDirection: "row", alignItems: "baseline" },
  brand: { color: colors.violetText, fontFamily: fonts.display, fontSize: 43, fontWeight: "700" },
  brandToken: { color: colors.auric300, fontFamily: fonts.display, fontSize: 43, fontWeight: "700", marginLeft: 5 },
  tagline: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 16, lineHeight: 23 },
  description: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 19 },
  launchNotice: { flexDirection: "row", alignItems: "flex-start", gap: 7, borderWidth: 1, borderColor: "rgba(249,226,173,0.2)", backgroundColor: "rgba(244,197,94,0.06)", borderRadius: 12, padding: 9 },
  launchText: { flex: 1, color: colors.auric300, fontFamily: fonts.medium, fontSize: 10, lineHeight: 15 },
  coinOuter: { width: 138, height: 138, alignSelf: "center", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, backgroundColor: colors.cosmic900, borderRadius: 100 },
  coinInner: { width: 108, height: 108, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, backgroundColor: "rgba(244,197,94,0.1)", borderRadius: 100, gap: 3 },
  coinText: { color: colors.auric300, fontFamily: fonts.display, fontSize: 14, letterSpacing: 1.2 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  statCard: { width: "48%", flexGrow: 1, minHeight: 115, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 16, padding: 12, gap: 7 },
  statLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 10 },
  statValue: { color: colors.auric300, fontFamily: fonts.display, fontSize: 18, lineHeight: 24 },
  statHint: { color: colors.muted, fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  section: { gap: 11 },
  sectionHeading: { flexDirection: "row", alignItems: "center", gap: 9 },
  sectionTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 21 },
  utilityGrid: { gap: 10 },
  utilityCard: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 16, padding: 13, gap: 8 },
  utilityIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: "rgba(244,197,94,0.06)", borderRadius: 11 },
  utilityTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 14 },
  utilityDescription: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  panel: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 18, padding: 14, gap: 12 },
  allocationCard: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 12, padding: 11, gap: 9 },
  allocationHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  allocationLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 11 },
  allocationPercent: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 13 },
  track: { height: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 999 },
  fill: { height: "100%", borderRadius: 999 },
  splitSection: { gap: 12 },
  panelTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 20, lineHeight: 26 },
  balanceRow: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 12, paddingHorizontal: 11 },
  balanceLabel: { color: colors.muted, fontFamily: fonts.body, fontSize: 11 },
  balanceValue: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 12 },
  claimButton: { minHeight: 47, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderColor: colors.auric300, backgroundColor: colors.auric300, borderRadius: 12, paddingHorizontal: 10 },
  disabledButton: { opacity: 0.55 },
  disabledButtonText: { color: colors.muted, fontFamily: fonts.medium, fontSize: 10, textAlign: "center" },
  roadmapButton: { minHeight: 47, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 7, borderWidth: 1, borderColor: colors.cosmic700, borderRadius: 12, paddingHorizontal: 10 },
  communityLead: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 12 },
  bulletList: { gap: 7 },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  bullet: { width: 5, height: 5, marginTop: 7, backgroundColor: colors.auric300, borderRadius: 5 },
  communityGrid: { gap: 8, marginTop: 3 },
  communityButton: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 12, paddingHorizontal: 10 },
  communityIdentity: { flexDirection: "row", alignItems: "center", gap: 8 },
  socialIcon: { width: 28, height: 28, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, borderRadius: 99 },
  communityName: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 11 },
  comingSoon: { color: colors.muted, fontFamily: fonts.body, fontSize: 9 },
  communityCta: { minHeight: 46, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, backgroundColor: colors.auric300, borderRadius: 12, padding: 10 },
});
