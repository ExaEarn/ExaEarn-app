import {
  DEFAULT_SECURITY_PREFERENCES,
  isSensitiveInformationHidden,
  nextSensitiveVisibilityOverride,
  parseSecurityPreferences,
  serializeSecurityPreferences,
  type SecurityPreferences,
} from "./securityPreferencesModel";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function runSecurityPreferencesModelTests() {
  assert(DEFAULT_SECURITY_PREFERENCES.autoLockSeconds === 300, "The default app lock must not interrupt every app foreground.");

  const legacy = parseSecurityPreferences(JSON.stringify({
    autoLockSeconds: 0,
    biometricUnlock: false,
    hideBalances: true,
    privateNotifications: true,
    screenshotProtection: false,
  }));
  assert(legacy.autoLockSeconds === 300 && legacy.hideBalances, "Legacy default lock settings must migrate without changing unrelated preferences.");

  const explicitImmediate: SecurityPreferences = {
    ...DEFAULT_SECURITY_PREFERENCES,
    autoLockSeconds: 0,
  };
  const restored = parseSecurityPreferences(serializeSecurityPreferences(explicitImmediate));
  assert(restored.autoLockSeconds === 0, "A newly selected Immediate lock must survive secure preference reloads.");
  assert(parseSecurityPreferences("invalid").autoLockSeconds === 300, "Malformed preferences must use the safe non-interruptive default.");
  const hiddenByEye = nextSensitiveVisibilityOverride(false, null, false);
  assert(hiddenByEye === true && isSensitiveInformationHidden(false, hiddenByEye, false), "The eye control must hide balances when the preference is visible.");
  const revealedByEye = nextSensitiveVisibilityOverride(true, null, false);
  assert(revealedByEye === false && !isSensitiveInformationHidden(true, revealedByEye, false), "The eye control must reveal balances hidden by the security preference.");
  assert(isSensitiveInformationHidden(false, false, true), "Screenshot notices must continue to mask sensitive information.");
  return "Security preference and sensitive-visibility checks passed.";
}
