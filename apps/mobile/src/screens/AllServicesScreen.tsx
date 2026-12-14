import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type Availability = "available" | "requires_verification" | "preview" | "restricted" | "coming_soon";
type Service = {
  id: string;
  name: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  category: string;
  aliases: string[];
  keywords: string[];
  availability: Availability;
};

const categories = [
  { id: "all", label: "All" },
  { id: "trade", label: "Trade" },
  { id: "earn", label: "Earn" },
  { id: "pay", label: "Pay" },
  { id: "learn", label: "Learn" },
  { id: "explore", label: "Explore" },
  { id: "play", label: "Play" },
] as const;

const availabilityLabels: Record<Availability, string> = {
  available: "Available",
  requires_verification: "Requires verification",
  preview: "Preview only",
  restricted: "Restricted",
  coming_soon: "Coming soon",
};

const services: Service[] = [
  { id: "exalaunch", name: "ExaLaunch", description: "Sandbox token configuration and launch project preview.", icon: "rocket-outline", category: "explore", aliases: ["launchpad", "token factory", "create token", "meme coin"], keywords: ["token", "launch", "blockchain"], availability: "preview" },
  { id: "spot", name: "Spot", description: "Trade supported digital assets on ExaEarn markets.", icon: "bar-chart-outline", category: "trade", aliases: ["spot trading", "buy crypto", "sell crypto"], keywords: ["trading", "exchange", "crypto"], availability: "available" },
  { id: "futures", name: "Futures", description: "Access the existing futures trading workspace.", icon: "trending-up-outline", category: "trade", aliases: ["derivatives", "perpetuals"], keywords: ["trading", "markets"], availability: "available" },
  { id: "convert", name: "Convert", description: "Request a protected quote to convert supported assets.", icon: "swap-horizontal-outline", category: "trade", aliases: ["swap", "conversion", "crypto to fiat", "fiat to crypto"], keywords: ["exchange", "currency"], availability: "available" },
  { id: "markets", name: "Markets", description: "View supported markets and available market data.", icon: "stats-chart-outline", category: "trade", aliases: ["market prices", "market data"], keywords: ["trading", "crypto", "gainers", "losers"], availability: "available" },
  { id: "exaai", name: "ExaAI", description: "Open ExaEarn's AI trading assistant.", icon: "sparkles-outline", category: "trade", aliases: ["ai", "ai trading", "smart trading", "assistant"], keywords: ["strategy", "trading", "intelligence"], availability: "available" },
  { id: "copy-trading", name: "Copy Trading", description: "Review eligible strategies and configure a server-verified copy relationship.", icon: "copy-outline", category: "trade", aliases: ["copy", "copy trader", "strategies"], keywords: ["trading", "automation"], availability: "requires_verification" },
  { id: "earn", name: "Earn & Staking", description: "Explore earning products enabled for your account.", icon: "cash-outline", category: "earn", aliases: ["earn", "stake", "staking", "yield"], keywords: ["grow", "rewards", "assets"], availability: "available" },
  { id: "rewards", name: "Rewards", description: "View rewards and claim actions available to you.", icon: "gift-outline", category: "earn", aliases: ["daily rewards", "bonus", "quests"], keywords: ["earn", "campaign"], availability: "available" },
  { id: "affiliate", name: "Affiliate", description: "Open the existing referral and affiliate program.", icon: "people-outline", category: "earn", aliases: ["referral", "invite", "affiliate program"], keywords: ["earn", "commission"], availability: "coming_soon" },
  { id: "exa-token", name: "ExaToken", description: "Learn about EXA utility, tokenomics, and the upcoming launch.", icon: "diamond-outline", category: "earn", aliases: ["token", "exa token"], keywords: ["crypto", "rewards"], availability: "available" },
  { id: "exapay", name: "ExaPay", description: "Open ExaEarn's payment and transfer experience.", icon: "wallet-outline", category: "pay", aliases: ["pay", "payment", "qr payment"], keywords: ["send money", "transfer", "wallet"], availability: "available" },
  { id: "exapay-offline", name: "Offline Payments", description: "Open ExaPay to review available offline payment options and device requirements.", icon: "radio-outline", category: "pay", aliases: ["offline pay", "nearby payments"], keywords: ["payment", "device", "qr"], availability: "available" },
  { id: "exacard", name: "ExaCard", description: "Manage card products; issuer eligibility checks apply.", icon: "card-outline", category: "pay", aliases: ["card", "crypto card", "debit card"], keywords: ["spend", "payments"], availability: "requires_verification" },
  { id: "p2p", name: "P2P", description: "Open peer-to-peer markets and their account checks.", icon: "people-outline", category: "pay", aliases: ["peer to peer", "p2p trading"], keywords: ["payment", "buy crypto", "sell crypto"], availability: "available" },
  { id: "merchant", name: "Merchant Application", description: "Apply for or track eligible ExaEarn merchant onboarding.", icon: "business-outline", category: "trade", aliases: ["merchant center", "become merchant", "merchant onboarding"], keywords: ["institutional", "p2p", "express", "block trade"], availability: "requires_verification" },
  { id: "gift-cards", name: "Gift Cards", description: "Browse the supported gift card experience.", icon: "gift-outline", category: "pay", aliases: ["gift", "giftcard", "gift cards"], keywords: ["payment", "buy", "sell"], availability: "available" },
  { id: "virtual-accounts", name: "Virtual Accounts", description: "Provider-backed account details are not yet available for this service.", icon: "business-outline", category: "pay", aliases: ["bank account details", "local account"], keywords: ["bank", "receive", "fiat"], availability: "coming_soon" },
  { id: "bank-transfers", name: "Bank Transfers", description: "External bank transfer availability will be shown when an eligible provider is connected.", icon: "swap-horizontal-outline", category: "pay", aliases: ["bank transfer", "send to bank"], keywords: ["bank", "fiat", "payment"], availability: "coming_soon" },
  { id: "bill-payments", name: "Bill Payments", description: "Explore the bill payment interface. No provider is connected and payments are disabled.", icon: "receipt-outline", category: "pay", aliases: ["pay bills", "utilities", "airtime", "mobile data", "MTN", "Airtel", "Glo", "9mobile", "DStv", "GOtv", "StarTimes"], keywords: ["electricity", "water", "payment", "cable tv", "internet"], availability: "preview" },
  { id: "airtime-data", name: "Airtime & Data", description: "Mobile top-up providers are not currently available in the app.", icon: "phone-portrait-outline", category: "pay", aliases: ["airtime", "mobile data", "top up"], keywords: ["mobile", "phone", "payment"], availability: "coming_soon" },
  { id: "international-transfers", name: "International Transfers", description: "International transfer corridors are not currently available in the app.", icon: "globe-outline", category: "pay", aliases: ["cross-border transfers", "global transfer"], keywords: ["swift", "sepa", "international"], availability: "coming_soon" },
  { id: "payment-requests", name: "Payment Requests", description: "Payment request links and collection flows are not currently available.", icon: "link-outline", category: "pay", aliases: ["request money", "collect payment"], keywords: ["payment", "receive"], availability: "coming_soon" },
  { id: "send-money", name: "Send Money", description: "Start an account transfer using the existing send flow.", icon: "send-outline", category: "pay", aliases: ["send", "send money", "transfer money", "internal transfer"], keywords: ["payment", "wallet"], availability: "available" },
  { id: "add-funds", name: "Add Funds", description: "Open the existing deposit and funding options.", icon: "arrow-down-circle-outline", category: "pay", aliases: ["deposit", "fund wallet", "add money"], keywords: ["wallet", "crypto", "fiat"], availability: "available" },
  { id: "withdraw", name: "Withdraw", description: "Open the existing withdrawal flow.", icon: "arrow-up-circle-outline", category: "pay", aliases: ["cash out", "withdrawal"], keywords: ["wallet", "crypto", "fiat"], availability: "available" },
  { id: "exaskills", name: "ExaSkills", description: "Explore the existing learning and course experience.", icon: "school-outline", category: "learn", aliases: ["learn", "learning", "course", "courses", "education"], keywords: ["build", "skills", "scholarship"], availability: "available" },
  { id: "agritech", name: "AgriTech", description: "Review verified farm projects, controlled funding and farmer applications.", icon: "leaf-outline", category: "explore", aliases: ["farm", "farming", "agriculture"], keywords: ["grow", "investment", "shares"], availability: "available" },
  { id: "crowdfunding", name: "Crowdfunding", description: "Browse existing community funding campaigns.", icon: "heart-outline", category: "explore", aliases: ["fund", "funding", "crowd fund"], keywords: ["campaign", "community", "investment"], availability: "available" },
  { id: "nft", name: "NFT Marketplace", description: "Open the existing NFT marketplace.", icon: "images-outline", category: "explore", aliases: ["nft", "collectibles"], keywords: ["digital art", "marketplace"], availability: "available" },
  { id: "exascout", name: "ExaScout", description: "Explore the existing sports talent experience.", icon: "football-outline", category: "explore", aliases: ["sports", "talent", "scout"], keywords: ["opportunities", "players"], availability: "coming_soon" },
  { id: "gaming", name: "Web3 Gaming", description: "Open the existing games experience.", icon: "game-controller-outline", category: "play", aliases: ["game", "games", "play"], keywords: ["web3", "earn"], availability: "available" },
];

