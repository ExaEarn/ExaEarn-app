import type {
  ProtectedMonetaryOutput,
  ProtectedMonetaryState,
  TrustedMonetaryDevice,
  TrustedMonetaryDeviceCapabilities,
  TrustedTransferEvidence,
  TrustedTransferRequest,
} from "./exaPayTrustedMonetaryDevice";

type SimulatorPolicy = {
  version: number;
  maxStoredMinor: number;
  maxTransferMinor: number;
  maxTransactions: number;
  maxHops: number;
};

export type TrustSimulatorOptions = {
  deviceUuid: string;
  initialBalanceMinor: number;
  policy?: Partial<SimulatorPolicy>;
  suspension?: boolean;
};

export class ExaPayTrustedMonetarySimulator implements TrustedMonetaryDevice {
  private state: ProtectedMonetaryState;
  private readonly policy: SimulatorPolicy;
  private readonly prepared = new Map<string, TrustedTransferEvidence & { request: TrustedTransferRequest }>();
  private readonly committed = new Map<string, TrustedTransferEvidence>();
  private readonly seenNonces = new Set<string>();
  private suspended: boolean;
  private transactionCount = 0;

  constructor(options: TrustSimulatorOptions) {
    const policy: SimulatorPolicy = {
      version: options.policy?.version ?? 1,
      maxStoredMinor: options.policy?.maxStoredMinor ?? 10_000,
      maxTransferMinor: options.policy?.maxTransferMinor ?? 10_000,
      maxTransactions: options.policy?.maxTransactions ?? 100,
      maxHops: options.policy?.maxHops ?? 10,
    };
    this.policy = policy;
    this.suspended = options.suspension === true;
    const safeBalance = Number.isSafeInteger(options.initialBalanceMinor) && options.initialBalanceMinor >= 0
      ? options.initialBalanceMinor : 0;
    this.state = {
      balanceMinor: safeBalance,
      nextCounter: 1,
      outputs: [{
        outputUuid: `${options.deviceUuid}-root`,
        ownerDeviceUuid: options.deviceUuid,
        amountMinor: safeBalance,
        status: "available",
        lineageDigest: `simulation-root:${options.deviceUuid}:${safeBalance}`,
      }],
      recoveryRequired: false,
      status: this.suspended ? "SUSPENDED" : "READY",
    };
  }

  capabilities(): TrustedMonetaryDeviceCapabilities {
    return {
      kind: "SIMULATOR_ONLY", platform: "other" as "android",
      nonExportableSigning: false, attestedIdentity: false,
      protectedMonetaryState: true, atomicDebitCredit: true,
      monotonicCounter: true, antiRollback: false, antiCloning: false,
      javaCardAppletSupport: false, realMoneyEligibility: false,
      reason: "Test-only in-memory state. Not anti-rollback or hardware-enforced.",
    };
  }

  async readProtectedState(): Promise<ProtectedMonetaryState> {
    return JSON.parse(JSON.stringify(this.state)) as ProtectedMonetaryState;
  }

  async prepareTransfer(request: TrustedTransferRequest): Promise<TrustedTransferEvidence> {
    if (this.suspended || this.state.status === "SUSPENDED") throw new Error("DEVICE_SUSPENDED");
    if (this.state.recoveryRequired || this.state.status === "RECOVERY_REQUIRED") throw new Error("RECOVERY_REQUIRED");
    if (request.senderDeviceUuid !== this.state.outputs[0]?.ownerDeviceUuid) throw new Error("DEVICE_IDENTITY_MISMATCH");
    if (!Number.isSafeInteger(request.amountMinor) || request.amountMinor < 1) throw new Error("INVALID_AMOUNT");
    if (request.amountMinor > this.policy.maxTransferMinor) throw new Error("TRANSFER_LIMIT_EXCEEDED");
    if (request.amountMinor > this.state.balanceMinor) throw new Error("INSUFFICIENT_PROTECTED_VALUE");
    if (this.state.balanceMinor + request.amountMinor > this.policy.maxStoredMinor) throw new Error("STORED_VALUE_LIMIT_EXCEEDED");
    if (this.transactionCount >= this.policy.maxTransactions) throw new Error("TRANSACTION_LIMIT_EXCEEDED");
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(request.nonce)) throw new Error("INVALID_NONCE");
    if (this.seenNonces.has(request.nonce)) throw new Error("REPLAY_DETECTED");
    if (request.policyVersion !== this.policy.version) throw new Error("POLICY_VERSION_MISMATCH");
    if (this.committed.has(request.transferUuid)) throw new Error("TRANSFER_ALREADY_COMMITTED");

