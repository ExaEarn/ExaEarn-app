export type P2PPreferenceGroup =
  | "trading"
  | "express"
  | "block_trade"
  | "notifications"
  | "privacy"
  | "merchant";

export type P2PPreferenceValue = string | number | boolean | string[] | null | { [key: string]: P2PPreferenceValue };
export type P2PPreferenceSection = Record<string, P2PPreferenceValue>;
export type P2PPreferences = Partial<Record<P2PPreferenceGroup, P2PPreferenceSection>>;

export type P2PRequest = <T>(
  path: string,
  options?: RequestInit & { headers?: Record<string, string> },
) => Promise<T>;

export type BlockedP2PUser = {
  id: string;
  userId: string;
  displayName: string;
  avatarUrl?: string;
  isVerifiedMerchant: boolean;
  merchantClassification?: string;
  blockedAt?: string;
  reason?: string;
};

export type PreferredP2PMerchant = {
  id: string;
  merchantId: string;
  displayName: string;
  avatarUrl?: string;
  isVerified: boolean;
  completionRate?: number;
  completedOrders?: number;
  availability?: string;
  tradingModes: string[];
};

export type P2PPage<T> = {
  items: T[];
  currentPage: number;
  lastPage: number;
  total: number;
};

export type P2PExpressMerchantSettings = {
  enabled: boolean;
  supportedAssets: string[];
  supportedFiatCurrencies: string[];
  supportedPaymentMethods: string[];
  supportedRegions: string[];
  minOrderAmount: string | null;
  maxOrderAmount: string | null;
  maxConcurrentOrders: number;
};

export type P2PExpressMerchantProfile = {
  eligible: boolean;
  settings: P2PExpressMerchantSettings | null;
};

export type AccountNotificationPreference = {
  scope: string;
  mandatory: boolean;
  in_app_enabled: boolean;
  email_enabled: boolean;
  push_enabled: boolean;
  marketing_consent: boolean | null;
};

export type AccountNotificationChannel = "in_app_enabled" | "push_enabled" | "email_enabled";
export type P2PUserReportCategory =
  | "suspected_payment_fraud"
  | "fake_payment_receipt"
  | "harassment"
  | "suspicious_trading_activity"
  | "unauthorized_third_party_payment"
  | "unprofessional_conduct"
  | "attempted_off_platform_settlement"
  | "other";

export const P2P_PREFERENCE_API_CONTRACTS = {
  preferences: "/api/v1/p2p/settings",
  preferenceGroup: "/api/v1/p2p/settings/{group}",
  restoreDefaults: "/api/v1/p2p/settings/restore-defaults",
  blockedUsers: "/api/v1/p2p/blocked-users",
  preferredMerchants: "/api/v1/p2p/preferred-merchants",
  reports: "/api/v1/p2p/reports",
  expressMerchantSettings: "/api/v1/p2p/express/merchant/settings",
  accountNotifications: "/api/notifications/preferences",
} as const;

function objectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function unwrapData(value: unknown): Record<string, unknown> {
  const envelope = objectRecord(value);
  if (!envelope) throw new Error("The P2P service returned an invalid response.");
  return objectRecord(envelope.data) ?? envelope;
}

function assertSuccessfulResponse(value: unknown): void {
  const envelope = objectRecord(value);
  const data = objectRecord(envelope?.data);
  if (envelope?.success === false || data?.success === false) {
    const error = objectRecord(envelope?.error) ?? objectRecord(data?.error);
    throw new Error(optionalText(error?.message) ?? "The P2P service did not confirm this change.");
  }
}

function readPage<T>(payload: unknown, mapItem: (value: unknown) => T): P2PPage<T> {
  const data = unwrapData(payload);
  const pagination = objectRecord(data.meta) ?? objectRecord(data.pagination) ?? {};
  const items = Array.isArray(data.data)
    ? data.data
    : Array.isArray(data.items)
      ? data.items
      : [];
  return {
    items: items.map(mapItem),
    currentPage: positiveInteger(pagination.current_page ?? data.current_page, 1),
    lastPage: positiveInteger(pagination.last_page ?? data.last_page, 1),
    total: positiveInteger(pagination.total ?? data.total, items.length),
  };
}

