import type { ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../theme/colors";

const problems: Array<{ title: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { title: "P2P Scam Risks", icon: "shield-checkmark-outline" },
  { title: "Limited Financial Access", icon: "business-outline" },
  { title: "Low-Yield Savings Systems", icon: "cash-outline" },
  { title: "Poor Reward Transparency", icon: "scale-outline" },
  { title: "Weak Agri Blockchain Adoption", icon: "leaf-outline" },
];

const pillars: Array<{ title: string; description: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { title: "Token Swap & Staking Infrastructure", description: "Deep liquidity, efficient swaps, and yield pathways for users.", icon: "logo-bitcoin" },
  { title: "P2P & Secure Marketplace", description: "Escrow-protected trades with anti-fraud safeguards.", icon: "storefront-outline" },
  { title: "Referral & Smart Contract Rewards", description: "Automated, transparent reward distribution at scale.", icon: "cube-outline" },
  { title: "Agricultural Blockchain Integration", description: "Tokenized access to agriculture-backed growth opportunities.", icon: "leaf-outline" },
  { title: "Education & Skill Monetization", description: "Learn-to-earn pathways with measurable outcomes.", icon: "school-outline" },
  { title: "NFT & Token Utility System", description: "Interoperable digital assets with practical ecosystem utility.", icon: "ribbon-outline" },
  { title: "Secure KYC & Compliance Layer", description: "Institutional-grade verification and controls.", icon: "lock-closed-outline" },
];

const roadmap = [
  "Phase 1: MVP Launch",
  "Phase 2: Token Expansion",
  "Phase 3: Agricultural Integration",
  "Phase 4: Global Expansion",
  "Phase 5: Advanced Web3 Infrastructure",
];

const tokenUtilities = [
  "Staking rewards",
  "Fee discounts",
  "Governance potential",
  "Marketplace utility",
];

const securityPillars = [
  "Smart contract automation",
  "Encrypted data protection",
  "Anti-scam architecture",
  "Transparent reward distribution",
];

export default function AboutExaEarnScreen({
  fontsReady,
  onBack,
  onExplore,
}: {
  fontsReady: boolean;
  onBack: () => void;
  onExplore: () => void;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.fill}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <Pressable onPress={onBack} style={styles.backButton} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={18} color="#E6EAF2" />
            <Text style={styles.backText}>Back</Text>
          </Pressable>
          <Text style={styles.title}>
            {fontsReady ? <Text style={{ fontFamily: fonts.display }}>Building the Future of Decentralized Finance & Real-World Impact</Text> : "Building the Future of Decentralized Finance & Real-World Impact"}
          </Text>
          <Text style={styles.heroCopy}>ExaEarn is a next-generation DeFi ecosystem bridging blockchain, finance, agriculture, and real-world economic empowerment.</Text>
          <View style={styles.heroActions}>
            <ActionButton label="Explore the Ecosystem" icon="compass-outline" primary onPress={onExplore} />
            <View style={[styles.unavailableButton, styles.button]}>
              <Ionicons name="document-text-outline" size={15} color="#9DA8BA" />
              <Text style={styles.unavailableText}>Whitepaper unavailable</Text>
            </View>
          </View>
        </View>

        <View style={styles.twoColumn}>
          <FeatureCard
            title="Mission"
            icon="globe-outline"
            text="To create a secure, scalable, and sustainable Web3 financial infrastructure accessible to everyone."
          />
          <FeatureCard
            title="Vision"
            icon="arrow-forward-outline"
            text="To bridge decentralized finance with real-world economic growth across emerging markets."
          />
        </View>

        <Section title="What ExaEarn Solves">
          <View style={styles.cardGrid}>
            {problems.map((item) => <IconCard key={item.title} title={item.title} icon={item.icon} compact />)}
          </View>
        </Section>

        <Section title="Core Ecosystem Pillars">
          <View style={styles.cardGrid}>
            {pillars.map((item) => (
              <IconCard key={item.title} title={item.title} description={item.description} icon={item.icon} />
            ))}
          </View>
        </Section>

        <View style={styles.twoColumn}>
          <Section title="ExaToken Utility">
            <Text style={styles.bodyText}>ExaToken powers rewards, governance pathways, fee optimization, and marketplace participation across the ExaEarn ecosystem.</Text>
            <View style={styles.list}>
              {tokenUtilities.map((item) => <Bullet key={item} text={item} />)}
            </View>
          </Section>
          <View style={styles.tokenCard}>
            <View style={styles.tokenIcon}>
              <Ionicons name="logo-bitcoin" size={35} color="#F3D88F" />
            </View>
            <Text style={styles.tokenCaption}>Native reward token synchronized with ecosystem growth.</Text>
          </View>
        </View>

        <Section title="Security & Transparency">
          <View style={styles.cardGrid}>
            {securityPillars.map((item) => (
              <View key={item} style={styles.securityItem}>
                <Ionicons name="shield-checkmark-outline" size={16} color={colors.auric300} />
                <Text style={styles.cardTitle}>{item}</Text>
              </View>
            ))}
          </View>
        </Section>

        <Section title="Roadmap">
          <View style={styles.roadmap}>
            {roadmap.map((item, index) => (
              <View key={item} style={styles.roadmapItem}>
                <View style={styles.roadmapMarker} />
                <View style={styles.roadmapCopy}>
                  <Text style={styles.cardTitle}>{item}</Text>
                  {index < roadmap.length - 1 ? <View style={styles.roadmapConnector} /> : null}
                </View>
              </View>
            ))}
          </View>
        </Section>

        <View style={styles.founderGrid}>
          <View style={[styles.section, styles.founderImage]}>
            <Ionicons name="person-circle-outline" size={56} color="rgba(212,175,55,0.65)" />
            <Text style={styles.emptyCaption}>Founder portrait not available</Text>
          </View>
          <View style={styles.section}>
            <SectionHeading title="Founder's Vision" />
            <View style={styles.quote}>
              <Text style={styles.quoteText}>“ExaEarn is built for long-term impact. We are designing infrastructure that empowers people, strengthens markets, and connects blockchain innovation to real-world economic growth.”</Text>
            </View>
          </View>
        </View>

        <Section title="Community & Growth">
          <View style={styles.statsGrid}>
            <StatCard label="Users" value="250K+" />
            <StatCard label="Transactions" value="14.8M+" />
            <StatCard label="Ecosystem Reach" value="40+ Regions" />
          </View>
          <Text style={styles.disclaimer}>Community figures shown here mirror the public About page and are not live account metrics.</Text>
          <View style={styles.communityUnavailable}>
            <Ionicons name="people-outline" size={16} color="#9DA8BA" />
            <Text style={styles.emptyCaption}>Telegram, Twitter/X and Discord links are not configured in the app.</Text>
          </View>
        </Section>

        <View style={styles.cta}>
          <Text style={styles.ctaTitle}>Join the ExaEarn Movement</Text>
          <Text style={styles.ctaCopy}>Explore the services and products available in your account.</Text>
          <ActionButton label="Explore the Ecosystem" icon="compass-outline" primary onPress={onExplore} />
          <Text style={styles.emptyCaption}>Community destinations are not configured yet.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <SectionHeading title={title} />
      {children}
    </View>
  );
}

