import {
  authEntryRoute,
  smartAccessMethodCanCreateSession,
  smartAccessPasscodeIndicators,
  visibleSmartAccessMethods,
  evaluateLocalPasscodeLockout,
  recordLocalPasscodeFailure,
  evaluateIndependentExaPayPaymentAuthorization,
  type LocalPasscodeLockout,
} from "./smartAccessModel";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function runSmartAccessModelTests() {
  assert(authEntryRoute(true) === "login_signup", "Stored sessions should restore normally without a mandatory Smart Access prompt.");
  assert(authEntryRoute(true, true) === "smart_access", "Returning users may explicitly choose Smart Access.");
  assert(authEntryRoute(false, true) === "login_signup", "Smart Access must not appear without a stored enrolled session.");
  assert(authEntryRoute(false) === "login_signup", "New users should enter through existing login/signup.");
  const indicators = smartAccessPasscodeIndicators(3);
  assert(indicators.length === 7 && indicators.filter(Boolean).length === 3, "Passcode UI must always show seven correctly masked positions.");
  assert(smartAccessPasscodeIndicators(99).length === 7 && smartAccessPasscodeIndicators(-1).every((filled) => !filled), "Passcode mask count must be bounded.");
  assert(visibleSmartAccessMethods(true).every((method) => method === "biometric" || method === "device-pin"), "Offline mode must hide network-dependent methods.");
  assert(visibleSmartAccessMethods(false).includes("password") && !visibleSmartAccessMethods(false).includes("passkey"), "Online mode must expose supported account methods and keep passkeys disabled until backend contracts exist.");
  assert(smartAccessMethodCanCreateSession("password"), "Existing password login remains the session authority.");
  assert(!(["passkey", "biometric", "device-pin"] as const).some(smartAccessMethodCanCreateSession), "Unconfigured local methods must never establish a session.");
  const now = 1_800_000_000_000;
  let lockout: LocalPasscodeLockout = { failedAttempts: 0, lockedUntilEpochMs: null };
  for (let attempt = 0; attempt < 5; attempt += 1) lockout = recordLocalPasscodeFailure(lockout, now);
  assert(lockout.failedAttempts === 5 && lockout.lockedUntilEpochMs === now + 15 * 60 * 1000, "Local native passcode failures must persist a 15-minute lockout.");
  assert(!evaluateLocalPasscodeLockout(lockout, now + 1).allowed, "A persistent local lockout must reject attempts.");
  assert(evaluateLocalPasscodeLockout(lockout, now + 15 * 60 * 1000 + 1).allowed, "A local lockout must expire after 15 minutes.");
  const completeAuthorization = {
    asset: "SIMUSDT" as const,
    offlinePaymentAuthorized: true,
    verifiedDeviceTrust: true,
    provisionedValueVerified: true,
    transactionAuthenticated: true,
    spendingLimitValid: true,
    riskPolicyValid: true,
    authorizationUuid: "offline-payment-auth-0001",
    expiresAtEpochMs: now + 60_000,
  };
  assert(evaluateIndependentExaPayPaymentAuthorization(completeAuthorization, now).authorized,
    "A complete independent SIMUSDT payment authorization must pass.");
  assert(!evaluateIndependentExaPayPaymentAuthorization({ ...completeAuthorization, provisionedValueVerified: false }, now).authorized,
    "Cached app authentication and balance never substitute for independent payment authorization.");
  assert(!evaluateIndependentExaPayPaymentAuthorization(completeAuthorization, now + 60_001).authorized,
    "Independent payment authorization must expire.");
  return "Smart Access model checks passed (7-digit masking, online/offline method visibility, password-only session authorization, independent payment authorization).";
}
