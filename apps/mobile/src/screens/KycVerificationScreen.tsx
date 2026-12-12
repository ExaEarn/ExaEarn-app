import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as DocumentPicker from "expo-document-picker";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type ImageFile = {
  uri: string;
  name: string;
  mimeType?: string | null;
  size?: number | null;
};

type KycStatus = {
  status: "pending" | "flagged" | "approved" | "rejected";
  level: number;
  submittedAt: string;
};

type PersonalInfo = {
  fullName: string;
  dateOfBirth: string;
  nationality: string;
  address: string;
};

type IdType = "National ID" | "Passport" | "Driver's License";
type SelectField = "nationality" | "document" | null;

const STEPS = ["Personal Info", "ID Upload", "Selfie", "Review"];
const ID_TYPES: IdType[] = ["National ID", "Passport", "Driver's License"];
const NATIONALITIES = ["Nigeria", "United States", "United Kingdom", "Canada", "Ghana", "South Africa", "Kenya"];
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_DOCUMENT_TYPES = ["image/jpeg", "image/png", "image/webp"];

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function statusFromPayload(payload: Record<string, unknown>): KycStatus | null {
  const data = record(payload.data);
  const status = data.status;
  if (status !== "pending" && status !== "flagged" && status !== "approved" && status !== "rejected") return null;
  return {
    status,
    level: typeof data.level === "number" ? data.level : 0,
    submittedAt: typeof data.submitted_at === "string" ? data.submitted_at : "",
  };
}

function maskName(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).map((part) => `${part[0]}${"*".repeat(Math.max(0, part.length - 1))}`).join(" ");
}

function maskAddress(address: string) {
  if (address.length <= 6) return `${address[0] ?? ""}****`;
  return `${address.slice(0, 4)}****${address.slice(-2)}`;
}

function mimeTypeFor(file: ImageFile) {
  if (file.mimeType) return file.mimeType;
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  return "";
}

