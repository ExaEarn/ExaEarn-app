import * as SecureStore from "expo-secure-store";
import { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Decimal from "decimal.js";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts } from "../theme/colors";
import {
  allocationsReconcile,
  validateLaunchDraft,
  type Allocation,
  type ExaLaunchDraft,
  type LaunchMode,
} from "../services/exaLaunchModel";

type Props = {
  fontsReady: boolean;
  request: (path: string, options?: Record<string, unknown>) => Promise<{ data?: any }>;
  onBack: () => void;
};

const DRAFT_KEY = "exaearn.launchpad.mobile-draft";

const modes: Array<{ id: LaunchMode; title: string; note: string }> = [
  { id: "express", title: "Express Launch", note: "Standardized preview" },
  { id: "pro", title: "Pro Launch", note: "Advanced configuration planned" },
  { id: "fair", title: "Fair Launch", note: "Transparency preview" },
  { id: "verified", title: "Verified Launch", note: "Institutional review planned" },
  { id: "sandbox", title: "Sandbox", note: "Local simulation only" },
];

const initialAllocations: Allocation[] = [
  { name: "Community", percentage: "40" },
  { name: "Liquidity", percentage: "30" },
  { name: "Team", percentage: "20" },
  { name: "Treasury", percentage: "10" },
];

