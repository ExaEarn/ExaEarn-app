import {
  DEFAULT_SECURITY_PREFERENCES,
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
  return "Security preference migration checks passed (5-minute default, legacy migration, explicit immediate setting).";
}
