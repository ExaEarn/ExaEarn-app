import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnimatedPressable } from "../components/AnimatedPressable";
import { useAuth } from "../context/AuthContext";
import {
  fetchBlockTradeMerchantProfile,
  fetchInstitutionalApplications,
  fetchMerchantApplications,
  fetchMerchantGovernanceProfile,
  submitGovernedMerchantApplication,
  submitGovernedMerchantDraft,
  submitInstitutionalApplication,
  type MerchantApplicationStatus,
  type MerchantCategoryId,
} from "../services/merchantApplicationApi";
import { colors, fonts } from "../theme/colors";

type Props = {
  fontsReady: boolean;
  onBack: () => void;
  onOpenKyc: () => void;
  onOpenTradingGuidelines?: () => void;
};

type Draft = {
  category: MerchantCategoryId;
  legalCompanyName: string;
  tradingName: string;
  incorporationCountry: string;
  registrationNumber: string;
  businessType: string;
  website: string;
  contactPerson: string;
  businessEmail: string;
  expectedMonthlyVolume: string;
  teamSize: string;
  intendedProducts: string[];
  otcInterest: boolean;
  marketMakingInterest: boolean;
  fiatRequirements: string;
  displayName: string;
  experienceYears: string;
  monthlyVolume: string;
  agreementAccepted: boolean;
};

const initialDraft: Draft = {
  category: "p2p",
  legalCompanyName: "",
  tradingName: "",
  incorporationCountry: "",
  registrationNumber: "",
  businessType: "GENERAL",
  website: "",
  contactPerson: "",
  businessEmail: "",
  expectedMonthlyVolume: "",
  teamSize: "",
  intendedProducts: ["P2P"],
  otcInterest: false,
  marketMakingInterest: false,
  fiatRequirements: "",
  displayName: "",
  experienceYears: "",
  monthlyVolume: "",
  agreementAccepted: false,
};

const categories: Array<{
  id: MerchantCategoryId;
  title: string;
  detail: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { id: "p2p", title: "Standard P2P Merchant", detail: "Publish and manage P2P advertisements.", icon: "people-outline" },
  { id: "express", title: "Express Merchant", detail: "Eligible for automatically matched Express orders.", icon: "flash-outline" },
  { id: "block_trade", title: "Block Trade Merchant", detail: "Professional high-volume RFQ participation.", icon: "briefcase-outline" },
  { id: "institutional", title: "Institutional Merchant", detail: "Corporate KYB, institutional products and RFQ access.", icon: "business-outline" },
];

function draftKey(userId?: string | number) {
  return `exaearn.merchant.application.draft.v1.${encodeURIComponent(String(userId ?? "guest"))}`;
}

async function readDraft(key: string): Promise<Draft | null> {
  let stored: string | null = null;
  if (Platform.OS === "web") {
    stored = typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
  } else {
    stored = await SecureStore.getItemAsync(key);
  }
  if (!stored) return null;
  const parsed = JSON.parse(stored) as Partial<Draft>;
  return { ...initialDraft, ...parsed };
}

