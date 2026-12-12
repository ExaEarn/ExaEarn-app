import { requireNativeModule } from "expo-modules-core";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";

import { getApiBaseUrl } from "../config/apiConfig";
import {
  classifyConnectivity,
  connectivityRetryDelay,
  initialConnectivitySnapshot,
  networkSignalFromNative,
  type ConnectivitySnapshot,
  type NetworkSignal,
} from "../services/connectivityModel";

type NativeConnectivityBridge = {
  getNetworkStatus?: () => Promise<unknown>;
  addListener?: (name: string, listener: (value: unknown) => void) => { remove: () => void };
};

class ConnectivityEngine {
  private snapshot: ConnectivitySnapshot = initialConnectivitySnapshot();
  private readonly listeners = new Set<(snapshot: ConnectivitySnapshot) => void>();
  private nativeSubscription: { remove: () => void } | null = null;
  private appStateSubscription: { remove: () => void } | null = null;
  private probeTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private abortController: AbortController | null = null;
  private nativeModule: NativeConnectivityBridge | null = null;
  private apiBaseUrl = "";
  private started = false;
  private failures = 0;
  private probing = false;

  subscribe(listener: (snapshot: ConnectivitySnapshot) => void) {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => this.listeners.delete(listener);
  }

  getSnapshot() { return this.snapshot; }