const recommendationOrder: Record<string, string[]> = {
  trade_invest: ["markets", "spot", "futures", "convert", "exaai"],
  earn_grow: ["earn", "rewards", "exa-token", "affiliate", "markets"],
  pay_spend: ["exapay", "send-money", "exacard", "p2p", "add-funds", "withdraw"],
  learn_build: ["exaskills", "exaai", "exascout", "agritech", "crowdfunding"],
  explore_opportunities: ["agritech", "crowdfunding", "nft", "exascout", "exa-token"],
  play_earn: ["gaming", "rewards", "earn", "exascout"],
};
const balancedOrder = ["markets", "spot", "earn", "exapay", "exaskills", "rewards", "p2p", "crowdfunding"];
const legacyIntentMap: Record<string, string> = {
  crypto_exchange: "trade_invest",
  exaai: "trade_invest",
  earn: "earn_grow",
  p2p_payments: "pay_spend",
  giftcards: "pay_spend",
  exaskills: "learn_build",
  education: "learn_build",
  agritech: "explore_opportunities",
  crowdfund: "explore_opportunities",
  nft_marketplace: "explore_opportunities",
  games: "play_earn",
  gaming: "play_earn",
};

type DashboardPreferences = {
  primary_interest?: string | null;
  selected_interests?: string[];
};

