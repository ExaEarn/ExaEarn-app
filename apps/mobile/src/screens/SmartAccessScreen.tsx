import { Ionicons } from "@expo/vector-icons";
import * as LocalAuthentication from "expo-local-authentication";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts } from "../theme/colors";
import { smartAccessPasscodeIndicators, SMART_ACCESS_PASSCODE_LENGTH, visibleSmartAccessMethods, type SmartAccessMethod } from "../services/smartAccessModel";
import { readOfflineAuthorization, readRememberedSmartAccessIdentity } from "../services/smartAccessNativeCredential";
import { useAuth } from "../context/AuthContext";
import type { ConnectivityState } from "../services/connectivityModel";
import type { SessionValidationState } from "../context/AuthContext";

type AccessFlow = "create-passcode" | "confirm-passcode" | "change-passcode" | "forgot-passcode" | "passkey-enrollment" | "biometric-enrollment" | "device-credential" | "authentication-error" | "security-lockout";

type Props = {
  connectionState: ConnectivityState;
  hasStoredSession: boolean;
  sessionValidationState: SessionValidationState;
  fontsReady: boolean;
  onAccountPassword: () => void;
  onCreateAccount: () => void;
};

const METHOD_COPY: Record<SmartAccessMethod, { title: string; detail: string; icon: keyof typeof Ionicons.glyphMap }> = {
  passkey: { title: "Passkey", detail: "Not connected to account sign-in", icon: "key-outline" },
  biometric: { title: "Biometrics", detail: "Use only after account enrollment", icon: "finger-print-outline" },
  "device-pin": { title: "Device PIN", detail: "Your device credential is never collected", icon: "phone-portrait-outline" },
  password: { title: "Account password", detail: "Continue with your ExaEarn password", icon: "lock-closed-outline" },
};

function connectionPresentation(state: ConnectivityState) {
  switch (state) {
    case "ONLINE": return { label: "Online", color: colors.statusSuccess, icon: "wifi" as const };
    case "OFFLINE": return { label: "Offline", color: colors.statusWarning, icon: "cloud-offline-outline" as const };
    case "LIMITED_CONNECTION": return { label: "Limited connection", color: colors.statusWarning, icon: "alert-circle-outline" as const };
    case "INITIALIZING": return { label: "Checking connection", color: colors.statusConnectivity, icon: "sync-outline" as const };
    default: return { label: "Reconnecting", color: colors.statusConnectivity, icon: "sync-outline" as const };
  }
}

