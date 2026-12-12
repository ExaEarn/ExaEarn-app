export type SmartAccessMethod = "passkey" | "biometric" | "device-pin" | "password";

export const SMART_ACCESS_PASSCODE_LENGTH = 7;

export function authEntryRoute(
  hasStoredSession: boolean,
  smartAccessRequested = false,
): "smart_access" | "login_signup" {
  return hasStoredSession && smartAccessRequested ? "smart_access" : "login_signup";
}

export function visibleSmartAccessMethods(offline: boolean): SmartAccessMethod[] {
  return offline
    ? ["biometric", "device-pin"]
    : ["biometric", "device-pin", "password"];
}

export function smartAccessPasscodeIndicators(digitCount: number): boolean[] {
  const bounded = Number.isFinite(digitCount) ? Math.max(0, Math.min(SMART_ACCESS_PASSCODE_LENGTH, Math.floor(digitCount))) : 0;
  return Array.from({ length: SMART_ACCESS_PASSCODE_LENGTH }, (_, index) => index < bounded);
}

/** Only the existing password endpoint is authorized to establish a session in Phase 1. */
export function smartAccessMethodCanCreateSession(method: SmartAccessMethod): boolean {
  return method === "password";
}

export type LocalPasscodeLockout = {
  failedAttempts: number;
  lockedUntilEpochMs: number | null;
};

export function evaluateLocalPasscodeLockout(
  state: LocalPasscodeLockout,
  nowEpochMs: number,
): { allowed: boolean; failedAttempts: number; lockedUntilEpochMs: number | null } {
  const failedAttempts = Number.isFinite(state.failedAttempts)
    ? Math.max(0, Math.min(5, Math.floor(state.failedAttempts)))
    : 0;
  const lockedUntil = typeof state.lockedUntilEpochMs === "number" && Number.isFinite(state.lockedUntilEpochMs)
    ? state.lockedUntilEpochMs
    : null;
  if (lockedUntil !== null && lockedUntil > nowEpochMs) {
    return { allowed: false, failedAttempts: 5, lockedUntilEpochMs: lockedUntil };
  }
  return { allowed: true, failedAttempts: lockedUntil !== null ? 0 : failedAttempts, lockedUntilEpochMs: null };
}

export function recordLocalPasscodeFailure(
  state: LocalPasscodeLockout,
  nowEpochMs: number,
): LocalPasscodeLockout {
  const failedAttempts = Number.isFinite(state.failedAttempts)
    ? Math.max(0, Math.min(5, Math.floor(state.failedAttempts)))
    : 0;
  const nextAttempts = Math.min(5, failedAttempts + 1);
  return {
    failedAttempts: nextAttempts,
    lockedUntilEpochMs: nextAttempts >= 5 ? nowEpochMs + 15 * 60 * 1000 : null,
  };
}

export type IndependentExaPayPaymentAuthorization = {
  asset: "SIMUSDT";
  offlinePaymentAuthorized: boolean;
  verifiedDeviceTrust: boolean;
  provisionedValueVerified: boolean;
  transactionAuthenticated: boolean;
  spendingLimitValid: boolean;
  riskPolicyValid: boolean;
  authorizationUuid: string;
  expiresAtEpochMs: number;
};

export type IndependentExaPayPaymentAuthorizationResult =
  | { authorized: true; reason: "AUTHORIZED" }
  | { authorized: false; reason: "PAYMENT_AUTHORIZATION_EXPIRED"
      | "PAYMENT_AUTHORIZATION_INCOMPLETE"
      | "PAYMENT_AUTHORIZATION_INVALID_ASSET"
      | "PAYMENT_AUTHORIZATION_INVALID_ID" };

/** Independent from app login/session and cached balance state. */
export function evaluateIndependentExaPayPaymentAuthorization(
  authorization: IndependentExaPayPaymentAuthorization | null | undefined,
  nowEpochMs = Date.now(),
): IndependentExaPayPaymentAuthorizationResult {
  if (!authorization) {
    return { authorized: false, reason: "PAYMENT_AUTHORIZATION_INCOMPLETE" };
  }
  if (authorization.asset !== "SIMUSDT") {
    return { authorized: false, reason: "PAYMENT_AUTHORIZATION_INVALID_ASSET" };
  }
  if (!/^[A-Za-z0-9_-]{16,160}$/.test(authorization.authorizationUuid)) {
    return { authorized: false, reason: "PAYMENT_AUTHORIZATION_INVALID_ID" };
  }
  if (!Number.isSafeInteger(authorization.expiresAtEpochMs)
    || authorization.expiresAtEpochMs <= nowEpochMs) {
    return { authorized: false, reason: "PAYMENT_AUTHORIZATION_EXPIRED" };
  }
  if (!authorization.offlinePaymentAuthorized
    || !authorization.verifiedDeviceTrust
    || !authorization.provisionedValueVerified
    || !authorization.transactionAuthenticated
    || !authorization.spendingLimitValid
    || !authorization.riskPolicyValid) {
    return { authorized: false, reason: "PAYMENT_AUTHORIZATION_INCOMPLETE" };
  }
  return { authorized: true, reason: "AUTHORIZED" };
}
