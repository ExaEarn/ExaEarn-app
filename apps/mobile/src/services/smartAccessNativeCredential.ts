import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { requireNativeModule } from "expo-modules-core";

import {
  evaluateLocalPasscodeLockout,
  recordLocalPasscodeFailure,
  type LocalPasscodeLockout,
} from "./smartAccessModel";

type StoredCredential = LocalPasscodeLockout & {
  accountId: string;
  passcodeDigest: string;
  saltHex: string;
  enrolledAtEpochMs: number;
};

const STORAGE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const ACCOUNT_IDENTITY_KEY = "exaearn.smart-access.account.v1";
const OFFLINE_AUTHORIZATION_KEY = "exaearn.smart-access.offline.authorization.v1";
const OFFLINE_PUBLIC_KEY_KEY = "exaearn.smart-access.offline.public-key.v1";
const ACCOUNT_REGISTRY_KEY = "exaearn.smart-access.account-registry.v1";

type SmartAccessNativeKeys = {
  createSigningKey: (alias: string, challengeOrBiometric: string | boolean, requireStrongBox?: boolean) => Promise<Record<string, unknown>>;
  signPayload: (alias: string, payloadBase64: string) => Promise<string>;
  signPayloadWithBiometric?: (alias: string, payloadBase64: string) => Promise<string>;
  verifyOfflineAuthorization?: (publicKeyPem: string, payloadBase64: string, signatureBase64: string) => Promise<boolean>;
  deleteSigningKey: (alias: string) => Promise<boolean>;
};

const ANDROID_P256_SPKI_PREFIX = "3059301306072a8648ce3d020106082a8648ce3d030107034200";
const SECURE_ENCLAVE_P256_SPKI_PREFIX = Uint8Array.from(
  "3059301306072a8648ce3d020106082a8648ce3d030107034200".match(/.{2}/g)!,
  (byte) => Number.parseInt(byte, 16),
);

function credentialKey(accountId: string) {
  if (!/^[A-Za-z0-9._:-]{1,180}$/.test(accountId)) throw new Error("Invalid Smart Access account binding.");
  return `exaearn.smart-access.passcode.v1.${accountId}`;
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function nativeModule() {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    throw new Error("Native Smart Access keys require an iOS or Android development build.");
  }
  return requireNativeModule<SmartAccessNativeKeys>("ExaPayNative");
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}

function pemPublicKey(der: Uint8Array) {
  const base64 = bytesToBase64(der);
  const lines = base64.match(/.{1,64}/g)?.join("\n") ?? "";
  return `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----`;
}

export async function rememberSmartAccessIdentity(email: string, accountId: string) {
  if (Platform.OS === "web") return;
  if (!/^.{1,254}@/.test(email) || !/^[A-Za-z0-9._:-]{1,180}$/.test(accountId)) {
    throw new Error("Invalid enrolled account identity.");
  }
  await SecureStore.setItemAsync(ACCOUNT_IDENTITY_KEY, JSON.stringify({ email: email.trim().toLowerCase(), accountId }), STORAGE_OPTIONS);
}

export async function readRememberedSmartAccessIdentity() {
  if (Platform.OS === "web") return null;
  if (!(await SecureStore.isAvailableAsync())) return null;
  const raw = await SecureStore.getItemAsync(ACCOUNT_IDENTITY_KEY, STORAGE_OPTIONS);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { email?: unknown; accountId?: unknown };
    if (typeof parsed.email !== "string" || typeof parsed.accountId !== "string") return null;
    if (!/^.{1,254}@/.test(parsed.email) || !/^[A-Za-z0-9._:-]{1,180}$/.test(parsed.accountId)) return null;
    return { email: parsed.email, accountId: parsed.accountId };
  } catch {
    return null;
  }
}

export async function forgetSmartAccessIdentity() {
  if (Platform.OS === "web") return;
  await SecureStore.deleteItemAsync(ACCOUNT_IDENTITY_KEY, STORAGE_OPTIONS);
}

export type RememberedAccount = { email: string; accountId: string; retainedAtEpochMs: number };