  start(apiBaseUrl: string) {
    this.apiBaseUrl = apiBaseUrl.replace(/\/+$/, "");
    if (this.started) return;
    this.started = true;

    if (Platform.OS === "web") {
      const target = globalThis as typeof globalThis & { addEventListener?: (name: string, listener: () => void) => void; removeEventListener?: (name: string, listener: () => void) => void; navigator?: { onLine?: boolean } };
      const onOnline = () => this.scheduleProbe(0, true);
      const onOffline = () => this.applyNetworkSignal({ connected: false, internetReachable: false });
      target.addEventListener?.("online", onOnline);
      target.addEventListener?.("offline", onOffline);
      this.webCleanup = () => {
        target.removeEventListener?.("online", onOnline);
        target.removeEventListener?.("offline", onOffline);
      };
      if (typeof target.navigator?.onLine === "boolean") {
        this.applyNetworkSignal({ connected: target.navigator.onLine, internetReachable: target.navigator.onLine });
      }
    } else {
      try {
        this.nativeModule = requireNativeModule<NativeConnectivityBridge>("ExaPayNative");
        this.nativeSubscription = this.nativeModule.addListener?.("connectivityChanged", (value) => this.onNativeSignal(value)) ?? null;
        void this.nativeModule.getNetworkStatus?.().then((value) => this.onNativeSignal(value)).catch(() => undefined);
      } catch {
        // Expo Go and older development builds lack the local module. The bounded API probe
        // still gives a conservative LIMITED state; it never grants a user session.
        this.nativeModule = null;
      }
    }

    this.appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void this.refreshNetworkSignal();
        this.scheduleProbe(0, true);
      }
    });
    this.scheduleProbe(0);
    this.schedulePoll(5_000);
  }

  private webCleanup: (() => void) | null = null;

  stop() {
    if (!this.started) return;
    this.started = false;
    this.nativeSubscription?.remove();
    this.nativeSubscription = null;
    this.appStateSubscription?.remove();
    this.appStateSubscription = null;
    this.webCleanup?.();
    this.webCleanup = null;
    if (this.probeTimer) clearTimeout(this.probeTimer);
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.abortController?.abort();
    this.probeTimer = null;
    this.pollTimer = null;
    this.debounceTimer = null;
    this.abortController = null;
    this.failures = 0;
    this.probing = false;
    this.publish(initialConnectivitySnapshot());
  }

  private onNativeSignal(value: unknown) {
    const signal = networkSignalFromNative(value);
    if (!signal) return;
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.applyNetworkSignal(signal);
    }, 250);
  }

  private applyNetworkSignal(network: NetworkSignal) {
    const wasOffline = this.snapshot.state === "OFFLINE";
    const reconnecting = wasOffline && network.connected !== false && network.internetReachable !== false;
    const networkChanged = network.connected !== this.snapshot.network.connected
      || network.internetReachable !== this.snapshot.network.internetReachable
      || network.transport !== this.snapshot.network.transport;
    const backendAvailable = network.connected === false || network.internetReachable === false
      ? null
      : networkChanged ? null : this.snapshot.backendAvailable;
    const state = classifyConnectivity({ network, backendAvailable, reconnecting });
    this.publish({ ...this.snapshot, state, network, backendAvailable });
    if (reconnecting || (network.connected !== false && network.internetReachable !== false && backendAvailable !== true)) {
      this.scheduleProbe(300, reconnecting);
    }
  }

  private async refreshNetworkSignal() {
    if (Platform.OS === "web") {
      const isOnline = (globalThis as typeof globalThis & { navigator?: { onLine?: boolean } }).navigator?.onLine;
      if (typeof isOnline === "boolean") this.applyNetworkSignal({ connected: isOnline, internetReachable: isOnline });
      return;
    }
    try {
      const value = await this.withTimeout(this.nativeModule?.getNetworkStatus?.() ?? Promise.resolve(null), 1_000);
      this.onNativeSignal(value);
    } catch {
      // Keep the last known transport signal and let the backend health probe decide.
    }
  }

  private scheduleProbe(delay: number, reconnecting = false) {
    if (!this.started) return;
    if (this.probeTimer) clearTimeout(this.probeTimer);
    if (reconnecting) this.publish({ ...this.snapshot, state: "RECONNECTING" });
    this.probeTimer = setTimeout(() => { void this.probeBackend(); }, Math.max(0, delay));
  }

  private async probeBackend() {
    if (!this.started || this.probing) return;
    if (this.snapshot.network.connected === false || this.snapshot.network.internetReachable === false) {
      this.publish({
        ...this.snapshot,
        state: classifyConnectivity({ network: this.snapshot.network, backendAvailable: null }),
        backendAvailable: null,
      });
      this.schedulePoll(15_000);
      return;
    }
    if (!this.apiBaseUrl) {
      this.publish({ ...this.snapshot, state: classifyConnectivity({ network: this.snapshot.network, backendAvailable: false }), backendAvailable: false, lastCheckedAt: Date.now() });
      this.failures += 1;
      this.schedulePoll(connectivityRetryDelay(this.failures - 1));
      return;
    }

    this.probing = true;
    this.abortController?.abort();
    const controller = new AbortController();
    this.abortController = controller;
    const timeout = setTimeout(() => controller.abort(), 15_000);
    let available = false;
    try {
      const response = await fetch(`${this.apiBaseUrl}/up`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      available = response.ok;
    } catch {
      available = false;
    } finally {
      clearTimeout(timeout);
      this.probing = false;
      if (this.abortController === controller) this.abortController = null;
    }
    if (!this.started) return;

    const priorState = this.snapshot.state;
    const state = classifyConnectivity({ network: this.snapshot.network, backendAvailable: available });
    const reconnectEpoch = state === "ONLINE" && priorState !== "ONLINE" ? this.snapshot.reconnectEpoch + 1 : this.snapshot.reconnectEpoch;
    this.publish({ ...this.snapshot, state, backendAvailable: available, lastCheckedAt: Date.now(), reconnectEpoch });
    this.failures = available ? 0 : this.failures + 1;
    this.schedulePoll(available ? 30_000 : connectivityRetryDelay(this.failures - 1));
  }

  private schedulePoll(delay: number) {
    if (!this.started) return;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = setTimeout(() => {
      void this.refreshNetworkSignal().finally(() => this.scheduleProbe(0));
    }, delay);
  }

  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error("NETWORK_STATE_TIMEOUT")), timeoutMs); }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private publish(snapshot: ConnectivitySnapshot) {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener(snapshot);
  }
}

const ConnectivityContext = createContext<ConnectivitySnapshot>(initialConnectivitySnapshot());
const connectivityEngine = new ConnectivityEngine();

export function ConnectivityProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(connectivityEngine.getSnapshot());
  const apiBaseUrl = getApiBaseUrl();
  useEffect(() => {
    const unsubscribe = connectivityEngine.subscribe(setSnapshot);
    connectivityEngine.start(apiBaseUrl);
    return () => {
      unsubscribe();
      connectivityEngine.stop();
    };
  }, [apiBaseUrl]);
  return <ConnectivityContext.Provider value={snapshot}>{children}</ConnectivityContext.Provider>;
}

export function useConnectivity() {
  return useContext(ConnectivityContext);
}