export default function ExaLaunchScreen({ fontsReady, request, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState("Discover");
  const [draft, setDraft] = useState<ExaLaunchDraft>({
    network: "Solana",
    mode: "express",
    name: "",
    symbol: "",
    description: "",
    supply: "1000000000",
  });
  const [allocations, setAllocations] = useState(initialAllocations);
  const [errors, setErrors] = useState<Partial<Record<keyof ExaLaunchDraft, string>>>({});
  const [allocationError, setAllocationError] = useState("");
  const [saved, setSaved] = useState("");
  const [sandboxPreview, setSandboxPreview] = useState(false);
  const [capabilities, setCapabilities] = useState<{ deployment_enabled?: boolean; sandbox_enabled?: boolean } | null>(null);
  const [studioPanel, setStudioPanel] = useState<"overview" | "distribution">("overview");
  const [distribution, setDistribution] = useState<{ providers: Array<{ code: string; name: string; category: string; integration_status: string }>; projects: Array<{ id: number; token?: { mint_address?: string } }>; records: Array<{ provider?: { code?: string }; token_visibility_status?: string; external_url?: string }>; loading: boolean; error: string }>({ providers: [], projects: [], records: [], loading: false, error: "" });
  const [pulse, setPulse] = useState<{ newly_launched: Array<{ name: string; symbol: string; network: string; mint_address: string }>; near_graduation: unknown[]; graduated: unknown[]; loading: boolean; error: string }>({ newly_launched: [], near_graduation: [], graduated: [], loading: false, error: "" });

  const allocationTotal = useMemo(() => {
    return allocations.reduce((sum, item) => {
      if (!/^\d+(?:\.\d{1,18})?$/.test(item.percentage)) return sum;
      return sum.plus(new Decimal(item.percentage));
    }, new Decimal(0)).toString();
  }, [allocations]);

  async function saveDraft() {
    try {
      await SecureStore.setItemAsync(DRAFT_KEY, JSON.stringify({ draft, allocations }));
      setSaved("Draft saved securely on this device.");
    } catch {
      setSaved("Draft could not be saved.");
    }
  }

  async function previewSandbox() {
    const nextErrors = validateLaunchDraft(draft);
    setErrors(nextErrors);
    setAllocationError("");
    if (Object.keys(nextErrors).length) return;
    if (!allocationsReconcile(allocations)) {
      setAllocationError("Token allocations must reconcile to 100%.");
      return;
    }
    try {
      await request("/api/exalaunch/sandbox/preview", {
        method: "POST",
        body: JSON.stringify({
          name: draft.name,
          symbol: draft.symbol,
          network: "SOLANA",
          mode: "SANDBOX",
          supply: draft.supply,
          decimals: 9,
          allocations,
        }),
      });
      setSandboxPreview(true);
    } catch (error) {
      setAllocationError(error instanceof Error ? error.message : "Sandbox preview failed.");
    }
  }

  useEffect(() => {
    let active = true;
    request("/api/exalaunch/capabilities")
      .then((payload) => {
        if (active) setCapabilities(payload.data as { deployment_enabled?: boolean; sandbox_enabled?: boolean });
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [request]);

  const tabs = [
    { label: "Discover", icon: "compass-outline" as const },
    { label: "Pulse", icon: "pulse-outline" as const },
    { label: "Create", icon: "rocket-outline" as const },
    { label: "Studio", icon: "business-outline" as const },
    { label: "Assets", icon: "cube-outline" as const },
  ];

  useEffect(() => {
    if (tab !== "Studio" || studioPanel !== "distribution") return;
    let active = true;
    setDistribution((current) => ({ ...current, loading: true, error: "" }));
    Promise.all([
      request("/api/exalaunch/distribution/providers"),
      request("/api/exalaunch/projects"),
    ]).then(([providerPayload, projectPayload]) => {
      if (!active) return;
      const projects = Array.isArray(projectPayload.data) ? projectPayload.data : [];
      setDistribution((current) => ({ ...current, providers: providerPayload.data || [], projects, loading: false }));
      const project = projects.find((item) => item.token?.mint_address);
      if (project) {
        request(`/api/exalaunch/projects/${project.id}/distribution`)
          .then((recordPayload) => {
            if (active) setDistribution((current) => ({ ...current, records: recordPayload.data || [] }));
          })
          .catch(() => undefined);
      }
    }).catch((error: unknown) => {
      if (active) setDistribution((current) => ({ ...current, loading: false, error: error instanceof Error ? error.message : "Distribution data is unavailable." }));
    });
    return () => { active = false; };
  }, [request, studioPanel, tab]);

  useEffect(() => {
    if (tab !== "Pulse") return;
    let active = true;
    setPulse((current) => ({ ...current, loading: true, error: "" }));
    request("/api/v1/public/launchpad/pulse")
      .then((payload) => {
        if (!active) return;
        const data = payload.data as { newly_launched?: Array<{ name: string; symbol: string; network: string; mint_address: string }>; near_graduation?: unknown[]; graduated?: unknown[] };
        setPulse({ newly_launched: data.newly_launched ?? [], near_graduation: data.near_graduation ?? [], graduated: data.graduated ?? [], loading: false, error: "" });
      })
      .catch((error: unknown) => {
        if (active) setPulse((current) => ({ ...current, loading: false, error: error instanceof Error ? error.message : "ExaPulse data is unavailable." }));
      });
    return () => { active = false; };
  }, [request, tab]);

  async function syncDistribution(provider: string) {
    const project = distribution.projects.find((item) => item.token?.mint_address);
    if (!project) return;
    setDistribution((current) => ({ ...current, loading: true, error: "" }));
    try {
      const payload = await request(`/api/exalaunch/projects/${project.id}/distribution/${provider}/sync`, { method: "POST" });
      setDistribution((current) => ({
        ...current,
        loading: false,
        records: [...current.records.filter((item) => item.provider?.code !== provider), payload.data as { provider?: { code?: string }; token_visibility_status?: string; external_url?: string }],
      }));
    } catch (error) {
      setDistribution((current) => ({ ...current, loading: false, error: error instanceof Error ? error.message : "Provider verification failed." }));
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to ExaEarn" style={styles.back}>
          <Ionicons name="chevron-back" size={19} color={colors.auric300} />
        </Pressable>
        <View style={styles.headerTitle}><Text style={styles.kicker}>EXALAUNCH</Text><Text style={styles.title}>Create. Launch. Grow.</Text></View>
        <Pressable style={styles.iconButton} accessibilityRole="button" accessibilityLabel="ExaLaunch notifications">
          <Ionicons name="notifications-outline" size={18} color={colors.muted} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 86 + insets.bottom }]}>
        {tab === "Discover" && (
          <>
            <View style={styles.hero}>
              <View><Text style={styles.eyebrow}>CREATE. LAUNCH. GROW.</Text><Text style={styles.heroTitle}>Your Token. Your Vision.</Text><Text style={styles.heroCopy}>Prepare blockchain project configurations directly from your phone.</Text></View>
              <View style={styles.heroOrb}><Ionicons name="rocket" size={30} color={colors.auric300} /></View>
              <View style={styles.heroActions}>
                <Pressable style={styles.primary} onPress={() => setTab("Create")} accessibilityRole="button"><Ionicons name="add" size={18} color="#17120a" /><Text style={styles.primaryText}>Create Token</Text></Pressable>
                <Pressable style={styles.secondary} onPress={() => setTab("Pulse")} accessibilityRole="button"><Text style={styles.secondaryText}>Explore ExaPulse</Text></Pressable>
              </View>
            </View>

            <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Launch experiences</Text><Text style={styles.sectionStatus}>Sandbox only</Text></View>
            <View style={styles.modeGrid}>
              {modes.map((mode) => (
                <Pressable key={mode.id} style={styles.modeCard} onPress={() => { setDraft((current) => ({ ...current, mode: mode.id })); setTab("Create"); }} accessibilityRole="button">
                  <View style={styles.modeIcon}><Ionicons name="rocket-outline" size={18} color={colors.auric300} /></View>
                  <Text style={styles.modeTitle}>{mode.title}</Text>
                  <Text style={styles.modeNote}>{mode.note}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.statusCard}><Ionicons name="pulse-outline" size={22} color={colors.auric300} /><View style={styles.statusCopy}><Text style={styles.statusTitle}>ExaPulse</Text><Text style={styles.statusBody}>Authoritative token discovery data is not connected.</Text></View><Ionicons name="chevron-forward" size={16} color={colors.muted} /></View>
            <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Project tools</Text></View>
            <View style={styles.toolGrid}>
              {[
                ["shield-checkmark-outline","ExaShield"],
                ["git-network-outline","Distribution"],
                ["lock-closed-outline","ExaLock"],
                ["analytics-outline","Analytics"],
              ].map(([icon,title]) => <Pressable key={title} style={styles.toolCard} onPress={() => { setTab("Studio"); setStudioPanel(title === "Distribution" ? "distribution" : "overview"); }}><Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={20} color={colors.auric300} /><Text style={styles.toolText}>{title}</Text></Pressable>)}
            </View>
          </>
        )}

        {tab === "Pulse" && (
          <View>
            <View style={styles.sectionHeading}><View><Text style={styles.kicker}>EXAPULSE</Text><Text style={styles.sectionTitle}>Token discovery</Text></View><Text style={styles.sectionStatus}>{pulse.loading ? "Loading" : "Read-only"}</Text></View>
            {pulse.error ? <Text style={styles.error}>{pulse.error}</Text> : null}
            {pulse.newly_launched.length ? pulse.newly_launched.map((token) => <View key={token.mint_address} style={styles.providerCard}><View style={styles.providerCopy}><Text style={styles.providerName}>{token.name}</Text><Text style={styles.providerStatus}>{token.symbol} · {token.network}</Text></View></View>) : <View style={styles.emptyState}><Ionicons name="pulse-outline" size={28} color={colors.auric300} /><Text style={styles.emptyTitle}>No verified token data</Text><Text style={styles.emptyCopy}>Production rankings, prices and wallet activity require an authoritative launch data service.</Text></View>}
            <Text style={styles.warningText}>Prices, volume, liquidity, rankings and graduation progress are unavailable.</Text>
          </View>
        )}

        {tab === "Create" && (
          <View>
            <View style={styles.sectionHeading}><View><Text style={styles.kicker}>TOKEN FACTORY</Text><Text style={styles.sectionTitle}>Configuration preview</Text></View><Pressable onPress={saveDraft}><Text style={styles.sectionStatus}>Save draft</Text></Pressable></View>
            {saved ? <Text style={styles.saved} accessibilityLiveRegion="polite">{saved}</Text> : null}
            <View style={styles.formCard}>
              <Text style={styles.fieldLabel}>Launch network</Text>
              <View style={styles.select}><Text style={styles.selectText}>{draft.network} · Planned</Text><Ionicons name="chevron-down" size={15} color={colors.muted} /></View>
              <Text style={styles.fieldLabel}>Launch mode</Text>
              <View style={styles.modeOptions}>{modes.map((mode) => <Pressable key={mode.id} style={[styles.modeOption, draft.mode === mode.id ? styles.modeOptionActive : null]} onPress={() => setDraft((current) => ({ ...current, mode: mode.id }))}><Text style={draft.mode === mode.id ? styles.modeOptionTextActive : styles.modeOptionText}>{mode.title}</Text></Pressable>)}</View>
              <Text style={styles.fieldLabel}>Token name</Text>
              <TextInput value={draft.name} onChangeText={(value) => setDraft((current) => ({ ...current, name: value }))} placeholder="Project name" placeholderTextColor="#758298" style={styles.input} />
              {errors.name ? <Text style={styles.error}>{errors.name}</Text> : null}
              <Text style={styles.fieldLabel}>Token symbol</Text>
              <TextInput value={draft.symbol} onChangeText={(value) => setDraft((current) => ({ ...current, symbol: value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) }))} placeholder="EXA" placeholderTextColor="#758298" style={styles.input} autoCapitalize="characters" />
              {errors.symbol ? <Text style={styles.error}>{errors.symbol}</Text> : null}
              <Text style={styles.fieldLabel}>Description</Text>
              <TextInput value={draft.description} onChangeText={(value) => setDraft((current) => ({ ...current, description: value.slice(0, 500) }))} placeholder="Describe the project" placeholderTextColor="#758298" style={[styles.input, styles.textArea]} multiline />
              <Text style={styles.fieldLabel}>Total supply</Text>
              <TextInput value={draft.supply} onChangeText={(value) => setDraft((current) => ({ ...current, supply: value.replace(/[^\d.]/g, "") }))} placeholder="1000000000" placeholderTextColor="#758298" style={styles.input} keyboardType="decimal-pad" />
              {errors.supply ? <Text style={styles.error}>{errors.supply}</Text> : null}
              <Text style={styles.fieldLabel}>Token allocations</Text>
              {allocations.map((allocation, index) => (
                <View style={styles.allocationRow} key={allocation.name}><Text style={styles.allocationName}>{allocation.name}</Text><TextInput value={allocation.percentage} onChangeText={(value) => setAllocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, percentage: value.replace(/[^\d.]/g, "") } : item))} keyboardType="decimal-pad" style={styles.allocationInput} /><Text style={styles.percent}>%</Text></View>
              ))}
              <View style={styles.allocationTotal}><Text style={styles.allocationName}>Total</Text><Text style={allocationTotal === "100" ? styles.totalValid : styles.totalInvalid}>{allocationTotal}%</Text></View>
              {allocationError ? <Text style={styles.error}>{allocationError}</Text> : null}
            </View>

            <View style={styles.previewCard}>
              <View style={styles.previewIdentity}><View style={styles.previewLogo}><Text style={styles.previewLogoText}>{draft.symbol ? draft.symbol.slice(0, 3) : "EXA"}</Text></View><View><Text style={styles.previewName}>{draft.name || "Token Name"}</Text><Text style={styles.previewSymbol}>{draft.symbol || "SYMBOL"} · {draft.network}</Text></View></View>
              {sandboxPreview ? <View style={styles.previewSuccess}><Ionicons name="shield-checkmark" size={17} color="#75d69a" /><Text style={styles.previewSuccessText}>Local sandbox preview created. No on-chain action occurred.</Text></View> : null}
              <View style={styles.warning}><Ionicons name="lock-closed-outline" size={15} color={colors.auric300} /><Text style={styles.warningText}>Create Token is disabled until an authorized launch backend and audited protocol are connected.</Text></View>
              <Pressable style={styles.primary} onPress={() => void previewSandbox()} accessibilityRole="button"><Ionicons name="sparkles" size={16} color="#17120a" /><Text style={styles.primaryText}>Preview Sandbox</Text></Pressable>
              <Text style={styles.warningText}>{capabilities?.deployment_enabled ? "Deployment capability is configured." : "Mainnet deployment is signing blocked."}</Text>
            </View>
          </View>
        )}

        {tab === "Studio" && studioPanel === "distribution" && (
          <View>
            <View style={styles.sectionHeading}><View><Text style={styles.kicker}>GLOBAL DISTRIBUTION</Text><Text style={styles.sectionTitle}>External visibility</Text></View><Text style={styles.sectionStatus}>{distribution.loading ? "Checking…" : "Authoritative"}</Text></View>
            {distribution.error ? <Text style={styles.error}>{distribution.error}</Text> : null}
            {!distribution.projects.some((item) => item.token?.mint_address) ? <View style={styles.emptyState}><Ionicons name="link-outline" size={26} color={colors.auric300} /><Text style={styles.emptyTitle}>Verified mint required</Text><Text style={styles.emptyCopy}>Provider checks require a project token with a verified on-chain mint.</Text></View> : null}
            {distribution.providers.map((provider) => {
              const record = distribution.records.find((item) => item.provider?.code === provider.code);
              const canSync = ["CONFIGURED", "CONNECTION_VERIFIED"].includes(provider.integration_status);
              return <View key={provider.code} style={styles.providerCard}><View style={styles.providerCopy}><Text style={styles.providerCategory}>{provider.category}</Text><Text style={styles.providerName}>{provider.name}</Text><Text style={styles.providerStatus}>{provider.integration_status} · {record?.token_visibility_status || "NOT_CHECKED"}</Text></View><Pressable disabled={!canSync || distribution.loading} style={[styles.providerButton, (!canSync || distribution.loading) ? styles.providerButtonDisabled : null]} onPress={() => void syncDistribution(provider.code)}><Text style={styles.providerButtonText}>{canSync ? "Verify" : "Unavailable"}</Text></Pressable></View>;
            })}
          </View>
        )}

        {(tab === "Studio" && studioPanel === "overview" || tab === "Assets") && (
          <View style={styles.emptyState}><Ionicons name={tab === "Studio" ? "business-outline" : "cube-outline"} size={28} color={colors.auric300} /><Text style={styles.emptyTitle}>{tab === "Studio" ? "Creator Studio" : "ExaLaunch Assets"}</Text><Text style={styles.emptyCopy}>{tab === "Studio" ? "Project and creator management require an authoritative ExaLaunch backend." : "Created, acquired and locked token assets require verified wallet and launch services."}</Text></View>
        )}
      </ScrollView>

      <View style={[styles.bottomNav, { paddingBottom: Math.max(8, insets.bottom) }]}>
        {tabs.map((item) => (
          <Pressable key={item.label} style={styles.navItem} onPress={() => setTab(item.label)} accessibilityRole="button" accessibilityState={{ selected: tab === item.label }}>
            <Ionicons name={item.icon} size={19} color={tab === item.label ? colors.auric300 : colors.muted} />
            <Text style={[styles.navLabel, tab === item.label ? styles.navLabelActive : null]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:colors.bg},
  header:{height:64,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:14,borderBottomWidth:1,borderBottomColor:colors.border,backgroundColor:"#101827"},
  back:{width:38,height:38,alignItems:"center",justifyContent:"center",borderRadius:8,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card},
  headerTitle:{flex:1},kicker:{color:colors.auric300,fontFamily:fonts.spaceGrotesk600,fontSize:9,letterSpacing:1.2},title:{marginTop:3,color:colors.text,fontFamily:fonts.sora600,fontSize:15},
  iconButton:{width:38,height:38,alignItems:"center",justifyContent:"center",borderRadius:8,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card},
  content:{paddingHorizontal:14,paddingTop:14,gap:14},hero:{padding:16,borderRadius:10,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card},
  eyebrow:{color:colors.auric300,fontFamily:fonts.spaceGrotesk600,fontSize:9,letterSpacing:1.1},heroTitle:{marginTop:8,color:colors.text,fontFamily:fonts.sora600,fontSize:24},heroCopy:{marginTop:7,maxWidth:280,color:colors.muted,fontFamily:fonts.spaceGrotesk400,fontSize:12,lineHeight:18},
  heroOrb:{position:"absolute",right:16,top:16,width:58,height:58,alignItems:"center",justifyContent:"center",borderRadius:29,borderWidth:1,borderColor:"#5a5a48",backgroundColor:"#263b50"},heroActions:{flexDirection:"row",gap:8,marginTop:16},primary:{minHeight:42,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:7,borderRadius:7,paddingHorizontal:13,backgroundColor:colors.auric300},primaryText:{color:"#17120a",fontFamily:fonts.spaceGrotesk600,fontSize:11},secondary:{minHeight:42,flexDirection:"row",alignItems:"center",justifyContent:"center",borderRadius:7,borderWidth:1,borderColor:colors.border,paddingHorizontal:13,backgroundColor:colors.surface},secondaryText:{color:colors.text,fontFamily:fonts.spaceGrotesk600,fontSize:11},
  sectionHeading:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:4},sectionTitle:{color:colors.text,fontFamily:fonts.sora600,fontSize:17},sectionStatus:{color:colors.auric300,fontFamily:fonts.spaceGrotesk600,fontSize:9},
  modeGrid:{flexDirection:"row",flexWrap:"wrap",gap:8},modeCard:{width:"48%",minHeight:118,padding:12,borderRadius:8,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card},modeIcon:{width:34,height:34,alignItems:"center",justifyContent:"center",borderRadius:7,backgroundColor:"rgba(232,185,79,.10)"},modeTitle:{marginTop:10,color:colors.text,fontFamily:fonts.spaceGrotesk600,fontSize:11},modeNote:{marginTop:5,color:colors.muted,fontFamily:fonts.spaceGrotesk400,fontSize:9},
  statusCard:{flexDirection:"row",alignItems:"center",gap:10,minHeight:78,padding:12,borderRadius:8,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card},statusCopy:{flex:1},statusTitle:{color:colors.text,fontFamily:fonts.spaceGrotesk600,fontSize:11},statusBody:{marginTop:4,color:colors.muted,fontFamily:fonts.spaceGrotesk400,fontSize:9,lineHeight:14},
  toolGrid:{flexDirection:"row",flexWrap:"wrap",gap:8},toolCard:{width:"48%",height:82,alignItems:"center",justifyContent:"center",gap:8,borderRadius:8,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card},toolText:{color:colors.text,fontFamily:fonts.spaceGrotesk600,fontSize:10},
  emptyState:{minHeight:300,alignItems:"center",justifyContent:"center",gap:10,padding:24,borderRadius:8,borderWidth:1,borderColor:colors.border,borderStyle:"dashed",backgroundColor:colors.card},emptyTitle:{color:colors.text,fontFamily:fonts.sora600,fontSize:16},emptyCopy:{maxWidth:310,color:colors.muted,fontFamily:fonts.spaceGrotesk400,fontSize:10,lineHeight:16,textAlign:"center"},
  providerCard:{flexDirection:"row",alignItems:"center",gap:10,padding:12,borderRadius:8,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card},providerCopy:{flex:1},providerCategory:{color:colors.auric300,fontFamily:fonts.spaceGrotesk600,fontSize:8,letterSpacing:.8},providerName:{marginTop:5,color:colors.text,fontFamily:fonts.spaceGrotesk600,fontSize:11},providerStatus:{marginTop:4,color:colors.muted,fontFamily:fonts.spaceGrotesk400,fontSize:8},providerButton:{height:34,paddingHorizontal:11,alignItems:"center",justifyContent:"center",borderRadius:6,borderWidth:1,borderColor:colors.auric300},providerButtonDisabled:{opacity:.45},providerButtonText:{color:colors.auric300,fontFamily:fonts.spaceGrotesk600,fontSize:9},
  formCard:{gap:7,padding:14,borderRadius:8,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card},fieldLabel:{marginTop:4,color:colors.text,fontFamily:fonts.spaceGrotesk600,fontSize:10},select:{height:42,flexDirection:"row",alignItems:"center",justifyContent:"space-between",paddingHorizontal:11,borderRadius:6,borderWidth:1,borderColor:"#314157",backgroundColor:colors.bg},selectText:{color:colors.text,fontFamily:fonts.spaceGrotesk400,fontSize:10},input:{height:42,paddingHorizontal:11,borderRadius:6,borderWidth:1,borderColor:"#314157",color:colors.text,backgroundColor:colors.bg,fontFamily:fonts.spaceGrotesk400,fontSize:10},textArea:{height:82,paddingTop:10,textAlignVertical:"top"},error:{color:"#ef4444",fontFamily:fonts.spaceGrotesk400,fontSize:9},
  modeOptions:{flexDirection:"row",flexWrap:"wrap",gap:6},modeOption:{height:34,paddingHorizontal:9,alignItems:"center",justifyContent:"center",borderRadius:6,borderWidth:1,borderColor:"#314157",backgroundColor:colors.bg},modeOptionActive:{borderColor:colors.auric300,backgroundColor:"rgba(232,185,79,.08)"},modeOptionText:{color:colors.muted,fontFamily:fonts.spaceGrotesk600,fontSize:9},modeOptionTextActive:{color:colors.auric300,fontFamily:fonts.spaceGrotesk600,fontSize:9},
  allocationRow:{height:40,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:colors.border},allocationName:{flex:1,color:colors.muted,fontFamily:fonts.spaceGrotesk400,fontSize:10},allocationInput:{width:70,height:34,paddingHorizontal:8,borderRadius:5,borderWidth:1,borderColor:"#314157",color:colors.text,backgroundColor:colors.bg,fontFamily:fonts.spaceGrotesk400,fontSize:10},percent:{width:22,color:colors.muted,fontFamily:fonts.spaceGrotesk400,fontSize:10,textAlign:"right"},allocationTotal:{height:42,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},totalValid:{color:"#22c55e",fontFamily:fonts.spaceGrotesk600,fontSize:11},totalInvalid:{color:"#ef4444",fontFamily:fonts.spaceGrotesk600,fontSize:11},
  previewCard:{gap:10,padding:14,borderRadius:8,borderWidth:1,borderColor:colors.border,backgroundColor:colors.card},previewIdentity:{flexDirection:"row",alignItems:"center",gap:10,paddingBottom:12,borderBottomWidth:1,borderBottomColor:colors.border},previewLogo:{width:48,height:48,alignItems:"center",justifyContent:"center",borderRadius:24,backgroundColor:colors.auric300},previewLogoText:{color:"#17120a",fontFamily:fonts.sora600,fontSize:11},previewName:{color:colors.text,fontFamily:fonts.spaceGrotesk600,fontSize:12},previewSymbol:{marginTop:4,color:colors.muted,fontFamily:fonts.spaceGrotesk400,fontSize:9},previewSuccess:{flexDirection:"row",alignItems:"center",gap:8,padding:10,borderRadius:6,borderWidth:1,borderColor:"#3d5e4b",backgroundColor:"rgba(34,197,94,.06)"},previewSuccessText:{flex:1,color:"#75d69a",fontFamily:fonts.spaceGrotesk400,fontSize:9,lineHeight:14},warning:{flexDirection:"row",alignItems:"flex-start",gap:8,padding:10,borderRadius:6,borderWidth:1,borderColor:"#514936",backgroundColor:"rgba(232,185,79,.055)"},warningText:{flex:1,color:"#c7bd90",fontFamily:fonts.spaceGrotesk400,fontSize:9,lineHeight:14},saved:{padding:9,borderRadius:6,borderWidth:1,borderColor:"#3d5e4b",color:"#75d69a",fontFamily:fonts.spaceGrotesk400,fontSize:9},
  bottomNav:{position:"absolute",right:0,bottom:0,left:0,height:68,flexDirection:"row",borderTopWidth:1,borderTopColor:colors.border,backgroundColor:"#101827"},navItem:{flex:1,alignItems:"center",justifyContent:"center",gap:3},navLabel:{color:colors.muted,fontFamily:fonts.spaceGrotesk400,fontSize:8},navLabelActive:{color:colors.auric300,fontFamily:fonts.spaceGrotesk600},
});
