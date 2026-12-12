export type TrustedMonetaryDeviceKind =
  | "SIMULATOR_ONLY"
  | "ANDROID_KEYSTORE"
  | "ANDROID_STRONGBOX"
  | "IOS_SECURE_ENCLAVE"
  | "JAVA_CARD"
  | "VENDOR_SECURE_ELEMENT"
  | "UNSUPPORTED";

export type TrustedMonetaryDeviceCapabilities = {
  kind: TrustedMonetaryDeviceKind;
  platform: "android" | "ios" | "web" | "other";
  nonExportableSigning: boolean;
  attestedIdentity: boolean;
  protectedMonetaryState: boolean;
  atomicDebitCredit: boolean;
  monotonicCounter: boolean;
  antiRollback: boolean;
  antiCloning: boolean;
  javaCardAppletSupport: boolean;
  realMoneyEligibility: false;
  reason: string;
};

export type ProtectedMonetaryOutput = {
  outputUuid: string;
  ownerDeviceUuid: string;
  amountMinor: number;
  status: "available" | "reserved" | "spent";
  lineageDigest: string;
};

export type ProtectedMonetaryState = {
  balanceMinor: number;
  nextCounter: number;
  outputs: ProtectedMonetaryOutput[];
  recoveryRequired: boolean;
  status: "READY" | "RECOVERY_REQUIRED" | "SUSPENDED";
};

export type TrustedTransferRequest = {
  transferUuid: string;
  senderDeviceUuid: string;
  recipientDeviceUuid: string;
  amountMinor: number;
  nonce: string;
  policyVersion: number;
};

export type TrustedTransferEvidence = {
  transferUuid: string;
  counter: number;
  senderOutputUuid: string;
  recipientOutputUuid: string;
  changeOutputUuid: string | null;
  commitmentDigest: string;
  state: "PREPARED" | "COMMITTED" | "RECOVERY_REQUIRED";
};

export interface TrustedMonetaryDevice {
  capabilities(): TrustedMonetaryDeviceCapabilities;
  readProtectedState(): Promise<ProtectedMonetaryState>;
  prepareTransfer(request: TrustedTransferRequest): Promise<TrustedTransferEvidence>;
  commitTransfer(transferUuid: string): Promise<TrustedTransferEvidence>;
  cancelPreparedTransfer(transferUuid: string): Promise<void>;
  recoverInterruptedTransfer(transferUuid: string): Promise<TrustedTransferEvidence | null>;
  getReconciliationEvidence(transferUuid: string): Promise<TrustedTransferEvidence | null>;
}

export type HardwareCapabilityEvidence = {
  platform: "android" | "ios" | "other";
  securityLevel?: string;
  attestationFormat?: string;
  attestationStatus?: "UNSUPPORTED" | "NOT_VERIFIED" | "VERIFIED" | "REJECTED";
  strongBox?: boolean;
  secureEnclave?: boolean;
  appAttest?: boolean;
  javaCardAdapter?: boolean;
};

export function classifyTrustedMonetaryCapabilities(input: HardwareCapabilityEvidence): TrustedMonetaryDeviceCapabilities {
  if (input.platform === "android") {
    const strongBox = input.strongBox === true;
    const attested = input.attestationStatus === "VERIFIED" &&
      (input.securityLevel === "STRONGBOX" || input.securityLevel === "TEE");
    if (strongBox && attested) {
      return {
        kind: "ANDROID_STRONGBOX", platform: "android", nonExportableSigning: true,
        attestedIdentity: true, protectedMonetaryState: false, atomicDebitCredit: false,
        monotonicCounter: false, antiRollback: false, antiCloning: true,
        javaCardAppletSupport: false, realMoneyEligibility: false,
        reason: "StrongBox protects signing keys only; no programmable monetary ledger has been verified.",
      };
    }
    if (attested) {
      return {
        kind: "ANDROID_KEYSTORE", platform: "android", nonExportableSigning: true,
        attestedIdentity: true, protectedMonetaryState: false, atomicDebitCredit: false,
        monotonicCounter: false, antiRollback: false, antiCloning: true,
        javaCardAppletSupport: false, realMoneyEligibility: false,
        reason: "Android hardware-backed signing is verified, but protected monetary storage is unverified.",
      };
    }
  }
  if (input.platform === "ios") {
    if (input.secureEnclave === true && input.appAttest === true) {
      return {
        kind: "IOS_SECURE_ENCLAVE", platform: "ios", nonExportableSigning: true,
        attestedIdentity: input.attestationStatus === "VERIFIED",
        protectedMonetaryState: false, atomicDebitCredit: false,
        monotonicCounter: false, antiRollback: false, antiCloning: true,
        javaCardAppletSupport: false, realMoneyEligibility: false,
        reason: "Secure Enclave/App Attest is not a third-party programmable monetary secure element.",
      };
    }
  }
  return {
    kind: "UNSUPPORTED", platform: input.platform, nonExportableSigning: false,
    attestedIdentity: false, protectedMonetaryState: false, atomicDebitCredit: false,
    monotonicCounter: false, antiRollback: false, antiCloning: false,
    javaCardAppletSupport: false, realMoneyEligibility: false,
    reason: "No verified trusted monetary capability was supplied.",
  };
}

export class JavaCardMonetaryAdapter implements TrustedMonetaryDevice {
  private readonly deviceUuid: string;
  constructor(deviceUuid: string) { this.deviceUuid = deviceUuid; }
  capabilities(): TrustedMonetaryDeviceCapabilities {
    return {
      kind: "JAVA_CARD", platform: "other",
      nonExportableSigning: false, attestedIdentity: false,
      protectedMonetaryState: false, atomicDebitCredit: false,
      monotonicCounter: false, antiRollback: false, antiCloning: false,
      javaCardAppletSupport: false, realMoneyEligibility: false,
      reason: "Java Card hardware and applet deployment must be supplied by a compatible, tested reader/device.",
    };
  }
  async readProtectedState(): Promise<ProtectedMonetaryState> {
    return { balanceMinor: 0, nextCounter: 1, outputs: [], recoveryRequired: true, status: "RECOVERY_REQUIRED" };
  }
  async prepareTransfer(_request: TrustedTransferRequest): Promise<TrustedTransferEvidence> { throw new Error("JAVACARD_APPLET_UNAVAILABLE"); }
  async commitTransfer(_transferUuid: string): Promise<TrustedTransferEvidence> { throw new Error("JAVACARD_APPLET_UNAVAILABLE"); }
  async cancelPreparedTransfer(_transferUuid: string): Promise<void> { throw new Error("JAVACARD_APPLET_UNAVAILABLE"); }
  async recoverInterruptedTransfer(_transferUuid: string): Promise<TrustedTransferEvidence | null> { return null; }
  async getReconciliationEvidence(_transferUuid: string): Promise<TrustedTransferEvidence | null> { return null; }
}
