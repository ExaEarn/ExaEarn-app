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
import { applyAsFarmer, fetchAgriProject, fetchAgriProjects, investInAgriProject } from "../services/agriApi";

type Props = { fontsReady: boolean; onBack: () => void };
type ViewMode = "overview" | "project" | "farmer";

type FarmProject = {
  id: string;
  name: string;
  crop: string;
  location: string;
  farmSize: number;
  farmSizeUnit: string;
  durationMonths: number;
  expectedYield: number;
  yieldUnit: string;
  expectedHarvestDate: string | null;
  currency: string;
  economicType: string;
  status: string;
  legalStatus: string;
  verificationStatus: string;
  publicFundingEnabled: boolean;
  fundingTarget: number;
  fundingRaised: number;
  totalShares: number;
  sharesAvailable: number;
  sharePrice: number;
  riskDisclosures: unknown[];
  progress: Array<Record<string, unknown>>;
};

const SAFEGUARDS = [
  { icon: "document-text-outline" as const, label: "Evidence review", detail: "Identity, land and project evidence require an explicit review decision." },
  { icon: "shield-checkmark-outline" as const, label: "Protected funding", detail: "Eligible participation uses ExaEarn reservations and canonical ledger settlement." },
  { icon: "ribbon-outline" as const, label: "Verified settlement", detail: "Harvest distributions require approved revenue evidence and reconciliation." },
];

const REVIEW_STEPS = [
  "Create account",
  "Verify identity",
  "Review disclosures",
  "Choose eligible project",
  "Track verified outcomes",
];

const TRANSPARENCY_ITEMS = [
  { icon: "layers-outline" as const, title: "Canonical financial records", detail: "Eligible funding and payouts use ExaEarn's auditable ledger and reconciliation controls." },
  { icon: "checkmark-circle-outline" as const, title: "Evidence-based review", detail: "Verification badges appear only after identity, land, project and evidence review is complete." },
  { icon: "shield-checkmark-outline" as const, title: "Verified-revenue payouts", detail: "Projected harvests never become claimable returns until real revenue is verified and settled." },
  { icon: "git-network-outline" as const, title: "Community impact tracking", detail: "Project milestones and agricultural updates remain separate from financial settlement status." },
];

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : fallback;
}