export async function rememberAccountIdentity(email: string, accountId: string) {
  if (Platform.OS === "web") return;
  if (!/^.{1,254}@/.test(email) || !/^[A-Za-z0-9._:-]{1,180}$/.test(accountId)) {
    throw new Error("Invalid account identity.");
  }
  const normalizedEmail = email.trim().toLowerCase();
  const raw = await SecureStore.getItemAsync(ACCOUNT_REGISTRY_KEY, STORAGE_OPTIONS);
  let accounts: RememberedAccount[] = [];
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) accounts = parsed.filter((item) =>
        item && typeof item.email === "string" && typeof item.accountId === "string"
      ).slice(0, 5);
    } catch {
      accounts = [];
    }
  }
  accounts = [
    { email: normalizedEmail, accountId, retainedAtEpochMs: Date.now() },
    ...accounts.filter((item) => item.accountId !== accountId),
  ].slice(0, 5);
  await SecureStore.setItemAsync(ACCOUNT_REGISTRY_KEY, JSON.stringify(accounts), STORAGE_OPTIONS);
  await rememberSmartAccessIdentity(normalizedEmail, accountId);
}

export async function readRememberedAccounts(): Promise<RememberedAccount[]> {
  if (Platform.OS === "web") return [];
  if (!(await SecureStore.isAvailableAsync())) return [];
  const raw = await SecureStore.getItemAsync(ACCOUNT_REGISTRY_KEY, STORAGE_OPTIONS);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) =>
      item && typeof item.email === "string"
      && typeof item.accountId === "string"
      && typeof item.retainedAtEpochMs === "number"
    ).slice(0, 5) : [];
  } catch {
    return [];
  }
}

export async function removeRememberedAccount(accountId: string) {
  if (Platform.OS === "web") return;
  const accounts = await readRememberedAccounts();
  await SecureStore.setItemAsync(
    ACCOUNT_REGISTRY_KEY,
    JSON.stringify(accounts.filter((item) => item.accountId !== accountId)),
    STORAGE_OPTIONS,
  );
  await revokeNativePasscode(accountId);
  await SecureStore.deleteItemAsync(credentialKey(accountId), STORAGE_OPTIONS);
  await forgetSmartAccessIdentity();
  await revokeOfflineAuthorization();
}

async function digestPasscode(accountId: string, saltHex: string, passcode: string) {
  if (!/^\d{7}$/.test(passcode)) throw new Error("The passcode must contain exactly 7 digits.");
  let value = `EXAEARN-SMART-ACCESS-V1|${accountId}|${saltHex}|${passcode}`;
  for (let index = 0; index < 2_000; index += 1) {
    value = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      value,
      { encoding: Crypto.CryptoEncoding.HEX },
    );
  }
  return value;
}

async function readCredential(accountId: string): Promise<StoredCredential | null> {
  if (Platform.OS === "web") throw new Error("Native Smart Access is unavailable in the web build.");
  if (!(await SecureStore.isAvailableAsync())) throw new Error("Secure device storage is unavailable.");
  const raw = await SecureStore.getItemAsync(credentialKey(accountId), STORAGE_OPTIONS);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredCredential>;
    if (parsed.accountId !== accountId
      || typeof parsed.passcodeDigest !== "string"
      || !/^[a-f0-9]{64}$/.test(parsed.passcodeDigest)
      || typeof parsed.saltHex !== "string"
      || !/^[a-f0-9]{64}$/.test(parsed.saltHex)
      || typeof parsed.enrolledAtEpochMs !== "number"
      || typeof parsed.failedAttempts !== "number") {
      throw new Error("Malformed local credential.");
    }
    return parsed as StoredCredential;
  } catch {
    throw new Error("The local Smart Access credential is invalid; enroll it again after server verification.");
  }
}

export async function enrollNativePasscode(accountId: string, passcode: string) {
  if (Platform.OS === "web") throw new Error("Native Smart Access enrollment is unavailable in the web build.");
  if (!(await SecureStore.isAvailableAsync())) throw new Error("Secure device storage is unavailable.");
  if (!/^[A-Za-z0-9._:-]{1,180}$/.test(accountId)) throw new Error("Invalid Smart Access account binding.");
  const saltHex = toHex(await Crypto.getRandomBytesAsync(32));
  const passcodeDigest = await digestPasscode(accountId, saltHex, passcode);
  const credential: StoredCredential = {
    accountId,
    passcodeDigest,
    saltHex,
    enrolledAtEpochMs: Date.now(),
    failedAttempts: 0,
    lockedUntilEpochMs: null,
  };
  await SecureStore.setItemAsync(credentialKey(accountId), JSON.stringify(credential), STORAGE_OPTIONS);
  return { enrolled: true };
}

