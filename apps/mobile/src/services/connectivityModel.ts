export type ConnectivityState = "INITIALIZING" | "ONLINE" | "LIMITED_CONNECTION" | "OFFLINE" | "RECONNECTING";

export type NetworkSignal = {
  connected: boolean | null;
  internetReachable: boolean | null;
  transport?: string;
};

export type ConnectivitySnapshot = {
  state: ConnectivityState;
  network: NetworkSignal;
  backendAvailable: boolean | null;
  lastCheckedAt: number | null;
  reconnectEpoch: number;
};

export function initialConnectivitySnapshot(): ConnectivitySnapshot {
  return {
    state: "INITIALIZING",
    network: { connected: null, internetReachable: null },
    backendAvailable: null,
    lastCheckedAt: null,
    reconnectEpoch: 0,
  };
}

export function classifyConnectivity(input: {
  network: NetworkSignal;
  backendAvailable: boolean | null;
  reconnecting?: boolean;
}): ConnectivityState {
  if (input.reconnecting) return "RECONNECTING";
  if (input.network.connected === false) return "OFFLINE";
  if (input.network.connected === true && input.network.internetReachable === false) return "LIMITED_CONNECTION";
  if (input.backendAvailable === true) return "ONLINE";
  if (input.backendAvailable === null && input.network.connected === null) return "INITIALIZING";
  return "LIMITED_CONNECTION";
}

export function connectivityRetryDelay(failureCount: number): number {
  const safeCount = Number.isFinite(failureCount) ? Math.max(0, Math.floor(failureCount)) : 0;
  return Math.min(60_000, 5_000 * (2 ** Math.min(safeCount, 4)));
}

export function canAttemptPublicAuthentication(connectionState: ConnectivityState): boolean {
  return connectionState === "ONLINE" || connectionState === "LIMITED_CONNECTION";
}

export function networkSignalFromNative(value: unknown): NetworkSignal | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.connected !== "boolean") return null;
  return {
    connected: record.connected,
    internetReachable: typeof record.internetReachable === "boolean" ? record.internetReachable : null,
    ...(typeof record.transport === "string" ? { transport: record.transport.slice(0, 32) } : {}),
  };
}

/** Cached credentials alone never authorize private APIs; online server validation must complete first. */
export function isAuthenticatedApiRequestAllowed(
  connectionState: ConnectivityState,
  hasStoredToken: boolean,
  sessionValidationState: string,
): boolean {
  return connectionState === "ONLINE" && (!hasStoredToken || sessionValidationState === "verified");
}
