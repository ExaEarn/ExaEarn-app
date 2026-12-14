import { requireNativeModule } from "expo-modules-core";
import * as Crypto from "expo-crypto";
import { PermissionsAndroid, Platform } from "react-native";

const MAX_MESSAGE_BYTES = 20_000;
const MAX_CHUNK_BYTES = 90;
const MAX_FRAME_BYTES = 180;
const HEADER_BYTES = 58;
const CHECKSUM_BYTES = 32;

type NativeBleModule = {
  capabilities(): Promise<Record<string, unknown>>;
  startScan(): Promise<boolean> | boolean;
  stopScan(): boolean;
  startAdvertising(): Promise<boolean> | boolean;
  stopAdvertising(): boolean;
  bond?(address: string): Promise<boolean>;
  connect(identifier: string): Promise<boolean>;
  sendChunk(base64: string, writeId: string): Promise<boolean>;
  disconnect(): boolean;
};
type NativeDevice = { id: string; name: string; rssi: number; bonded?: boolean };
type NativeChunk = { id: string; data: string };
type NativeWriteAck = { ok: boolean; writeId?: string };
type NativeBleEvents = {
  deviceFound: (device: NativeDevice) => void;
  bleState: (state: Record<string, unknown>) => void;
  bleChunk: (chunk: NativeChunk) => void;
  bleWriteAck: (ack: NativeWriteAck) => void;
};
type NativeEventSource<T> = {
  addListener: <K extends keyof T>(name: K, listener: T[K]) => { remove: () => void };
};

function bridge() {
  const module = requireNativeModule<NativeBleModule>("ExaPayNative");
  return { module, events: module as unknown as NativeEventSource<NativeBleEvents> };
}

function hexBytes(value: string) {
  if (!/^[a-f0-9]{64}$/.test(value)) throw new Error("Invalid digest.");
  return Uint8Array.from(value.match(/.{2}/g)!, (part) => Number.parseInt(part, 16));
}
function hex(value: Uint8Array) { return Array.from(value, (byte) => byte.toString(16).padStart(2, "0")).join(""); }
function standardBase64(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary);
}
function decodeBase64(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
async function sha256(bytes: Uint8Array) {
  // Expo Crypto is available in Hermes native builds where SubtleCrypto is not
  // consistently implemented. Both peers hash the exact base64 representation.
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, standardBase64(bytes), { encoding: Crypto.CryptoEncoding.HEX });
  return hexBytes(digest);
}
async function secureRandom(size: number) {
  const result = await Crypto.getRandomBytesAsync(size);
  if (result.length !== size) throw new Error("Cryptographically secure randomness is required for BLE message identifiers.");
  return result;
}
function concat(parts: Uint8Array[]) {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const merged = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { merged.set(part, offset); offset += part.length; }
  return merged;
}

export async function requestExaPayBlePermissions() {
  if (Platform.OS !== "android") return true;
  const api = Number(Platform.Version);
  const permissions = api >= 31
    ? [PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN, PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT, PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE]
    : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const result = await PermissionsAndroid.requestMultiple(permissions);
  return permissions.every((permission) => result[permission] === PermissionsAndroid.RESULTS.GRANTED);
}

function isSignedTransferOrAcknowledgment(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const transfer = record.transfer && typeof record.transfer === "object" ? record.transfer as Record<string, unknown> : record;
  const signedTransfer = typeof transfer.canonical_payload === "string"
    && typeof transfer.sender_signature === "string" && Boolean(transfer.sender_certificate);
  const signedAcknowledgment = typeof record.transfer_digest === "string"
    && typeof record.recipient_signature === "string" && Boolean(record.recipient_certificate);
  return signedTransfer || signedAcknowledgment;
}

/**
 * Native bonded BLE channel for already-signed SIMUSDT protocol envelopes.
 * Link-level bonding encrypts GATT traffic; payload signatures/certificates still
 * must be verified by the existing ExaPay transfer protocol before processing.
 */