function numeric(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function pageRows(payload: unknown): unknown[] {
  const data = record(record(payload).data);
  return Array.isArray(data.data) ? data.data : [];
}

function normalizeProject(payload: unknown): FarmProject | null {
  const response = record(payload);
  const data = record(response.data);
  const project = Object.keys(record(data.project)).length ? record(data.project) : data;
  if (project.id === undefined || project.id === null) return null;

  const funding = record(data.funding);
  const share = record(project.share);
  const totalShares = numeric(share.total_shares ?? funding.total_shares);
  const sharesAvailable = numeric(share.shares_available ?? funding.shares_available);

  return {
    id: String(project.id),
    name: text(project.project_name, "Farm project"),
    crop: text(project.crop_type, "Agricultural project"),
    location: text(project.location, "Location not listed"),
    farmSize: numeric(project.farm_size),
    farmSizeUnit: text(project.farm_size_unit, "acres"),
    durationMonths: numeric(project.duration),
    expectedYield: numeric(project.expected_yield),
    yieldUnit: text(project.yield_unit, "units"),
    expectedHarvestDate: typeof project.expected_harvest_date === "string" ? project.expected_harvest_date : null,
    currency: text(project.currency, "USDT").toUpperCase(),
    economicType: text(project.economic_type, "NON_INVESTMENT_SUPPORT"),
    status: text(project.status, "PENDING"),
    legalStatus: text(project.legal_status, "PENDING_REVIEW"),
    verificationStatus: text(project.verification_status, "UNVERIFIED"),
    publicFundingEnabled: Boolean(project.public_funding_enabled),
    fundingTarget: numeric(funding.target ?? project.investment_target),
    fundingRaised: numeric(funding.raised),
    totalShares,
    sharesAvailable,
    sharePrice: numeric(share.price_per_share),
    riskDisclosures: Array.isArray(project.risk_disclosures) ? project.risk_disclosures : [],
    progress: Array.isArray(data.progress) ? data.progress.map(record) : [],
  };
}

function amount(value: unknown, currency = "USDT"): string {
  const total = numeric(value);
  const code = currency.toUpperCase();
  const formatted = total.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (code === "NGN") return `₦${formatted}`;
  if (code === "USD") return `$${formatted}`;
  if (code === "EUR") return `€${formatted}`;
  return `${formatted} ${code}`;
}

function progressPercent(project: FarmProject): number {
  if (project.fundingTarget <= 0) return 0;
  return Math.min(100, Math.max(0, project.fundingRaised / project.fundingTarget * 100));
}

function availablePercent(project: FarmProject): number {
  if (project.totalShares <= 0) return 0;
  return Math.min(100, Math.max(0, project.sharesAvailable / project.totalShares * 100));
}

function canParticipate(project: FarmProject): boolean {
  return project.publicFundingEnabled
    && project.verificationStatus === "VERIFIED"
    && project.legalStatus === "APPROVED"
    && ["OPEN", "open"].includes(project.status)
    && project.sharesAvailable > 0;
}

function dateLabel(value: string | null): string {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not scheduled" : date.toLocaleDateString();
}

function maturityDate(project: FarmProject): string {
  if (project.expectedHarvestDate) return dateLabel(project.expectedHarvestDate);
  if (project.durationMonths <= 0) return "Not available";
  const date = new Date();
  date.setMonth(date.getMonth() + project.durationMonths);
  return date.toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

function disclosureText(item: unknown, index: number): string {
  if (typeof item === "string") return item;
  const value = record(item);
  return text(value.description || value.title || value.detail || value.label, `Disclosure ${index + 1}`);
}

function ProjectCard({ project, onPress }: { project: FarmProject; onPress: () => void }) {
  const available = availablePercent(project);
  return (
    <View style={styles.projectCard}>
      <View style={styles.projectArtwork}>
        <Ionicons name="leaf-outline" size={30} color={colors.auric300} />
      </View>
      <View style={styles.projectTitleRow}>
        <Text style={styles.projectName}>{project.name}</Text>
        <Text style={styles.cropBadge}>{project.crop}</Text>
      </View>
      <Text style={styles.projectLocation}>{project.farmSize.toLocaleString()} {project.farmSizeUnit} · {project.location}</Text>
      <View style={styles.availableRow}>
        <Text style={styles.meta}>Available</Text>
        <Text style={styles.availableText}>{available.toFixed(0)}%</Text>
      </View>
      <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${available}%` }]} /></View>
      <View style={styles.projectMetaRow}>
        <Text style={styles.meta}>{project.durationMonths} months</Text>
        <Text style={styles.meta}>{project.verificationStatus.replace(/_/g, " ")}</Text>
      </View>
      <AnimatedPressable onPress={onPress} style={styles.cardButton}>
        <Text style={styles.cardButtonText}>{canParticipate(project) ? "Review opportunity" : "View project"}</Text>
      </AnimatedPressable>
    </View>
  );
}

function MetricCard({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.impactCard}>
      <Text style={styles.impactLabel}>{label}</Text>
      <Text style={styles.impactValue}>{value.toLocaleString()}</Text>
    </View>
  );
}

export default function AgriTechScreen({ fontsReady, onBack }: Props) {
  const { request } = useAuth();
  const [projects, setProjects] = useState<FarmProject[]>([]);
  const [selectedProject, setSelectedProject] = useState<FarmProject | null>(null);
  const [view, setView] = useState<ViewMode>("overview");
  const [loading, setLoading] = useState(false);
  const [projectLoading, setProjectLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [farmerSubmitting, setFarmerSubmitting] = useState(false);
  const [shareCount, setShareCount] = useState("5");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [application, setApplication] = useState({
    name: "",
    location: "",
    experienceYears: "0",
    bio: "",
    hasTractor: false,
    hasIrrigation: false,
  });
  const scrollRef = useRef<ScrollView>(null);
  const registryY = useRef(0);
  const currentProjectRequest = useRef(0);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const payload = await fetchAgriProjects(request);
      const nextProjects = pageRows(payload)
        .map((item) => normalizeProject({ data: item }))
        .filter((item): item is FarmProject => item !== null);
      setProjects(nextProjects);
      setSelectedProject((current) => current
        ? nextProjects.find((project) => project.id === current.id) || current
        : null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load agricultural projects.");
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void loadProjects(); }, [loadProjects]);

  const openProject = async (project: FarmProject) => {
    const requestId = ++currentProjectRequest.current;
    setSelectedProject(project);
    setShareCount(String(Math.max(1, Math.min(5, project.sharesAvailable || 1))));
    setNotice("");
    setError("");
    setView("project");
    setProjectLoading(true);
    try {
      const payload = await fetchAgriProject(request, project.id);
      const refreshed = normalizeProject(payload);
      if (requestId !== currentProjectRequest.current) return;
      if (refreshed) {
        setSelectedProject(refreshed);
        setProjects((current) => current.map((item) => item.id === refreshed.id ? refreshed : item));
        setShareCount(String(Math.max(1, Math.min(5, refreshed.sharesAvailable || 1))));
      } else {
        setError("The project details response was empty.");
      }
    } catch (loadError) {
      if (requestId === currentProjectRequest.current) {
        setError(loadError instanceof Error ? loadError.message : "Project details could not be loaded.");
      }
    } finally {
      if (requestId === currentProjectRequest.current) setProjectLoading(false);
    }
  };

  const project = selectedProject;
  const requestedShares = Number(shareCount);
  const validShares = Number.isInteger(requestedShares)
    && requestedShares > 0
    && Boolean(project)
    && requestedShares <= (project?.sharesAvailable || 0);
  const estimatedPrincipal = project ? project.sharePrice * Math.max(0, requestedShares || 0) : 0;

  const confirmParticipation = () => {
    if (!project) return;
    if (!validShares) {
      setError(`Enter a whole number of units between 1 and ${project.sharesAvailable.toLocaleString()}.`);
      return;
    }
    if (!canParticipate(project)) {
      setError("This project is not currently eligible for public participation.");
      return;
    }
    Alert.alert(
      "Confirm project participation",
      `${requestedShares} units in ${project.name} · estimated principal ${amount(estimatedPrincipal, project.currency)}. Final eligibility and any applicable fees are confirmed by ExaEarn when the request is processed. Agricultural loss is possible; returns are not guaranteed.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Confirm participation", onPress: () => void invest() },
      ],
    );
  };

  const invest = async () => {
    if (!project || !validShares || !canParticipate(project)) return;
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      await investInAgriProject(request, project.id, requestedShares, Crypto.randomUUID());
      setNotice(`Your allocation of ${requestedShares} units in ${project.name} is confirmed in project escrow.`);
      try {
        const payload = await fetchAgriProject(request, project.id);
        const refreshed = normalizeProject(payload);
        if (!refreshed) throw new Error("The updated project details response was empty.");
        setSelectedProject(refreshed);
        setProjects((current) => current.map((item) => item.id === refreshed.id ? refreshed : item));
      } catch (refreshError) {
        const reason = refreshError instanceof Error ? refreshError.message : "The project details could not be refreshed.";
        setError(`Participation is confirmed, but updated project data could not be loaded: ${reason}`);
      }
    } catch (investmentError) {
      setError(investmentError instanceof Error ? investmentError.message : "Unable to complete project participation.");
    } finally {
      setSubmitting(false);
    }
  };

  const submitFarmerApplication = async () => {
    const years = Number(application.experienceYears);
    if (!application.location.trim()) {
      setError("Farm location is required.");
      return;
    }
    if (!Number.isInteger(years) || years < 0) {
      setError("Enter a valid number of years of experience.");
      return;
    }
    setFarmerSubmitting(true);
    setError("");
    setNotice("");
    try {
      await applyAsFarmer(request, {
        ...(application.name.trim() ? { name: application.name.trim() } : {}),
        location: application.location.trim(),
        experience_years: years,
        bio: application.bio.trim(),
        equipment_details: { tractor: application.hasTractor, irrigation: application.hasIrrigation },
      });
      setNotice("Application submitted for identity, farm and land review. Submission does not grant verified status.");
    } catch (applicationError) {
      setError(applicationError instanceof Error ? applicationError.message : "Unable to submit farmer application.");
    } finally {
      setFarmerSubmitting(false);
    }
  };

  const impactStats = useMemo(() => {
    const totalShares = projects.reduce((sum, item) => sum + item.totalShares, 0);
    const soldShares = projects.reduce((sum, item) => sum + Math.max(0, item.totalShares - item.sharesAvailable), 0);
    return {
      projectCount: projects.length,
      activeFundingPools: projects.filter((item) => item.fundingRaised > 0).length,
      totalShares,
      soldShares,
    };
  }, [projects]);

  const backToOverview = () => {
    currentProjectRequest.current += 1;
    setView("overview");
    setError("");
    setNotice("");
  };

  const refresh = () => {
    if (view === "project" && selectedProject) {
      void openProject(selectedProject);
      return;
    }
    void loadProjects();
  };

  const renderHeader = (title: string, subtitle: string, onHeaderBack: () => void) => (
    <View style={styles.header}>
      <View style={styles.headerTop}>
        <View style={styles.brandIcon}><Ionicons name="leaf-outline" size={23} color={colors.auric300} /></View>
        <View style={styles.brandText}>
          <Text style={styles.brandEyebrow}>EXAEARN</Text>
          <Text style={styles.headerTitle}>{title}</Text>
        </View>
        <Pressable onPress={onHeaderBack} style={styles.backButton}>
          <Ionicons name={title === "Agriculture" ? "chevron-back" : "arrow-back"} size={17} color={colors.auric300} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
      </View>
      <Text style={styles.headerSubtitle}>{subtitle}</Text>
      {!fontsReady ? <Text style={styles.meta}>Loading brand fonts...</Text> : null}
    </View>
  );

  const renderOverview = () => (
    <>
      {renderHeader("Agriculture", "Verified farm projects with controlled funding.", onBack)}
      <View style={styles.hero}>
        <View style={styles.heroIcon}><Ionicons name="leaf-outline" size={22} color={colors.auric300} /></View>
        <Text style={styles.heroTitle}>Verified farm projects, <Text style={styles.goldText}>controlled funding</Text></Text>
        <Text style={styles.heroDescription}>Review farm opportunities with clear evidence, eligibility controls and traceable settlement.</Text>
        <Text style={styles.meta}>{loading ? "Loading the project registry..." : `${projects.length} projects currently listed.`}</Text>
        <View style={styles.heroActions}>
          <AnimatedPressable onPress={() => scrollRef.current?.scrollTo({ y: registryY.current, animated: true })} style={styles.primaryButton}>
            <Text style={styles.primaryButtonText}>Explore eligible projects</Text>
          </AnimatedPressable>
          <Pressable onPress={() => scrollRef.current?.scrollTo({ y: registryY.current, animated: true })} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>View active farms</Text>
          </Pressable>
        </View>
        <AnimatedPressable onPress={() => setView("farmer")} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>Apply as a farmer</Text>
        </AnimatedPressable>
      </View>

      <View style={styles.noticePair}>
        <View style={styles.noticeCard}>
          <Ionicons name="document-text-outline" size={18} color={colors.auric300} />
          <Text style={styles.noticeTitle}>Evidence before access</Text>
          <Text style={styles.meta}>Uploaded records remain pending until an authorized review is completed.</Text>
        </View>
        <View style={styles.noticeCard}>
          <Ionicons name="shield-checkmark-outline" size={18} color={colors.auric300} />
          <Text style={styles.noticeTitle}>Controlled participation</Text>
          <Text style={styles.meta}>Availability depends on verification, legal approval and jurisdiction.</Text>
        </View>
      </View>

      <View style={styles.registry} onLayout={(event) => { registryY.current = event.nativeEvent.layout.y; }}>
        <View style={styles.registryHeading}>
          <View>
            <Text style={styles.eyebrow}>Verified records</Text>
            <Text style={styles.sectionTitle}>Project registry</Text>
          </View>
          <Pressable onPress={() => void loadProjects()} style={styles.refreshButton}>
            <Ionicons name="refresh-outline" size={17} color={colors.auric300} />
            <Text style={styles.refreshText}>Refresh</Text>
          </Pressable>
        </View>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {loading ? <ActivityIndicator color={colors.auric300} /> : null}
        {projects.length ? projects.map((item) => (
          <ProjectCard key={item.id} project={item} onPress={() => void openProject(item)} />
        )) : !loading && !error ? (
          <View style={styles.emptyCard}>
            <Ionicons name="leaf-outline" size={27} color={colors.auric300} />
            <Text style={styles.cardTitle}>No farm projects have been published yet.</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.farmerPanel}>
        <View style={styles.panelHeading}>
          <Ionicons name="clipboard-outline" size={22} color={colors.auric300} />
          <View style={styles.panelHeadingText}>
            <Text style={styles.sectionTitle}>Operate a verified farm project</Text>
            <Text style={styles.meta}>Submit your farmer profile for identity, operating and land-evidence review.</Text>
          </View>
        </View>
        <AnimatedPressable onPress={() => setView("farmer")} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>Start farmer application</Text>
        </AnimatedPressable>
      </View>

      <View style={styles.safeguards}>
        {SAFEGUARDS.map((item) => (
          <View key={item.label} style={styles.safeguardItem}>
            <Ionicons name={item.icon} size={17} color={colors.auric300} />
            <View style={styles.safeguardText}>
              <Text style={styles.noticeTitle}>{item.label}</Text>
              <Text style={styles.meta}>{item.detail}</Text>
            </View>
          </View>
        ))}
      </View>
    </>
  );

  const renderProject = () => {
    if (!project) return null;
    const available = availablePercent(project);
    const funding = progressPercent(project);
    const latestProgress = project.progress.slice(0, 3);
    const eligible = canParticipate(project);
    return (
      <>
        {renderHeader("Project participation", project.name, backToOverview)}
        {projectLoading ? <ActivityIndicator color={colors.auric300} /> : null}
        {notice ? <Text style={styles.successText}>{notice}</Text> : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <View style={styles.detailHero}>
          <View style={styles.heroTag}>
            <Ionicons name="business-outline" size={15} color={colors.auric300} />
            <Text style={styles.heroTagText}>Controlled agricultural project</Text>
          </View>
          <Text style={styles.detailTitle}>{project.name}</Text>
          <Text style={styles.detailText}>Support verified agriculture, follow real project evidence and track settled outcomes. Returns are never guaranteed.</Text>
          <View style={styles.detailMetaRow}>
            <Text style={styles.cropBadge}>{project.crop}</Text>
            <Text style={styles.meta}>{project.location}</Text>
          </View>
          <View style={styles.statsGrid}>
            <StatusCard label="Product status" value={project.economicType.replace(/_/g, " ")} />
            <StatusCard label="Duration" value={`${project.durationMonths} months`} />
            <StatusCard label="Unit price" value={amount(project.sharePrice, project.currency)} />
            <StatusCard label="Expected yield" value={`${project.expectedYield.toLocaleString()} ${project.yieldUnit}`} />
          </View>
          <Text style={styles.fundingLabel}>Funding progress · {funding.toFixed(0)}% complete</Text>
          <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${funding}%` }]} /></View>
          <Text style={styles.meta}>Raised {amount(project.fundingRaised, project.currency)} of {amount(project.fundingTarget, project.currency)}</Text>
          <Text style={styles.meta}>Expected harvest: {dateLabel(project.expectedHarvestDate)}</Text>
        </View>

        <View style={styles.panel}>
          <View style={styles.panelHeading}>
            <Ionicons name="briefcase-outline" size={20} color={colors.auric300} />
            <Text style={styles.sectionTitle}>Participation review</Text>
          </View>
          <Text style={styles.fieldLabel}>Number of units</Text>
          <TextInput
            value={shareCount}
            onChangeText={(value) => {
              setShareCount(value.replace(/[^\d]/g, ""));
              setError("");
            }}
            keyboardType="number-pad"
            style={styles.amountInput}
            placeholder="Number of units"
            placeholderTextColor="rgba(245,240,255,0.42)"
          />
          <View style={styles.availabilityBox}>
            <Text style={styles.meta}>Units available</Text>
            <Text style={styles.valueText}>{project.sharesAvailable.toLocaleString()} / {project.totalShares.toLocaleString()}</Text>
          </View>
          <View style={styles.statusGrid}>
            <StatusCard label="Verification" value={project.verificationStatus.replace(/_/g, " ")} />
            <StatusCard label="Legal availability" value={project.legalStatus.replace(/_/g, " ")} />
            <StatusCard label="Estimated principal" value={amount(estimatedPrincipal, project.currency)} />
            <StatusCard label="Maturity date" value={maturityDate(project)} />
          </View>
          <Text style={styles.disclosureText}>The estimate excludes any fee calculated by the server. Units are accounting records tied to settled participation; they do not represent land title or promise liquidity or returns.</Text>
          <AnimatedPressable
            onPress={confirmParticipation}
            disabled={submitting || projectLoading || !eligible}
            style={[styles.primaryButton, (!eligible || submitting || projectLoading) && styles.disabledButton]}
          >
            {submitting ? <ActivityIndicator color="#120f08" /> : (
              <Text style={[styles.primaryButtonText, !eligible && styles.disabledText]}>
                {eligible ? "Confirm eligible participation" : "Public participation unavailable"}
              </Text>
            )}
          </AnimatedPressable>
          <Text style={styles.meta}>
            Eligibility is checked again by ExaEarn, including account, jurisdiction, compliance and security rules.
          </Text>
        </View>

        <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Live farm progress</Text>
          {latestProgress.length ? latestProgress.map((entry, index) => (
            <View key={String(entry.id || index)} style={styles.progressReport}>
              <View style={styles.reportHeading}>
                <Text style={styles.reportStage}>{text(entry.growth_stage, "Project update").replace(/_/g, " ")}</Text>
                <Text style={styles.meta}>{dateLabel(text(entry.recorded_at) || null)}</Text>
              </View>
              <Text style={styles.detailText}>{text(entry.update_description, "No description provided.")}</Text>
              <Text style={styles.meta}>Verification: {text(entry.verification_status, "PENDING")}</Text>
              {entry.reported_yield !== undefined ? <Text style={styles.meta}>Reported yield: {text(entry.reported_yield)} {project.yieldUnit}</Text> : null}
            </View>
          )) : <Text style={styles.meta}>No farm progress reports have been published for this project yet.</Text>}
        </View>

        <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Risk disclosures</Text>
          {project.riskDisclosures.length ? project.riskDisclosures.map((item, index) => (
            <View key={String(index)} style={styles.disclosureRow}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.auric300} />
              <Text style={styles.detailText}>{disclosureText(item, index)}</Text>
            </View>
          )) : <Text style={styles.meta}>No project-specific risk disclosures have been published. Agricultural loss remains possible.</Text>}
        </View>

        <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Transparency & security</Text>
          {TRANSPARENCY_ITEMS.map((item) => (
            <View key={item.title} style={styles.transparencyItem}>
              <Ionicons name={item.icon} size={20} color={colors.auric300} />
              <View style={styles.transparencyText}>
                <Text style={styles.noticeTitle}>{item.title}</Text>
                <Text style={styles.meta}>{item.detail}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.panel}>
          <Text style={styles.sectionTitle}>Community impact</Text>
          <View style={styles.statsGrid}>
            <StatusCard label="Live farm projects" value={impactStats.projectCount.toLocaleString()} />
            <StatusCard label="Active funding pools" value={impactStats.activeFundingPools.toLocaleString()} />
            <StatusCard label="Approved capacity" value={impactStats.totalShares.toLocaleString()} />
            <StatusCard label="Allocated units" value={impactStats.soldShares.toLocaleString()} />
          </View>
        </View>

        <View style={styles.panel}>
          <Text style={styles.sectionTitle}>How it works</Text>
          {REVIEW_STEPS.map((step, index) => (
            <View key={step} style={styles.stepRow}>
              <View style={styles.stepNumber}><Text style={styles.stepNumberText}>{index + 1}</Text></View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>

        <View style={styles.disclaimerPanel}>
          <Text style={styles.sectionTitle}>Financial safeguards</Text>
          <Text style={styles.detailText}>Eligible funding is reserved from your ExaEarn balance and settled into controlled project escrow. Projected yield is not a balance, verified revenue is required before allocation, and agricultural loss remains possible.</Text>
        </View>
      </>
    );
  };

  const renderFarmerApplication = () => (
    <>
      {renderHeader("Farmer application", "Apply for farmer and project access.", backToOverview)}
      <View style={styles.detailHero}>
        <View style={styles.heroTag}>
          <Ionicons name="leaf-outline" size={15} color={colors.auric300} />
          <Text style={styles.heroTagText}>Evidence-led agriculture</Text>
        </View>
        <Text style={styles.detailTitle}>Build verified agricultural projects with accountable funding.</Text>
        <Text style={styles.detailText}>Apply as a farmer and submit real farm information. Land, insurance, harvest and revenue are never marked verified from an application alone.</Text>
        <Text style={styles.meta}>{loading ? "Loading project registry..." : `${projects.length} projects currently exist in the AgriTech registry.`}</Text>
      </View>
      <View style={styles.panel}>
        {SAFEGUARDS.map((step) => (
          <View key={step.label} style={styles.safeguardItem}>
            <Ionicons name={step.icon} size={18} color={colors.auric300} />
            <View style={styles.safeguardText}>
              <Text style={styles.noticeTitle}>{step.label}</Text>
              <Text style={styles.meta}>{step.detail}</Text>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.panel}>
        <View style={styles.panelHeading}>
          <Ionicons name="leaf-outline" size={22} color={colors.auric300} />
          <View style={styles.panelHeadingText}>
            <Text style={styles.sectionTitle}>Farmer application</Text>
            <Text style={styles.meta}>Submission begins review; it does not grant verified status.</Text>
          </View>
        </View>
        <FormField label="Full name" value={application.name} onChangeText={(name) => setApplication((current) => ({ ...current, name }))} placeholder="Full name" />
        <FormField label="Farm location" value={application.location} onChangeText={(location) => setApplication((current) => ({ ...current, location }))} placeholder="Farm location" />
        <FormField
          label="Years of experience"
          value={application.experienceYears}
          onChangeText={(experienceYears) => setApplication((current) => ({ ...current, experienceYears }))}
          placeholder="0"
          keyboardType="number-pad"
        />
        <FormField label="Background" value={application.bio} onChangeText={(bio) => setApplication((current) => ({ ...current, bio }))} placeholder="Tell us about your farming experience" multiline />
        <ToggleRow label="Tractor access" value={application.hasTractor} onChange={(hasTractor) => setApplication((current) => ({ ...current, hasTractor }))} />
        <ToggleRow label="Irrigation access" value={application.hasIrrigation} onChange={(hasIrrigation) => setApplication((current) => ({ ...current, hasIrrigation }))} />
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {notice ? <Text style={styles.successText}>{notice}</Text> : null}
        <AnimatedPressable onPress={() => void submitFarmerApplication()} disabled={farmerSubmitting} style={[styles.primaryButton, farmerSubmitting && styles.disabledButton]}>
          {farmerSubmitting ? <ActivityIndicator color="#120f08" /> : <Text style={styles.primaryButtonText}>Submit for review</Text>}
        </AnimatedPressable>
        <Text style={styles.meta}>Approval requires identity and land/farm evidence review. Uploaded records remain pending until an authorized review decision.</Text>
      </View>
    </>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={loading || projectLoading} onRefresh={refresh} tintColor={colors.auric300} />}
        keyboardShouldPersistTaps="handled"
      >
        {view === "overview" ? renderOverview() : null}
        {view === "project" ? renderProject() : null}
        {view === "farmer" ? renderFarmerApplication() : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatusCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statusCard}>
      <Text style={styles.meta}>{label}</Text>
      <Text style={styles.statusValue}>{value}</Text>
    </View>
  );
}

function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  keyboardType = "default",
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  multiline?: boolean;
  keyboardType?: "default" | "number-pad";
}) {
  return (
    <View style={styles.formField}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="rgba(245,240,255,0.42)"
        keyboardType={keyboardType}
        style={[styles.input, multiline && styles.textArea]}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
      />
    </View>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} style={styles.toggleRow}>
      <Ionicons name={value ? "checkbox" : "square-outline"} size={20} color={colors.auric300} />
      <Text style={styles.detailText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cosmic950 },
  content: { padding: 15, paddingBottom: 36, gap: 13 },
  header: { borderWidth: 1, borderColor: "rgba(249,226,173,0.2)", backgroundColor: colors.cosmic900, borderRadius: 19, padding: 13, gap: 8 },
  headerTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  brandIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, backgroundColor: "rgba(244,197,94,0.08)", borderRadius: 13 },
  brandText: { flex: 1 },
  brandEyebrow: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 9, letterSpacing: 2 },
  headerTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 21 },
  backButton: { flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 5, paddingVertical: 8 },
  backText: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 11 },
  headerSubtitle: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  meta: { color: colors.muted, fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  hero: { borderWidth: 1, borderColor: "rgba(249,226,173,0.2)", backgroundColor: colors.cosmic900, borderRadius: 20, padding: 15, gap: 10 },
  heroIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, backgroundColor: "rgba(244,197,94,0.08)", borderRadius: 14 },
  heroTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 25, lineHeight: 32 },
  goldText: { color: colors.auric300 },
  heroDescription: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 19 },
  heroActions: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  primaryButton: { minHeight: 44, alignItems: "center", justifyContent: "center", backgroundColor: colors.auric300, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10 },
  primaryButtonText: { color: "#120f08", fontFamily: fonts.semibold, fontSize: 11, textAlign: "center" },
  secondaryButton: { minHeight: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.cosmic700, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10 },
  secondaryButtonText: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 11, textAlign: "center" },
  disabledButton: { opacity: 0.48 },
  disabledText: { color: "rgba(18,15,8,0.65)" },
  noticePair: { flexDirection: "row", gap: 9 },
  noticeCard: { flex: 1, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 15, padding: 11, gap: 6 },
  noticeTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  registry: { gap: 11 },
  registryHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  eyebrow: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 9, letterSpacing: 1.4, textTransform: "uppercase" },
  sectionTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 18 },
  refreshButton: { minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, borderWidth: 1, borderColor: colors.cosmic700, borderRadius: 10, paddingHorizontal: 9 },
  refreshText: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 10 },
  projectCard: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 18, padding: 11, gap: 9 },
  projectArtwork: { height: 78, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "rgba(58,125,83,0.12)" },
  projectTitleRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 7 },
  projectName: { flex: 1, color: colors.violetText, fontFamily: fonts.display, fontSize: 14 },
  cropBadge: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 9, borderWidth: 1, borderColor: "rgba(249,226,173,0.3)", borderRadius: 999, paddingHorizontal: 7, paddingVertical: 4 },
  projectLocation: { color: colors.muted, fontFamily: fonts.body, fontSize: 10 },
  availableRow: { flexDirection: "row", justifyContent: "space-between" },
  availableText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10 },
  progressTrack: { height: 6, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 999 },
  progressFill: { height: "100%", backgroundColor: colors.auric300, borderRadius: 999 },
  projectMetaRow: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  cardButton: { minHeight: 40, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, borderRadius: 11, paddingHorizontal: 10 },
  cardButtonText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10 },
  emptyCard: { alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderStyle: "dashed", borderColor: colors.cosmic700, borderRadius: 16, padding: 20 },
  cardTitle: { color: colors.text, fontFamily: fonts.body, fontSize: 12, lineHeight: 18, textAlign: "center" },
  farmerPanel: { borderWidth: 1, borderColor: "rgba(249,226,173,0.2)", backgroundColor: colors.cosmic900, borderRadius: 18, padding: 13, gap: 12 },
  panelHeading: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  panelHeadingText: { flex: 1, gap: 4 },
  safeguards: { gap: 9, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 16, padding: 12 },
  safeguardItem: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  safeguardText: { flex: 1, gap: 3 },
  detailHero: { borderWidth: 1, borderColor: "rgba(249,226,173,0.24)", backgroundColor: colors.cosmic900, borderRadius: 20, padding: 14, gap: 11 },
  heroTag: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, borderWidth: 1, borderColor: "rgba(249,226,173,0.3)", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  heroTagText: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 9 },
  detailTitle: { color: colors.violetText, fontFamily: fonts.display, fontSize: 23, lineHeight: 30 },
  detailText: { color: colors.muted, fontFamily: fonts.body, fontSize: 11, lineHeight: 18 },
  detailMetaRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statusGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statusCard: { width: "48%", flexGrow: 1, minHeight: 61, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 12, padding: 9, gap: 5 },
  statusValue: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 11, textTransform: "capitalize" },
  fundingLabel: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 10 },
  panel: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic900, borderRadius: 18, padding: 13, gap: 11 },
  fieldLabel: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  amountInput: { minHeight: 46, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 11, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 17, paddingHorizontal: 12 },
  availabilityBox: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 11, padding: 10 },
  valueText: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  disclosureText: { color: colors.muted, fontFamily: fonts.body, fontSize: 10, lineHeight: 16 },
  progressReport: { borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 12, padding: 10, gap: 6 },
  reportHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  reportStage: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 11, textTransform: "capitalize" },
  disclosureRow: { flexDirection: "row", alignItems: "flex-start", gap: 7 },
  transparencyItem: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  transparencyText: { flex: 1, gap: 3 },
  impactCard: { width: "48%", flexGrow: 1, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 12, padding: 10, gap: 6 },
  impactLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 9, textTransform: "uppercase", letterSpacing: 0.5 },
  impactValue: { color: colors.auric300, fontFamily: fonts.display, fontSize: 21 },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 12, padding: 10 },
  stepNumber: { width: 25, height: 25, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.auric300, borderRadius: 999 },
  stepNumberText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10 },
  stepText: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  disclaimerPanel: { borderWidth: 1, borderColor: "rgba(249,226,173,0.25)", backgroundColor: "rgba(244,197,94,0.06)", borderRadius: 17, padding: 13, gap: 8 },
  formField: { gap: 6 },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.cosmic700, backgroundColor: colors.cosmic950, borderRadius: 11, color: colors.violetText, fontFamily: fonts.body, fontSize: 12, paddingHorizontal: 11 },
  textArea: { minHeight: 94, paddingTop: 10 },
  toggleRow: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 9 },
  errorText: { color: "#ff9f9f", fontFamily: fonts.medium, fontSize: 11, lineHeight: 16 },
  successText: { color: "#9ce3b0", fontFamily: fonts.medium, fontSize: 11, lineHeight: 16 },
});
