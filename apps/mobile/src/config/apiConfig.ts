import { Platform } from "react-native";

export function getApiBaseUrl() {
  // Check for environment variables (Expo sets these as EXPO_PUBLIC_*)
  const env = (
    globalThis as typeof globalThis & {
      process?: {
        env?: Record<string, string | undefined>;
      };
    }
  ).process?.env;
  const developmentUrl =
    typeof __DEV__ !== "undefined" && __DEV__
      ? Platform.OS === "android"
        ? "http://10.0.2.2:8000"
        : "http://127.0.0.1:8000"
      : "https://api.exaearn.com";
  const baseUrl = process.env.EXPO_PUBLIC_API_URL || env?.VITE_API_URL || developmentUrl;

  return String(baseUrl || "").trim().replace(/\/+$/, "");
}

export const apiHelpText =
  "Set EXPO_PUBLIC_API_URL to your Laravel backend URL. Android emulator uses http://10.0.2.2:8000; for a physical phone, use your computer's LAN IP and make the API reachable on the network.";