export function createExaPayNativeBleTransport(input: {
  verifyIncomingEnvelope: (value: unknown) => Promise<boolean>;
  onVerifiedEnvelope: (value: Record<string, unknown>, peerId: string) => void | Promise<void>;
}) {
  const { module, events } = bridge();
  const assemblies = new Map<string, { count: number; digest: string; chunks: Map<number, Uint8Array>; peerId: string }>();
  const seenMessageIds = new Set<string>();
  const peerWriteLimits = new Map<string, number>();
  let activePeerId: string | null = null;
  const subscriptions: Array<{ remove: () => void }> = [];

  subscriptions.push(events.addListener("bleState", (state: Record<string, unknown>) => {
    if (typeof state?.id === "string" && Number.isSafeInteger(state.maxWriteBytes)) {
      peerWriteLimits.set(state.id, Number(state.maxWriteBytes));
    }
    if (typeof state?.id === "string" && ["connected", "peripheral_connected"].includes(String(state.state))) {
      activePeerId = state.id;
    }
  }));

  async function receive(chunk: NativeChunk) {
    if (!chunk || typeof chunk.id !== "string" || typeof chunk.data !== "string") return;
    activePeerId = chunk.id;
    const frame = decodeBase64(chunk.data);
    if (frame.length < HEADER_BYTES + CHECKSUM_BYTES || frame.length > MAX_FRAME_BYTES
      || frame[0] !== 0x45 || frame[1] !== 0x58 || frame[2] !== 0x42 || frame[3] !== 0x31) return;
    const id = hex(frame.slice(4, 20));
    if (seenMessageIds.has(id)) return;
    const index = (frame[20] << 8) | frame[21];
    const count = (frame[22] << 8) | frame[23];
    const payloadDigest = hex(frame.slice(24, 56));
    const length = (frame[56] << 8) | frame[57];
    if (count < 1 || count > Math.ceil(MAX_MESSAGE_BYTES / MAX_CHUNK_BYTES) || index >= count
      || length > MAX_CHUNK_BYTES || frame.length !== HEADER_BYTES + length + CHECKSUM_BYTES) return;
    const data = frame.slice(HEADER_BYTES, HEADER_BYTES + length);
    const suppliedHash = frame.slice(frame.length - CHECKSUM_BYTES);
    if (hex(await sha256(frame.slice(0, frame.length - CHECKSUM_BYTES))) !== hex(suppliedHash)) return;

    let assembly = assemblies.get(id);
    if (!assembly) {
      if (assemblies.size >= 16) assemblies.delete(assemblies.keys().next().value!);
      assembly = { count, digest: payloadDigest, chunks: new Map(), peerId: chunk.id };
      assemblies.set(id, assembly);
    }
    if (assembly.count !== count || assembly.digest !== payloadDigest || assembly.peerId !== chunk.id) {
      assemblies.delete(id);
      return;
    }
    const prior = assembly.chunks.get(index);
    if (prior && (prior.length !== data.length || prior.some((byte, position) => byte !== data[position]))) {
      assemblies.delete(id);
      return;
    }
    assembly.chunks.set(index, data);
    if (assembly.chunks.size !== count) return;
    const raw = concat(Array.from({ length: count }, (_, part) => assembly!.chunks.get(part)!).filter(Boolean));
    assemblies.delete(id);
    if (raw.length > MAX_MESSAGE_BYTES || hex(await sha256(raw)) !== payloadDigest) return;
    if (seenMessageIds.size >= 1000) seenMessageIds.delete(seenMessageIds.values().next().value!);
    seenMessageIds.add(id);
    let envelope: unknown;
    try { envelope = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)); } catch { return; }
    if (!isSignedTransferOrAcknowledgment(envelope)) return;
    if (!await input.verifyIncomingEnvelope(envelope)) return;
    if (envelope && typeof envelope === "object" && !Array.isArray(envelope)) {
      await input.onVerifiedEnvelope(envelope as Record<string, unknown>, chunk.id);
    }
  }

  subscriptions.push(events.addListener("bleChunk", (chunk: NativeChunk) => { void receive(chunk).catch(() => undefined); }));

  return {
    capabilities: () => module.capabilities(),
    async discover(durationMs = 6000): Promise<NativeDevice[]> {
      if (!(await requestExaPayBlePermissions())) throw new Error("BLUETOOTH_PERMISSION_DENIED");
      const devices = new Map<string, NativeDevice>();
      const subscription = events.addListener("deviceFound", (device: NativeDevice) => {
        if (device && typeof device.id === "string") devices.set(device.id, device);
      });
      try {
        await module.startScan();
        await new Promise<void>((resolve) => setTimeout(resolve, Math.max(1000, Math.min(durationMs, 15000))));
      } finally {
        module.stopScan();
        subscription.remove();
      }
      return [...devices.values()];
    },
    async advertise() {
      if (!(await requestExaPayBlePermissions())) throw new Error("BLUETOOTH_PERMISSION_DENIED");
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => { subscription.remove(); reject(new Error("BLE_ADVERTISING_TIMEOUT")); }, 12000);
        const subscription = events.addListener("bleState", (state: Record<string, unknown>) => {
          if (state?.state === "advertising") { clearTimeout(timeout); subscription.remove(); resolve(); }
          if (["advertising_failed", "service_unavailable", "peripheral_unavailable"].includes(String(state?.state))) {
            clearTimeout(timeout); subscription.remove(); reject(new Error("BLE_ADVERTISING_FAILED"));
          }
        });
        void Promise.resolve().then(() => module.startAdvertising()).catch((error) => {
          clearTimeout(timeout); subscription.remove(); reject(error);
        });
      });
    },
    async connect(peerId: string, timeoutMs = 20000) {
      if (!(await requestExaPayBlePermissions())) throw new Error("BLUETOOTH_PERMISSION_DENIED");
      if (Platform.OS === "android" && module.bond && !await module.bond(peerId)) throw new Error("BLE_BOND_REQUIRED");
        activePeerId = peerId;
        return new Promise<void>(async (resolve, reject) => {
        const timeout = setTimeout(() => { subscription.remove(); reject(new Error("BLE_CONNECTION_TIMEOUT")); }, timeoutMs);
        const subscription = events.addListener("bleState", (state: Record<string, unknown>) => {
          if (state?.id !== peerId) return;
          if (state.state === "connected") {
            const maxBytes = peerWriteLimits.get(peerId) ?? 0;
            if (maxBytes < HEADER_BYTES + CHECKSUM_BYTES + 1) {
              clearTimeout(timeout); subscription.remove(); reject(new Error("BLE_PEER_MTU_TOO_SMALL_FOR_SIGNED_TRANSFER")); return;
            }
            clearTimeout(timeout); subscription.remove(); resolve();
          }
          if (["disconnected", "connect_failed", "service_unavailable"].includes(String(state.state))) {
            clearTimeout(timeout); subscription.remove(); reject(new Error("BLE_CONNECTION_FAILED"));
          }
        });
        try { await module.connect(peerId); } catch (error) { clearTimeout(timeout); subscription.remove(); reject(error); }
      });
    },
    async sendSignedEnvelope(envelope: Record<string, unknown>) {
      if (!isSignedTransferOrAcknowledgment(envelope)) throw new Error("BLE_SEND_REQUIRES_SIGNED_EXAPAY_PROTOCOL_EVIDENCE");
      const serialized = JSON.stringify(envelope);
      const payload = new TextEncoder().encode(serialized);
      if (payload.length === 0 || payload.length > MAX_MESSAGE_BYTES) throw new Error("BLE_MESSAGE_SIZE_INVALID");
      if (!activePeerId) throw new Error("BLE_PEER_NOT_CONNECTED");
      const maxFrameBytes = Math.min(MAX_FRAME_BYTES, peerWriteLimits.get(activePeerId) ?? 0);
      const chunkSize = Math.min(MAX_CHUNK_BYTES, maxFrameBytes - HEADER_BYTES - CHECKSUM_BYTES);
      if (chunkSize < 1) throw new Error("BLE_PEER_MTU_TOO_SMALL_FOR_SIGNED_TRANSFER");
      const id = await secureRandom(16);
      const digest = await sha256(payload);
      const count = Math.ceil(payload.length / chunkSize);
      for (let index = 0; index < count; index += 1) {
        const data = payload.slice(index * chunkSize, Math.min(payload.length, (index + 1) * chunkSize));
        const head = new Uint8Array(HEADER_BYTES);
        head.set([0x45, 0x58, 0x42, 0x31], 0); head.set(id, 4);
        head[20] = index >> 8; head[21] = index & 0xff;
        head[22] = count >> 8; head[23] = count & 0xff;
        head.set(digest, 24); head[56] = data.length >> 8; head[57] = data.length & 0xff;
        const unsigned = concat([head, data]);
        const frame = concat([unsigned, await sha256(unsigned)]);
        if (frame.length > MAX_FRAME_BYTES) throw new Error("BLE_FRAGMENT_EXCEEDS_GATT_LIMIT");
        const encoded = standardBase64(frame);
        const writeId = `${hex(id)}-${index}`;
        let acknowledged = false;
        for (let retry = 0; retry < 3 && !acknowledged; retry += 1) {
          const ack = new Promise<boolean>((resolve) => {
            let subscription: { remove: () => void };
            const timer = setTimeout(() => { subscription.remove(); resolve(false); }, 5000);
            subscription = events.addListener("bleWriteAck", (result: NativeWriteAck) => {
              if (result?.writeId !== writeId) return;
              clearTimeout(timer); subscription.remove(); resolve(result.ok === true);
            });
          });
          try { await module.sendChunk(encoded, writeId); acknowledged = await ack; } catch { acknowledged = false; }
        }
        if (!acknowledged) throw new Error("BLE_CHUNK_DELIVERY_UNCONFIRMED; retain the journal and recover using the original transfer ID.");
      }
      return { messageId: hex(id), payloadDigest: hex(digest), fragmentCount: count, asset: "SIMUSDT" as const };
    },
    disconnect: () => module.disconnect(),
    stopAdvertising: () => module.stopAdvertising(),
    dispose() { subscriptions.forEach((subscription) => subscription.remove()); assemblies.clear(); },
  };
}
