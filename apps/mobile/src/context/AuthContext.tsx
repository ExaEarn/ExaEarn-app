import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";

import { getApiBaseUrl } from "../config/apiConfig";
import { AppApiError } from "../errors/errorTypes";
import { appErrorFromException, parseRetryAfter } from "../errors/errorMessageRegistry";
import { canAttemptPublicAuthentication, isAuthenticatedApiRequestAllowed } from "../services/connectivityModel";
import {
  createSmartAccessDeviceProof,
  enrollNativePasscode,
  enrollSmartAccessDeviceKey,
  rememberSmartAccessIdentity,
  readRememberedSmartAccessIdentity,
  storeOfflineAuthorization,
  readOfflineAuthorization,
  rememberAccountIdentity,
  removeRememberedAccount,
} from "../services/smartAccessNativeCredential";
import { useConnectivity } from "./ConnectivityContext";

type ExaEarnUser = {
  id?: number | string;
  name?: string;
  email?: string;
  unique_user_id?: string;
  referral_code?: string;
  [key: string]: unknown;
};

type AuthResult = {
  success: boolean;
  message?: string;
};

export type SessionValidationState = "signed_out" | "revalidating" | "verified" | "offline_cached";

type RequestOptions = RequestInit & {
  headers?: Record<string, string>;
  timeoutMs?: number;
};