async function writeDraft(key: string, draft: Draft) {
  const serialized = JSON.stringify(draft);
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.localStorage.setItem(key, serialized);
    return;
  }
  await SecureStore.setItemAsync(key, serialized);
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboardType = "default",
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "numeric" | "decimal-pad" | "email-address";
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="rgba(245,240,255,0.34)"
        keyboardType={keyboardType}
        multiline={multiline}
        style={[styles.input, multiline ? styles.inputMultiline : null]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cosmic900 },
  shell: { flex: 1, width: "100%", maxWidth: 960, alignSelf: "center" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 10 },
  iconButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.04)" },
  headerCopy: { flex: 1 },
  eyebrow: { color: colors.auric300, fontSize: 9, textTransform: "uppercase", letterSpacing: 1.2, fontFamily: fonts.semibold },
  title: { color: colors.violetText, fontSize: 19, marginTop: 2, fontFamily: fonts.semibold },
  saveButton: { minWidth: 82, minHeight: 38, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1, borderColor: "rgba(244,207,126,0.24)", backgroundColor: "rgba(234,185,95,0.08)", paddingHorizontal: 9 },
  saveText: { color: colors.auric300, fontSize: 10, fontFamily: fonts.semibold },
  progressTrack: { height: 3, marginHorizontal: 14, overflow: "hidden", borderRadius: 3, backgroundColor: "rgba(255,255,255,0.08)" },
  progressFill: { height: "100%", borderRadius: 3, backgroundColor: colors.auric300 },
  stepMeta: { height: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14 },
  stepText: { color: colors.muted, fontSize: 10, fontFamily: fonts.medium },
  stepTitle: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  scroll: { flex: 1 },
  content: { width: "100%", maxWidth: 760, alignSelf: "center", gap: 10, paddingHorizontal: 14, paddingBottom: 18 },
  contentWide: { paddingHorizontal: 24 },
  hero: { gap: 8, alignItems: "flex-start", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "rgba(244,207,126,0.18)", backgroundColor: "rgba(234,185,95,0.06)" },
  heroIcon: { width: 46, height: 46, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: "rgba(234,185,95,0.12)" },
  heroTitle: { color: colors.violetText, fontSize: 20, fontFamily: fonts.semibold },
  heroText: { color: colors.muted, fontSize: 12, lineHeight: 18, fontFamily: fonts.body },
  sectionTitle: { color: colors.violetText, fontSize: 15, marginTop: 4, marginBottom: 2, fontFamily: fonts.semibold },
  category: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: 11, padding: 12, borderRadius: 13, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.035)" },
  categorySelected: { borderColor: "rgba(244,207,126,0.48)", backgroundColor: "rgba(234,185,95,0.09)" },
  categoryIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.05)" },
  categoryCopy: { flex: 1, gap: 3 },
  categoryTitle: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold },
  muted: { color: colors.muted, fontSize: 11, lineHeight: 16, fontFamily: fonts.body },
  field: { gap: 7 },
  fieldLabel: { color: colors.muted, fontSize: 10, fontFamily: fonts.medium },
  input: { minHeight: 44, color: colors.violetText, fontSize: 13, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.11)", backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 12, fontFamily: fonts.body },
  inputMultiline: { minHeight: 86, paddingTop: 12, textAlignVertical: "top" },
  readonlyNotice: { flexDirection: "row", alignItems: "center", gap: 8, padding: 11, borderRadius: 11, borderWidth: 1, borderColor: "rgba(104,211,163,0.16)", backgroundColor: "rgba(104,211,163,0.05)" },
  optionRow: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.03)" },
  optionSelected: { borderColor: "rgba(244,207,126,0.38)", backgroundColor: "rgba(234,185,95,0.07)" },
  optionText: { color: colors.violetText, fontSize: 12, fontFamily: fonts.medium },
  emptyCard: { gap: 7, padding: 13, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.03)" },
  cardTitle: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold },
  requirement: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: 10, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.03)" },
  requirementCopy: { flex: 1, gap: 3 },
  requirementAction: { borderRadius: 9, borderWidth: 1, borderColor: "rgba(244,207,126,0.28)", paddingHorizontal: 10, paddingVertical: 7 },
  requirementActionText: { color: colors.auric300, fontSize: 10, fontFamily: fonts.semibold },
  uploadButton: { minHeight: 70, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(244,207,126,0.32)", backgroundColor: "rgba(234,185,95,0.05)" },
  reviewCard: { gap: 5, padding: 14, borderRadius: 13, borderWidth: 1, borderColor: "rgba(244,207,126,0.18)", backgroundColor: "rgba(234,185,95,0.05)" },
  agreementRow: { flexDirection: "row", alignItems: "flex-start", gap: 9, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.03)" },
  agreementText: { flex: 1, color: colors.muted, fontSize: 11, lineHeight: 17, fontFamily: fonts.body },
  noticeDanger: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 14, marginBottom: 7, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: "rgba(245,164,164,0.18)", backgroundColor: "rgba(245,164,164,0.06)" },
  noticeDangerText: { flex: 1, color: "#f5a4a4", fontSize: 10, lineHeight: 15, fontFamily: fonts.medium },
  noticeSuccess: { flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 14, marginBottom: 7, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: "rgba(121,214,165,0.18)", backgroundColor: "rgba(121,214,165,0.06)" },
  noticeSuccessText: { flex: 1, color: "#79d6a5", fontSize: 10, lineHeight: 15, fontFamily: fonts.medium },
  footer: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingTop: 8, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", backgroundColor: colors.cosmic900 },
  footerSpacer: { flex: 1 },
  primaryButton: { minWidth: 130, minHeight: 44, flex: 1, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: colors.auric300 },
  primaryButtonText: { color: "#171018", fontSize: 12, fontFamily: fonts.semibold },
  secondaryButton: { minWidth: 90, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 14 },
  secondaryButtonText: { color: colors.violetText, fontSize: 12, fontFamily: fonts.semibold },
});