type ServiceCardProps = {
  service: Service;
  onPress: () => void;
  featured?: boolean;
};

function isActionable(service: Service) {
  return service.availability === "available" || service.availability === "requires_verification" || service.availability === "preview";
}

function ServiceCard({ service, onPress, featured = false }: ServiceCardProps) {
  const actionable = isActionable(service);
  const statusColor = service.availability === "available"
    ? colors.statusSuccess
    : service.availability === "requires_verification"
      ? colors.statusWarning
      : service.availability === "preview"
        ? colors.statusConnectivity
      : "#8994a3";

  return (
    <AnimatedPressable
      disabled={!actionable}
      onPress={onPress}
      accessibilityLabel={`${service.name}. ${availabilityLabels[service.availability]}. ${service.description}`}
      accessibilityState={{ disabled: !actionable }}
      style={[styles.serviceCard, featured ? styles.recommendationCard : null, !actionable ? styles.serviceCardDisabled : null]}
    >
      <View style={styles.cardIcon}>
        <Ionicons name={service.icon} size={19} color={actionable ? colors.auric300 : "#8490a0"} />
      </View>
      <View style={styles.cardStatus}>
        <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
        <Text style={styles.statusText} numberOfLines={1}>{availabilityLabels[service.availability]}</Text>
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>{service.name}</Text>
      <Text style={styles.cardDescription} numberOfLines={2}>{service.description}</Text>
      {actionable ? <Ionicons style={styles.cardArrow} name="chevron-forward" size={15} color="#91a1b4" /> : null}
    </AnimatedPressable>
  );
}

function normalizeIntent(intent?: string | null) {
  if (!intent) return null;
  return recommendationOrder[intent] ? intent : legacyIntentMap[intent] || null;
}

function getRecommendations(primaryIntent: string | null, selectedIntents: string[]) {
  const ids: string[] = [];
  [primaryIntent, ...selectedIntents].filter(Boolean).forEach((intent) => {
    (recommendationOrder[intent as string] || []).forEach((id) => {
      if (!ids.includes(id)) ids.push(id);
    });
  });
  balancedOrder.forEach((id) => {
    if (!ids.includes(id)) ids.push(id);
  });
  const byId = new Map(services.map((service) => [service.id, service]));
  return ids
    .map((id) => byId.get(id))
    .filter((service): service is Service => Boolean(service && isActionable(service)))
    .slice(0, 6);
}