type AuthContextValue = {
  user: ExaEarnUser | null;
  token: string;
  apiBaseUrl: string;
  authReady: boolean;
  hasStoredSession: boolean;
  sessionValidationState: SessionValidationState;
  authLoading: boolean;
  authError: string;
  isGoogleAuthLoading: boolean;
  googleAuthError: string;
  isGoogleConfigured: boolean;
  request: <T = Record<string, unknown>>(path: string, options?: RequestOptions) => Promise<T>;
  requestPublic: <T = Record<string, unknown>>(path: string, options?: RequestOptions) => Promise<T>;
  retrySessionValidation: () => void;
  checkAccountAvailability: (details: {
    name: string;
    email: string;
    password: string;
    passwordConfirmation: string;
    referralCode?: string;
  }) => Promise<AuthResult & { exists?: boolean }>;
  login: (credentials: { email: string; password: string }) => Promise<AuthResult>;
  smartAccessPasscodeLogin: (credentials: { email: string; passcode: string }) => Promise<AuthResult>;
  forgotPassword: (email: string) => Promise<AuthResult>;
  resetPassword: (details: {
    email: string;
    token: string;
    password: string;
    passwordConfirmation: string;
  }) => Promise<AuthResult>;
  register: (details: {
    name: string;
    email: string;
    password: string;
    passwordConfirmation: string;
    referralCode?: string;
    dashboardPreferences?: Record<string, unknown>;
  }) => Promise<AuthResult>;
  logout: (options?: { retainTrustedDevice?: boolean; fullSignOut?: boolean }) => Promise<void>;
  removeAccount: (details: { password: string; twoFactorCode?: string }) => Promise<AuthResult>;
  startGoogleLogin: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const GOOGLE_UNAVAILABLE_MESSAGE = "Google login is not configured for the mobile web build yet.";
const AUTH_TOKEN_KEY = "exaearn.auth.token.v1";
const AUTH_STARTUP_STORAGE_TIMEOUT_MS = 2_500;
const API_REQUEST_TIMEOUT_MS = 12_000;
const PUBLIC_AUTH_REQUEST_TIMEOUT_MS = 30_000;
const PUBLIC_AUTH_PATHS = new Set([
  "/api/login",
  "/api/register",
  "/api/account/check",
  "/api/forgot-password",
  "/api/reset-password",
  "/api/logout",
  "/api/auth/smart-access/challenge",
  "/api/auth/smart-access/passcode/login",
]);
const AUTH_TOKEN_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

function getPayloadUser(payload: Record<string, unknown>): ExaEarnUser | null {
  const directUser = payload.user;
  const data = payload.data;

  if (directUser && typeof directUser === "object") {
    return directUser as ExaEarnUser;
  }

  if (data && typeof data === "object" && "user" in data) {
    const nestedUser = (data as { user?: unknown }).user;
    return nestedUser && typeof nestedUser === "object" ? (nestedUser as ExaEarnUser) : null;
  }

  return null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const connectivity = useConnectivity();
  const [user, setUser] = useState<ExaEarnUser | null>(null);
  const [token, setToken] = useState("");
  const [hasStoredSession, setHasStoredSession] = useState(false);
  const [sessionValidationState, setSessionValidationState] = useState<SessionValidationState>("signed_out");
  const [authReady, setAuthReady] = useState(Platform.OS === "web");
  const [authLoading, setAuthLoading] = useState(false);
  const [manualValidationEpoch, setManualValidationEpoch] = useState(0);
  const [authError, setAuthError] = useState("");
  const [isGoogleAuthLoading] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState("");
  const apiBaseUrl = getApiBaseUrl();
  const isGoogleConfigured = false;
  const validationAttemptEpoch = useRef<number | null>(null);
  const sessionValidationStateRef = useRef<SessionValidationState>("signed_out");

  const updateSessionValidationState = useCallback((next: SessionValidationState) => {
    sessionValidationStateRef.current = next;
    setSessionValidationState(next);
  }, []);

  const requestWithToken = useCallback(
    async <T,>(path: string, options: RequestOptions = {}, bearerToken = "") => {
      const normalizedBase = apiBaseUrl.replace(/\/+$/, "");
      const normalizedPath = path.startsWith("/") ? path : `/${path}`;
      const { headers: optionHeaders, timeoutMs, ...restOptions } = options;
      const requestTimeoutMs = timeoutMs ?? (PUBLIC_AUTH_PATHS.has(normalizedPath)
        ? PUBLIC_AUTH_REQUEST_TIMEOUT_MS
        : API_REQUEST_TIMEOUT_MS);
      const isFormData = typeof FormData !== "undefined" && restOptions.body instanceof FormData;

      const headers = {
        Accept: "application/json",
        ...(!isFormData ? { "Content-Type": "application/json" } : {}),
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
        ...(optionHeaders || {}),
      };

      let response: Response;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
      try {
        response = await fetch(`${normalizedBase}${normalizedPath}`, {
          ...restOptions,
          signal: controller.signal,
          headers,
        });
      } catch (error) {
        clearTimeout(timeout);
        const requestTimedOut = error instanceof Error && (error.name === "AbortError" || /timeout/i.test(error.name));
        const apiError = new AppApiError({ status: 0, backendCode: requestTimedOut ? "request_timeout" : "network_error", method: String(restOptions.method ?? "GET") });
        apiError.message = appErrorFromException(apiError).message;
        throw apiError;
      }

      let payload: Record<string, unknown> = {};
      try {
        payload = (await response.json()) as Record<string, unknown>;
      } catch {
        if (controller.signal.aborted) {
          const apiError = new AppApiError({ status: 0, backendCode: "request_timeout", method: String(restOptions.method ?? "GET") });
          apiError.message = appErrorFromException(apiError).message;
          throw apiError;
        }
        payload = {};
      } finally {
        clearTimeout(timeout);
      }

      if (!response.ok || payload.status === "error") {
        // Keep only allowlisted diagnostic fields. Raw backend text may contain PII or internal details.
        const safePayload = {
          ...(typeof payload.code === "string" ? { code: payload.code.slice(0, 80) } : {}),
          ...(typeof payload.error_code === "string" ? { error_code: payload.error_code.slice(0, 80) } : {}),
          ...(typeof payload.reference === "string" ? { reference: payload.reference.slice(0, 100) } : {}),
          ...(typeof payload.transaction_reference === "string" ? { transaction_reference: payload.transaction_reference.slice(0, 100) } : {}),
        };
        const apiError = new AppApiError({
          status: response.status,
          backendCode: typeof payload.code === "string" ? payload.code : typeof payload.error_code === "string" ? payload.error_code : undefined,
          retryAfterMs: parseRetryAfter(response.headers.get("Retry-After")),
          method: String(restOptions.method ?? "GET"),
          payload: safePayload,
        });
        apiError.message = appErrorFromException(apiError).message;
        throw apiError;
      }

      return payload as T;
    },
    [apiBaseUrl],
  );

  const request = useCallback(
    <T,>(path: string, options: RequestOptions = {}) => {
      const normalizedPath = path.startsWith("/") ? path : `/${path}`;
      const publicAuthPath = PUBLIC_AUTH_PATHS.has(normalizedPath);
      if (connectivity.state !== "ONLINE" && !(publicAuthPath && canAttemptPublicAuthentication(connectivity.state))) {
        const error = new AppApiError({ status: 0, backendCode: "network_error", method: String(options.method ?? "GET") });
        error.message = connectivity.state === "OFFLINE"
          ? "Connect to the internet and ExaEarn services before continuing."
          : "ExaEarn is checking its secure connection. Try again when the connection indicator is Online.";
        return Promise.reject(error);
      }
      if (!publicAuthPath && !isAuthenticatedApiRequestAllowed(connectivity.state, Boolean(token), sessionValidationStateRef.current)) {
        const error = new AppApiError({ status: 0, backendCode: "authentication_required", method: String(options.method ?? "GET") });
        error.message = "Your saved session is being verified. Retry after ExaEarn confirms your account and device with the server.";
        return Promise.reject(error);
      }
      return requestWithToken<T>(path, options, token);
    },
    [connectivity.state, requestWithToken, token],
  );

  const requestPublic = useCallback(
    <T,>(path: string, options: RequestOptions = {}) => {
      const normalizedPath = path.startsWith("/") ? path : `/${path}`;
      const routePath = normalizedPath.split("?")[0];
      const method = String(options.method ?? "GET").toUpperCase();
      const publicGuidelineGet = method === "GET" && (
        [
          "/api/v1/trading-guidelines/categories",
          "/api/v1/trading-guidelines/articles",
          "/api/v1/trading-guidelines/search",
          "/api/v1/trading-guidelines/faqs",
          "/api/v1/trading-guidelines/announcements",
          "/api/v1/trading-guidelines/fees-and-limits",
          "/api/v1/trading-guidelines/merchant-requirements",
        ].includes(routePath)
        || /^\/api\/v1\/trading-guidelines\/articles\/[^/]+$/.test(routePath)
      );
      const publicMarketGet = method === "GET" && [
        "/api/v1/market/tickers",
        "/api/v1/market/reference-tickers",
      ].includes(routePath);
      if (method !== "GET" || (!["/api/p2p/meta", "/api/p2p/ads"].includes(routePath) && !publicGuidelineGet && !publicMarketGet)) {
        return Promise.reject(new Error("This public request is not available."));
      }
      if (connectivity.state !== "ONLINE") {
        const error = new AppApiError({ status: 0, backendCode: "network_error", method });
        error.message = connectivity.state === "OFFLINE"
          ? "Connect to the internet and ExaEarn services before continuing."
          : "ExaEarn is checking its secure connection. Try again when the connection indicator is Online.";
        return Promise.reject(error);
      }
      const bearerToken = sessionValidationStateRef.current === "verified" ? token : "";
      return requestWithToken<T>(path, options, bearerToken);
    },
    [connectivity.state, requestWithToken, token],
  );

  const retrySessionValidation = useCallback(() => {
    if (!token || !authReady) return;
    setManualValidationEpoch((current) => current + 1);
  }, [authReady, token]);

  const establishSession = useCallback(async (nextToken: string, nextUser: ExaEarnUser | null) => {
    if (!nextToken || !nextUser) {
      throw new Error("The authentication service did not return a valid session.");
    }

    if (Platform.OS !== "web") {
      let storageError: unknown;
      try {
        if (!(await SecureStore.isAvailableAsync())) {
          throw new Error("OS-backed secure storage is unavailable.");
        }
        await SecureStore.setItemAsync(AUTH_TOKEN_KEY, nextToken, AUTH_TOKEN_OPTIONS);
        const rememberedEmail = typeof nextUser.email === "string" ? nextUser.email : "";
        const accountId = String(nextUser.unique_user_id || nextUser.id || "");
        if (rememberedEmail && accountId) {
          await rememberAccountIdentity(rememberedEmail, accountId);
          try {
            const challengePayload = await requestWithToken<Record<string, unknown>>("/api/auth/smart-access/challenge", {
              method: "POST",
              body: JSON.stringify({ email: rememberedEmail, purpose: "enrollment" }),
            });
            const challenge = typeof challengePayload.challenge === "string" ? challengePayload.challenge : "";
            if (challenge) {
              const device = await enrollSmartAccessDeviceKey(accountId, challenge);
              await requestWithToken("/api/auth/smart-access/device/enroll", {
                method: "POST",
                body: JSON.stringify({
                  public_key_pem: device.publicKeyPem,
                  public_key_digest: device.publicKeyDigest,
                  security_level: device.securityLevel,
                  challenge: device.challenge,
                  challenge_signature: device.challengeSignature,
                  attestation_format: device.attestationFormat,
                  attestation: device.attestation,
                }),
              }, nextToken);
              if (device.attestationFormat) {
                const publicKeyPayload = await requestWithToken<Record<string, unknown>>("/api/auth/smart-access/offline/public-key", { method: "GET" }, nextToken);
                const publicKeyPem = typeof publicKeyPayload.public_key_pem === "string" ? publicKeyPayload.public_key_pem : "";
                if (publicKeyPem) {
                  const environmentDigest = await Crypto.digestStringAsync(
                    Crypto.CryptoDigestAlgorithm.SHA256,
                    `EXAEARN|${Platform.OS}|${accountId}|v1`,
                    { encoding: Crypto.CryptoEncoding.HEX },
                  );
                  const offlinePayload = await requestWithToken<Record<string, unknown>>("/api/auth/smart-access/offline/authorize", {
                    method: "POST",
                    body: JSON.stringify({
                      device_key_digest: device.publicKeyDigest,
                      environment_digest: environmentDigest,
                      capabilities: ["application", "offline_session", "simusdt_simulation"],
                    }),
                  }, nextToken);
                  const authorization = offlinePayload.authorization as { payload?: string; signature?: string } | undefined;
                  if (authorization?.payload && authorization.signature) {
                    await storeOfflineAuthorization(publicKeyPem, authorization.payload, authorization.signature);
                  }
                }
              }
            }
          } catch {
            // Password authentication remains authoritative; native quick login stays disabled if enrollment fails.
          }
        }
      } catch (error) {
        storageError = error;
      }

      if (storageError) {
        try {
          await requestWithToken("/api/logout", { method: "POST" }, nextToken);
        } catch {
          throw new Error("Secure storage is unavailable and the new server session could not be revoked. Contact support or revoke it from another signed-in device.");
        }
        throw new Error("Secure storage is unavailable; sign-in was not completed.");
      }
    }

    setToken(nextToken);
    setUser(nextUser);
    setHasStoredSession(true);
    validationAttemptEpoch.current = connectivity.reconnectEpoch;
    updateSessionValidationState("verified");
    setAuthError("");
  }, [connectivity.reconnectEpoch, requestWithToken, updateSessionValidationState]);

  useEffect(() => {
    let active = true;

    async function withStartupTimeout<T>(promise: Promise<T>): Promise<T> {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          promise,
          new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error("Secure session storage timed out.")), AUTH_STARTUP_STORAGE_TIMEOUT_MS); }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    async function restoreSession() {
      try {
        if (Platform.OS === "web") return;
        if (!(await withStartupTimeout(SecureStore.isAvailableAsync()))) {
          if (active) setAuthError("OS-backed secure storage is unavailable. Sign in will not be persisted on this device.");
          return;
        }

        const storedToken = await withStartupTimeout(SecureStore.getItemAsync(AUTH_TOKEN_KEY, AUTH_TOKEN_OPTIONS));
        if (!storedToken) return;
        if (active) {
          setToken(storedToken);
          setHasStoredSession(true);
          updateSessionValidationState("offline_cached");
        }
      } catch (error) {
        if (active) {
          setAuthError(error instanceof Error ? error.message : "The saved account session could not be restored.");
        }
      } finally {
        if (active) setAuthReady(true);
      }
    }

    void restoreSession();
    return () => {
      active = false;
    };
  }, [requestWithToken, updateSessionValidationState]);

  useEffect(() => {
    if (!authReady || !token) {
      if (!token) updateSessionValidationState("signed_out");
      return;
    }
    if (connectivity.state !== "ONLINE") {
      updateSessionValidationState("offline_cached");
      return;
    }
    if (validationAttemptEpoch.current === connectivity.reconnectEpoch && sessionValidationStateRef.current === "verified") return;

    const epoch = connectivity.reconnectEpoch;
    validationAttemptEpoch.current = epoch;
    updateSessionValidationState("revalidating");
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const validateSavedSession = async (attempt: number) => {
      try {
        const payload = await requestWithToken<Record<string, unknown>>("/api/user", { method: "GET" }, token);
        const restoredUser = getPayloadUser(payload);
        if (!restoredUser) throw new Error("The account service did not confirm the saved session.");
        if (!active) return;
        setUser(restoredUser);
        setHasStoredSession(true);
        setAuthError("");
        updateSessionValidationState("verified");
      } catch (error) {
        if (!active) return;
        const status = (error as Error & { status?: number }).status;
        if (status === 401 || status === 419) {
          try {
            if (Platform.OS !== "web") await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY, AUTH_TOKEN_OPTIONS);
          } catch {
            setAuthError("The server rejected this session, but its local copy could not be removed. Sign in again after resolving secure storage.");
          }
          setToken("");
          setUser(null);
          setHasStoredSession(false);
          updateSessionValidationState("signed_out");
          setAuthError("Your saved session is no longer valid. Sign in again to continue.");
          return;
        }
        setHasStoredSession(true);
        updateSessionValidationState("offline_cached");
        // Retry only this idempotent session-status GET, never financial mutations.
        if (attempt < 3) {
          const requestedDelay = (error as Error & { retryAfterMs?: number }).retryAfterMs;
          const delay = typeof requestedDelay === "number" && Number.isFinite(requestedDelay)
            ? Math.min(60_000, Math.max(1_000, requestedDelay))
            : Math.min(30_000, 2_000 * (2 ** attempt));
          retryTimer = setTimeout(() => { void validateSavedSession(attempt + 1); }, delay);
        }
      }
    };
    void validateSavedSession(0);

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [authReady, connectivity.reconnectEpoch, connectivity.state, manualValidationEpoch, requestWithToken, token, updateSessionValidationState]);

  useEffect(() => {
    if (connectivity.state !== "ONLINE" || !token || !user) return;
    const accountId = String(user.unique_user_id || user.id || "");
    if (!accountId) return;
    let active = true;
    const renew = async () => {
      const authorization = await readOfflineAuthorization(accountId);
      if (!authorization) return;
      const expiresAt = typeof authorization.payload.expires_at === "string" ? Date.parse(authorization.payload.expires_at) : 0;
      if (!Number.isFinite(expiresAt) || expiresAt - Date.now() > 10 * 60 * 1000) return;
      const authorizationUuid = typeof authorization.payload.authorization_uuid === "string"
        ? authorization.payload.authorization_uuid
        : "";
      if (!authorizationUuid) return;
      try {
        const publicKeyPayload = await request<Record<string, unknown>>("/api/auth/smart-access/offline/public-key", { method: "GET" });
        const renewed = await request<{ authorization?: { payload?: string; signature?: string } }>("/api/auth/smart-access/offline/renew", {
          method: "POST",
          body: JSON.stringify({ authorization_uuid: authorizationUuid }),
        });
        const publicKeyPem = typeof publicKeyPayload.public_key_pem === "string" ? publicKeyPayload.public_key_pem : "";
        if (active && publicKeyPem && renewed.authorization?.payload && renewed.authorization.signature) {
          await storeOfflineAuthorization(publicKeyPem, renewed.authorization.payload, renewed.authorization.signature);
        }
      } catch {
        // Renewal failure leaves the existing authorization usable until its signed expiry.
      }
    };
    void renew();
    const interval = setInterval(() => { void renew(); }, 5 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [connectivity.state, request, token, user]);

  const startGoogleLogin = useCallback(() => {
    setGoogleAuthError(GOOGLE_UNAVAILABLE_MESSAGE);
  }, []);

  const login = useCallback(
    async ({ email, password }: { email: string; password: string }) => {
      setAuthError("");
      setGoogleAuthError("");
      setAuthLoading(true);
      try {
        const payload = await request<Record<string, unknown>>("/api/login", {
          method: "POST",
          body: JSON.stringify({
            email,
            password,
            device_name: `exaearn-${Platform.OS}`,
          }),
        });

        const succeeded = payload.success === true || payload.status === "success";
        if (!succeeded) {
          const message = String(payload.message || "Login failed.");
          setAuthError(message);
          return { success: false, message };
        }

        const nextToken = typeof payload.token === "string" ? payload.token : "";
        const nextUser = getPayloadUser(payload);
        await establishSession(nextToken, nextUser);
        return { success: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Login failed.";
        setAuthError(message);
        return { success: false, message };
      } finally {
        setAuthLoading(false);
      }
    },
    [establishSession, request],
  );

  const smartAccessPasscodeLogin = useCallback(
    async ({ email, passcode }: { email: string; passcode: string }) => {
      setAuthError("");
      setAuthLoading(true);
      try {
        const identity = await readRememberedSmartAccessIdentity();
        if (!identity || identity.email !== email.trim().toLowerCase()) {
          throw new Error("This device has no enrolled Smart Access identity.");
        }
        const challengePayload = await requestWithToken<Record<string, unknown>>("/api/auth/smart-access/challenge", {
          method: "POST",
          body: JSON.stringify({ email }),
        });
        const challenge = typeof challengePayload.challenge === "string" ? challengePayload.challenge : "";
        if (!challenge) throw new Error("The Smart Access challenge could not be issued.");
        const proof = await createSmartAccessDeviceProof(identity.accountId, challenge);
        const payload = await request<Record<string, unknown>>("/api/auth/smart-access/passcode/login", {
          method: "POST",
          body: JSON.stringify({
            email,
            passcode,
            challenge,
            challenge_signature: proof.signature,
            public_key_digest: proof.publicKeyDigest,
            device_name: `exaearn-${Platform.OS}`,
          }),
        });
        const succeeded = payload.success === true;
        if (!succeeded) {
          const message = String(payload.message || "Smart Access login failed.");
          setAuthError(message);
          return { success: false, message };
        }
        const nextToken = typeof payload.token === "string" ? payload.token : "";
        const nextUser = getPayloadUser(payload);
        await establishSession(nextToken, nextUser);
        const accountId = String(nextUser?.unique_user_id || nextUser?.id || "");
        if (accountId) {
          try {
            await enrollNativePasscode(accountId, passcode);
          } catch (error) {
            setAuthError(error instanceof Error ? error.message : "Server sign-in succeeded, but native passcode storage was unavailable.");
          }
        }
        return { success: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Smart Access login failed.";
        setAuthError(message);
        return { success: false, message };
      } finally {
        setAuthLoading(false);
      }
    },
    [establishSession, request],
  );

  const checkAccountAvailability = useCallback(
    async ({
      name,
      email,
      password,
      passwordConfirmation,
      referralCode,
    }: {
      name: string;
      email: string;
      password: string;
      passwordConfirmation: string;
      referralCode?: string;
    }) => {
      setAuthError("");
      setAuthLoading(true);
      try {
        const payload = await request<Record<string, unknown>>("/api/account/check", {
          method: "POST",
          body: JSON.stringify({
            name,
            email,
            password,
            password_confirmation: passwordConfirmation,
            referral_code: referralCode || undefined,
            validate_credentials: true,
          }),
        });

        const succeeded = payload.success === true || payload.status === "success";
        const exists = Boolean(payload.exists);
        const message = String(payload.message || "");
        if (!succeeded || exists) {
          setAuthError(message || "Account details could not be accepted.");
          return { success: false, exists, message };
        }

        return { success: true, exists: false, message };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to verify account.";
        const status = (error as Error & { status?: number }).status;
        setAuthError(message);
        return { success: false, exists: status === 409, message };
      } finally {
        setAuthLoading(false);
      }
    },
    [request],
  );

  const register = useCallback(
    async ({
      name,
      email,
      password,
      passwordConfirmation,
      referralCode,
      dashboardPreferences,
    }: {
      name: string;
      email: string;
      password: string;
      passwordConfirmation: string;
      referralCode?: string;
      dashboardPreferences?: Record<string, unknown>;
    }) => {
      setAuthError("");
      setGoogleAuthError("");
      setAuthLoading(true);
      try {
        const payload = await request<Record<string, unknown>>("/api/register", {
          method: "POST",
          body: JSON.stringify({
            name,
            email,
            password,
            password_confirmation: passwordConfirmation,
            referral_code: referralCode || undefined,
            dashboard_preferences: dashboardPreferences,
          }),
        });

        const succeeded = payload.success === true || payload.status === "success";
        if (!succeeded) {
          const message = String(payload.message || "Registration failed.");
          setAuthError(message);
          return { success: false, message };
        }

        const nextToken = typeof payload.token === "string" ? payload.token : "";
        const nextUser = getPayloadUser(payload);
        await establishSession(nextToken, nextUser);
        return { success: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Registration failed.";
        setAuthError(message);
        return { success: false, message };
      } finally {
        setAuthLoading(false);
      }
    },
    [establishSession, request],
  );

  const forgotPassword = useCallback(
    async (email: string) => {
      setAuthError("");
      setAuthLoading(true);
      try {
        const payload = await request<Record<string, unknown>>("/api/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email: email.trim().toLowerCase() }),
        });
        if (payload.status !== "ok" && payload.success !== true) {
          const message = typeof payload.message === "string" ? payload.message : "Unable to send reset instructions.";
          setAuthError(message);
          return { success: false, message };
        }
        return { success: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to send reset instructions.";
        setAuthError(message);
        return { success: false, message };
      } finally {
        setAuthLoading(false);
      }
    },
    [request],
  );

  const resetPassword = useCallback(
    async ({ email, token: resetToken, password, passwordConfirmation }: {
      email: string;
      token: string;
      password: string;
      passwordConfirmation: string;
    }) => {
      setAuthError("");
      setAuthLoading(true);
      try {
        const payload = await request<Record<string, unknown>>("/api/reset-password", {
          method: "POST",
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            token: resetToken.trim(),
            password,
            password_confirmation: passwordConfirmation,
          }),
        });
        if (payload.status !== "ok" && payload.success !== true) {
          const message = typeof payload.message === "string" ? payload.message : "Unable to reset your password.";
          setAuthError(message);
          return { success: false, message };
        }
        return { success: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to reset your password.";
        setAuthError(message);
        return { success: false, message };
      } finally {
        setAuthLoading(false);
      }
    },
    [request],
  );

  const logout = useCallback(async (options: { retainTrustedDevice?: boolean; fullSignOut?: boolean } = {}) => {
    let logoutError = "";
    try {
      if (token) {
        await request("/api/auth/smart-access/sign-out", {
          method: "POST",
          body: JSON.stringify({
            retain_trusted_device: options.retainTrustedDevice === true,
            full_sign_out: options.fullSignOut === true,
          }),
        });
      }
    } catch (error) {
      logoutError = error instanceof Error ? error.message : "The server session could not be revoked.";
    } finally {
      if (Platform.OS !== "web") {
        try {
          await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY, AUTH_TOKEN_OPTIONS);
        } catch {
          logoutError = "Signed out in this app, but the saved session could not be removed from secure device storage.";
        }
      }
      setUser(null);
      setToken("");
      setHasStoredSession(false);
      validationAttemptEpoch.current = null;
      updateSessionValidationState("signed_out");
      setAuthError(logoutError);
      setGoogleAuthError("");
    }
  }, [request, token, updateSessionValidationState]);

  const removeAccount = useCallback(
    async ({ password, twoFactorCode }: { password: string; twoFactorCode?: string }) => {
      setAuthError("");
      try {
        const accountId = String(user?.unique_user_id || user?.id || "");
        await request("/api/auth/smart-access/remove-account", {
          method: "POST",
          body: JSON.stringify({
            password,
            two_factor_code: twoFactorCode || undefined,
            confirmation: "REMOVE_ACCOUNT",
          }),
        });
        if (Platform.OS !== "web" && accountId) await removeRememberedAccount(accountId);
        setUser(null);
        setToken("");
        setHasStoredSession(false);
        validationAttemptEpoch.current = null;
        updateSessionValidationState("signed_out");
        if (Platform.OS !== "web") {
          await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY, AUTH_TOKEN_OPTIONS);
        }
        return { success: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Account removal failed.";
        setAuthError(message);
        return { success: false, message };
      }
    },
    [request, updateSessionValidationState, user],
  );

  const value = useMemo(
    () => ({
      user,
      token,
      apiBaseUrl,
      authReady,
      hasStoredSession,
      sessionValidationState,
      authLoading,
      authError,
      isGoogleAuthLoading,
      googleAuthError,
      isGoogleConfigured,
      request,
      requestPublic,
      retrySessionValidation,
      checkAccountAvailability,
      login,
      smartAccessPasscodeLogin,
      forgotPassword,
      resetPassword,
      register,
      logout,
      removeAccount,
      startGoogleLogin,
    }),
    [
      apiBaseUrl,
      authReady,
      hasStoredSession,
      sessionValidationState,
      authError,
      authLoading,
      forgotPassword,
      checkAccountAvailability,
      googleAuthError,
      isGoogleAuthLoading,
      isGoogleConfigured,
      login,
      smartAccessPasscodeLogin,
      logout,
      request,
      requestPublic,
      retrySessionValidation,
      resetPassword,
      register,
      startGoogleLogin,
      removeAccount,
      token,
      user,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
}