export async function verifyNativePasscode(accountId: string, passcode: string) {
  const credential = await readCredential(accountId);
  if (!credential) return { verified: false, reason: "NOT_ENROLLED" as const };

  const lockout = evaluateLocalPasscodeLockout(credential, Date.now());
  if (!lockout.allowed) return { verified: false, reason: "LOCKED" as const };

  const candidate = await digestPasscode(accountId, credential.saltHex, passcode);
  if (candidate !== credential.passcodeDigest) {
    const updated = recordLocalPasscodeFailure(credential, Date.now());
    await SecureStore.setItemAsync(credentialKey(accountId), JSON.stringify({ ...credential, ...updated }), STORAGE_OPTIONS);
    return { verified: false, reason: updated.lockedUntilEpochMs ? "LOCKED" as const : "INVALID" as const };
  }

  await SecureStore.setItemAsync(credentialKey(accountId), JSON.stringify({
    ...credential,
    failedAttempts: 0,
    lockedUntilEpochMs: null,
  }), STORAGE_OPTIONS);
  return { verified: true, reason: "VERIFIED" as const };
}

export async function hasNativePasscode(accountId: string) {
  return Boolean(await readCredential(accountId));
}

export async function revokeNativePasscode(accountId: string) {
  if (Platform.OS === "web") return { revoked: false };
  await SecureStore.deleteItemAsync(credentialKey(accountId), STORAGE_OPTIONS);
  return { revoked: true };
}

function keyAlias(accountId: string) {
  const digest = accountId.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 48);
  return `exaearn-smart-access-${digest || "account"}`;
}

export async function enrollSmartAccessDeviceKey(accountId: string, challenge: string) {
  if (!/^[A-Za-z0-9._:-]{1,180}$/.test(accountId)) throw new Error("Invalid Smart Access account binding.");
  if (!/^[A-Za-z0-9_-]{43,64}$/.test(challenge)) throw new Error("Invalid Smart Access enrollment challenge.");
  const module = nativeModule();
  const alias = keyAlias(accountId);
  let publicKeyDer: Uint8Array;
  let attestationFormat: string | undefined;
  let attestation: Record<string, unknown> | undefined;
  let securityLevel = "UNKNOWN";

  if (Platform.OS === "android") {
    const result = await module.createSigningKey(alias, challenge, false);
    const spki = String(result.publicKeySpkiBase64 ?? "");
    const binary = atob(spki);
    publicKeyDer = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    if (publicKeyDer.length !== 91) throw new Error("Android Keystore returned an unsupported P-256 key.");
    securityLevel = String(result.securityLevel ?? "SOFTWARE_OR_UNKNOWN");
    const chain = result.attestationChainBase64;
    if (Array.isArray(chain) && chain.every((certificate) => typeof certificate === "string") && chain.length >= 1) {
      attestationFormat = securityLevel === "STRONGBOX" ? "strongbox" : "android_keystore";
      const androidPrefixBytes = Uint8Array.from(
        ANDROID_P256_SPKI_PREFIX.match(/.{2}/g)!,
        (byte) => Number.parseInt(byte, 16),
      );
      const sec1 = publicKeyDer.slice(androidPrefixBytes.length);
      const publicKeyHex = Array.from(sec1, (byte) => byte.toString(16).padStart(2, "0")).join("");
      const keyBindingMessage = `EXAEARN_EXAPAY_DEVICE_KEY_V1|${challenge}|${publicKeyHex}`;
      const keyBindingSignature = module.signPayloadWithBiometric
        ? await module.signPayloadWithBiometric(alias, bytesToBase64(new TextEncoder().encode(keyBindingMessage)))
        : await module.signPayload(alias, bytesToBase64(new TextEncoder().encode(keyBindingMessage)));
      attestation = {
        attestation_chain_base64: chain,
        security_level: securityLevel,
        key_binding_message: keyBindingMessage,
        key_binding_signature: keyBindingSignature,
      };
    }
  } else {
    const result = await module.createSigningKey(alias, true);
    const publicKey = String(result.publicKeyBase64 ?? "");
    const binary = atob(publicKey);
    const sec1 = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    if (sec1.length !== 65 || sec1[0] !== 4) throw new Error("Secure Enclave returned an unsupported P-256 key.");
    publicKeyDer = new Uint8Array(SECURE_ENCLAVE_P256_SPKI_PREFIX.length + sec1.length);
    publicKeyDer.set(SECURE_ENCLAVE_P256_SPKI_PREFIX, 0);
    publicKeyDer.set(sec1, SECURE_ENCLAVE_P256_SPKI_PREFIX.length);
    securityLevel = String(result.securityLevel ?? "SECURE_ENCLAVE_LOCAL_UNVERIFIED");
  }

  const publicKeyPem = pemPublicKey(publicKeyDer);
  const publicKeyDigest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    publicKeyPem,
    { encoding: Crypto.CryptoEncoding.HEX },
  );
  const enrollmentPayload = `EXAEARN_SMART_ACCESS_ENROLLMENT_V1|${accountId}|${challenge}`;
  const signature = Platform.OS === "android" && module.signPayloadWithBiometric
    ? await module.signPayloadWithBiometric(alias, bytesToBase64(new TextEncoder().encode(enrollmentPayload)))
    : await module.signPayload(alias, bytesToBase64(new TextEncoder().encode(enrollmentPayload)));
  if (!signature) throw new Error("Native Smart Access key did not prove enrollment possession.");
  return {
    alias,
    publicKeyPem,
    publicKeyDigest,
    securityLevel,
    challenge,
    challengeSignature: signature,
    attestationFormat,
    attestation,
  };
}

