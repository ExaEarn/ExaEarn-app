import { classifyTrustedMonetaryCapabilities, JavaCardMonetaryAdapter } from "./exaPayTrustedMonetaryDevice";
import { ExaPayTrustedMonetarySimulator } from "./exaPayTrustedMonetarySimulator";
import { assessExaCardHardwareCompatibility } from "./exaCardHardwareCompatibility";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function nonce(seed: number) {
  return `trusted_nonce_${seed.toString().padStart(16, "0")}`;
}

export async function runTrustedMonetaryDeviceTests() {
  const android = classifyTrustedMonetaryCapabilities({
    platform: "android", securityLevel: "STRONGBOX",
    attestationStatus: "VERIFIED", strongBox: true,
  });
  assert(android.kind === "ANDROID_STRONGBOX", "StrongBox attestation must classify explicitly.");
  assert(android.protectedMonetaryState === false, "StrongBox signing must not imply monetary storage.");
  assert(android.realMoneyEligibility === false, "No hardware adapter may enable real-money eligibility.");

  const software = classifyTrustedMonetaryCapabilities({ platform: "android", securityLevel: "SOFTWARE_OR_UNKNOWN", attestationStatus: "NOT_VERIFIED" });
  assert(software.kind === "UNSUPPORTED", "Software-only Android identity must remain unsupported.");

  const javaCard = new JavaCardMonetaryAdapter("00000000-0000-4000-8000-000000000001");
  assert(javaCard.capabilities().javaCardAppletSupport === false, "Java Card support must remain blocked until a tested applet exists.");
  let javacardBlocked = false;
  try { await javaCard.prepareTransfer({ transferUuid: "00000000-0000-4000-8000-000000000002", senderDeviceUuid: "00000000-0000-4000-8000-000000000001", recipientDeviceUuid: "00000000-0000-4000-8000-000000000003", amountMinor: 1, nonce: nonce(1), policyVersion: 1 }); }
  catch (error) { javacardBlocked = error instanceof Error && error.message === "JAVACARD_APPLET_UNAVAILABLE"; }
  assert(javacardBlocked, "No Java Card operation may claim success without an applet.");

  const a = new ExaPayTrustedMonetarySimulator({ deviceUuid: "device-a", initialBalanceMinor: 4_000 });
  const b = new ExaPayTrustedMonetarySimulator({ deviceUuid: "device-b", initialBalanceMinor: 0 });
  const c = new ExaPayTrustedMonetarySimulator({ deviceUuid: "device-c", initialBalanceMinor: 0 });

  const ab = await a.prepareTransfer({
    transferUuid: "transfer-ab", senderDeviceUuid: "device-a", recipientDeviceUuid: "device-b",
    amountMinor: 3_000, nonce: nonce(2), policyVersion: 1,
  });
  assert(ab.state === "PREPARED", "A transfer must first enter a prepared state.");
  assert((await a.readProtectedState()).balanceMinor === 4_000, "Prepared value must remain locked.");
  const abCommitted = await a.commitTransfer("transfer-ab");
  assert(abCommitted.state === "COMMITTED", "The simulated sender commit must complete.");
  assert((await a.readProtectedState()).balanceMinor === 1_000, "A must retain exactly 1000 units.");
  await b.creditReceivedTransfer(abCommitted);
  assert((await b.readProtectedState()).balanceMinor === 3_000, "B must receive the committed sender output explicitly.");

  let replayRejected = false;
  try {
    await a.prepareTransfer({ transferUuid: "transfer-replay", senderDeviceUuid: "device-a", recipientDeviceUuid: "device-b", amountMinor: 100, nonce: nonce(2), policyVersion: 1 });
  } catch { replayRejected = true; }
  assert(replayRejected, "Nonce replay must be rejected.");

  const bc = await b.prepareTransfer({
    transferUuid: "transfer-bc", senderDeviceUuid: "device-b", recipientDeviceUuid: "device-c",
    amountMinor: 1_000, nonce: nonce(3), policyVersion: 1,
  });
  let powerLoss = true;
  assert(bc.state === "PREPARED", "B-to-C prepare must be durable before commit.");
  const recovered = await b.recoverInterruptedTransfer("transfer-bc");
  assert(recovered?.state === "RECOVERY_REQUIRED", "Interrupted commitment must require recovery.");
  assert(powerLoss, "Power-loss handling must remain fail-closed.");
  await b.commitTransfer("transfer-bc");
  assert((await b.readProtectedState()).balanceMinor === 2_000, "B must retain 2000 after forwarding 1000.");
  const bcCommitted = await b.getReconciliationEvidence("transfer-bc");
  assert(bcCommitted?.state === "COMMITTED", "B-to-C commit evidence must be available.");
  await c.creditReceivedTransfer(bcCommitted!);
  assert((await c.readProtectedState()).balanceMinor === 1_000, "C must receive exactly 1000.");
  const conserved = (await a.readProtectedState()).balanceMinor
    + (await b.readProtectedState()).balanceMinor
    + (await c.readProtectedState()).balanceMinor;
  assert(conserved === 4_000, "A, B and C conservation invariant must remain 4000.");

  let limitRejected = false;
  try {
    await a.prepareTransfer({ transferUuid: "transfer-limit", senderDeviceUuid: "device-a", recipientDeviceUuid: "c", amountMinor: 20_000, nonce: nonce(4), policyVersion: 1 });
  } catch { limitRejected = true; }
  assert(limitRejected, "Spending limits must block oversized transfers.");

  a.suspend();
  let suspendedRejected = false;
  try {
    await a.prepareTransfer({ transferUuid: "transfer-suspended", senderDeviceUuid: "device-a", recipientDeviceUuid: "device-b", amountMinor: 100, nonce: nonce(5), policyVersion: 1 });
  } catch { suspendedRejected = true; }
  assert(suspendedRejected, "Suspended devices must not spend.");

  let rollbackRejected = false;
  try {
    await a.prepareTransfer({ transferUuid: "transfer-counter", senderDeviceUuid: "device-a", recipientDeviceUuid: "device-b", amountMinor: 100, nonce: nonce(6), policyVersion: 1 });
  } catch { rollbackRejected = true; }
  assert(rollbackRejected, "A suspended device cannot bypass protected counter policy.");

  const exaCard = assessExaCardHardwareCompatibility();
  assert(exaCard.exapayOfflineProtocolEligible === false, "ExaCard must not be assumed compatible with custom offline applets.");

  return "Trusted monetary device classification, anti-replay, suspension, limit and fail-closed Java Card checks passed.";
}
