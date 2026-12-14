import { Ionicons } from "@expo/vector-icons";
import * as DocumentPicker from "expo-document-picker";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "../context/AuthContext";
import { colors, fonts } from "../theme/colors";

type RecordValue = Record<string, unknown>;
type Avatar = { id: string; category: string; name: string; mark: string; accent?: string; background?: string };
type AvatarGroup = { category: string; avatars: Avatar[] };
type Visibility = "self" | "p2p" | "public";
type DisplayType = "initials" | "avatar" | "custom_image";

const VISIBILITY_OPTIONS: Array<{ key: Visibility; label: string; description: string }> = [
  { key: "self", label: "Only me", description: "Custom photos stay private. Other areas show your avatar or initials." },
  { key: "p2p", label: "P2P counterparties", description: "Visible in protected P2P trade contexts." },
  { key: "public", label: "Public", description: "Visible across supported ExaEarn community and profile surfaces." },
];

function record(value: unknown): RecordValue {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordValue : {};
}

function stringValue(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function unwrap(payload: RecordValue) {
  return record(payload.data);
}

function resolveImageUrl(value: string, apiBaseUrl: string) {
  if (!value || /^(https?:|data:|blob:)/i.test(value)) return value;
  return `${apiBaseUrl.replace(/\/+$/, "")}${value.startsWith("/") ? value : `/${value}`}`;
}

export default function ProfileAppearanceScreen({ fontsReady, onBack }: { fontsReady: boolean; onBack: () => void }) {
  const { user, request, apiBaseUrl } = useAuth();
  const userRecord = record(user);
  const [identity, setIdentity] = useState<RecordValue>(record(userRecord.profile_identity));
  const [avatarGroups, setAvatarGroups] = useState<AvatarGroup[]>([]);
  const [displayType, setDisplayType] = useState<DisplayType>(
    stringValue(userRecord.profile_display_type, stringValue(identity.display_type, "initials")) as DisplayType,
  );
  const [selectedAvatar, setSelectedAvatar] = useState(stringValue(userRecord.avatar_id, stringValue(record(identity.avatar).id)));
  const [visibility, setVisibility] = useState<Visibility>(
    stringValue(userRecord.profile_visibility, stringValue(identity.visibility, "self")) as Visibility,
  );
  const [imageAsset, setImageAsset] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const avatarList = useMemo(() => avatarGroups.flatMap((group) => group.avatars), [avatarGroups]);
  const selected = avatarList.find((avatar) => avatar.id === selectedAvatar) || record(identity.avatar) as Avatar;
  const imageUrl = imageAsset?.uri || resolveImageUrl(stringValue(identity.thumbnail_url, stringValue(identity.image_url)), apiBaseUrl);
  const displayName = stringValue(userRecord.name, "ExaEarn User");
  const initials = stringValue(identity.initials, displayName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "EX");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [catalogPayload, identityPayload] = await Promise.all([
        request<RecordValue>("/api/profile/avatars", { method: "GET" }),
        request<RecordValue>("/api/profile/identity", { method: "GET" }),
      ]);
      const catalog = Array.isArray(catalogPayload.data) ? catalogPayload.data : [];
      const groups = catalog.map((value) => {
        const group = record(value);
        const avatars = Array.isArray(group.avatars) ? group.avatars.map((avatarValue) => {
          const avatar = record(avatarValue);
          return {
            id: stringValue(avatar.id),
            category: stringValue(avatar.category, stringValue(group.category)),
            name: stringValue(avatar.name, stringValue(avatar.id)),
            mark: stringValue(avatar.mark, "EX"),
            accent: stringValue(avatar.accent),
            background: stringValue(avatar.background),
          };
        }).filter((avatar) => avatar.id) : [];
        return { category: stringValue(group.category, "ExaEarn"), avatars };
      }).filter((group) => group.avatars.length);
      const current = unwrap(identityPayload);
      const currentIdentity = record(current.identity ?? record(current.user).profile_identity);
      const currentUser = record(current.user);
      setAvatarGroups(groups);
      setIdentity(currentIdentity);
      setSelectedAvatar(stringValue(currentUser.avatar_id, stringValue(record(currentIdentity.avatar).id)));
      const nextDisplayType = stringValue(currentUser.profile_display_type, stringValue(currentIdentity.display_type, "initials"));
      setDisplayType(nextDisplayType === "avatar" || nextDisplayType === "custom_image" ? nextDisplayType : "initials");
      const nextVisibility = stringValue(currentUser.profile_visibility, stringValue(currentIdentity.visibility, "self"));
      setVisibility(nextVisibility === "p2p" || nextVisibility === "public" ? nextVisibility : "self");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Profile appearance could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const chooseImage = async () => {
    setError("");
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/jpeg", "image/png", "image/webp"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;
      if (asset.mimeType && !["image/jpeg", "image/png", "image/webp"].includes(asset.mimeType)) {
        setError("Choose a JPG, PNG or WebP image.");
        return;
      }
      if (typeof asset.size === "number" && asset.size > 5 * 1024 * 1024) {
        setError("Profile image must be 5 MB or smaller.");
        return;
      }
      setImageAsset(asset);
      setDisplayType("custom_image");
    } catch (pickerError) {
      setError(pickerError instanceof Error ? pickerError.message : "The image picker could not be opened.");
    }
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      if (displayType === "avatar") {
        if (!selectedAvatar) throw new Error("Select an ExaEarn avatar.");
        await request("/api/profile/avatar", { method: "POST", body: JSON.stringify({ avatar_id: selectedAvatar, visibility }) });
      } else if (displayType === "initials") {
        await request("/api/profile/initials", { method: "POST", body: JSON.stringify({ visibility }) });
      } else if (imageAsset) {
        const response = await fetch(imageAsset.uri);
        if (!response.ok) throw new Error("The selected image could not be read.");
        const imageBlob = await response.blob();
        const formData = new FormData();
        formData.append("image", imageBlob, imageAsset.name);
        formData.append("visibility", visibility);
        formData.append("crop[zoom]", "1");
        await request("/api/profile/image", { method: "POST", body: formData, timeoutMs: 30000 });
      } else {
        await request("/api/profile/visibility", { method: "PATCH", body: JSON.stringify({ visibility }) });
      }
      setImageAsset(null);
      await load();
      setMessage("Profile appearance saved successfully.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Profile appearance could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const removeImage = () => {
    Alert.alert("Remove profile image?", "Your profile will use your selected avatar or initials.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          setSaving(true);
          setError("");
          void request("/api/profile/image", { method: "DELETE" })
            .then(async () => {
              setImageAsset(null);
              await load();
              setMessage("Profile image removed.");
            })
            .catch((removeError: unknown) => setError(removeError instanceof Error ? removeError.message : "Profile image could not be removed."))
            .finally(() => setSaving(false));
        },
      },
    ]);
  };

  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel="Back to profile">
          <Ionicons name="chevron-back" size={19} color={colors.violetText} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>Profile Settings</Text>
          <Text style={[styles.title, fontsReady && { fontFamily: fonts.display }]}>Profile Appearance</Text>
        </View>
      </View>

      <View style={styles.previewPanel}>
        <Text style={styles.sectionTitle}>Preview</Text>
        <View style={styles.previewIdentity}>
          {displayType === "custom_image" && imageUrl ? (
            <Image source={{ uri: imageUrl }} style={styles.previewAvatar} />
          ) : displayType === "avatar" ? (
            <LinearGradient colors={[colors.cosmic700, colors.cosmic500]} style={styles.previewAvatar}>
              <Text style={[styles.previewMark, { color: stringValue(selected.accent, colors.auric300) }]}>{stringValue(selected.mark, initials)}</Text>
            </LinearGradient>
          ) : (
            <LinearGradient colors={[colors.cosmic700, "#b8860b"]} style={styles.previewAvatar}>
              <Text style={styles.previewMark}>{initials}</Text>
            </LinearGradient>
          )}
          <Text style={styles.previewName}>{displayName}</Text>
          <Text style={styles.previewUid}>UID {stringValue(userRecord.unique_user_id, "Pending")}</Text>
          <View style={styles.privacyNote}>
            <Ionicons name="shield-checkmark-outline" size={15} color={colors.auric300} />
            <Text style={styles.privacyNoteText}>Your profile image is separate from identity verification. KYC badges reflect your account status.</Text>
          </View>
        </View>
      </View>

      {loading ? (
        <View style={styles.loading}><ActivityIndicator color={colors.auric300} /><Text style={styles.muted}>Loading appearance...</Text></View>
      ) : (
        <>
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Display Method</Text>
            <View style={styles.modeRow}>
              <ModeButton icon="person-outline" label="Initials" active={displayType === "initials"} onPress={() => setDisplayType("initials")} />
              <ModeButton icon="sparkles-outline" label="Avatar" active={displayType === "avatar"} onPress={() => {
                if (!selectedAvatar && avatarGroups[0]?.avatars[0]) setSelectedAvatar(avatarGroups[0].avatars[0].id);
                setDisplayType("avatar");
              }} />
              <ModeButton icon="image-outline" label="Custom image" active={displayType === "custom_image"} onPress={() => setDisplayType("custom_image")} />
            </View>
          </View>

          {displayType === "avatar" ? (
            <View style={styles.section}>
              {avatarGroups.map((group) => (
                <View key={group.category} style={styles.avatarGroup}>
                  <Text style={styles.groupTitle}>{group.category}</Text>
                  <View style={styles.avatarGrid}>
                    {group.avatars.map((avatar) => (
                      <Pressable key={avatar.id} onPress={() => setSelectedAvatar(avatar.id)} style={[styles.avatarOption, selectedAvatar === avatar.id ? styles.avatarOptionActive : null]}>
                        <LinearGradient colors={[colors.cosmic700, colors.cosmic500]} style={styles.avatarToken}>
                          <Text style={[styles.avatarTokenText, { color: avatar.accent || colors.auric300 }]}>{avatar.mark}</Text>
                        </LinearGradient>
                        <Text style={styles.avatarName} numberOfLines={1}>{avatar.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ))}
              {avatarGroups.length === 0 ? <Text style={styles.muted}>No ExaEarn avatars are available right now.</Text> : null}
            </View>
          ) : null}

          {displayType === "custom_image" ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Upload profile picture</Text>
              <Text style={styles.muted}>JPG, PNG or WebP. Maximum file size: 5 MB.</Text>
              <Pressable onPress={() => { void chooseImage(); }} style={styles.secondaryButton}>
                <Ionicons name="cloud-upload-outline" size={18} color={colors.auric300} />
                <Text style={styles.secondaryButtonText}>{imageAsset?.name || "Choose image"}</Text>
              </Pressable>
              {identity.image_url || identity.thumbnail_url ? (
                <Pressable onPress={removeImage} disabled={saving} style={styles.removeButton}>
                  <Ionicons name="trash-outline" size={16} color="#fecdd3" />
                  <Text style={styles.removeText}>Remove current image</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Privacy</Text>
            {VISIBILITY_OPTIONS.map((option) => (
              <Pressable key={option.key} onPress={() => setVisibility(option.key)} style={[styles.visibilityOption, visibility === option.key ? styles.visibilityActive : null]}>
                <View style={[styles.radio, visibility === option.key ? styles.radioActive : null]}>
                  {visibility === option.key ? <View style={styles.radioDot} /> : null}
                </View>
                <View style={styles.visibilityCopy}>
                  <Text style={styles.visibilityTitle}>{option.label}</Text>
                  <Text style={styles.visibilityDescription}>{option.description}</Text>
                </View>
              </Pressable>
            ))}
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {message ? <Text style={styles.success}>{message}</Text> : null}
          <View style={styles.footer}>
            <Pressable onPress={onBack} style={styles.cancelButton}><Text style={styles.cancelText}>Cancel</Text></Pressable>
            <Pressable onPress={() => { void save(); }} disabled={saving} style={[styles.saveButton, saving ? styles.dim : null]}>
              {saving ? <ActivityIndicator size="small" color={colors.cosmic950} /> : <Text style={styles.saveText}>Save Appearance</Text>}
            </Pressable>
          </View>
        </>
      )}
    </ScrollView>
  );
}

function ModeButton({ icon, label, active, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.modeButton, active ? styles.modeButtonActive : null]}>
      <Ionicons name={icon} size={17} color={active ? colors.auric300 : "rgba(245,240,255,0.68)"} />
      <Text style={[styles.modeText, active ? styles.modeTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.cosmic950 },
  content: { paddingHorizontal: 16, paddingTop: 52, paddingBottom: 36 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 18 },
  back: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.05)" },
  headerCopy: { flex: 1 },
  eyebrow: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 1.8, textTransform: "uppercase" },
  title: { marginTop: 3, color: colors.violetText, fontSize: 22, fontWeight: "700" },
  previewPanel: { padding: 14, borderRadius: 22, borderWidth: 1, borderColor: "rgba(139,167,255,0.13)", backgroundColor: "rgba(10,16,28,0.88)" },
  sectionTitle: { color: "rgba(245,240,255,0.76)", fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 1.3, textTransform: "uppercase" },
  previewIdentity: { alignItems: "center", marginTop: 14, padding: 18, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.035)" },
  previewAvatar: { width: 88, height: 88, alignItems: "center", justifyContent: "center", borderRadius: 44, overflow: "hidden", borderWidth: 2, borderColor: "rgba(249,226,173,0.42)" },
  previewMark: { color: colors.auric300, fontFamily: fonts.display, fontSize: 25 },
  previewName: { marginTop: 12, color: colors.violetText, fontFamily: fonts.semibold, fontSize: 16 },
  previewUid: { marginTop: 4, color: "rgba(245,240,255,0.48)", fontFamily: fonts.body, fontSize: 10 },
  privacyNote: { flexDirection: "row", gap: 8, marginTop: 14, padding: 10, borderRadius: 13, backgroundColor: "rgba(249,226,173,0.07)" },
  privacyNoteText: { flex: 1, color: "rgba(249,226,173,0.85)", fontFamily: fonts.body, fontSize: 10, lineHeight: 15 },
  section: { marginTop: 18 },
  modeRow: { flexDirection: "row", gap: 7, marginTop: 10 },
  modeButton: { flex: 1, minHeight: 50, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.035)" },
  modeButtonActive: { borderColor: "rgba(249,226,173,0.42)", backgroundColor: "rgba(249,226,173,0.1)" },
  modeText: { color: "rgba(245,240,255,0.68)", fontFamily: fonts.semibold, fontSize: 9 },
  modeTextActive: { color: colors.auric300 },
  avatarGroup: { marginTop: 14 },
  groupTitle: { marginBottom: 8, color: "rgba(245,240,255,0.62)", fontFamily: fonts.semibold, fontSize: 11 },
  avatarGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  avatarOption: { width: "31%", minHeight: 90, alignItems: "center", justifyContent: "center", padding: 8, borderRadius: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.03)" },
  avatarOptionActive: { borderColor: "rgba(249,226,173,0.54)", backgroundColor: "rgba(249,226,173,0.08)" },
  avatarToken: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 21 },
  avatarTokenText: { fontFamily: fonts.semibold, fontSize: 9 },
  avatarName: { maxWidth: "100%", marginTop: 7, color: colors.violetText, fontFamily: fonts.medium, fontSize: 9 },
  muted: { marginTop: 8, color: "rgba(245,240,255,0.52)", fontFamily: fonts.body, fontSize: 11, lineHeight: 16 },
  secondaryButton: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 12, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: "rgba(249,226,173,0.28)", backgroundColor: "rgba(249,226,173,0.07)" },
  secondaryButtonText: { color: colors.auric300, fontFamily: fonts.semibold, fontSize: 11 },
  removeButton: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 7, marginTop: 12, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: "rgba(248,113,113,0.3)" },
  removeText: { color: "#fecdd3", fontFamily: fonts.medium, fontSize: 10 },
  visibilityOption: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 8, padding: 12, borderRadius: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.09)", backgroundColor: "rgba(255,255,255,0.03)" },
  visibilityActive: { borderColor: "rgba(249,226,173,0.42)", backgroundColor: "rgba(249,226,173,0.08)" },
  radio: { width: 19, height: 19, alignItems: "center", justifyContent: "center", marginTop: 1, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.3)" },
  radioActive: { borderColor: colors.auric300 },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.auric300 },
  visibilityCopy: { flex: 1 },
  visibilityTitle: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  visibilityDescription: { marginTop: 3, color: "rgba(245,240,255,0.5)", fontFamily: fonts.body, fontSize: 10, lineHeight: 14 },
  error: { marginTop: 12, padding: 11, color: "#fecdd3", fontFamily: fonts.body, fontSize: 11, borderRadius: 13, backgroundColor: "rgba(248,113,113,0.08)" },
  success: { marginTop: 12, padding: 11, color: "#bbf7d0", fontFamily: fonts.body, fontSize: 11, borderRadius: 13, backgroundColor: "rgba(74,222,128,0.08)" },
  footer: { flexDirection: "row", gap: 8, marginTop: 18 },
  cancelButton: { flex: 1, minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  cancelText: { color: colors.violetText, fontFamily: fonts.semibold, fontSize: 11 },
  saveButton: { flex: 1.4, minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.auric300 },
  saveText: { color: colors.cosmic950, fontFamily: fonts.semibold, fontSize: 11 },
  loading: { minHeight: 220, alignItems: "center", justifyContent: "center", gap: 8 },
  dim: { opacity: 0.55 },
});
