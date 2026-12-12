import { Ionicons } from "@expo/vector-icons";
import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type Props = {
  fontsReady: boolean;
  onBack: () => void;
  onOpenSupport?: () => void;
};

type Campaign = Record<string, unknown> & {
  id: string | number;
  title?: string;
  summary?: string;
  description?: string;
  category?: string;
  classification?: string;
  status?: string;
  asset?: string;
  funding_goal?: string | number;
  raised_amount?: string | number;
};

type CampaignView = "browse" | "detail" | "support" | "create";

const CATEGORIES = ["All", "Technology", "Agriculture", "Education", "Health", "Web3", "AI", "Fintech", "General"];

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function valueText(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function numberValue(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function arrayFrom(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) return value.map(record);
  const outer = record(value);
  if (Array.isArray(outer.data)) return outer.data.map(record);
  const inner = record(outer.data);
  if (Array.isArray(inner.data)) return inner.data.map(record);
  return [];
}

function campaignRows(payload: unknown): Campaign[] {
  return arrayFrom(payload).filter((item) => item.id !== undefined && item.id !== null) as Campaign[];
}

function campaignFrom(payload: unknown): Campaign | null {
  const result = record(record(payload).data);
  return result.id === undefined || result.id === null ? null : result as Campaign;
}

function dashboardFrom(payload: unknown): Record<string, unknown> {
  return record(record(payload).data);
}

function campaignProgress(campaign: Campaign): number {
  const goal = numberValue(campaign.funding_goal);
  if (goal <= 0) return 0;
  return Math.min(100, Math.max(0, numberValue(campaign.raised_amount) / goal * 100));
}

function campaignStatus(status: unknown): string {
  const normalized = valueText(status, "LIVE").toUpperCase();
  const labels: Record<string, string> = {
    LIVE: "Active",
    GOAL_REACHED: "Goal reached",
    FUNDING_ENDED: "Funding ended",
    MILESTONE_EXECUTION: "Milestone execution",
    COMPLETED: "Completed",
    FROZEN: "Frozen",
    DRAFT: "Draft",
    SUBMITTED: "Under review",
    UNDER_REVIEW: "Under review",
    NEEDS_INFORMATION: "Needs information",
  };
  return labels[normalized] || normalized.replace(/_/g, " ").toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase());
}

function canPledge(campaign: Campaign): boolean {
  return ["LIVE", "GOAL_REACHED"].includes(valueText(campaign.status, "LIVE").toUpperCase());
}

function money(value: unknown, asset = "USDT"): string {
  const amount = numberValue(value);
  const code = asset.toUpperCase();
  if (code === "NGN") return `₦${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  if (code === "USD") return `$${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${code}`;
}

function campaignDate(campaign: Campaign): string | null {
  const raw = campaign.ends_at || campaign.deadline || campaign.funding_deadline;
  if (typeof raw !== "string") return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString();
}

function creatorName(campaign: Campaign): string {
  const creator = record(campaign.creator);
  const user = record(creator.user);
  return valueText(creator.display_name) || valueText(user.name) || "ExaEarn creator";
}

function MetricCard({ label, value, detail, icon }: { label: string; value: string; detail: string; icon: keyof typeof Ionicons.glyphMap }) {
  return (
    <View style={styles.metricCard}>
      <View style={styles.metricHeading}>
        <Ionicons name={icon} size={16} color={colors.auric300} />
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.meta}>{detail}</Text>
    </View>
  );
}

function CampaignCard({
  campaign,
  onView,
  onSupport,
}: {
  campaign: Campaign;
  onView: () => void;
  onSupport: () => void;
}) {
  const progress = campaignProgress(campaign);
  const asset = valueText(campaign.asset, "USDT");
  return (
    <View style={styles.campaignCard}>
      <View style={styles.cardTopline}>
        <Text style={styles.badge}>{campaignStatus(campaign.status)}</Text>
        <Text style={styles.categoryLabel}>{valueText(campaign.category, "General")}</Text>
      </View>
      <Text style={styles.cardTitle}>{valueText(campaign.title, "Untitled campaign")}</Text>
      <Text style={styles.cardBody} numberOfLines={3}>
        {valueText(campaign.summary) || valueText(campaign.description) || "The campaign creator has not added a summary yet."}
      </Text>
      <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress}%` }]} /></View>
      <View style={styles.fundingLine}>
        <Text style={styles.fundingRaised}>{money(campaign.raised_amount, asset)} raised</Text>
        <Text style={styles.meta}>of {money(campaign.funding_goal, asset)}</Text>
      </View>
      <Text style={styles.cardCreator}>{creatorName(campaign)}</Text>
      <View style={styles.buttonRow}>
        <AnimatedPressable onPress={onView} style={[styles.secondaryButton, styles.flexButton]}>
          <Text style={styles.secondaryText}>View campaign</Text>
        </AnimatedPressable>
        <AnimatedPressable
          onPress={onSupport}
          disabled={!canPledge(campaign)}
          style={[styles.primaryButton, styles.flexButton, !canPledge(campaign) && styles.buttonDisabled]}
        >
          <Text style={[styles.primaryText, !canPledge(campaign) && styles.buttonTextDisabled]}>
            {canPledge(campaign) ? "Support" : campaignStatus(campaign.status)}
          </Text>
        </AnimatedPressable>
      </View>
    </View>
  );
}

