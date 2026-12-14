import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

function storageKey(accountId: string | number) {
  return `exaearn.dashboard.marketPairs.v1.${encodeURIComponent(String(accountId))}`;
}

function browserStorage(): Storage {
  const storage = (globalThis as typeof globalThis & { localStorage?: Storage }).localStorage;
  if (!storage) throw new Error("Browser storage is unavailable; your watchlist could not be saved.");
  return storage;
}

function parseWatchlist(value: string | null): string[] {
  if (value === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("The saved market watchlist is invalid and could not be loaded.");
  }
  if (!Array.isArray(parsed) || parsed.some((pair) => typeof pair !== "string" || !/^[A-Z0-9]{2,24}\/[A-Z0-9]{2,24}$/.test(pair))) {
    throw new Error("The saved market watchlist has an unsupported format.");
  }
  return [...new Set(parsed)];
}

export async function readDashboardMarketWatchlist(key: string): Promise<string[]> {
  const value = Platform.OS === "web"
    ? browserStorage().getItem(key)
    : await SecureStore.getItemAsync(key);
  return parseWatchlist(value);
}

export async function writeDashboardMarketWatchlist(key: string, pairs: string[]): Promise<void> {
  const value = JSON.stringify([...new Set(pairs)]);
  if (Platform.OS === "web") {
    browserStorage().setItem(key, value);
    return;
  }
  if (!await SecureStore.isAvailableAsync()) {
    throw new Error("Secure storage is unavailable; your market watchlist could not be saved.");
  }
  await SecureStore.setItemAsync(key, value);
}

export function dashboardMarketWatchlistKey(accountId: string | number): string {
  return storageKey(accountId);
}
