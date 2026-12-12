export type AutoLockSeconds = 0 | 30 | 60 | 300;

export type SecurityPreferences = {
  autoLockSeconds: AutoLockSeconds;
  biometricUnlock: boolean;
  hideBalances: boolean;
  privateNotifications: boolean;
  screenshotProtection: boolean;
};

const STORAGE_SCHEMA_VERSION = 2;

export const DEFAULT_SECURITY_PREFERENCES: SecurityPreferences = {
  autoLockSeconds: 300,
  biometricUnlock: false,
  hideBalances: false,
  privateNotifications: true,
  screenshotProtection: false,
};

function isAutoLockSeconds(value: unknown): value is AutoLockSeconds {
  return value === 0 || value === 30 || value === 60 || value === 300;
}

export function parseSecurityPreferences(value: string | null): SecurityPreferences {
  if (!value) return DEFAULT_SECURITY_PREFERENCES;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return DEFAULT_SECURITY_PREFERENCES;
    const stored = parsed as Partial<SecurityPreferences> & { schemaVersion?: number };
    const source = stored.schemaVersion === STORAGE_SCHEMA_VERSION
      ? stored
      : {
          ...stored,
          autoLockSeconds: stored.autoLockSeconds === 0
            ? DEFAULT_SECURITY_PREFERENCES.autoLockSeconds
            : stored.autoLockSeconds,
        };
    return {
      autoLockSeconds: isAutoLockSeconds(source.autoLockSeconds)
        ? source.autoLockSeconds
        : DEFAULT_SECURITY_PREFERENCES.autoLockSeconds,
      biometricUnlock: typeof source.biometricUnlock === "boolean"
        ? source.biometricUnlock
        : DEFAULT_SECURITY_PREFERENCES.biometricUnlock,
      hideBalances: typeof source.hideBalances === "boolean"
        ? source.hideBalances
        : DEFAULT_SECURITY_PREFERENCES.hideBalances,
      privateNotifications: typeof source.privateNotifications === "boolean"
        ? source.privateNotifications
        : DEFAULT_SECURITY_PREFERENCES.privateNotifications,
      screenshotProtection: typeof source.screenshotProtection === "boolean"
        ? source.screenshotProtection
        : DEFAULT_SECURITY_PREFERENCES.screenshotProtection,
    };
  } catch {
    return DEFAULT_SECURITY_PREFERENCES;
  }
}

export function serializeSecurityPreferences(preferences: SecurityPreferences) {
  return JSON.stringify({ ...preferences, schemaVersion: STORAGE_SCHEMA_VERSION });
}

export function isSensitiveInformationHidden(hiddenByPreference: boolean, override: boolean | null, screenshotNotice: boolean): boolean {
  return screenshotNotice || (override ?? hiddenByPreference);
}

export function nextSensitiveVisibilityOverride(hiddenByPreference: boolean, override: boolean | null, screenshotNotice: boolean): boolean | null {
  if (screenshotNotice) return override;
  return !(override ?? hiddenByPreference);
}