function SectionHeading({ title }: { title: string }) {
  return <Text style={styles.sectionTitle}>{title}</Text>;
}

function FeatureCard({ title, text, icon }: { title: string; text: string; icon: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={styles.featureCard}>
      <View style={styles.featureIcon}><Ionicons name={icon} size={19} color={colors.auric300} /></View>
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.bodyText}>{text}</Text>
    </View>
  );
}

function IconCard({
  title,
  description,
  icon,
  compact = false,
}: {
  title: string;
  description?: string;
  icon: keyof typeof Ionicons.glyphMap;
  compact?: boolean;
}) {
  return (
    <View style={[styles.iconCard, compact ? styles.compactCard : null]}>
      <View style={styles.featureIcon}><Ionicons name={icon} size={17} color={colors.auric300} /></View>
      <Text style={styles.cardTitle}>{title}</Text>
      {description ? <Text style={styles.cardDescription}>{description}</Text> : null}
    </View>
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

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function ActionButton({
  label,
  icon,
  onPress,
  primary = false,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.button, primary ? styles.primaryButton : styles.secondaryButton]} accessibilityRole="button">
      <Ionicons name={icon} size={15} color={primary ? "#111827" : "#E6EAF2"} />
      <Text style={[styles.buttonText, primary ? styles.primaryButtonText : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#070B14" },
  content: { paddingHorizontal: 15, gap: 12 },
  hero: { padding: 16, borderRadius: 22, borderWidth: 1, borderColor: "rgba(212,175,55,0.23)", backgroundColor: "#101827" },
  backButton: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 13, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "#111827" },
  backText: { color: "#E6EAF2", fontFamily: fonts.medium, fontSize: 11 },
  title: { color: "#F8F1DE", fontSize: 24, lineHeight: 32, fontWeight: "700" },
  heroCopy: { marginTop: 8, color: "#C2CAD8", fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  heroActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 15 },
  button: { minHeight: 39, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 12, borderRadius: 11 },
  primaryButton: { backgroundColor: "#D4AF37" },
  secondaryButton: { borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", backgroundColor: "#111827" },
  buttonText: { color: "#E6EAF2", fontFamily: fonts.medium, fontSize: 10 },
  primaryButtonText: { color: "#111827", fontFamily: fonts.semibold },
  unavailableButton: { flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#0C1424" },
  unavailableText: { color: "#9DA8BA", fontFamily: fonts.medium, fontSize: 10 },
  twoColumn: { gap: 10 },
  featureCard: { padding: 14, gap: 7, borderRadius: 17, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#101827" },
  featureIcon: { width: 35, height: 35, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1, borderColor: "rgba(212,175,55,0.3)", backgroundColor: "rgba(212,175,55,0.1)" },
  cardTitle: { color: "#E6EAF2", fontFamily: fonts.semibold, fontSize: 11, lineHeight: 16 },
  bodyText: { color: "#C2CAD8", fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  section: { padding: 14, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#101827" },
  sectionTitle: { marginBottom: 11, color: "#F8F1DE", fontFamily: fonts.semibold, fontSize: 15 },
  cardGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  iconCard: { width: "48%", flexGrow: 1, minHeight: 116, padding: 10, gap: 7, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#0C1424" },
  compactCard: { minHeight: 89 },
  cardDescription: { color: "#AEB7C7", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  list: { gap: 8, marginTop: 10 },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  bullet: { width: 5, height: 5, marginTop: 6, borderRadius: 3, backgroundColor: colors.auric300 },
  tokenCard: { minHeight: 220, alignItems: "center", justifyContent: "center", padding: 16, borderRadius: 18, borderWidth: 1, borderColor: "rgba(212,175,55,0.3)", backgroundColor: "#0C1424" },
  tokenIcon: { width: 125, height: 125, alignItems: "center", justifyContent: "center", borderRadius: 63, borderWidth: 1, borderColor: "rgba(212,175,55,0.5)", backgroundColor: "rgba(212,175,55,0.1)" },
  tokenCaption: { marginTop: 14, color: "#C2CAD8", fontFamily: fonts.body, fontSize: 10, textAlign: "center", lineHeight: 15 },
  securityItem: { width: "48%", minHeight: 60, flexGrow: 1, justifyContent: "center", gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#0C1424" },
  roadmap: { gap: 0 },
  roadmapItem: { minHeight: 39, flexDirection: "row", gap: 11 },
  roadmapMarker: { width: 11, height: 11, marginTop: 3, borderRadius: 6, backgroundColor: "#D4AF37" },
  roadmapCopy: { flex: 1, paddingBottom: 12 },
  roadmapConnector: { width: 1, height: 12, marginTop: 6, backgroundColor: "rgba(212,175,55,0.4)" },
  founderGrid: { gap: 10 },
  founderImage: { minHeight: 130, alignItems: "center", justifyContent: "center" },
  emptyCaption: { color: "#9AA3B4", fontFamily: fonts.body, fontSize: 10, lineHeight: 15, textAlign: "center" },
  quote: { padding: 11, borderLeftWidth: 2, borderLeftColor: "rgba(212,175,55,0.7)", backgroundColor: "#0C1424" },
  quoteText: { color: "#DDE3EE", fontFamily: fonts.body, fontSize: 11, lineHeight: 17 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statCard: { width: "30%", flexGrow: 1, minHeight: 68, justifyContent: "center", padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#0C1424" },
  statLabel: { color: "#9AA3B4", fontFamily: fonts.body, fontSize: 9 },
  statValue: { marginTop: 5, color: "#F3D88F", fontFamily: fonts.semibold, fontSize: 14 },
  disclaimer: { marginTop: 9, color: "#8793a7", fontFamily: fonts.body, fontSize: 9, lineHeight: 13 },
  communityUnavailable: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 12, padding: 10, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", backgroundColor: "#0C1424" },
  cta: { alignItems: "center", gap: 9, padding: 17, borderRadius: 19, borderWidth: 1, borderColor: "rgba(212,175,55,0.3)", backgroundColor: "rgba(212,175,55,0.1)" },
  ctaTitle: { color: "#F8F1DE", fontFamily: fonts.semibold, fontSize: 17, textAlign: "center" },
  ctaCopy: { color: "#C2CAD8", fontFamily: fonts.body, fontSize: 10, textAlign: "center" },
});