function filterServices(query: string, category: string) {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return services.filter((service) => {
    if (category !== "all" && service.category !== category) return false;
    if (!terms.length) return true;
    const categoryLabel = categories.find((item) => item.id === service.category)?.label || "";
    const words = [
      service.name,
      service.description,
      categoryLabel,
      ...service.aliases,
      ...service.keywords,
    ].join(" ").toLocaleLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return terms.every((term) => words.some((word) => word.startsWith(term)));
  });
}

export default function AllServicesScreen({
  fontsReady,
  onBack,
  onNavigate,
}: {
  fontsReady: boolean;
  onBack: () => void;
  onNavigate: (serviceId: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { request } = useAuth();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [preferences, setPreferences] = useState<DashboardPreferences | null>(null);
  const [preferencesUnavailable, setPreferencesUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    request<{ data?: { preferences?: DashboardPreferences } }>("/api/dashboard")
      .then((payload) => {
        if (active) setPreferences(payload.data?.preferences || {});
      })
      .catch(() => {
        if (active) setPreferencesUnavailable(true);
      });
    return () => {
      active = false;
    };
  }, [request]);

  const primaryIntent = normalizeIntent(preferences?.primary_interest);
  const selectedIntents = (preferences?.selected_interests || [])
    .map(normalizeIntent)
    .filter((intent): intent is string => Boolean(intent));
  const recommendations = useMemo(
    () => getRecommendations(primaryIntent, selectedIntents),
    [primaryIntent, selectedIntents],
  );
  const filteredServices = useMemo(() => filterServices(query, category), [category, query]);
  const personalized = Boolean(primaryIntent || selectedIntents.length);
  const shellWidth = Math.min(width - 32, 800);

  if (!fontsReady) return <LinearGradient colors={["#0b111d", "#0b111d"]} style={styles.fill} />;

  return (
    <View style={styles.fill}>
      <LinearGradient colors={["#0b111d", "#0b111d"]} style={StyleSheet.absoluteFill} />
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <View style={styles.headerInner}>
          <AnimatedPressable onPress={onBack} style={styles.backButton} accessibilityLabel="Back to Home">
            <Ionicons name="arrow-back" size={19} color={colors.auric300} />
          </AnimatedPressable>
          <Text style={styles.headerTitle}>All Services</Text>
          <View style={styles.headerSpacer} />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { width: shellWidth, paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.intro}>
          <Text style={styles.eyebrow}>ONE ACCOUNT · ONE WALLET · MANY EXPERIENCES</Text>
          <Text style={styles.pageTitle}>Everything you can do with ExaEarn.</Text>
          <Text style={styles.introCopy}>Explore connected services from one place. Account and product eligibility checks still apply.</Text>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={17} color="#91a1b4" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search ExaEarn services"
            placeholderTextColor="#78889b"
            style={styles.searchInput}
            accessibilityLabel="Search ExaEarn services"
            returnKeyType="search"
          />
          {query ? (
            <AnimatedPressable onPress={() => setQuery("")} style={styles.clearButton} accessibilityLabel="Clear service search">
              <Ionicons name="close" size={17} color="#9aa5b2" />
            </AnimatedPressable>
          ) : null}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.sectionTitle}>For You</Text>
              <Text style={styles.sectionCopy}>
                {preferencesUnavailable
                  ? "Personalized recommendations are unavailable; showing a balanced starting point."
                  : personalized
                    ? "Based on your onboarding interests."
                    : "A balanced starting point across ExaEarn services."}
              </Text>
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recommendationRow}>
            {recommendations.map((service) => (
              <ServiceCard key={`recommended-${service.id}`} service={service} onPress={() => onNavigate(service.id)} featured />
            ))}
          </ScrollView>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
          {categories.map((item) => {
            const selected = category === item.id;
            return (
              <AnimatedPressable
                key={item.id}
                onPress={() => setCategory(item.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.categoryChip, selected ? styles.categoryChipSelected : null]}
              >
                <Text style={[styles.categoryText, selected ? styles.categoryTextSelected : null]}>{item.label}</Text>
              </AnimatedPressable>
            );
          })}
        </ScrollView>

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View>
              <Text style={styles.sectionTitle}>
                {category === "all" ? "All Services" : `${categories.find((item) => item.id === category)?.label || "Services"} Services`}
              </Text>
              <Text style={styles.sectionCopy}>{filteredServices.length} {filteredServices.length === 1 ? "service" : "services"}</Text>
            </View>
          </View>
          {filteredServices.length ? (
            <View style={styles.directoryGrid}>
              {filteredServices.map((service) => (
                <ServiceCard key={service.id} service={service} onPress={() => onNavigate(service.id)} />
              ))}
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="search-outline" size={20} color="#91a1b4" />
              <Text style={styles.emptyTitle}>No services found</Text>
              <Text style={styles.emptyCopy}>Try another name, category, or search term.</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "#0b111d" },
  header: { zIndex: 2, borderBottomWidth: 1, borderBottomColor: "#202b3b", backgroundColor: "rgba(11,17,29,0.98)" },
  headerInner: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  backButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#263447", borderRadius: 12, backgroundColor: "#121b29" },
  headerTitle: { flex: 1, color: "#f5f7f9", fontFamily: fonts.semibold, fontSize: 15, textAlign: "center" },
  headerSpacer: { width: 42 },
  content: { alignSelf: "center", gap: 22, paddingHorizontal: 16, paddingTop: 22 },
  intro: { gap: 8 },
  eyebrow: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.15 },
  pageTitle: { maxWidth: 650, color: "#f5f7f9", fontFamily: fonts.display, fontSize: 25, lineHeight: 31 },
  introCopy: { color: "#9aa5b2", fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  searchBox: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: "#263447", borderRadius: 11, backgroundColor: "#121b29" },
  searchInput: { flex: 1, minWidth: 0, height: 44, color: "#f5f7f9", fontFamily: fonts.body, fontSize: 13 },
  clearButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  section: { gap: 12 },
  sectionHeading: { minHeight: 36, justifyContent: "center" },
  sectionTitle: { color: "#f5f7f9", fontFamily: fonts.semibold, fontSize: 15 },
  sectionCopy: { marginTop: 3, color: "#9aa5b2", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  recommendationRow: { gap: 9, paddingRight: 4 },
  categoryRow: { gap: 7, paddingVertical: 1 },
  categoryChip: { minWidth: 58, minHeight: 40, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderWidth: 1, borderColor: "#263447", borderRadius: 999, backgroundColor: "#121b29" },
  categoryChipSelected: { borderColor: "#d6b467", backgroundColor: "#29261e" },
  categoryText: { color: "#a7b1be", fontFamily: fonts.medium, fontSize: 11 },
  categoryTextSelected: { color: "#e7cd89", fontFamily: fonts.semibold },
  directoryGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 9 },
  serviceCard: { position: "relative", width: "48.8%", minHeight: 146, alignItems: "flex-start", gap: 7, padding: 12, borderWidth: 1, borderColor: "#202c3d", borderRadius: 12, backgroundColor: "#121b29" },
  recommendationCard: { width: 190 },
  serviceCardDisabled: { borderColor: "#202a39", backgroundColor: "#101824" },
  cardIcon: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#29384b", borderRadius: 10, backgroundColor: "#0b111d" },
  cardStatus: { position: "absolute", top: 14, right: 8, maxWidth: "62%", flexDirection: "row", alignItems: "center", gap: 4 },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
  statusText: { flexShrink: 1, color: "#92a0b0", fontFamily: fonts.medium, fontSize: 8 },
  cardTitle: { maxWidth: "100%", color: "#f5f7f9", fontFamily: fonts.semibold, fontSize: 12 },
  cardDescription: { color: "#9aa5b2", fontFamily: fonts.body, fontSize: 10, lineHeight: 14 },
  cardArrow: { position: "absolute", right: 9, bottom: 9 },
  emptyState: { minHeight: 150, alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderStyle: "dashed", borderColor: "#2b394b", borderRadius: 12 },
  emptyTitle: { color: "#e7ebf0", fontFamily: fonts.semibold, fontSize: 13 },
  emptyCopy: { color: "#91a1b4", fontFamily: fonts.body, fontSize: 11, textAlign: "center" },
});