export default function MerchantApplicationScreen({ fontsReady, onBack, onOpenKyc, onOpenTradingGuidelines }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { request, user, sessionValidationState } = useAuth();
  const key = draftKey(user?.id);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [institutionalApplications, setInstitutionalApplications] = useState<MerchantApplicationStatus[]>([]);
  const [blockProfile, setBlockProfile] = useState<Record<string, unknown> | null>(null);
  const [document, setDocument] = useState<DocumentPicker.DocumentPickerAsset | null>(null);

  const steps = useMemo(() => [
    "Category",
    "Information",
    "Experience",
    "Trading",
    "Payments",
    "Requirements",
    "Documents",
    "Review",
  ], []);
  const isInstitutional = draft.category === "institutional";
  const compact = width < 720;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      try {
        setDraft(await readDraft(key) ?? initialDraft);
      } catch {
        setDraft(initialDraft);
      }
      if (sessionValidationState === "verified") {
        const results = await Promise.allSettled([
          fetchInstitutionalApplications(request),
          fetchBlockTradeMerchantProfile(request),
          fetchMerchantApplications(request),
          fetchMerchantGovernanceProfile(request),
        ]);
        if (results[0].status === "fulfilled") setInstitutionalApplications(results[0].value);
        if (results[1].status === "fulfilled") setBlockProfile(results[1].value);
        if (results[2].status === "fulfilled") setInstitutionalApplications(results[2].value);
        if (results[3].status === "fulfilled") setBlockProfile(results[3].value);
      }
    } finally {
      setLoading(false);
    }
  }, [key, request, sessionValidationState]);

  useEffect(() => { void load(); }, [load]);

  const saveDraft = useCallback(async () => {
    setSaving(true);
    setError("");
    try {
      await writeDraft(key, draft);
      setNotice("Application draft saved on this device.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "The draft could not be saved.");
    } finally {
      setSaving(false);
    }
  }, [draft, key]);

  const category = categories.find((item) => item.id === draft.category) ?? categories[0];
  const activeInstitutional = institutionalApplications.find((item) =>
    !["CLOSED", "RESTRICTED"].includes(item.state)
  );
  const blockStatus = typeof blockProfile?.status === "string"
    ? blockProfile.status
    : "NOT_APPLIED";

  const requirements = [
    {
      label: "Email verification",
      state: user?.email_verified_at ? "Completed" : "Required",
      action: null,
    },
    {
      label: "Identity verification",
      state: user?.kyc_verified_at ? "Completed" : "Action required",
      action: onOpenKyc,
    },
    {
      label: "Account standing",
      state: ["ACTIVE", "FULLY_ACTIVE"].includes(String(user?.account_status ?? "").toUpperCase()) ? "Completed" : "Under review",
      action: null,
    },
    {
      label: "Corporate KYB",
      state: isInstitutional
        ? activeInstitutional?.kybStatus ?? "Required"
        : "Not required for this category",
      action: null,
    },
  ];

  const pickDocument = async () => {
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        copyToCacheDirectory: true,
      });
      if (!result.canceled && result.assets[0]) setDocument(result.assets[0]);
    } catch (pickerError) {
      setError(pickerError instanceof Error ? pickerError.message : "The document could not be selected.");
    }
  };

  const submit = async () => {
    setError("");
    setNotice("");
    if (!draft.agreementAccepted) {
      setError("Accept the application declaration before submission.");
      return;
    }
    if (activeInstitutional) {
      setError("An active merchant application already exists for this category.");
      return;
    }
    setSubmitting(true);
    try {
      const category = draft.category === "block_trade"
        ? "BLOCK_TRADE"
        : draft.category === "institutional"
          ? "INSTITUTIONAL"
          : draft.category === "express"
            ? "EXPRESS"
            : "P2P";
      const idempotencyKey = `merchant-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      let status: MerchantApplicationStatus;
      try {
        const application = await submitGovernedMerchantApplication(request, {
          category,
          application_type: isInstitutional ? "CORPORATE" : "INDIVIDUAL",
          display_name: draft.displayName || draft.legalCompanyName || undefined,
          legal_company_name: draft.legalCompanyName || undefined,
          incorporation_country: draft.incorporationCountry || undefined,
          business_email: draft.businessEmail || undefined,
          registration_number: draft.registrationNumber || undefined,
          business_type: draft.businessType || undefined,
          website: draft.website || undefined,
          trading_preferences: draft.intendedProducts,
          payment_methods: [],
          financial_requirements: draft.fiatRequirements ? [draft.fiatRequirements] : [],
        }, idempotencyKey);
        if (!application.applicationUuid) throw new Error("The merchant application response did not include an application identifier.");
        status = await submitGovernedMerchantDraft(request, application.applicationUuid, `${idempotencyKey}-submit`);
      } catch (governanceError) {
        if (!isInstitutional) throw governanceError;
        status = await submitInstitutionalApplication(request, {
          legal_company_name: draft.legalCompanyName,
          trading_name: draft.tradingName || null,
          incorporation_country: draft.incorporationCountry,
          registration_number: draft.registrationNumber || null,
          business_type: draft.businessType,
          website: draft.website || null,
          contact_person: draft.contactPerson,
          business_email: draft.businessEmail,
          expected_monthly_spot_volume: draft.expectedMonthlyVolume ? Number(draft.expectedMonthlyVolume) : null,
          team_size: draft.teamSize ? Number(draft.teamSize) : null,
          intended_products: draft.intendedProducts,
          market_making_interest: draft.marketMakingInterest,
          otc_interest: draft.otcInterest,
          fiat_requirements: draft.fiatRequirements ? [draft.fiatRequirements] : [],
        });
      }
      setInstitutionalApplications((current) => [status, ...current]);
      setNotice(`Application submitted for review: ${status.state.replaceAll("_", " ")}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The application could not be submitted.");
    } finally {
      setSubmitting(false);
    }
  };

  const next = () => setStep((current) => Math.min(steps.length - 1, current + 1));
  const previous = () => setStep((current) => Math.max(0, current - 1));

  const progress = ((step + 1) / steps.length) * 100;

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={[styles.shell, { paddingTop: Math.max(insets.top, 10) }]}>
        <View style={styles.header}>
          <AnimatedPressable onPress={onBack} style={styles.iconButton} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={19} color={colors.violetText} />
          </AnimatedPressable>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Merchant onboarding</Text>
            <Text style={[styles.title, fontsReady && { fontFamily: fonts.display }]}>Merchant Application</Text>
          </View>
          {onOpenTradingGuidelines ? (
            <AnimatedPressable onPress={onOpenTradingGuidelines} style={styles.iconButton} accessibilityLabel="Open trading guidelines">
              <Ionicons name="document-text-outline" size={18} color={colors.auric300} />
            </AnimatedPressable>
          ) : null}
          <AnimatedPressable onPress={() => void saveDraft()} disabled={saving} style={styles.saveButton}>
            {saving ? <ActivityIndicator size="small" color={colors.auric300} /> : <Text style={styles.saveText}>Save draft</Text>}
          </AnimatedPressable>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progress}%` }]} />
        </View>
        <View style={styles.stepMeta}>
          <Text style={styles.stepText}>Step {step + 1} of {steps.length}</Text>
          <Text style={styles.stepTitle}>{steps[step]}</Text>
        </View>

        {error ? (
          <View style={styles.noticeDanger}><Ionicons name="alert-circle-outline" size={17} color="#f5a4a4" /><Text style={styles.noticeDangerText}>{error}</Text></View>
        ) : null}
        {notice ? (
          <View style={styles.noticeSuccess}><Ionicons name="checkmark-circle-outline" size={17} color="#79d6a5" /><Text style={styles.noticeSuccessText}>{notice}</Text></View>
        ) : null}

        {loading ? (
          <View style={styles.loading}><ActivityIndicator color={colors.auric300} /><Text style={styles.muted}>Loading application status</Text></View>
        ) : (
          <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, compact ? null : styles.contentWide]} showsVerticalScrollIndicator={false}>
            {step === 0 ? (
              <>
                <View style={styles.hero}>
                  <View style={styles.heroIcon}><Ionicons name="business-outline" size={28} color={colors.auric300} /></View>
                  <Text style={styles.heroTitle}>Become an ExaEarn Merchant</Text>
                  <Text style={styles.heroText}>Build your digital asset trading presence within ExaEarn's professional merchant ecosystem.</Text>
                </View>
                <Text style={styles.sectionTitle}>Choose a category</Text>
                {categories.map((item) => {
                  const selected = draft.category === item.id;
                  return (
                    <AnimatedPressable key={item.id} onPress={() => setDraft((current) => ({ ...current, category: item.id }))} style={[styles.category, selected ? styles.categorySelected : null]}>
                      <View style={styles.categoryIcon}><Ionicons name={item.icon} size={20} color={selected ? colors.auric300 : colors.muted} /></View>
                      <View style={styles.categoryCopy}>
                        <Text style={styles.categoryTitle}>{item.title}</Text>
                        <Text style={styles.muted}>{item.detail}</Text>
                      </View>
                      <Ionicons name={selected ? "radio-button-on" : "radio-button-off"} size={20} color={selected ? colors.auric300 : colors.muted} />
                    </AnimatedPressable>
                  );
                })}
              </>
            ) : null}

            {step === 1 ? (
              isInstitutional ? (
                <>
                  <Text style={styles.sectionTitle}>Business information</Text>
                  <Field label="Registered company name" value={draft.legalCompanyName} onChange={(value) => setDraft((current) => ({ ...current, legalCompanyName: value }))} placeholder="Legal company name" />
                  <Field label="Trading name" value={draft.tradingName} onChange={(value) => setDraft((current) => ({ ...current, tradingName: value }))} placeholder="Optional trading name" />
                  <Field label="Country of incorporation" value={draft.incorporationCountry} onChange={(value) => setDraft((current) => ({ ...current, incorporationCountry: value.toUpperCase() }))} placeholder="Country or country code" />
                  <Field label="Registration number" value={draft.registrationNumber} onChange={(value) => setDraft((current) => ({ ...current, registrationNumber: value }))} placeholder="Official registration number" />
                  <Field label="Business type" value={draft.businessType} onChange={(value) => setDraft((current) => ({ ...current, businessType: value.toUpperCase() }))} placeholder="GENERAL" />
                  <Field label="Business website" value={draft.website} onChange={(value) => setDraft((current) => ({ ...current, website: value }))} placeholder="https://example.com" />
                  <Field label="Authorized representative" value={draft.contactPerson} onChange={(value) => setDraft((current) => ({ ...current, contactPerson: value }))} placeholder="Full legal name" />
                  <Field label="Business email" value={draft.businessEmail} onChange={(value) => setDraft((current) => ({ ...current, businessEmail: value }))} placeholder="institution@example.com" keyboardType="email-address" />
                </>
              ) : (
                <>
                  <Text style={styles.sectionTitle}>Personal information</Text>
                  <Field label="Legal full name" value={String(user?.name ?? "")} onChange={() => undefined} placeholder="Verified name" />
                  <Field label="Preferred merchant display name" value={draft.displayName} onChange={(value) => setDraft((current) => ({ ...current, displayName: value }))} placeholder="Public merchant name" />
                  <Field label="Country of residence" value={String(user?.country_code ?? user?.country ?? "")} onChange={() => undefined} placeholder="Verified country" />
                  <View style={styles.readonlyNotice}><Ionicons name="shield-checkmark-outline" size={17} color={colors.statusSuccess} /><Text style={styles.muted}>Verified identity fields are not repeated or edited here.</Text></View>
                </>
              )
            ) : null}

            {step === 2 ? (
              <>
                <Text style={styles.sectionTitle}>Trading experience</Text>
                <Field label="Years of cryptocurrency trading experience" value={draft.experienceYears} onChange={(value) => setDraft((current) => ({ ...current, experienceYears: value }))} placeholder="0" keyboardType="numeric" />
                <Field label={`Estimated monthly ${isInstitutional ? "institutional " : ""}volume`} value={draft.monthlyVolume} onChange={(value) => setDraft((current) => ({ ...current, monthlyVolume: value }))} placeholder="Platform currency" />
                <Field label="Trading activity" value={draft.fiatRequirements} onChange={(value) => setDraft((current) => ({ ...current, fiatRequirements: value }))} placeholder="Describe relevant P2P or settlement experience" multiline />
              </>
            ) : null}

            {step === 3 ? (
              <>
                <Text style={styles.sectionTitle}>Trading preferences</Text>
                {["P2P", "Express", "Block Trade", "OTC"].map((product) => {
                  const selected = draft.intendedProducts.includes(product);
                  return (
                    <AnimatedPressable key={product} onPress={() => setDraft((current) => ({ ...current, intendedProducts: selected ? current.intendedProducts.filter((item) => item !== product) : [...current.intendedProducts, product] }))} style={[styles.optionRow, selected ? styles.optionSelected : null]}>
                      <Text style={styles.optionText}>{product}</Text>
                      <Ionicons name={selected ? "checkmark-circle" : "ellipse-outline"} size={20} color={selected ? colors.auric300 : colors.muted} />
                    </AnimatedPressable>
                  );
                })}
              </>
            ) : null}

            {step === 4 ? (
              <>
                <Text style={styles.sectionTitle}>Payment methods</Text>
                <View style={styles.emptyCard}><Ionicons name="card-outline" size={24} color={colors.auric300} /><Text style={styles.cardTitle}>Verified payment methods</Text><Text style={styles.muted}>Use the existing P2P payment-method workflow. Saving a method here does not add or verify an account.</Text></View>
              </>
            ) : null}

            {step === 5 ? (
              <>
                <Text style={styles.sectionTitle}>Eligibility and financial requirements</Text>
                {requirements.map((requirement) => (
                  <View key={requirement.label} style={styles.requirement}>
                    <View style={styles.requirementCopy}><Text style={styles.cardTitle}>{requirement.label}</Text><Text style={styles.muted}>{requirement.state}</Text></View>
                    {requirement.action ? <AnimatedPressable onPress={requirement.action} style={styles.requirementAction}><Text style={styles.requirementActionText}>Review</Text></AnimatedPressable> : null}
                  </View>
                ))}
                {isInstitutional ? (
                  <>
                    <Field label="Expected monthly spot volume" value={draft.expectedMonthlyVolume} onChange={(value) => setDraft((current) => ({ ...current, expectedMonthlyVolume: value }))} placeholder="0" keyboardType="decimal-pad" />
                    <Field label="Team size" value={draft.teamSize} onChange={(value) => setDraft((current) => ({ ...current, teamSize: value }))} placeholder="1" keyboardType="numeric" />
                  </>
                ) : null}
                <View style={styles.emptyCard}><Ionicons name="lock-closed-outline" size={21} color={colors.statusWarning} /><Text style={styles.muted}>Financial thresholds, security deposits and collateral are supplied and enforced only by ExaEarn's backend.</Text></View>
              </>
            ) : null}

            {step === 6 ? (
              <>
                <Text style={styles.sectionTitle}>Supporting documents</Text>
                <AnimatedPressable onPress={() => void pickDocument()} style={styles.uploadButton}>
                  <Ionicons name="cloud-upload-outline" size={22} color={colors.auric300} />
                  <View style={styles.categoryCopy}><Text style={styles.cardTitle}>{document ? document.name : "Select a supporting document"}</Text><Text style={styles.muted}>{document ? `${document.mimeType ?? "Document"} · not uploaded` : "PDF or image; server verification is required"}</Text></View>
                </AnimatedPressable>
                <View style={styles.emptyCard}><Ionicons name="document-lock-outline" size={21} color={colors.statusWarning} /><Text style={styles.muted}>No document endpoint is connected for P2P/Express/Block merchant applications. Do not submit sensitive documents through this screen.</Text></View>
              </>
            ) : null}

            {step === 7 ? (
              <>
                <Text style={styles.sectionTitle}>Review and submission</Text>
                <View style={styles.reviewCard}>
                  <Text style={styles.cardTitle}>{category.title}</Text>
                  <Text style={styles.muted}>{isInstitutional ? draft.legalCompanyName || "Company name not provided" : draft.displayName || "Individual merchant profile"}</Text>
                  <Text style={styles.muted}>Draft only until an application is accepted by the backend.</Text>
                </View>
                {blockStatus !== "NOT_APPLIED" ? <View style={styles.emptyCard}><Text style={styles.cardTitle}>Block Trade profile</Text><Text style={styles.muted}>Status: {blockStatus}</Text></View> : null}
                {activeInstitutional ? <View style={styles.emptyCard}><Text style={styles.cardTitle}>Existing institutional application</Text><Text style={styles.muted}>{activeInstitutional.state.replaceAll("_", " ")}</Text></View> : null}
                <AnimatedPressable onPress={() => setDraft((current) => ({ ...current, agreementAccepted: !current.agreementAccepted }))} style={styles.agreementRow}>
                  <Ionicons name={draft.agreementAccepted ? "checkbox" : "square-outline"} size={22} color={draft.agreementAccepted ? colors.auric300 : colors.muted} />
                  <Text style={styles.agreementText}>I confirm that the submitted information is accurate and I accept ExaEarn's merchant and compliance review requirements.</Text>
                </AnimatedPressable>
              </>
            ) : null}
          </ScrollView>
        )}

        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 8) }]}>
          {step > 0 ? (
            <AnimatedPressable onPress={previous} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Back</Text></AnimatedPressable>
          ) : <View style={styles.footerSpacer} />}
          {step < steps.length - 1 ? (
            <AnimatedPressable onPress={next} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Continue</Text></AnimatedPressable>
          ) : (
            <AnimatedPressable onPress={() => void submit()} disabled={submitting} style={styles.primaryButton}>
              {submitting ? <ActivityIndicator size="small" color="#171018" /> : <Text style={styles.primaryButtonText}>Submit application</Text>}
            </AnimatedPressable>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
