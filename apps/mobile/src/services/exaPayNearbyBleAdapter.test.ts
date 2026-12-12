import { createNearbyDeviceAdapter } from "./exaPayNearbyBleAdapter";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export async function runNearbyTransportFailClosedTests() {
  const adapter = createNearbyDeviceAdapter();
  const devices = await adapter.discoverDevices();
  const permission = await adapter.requestBluetoothPermission();
  assert(devices.length === 0, "Nearby must never show fabricated devices when native BLE is absent.");
  assert(!permission.granted && permission.status === "unsupported", "A build without native BLE must report unsupported.");
  assert((await adapter.getCapabilities()).bleAvailable === false, "BLE capabilities must report hardware/module absence.");
  assert((await adapter.startAdvertising()) === false, "BLE advertising must fail closed when the native module is absent.");
  assert(adapter.stopAdvertising() === false, "Stopping absent BLE advertising must not report success.");
  assert(adapter.getIncomingRequest() === null, "A build without native BLE must not fabricate incoming payment requests.");
  assert(adapter.getHistory().length === 0, "A build without native BLE must not fabricate transaction history.");
  assert((await adapter.authenticateIncomingRequest("reference")).authenticated === false, "BLE discovery alone cannot authenticate a payment.");
  assert((await adapter.acceptIncomingRequest("reference")).balanceCredited === false, "Unavailable transport cannot mark transfers as accepted or credited.");
  return "Nearby BLE absence fail-closed checks passed.";
}