function CampaignList({
  title,
  campaigns,
  onView,
  onSubmit,
}: {
  title: string;
  campaigns: Campaign[];
  onView: (campaign: Campaign) => void;
  onSubmit?: (campaign: Campaign) => void;
}) {
  if (!campaigns.length) return null;
  return (
    <View style={styles.panel}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {campaigns.map((campaign) => {
        const status = valueText(campaign.status).toUpperCase();
        const canSubmit = onSubmit && ["DRAFT", "NEEDS_INFORMATION"].includes(status);
        return (
          <View key={String(campaign.id)} style={styles.listItem}>
            <Pressable onPress={() => onView(campaign)} style={styles.listItemMain}>
              <Text style={styles.listTitle}>{valueText(campaign.title, "Untitled campaign")}</Text>
              <Text style={styles.meta}>{campaignStatus(campaign.status)} · {valueText(campaign.category, "General")}</Text>
            </Pressable>
            {canSubmit ? (
              <Pressable onPress={() => onSubmit(campaign)} style={styles.smallOutlineButton}>
                <Text style={styles.smallOutlineText}>Submit for review</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

export default function CrowdfundingScreen({ fontsReady, onBack, onOpenSupport }: Props) {
  const { request } = useAuth();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [creatorDashboard, setCreatorDashboard] = useState<Record<string, unknown>>({});
  const [backerDashboard, setBackerDashboard] = useState<Record<string, unknown>>({});
  const [selected, setSelected] = useState<Campaign | null>(null);
  const [comments, setComments] = useState<Array<Record<string, unknown>>>([]);
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  const [view, setView] = useState<CampaignView>("browse");
  const [returnView, setReturnView] = useState<"browse" | "detail">("browse");
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [amount, setAmount] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [comment, setComment] = useState("");
  const [notice, setNotice] = useState("");
  const [dashboardError, setDashboardError] = useState("");
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [pledging, setPledging] = useState(false);
  const [creating, setCreating] = useState(false);
  const [postingComment, setPostingComment] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | number | null>(null);
  const [createTitle, setCreateTitle] = useState("");
  const [createCategory, setCreateCategory] = useState("Technology");
  const [createSummary, setCreateSummary] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createGoal, setCreateGoal] = useState("");
  const [createMinimum, setCreateMinimum] = useState("1");
  const [createCountry, setCreateCountry] = useState("");
  const detailRequest = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setNotice("");
    let campaignsLoaded = false;
    try {
      const payload = await request<unknown>("/api/crowdfunding/campaigns?per_page=30", { method: "GET" });
      const list = campaignRows(payload);
      setCampaigns(list);
      campaignsLoaded = true;
      setSelected((current) => {
        if (!current) return null;
        return list.find((item) => String(item.id) === String(current.id)) || current;
      });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Crowdfunding campaigns could not be loaded.");
    }

    const [creatorResult, backerResult] = await Promise.allSettled([
      request<unknown>("/api/crowdfunding/creator/dashboard", { method: "GET" }),
      request<unknown>("/api/crowdfunding/backer/dashboard", { method: "GET" }),
    ]);
    setDashboardError("");
    if (creatorResult.status === "fulfilled") setCreatorDashboard(dashboardFrom(creatorResult.value));
    if (backerResult.status === "fulfilled") setBackerDashboard(dashboardFrom(backerResult.value));
    const dashboardErrors = [creatorResult, backerResult]
      .filter((result): result is PromiseRejectedResult => result.status === "rejected")
      .map((result) => result.reason instanceof Error ? result.reason.message : "Account summaries are unavailable.");
    if (dashboardErrors.length) setDashboardError(dashboardErrors.join(" "));
    setLoading(false);
    return campaignsLoaded;
  }, [request]);

  const openCampaign = useCallback(async (campaign: Campaign, from: "browse" | "detail" = "browse") => {
    const requestId = ++detailRequest.current;
    setSelected(campaign);
    setReturnView(from);
    setView("detail");
    setComments([]);
    setLogs([]);
    setNotice("");
    setDetailLoading(true);
    const [detailResult, logsResult, commentsResult] = await Promise.allSettled([
      request<unknown>(`/api/crowdfunding/campaigns/${encodeURIComponent(String(campaign.id))}`, { method: "GET" }),
      request<unknown>(`/api/crowdfunding/campaigns/${encodeURIComponent(String(campaign.id))}/logs`, { method: "GET" }),
      request<unknown>(`/api/crowdfunding/campaigns/${encodeURIComponent(String(campaign.id))}/comments?per_page=20`, { method: "GET" }),
    ]);
    if (requestId !== detailRequest.current) return;
    const relatedErrors: string[] = [];
    if (detailResult.status === "fulfilled") {
      const details = campaignFrom(detailResult.value);
      if (details) setSelected(details);
    } else {
      relatedErrors.push(detailResult.reason instanceof Error ? detailResult.reason.message : "Campaign details are temporarily unavailable.");
    }
    if (logsResult.status === "fulfilled") setLogs(arrayFrom(logsResult.value));
    else relatedErrors.push("Campaign updates could not be loaded.");
    if (commentsResult.status === "fulfilled") setComments(arrayFrom(commentsResult.value));
    else relatedErrors.push("Campaign comments could not be loaded.");
    if (relatedErrors.length) setNotice(relatedErrors.join(" "));
    setDetailLoading(false);
  }, [request]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredCampaigns = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return campaigns.filter((campaign) => {
      const matchesCategory = category === "All" || valueText(campaign.category).toLowerCase() === category.toLowerCase();
      const matchesQuery = !needle || [
        campaign.title,
        campaign.summary,
        campaign.description,
        campaign.category,
        campaign.status,
      ].some((value) => valueText(value).toLowerCase().includes(needle));
      return matchesCategory && matchesQuery;
    });
  }, [campaigns, category, query]);

  const featuredCampaign = campaigns.find((campaign) => valueText(campaign.status).toUpperCase() === "LIVE") || campaigns[0] || null;
  const creatorSummary = record(creatorDashboard.summary);
  const backerSummary = record(backerDashboard.summary);
  const creatorCampaigns = campaignRows(creatorDashboard.campaigns);
  const pledges = arrayFrom(record(backerDashboard.pledges));
  const selectedAsset = selected ? valueText(selected.asset, "USDT") : "USDT";
  const selectedProgress = selected ? campaignProgress(selected) : 0;
  const selectedCreator = selected ? record(selected.creator) : {};
  const selectedCreatorUser = record(selectedCreator.user);
  const minPledge = selected ? numberValue(selected.minimum_pledge || 1) : 1;
  const maxPledge = selected?.maximum_pledge == null ? null : numberValue(selected.maximum_pledge);

  const openSupport = (campaign: Campaign, from: "browse" | "detail") => {
    setSelected(campaign);
    setReturnView(from);
    setAmount(String(numberValue(campaign.minimum_pledge || 1)));
    setAnonymous(false);
    setNotice("");
    setView("support");
  };

  const pledge = async () => {
    if (!selected) return;
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setNotice("Enter a valid contribution amount.");
      return;
    }
    if (parsedAmount < minPledge) {
      setNotice(`The minimum contribution is ${money(minPledge, selectedAsset)}.`);
      return;
    }
    if (maxPledge !== null && parsedAmount > maxPledge) {
      setNotice(`The maximum contribution is ${money(maxPledge, selectedAsset)}.`);
      return;
    }
    setPledging(true);
    setNotice("");
    try {
      await request<unknown>(`/api/crowdfunding/campaigns/${encodeURIComponent(String(selected.id))}/pledges`, {
        method: "POST",
        headers: { "Idempotency-Key": Crypto.randomUUID() },
        body: JSON.stringify({ amount: amount.trim(), anonymous_display: anonymous }),
      });
      setView(returnView);
      const refreshed = await load();
      setNotice(`Contribution confirmed. Funds have been reserved in campaign escrow.${refreshed ? "" : " Campaign data could not refresh; pull down to retry."}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The contribution could not be processed.");
    } finally {
      setPledging(false);
    }
  };

  const confirmPledge = () => {
    if (!selected) return;
    Alert.alert(
      "Confirm contribution",
      `${money(amount, selectedAsset)} will be debited from your ExaEarn funding balance and held in campaign escrow. This is not an external wallet transaction.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Confirm contribution", onPress: () => void pledge() },
      ],
    );
  };

  const createCampaign = async () => {
    const goal = Number(createGoal);
    const minimum = Number(createMinimum);
    if (!createTitle.trim() || !createSummary.trim() || !createDescription.trim()) {
      setNotice("Add a campaign title, summary and description.");
      return;
    }
    if (!Number.isFinite(goal) || goal <= 0 || !Number.isFinite(minimum) || minimum <= 0 || minimum > goal) {
      setNotice("Enter a valid goal and a minimum contribution no greater than the goal.");
      return;
    }
    setCreating(true);
    setNotice("");
    try {
      await request<unknown>("/api/crowdfunding/campaigns", {
        method: "POST",
        body: JSON.stringify({
          title: createTitle.trim(),
          summary: createSummary.trim(),
          description: createDescription.trim(),
          category: createCategory,
          classification: "PROJECT_SUPPORT",
          funding_model: "ALL_OR_NOTHING",
          asset: "USDT",
          funding_goal: createGoal.trim(),
          minimum_pledge: createMinimum.trim(),
          country: createCountry.trim() || undefined,
        }),
      });
      setView("browse");
      setCreateTitle("");
      setCreateSummary("");
      setCreateDescription("");
      setCreateGoal("");
      setCreateMinimum("1");
      setCreateCountry("");
      const refreshed = await load();
      setNotice(`Campaign draft created. Submit it for review from your creator campaigns before it can appear publicly.${refreshed ? "" : " Campaign data could not refresh; pull down to retry."}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The campaign could not be created.");
    } finally {
      setCreating(false);
    }
  };

  const submitForReview = async (campaign: Campaign) => {
    setSubmittingId(campaign.id);
    setNotice("");
    try {
      await request<unknown>(`/api/crowdfunding/campaigns/${encodeURIComponent(String(campaign.id))}/submit`, { method: "POST" });
      const refreshed = await load();
      setNotice(`Campaign submitted for review. It will appear publicly after approval and launch.${refreshed ? "" : " Campaign data could not refresh; pull down to retry."}`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Campaign submission could not be completed.");
    } finally {
      setSubmittingId(null);
    }
  };

  const postComment = async () => {
    if (!selected || comment.trim().length < 2) {
      setNotice("Comments must be at least two characters.");
      return;
    }
    setPostingComment(true);
    setNotice("");
    try {
      await request<unknown>(`/api/crowdfunding/campaigns/${encodeURIComponent(String(selected.id))}/comments`, {
        method: "POST",
        body: JSON.stringify({
          body: comment.trim(),
          type: comment.trim().endsWith("?") ? "QUESTION" : "COMMENT",
        }),
      });
      setComment("");
      setNotice("Your comment was posted.");
      try {
        const payload = await request<unknown>(`/api/crowdfunding/campaigns/${encodeURIComponent(String(selected.id))}/comments?per_page=20`, { method: "GET" });
        setComments(arrayFrom(payload));
      } catch (error) {
        const reason = error instanceof Error ? error.message : "comments could not be refreshed.";
        setNotice(`Your comment was posted, but ${reason}`);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The comment could not be posted.");
    } finally {
      setPostingComment(false);
    }
  };

  const renderHeader = (title: string, subtitle: string, onHeaderBack: () => void) => (
    <View style={styles.header}>
      <Pressable onPress={onHeaderBack} style={styles.backButton} accessibilityRole="button">
        <Ionicons name="chevron-back" size={18} color={colors.auric300} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
      {!fontsReady ? <Text style={styles.meta}>Loading brand fonts...</Text> : null}
    </View>
  );

  const renderBrowse = () => (
    <>
      {renderHeader("Crowdfunding", "Discover and support community campaigns, or manage your own.", onBack)}
      <View style={styles.actionRow}>
        <Pressable onPress={() => void load()} style={styles.refreshButton} accessibilityRole="button">
          <Ionicons name="refresh-outline" size={16} color={colors.auric300} />
          <Text style={styles.secondaryText}>Refresh</Text>
        </Pressable>
        <AnimatedPressable onPress={() => { setNotice(""); setView("create"); }} style={styles.primaryButton}>
          <Ionicons name="add" size={17} color="#111827" />
          <Text style={styles.primaryText}>Create campaign</Text>
        </AnimatedPressable>
      </View>
      <View style={styles.sourceBanner}>
        <Ionicons name="shield-checkmark-outline" size={16} color={colors.auric300} />
        <Text style={styles.sourceText}>ExaEarn API · Contributions use your funding balance and are held in escrow.</Text>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={17} color={colors.auric300} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search campaigns"
          placeholderTextColor="rgba(245,240,255,0.42)"
          style={styles.input}
        />
        {query ? <Pressable onPress={() => setQuery("")}><Ionicons name="close-circle" size={17} color="rgba(245,240,255,0.5)" /></Pressable> : null}
      </View>

      <View style={styles.categoryPanel}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {CATEGORIES.map((item) => (
            <Pressable key={item} onPress={() => setCategory(item)} style={[styles.categoryChip, category === item && styles.categoryChipActive]}>
              <Text style={[styles.categoryChipText, category === item && styles.categoryChipTextActive]}>{item}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {notice ? <Text style={styles.message}>{notice}</Text> : null}
      {loading ? <ActivityIndicator color={colors.auric300} /> : null}

      <View style={styles.summaryGrid}>
        <MetricCard
          label="Creator"
          value={valueText(creatorSummary.campaigns, "0")}
          detail={`${valueText(creatorSummary.live, "0")} active · ${valueText(creatorSummary.under_review, "0")} under review`}
          icon="megaphone-outline"
        />
        <MetricCard
          label="Backer"
          value={valueText(backerSummary.total_pledges, "0")}
          detail={`${valueText(backerSummary.held, "0")} held in escrow · ${valueText(backerSummary.refunded, "0")} refunded`}
          icon="wallet-outline"
        />
      </View>
      {dashboardError ? <Text style={styles.meta}>{dashboardError}</Text> : null}

      {featuredCampaign ? (
        <View style={styles.featuredCard}>
          <View style={styles.featuredTag}>
            <Ionicons name="sparkles-outline" size={14} color={colors.auric300} />
            <Text style={styles.featuredTagText}>Featured campaign</Text>
          </View>
          <Text style={styles.featuredTitle}>{valueText(featuredCampaign.title, "Untitled campaign")}</Text>
          <Text style={styles.cardBody} numberOfLines={3}>
            {valueText(featuredCampaign.summary) || valueText(featuredCampaign.description) || "Explore the campaign and its funding goals."}
          </Text>
          <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${campaignProgress(featuredCampaign)}%` }]} /></View>
          <View style={styles.fundingLine}>
            <Text style={styles.fundingRaised}>{money(featuredCampaign.raised_amount, valueText(featuredCampaign.asset, "USDT"))} raised</Text>
            <Text style={styles.meta}>Target {money(featuredCampaign.funding_goal, valueText(featuredCampaign.asset, "USDT"))}</Text>
          </View>
          <View style={styles.buttonRow}>
            <AnimatedPressable onPress={() => void openCampaign(featuredCampaign)} style={[styles.secondaryButton, styles.flexButton]}>
              <Text style={styles.secondaryText}>View campaign</Text>
            </AnimatedPressable>
            <AnimatedPressable
              onPress={() => openSupport(featuredCampaign, "browse")}
              disabled={!canPledge(featuredCampaign)}
              style={[styles.primaryButton, styles.flexButton, !canPledge(featuredCampaign) && styles.buttonDisabled]}
            >
              <Text style={[styles.primaryText, !canPledge(featuredCampaign) && styles.buttonTextDisabled]}>
                {canPledge(featuredCampaign) ? "Support campaign" : campaignStatus(featuredCampaign.status)}
              </Text>
            </AnimatedPressable>
          </View>
        </View>
      ) : null}

      <View style={styles.sectionHeading}>
        <View>
          <Text style={styles.sectionTitle}>Explore campaigns</Text>
          <Text style={styles.meta}>{filteredCampaigns.length} campaign{filteredCampaigns.length === 1 ? "" : "s"} · API results</Text>
        </View>
      </View>
      {filteredCampaigns.length ? filteredCampaigns.map((campaign) => (
        <CampaignCard
          key={String(campaign.id)}
          campaign={campaign}
          onView={() => void openCampaign(campaign)}
          onSupport={() => openSupport(campaign, "browse")}
        />
      )) : !loading ? (
        <View style={styles.emptyPanel}>
          <Ionicons name="search-outline" size={26} color={colors.auric300} />
          <Text style={styles.sectionTitle}>No campaigns found</Text>
          <Text style={styles.meta}>Try another search or category, or refresh to check for new campaigns.</Text>
        </View>
      ) : null}

      <CampaignList
        title="My campaigns"
        campaigns={creatorCampaigns}
        onView={(campaign) => void openCampaign(campaign)}
        onSubmit={(campaign) => void submitForReview(campaign)}
      />

      <View style={styles.panel}>
        <Text style={styles.sectionTitle}>My contributions</Text>
        {pledges.length ? pledges.map((pledge, index) => {
          const pledgeCampaign = record(pledge.campaign);
          const asset = valueText(pledge.asset || pledgeCampaign.asset, "USDT");
          return (
            <View key={String(pledge.id || index)} style={styles.listItem}>
              <View style={styles.listItemMain}>
                <Text style={styles.listTitle}>{valueText(pledgeCampaign.title, "Campaign contribution")}</Text>
                <Text style={styles.meta}>{valueText(pledge.status, "Contribution")} · {money(pledge.amount, asset)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color="rgba(245,240,255,0.42)" />
            </View>
          );
        }) : <Text style={styles.meta}>Your contribution history will appear here.</Text>}
      </View>

      <AnimatedPressable onPress={onOpenSupport} style={styles.supportButton}>
        <Ionicons name="help-circle-outline" size={17} color={colors.auric300} />
        <Text style={styles.secondaryText}>Need help with crowdfunding?</Text>
      </AnimatedPressable>
    </>
  );

  const renderDetail = () => {
    if (!selected) return null;
    const milestones = arrayFrom(selected.milestones);
    const updates = logs.length ? logs : arrayFrom(selected.updates);
    const documents = arrayFrom(selected.documents);
    const deadline = campaignDate(selected);
    return (
      <>
        {renderHeader("Campaign details", "Campaign story, funding progress and community discussion.", () => setView(returnView))}
        {notice ? <Text style={styles.message}>{notice}</Text> : null}
        {detailLoading ? <ActivityIndicator color={colors.auric300} /> : null}
        <View style={styles.detailHero}>
          <View style={styles.cardTopline}>
            <Text style={styles.badge}>{campaignStatus(selected.status)}</Text>
            <Text style={styles.categoryLabel}>{valueText(selected.category, "General")}</Text>
          </View>
          <Text style={styles.featuredTitle}>{valueText(selected.title, "Untitled campaign")}</Text>
          <Text style={styles.cardCreator}>Created by {creatorName(selected)}</Text>
          <Text style={styles.detailText}>{valueText(selected.summary) || valueText(selected.description) || "No campaign summary has been published."}</Text>
          <View style={styles.fundingLine}>
            <Text style={styles.fundingRaised}>{money(selected.raised_amount, selectedAsset)} raised</Text>
            <Text style={styles.meta}>Goal {money(selected.funding_goal, selectedAsset)}</Text>
          </View>
          <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${selectedProgress}%` }]} /></View>
          <Text style={styles.meta}>{selectedProgress.toFixed(1)}% funded{deadline ? ` · Ends ${deadline}` : ""}</Text>
          {selected.country ? <Text style={styles.meta}>Country: {valueText(selected.country)}</Text> : null}
          {selected.contributor_count !== undefined ? <Text style={styles.meta}>{valueText(selected.contributor_count)} contributors</Text> : null}
          {canPledge(selected) ? (
            <AnimatedPressable onPress={() => openSupport(selected, "detail")} style={styles.primaryButton}>
              <Text style={styles.primaryText}>Support this campaign</Text>
            </AnimatedPressable>
          ) : null}
        </View>

        <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Campaign story</Text>
          <Text style={styles.detailText}>{valueText(selected.description) || valueText(selected.summary) || "The creator has not added a campaign story yet."}</Text>
          <Text style={styles.meta}>Funding type: {valueText(selected.classification, "PROJECT_SUPPORT").replace(/_/g, " ")}</Text>
          <Text style={styles.meta}>Funding asset: {selectedAsset}</Text>
          <Text style={styles.escrowNote}>Contributions are debited from an ExaEarn funding balance and held in platform escrow. Settlement and release are controlled by campaign rules.</Text>
          {documents.length ? (
            <View style={styles.subsection}>
              <Text style={styles.subsectionTitle}>Campaign documents</Text>
              {documents.map((document, index) => (
                <Text key={String(document.id || index)} style={styles.meta}>{valueText(document.title || document.name, `Document ${index + 1}`)}</Text>
              ))}
            </View>
          ) : null}
        </View>

        <RecordSection title="Milestones" rows={milestones} empty="No campaign milestones have been published." />
        <RecordSection title="Campaign updates" rows={updates} empty="No campaign updates have been published." />

        <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Comments & questions</Text>
          <TextInput
            value={comment}
            onChangeText={setComment}
            style={[styles.input, styles.multilineInput]}
            placeholder="Ask a question or leave a comment"
            placeholderTextColor="rgba(245,240,255,0.42)"
            multiline
            maxLength={2000}
          />
          <AnimatedPressable onPress={() => void postComment()} disabled={postingComment} style={[styles.secondaryButton, postingComment && styles.buttonDisabled]}>
            <Text style={styles.secondaryText}>{postingComment ? "Posting..." : "Post comment"}</Text>
          </AnimatedPressable>
          {comments.map((item, index) => (
            <View key={String(item.id || index)} style={styles.commentItem}>
              <Text style={styles.listTitle}>{valueText(record(item.user).name || record(item.author).name, "Community member")}</Text>
              <Text style={styles.commentText}>{valueText(item.body)}</Text>
              {item.created_at ? <Text style={styles.meta}>{new Date(valueText(item.created_at)).toLocaleDateString()}</Text> : null}
            </View>
          ))}
          {!comments.length ? <Text style={styles.meta}>No comments yet. Start the conversation.</Text> : null}
        </View>
      </>
    );
  };

  const renderSupport = () => {
    if (!selected) return null;
    return (
      <>
        {renderHeader("Support campaign", valueText(selected.title, "Campaign contribution"), () => setView(returnView))}
        <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Contribution summary</Text>
          <Text style={styles.listTitle}>{valueText(selected.title, "Untitled campaign")}</Text>
          <Text style={styles.meta}>Campaign status: {campaignStatus(selected.status)}</Text>
          <Text style={styles.meta}>Raised {money(selected.raised_amount, selectedAsset)} of {money(selected.funding_goal, selectedAsset)}</Text>
          <Text style={styles.escrowNote}>Contributions are taken from your ExaEarn funding balance and held in escrow. There is no mobile external-wallet connection or on-chain signature in this flow.</Text>
          <Text style={styles.inputLabel}>Contribution amount ({selectedAsset})</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            style={styles.amountInput}
            placeholder={`Minimum ${money(minPledge, selectedAsset)}`}
            placeholderTextColor="rgba(245,240,255,0.42)"
          />
          <Text style={styles.meta}>
            Minimum {money(minPledge, selectedAsset)}{maxPledge !== null ? ` · Maximum ${money(maxPledge, selectedAsset)}` : ""}
          </Text>
          <Pressable onPress={() => setAnonymous((value) => !value)} style={styles.toggleRow}>
            <Ionicons name={anonymous ? "checkbox" : "square-outline"} size={20} color={colors.auric300} />
            <Text style={styles.detailText}>Display my contribution anonymously</Text>
          </Pressable>
          <AnimatedPressable onPress={confirmPledge} disabled={pledging || !canPledge(selected)} style={[styles.primaryButton, (pledging || !canPledge(selected)) && styles.buttonDisabled]}>
            {pledging ? <ActivityIndicator color="#111827" /> : <Text style={[styles.primaryText, !canPledge(selected) && styles.buttonTextDisabled]}>Review & contribute</Text>}
          </AnimatedPressable>
          {!canPledge(selected) ? <Text style={styles.meta}>This campaign is not currently accepting contributions.</Text> : null}
        </View>
        {notice ? <Text style={styles.message}>{notice}</Text> : null}
      </>
    );
  };

  const renderCreate = () => (
    <>
      {renderHeader("Create campaign", "Create a project-support campaign and submit it for review.", () => setView("browse"))}
      <View style={styles.panel}>
        <Text style={styles.inputLabel}>Campaign title</Text>
        <TextInput value={createTitle} onChangeText={setCreateTitle} style={styles.formInput} maxLength={180} placeholder="Give your campaign a clear title" placeholderTextColor="rgba(245,240,255,0.42)" />

        <Text style={styles.inputLabel}>Category</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {CATEGORIES.filter((item) => item !== "All").map((item) => (
            <Pressable key={item} onPress={() => setCreateCategory(item)} style={[styles.categoryChip, createCategory === item && styles.categoryChipActive]}>
              <Text style={[styles.categoryChipText, createCategory === item && styles.categoryChipTextActive]}>{item}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <Text style={styles.inputLabel}>Short summary</Text>
        <TextInput value={createSummary} onChangeText={setCreateSummary} style={styles.formInput} maxLength={500} placeholder="A short overview for the campaign card" placeholderTextColor="rgba(245,240,255,0.42)" />

        <Text style={styles.inputLabel}>Campaign description</Text>
        <TextInput
          value={createDescription}
          onChangeText={setCreateDescription}
          style={[styles.formInput, styles.multilineInput]}
          multiline
          placeholder="Explain what you are raising funds for and how they will be used"
          placeholderTextColor="rgba(245,240,255,0.42)"
        />

        <Text style={styles.inputLabel}>Funding goal (USDT)</Text>
        <TextInput value={createGoal} onChangeText={setCreateGoal} keyboardType="decimal-pad" style={styles.formInput} placeholder="0.00" placeholderTextColor="rgba(245,240,255,0.42)" />

        <Text style={styles.inputLabel}>Minimum contribution (USDT)</Text>
        <TextInput value={createMinimum} onChangeText={setCreateMinimum} keyboardType="decimal-pad" style={styles.formInput} placeholder="1.00" placeholderTextColor="rgba(245,240,255,0.42)" />

        <Text style={styles.inputLabel}>Country code (optional)</Text>
        <TextInput value={createCountry} onChangeText={setCreateCountry} autoCapitalize="characters" maxLength={8} style={styles.formInput} placeholder="e.g. NG" placeholderTextColor="rgba(245,240,255,0.42)" />

        <Text style={styles.escrowNote}>Mobile campaign creation supports project-support campaigns in USDT. Investment campaigns and external wallet signatures are not enabled in this mobile flow.</Text>
        {notice ? <Text style={styles.message}>{notice}</Text> : null}
        <AnimatedPressable onPress={() => void createCampaign()} disabled={creating} style={[styles.primaryButton, creating && styles.buttonDisabled]}>
          {creating ? <ActivityIndicator color="#111827" /> : <Text style={styles.primaryText}>Create draft</Text>}
        </AnimatedPressable>
      </View>
    </>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} tintColor={colors.auric300} />}
        keyboardShouldPersistTaps="handled"
      >
        {view === "browse" ? renderBrowse() : null}
        {view === "detail" ? renderDetail() : null}
        {view === "support" ? renderSupport() : null}
        {view === "create" ? renderCreate() : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function RecordSection({ title, rows, empty }: { title: string; rows: Array<Record<string, unknown>>; empty: string }) {
  return (
    <View style={styles.panel}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {rows.map((row, index) => (
        <View key={String(row.id || index)} style={styles.listItem}>
          <View style={styles.listItemMain}>
            <Text style={styles.listTitle}>{valueText(row.title, `${title.slice(0, -1)} ${index + 1}`)}</Text>
            {row.description ? <Text style={styles.detailText}>{valueText(row.description)}</Text> : null}
            {row.body ? <Text style={styles.detailText}>{valueText(row.body)}</Text> : null}
            {row.status ? <Text style={styles.meta}>{valueText(row.status)}</Text> : null}
            {row.published_at ? <Text style={styles.meta}>{new Date(valueText(row.published_at)).toLocaleDateString()}</Text> : null}
          </View>
        </View>
      ))}
      {!rows.length ? <Text style={styles.meta}>{empty}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#060914" },
  content: { padding: 16, paddingBottom: 36, gap: 14 },
  header: { borderRadius: 24, borderWidth: 1, borderColor: "rgba(249,226,173,0.22)", backgroundColor: "rgba(15,20,35,0.88)", padding: 16 },
  backButton: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 12 },
  backText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 12 },
  title: { color: colors.violetText, fontFamily: fonts.display, fontSize: 28 },
  subtitle: { color: "rgba(245,240,255,0.68)", fontFamily: fonts.body, fontSize: 13, lineHeight: 19, marginTop: 6 },
  meta: { color: "rgba(245,240,255,0.5)", fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  actionRow: { flexDirection: "row", gap: 10 },
  refreshButton: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 15, borderWidth: 1, borderColor: "rgba(249,226,173,0.28)", paddingHorizontal: 14 },
  sourceBanner: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 14, borderWidth: 1, borderColor: "rgba(249,226,173,0.16)", backgroundColor: "rgba(249,226,173,0.05)", padding: 11 },
  sourceText: { flex: 1, color: "rgba(245,240,255,0.68)", fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  searchBox: { minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: "rgba(249,226,173,0.18)", backgroundColor: "rgba(255,255,255,0.05)", paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  input: { flex: 1, color: colors.violetText, fontFamily: fonts.body, fontSize: 13, paddingVertical: 11 },
  categoryPanel: { borderRadius: 15, borderWidth: 1, borderColor: "rgba(196,181,253,0.12)", backgroundColor: "rgba(15,20,35,0.72)", paddingVertical: 8 },
  chipRow: { gap: 8, paddingHorizontal: 10 },
  categoryChip: { borderRadius: 999, borderWidth: 1, borderColor: "rgba(196,181,253,0.2)", paddingHorizontal: 12, paddingVertical: 8 },
  categoryChipActive: { borderColor: "rgba(249,226,173,0.65)", backgroundColor: "rgba(249,226,173,0.14)" },
  categoryChipText: { color: "rgba(245,240,255,0.7)", fontFamily: fonts.semibold, fontSize: 11 },
  categoryChipTextActive: { color: colors.auric300 },
  summaryGrid: { flexDirection: "row", gap: 10 },
  metricCard: { flex: 1, minHeight: 104, borderRadius: 18, borderWidth: 1, borderColor: "rgba(196,181,253,0.16)", backgroundColor: "rgba(15,20,35,0.88)", padding: 12, gap: 6 },
  metricHeading: { flexDirection: "row", alignItems: "center", gap: 6 },
  metricLabel: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.7 },
  metricValue: { color: colors.violetText, fontFamily: fonts.display, fontSize: 23 },
  featuredCard: { borderRadius: 22, borderWidth: 1, borderColor: "rgba(249,226,173,0.3)", backgroundColor: "rgba(249,226,173,0.06)", padding: 16, gap: 11 },
  featuredTag: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: "rgba(249,226,173,0.3)", paddingHorizontal: 9, paddingVertical: 5 },
  featuredTagText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10 },
  featuredTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 21, lineHeight: 27 },
  cardTopline: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  badge: { alignSelf: "flex-start", borderRadius: 999, borderWidth: 1, borderColor: "rgba(249,226,173,0.35)", color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10, paddingHorizontal: 8, paddingVertical: 4 },
  categoryLabel: { color: "rgba(245,240,255,0.58)", fontFamily: fonts.body, fontSize: 10 },
  cardBody: { color: "rgba(245,240,255,0.66)", fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  progressTrack: { height: 8, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.08)", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: colors.auric300 },
  fundingLine: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  fundingRaised: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 11 },
  buttonRow: { flexDirection: "row", gap: 8, marginTop: 2 },
  flexButton: { flex: 1 },
  primaryButton: { minHeight: 44, borderRadius: 15, backgroundColor: colors.auric300, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 13 },
  primaryText: { color: "#111827", fontFamily: fonts.semibold, fontSize: 12, textAlign: "center" },
  secondaryButton: { minHeight: 44, borderRadius: 15, borderWidth: 1, borderColor: "rgba(249,226,173,0.35)", alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  secondaryText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 12, textAlign: "center" },
  buttonDisabled: { opacity: 0.5, backgroundColor: "rgba(255,255,255,0.08)" },
  buttonTextDisabled: { color: "rgba(245,240,255,0.48)" },
  sectionHeading: { marginTop: 3 },
  sectionTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 18 },
  campaignCard: { borderRadius: 21, borderWidth: 1, borderColor: "rgba(196,181,253,0.16)", backgroundColor: "rgba(15,20,35,0.88)", padding: 14, gap: 10 },
  cardTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 17, lineHeight: 23 },
  cardCreator: { color: "rgba(245,240,255,0.48)", fontFamily: fonts.body, fontSize: 11 },
  emptyPanel: { alignItems: "center", gap: 8, borderRadius: 20, borderWidth: 1, borderColor: "rgba(196,181,253,0.16)", backgroundColor: "rgba(15,20,35,0.7)", padding: 22 },
  panel: { borderRadius: 22, borderWidth: 1, borderColor: "rgba(196,181,253,0.16)", backgroundColor: "rgba(15,20,35,0.88)", padding: 14, gap: 12 },
  listItem: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.045)", padding: 10 },
  listItemMain: { flex: 1, gap: 4 },
  listTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 13 },
  smallOutlineButton: { borderRadius: 12, borderWidth: 1, borderColor: "rgba(249,226,173,0.35)", paddingHorizontal: 9, paddingVertical: 7 },
  smallOutlineText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 9 },
  supportButton: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 16, borderWidth: 1, borderColor: "rgba(249,226,173,0.28)" },
  detailHero: { borderRadius: 22, borderWidth: 1, borderColor: "rgba(249,226,173,0.22)", backgroundColor: "rgba(15,20,35,0.9)", padding: 16, gap: 12 },
  detailText: { color: "rgba(245,240,255,0.68)", fontFamily: fonts.body, fontSize: 13, lineHeight: 20 },
  escrowNote: { color: "rgba(245,240,255,0.56)", fontFamily: fonts.body, fontSize: 11, lineHeight: 17, borderLeftWidth: 2, borderLeftColor: colors.auric300, paddingLeft: 9 },
  subsection: { borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", paddingTop: 10, gap: 6 },
  subsectionTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12 },
  multilineInput: { minHeight: 82, textAlignVertical: "top", borderWidth: 1, borderColor: "rgba(196,181,253,0.2)", borderRadius: 14, padding: 11 },
  commentItem: { borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", paddingTop: 10, gap: 5 },
  commentText: { color: "rgba(245,240,255,0.72)", fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  inputLabel: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12, marginTop: 2 },
  formInput: { minHeight: 46, borderRadius: 14, borderWidth: 1, borderColor: "rgba(196,181,253,0.2)", color: colors.violetText, fontFamily: fonts.body, fontSize: 13, paddingHorizontal: 12 },
  amountInput: { minHeight: 50, borderRadius: 14, borderWidth: 1, borderColor: "rgba(196,181,253,0.2)", color: colors.violetText, fontFamily: fonts.semibold, fontSize: 18, paddingHorizontal: 13 },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 4 },
  message: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 12, lineHeight: 18, borderRadius: 12, backgroundColor: "rgba(249,226,173,0.07)", padding: 10 },
});
