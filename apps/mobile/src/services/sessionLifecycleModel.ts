export type PreferredAuthenticationMethod = "password" | "passcode" | "passkey" | "biometric" | "device-pin";

type LockListener = () => void;
const lockListeners = new Set<LockListener>();

export function requestAppLock() {
  lockListeners.forEach((listener) => listener());
}

export function subscribeAppLock(listener: LockListener) {
  lockListeners.add(listener);
  return () => {
    lockListeners.delete(listener);
  };
}

export function shouldAutoLock(autoLockSeconds: number, elapsedSeconds: number) {
  return Number.isFinite(autoLockSeconds)
    && Number.isFinite(elapsedSeconds)
    && (autoLockSeconds === 0 || (autoLockSeconds > 0 && elapsedSeconds >= autoLockSeconds));
}

export function preferredMethodIsAvailable(method: PreferredAuthenticationMethod, capabilities: {
  passcodeEnrolled: boolean;
  passkeyEnrolled: boolean;
  biometricAvailable: boolean;
  deviceCredentialAvailable: boolean;
}) {
  switch (method) {
    case "password": return true;
    case "passcode": return capabilities.passcodeEnrolled;
    case "passkey": return capabilities.passkeyEnrolled;
    case "biometric": return capabilities.biometricAvailable;
    case "device-pin": return capabilities.deviceCredentialAvailable;
  }
}