export async function createSmartAccessDeviceProof(accountId: string, challenge: string) {
  if (!/^[A-Za-z0-9_-]{43,64}$/.test(challenge)) throw new Error("Invalid Smart Access login challenge.");
  if (!/^[A-Za-z0-9._:-]{1,180}$/.test(accountId)) throw new Error("Invalid Smart Access account binding.");
  const module = nativeModule();
  const alias = keyAlias(accountId);
  const payload = `EXAEARN_SMART_ACCESS_V1|${accountId}|${challenge}`;
  const payloadBytes = new TextEncoder().encode(payload);
  const signature = Platform.OS === "android" && module.signPayloadWithBiometric
    ? await module.signPayloadWithBiometric(alias, bytesToBase64(payloadBytes))
    : await module.signPayload(alias, bytesToBase64(payloadBytes));
  if (!signature) throw new Error("Native Smart Access key did not prove possession.");

  let publicKeyDer: Uint8Array;
  if (Platform.OS === "android") {
    const result = await module.createSigningKey(alias, challenge, false);
    const binary = atob(String(result.publicKeySpkiBase64 ?? ""));
    publicKeyDer = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } else {
    const result = await module.createSigningKey(alias, true);
    const binary = atob(String(result.publicKeyBase64 ?? ""));
    const sec1 = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    publicKeyDer = new Uint8Array(SECURE_ENCLAVE_P256_SPKI_PREFIX.length + sec1.length);
    publicKeyDer.set(SECURE_ENCLAVE_P256_SPKI_PREFIX, 0);
    publicKeyDer.set(sec1, SECURE_ENCLAVE_P256_SPKI_PREFIX.length);
  }
  const publicKeyPem = pemPublicKey(publicKeyDer);
  const publicKeyDigest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    publicKeyPem,
    { encoding: Crypto.CryptoEncoding.HEX },
  );
  return { signature, publicKeyDigest };
}

