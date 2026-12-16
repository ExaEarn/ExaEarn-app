import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useWebSocketConnection } from "../services/webSocketService";
import { getApiBaseUrl, isDemoAuthEnabled, isLocalApiPreview } from "../config/apiConfig";
import { primeCsrfCookie, readXsrfHeader } from "../../../../packages/auth/src/csrf.js";
import SupportWidget from "../components/support/SupportWidget.jsx";
import { readDemoUsers, writeDemoUsers } from "../services/previewDemoAccounts.js";

const AuthContext = createContext(null);
const API_UNREACHABLE_MESSAGE = "Unable to reach the API. Check that the backend is running.";
const API_NOT_CONFIGURED_MESSAGE = "API URL is not configured. Set VITE_API_URL or /env.js to your deployed Laravel backend URL.";
const API_TIMEOUT_MESSAGE = "The request took too long. Please try again.";

async function hashDemoPassword(password, salt) {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure preview password hashing is unavailable in this browser.");
  }
  const encoder = new TextEncoder();
  const importedKey = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derived = await globalThis.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: encoder.encode(salt),
      iterations: 100_000,
      hash: "SHA-256",
    },
    importedKey,
    256,
  );
  return Array.from(new Uint8Array(derived), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function createDemoPassword(password) {
  const saltBytes = globalThis.crypto?.getRandomValues
    ? globalThis.crypto.getRandomValues(new Uint8Array(16))
    : null;
  if (!saltBytes) {
    throw new Error("Secure preview password hashing is unavailable in this browser.");
  }
  const salt = Array.from(saltBytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return {
    passwordSalt: salt,
    passwordHash: await hashDemoPassword(password, salt),
  };
}

async function verifyDemoPassword(demoUser, password) {
  if (!demoUser?.passwordSalt || !demoUser?.passwordHash) return false;
  const candidateHash = await hashDemoPassword(password, demoUser.passwordSalt);
  return candidateHash === demoUser.passwordHash;
}

function isPreviewFallbackError(error) {
  return error?.message === API_UNREACHABLE_MESSAGE || error?.message === API_TIMEOUT_MESSAGE;
}

function createDemoUser({ name, email }) {
  return {
    id: `demo-${Date.now()}`,
    name: name?.trim() || email,
    email: email?.trim().toLowerCase(),
    picture: "",
    demo: true,
  };
}

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState("");
  const isGoogleAuthLoading = false;
  const [googleAuthError, setGoogleAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const [supportWidgetHidden, setSupportWidgetHidden] = useState(true);
  const [pendingLegalSession, setPendingLegalSession] = useState(null);

  const apiBaseUrl = getApiBaseUrl();
  const demoAuthEnabled = isDemoAuthEnabled();
  const localApiPreview = isLocalApiPreview();

  // Google OAuth currently has no server-side identity exchange endpoint. Keep it disabled rather than
  // treating a Google profile response as an ExaEarn-authenticated account.
  const isGoogleConfigured = false;

  useEffect(() => {
    try {
      localStorage.removeItem("exaearn_auth_token");
      localStorage.removeItem("exaearn_auth_user");
      localStorage.removeItem("exaearn_demo_users");
    } catch {
      // ignore localStorage failures
    }
  }, []);

  useWebSocketConnection(apiBaseUrl, user?.id);

  const request = useCallback(
    async (path, options = {}) => {
      const normalizedBase = apiBaseUrl.endsWith("/") ? apiBaseUrl.slice(0, -1) : apiBaseUrl;
      const normalizedPath = path.startsWith("/") ? path : `/${path}`;
      if (!normalizedBase) {
        throw new Error(API_NOT_CONFIGURED_MESSAGE);
      }
      const requestUrl = `${normalizedBase}${normalizedPath}`;

      const { headers: optionHeaders, timeoutMs = localApiPreview ? 30000 : (apiBaseUrl.includes("127.0.0.1") || apiBaseUrl.includes("localhost") ? 60000 : 15000), signal: externalSignal, ...restOptions } = options || {};
      const method = String(restOptions.method || "GET").toUpperCase();

      const headers = {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(optionHeaders || {}),
      };

      if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
        let xsrfHeaders = readXsrfHeader();
        if (!xsrfHeaders["X-XSRF-TOKEN"]) {
          await primeCsrfCookie(normalizedBase);
          xsrfHeaders = readXsrfHeader();
        }
        Object.assign(headers, xsrfHeaders);
      }

      if (restOptions.body && typeof FormData !== "undefined" && restOptions.body instanceof FormData) {
        delete headers["Content-Type"];
      }

      const controller = new AbortController();
      const abortSignal = externalSignal || controller.signal;
      const timeoutId = timeoutMs > 0 ? window.setTimeout(() => controller.abort(), timeoutMs) : null;

      let response;
      try {
        response = await fetch(requestUrl, {
          ...restOptions,
          headers,
          signal: abortSignal,
          credentials: 'include',
        });
      } catch (error) {
        if (timeoutId) window.clearTimeout(timeoutId);
        if (error?.name === "AbortError") {
          throw new Error(API_TIMEOUT_MESSAGE);
        }
        throw new Error(API_UNREACHABLE_MESSAGE);
      }

      if (timeoutId) window.clearTimeout(timeoutId);

      let payload = {};
      try {
        payload = await response.json();
      } catch {
        payload = {};
      }

      if (!response.ok || payload?.status === "error") {
        const message = payload?.message || `Request failed (${response.status})`;
        const error = new Error(message);
        error.status = response.status;
        error.code = payload?.code || "";
        error.payload = payload;
        throw error;
      }

      return payload;
    },
    [apiBaseUrl, localApiPreview, token]
  );

  const fetchMe = useCallback(async () => {
    if (demoAuthEnabled && token.startsWith("demo-local-")) {
      setAuthReady(true);
      return;
    }

    try {
      const payload = await request("/api/user", { method: "GET" });
      const nextUser = payload.user ?? payload.data?.user ?? null;
      if (nextUser) {
        let requiredDocuments = [];
        try {
          const legal = await request("/api/v1/legal/acceptance-required", { method: "GET" });
          requiredDocuments = Array.isArray(legal.data) ? legal.data : [];
        } catch {
          // Keep access available if the legal acceptance service is temporarily unavailable;
          // legal acceptance is checked again at the next successful sign-in.
        }
        if (requiredDocuments.length) {
          setPendingLegalSession({ user: nextUser, token, documents: requiredDocuments });
          setUser(null);
        } else {
          setPendingLegalSession(null);
          setUser(nextUser);
        }
      }
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        setUser(null);
        setToken("");
      } else {
        // A cached profile is not proof of a current authenticated session.
        setUser(null);
      }
    } finally {
      setAuthReady(true);
    }
  }, [demoAuthEnabled, request, token]);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  const startGoogleLogin = useCallback(() => {
    setGoogleAuthError("Google sign-in is unavailable until ExaEarn Identity verifies the account server-side.");
  }, []);

  const login = useCallback(
    async ({ email, password, twoFactorCode }) => {
      setAuthError("");
      setAuthLoading(true);
      try {
        if (demoAuthEnabled && !apiBaseUrl) {
          const normalizedEmail = email.trim().toLowerCase();
          const demoUser = readDemoUsers().find((item) => item.email === normalizedEmail);
          if (!demoUser || !(await verifyDemoPassword(demoUser, password))) {
            setAuthError("No preview account found for this email. Please sign up first.");
            return { success: false };
          }

          const { passwordSalt: _passwordSalt, passwordHash: _passwordHash, ...safeUser } = demoUser;
          setUser(safeUser);
          setToken(`demo-local-${Date.now()}`);
          setAuthReady(true);
          return { success: true };
        }

        const payload = await request("/api/login", {
          method: "POST",
          body: JSON.stringify({ email, password, two_factor_code: twoFactorCode || undefined }),
          timeoutMs: localApiPreview ? 30000 : 45000,
        });

        const succeeded = payload.success === true || payload.status === "success";
        if (!succeeded) {
          setAuthError(payload.message || "Login failed.");
          return { success: false };
        }

        const legalDocuments = Array.isArray(payload.legal_acceptance_required) ? payload.legal_acceptance_required : [];
        if (legalDocuments.length) {
          setPendingLegalSession({ user: payload.user ?? payload.data?.user ?? null, token: payload.token || "", documents: legalDocuments });
          setUser(null);
          setAuthReady(true);
          return { success: false, requiresLegalAcceptance: true, legalDocuments };
        }

        if (payload.user || payload.data?.user) {
          setUser(payload.user ?? payload.data.user);
        } else {
          await fetchMe();
        }

        setAuthReady(true);
        return { success: true };
      } catch (error) {
        if (demoAuthEnabled && isPreviewFallbackError(error)) {
          const normalizedEmail = email.trim().toLowerCase();
          const demoUser = readDemoUsers().find((item) => item.email === normalizedEmail);
          if (demoUser && await verifyDemoPassword(demoUser, password)) {
            const { passwordSalt: _passwordSalt, passwordHash: _passwordHash, ...safeUser } = demoUser;
            setUser(safeUser);
            setToken(`demo-local-${Date.now()}`);
            setAuthReady(true);
            return { success: true };
          }
        }

        setAuthError(error.message || "Login failed.");
        return { success: false, code: error.code || "", requiresTwoFactor: error.code === "2FA_REQUIRED" };
      } finally {
        setAuthLoading(false);
      }
    },
    [apiBaseUrl, demoAuthEnabled, fetchMe, localApiPreview, request]
  );

  const acceptLegalDocuments = useCallback(async () => {
    if (!pendingLegalSession?.documents?.length) return { success: false, message: "There are no pending legal documents." };
    setAuthError("");
    setAuthLoading(true);
    try {
      const payload = await request("/api/v1/legal/accept", {
        method: "POST",
        headers: pendingLegalSession.token ? { Authorization: `Bearer ${pendingLegalSession.token}` } : {},
        body: JSON.stringify({ accept: true, versions: pendingLegalSession.documents.map((document) => document.id) }),
      });
      if (payload.success === false) throw new Error(payload.message || "Unable to record legal acceptance.");
      setUser(pendingLegalSession.user);
      setToken(pendingLegalSession.token);
      setPendingLegalSession(null);
      setAuthReady(true);
      return { success: true };
    } catch (error) {
      setAuthError(error.message || "Unable to record legal acceptance.");
      return { success: false, message: error.message || "Unable to record legal acceptance." };
    } finally {
      setAuthLoading(false);
    }
  }, [pendingLegalSession, request]);

  const requiredLegalForRegistration = useCallback(async (region = "GLOBAL") => {
    const payload = await request(`/api/v1/public/legal/required-for-registration?region=${encodeURIComponent(region)}`, { method: "GET" });
    return Array.isArray(payload.data) ? payload.data : [];
  }, [request]);

  const checkAccountAvailability = useCallback(
    async ({ name, email, password, passwordConfirmation, referralCode, validateCredentials = false }) => {
      setAuthError("");
      setAuthLoading(true);
      try {
        if (demoAuthEnabled && !apiBaseUrl) {
          const normalizedEmail = email.trim().toLowerCase();
          const exists = readDemoUsers().some((item) => item.email === normalizedEmail);
          return {
            success: true,
            exists,
            message: exists ? "Preview account already exists. Please login." : "",
          };
        }

        const payload = await request("/api/account/check", {
          method: "POST",
          body: JSON.stringify({
            email,
            ...(validateCredentials
              ? {
                  validate_credentials: true,
                  name,
                  password,
                  password_confirmation: passwordConfirmation,
                  referral_code: referralCode || undefined,
                }
              : {}),
          }),
          timeoutMs: localApiPreview ? 30000 : 45000,
        });

        return {
          success: payload.success === true || payload.status === "success",
          exists: Boolean(payload.exists),
          message: payload.message || "",
        };
      } catch (error) {
        if (demoAuthEnabled && isPreviewFallbackError(error)) {
          const normalizedEmail = email.trim().toLowerCase();
          const exists = readDemoUsers().some((item) => item.email === normalizedEmail);
          return {
            success: true,
            exists,
            message: exists ? "Preview account already exists. Please login." : "",
          };
        }

        const accountExists = error.code === "ACCOUNT_EXISTS" || error.status === 409;
        const message = error.message || "Unable to verify account.";
        setAuthError(message);
        return { success: false, exists: accountExists, message, code: error.code || "" };
      } finally {
        setAuthLoading(false);
      }
    },
    [apiBaseUrl, demoAuthEnabled, localApiPreview, request]
  );

  const register = useCallback(
    async ({ name, email, country, password, passwordConfirmation, referralCode, dashboardPreferences, legalAcceptances, legalConsent }) => {
      setAuthError("");
      setAuthLoading(true);
      try {
        if (demoAuthEnabled && !apiBaseUrl) {
          const normalizedEmail = email.trim().toLowerCase();
          const demoUsers = readDemoUsers();
          if (demoUsers.some((item) => item.email === normalizedEmail)) {
            setAuthError("Account already exists. Please login.");
            return { success: false };
          }

          const safeUser = createDemoUser({ name, email: normalizedEmail });
          const passwordCredential = await createDemoPassword(password);
          writeDemoUsers([...demoUsers, { ...safeUser, ...passwordCredential }]);
          setUser(safeUser);
          setToken(`demo-local-${Date.now()}`);
          setAuthReady(true);
          return { success: true };
        }

        const payload = await request("/api/register", {
          method: "POST",
          body: JSON.stringify({
            name,
            email,
            country: country || undefined,
            password,
            password_confirmation: passwordConfirmation,
            referral_code: referralCode || undefined,
            dashboard_preferences: dashboardPreferences || undefined,
            legal_consent: legalConsent || undefined,
            legal_acceptances: legalAcceptances?.length ? legalAcceptances : undefined,
          }),
          timeoutMs: localApiPreview ? 30000 : 45000,
        });

        const succeeded = payload.success === true || payload.status === "success";
        if (!succeeded) {
          setAuthError(payload.message || "Registration failed.");
          return { success: false };
        }

        if (payload.user || payload.data?.user) {
          setUser(payload.user ?? payload.data.user);
        }

        setAuthReady(true);
        return { success: true };
      } catch (error) {
        if (demoAuthEnabled && isPreviewFallbackError(error)) {
          const normalizedEmail = email.trim().toLowerCase();
          const demoUsers = readDemoUsers();
          if (demoUsers.some((item) => item.email === normalizedEmail)) {
            setAuthError("Account already exists. Please login.");
            return { success: false };
          }

          const safeUser = createDemoUser({ name, email: normalizedEmail });
          const passwordCredential = await createDemoPassword(password);
          writeDemoUsers([...demoUsers, { ...safeUser, ...passwordCredential }]);
          setUser(safeUser);
          setToken(`demo-local-${Date.now()}`);
          setAuthReady(true);
          return { success: true };
        }

        setAuthError(error.message || "Registration failed.");
        return { success: false, requiredDocuments: error.payload?.data?.required_documents ?? [] };
      } finally {
        setAuthLoading(false);
      }
    },
    [apiBaseUrl, demoAuthEnabled, localApiPreview, request]
  );

  const forgotPassword = useCallback(
    async (email) => {
      setAuthError("");
      setAuthLoading(true);
      try {
        const payload = await request("/api/forgot-password", {
          method: "POST",
          body: JSON.stringify({ email: email.trim().toLowerCase() }),
          timeoutMs: localApiPreview ? 15000 : 45000,
        });
        const succeeded = payload.status === "ok" || payload.status === "success" || payload.success === true;
        if (!succeeded) {
          const message = payload.message || "Unable to send reset instructions.";
          setAuthError(message);
          return { success: false, message };
        }
        return { success: true };
      } catch (error) {
        const message = error.message || "Unable to send reset instructions.";
        setAuthError(message);
        return { success: false, message };
      } finally {
        setAuthLoading(false);
      }
    },
    [localApiPreview, request]
  );

  const resetPassword = useCallback(
    async ({ email, token: resetToken, password, passwordConfirmation }) => {
      setAuthError("");
      setAuthLoading(true);
      try {
        const payload = await request("/api/reset-password", {
          method: "POST",
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            token: resetToken.trim(),
            password,
            password_confirmation: passwordConfirmation,
          }),
          timeoutMs: localApiPreview ? 15000 : 45000,
        });
        const succeeded = payload.status === "ok" || payload.status === "success" || payload.success === true;
        if (!succeeded) {
          const message = payload.message || "Unable to reset your password.";
          setAuthError(message);
          return { success: false, message };
        }
        return { success: true };
      } catch (error) {
        const message = error.message || "Unable to reset your password.";
        setAuthError(message);
        return { success: false, message };
      } finally {
        setAuthLoading(false);
      }
    },
    [localApiPreview, request]
  );

  const logout = useCallback(async () => {
    try {
      await request("/api/logout", { method: "POST" });
    } catch {
      // best-effort logout
    } finally {
      setUser(null);
      setToken("");
      setPendingLegalSession(null);
      setAuthReady(true);
    }
  }, [request]);

  const value = useMemo(
    () => ({
      user,
      setUser,
      token,
      setToken,
      setAuthReady,
      authReady,
      pendingLegalDocuments: pendingLegalSession?.documents ?? [],
      authLoading,
      authError,
      apiBaseUrl,
      request,
      fetchMe,
      login,
      checkAccountAvailability,
      register,
      acceptLegalDocuments,
      requiredLegalForRegistration,
      forgotPassword,
      resetPassword,
      logout,
      isGoogleAuthLoading,
      googleAuthError,
      isGoogleConfigured,
      startGoogleLogin,
      setSupportWidgetHidden,
    }),
    [
      user,
      token,
      authReady,
      pendingLegalSession,
      authLoading,
      authError,
      apiBaseUrl,
      request,
      fetchMe,
      login,
      checkAccountAvailability,
      register,
      acceptLegalDocuments,
      requiredLegalForRegistration,
      forgotPassword,
      resetPassword,
      logout,
      isGoogleAuthLoading,
      googleAuthError,
      isGoogleConfigured,
      startGoogleLogin,
      setSupportWidgetHidden,
    ]
  );

  return <AuthContext.Provider value={value}>{children}<SupportWidget request={request} user={user} hidden={supportWidgetHidden} /></AuthContext.Provider>;
}

function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}

export { AuthProvider, useAuth };
