import { requireNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

import type { DeviceProtocolCrypto } from "./exaPaySignedJournalProtocol";

type ExaPayNativeKeys = {
  createSigningKey: (alias: string, challengeOrBiometric: string | boolean, requireStrongBox?: boolean) => Promise<Record<string, unknown>>;
  signPayload: (alias: string, payloadBase64: string) => Promise<string>;
  deleteSigningKey: (alias: string) => Promise<boolean>;
  generateAppAttestKey?: () => Promise<string>;
  attestAppKey?: (keyId: string, challenge: string) => Promise<string>;
  assertAppKey?: (keyId: string, payloadBase64: string) => Promise<string>;
};

const ANDROID_P256_SPKI_PREFIX = "3059301306072a8648ce3d020106082a8648ce3d030107034200";
const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function bytesToBase64(bytes: Uint8Array) {
  let result = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]; const b = bytes[i + 1]; const c = bytes[i + 2];
    const triple = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    result += BASE64[(triple >> 18) & 63] + BASE64[(triple >> 12) & 63]
      + (b === undefined ? "=" : BASE64[(triple >> 6) & 63])
      + (c === undefined ? "=" : BASE64[triple & 63]);
  }
  return result;
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function decodeBase64(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
function publicKeyBinding(challenge: string, publicKeySec1Hex: string) {
  return `EXAEARN_EXAPAY_DEVICE_KEY_V1|${challenge}|${publicKeySec1Hex.toLowerCase()}`;
}
async function keyBinding(module: ExaPayNativeKeys, alias: string, challenge: string, publicKeySec1Hex: string) {
  const binding = publicKeyBinding(challenge, publicKeySec1Hex);
  const signature = await module.signPayload(alias, bytesToBase64(new TextEncoder().encode(binding)));
  if (!signature) throw new Error("Native device key did not prove possession for its attestation challenge.");
  return { key_binding_signature: signature, key_binding_message: binding };
}

function nativeModule() {
  if (Platform.OS !== "ios" && Platform.OS !== "android") throw new Error("Native ExaPay key storage requires an iOS or Android development build.");
  return requireNativeModule<ExaPayNativeKeys>("ExaPayNative");
}

/** Hardware-capable signing bridge. No JavaScript private-key fallback is provided. */
export function createExaPayNativeDeviceKeyStore(): NonNullable<DeviceProtocolCrypto["nativeKeyStore"]> {
  const module = nativeModule();
  return {
    async create(alias, challengeBase64Url) {
      if (Platform.OS === "android") {
        const result = await module.createSigningKey(alias, challengeBase64Url, false);
        const spki = String(result.publicKeySpkiBase64 ?? "");
        const encoded = decodeBase64(spki);
        const prefix = Uint8Array.from(ANDROID_P256_SPKI_PREFIX.match(/.{2}/g)!, (byte) => Number.parseInt(byte, 16));
        if (encoded.length !== prefix.length + 65 || prefix.some((byte, index) => encoded[index] !== byte)) {
          throw new Error("Android Keystore returned an unsupported P-256 public-key encoding.");
        }
        const level = String(result.securityLevel ?? "SOFTWARE_OR_UNKNOWN");
        const chain = result.attestationChainBase64;
        if (!Array.isArray(chain) || chain.length === 0 || chain.some((cert) => typeof cert !== "string")) {
          throw new Error("Android Keystore did not provide an attestation certificate chain.");
        }
        const publicKeySec1Hex = bytesToHex(encoded.slice(prefix.length));
        return {
          publicKeySec1Hex,
          securityLevel: level,
          attestationFormat: level === "STRONGBOX" ? "strongbox" : "android_keystore",
          attestation: { attestation_chain_base64: chain, security_level: level,
            application_package_name: String(result.applicationPackageName ?? ""),
            application_signing_cert_sha256: Array.isArray(result.applicationSigningCertSha256)
              ? result.applicationSigningCertSha256.filter((digest): digest is string => typeof digest === "string")
              : [],
            ...(await keyBinding(module, alias, challengeBase64Url, publicKeySec1Hex)) },
        };
      }

      const result = await module.createSigningKey(alias, false);
      const publicKey = decodeBase64(String(result.publicKeyBase64 ?? ""));
      if (publicKey.length !== 65 || publicKey[0] !== 0x04) throw new Error("Secure Enclave returned an unsupported P-256 public key.");
      if (!module.generateAppAttestKey || !module.attestAppKey || !module.assertAppKey)
        throw new Error("App Attest APIs are unavailable in this iOS build.");
      const keyId = await module.generateAppAttestKey();
      const attestationObject = await module.attestAppKey(keyId, challengeBase64Url);
      const publicKeySec1Hex = bytesToHex(publicKey);
      const bindingMessage = `EXAEARN_APP_ATTEST_ENROLLMENT_V1|${challengeBase64Url}|${publicKeySec1Hex.toLowerCase()}|${keyId}`;
      const bindingSignature = await module.signPayload(alias, bytesToBase64(new TextEncoder().encode(bindingMessage)));
      const assertionObject = await module.assertAppKey(keyId, bytesToBase64(new TextEncoder().encode(bindingMessage)));
      return {
        publicKeySec1Hex,
        securityLevel: String(result.securityLevel ?? "SECURE_ENCLAVE_LOCAL_UNVERIFIED"),
        attestationFormat: "ios_app_attest",
        attestation: { key_id: keyId, attestation_object_base64: attestationObject,
          app_attest_binding_message: bindingMessage,
          app_attest_binding_signature: bindingSignature,
          app_attest_assertion_object_base64: assertionObject,
          application_bundle_id: String(result.applicationBundleId ?? ""),
          ...(await keyBinding(module, alias, challengeBase64Url, publicKeySec1Hex)) },
      };
    },
    async sign(alias, payload) {
      const signature = await module.signPayload(alias, bytesToBase64(new TextEncoder().encode(payload)));
      if (typeof signature !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(signature)) throw new Error("Native device signing returned malformed evidence.");
      return signature;
    },
    async delete(alias) {
      if (Platform.OS === "android") await module.deleteSigningKey(alias);
      else await module.deleteSigningKey(alias);
    },
  };
}