export default function SmartAccessScreen({ connectionState, hasStoredSession, sessionValidationState, fontsReady, onAccountPassword, onCreateAccount }: Props) {
  const insets = useSafeAreaInsets();
  const { smartAccessPasscodeLogin, authLoading } = useAuth();
  const { width } = useWindowDimensions();
  const presentation = connectionPresentation(connectionState);
  const [passcode, setPasscode] = useState("");
  const [message, setMessage] = useState("");
  const [biometricTypes, setBiometricTypes] = useState<LocalAuthentication.AuthenticationType[]>([]);
  const [biometricsEnrolled, setBiometricsEnrolled] = useState(false);
  const [capabilityChecked, setCapabilityChecked] = useState(false);
  const [rememberedIdentity, setRememberedIdentity] = useState<{ email: string; accountId: string } | null>(null);
  const [offlineAuthorization, setOfflineAuthorization] = useState<{ payload: Record<string, unknown>; capabilities: unknown[] } | null>(null);
  const [flow, setFlow] = useState<AccessFlow | null>(null);
  const maxWidth = Math.min(width - 36, 420);
  const offline = connectionState === "OFFLINE";
  const networkRestricted = connectionState !== "ONLINE";

  useEffect(() => {
    let active = true;
    void Promise.all([
      LocalAuthentication.supportedAuthenticationTypesAsync(),
      LocalAuthentication.isEnrolledAsync(),
    ]).then(([types, enrolled]) => {
      if (!active) return;
      setBiometricTypes(types);
      setBiometricsEnrolled(enrolled);
      setCapabilityChecked(true);
    }).catch(() => { if (active) setCapabilityChecked(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void readRememberedSmartAccessIdentity().then((identity) => {
      if (active) setRememberedIdentity(identity);
      if (identity) {
        void readOfflineAuthorization(identity.accountId).then((authorization) => {
          if (active) setOfflineAuthorization(authorization);
        });
      }
    }).catch(() => {
      if (active) setRememberedIdentity(null);
    });
    return () => { active = false; };
  }, []);

  const biometricLabel = Platform.OS === "ios" && biometricTypes.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
    ? "Face ID"
    : biometricTypes.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
      ? "Fingerprint"
      : "Biometrics";

  const appendDigit = (digit: string) => {
    setMessage("");
    setFlow(null);
    if (passcode.length >= SMART_ACCESS_PASSCODE_LENGTH || authLoading) return;
    const nextPasscode = `${passcode}${digit}`;
    setPasscode(nextPasscode);
    if (nextPasscode.length === SMART_ACCESS_PASSCODE_LENGTH) {
      if (!rememberedIdentity) {
        setPasscode("");
        setFlow("authentication-error");
        return;
      }
      void smartAccessPasscodeLogin({
        email: rememberedIdentity.email,
        passcode: nextPasscode,
      }).then((result) => {
        if (!result.success) setPasscode("");
      });
    }
  };

  const chooseMethod = (method: SmartAccessMethod) => {
    setMessage("");
    if (method === "password") {
      onAccountPassword();
      return;
    }
    if (method === "biometric" && !capabilityChecked) {
      setMessage("Checking device authentication support…");
      return;
    }
    if (method === "biometric" && (!biometricsEnrolled || biometricTypes.length === 0)) {
      setFlow("biometric-enrollment");
      return;
    }
    setFlow(method === "biometric" ? "biometric-enrollment" : method === "passkey" ? "passkey-enrollment" : "device-credential");
  };

  const methods = visibleSmartAccessMethods(networkRestricted);

  return (
    <View style={[styles.page, { paddingTop: Math.max(insets.top, 18), paddingBottom: Math.max(insets.bottom, 14) }]}>
      <ScrollView contentContainerStyle={[styles.content, { width: maxWidth }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.topBar}>
          <View style={styles.brand} accessibilityLabel="ExaEarn">
            <View style={styles.brandIcon}><Ionicons name="shield-checkmark" size={17} color={colors.statusSuccess} /></View>
            <Text style={styles.brandName}>exaearn</Text>
          </View>
          <View style={[styles.connectionPill, { borderColor: `${presentation.color}55` }]} accessibilityRole="text" accessibilityLabel={`Connection status: ${presentation.label}`}>
            {["RECONNECTING", "INITIALIZING"].includes(connectionState) ? <ActivityIndicator size="small" color={presentation.color} /> : <Ionicons name={presentation.icon} size={13} color={presentation.color} />}
            <Text style={[styles.connectionText, { color: presentation.color }]}>{presentation.label}</Text>
          </View>
        </View>

        {flow ? <SmartAccessFlowPanel key={flow} flow={flow} offline={networkRestricted} onBack={() => setFlow(null)} onAccountPassword={onAccountPassword} onSelectFlow={setFlow} /> : (
          <>
            <View style={styles.heroIcon}><Ionicons name="shield-checkmark" size={28} color={colors.statusSuccess} /></View>
            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.subtitle}>Enter your ExaEarn Passcode</Text>
            <View style={styles.dots} accessibilityLabel={`${passcode.length} of 7 passcode digits entered`}>
              {smartAccessPasscodeIndicators(passcode.length).map((filled, index) => <View key={index} style={[styles.dot, filled ? styles.dotFilled : null]} />)}
            </View>

            <View style={styles.keypad} accessibilityLabel="Numeric passcode keypad">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
                <Pressable key={digit} onPress={() => appendDigit(digit)} style={styles.key} accessibilityRole="button" accessibilityLabel={`Digit ${digit}`}>
                  <Text style={styles.keyText}>{digit}</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => chooseMethod("biometric")} style={styles.key} accessibilityRole="button" accessibilityLabel={`Use ${biometricLabel}`}>
                <Ionicons name="finger-print-outline" size={23} color={colors.statusSuccess} />
              </Pressable>
              <Pressable onPress={() => appendDigit("0")} style={styles.key} accessibilityRole="button" accessibilityLabel="Digit zero"><Text style={styles.keyText}>0</Text></Pressable>
              <Pressable onPress={() => { setPasscode((current) => current.slice(0, -1)); setMessage(""); }} style={styles.key} accessibilityRole="button" accessibilityLabel="Delete last passcode digit">
                <Ionicons name="backspace-outline" size={22} color="#c7d0dc" />
              </Pressable>
            </View>

            {message ? <Text style={styles.message} accessibilityRole="alert">{message}</Text> : null}
            <Pressable onPress={() => { setPasscode(""); setMessage(""); setFlow("forgot-passcode"); }} style={styles.forgotAction} accessibilityRole="button">
              <Text style={styles.forgotText}>Forgot Passcode?</Text>
            </Pressable>

            <View style={styles.divider}><View style={styles.dividerLine} /><Text style={styles.dividerLabel}>OTHER WAYS TO UNLOCK</Text><View style={styles.dividerLine} /></View>
            <View style={styles.methodGrid}>
              {methods.map((method) => {
                const copy = METHOD_COPY[method];
                const title = method === "biometric" ? biometricLabel : copy.title;
                const detail = method === "biometric" && !biometricsEnrolled ? "Not enrolled for ExaEarn" : copy.detail;
                return (
                  <Pressable key={method} onPress={() => chooseMethod(method)} style={styles.methodCard} accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`}>
                    <View style={styles.methodIcon}><Ionicons name={copy.icon} size={18} color={colors.statusSuccess} /></View>
                    <View style={styles.methodCopy}><Text style={styles.methodTitle}>{title}</Text><Text style={styles.methodDetail} numberOfLines={2}>{detail}</Text></View>
                    <Ionicons name="chevron-forward" size={15} color="#788597" />
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.infoCard, offline ? styles.offlineCard : null]}>
              <View style={[styles.infoIcon, offline ? styles.offlineIcon : null]}><Ionicons name={offline ? "bluetooth" : "lock-closed-outline"} size={17} color={offline ? colors.auric400 : colors.statusSuccess} /></View>
              <View style={styles.infoCopy}>
                <Text style={styles.infoTitle}>{offline ? "ExaPay" : connectionState === "LIMITED_CONNECTION" ? "Service temporarily unavailable" : "Seamless Access"}</Text>
                <Text style={styles.infoText}>
                  {offline
                    ? hasStoredSession
                      ? offlineAuthorization
                        ? "A signed, expiring offline application authorization is available. Account access remains restricted to offline application and SIMUSDT simulation only."
                        : "A saved session was found, but no valid signed offline application authorization is available. ExaPay remains SIMUSDT simulation only."
                      : offlineAuthorization
                        ? "A signed offline application authorization is available. This does not create or restore an online account session."
                        : "Offline account access requires a previously enrolled and verified local authenticator."
                    : connectionState === "LIMITED_CONNECTION"
                      ? "Your device has a network route, but ExaEarn services are unavailable. Existing sessions are kept locally and revalidated before online actions resume."
                      : connectionState === "RECONNECTING" || connectionState === "INITIALIZING"
                        ? "ExaEarn is checking the server. Connectivity alone never signs you in or authorizes a payment."
                        : sessionValidationState === "revalidating"
                          ? "Verifying your saved account and device with ExaEarn before restoring online access."
                          : "Your entire financial ecosystem, securely within reach."}
                </Text>
              </View>
            </View>

            <Pressable onPress={onCreateAccount} style={styles.createAccount} accessibilityRole="button">
              <Text style={styles.createAccountText}>New to ExaEarn? <Text style={styles.actionText}>Create an account</Text></Text>
            </Pressable>
            <Pressable onPress={() => setFlow("create-passcode")} style={styles.manageAccess} accessibilityRole="button">
              <Text style={styles.manageAccessText}>Set up or manage Smart Access</Text>
            </Pressable>
          </>
        )}
        <Text style={styles.footer}>Secured by ExaEarn Smart Access</Text>
        {!fontsReady ? <Text style={styles.fontHint}>Loading ExaEarn fonts…</Text> : null}
      </ScrollView>
    </View>
  );
}

const FLOW_COPY: Record<AccessFlow, { title: string; description: string; icon: keyof typeof Ionicons.glyphMap }> = {
  "create-passcode": { title: "Create Passcode", description: "Choose a 7-digit ExaEarn Passcode. Enrollment requires a verified account and server-side protection; this preview will not save digits.", icon: "key-outline" },
  "confirm-passcode": { title: "Confirm Passcode", description: "Confirm the 7-digit passcode during the verified enrollment flow. Nothing is stored in this UI preview.", icon: "checkmark-circle-outline" },
  "change-passcode": { title: "Change Passcode", description: "Changing a passcode requires account reauthentication and server-backed throttling. No credential will be modified here.", icon: "create-outline" },
  "forgot-passcode": { title: "Forgot Passcode?", description: "Recover Smart Access only after verifying your ExaEarn account. A local reset cannot authorize a session.", icon: "help-circle-outline" },
  "passkey-enrollment": { title: "Set up a Passkey", description: "Passkey enrollment is unavailable until an account-bound server challenge and credential verification endpoint are integrated.", icon: "key-outline" },
  "biometric-enrollment": { title: "Biometric Access", description: "Device biometrics may unlock an enrolled local session. They do not sign in to ExaEarn or authorize payments in this build.", icon: "finger-print-outline" },
  "device-credential": { title: "Device Credential", description: "ExaEarn never asks you to type your device PIN. Native credential prompts require a verified, enrolled account session.", icon: "phone-portrait-outline" },
  "authentication-error": { title: "Passcode sign-in unavailable", description: "This account has no enrolled ExaEarn Passcode in the current build. No session was created; use account password sign-in.", icon: "alert-circle-outline" },
  "security-lockout": { title: "Security lockout", description: "A real lockout message must come from the authentication backend. This screen does not create or simulate one.", icon: "shield-outline" },
};

function SmartAccessFlowPanel({ flow, offline, onBack, onAccountPassword, onSelectFlow }: {
  flow: AccessFlow;
  offline: boolean;
  onBack: () => void;
  onAccountPassword: () => void;
  onSelectFlow: (flow: AccessFlow) => void;
}) {
  const copy = FLOW_COPY[flow];
  const [digits, setDigits] = useState("");
  const [notice, setNotice] = useState("");
  const collectsPasscode = flow === "create-passcode" || flow === "confirm-passcode" || flow === "change-passcode";

  const pressDigit = (digit: string) => {
    setNotice("");
    if (digits.length >= SMART_ACCESS_PASSCODE_LENGTH - 1) {
      setDigits("");
      setNotice("Passcode enrollment is not connected to a secure backend. No passcode was saved or changed.");
      return;
    }
    setDigits((current) => `${current}${digit}`);
  };

  return (
    <View style={styles.flowPanel}>
      <View style={styles.heroIcon}><Ionicons name={copy.icon} size={25} color={colors.statusSuccess} /></View>
      <Text style={styles.title}>{copy.title}</Text>
      <Text style={styles.subtitle}>{copy.description}</Text>
      {collectsPasscode ? (
        <>
          <View style={styles.dots} accessibilityLabel={`${digits.length} of 7 passcode digits entered`}>
            {smartAccessPasscodeIndicators(digits.length).map((filled, index) => <View key={index} style={[styles.dot, filled ? styles.dotFilled : null]} />)}
          </View>
          <View style={styles.flowKeypad}>
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"].map((key, index) => (
              <Pressable key={`${key}-${index}`} onPress={() => key === "back" ? setDigits((current) => current.slice(0, -1)) : key ? pressDigit(key) : undefined} style={styles.flowKey} accessibilityRole="button" accessibilityLabel={key === "back" ? "Delete last passcode digit" : key ? `Digit ${key}` : "Empty keypad space"} disabled={!key}>
                {key === "back" ? <Ionicons name="backspace-outline" size={20} color="#c7d0dc" /> : <Text style={styles.keyText}>{key}</Text>}
              </Pressable>
            ))}
          </View>
          {notice ? <Text style={styles.message} accessibilityRole="alert">{notice}</Text> : null}
          <View style={styles.flowLinks}>
            <Pressable onPress={() => onSelectFlow("confirm-passcode")}><Text style={styles.manageAccessText}>Confirm flow</Text></Pressable>
            <Pressable onPress={() => onSelectFlow("change-passcode")}><Text style={styles.manageAccessText}>Change flow</Text></Pressable>
            <Pressable onPress={() => onSelectFlow("forgot-passcode")}><Text style={styles.manageAccessText}>Forgot</Text></Pressable>
          </View>
        </>
      ) : (
        <>
          <View style={styles.flowNotice}><Ionicons name="information-circle-outline" size={17} color={colors.statusConnectivity} /><Text style={styles.flowNoticeText}>No authentication was performed and no credential was enrolled.</Text></View>
          {(flow === "forgot-passcode" || flow === "authentication-error") && !offline ? <Pressable onPress={onAccountPassword} style={styles.primaryButton} accessibilityRole="button"><Text style={styles.primaryButtonText}>Continue with account password</Text></Pressable> : null}
          {(flow === "forgot-passcode" || flow === "authentication-error") && offline ? <Text style={styles.flowHint}>Account password verification needs a network connection. No offline account authentication is configured.</Text> : null}
          {flow === "biometric-enrollment" ? <Text style={styles.flowHint}>Use the native biometric enrollment control in Security settings after backend account binding is available.</Text> : null}
          {flow === "passkey-enrollment" ? <Text style={styles.flowHint}>Required later: challenge issuance, origin/RP binding, attestation policy, revocation and recovery.</Text> : null}
          {flow === "authentication-error" ? <Pressable onPress={() => onSelectFlow("security-lockout")} style={styles.textAction}><Text style={styles.manageAccessText}>View lockout requirements</Text></Pressable> : null}
          {flow === "security-lockout" && !offline ? <Pressable onPress={onAccountPassword} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Use account password</Text></Pressable> : null}
        </>
      )}
      <Pressable onPress={onBack} style={styles.textAction} accessibilityRole="button"><Text style={styles.actionText}>Back to Smart Access</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: "center", backgroundColor: "#0D1322" },
  content: { flexGrow: 1, alignSelf: "center", justifyContent: "center", paddingHorizontal: 4, paddingBottom: 18 },
  topBar: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 20 },
  brand: { flexDirection: "row", alignItems: "center", gap: 7 },
  brandIcon: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(82,183,136,0.12)" },
  brandName: { color: "#f3f6fa", fontFamily: fonts.display, fontSize: 15, letterSpacing: 0.2 },
  connectionPill: { minHeight: 28, flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.025)", paddingHorizontal: 9 },
  connectionText: { fontFamily: fonts.medium, fontSize: 10 },
  heroIcon: { width: 60, height: 60, alignSelf: "center", alignItems: "center", justifyContent: "center", borderRadius: 30, borderWidth: 1, borderColor: "rgba(82,183,136,0.28)", backgroundColor: "rgba(82,183,136,0.09)", marginBottom: 12 },
  title: { color: "#f5f7fa", fontFamily: fonts.display, fontSize: 25, lineHeight: 32, textAlign: "center" },
  subtitle: { color: "#a8b2c1", fontFamily: fonts.body, fontSize: 13, lineHeight: 19, textAlign: "center", marginTop: 4, marginBottom: 17 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 12, marginBottom: 18 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 1, borderColor: "#506071", backgroundColor: "transparent" },
  dotFilled: { borderColor: colors.statusSuccess, backgroundColor: colors.statusSuccess },
  keypad: { width: 264, alignSelf: "center", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 24, rowGap: 4 },
  key: { width: 72, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  keyText: { color: "#f5f7fa", fontFamily: fonts.medium, fontSize: 22 },
  message: { color: "#e7bc70", fontFamily: fonts.body, fontSize: 11, lineHeight: 16, textAlign: "center", marginTop: 5, paddingHorizontal: 12 },
  forgotAction: { alignSelf: "center", minHeight: 40, justifyContent: "center", marginTop: 1, paddingHorizontal: 14 },
  forgotText: { color: colors.statusSuccess, fontFamily: fonts.semibold, fontSize: 12 },
  divider: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 5, marginBottom: 12 },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(199,208,220,0.14)" },
  dividerLabel: { color: "#7f8b9b", fontFamily: fonts.semibold, fontSize: 9, letterSpacing: 1.25 },
  methodGrid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  methodCard: { width: "48.5%", minHeight: 57, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "rgba(199,208,220,0.1)", borderRadius: 14, backgroundColor: "#191f2d", paddingHorizontal: 9, paddingVertical: 8 },
  methodIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(82,183,136,0.08)" },
  methodCopy: { flex: 1 },
  methodTitle: { color: "#edf1f5", fontFamily: fonts.semibold, fontSize: 10 },
  methodDetail: { color: "#8591a1", fontFamily: fonts.body, fontSize: 8, lineHeight: 11, marginTop: 2 },
  infoCard: { minHeight: 70, flexDirection: "row", alignItems: "center", gap: 11, borderRadius: 16, borderWidth: 1, borderColor: "rgba(82,183,136,0.18)", backgroundColor: "rgba(31,65,59,0.28)", padding: 12, marginTop: 15 },
  offlineCard: { borderColor: "rgba(232,184,102,0.22)", backgroundColor: "rgba(23,55,46,0.48)" },
  infoIcon: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(82,183,136,0.1)" },
  offlineIcon: { backgroundColor: "rgba(232,184,102,0.1)" },
  infoCopy: { flex: 1 },
  infoTitle: { color: "#f0f4f7", fontFamily: fonts.semibold, fontSize: 11 },
  infoText: { color: "#a4b0bf", fontFamily: fonts.body, fontSize: 9, lineHeight: 13, marginTop: 3 },
  createAccount: { minHeight: 42, alignItems: "center", justifyContent: "center", marginTop: 5 },
  createAccountText: { color: "#98a4b3", fontFamily: fonts.body, fontSize: 10 },
  actionText: { color: colors.statusSuccess, fontFamily: fonts.semibold },
  footer: { color: "#778393", fontFamily: fonts.medium, fontSize: 9, letterSpacing: 0.3, textAlign: "center", marginTop: 8 },
  fontHint: { color: "#6e7a8b", fontFamily: fonts.body, fontSize: 9, textAlign: "center", marginTop: 5 },
  recoveryPanel: { paddingTop: 25, paddingBottom: 35 },
  flowPanel: { paddingTop: 8, paddingBottom: 16 },
  flowKeypad: { width: 264, alignSelf: "center", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: 24, rowGap: 2 },
  flowKey: { width: 72, height: 40, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  flowLinks: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20, marginTop: 11 },
  flowNotice: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 12, backgroundColor: "rgba(101,169,238,0.08)", paddingHorizontal: 10, marginTop: 5 },
  flowNoticeText: { flex: 1, color: "#b7c2d0", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  flowHint: { color: "#8794a4", fontFamily: fonts.body, fontSize: 10, lineHeight: 15, textAlign: "center", marginTop: 10 },
  manageAccess: { minHeight: 34, alignItems: "center", justifyContent: "center" },
  manageAccessText: { color: colors.statusSuccess, fontFamily: fonts.medium, fontSize: 10 },
  primaryButton: { minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: "#1c7558", paddingHorizontal: 14, marginTop: 8 },
  primaryButtonText: { color: "white", fontFamily: fonts.semibold, fontSize: 12 },
  textAction: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 4 },
});
