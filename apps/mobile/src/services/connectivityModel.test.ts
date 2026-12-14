import { canAttemptPublicAuthentication, classifyConnectivity, connectivityRetryDelay, isAuthenticatedApiRequestAllowed, networkSignalFromNative } from "./connectivityModel";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function runConnectivityModelTests() {
  assert(classifyConnectivity({ network: { connected: false, internetReachable: false }, backendAvailable: null }) === "OFFLINE", "No network must fail closed as offline.");
  assert(classifyConnectivity({ network: { connected: true, internetReachable: false }, backendAvailable: null }) === "LIMITED_CONNECTION", "A local network without internet is limited connectivity, not airplane/offline mode.");
  assert(classifyConnectivity({ network: { connected: true, internetReachable: true }, backendAvailable: false }) === "LIMITED_CONNECTION", "Internet reachability with an unavailable backend is limited, not online.");
  assert(classifyConnectivity({ network: { connected: true, internetReachable: true }, backendAvailable: true }) === "ONLINE", "Online requires reachable internet and backend.");
  assert(classifyConnectivity({ network: { connected: null, internetReachable: null }, backendAvailable: null }) === "INITIALIZING", "Unknown initial reachability remains initializing.");
  assert(classifyConnectivity({ network: { connected: true, internetReachable: true }, backendAvailable: true, reconnecting: true }) === "RECONNECTING", "Reconnection must not grant online authorization before revalidation.");
  assert(connectivityRetryDelay(0) === 5_000 && connectivityRetryDelay(1) === 10_000 && connectivityRetryDelay(99) === 60_000, "Retry backoff must be exponential and bounded.");
  assert(canAttemptPublicAuthentication("LIMITED_CONNECTION"), "Public sign-in may try the API when the network is up but the health probe is unavailable.");
  assert(!canAttemptPublicAuthentication("OFFLINE") && !canAttemptPublicAuthentication("RECONNECTING"), "Public sign-in must not bypass offline or reconnection states.");
  assert(networkSignalFromNative({ connected: true, internetReachable: true, transport: "wifi" })?.transport === "wifi", "Native network metadata should be parsed safely.");
  assert(networkSignalFromNative({ connected: "yes" }) === null, "Malformed native network state must be rejected.");
  assert(!isAuthenticatedApiRequestAllowed("OFFLINE", true, "verified"), "Connectivity never grants private API access while offline.");
  assert(!isAuthenticatedApiRequestAllowed("ONLINE", true, "offline_cached"), "A cached token must be server-validated before private API access.");
  assert(!isAuthenticatedApiRequestAllowed("ONLINE", true, "revalidating"), "Private API access must remain blocked during server revalidation.");
  assert(isAuthenticatedApiRequestAllowed("ONLINE", true, "verified"), "A verified online session may use private APIs.");
  return "Connectivity checks passed (state distinction, backend outage, sign-in retry during limited connectivity, reconnect gating, bounded backoff, native payload validation, private API authorization).";
}