export default function KycVerificationScreen({
  fontsReady,
  onBack,
}: {
  fontsReady: boolean;
  onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { request } = useAuth();
  const cameraRef = useRef<CameraView | null>(null);
  const submittingLock = useRef(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [step, setStep] = useState(1);
  const [personalInfo, setPersonalInfo] = useState<PersonalInfo>({
    fullName: "",
    dateOfBirth: "",
    nationality: "Nigeria",
    address: "",
  });
  const [idType, setIdType] = useState<IdType>("National ID");
  const [frontFile, setFrontFile] = useState<ImageFile | null>(null);
  const [backFile, setBackFile] = useState<ImageFile | null>(null);
  const [selfie, setSelfie] = useState<ImageFile | null>(null);
  const [confirmAccurate, setConfirmAccurate] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [selector, setSelector] = useState<SelectField>(null);
  const [status, setStatus] = useState<KycStatus | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setErrorMessage("");
    try {
      const payload = await request<Record<string, unknown>>("/api/kyc/status", { method: "GET" });
      setStatus(statusFromPayload(payload));
      setStatusLoaded(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Verification status could not be loaded.");
      setStatusLoaded(false);
    } finally {
      setStatusLoading(false);
    }
  }, [request]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const needsBackSide = idType !== "Passport";
  const updatePersonalInfo = (field: keyof PersonalInfo, value: string) => {
    setPersonalInfo((current) => ({ ...current, [field]: value }));
  };

  const chooseDocument = async (side: "front" | "back") => {
    setErrorMessage("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ALLOWED_DOCUMENT_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      const selected: ImageFile = {
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
        size: asset.size,
      };
      if (!ALLOWED_DOCUMENT_TYPES.includes(mimeTypeFor(selected))) {
        setErrorMessage("Only JPG, PNG or WEBP images are allowed.");
        return;
      }
      if (typeof selected.size === "number" && selected.size > MAX_FILE_BYTES) {
        setErrorMessage("File exceeds the 5 MB limit.");
        return;
      }
      if (side === "front") setFrontFile(selected);
      else setBackFile(selected);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The image picker could not be opened.");
    }
  };

  const startCamera = async () => {
    setErrorMessage("");
    try {
      const permission = cameraPermission?.granted ? cameraPermission : await requestCameraPermission();
      if (!permission.granted) {
        setErrorMessage("Camera access is required to capture your verification selfie.");
        return;
      }
      setCameraOpen(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Camera access could not be requested.");
    }
  };

  const captureSelfie = async () => {
    setErrorMessage("");
    try {
      const picture = await cameraRef.current?.takePictureAsync({ quality: 0.9 });
      if (!picture?.uri) {
        setErrorMessage("The selfie could not be captured. Please try again.");
        return;
      }
      setSelfie({ uri: picture.uri, name: "selfie.jpg", mimeType: "image/jpeg" });
      setCameraOpen(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "The selfie could not be captured.");
    }
  };

  const validateStep = () => {
    if (step === 1) {
      if (!personalInfo.fullName.trim()) return "Full Name is required.";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(personalInfo.dateOfBirth)) return "Date of Birth format should be YYYY-MM-DD.";
      const parsedDate = new Date(`${personalInfo.dateOfBirth}T00:00:00Z`);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== personalInfo.dateOfBirth) {
        return "Enter a valid Date of Birth.";
      }
      if (!personalInfo.address.trim()) return "Residential Address is required.";
    }
    if (step === 2) {
      if (!frontFile) return "Front document upload is required.";
      if (needsBackSide && !backFile) return "Back document upload is required for this ID type.";
    }
    if (step === 3 && !selfie) return "Selfie verification is required.";
    return "";
  };

  const continueStep = () => {
    const validationError = validateStep();
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }
    setErrorMessage("");
    setStep((current) => Math.min(4, current + 1));
  };

  const readFileBlob = async (file: ImageFile) => {
    const response = await fetch(file.uri);
    if (!response.ok) throw new Error("A selected image could not be read.");
    const blob = await response.blob();
    if (blob.size > MAX_FILE_BYTES) throw new Error("File exceeds the 5 MB limit.");
    return blob;
  };

  const submit = async () => {
    setErrorMessage("");
    if (!confirmAccurate) {
      setErrorMessage("Please confirm your information is accurate before submitting.");
      return;
    }
    if (!frontFile || !selfie || (needsBackSide && !backFile) || submittingLock.current) return;

    submittingLock.current = true;
    setSubmitting(true);
    try {
      const formData = new FormData();
      const [frontBlob, selfieBlob, backBlob] = await Promise.all([
        readFileBlob(frontFile),
        readFileBlob(selfie),
        needsBackSide && backFile ? readFileBlob(backFile) : Promise.resolve(null),
      ]);
      formData.append("document", frontBlob, frontFile.name);
      formData.append("selfie", selfieBlob, selfie.name);
      if (backBlob && backFile) formData.append("document_back", backBlob, backFile.name);
      formData.append("document_type", idType);
      formData.append("level", "1");
      formData.append("full_name", personalInfo.fullName.trim());
      formData.append("date_of_birth", personalInfo.dateOfBirth);
      formData.append("nationality", personalInfo.nationality);
      formData.append("residential_address", personalInfo.address.trim());

      const payload = await request<Record<string, unknown>>("/api/kyc/upload", {
        method: "POST",
        body: formData,
        timeoutMs: 60000,
      });
      const submittedStatus = statusFromPayload(payload);
      if (!submittedStatus) throw new Error("The server did not return a verification status.");
      setStatus(submittedStatus);
      setStatusLoaded(true);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "KYC submission failed. Please try again.");
    } finally {
      submittingLock.current = false;
      setSubmitting(false);
    }
  };

  const resubmit = () => {
    setStatus(null);
    setStep(2);
    setConfirmAccurate(false);
    setErrorMessage("");
  };

  const statusLabel = status?.status === "approved"
    ? "Approved"
    : status?.status === "rejected"
      ? "Rejected"
      : "Pending Review";
  const statusColor = status?.status === "approved"
    ? colors.statusSuccess
    : status?.status === "rejected"
      ? colors.statusError
      : colors.statusWarning;

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={[styles.content, { paddingTop: Math.max(insets.top, 12) + 8, paddingBottom: Math.max(insets.bottom, 24) + 20 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to profile">
            <Ionicons name="chevron-back" size={19} color={colors.violetText} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Account Verification</Text>
            <Text style={[styles.title, fontsReady && { fontFamily: fonts.display }]}>KYC Verification</Text>
            <Text style={styles.subtitle}>Verify your identity to unlock full features</Text>
          </View>
          {!status ? <Text style={styles.stepCount}>Step {step} of 4</Text> : null}
        </View>

        {!status && statusLoaded ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${(step / STEPS.length) * 100}%` }]} />
          </View>
        ) : null}

        <Panel>
          <Text style={styles.sectionTitle}>Verification Levels</Text>
          <View style={styles.levelList}>
            <LevelCard level="Level 0 - Basic" requirements="Email & Phone Verified" access="Limited withdrawals" active={!status || status.level === 0} />
            <LevelCard level="Level 1 - Identity Verified" requirements="Government ID required" access="Increased withdrawal limit" active={status?.level === 1} />
            <LevelCard level="Level 2 - Advanced Verification" requirements="Proof of Address" access="Higher limits & P2P access" active={status?.level === 2} />
          </View>
        </Panel>

        {statusLoading ? (
          <Panel style={styles.centered}>
            <ActivityIndicator size="small" color={colors.auric300} />
            <Text style={styles.bodyText}>Checking verification status…</Text>
          </Panel>
        ) : !statusLoaded ? (
          <Panel>
            <Text style={styles.statusError}>{errorMessage || "Verification status is unavailable. Try again before submitting documents."}</Text>
            <ActionButton label="Retry" onPress={() => void loadStatus()} />
          </Panel>
        ) : status ? (
          <Panel>
            <Text style={styles.sectionTitle}>Verification Status</Text>
            <View style={[styles.statusBox, { borderColor: `${statusColor}55`, backgroundColor: `${statusColor}12` }]}>
              <View style={styles.statusHeading}>
                <Ionicons
                  name={status.status === "approved" ? "checkmark-circle-outline" : status.status === "rejected" ? "close-circle-outline" : "time-outline"}
                  size={21}
                  color={statusColor}
                />
                <Text style={[styles.statusLabel, { color: statusColor }]}>{statusLabel}</Text>
              </View>
              <Text style={styles.bodyText}>
                {status.status === "approved"
                  ? `Your Level ${status.level} identity verification is approved.`
                  : status.status === "rejected"
                    ? "Your verification was not approved. Review your documents and submit them again."
                    : "Your documents have been received and are awaiting review."}
              </Text>
              {status.submittedAt ? (
                <Text style={styles.statusDate}>Submitted {new Date(status.submittedAt).toLocaleString()}</Text>
              ) : null}
            </View>
            <View style={styles.buttonRow}>
              {status.status === "rejected" ? (
                <ActionButton label="Re-submit Documents" onPress={resubmit} />
              ) : (
                <ActionButton label="Refresh Status" secondary onPress={() => void loadStatus()} />
              )}
            </View>
          </Panel>
        ) : (
          <Panel>
            <View style={styles.stepList}>
              {STEPS.map((label, index) => (
                <View key={label} style={[styles.stepPill, index + 1 === step ? styles.stepPillActive : null]}>
                  <Text style={[styles.stepPillText, index + 1 === step ? styles.stepPillTextActive : null]}>{label}</Text>
                </View>
              ))}
            </View>

            {step === 1 ? (
              <View style={styles.fieldList}>
                <InputField label="Full Name" value={personalInfo.fullName} onChangeText={(value) => updatePersonalInfo("fullName", value)} autoCapitalize="words" />
                <InputField label="Date of Birth" value={personalInfo.dateOfBirth} onChangeText={(value) => updatePersonalInfo("dateOfBirth", value)} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" />
                <SelectButton label="Nationality" value={personalInfo.nationality} onPress={() => setSelector("nationality")} />
                <InputField label="Residential Address" value={personalInfo.address} onChangeText={(value) => updatePersonalInfo("address", value)} autoCapitalize="words" />
              </View>
            ) : null}

            {step === 2 ? (
              <View style={styles.fieldList}>
                <SelectButton label="ID Type" value={idType} onPress={() => setSelector("document")} />
                <UploadButton label="Front Upload" file={frontFile} onPress={() => void chooseDocument("front")} onRemove={() => setFrontFile(null)} />
                {needsBackSide ? <UploadButton label="Back Upload" file={backFile} onPress={() => void chooseDocument("back")} onRemove={() => setBackFile(null)} /> : null}
                <Text style={styles.helperText}>Accepted formats: JPG, PNG or WEBP up to 5 MB. Ensure the document is clear and all edges are visible.</Text>
              </View>
            ) : null}

            {step === 3 ? (
              <View style={styles.fieldList}>
                <Text style={styles.bodyText}>Ensure your face is clearly visible and centered in the guide.</Text>
                {cameraOpen ? (
                  <View style={styles.cameraPanel}>
                    <CameraView ref={cameraRef} style={styles.cameraPreview} facing="front" />
                    <View pointerEvents="none" style={styles.faceGuide} />
                    <View style={styles.cameraActions}>
                      <ActionButton label="Capture Selfie" onPress={() => void captureSelfie()} />
                      <ActionButton label="Cancel" secondary onPress={() => setCameraOpen(false)} />
                    </View>
                  </View>
                ) : selfie ? (
                  <View style={styles.imagePreviewCard}>
                    <Image source={{ uri: selfie.uri }} style={styles.selfiePreview} />
                    <View style={styles.fileRow}>
                      <Text style={styles.fileName}>{selfie.name}</Text>
                      <Pressable onPress={() => setSelfie(null)} accessibilityRole="button" accessibilityLabel="Remove selfie">
                        <Text style={styles.removeText}>Remove</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Pressable onPress={() => void startCamera()} style={styles.primaryButton} accessibilityRole="button">
                    <Ionicons name="camera-outline" size={18} color={colors.cosmic950} />
                    <Text style={styles.primaryButtonText}>Start Camera</Text>
                  </Pressable>
                )}
              </View>
            ) : null}

            {step === 4 ? (
              <View style={styles.fieldList}>
                <View style={styles.reviewGrid}>
                  <ReviewCard label="Full Name" value={maskName(personalInfo.fullName)} />
                  <ReviewCard label="Date of Birth" value={personalInfo.dateOfBirth} />
                  <ReviewCard label="Nationality" value={personalInfo.nationality} />
                  <ReviewCard label="Address" value={maskAddress(personalInfo.address)} />
                  <ReviewCard label="ID Type" value={idType} />
                  <ReviewCard label="Selfie" value={selfie?.name ?? "Uploaded"} />
                </View>
                <Pressable
                  onPress={() => setConfirmAccurate((current) => !current)}
                  style={styles.confirmRow}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: confirmAccurate }}
                >
                  <View style={[styles.checkbox, confirmAccurate ? styles.checkboxActive : null]}>
                    {confirmAccurate ? <Ionicons name="checkmark" size={14} color={colors.cosmic950} /> : null}
                  </View>
                  <Text style={styles.bodyText}>I confirm this information is accurate.</Text>
                </Pressable>
              </View>
            ) : null}

            {errorMessage ? <Text style={styles.errorText}>{errorMessage}</Text> : null}

            <View style={styles.buttonRow}>
              <ActionButton
                label="Previous"
                secondary
                disabled={step === 1 || submitting}
                onPress={() => {
                  setErrorMessage("");
                  setStep((current) => Math.max(1, current - 1));
                }}
              />
              {step < 4 ? (
                <ActionButton label="Continue" onPress={continueStep} />
              ) : (
                <ActionButton label={submitting ? "Submitting…" : "Submit KYC"} disabled={submitting} onPress={() => void submit()} />
              )}
            </View>
          </Panel>
        )}

        <View style={styles.notice}>
          <Ionicons name="shield-checkmark-outline" size={17} color={colors.auric300} />
          <Text style={styles.noticeText}>ExaEarn will never ask for your password or transaction passcode.</Text>
        </View>
      </ScrollView>

      <Modal visible={selector !== null} transparent animationType="slide" onRequestClose={() => setSelector(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSelector(null)}>
          <Pressable style={[styles.selectorSheet, { paddingBottom: Math.max(insets.bottom, 20) }]} onPress={() => undefined}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sectionTitle}>{selector === "document" ? "Select ID Type" : "Select Nationality"}</Text>
            {(selector === "document" ? ID_TYPES : NATIONALITIES).map((option) => (
              <Pressable
                key={option}
                onPress={() => {
                  if (selector === "document") {
                    setIdType(option as IdType);
                    setBackFile(null);
                  } else {
                    updatePersonalInfo("nationality", option);
                  }
                  setSelector(null);
                }}
                style={styles.selectorOption}
                accessibilityRole="button"
              >
                <Text style={styles.selectorOptionText}>{option}</Text>
                {(selector === "document" ? idType === option : personalInfo.nationality === option)
                  ? <Ionicons name="checkmark" size={18} color={colors.auric300} />
                  : null}
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

function LevelCard({ level, requirements, access, active }: { level: string; requirements: string; access: string; active: boolean }) {
  return (
    <View style={[styles.levelCard, active ? styles.levelCardActive : null]}>
      <Text style={styles.levelTitle}>{level}</Text>
      <Text style={styles.helperText}>{requirements}</Text>
      <Text style={styles.levelAccess}>{access}</Text>
    </View>
  );
}

function InputField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize = "none",
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "numbers-and-punctuation";
  autoCapitalize?: "none" | "words";
}) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="rgba(245,240,255,0.38)"
        keyboardType={keyboardType ?? "default"}
        autoCapitalize={autoCapitalize}
        style={styles.input}
        accessibilityLabel={label}
      />
    </View>
  );
}

function SelectButton({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable onPress={onPress} style={styles.selectButton} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}>
        <Text style={styles.inputText}>{value}</Text>
        <Ionicons name="chevron-down" size={17} color={colors.muted} />
      </Pressable>
    </View>
  );
}

function UploadButton({ label, file, onPress, onRemove }: { label: string; file: ImageFile | null; onPress: () => void; onRemove: () => void }) {
  return (
    <View style={styles.inputGroup}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable onPress={onPress} style={styles.uploadButton} accessibilityRole="button" accessibilityLabel={file ? `Replace ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}>
        {file ? (
          <Image source={{ uri: file.uri }} style={styles.documentPreview} />
        ) : (
          <Ionicons name="cloud-upload-outline" size={22} color={colors.auric300} />
        )}
        <View style={styles.uploadCopy}>
          <Text style={styles.uploadTitle}>{file ? file.name : "Upload image"}</Text>
          <Text style={styles.helperText}>{file ? "Tap to replace" : "JPG, PNG or WEBP"}</Text>
        </View>
        {file ? (
          <Pressable onPress={onRemove} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${label.toLowerCase()}`}>
            <Ionicons name="close-circle" size={20} color={colors.danger} />
          </Pressable>
        ) : null}
      </Pressable>
    </View>
  );
}

function ReviewCard({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.reviewCard}>
      <Text style={styles.reviewLabel}>{label}</Text>
      <Text style={styles.reviewValue} numberOfLines={2}>{value || "-"}</Text>
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.actionButton, secondary ? styles.secondaryButton : styles.primaryButton, disabled ? styles.disabledButton : null]}
      accessibilityRole="button"
    >
      <Text style={secondary ? styles.secondaryButtonText : styles.primaryButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cosmic950 },
  content: { paddingHorizontal: 16, gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 11 },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.05)" },
  headerCopy: { flex: 1 },
  eyebrow: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase" },
  title: { marginTop: 2, color: colors.violetText, fontSize: 20, fontWeight: "700" },
  subtitle: { marginTop: 3, color: colors.muted, fontFamily: fonts.body, fontSize: 11 },
  stepCount: { color: colors.auric300, fontFamily: fonts.medium, fontSize: 11 },
  progressTrack: { height: 7, overflow: "hidden", borderRadius: 8, backgroundColor: "rgba(255,255,255,0.1)" },
  progressFill: { height: "100%", borderRadius: 8, backgroundColor: colors.auric500 },
  panel: { padding: 14, borderRadius: 19, borderWidth: 1, borderColor: "rgba(255,255,255,0.11)", backgroundColor: "#11101b", gap: 13 },
  sectionTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 15 },
  levelList: { gap: 8 },
  levelCard: { padding: 11, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  levelCardActive: { borderColor: "rgba(244,207,126,0.5)", backgroundColor: "rgba(234,185,95,0.1)" },
  levelTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 12 },
  levelAccess: { marginTop: 3, color: "rgba(245,240,255,0.48)", fontFamily: fonts.body, fontSize: 10 },
  helperText: { color: "rgba(245,240,255,0.53)", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  centered: { alignItems: "center", paddingVertical: 24 },
  bodyText: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  stepList: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  stepPill: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 20, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  stepPillActive: { borderColor: "rgba(244,207,126,0.55)", backgroundColor: "rgba(234,185,95,0.12)" },
  stepPillText: { color: "rgba(245,240,255,0.55)", fontFamily: fonts.medium, fontSize: 10 },
  stepPillTextActive: { color: colors.auric300 },
  fieldList: { gap: 13 },
  inputGroup: { gap: 6 },
  fieldLabel: { color: "rgba(245,240,255,0.76)", fontFamily: fonts.medium, fontSize: 11 },
  input: { minHeight: 45, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.04)", color: colors.violetText, fontFamily: fonts.body, fontSize: 13 },
  selectButton: { minHeight: 45, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.04)" },
  inputText: { color: colors.violetText, fontFamily: fonts.body, fontSize: 13 },
  uploadButton: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 13, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.2)", backgroundColor: "rgba(255,255,255,0.035)" },
  uploadCopy: { flex: 1 },
  uploadTitle: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 12 },
  documentPreview: { width: 52, height: 52, borderRadius: 9, backgroundColor: colors.cosmic800 },
  cameraPanel: { overflow: "hidden", borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#050508" },
  cameraPreview: { height: 300, width: "100%" },
  faceGuide: { position: "absolute", top: 44, left: "50%", width: 142, height: 195, marginLeft: -71, borderRadius: 100, borderWidth: 2, borderColor: colors.auric300 },
  cameraActions: { flexDirection: "row", justifyContent: "center", gap: 8, padding: 10 },
  imagePreviewCard: { padding: 10, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  selfiePreview: { width: "100%", height: 230, borderRadius: 10, backgroundColor: colors.cosmic800 },
  fileRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingTop: 9 },
  fileName: { flex: 1, color: colors.muted, fontFamily: fonts.body, fontSize: 10 },
  removeText: { color: colors.danger, fontFamily: fonts.medium, fontSize: 11 },
  reviewGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  reviewCard: { width: "48%", minHeight: 66, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  reviewLabel: { color: "rgba(245,240,255,0.5)", fontFamily: fonts.medium, fontSize: 9, letterSpacing: 0.6, textTransform: "uppercase" },
  reviewValue: { marginTop: 5, color: colors.violetText, fontFamily: fonts.body, fontSize: 11 },
  confirmRow: { flexDirection: "row", alignItems: "center", gap: 9, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  checkbox: { width: 20, height: 20, alignItems: "center", justifyContent: "center", borderRadius: 5, borderWidth: 1, borderColor: "rgba(255,255,255,0.35)" },
  checkboxActive: { borderColor: colors.auric300, backgroundColor: colors.auric300 },
  errorText: { color: "#FDA4AF", fontFamily: fonts.body, fontSize: 12 },
  statusBox: { padding: 13, borderRadius: 14, borderWidth: 1, gap: 8 },
  statusHeading: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusLabel: { fontFamily: fonts.semibold, fontSize: 13 },
  statusDate: { color: "rgba(245,240,255,0.5)", fontFamily: fonts.body, fontSize: 10 },
  statusError: { color: "#FDA4AF", fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  buttonRow: { flexDirection: "row", justifyContent: "space-between", gap: 9 },
  actionButton: { minHeight: 42, minWidth: 110, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, borderRadius: 12 },
  primaryButton: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: colors.auric400 },
  primaryButtonText: { color: colors.cosmic950, fontFamily: fonts.semibold, fontSize: 12 },
  secondaryButton: { borderWidth: 1, borderColor: "rgba(255,255,255,0.13)", backgroundColor: "rgba(255,255,255,0.04)" },
  secondaryButtonText: { color: colors.violetText, fontFamily: fonts.medium, fontSize: 12 },
  disabledButton: { opacity: 0.48 },
  notice: { flexDirection: "row", alignItems: "center", gap: 9, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: "rgba(244,207,126,0.28)", backgroundColor: "rgba(234,185,95,0.07)" },
  noticeText: { flex: 1, color: colors.muted, fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: colors.modalOverlay },
  selectorSheet: { paddingHorizontal: 18, paddingTop: 12, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "#151326" },
  sheetHandle: { width: 40, height: 4, alignSelf: "center", marginBottom: 14, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.25)" },
  selectorOption: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.1)" },
  selectorOptionText: { color: colors.violetText, fontFamily: fonts.body, fontSize: 13 },
});