export async function storeOfflineAuthorization(publicKeyPem: string, payloadJson: string, signatureBase64: string) {
  if (Platform.OS === "web") throw new Error("Offline authorization storage is unavailable on web.");
  if (!(await SecureStore.isAvailableAsync())) throw new Error("Secure device storage is unavailable.");
  if (!/-----BEGIN PUBLIC KEY-----/.test(publicKeyPem) || payloadJson.length > 16384 || !/^[A-Za-z0-9+/]+={0,2}$/.test(signatureBase64)) {
    throw new Error("Malformed offline authorization evidence.");
  }
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(payloadJson) as Record<string, unknown>;
  } catch {
    throw new Error("Malformed offline authorization payload.");
  }
  const trustEpoch = typeof payload.trust_epoch === "number" ? payload.trust_epoch : -1;
  const expiresAt = typeof payload.expires_at === "string" ? Date.parse(payload.expires_at) : 0;
  if (!Number.isInteger(trustEpoch) || trustEpoch < 1 || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new Error("Offline authorization is expired or invalid.");
  }
  const previousRaw = await SecureStore.getItemAsync(OFFLINE_AUTHORIZATION_KEY, STORAGE_OPTIONS);
  if (previousRaw) {
    try {
      const previous = JSON.parse(previousRaw) as { payload?: string };
      const previousPayload = previous.payload ? JSON.parse(previous.payload) as Record<string, unknown> : null;
      const previousEpoch = typeof previousPayload?.trust_epoch === "number" ? previousPayload.trust_epoch : 0;
      if (trustEpoch < previousEpoch) throw new Error("Offline authorization rollback detected.");
    } catch (error) {
      if (error instanceof Error && error.message === "Offline authorization rollback detected.") throw error;
    }
  }
  const module = nativeModule();
  if (!module.verifyOfflineAuthorization) throw new Error("Native offline authorization verification is unavailable.");
  const valid = await module.verifyOfflineAuthorization(
    publicKeyPem,
    bytesToBase64(new TextEncoder().encode(payloadJson)),
    signatureBase64,
  );
  if (!valid) throw new Error("Offline authorization signature verification failed.");

  await SecureStore.setItemAsync(OFFLINE_PUBLIC_KEY_KEY, publicKeyPem, STORAGE_OPTIONS);
  await SecureStore.setItemAsync(OFFLINE_AUTHORIZATION_KEY, JSON.stringify({
    payload: payloadJson,
    signature: signatureBase64,
  }), STORAGE_OPTIONS);
  return { stored: true, expiresAt };
}

export async function readOfflineAuthorization(accountId: string, deviceKeyDigest = "") {
  if (Platform.OS === "web") return null;
  if (!(await SecureStore.isAvailableAsync())) return null;
  const raw = await SecureStore.getItemAsync(OFFLINE_AUTHORIZATION_KEY, STORAGE_OPTIONS);
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as { payload?: unknown; signature?: unknown };
    if (typeof stored.payload !== "string" || typeof stored.signature !== "string") return null;
    const payload = JSON.parse(stored.payload) as Record<string, unknown>;
    const expiresAt = typeof payload.expires_at === "string" ? Date.parse(payload.expires_at) : 0;
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
    if (payload.account_id !== accountId || (deviceKeyDigest !== "" && payload.device_key_digest !== deviceKeyDigest)) return null;
    const capabilities = Array.isArray(payload.capabilities) ? payload.capabilities : [];
    if (!capabilities.includes("application") || !capabilities.includes("offline_session")) return null;
    if (capabilities.some((capability) => capability === "payment" || capability === "transfer")) return null;
    const riskTier = payload.risk_tier;
    const validityMinutes = typeof payload.validity_minutes === "number" ? payload.validity_minutes : 15;
    if (validityMinutes > 15 && riskTier !== "low") return null;
    const publicKeyPem = await SecureStore.getItemAsync(OFFLINE_PUBLIC_KEY_KEY, STORAGE_OPTIONS);
    if (!publicKeyPem) return null;
    const module = nativeModule();
    if (!module.verifyOfflineAuthorization) return null;
    const valid = await module.verifyOfflineAuthorization(
      publicKeyPem,
      bytesToBase64(new TextEncoder().encode(stored.payload)),
      stored.signature,
    );
    return valid ? { payload, capabilities } : null;
  } catch {
    return null;
  }
}

export async function revokeOfflineAuthorization() {
  if (Platform.OS === "web") return;
  await SecureStore.deleteItemAsync(OFFLINE_AUTHORIZATION_KEY, STORAGE_OPTIONS);
}
