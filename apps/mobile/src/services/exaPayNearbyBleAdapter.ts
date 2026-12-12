import { createExaPayNativeBleTransport, requestExaPayBlePermissions } from "./exaPayNativeBleTransport";
import { Platform } from "react-native";

export type NearbyTrustState = "unverified";
export type NearbyTransferState = "PREPARED" | "COMMITTED" | "PENDING_RECONCILIATION" | "FAILED" | "RECOVERY_REQUIRED" | "REJECTED";
export type NearbyDevice = {
  id: string; name: string; trust: NearbyTrustState; signalQuality: "Excellent" | "Good" | "Fair";
  isAvailable: boolean; source: "native_ble";
};
export type IncomingTransferRequest = {
  id: string; reference: string; amountMinor: number; senderDeviceId: string; senderName: string;
  method: "Bluetooth"; state: NearbyTransferState;
};
export type NearbyHistoryItem = {
  id: string; reference: string; amountMinor: number; title: string; state: NearbyTransferState; timestamp: string;
};
export type NearbyConnectionState = "disconnected" | "connecting" | "connected" | "failed";
export type NearbyDeviceAdapter = {
  getCapabilities: () => Promise<Record<string, unknown>>;
  startAdvertising: () => Promise<boolean>;
  stopAdvertising: () => boolean;
  discoverDevices: () => Promise<NearbyDevice[]>;
  requestBluetoothPermission: () => Promise<{ granted: boolean; status: "granted" | "denied" | "unsupported"; message: string }>;
  connectToDevice: (deviceId: string) => Promise<NearbyConnectionState>;
  disconnect: () => NearbyConnectionState;
  retryConnection: (deviceId: string) => Promise<NearbyConnectionState>;
  getIncomingRequest: () => IncomingTransferRequest | null;
  getHistory: () => NearbyHistoryItem[];
  authenticateIncomingRequest: (reference: string) => Promise<{ authenticated: false; simulation: false }>;
  acceptIncomingRequest: (reference: string) => Promise<{ state: "FAILED"; simulation: false; balanceCredited: false }>;
  rejectIncomingRequest: (reference: string) => Promise<{ state: "FAILED"; simulation: false; balanceCredited: false }>;
};

/** Live BLE discovery only. Payment processing is available exclusively through the signed journal protocol facade. */
export function createNearbyDeviceAdapter(): NearbyDeviceAdapter {
  let transport: ReturnType<typeof createExaPayNativeBleTransport> | null = null;
  let connectedId: string | null = null;
  const getTransport = () => transport ??= createExaPayNativeBleTransport({
    verifyIncomingEnvelope: async () => false,
    onVerifiedEnvelope: () => undefined,
  });
  return {
    async getCapabilities() {
      try { return await getTransport().capabilities(); }
      catch { return { platform: Platform.OS, bleAvailable: false, centralAvailable: false, peripheralAvailable: false }; }
    },
    async startAdvertising() {
      try { await getTransport().advertise(); return true; }
      catch { return false; }
    },
    stopAdvertising() {
      try { return getTransport().stopAdvertising(); }
      catch { return false; }
    },
    async discoverDevices() {
      let found;
      try { found = await getTransport().discover(6000); } catch { return []; }
      return found.map((device) => ({
        id: device.id,
        name: device.name || "Nearby ExaEarn device",
        trust: "unverified" as const,
        signalQuality: device.rssi >= -60 ? "Excellent" as const : device.rssi >= -78 ? "Good" as const : "Fair" as const,
        isAvailable: true,
        source: "native_ble" as const,
      }));
    },
    async requestBluetoothPermission() {
      try {
        const capabilities = await getTransport().capabilities();
        if (capabilities.bleAvailable !== true) {
          return { granted: false, status: "unsupported" as const, message: "Native BLE hardware/module is unavailable in this build. Use signed QR payment instead." };
        }
        const granted = await requestExaPayBlePermissions();
        return granted
          ? { granted: true, status: "granted" as const, message: "Bluetooth permission granted. Device identity and payment protocol still require signed verification." }
          : { granted: false, status: "denied" as const, message: "Bluetooth permission is required for nearby discovery; signed QR remains available." };
      } catch {
        return { granted: false, status: "unsupported" as const, message: "Native BLE is unavailable in this build. Use signed QR payment instead." };
      }
    },
    async connectToDevice(deviceId) {
      try {
        await getTransport().connect(deviceId);
        connectedId = deviceId;
        return "connected";
      } catch {
        connectedId = null;
        return "failed";
      }
    },
    disconnect() { try { getTransport().disconnect(); } catch { /* Native module absent. */ } connectedId = null; return "disconnected"; },
    retryConnection(deviceId) { return this.connectToDevice(deviceId); },
    getIncomingRequest: () => null,
    getHistory: () => [],
    authenticateIncomingRequest: async () => ({ authenticated: false, simulation: false }),
    acceptIncomingRequest: async () => ({ state: "FAILED", simulation: false, balanceCredited: false }),
    rejectIncomingRequest: async () => ({ state: "FAILED", simulation: false, balanceCredited: false }),
  };
}