function positiveInteger(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new Error(`The P2P service returned a blocked record without ${field}.`);
  }
  const text = String(value).trim();
  if (!text) throw new Error(`The P2P service returned a blocked record without ${field}.`);
  return text;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function stringList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`The P2P service returned invalid ${field}.`);
  }
  return value;
}

function readNotificationPreferences(value: unknown): AccountNotificationPreference[] {
  const data = unwrapData(value);
  const items = Array.isArray(data.data) ? data.data : Array.isArray(data.preferences) ? data.preferences : null;
  if (!items) throw new Error("The notification service returned an invalid preference list.");
  return items.map((item) => {
    const preference = objectRecord(item);
    if (!preference || typeof preference.scope !== "string") {
      throw new Error("The notification service returned an invalid preference.");
    }
    return {
      scope: preference.scope,
      mandatory: preference.mandatory === true,
      in_app_enabled: preference.in_app_enabled === true,
      email_enabled: preference.email_enabled === true,
      push_enabled: preference.push_enabled === true,
      marketing_consent: typeof preference.marketing_consent === "boolean" ? preference.marketing_consent : null,
    };
  });
}

export async function fetchAccountNotificationPreferences(request: P2PRequest): Promise<AccountNotificationPreference[]> {
  return readNotificationPreferences(
    await request<unknown>(P2P_PREFERENCE_API_CONTRACTS.accountNotifications, { method: "GET" }),
  );
}

export async function updateAccountNotificationPreference(
  request: P2PRequest,
  preferences: AccountNotificationPreference[],
  scope: string,
  channel: AccountNotificationChannel,
  enabled: boolean,
): Promise<AccountNotificationPreference[]> {
  const target = preferences.find((preference) => preference.scope === scope);
  if (!target) throw new Error(`Notification preferences for ${scope} are unavailable.`);
  if (target.mandatory && !enabled) throw new Error("This notification category is required by account policy.");
  const updated = preferences.map((preference) => preference.scope === scope
    ? { ...preference, [channel]: enabled }
    : preference);
  return readNotificationPreferences(await request<unknown>(P2P_PREFERENCE_API_CONTRACTS.accountNotifications, {
    method: "PUT",
    body: JSON.stringify({ preferences: updated }),
  }));
}

function readExpressMerchantProfile(value: unknown): P2PExpressMerchantProfile {
  const data = unwrapData(value);
  const rawSettings = objectRecord(data.settings);
  if (!rawSettings) return { eligible: data.eligible === true, settings: null };
  if (typeof rawSettings.enabled !== "boolean") {
    throw new Error("The P2P service returned invalid Express merchant settings.");
  }
  const maxConcurrentOrders = Number(rawSettings.max_concurrent_orders);
  if (!Number.isInteger(maxConcurrentOrders) || maxConcurrentOrders < 1) {
    throw new Error("The P2P service returned an invalid concurrent-order limit.");
  }
  return {
    eligible: data.eligible === true,
    settings: {
      enabled: rawSettings.enabled,
      supportedAssets: stringList(rawSettings.supported_assets, "supported assets"),
      supportedFiatCurrencies: stringList(rawSettings.supported_fiat_currencies, "supported fiat currencies"),
      supportedPaymentMethods: stringList(rawSettings.supported_payment_methods, "supported payment methods"),
      supportedRegions: stringList(rawSettings.supported_regions, "supported regions"),
      minOrderAmount: typeof rawSettings.min_order_amount === "string" ? rawSettings.min_order_amount : null,
      maxOrderAmount: typeof rawSettings.max_order_amount === "string" ? rawSettings.max_order_amount : null,
      maxConcurrentOrders,
    },
  };
}

export async function fetchP2PExpressMerchantSettings(request: P2PRequest): Promise<P2PExpressMerchantProfile> {
  return readExpressMerchantProfile(
    await request<unknown>(P2P_PREFERENCE_API_CONTRACTS.expressMerchantSettings, { method: "GET" }),
  );
}