    this.seenNonces.add(request.nonce);
    const counter = this.state.nextCounter;
    const changeMinor = this.state.balanceMinor - request.amountMinor;
    const senderOutputUuid = `${request.senderDeviceUuid}-debit-${counter}`;
    const recipientOutputUuid = `${request.recipientDeviceUuid}-credit-${counter}`;
    const changeOutputUuid = changeMinor > 0 ? `${request.senderDeviceUuid}-change-${counter}` : null;
    const commitmentDigest = [
      "EXAEARN_TRUSTED_SIM_V1", request.transferUuid, request.senderDeviceUuid,
      request.recipientDeviceUuid, request.amountMinor, counter, request.nonce,
    ].join("|");
    const evidence: TrustedTransferEvidence = {
      transferUuid: request.transferUuid,
      counter,
      senderOutputUuid,
      recipientOutputUuid,
      changeOutputUuid,
      commitmentDigest,
      state: "PREPARED",
    };
    this.prepared.set(request.transferUuid, { ...evidence, request });
    const retainedOutput = this.state.outputs[0];
    retainedOutput.status = "reserved";
    this.state.recoveryRequired = true;
    this.state.status = "RECOVERY_REQUIRED";
    return evidence;
  }

  async commitTransfer(transferUuid: string): Promise<TrustedTransferEvidence> {
    if (this.committed.has(transferUuid)) return this.committed.get(transferUuid)!;
    const prepared = this.prepared.get(transferUuid);
    if (!prepared) throw new Error("PREPARED_TRANSFER_NOT_FOUND");
    if (prepared.request.policyVersion !== this.policy.version) throw new Error("POLICY_VERSION_MISMATCH");

    const changeMinor = this.state.balanceMinor - prepared.request.amountMinor;
    const retainedOutput = this.state.outputs[0];
    retainedOutput.status = "spent";
    const recipientOutput: ProtectedMonetaryOutput = {
      outputUuid: prepared.recipientOutputUuid,
      ownerDeviceUuid: prepared.request.recipientDeviceUuid,
      amountMinor: prepared.request.amountMinor,
      status: "available",
      lineageDigest: prepared.commitmentDigest,
    };
    const outputs = [recipientOutput];
    if (changeMinor > 0 && prepared.changeOutputUuid) {
      outputs.push({
        outputUuid: prepared.changeOutputUuid,
        ownerDeviceUuid: prepared.request.senderDeviceUuid,
        amountMinor: changeMinor,
        status: "available",
        lineageDigest: `${prepared.commitmentDigest}|change`,
      });
    }
    this.state = {
      balanceMinor: changeMinor,
      nextCounter: prepared.counter + 1,
      outputs,
      recoveryRequired: false,
      status: this.suspended ? "SUSPENDED" : "READY",
    };
    this.transactionCount += 1;
    const committed: TrustedTransferEvidence = {
      transferUuid: prepared.transferUuid,
      counter: prepared.counter,
      senderOutputUuid: prepared.senderOutputUuid,
      recipientOutputUuid: prepared.recipientOutputUuid,
      changeOutputUuid: prepared.changeOutputUuid,
      commitmentDigest: prepared.commitmentDigest,
      state: "COMMITTED",
    };
    this.committed.set(transferUuid, committed);
    this.prepared.delete(transferUuid);
    return committed;
  }

  async cancelPreparedTransfer(transferUuid: string): Promise<void> {
    const prepared = this.prepared.get(transferUuid);
    if (!prepared) return;
    const retained = this.state.outputs[0];
    if (retained) retained.status = "available";
    this.seenNonces.delete(prepared.request.nonce);
    this.prepared.delete(transferUuid);
    this.state.recoveryRequired = false;
    this.state.status = this.suspended ? "SUSPENDED" : "READY";
  }

  async recoverInterruptedTransfer(transferUuid: string): Promise<TrustedTransferEvidence | null> {
    const prepared = this.prepared.get(transferUuid);
    if (prepared) return { ...prepared, state: "RECOVERY_REQUIRED" };
    return this.committed.get(transferUuid) ?? null;
  }

  async getReconciliationEvidence(transferUuid: string): Promise<TrustedTransferEvidence | null> {
    return this.committed.get(transferUuid) ?? null;
  }

  async creditReceivedTransfer(evidence: TrustedTransferEvidence): Promise<void> {
    if (evidence.state !== "COMMITTED") throw new Error("RECIPIENT_COMMIT_REQUIRED");
    if (this.committed.has(evidence.transferUuid)) return;
    const prefix = `EXAEARN_TRUSTED_SIM_V1|${evidence.transferUuid}|`;
    if (!evidence.commitmentDigest.startsWith(prefix)) throw new Error("FORGED_COMMITMENT");
    const parts = evidence.commitmentDigest.split("|");
    const recipientUuid = parts[3];
    const amount = Number(parts[4]);
    if (recipientUuid !== this.state.outputs[0]?.ownerDeviceUuid && !this.state.outputs.length) {
      throw new Error("RECIPIENT_DEVICE_MISMATCH");
    }
    if (!Number.isSafeInteger(amount) || amount < 1) throw new Error("INVALID_RECEIVED_AMOUNT");
    const output: ProtectedMonetaryOutput = {
      outputUuid: evidence.recipientOutputUuid,
      ownerDeviceUuid: recipientUuid,
      amountMinor: amount,
      status: "available",
      lineageDigest: evidence.commitmentDigest,
    };
    this.state.outputs.push(output);
    this.state.balanceMinor += amount;
    this.committed.set(evidence.transferUuid, evidence);
  }

  suspend(): void {
    this.suspended = true;
    this.state.status = "SUSPENDED";
  }
}