export async function updateP2PExpressMerchantSettings(
  request: P2PRequest,
  settings: P2PExpressMerchantSettings,
  enabled: boolean,
): Promise<P2PExpressMerchantProfile> {
  return readExpressMerchantProfile(
    await request<unknown>(P2P_PREFERENCE_API_CONTRACTS.expressMerchantSettings, {
      method: "PATCH",
      body: JSON.stringify({
        enabled,
        supported_assets: settings.supportedAssets,
        supported_fiat_currencies: settings.supportedFiatCurrencies,
        supported_payment_methods: settings.supportedPaymentMethods,
        supported_regions: settings.supportedRegions,
        min_order_amount: settings.minOrderAmount,
        max_order_amount: settings.maxOrderAmount,
        max_concurrent_orders: settings.maxConcurrentOrders,
      }),
    }),
  );
}

function readBlockedUser(value: unknown): BlockedP2PUser {
  const item = objectRecord(value);
  if (!item) throw new Error("The P2P service returned an invalid blocked-user record.");
  const publicProfile = objectRecord(item.public_profile) ?? item;
  const merchant = objectRecord(publicProfile.merchant) ?? {};
  return {
    id: requiredText(item.id ?? item.block_id, "a block ID"),
    userId: requiredText(item.user_id ?? item.target_user_id, "a user ID"),
    displayName: requiredText(publicProfile.display_name ?? publicProfile.name, "a display name"),
    avatarUrl: optionalText(publicProfile.avatar_url ?? publicProfile.avatar),
    isVerifiedMerchant: merchant.verified === true || publicProfile.verified_merchant === true,
    merchantClassification: optionalText(merchant.classification ?? publicProfile.merchant_classification),
    blockedAt: optionalText(item.blocked_at ?? item.created_at),
    reason: optionalText(item.reason),
  };
}

function readPreferredMerchant(value: unknown): PreferredP2PMerchant {
  const item = objectRecord(value);
  if (!item) throw new Error("The P2P service returned an invalid preferred-merchant record.");
  const merchant = objectRecord(item.merchant) ?? item;
  const metrics = objectRecord(merchant.metrics) ?? merchant;
  const tradingModes = Array.isArray(merchant.trading_modes)
    ? merchant.trading_modes.filter((mode): mode is string => typeof mode === "string")
    : [];
  const completionRate = Number(metrics.completion_rate);
  const completedOrders = Number(metrics.completed_orders ?? metrics.completed_trades);
  return {
    id: requiredText(item.id ?? item.preference_id ?? merchant.id, "a preference ID"),
    merchantId: requiredText(item.merchant_id ?? merchant.user_id ?? merchant.id, "a merchant ID"),
    displayName: requiredText(merchant.display_name ?? merchant.name, "a display name"),
    avatarUrl: optionalText(merchant.avatar_url ?? merchant.avatar),
    isVerified: merchant.verified === true || merchant.verified_merchant === true,
    completionRate: Number.isFinite(completionRate) ? completionRate : undefined,
    completedOrders: Number.isFinite(completedOrders) ? completedOrders : undefined,
    availability: optionalText(merchant.availability),
    tradingModes,
  };
}

export async function fetchP2PPreferences(request: P2PRequest): Promise<P2PPreferences> {
  const data = unwrapData(await request<unknown>(P2P_PREFERENCE_API_CONTRACTS.preferences, { method: "GET" }));
  const preferences = objectRecord(data.preferences) ?? objectRecord(data.settings);
  if (!preferences) throw new Error("P2P preferences are not available from the server.");
  return preferences as P2PPreferences;
}

export async function updateP2PPreferenceGroup(
  request: P2PRequest,
  group: P2PPreferenceGroup,
  changes: P2PPreferenceSection,
): Promise<P2PPreferenceSection> {
  const path = P2P_PREFERENCE_API_CONTRACTS.preferenceGroup.replace("{group}", group);
  const data = unwrapData(await request<unknown>(path, {
    method: "PUT",
    body: JSON.stringify(changes),
  }));
  const section = objectRecord(data[group]) ?? objectRecord(data.preferences)?.[group];
  if (!objectRecord(section)) throw new Error("The P2P service did not confirm the updated preferences.");
  return section as P2PPreferenceSection;
}

export async function restoreP2PPreferences(request: P2PRequest): Promise<P2PPreferences> {
  const data = unwrapData(await request<unknown>(P2P_PREFERENCE_API_CONTRACTS.restoreDefaults, {
    method: "POST",
    body: JSON.stringify({ scope: "ordinary_preferences" }),
  }));
  const preferences = objectRecord(data.preferences);
  if (!preferences) throw new Error("The P2P service did not confirm restored preferences.");
  return preferences as P2PPreferences;
}

export async function fetchBlockedP2PUsers(
  request: P2PRequest,
  page: number,
  search: string,
): Promise<P2PPage<BlockedP2PUser>> {
  const query = new URLSearchParams({ page: String(page), per_page: "20" });
  if (search.trim()) query.set("search", search.trim());
  return readPage(
    await request<unknown>(`${P2P_PREFERENCE_API_CONTRACTS.blockedUsers}?${query.toString()}`, { method: "GET" }),
    readBlockedUser,
  );
}

export async function blockP2PUser(
  request: P2PRequest,
  userId: string,
  reason?: string,
): Promise<BlockedP2PUser> {
  const response = await request<unknown>(P2P_PREFERENCE_API_CONTRACTS.blockedUsers, {
    method: "POST",
    body: JSON.stringify({ target_user_id: userId, reason: reason || undefined }),
  });
  return readBlockedUser(unwrapData(response).blocked_user ?? unwrapData(response).data ?? response);
}

export async function unblockP2PUser(request: P2PRequest, blockId: string): Promise<void> {
  const response = await request<unknown>(`${P2P_PREFERENCE_API_CONTRACTS.blockedUsers}/${encodeURIComponent(blockId)}`, {
    method: "DELETE",
  });
  assertSuccessfulResponse(response);
}

export async function reportP2PUser(
  request: P2PRequest,
  userId: string,
  category: P2PUserReportCategory,
  evidenceIds: string[] = [],
): Promise<{ reportId: string }> {
  const response = await request<unknown>(P2P_PREFERENCE_API_CONTRACTS.reports, {
    method: "POST",
    body: JSON.stringify({ target_user_id: userId, category, evidence_ids: evidenceIds }),
  });
  assertSuccessfulResponse(response);
  const data = unwrapData(response);
  const reportId = data.report_id ?? data.id;
  if (typeof reportId !== "string" && typeof reportId !== "number") {
    throw new Error("The P2P service did not confirm the user report.");
  }
  return { reportId: String(reportId) };
}

export async function fetchPreferredP2PMerchants(
  request: P2PRequest,
  page: number,
  search: string,
): Promise<P2PPage<PreferredP2PMerchant>> {
  const query = new URLSearchParams({ page: String(page), per_page: "20" });
  if (search.trim()) query.set("search", search.trim());
  return readPage(
    await request<unknown>(`${P2P_PREFERENCE_API_CONTRACTS.preferredMerchants}?${query.toString()}`, { method: "GET" }),
    readPreferredMerchant,
  );
}

export async function addPreferredP2PMerchant(
  request: P2PRequest,
  merchantId: string,
): Promise<PreferredP2PMerchant> {
  const response = await request<unknown>(P2P_PREFERENCE_API_CONTRACTS.preferredMerchants, {
    method: "POST",
    body: JSON.stringify({ merchant_id: merchantId }),
  });
  const data = unwrapData(response);
  return readPreferredMerchant(data.preferred_merchant ?? data);
}

export async function removePreferredP2PMerchant(request: P2PRequest, preferenceId: string): Promise<void> {
  const response = await request<unknown>(
    `${P2P_PREFERENCE_API_CONTRACTS.preferredMerchants}/${encodeURIComponent(preferenceId)}`,
    { method: "DELETE" },
  );
  assertSuccessfulResponse(response);
}
