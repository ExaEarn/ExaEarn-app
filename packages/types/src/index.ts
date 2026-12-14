export type EntityId = string | number;

export type ApiEnvelope<T> = {
  data: T;
  message?: string;
  status?: string;
};
export type DashboardExperienceKey = "crypto_exchange" | "exaai" | "earn" | "giftcards" | "games" | "exaskills" | "crowdfund" | "nft_marketplace" | "agritech" | "exalaunch";
export type DashboardPreferences = { mode: "all" | "personalized"; primary_interest: DashboardExperienceKey | null; selected_interests: DashboardExperienceKey[]; hidden_widgets: string[]; widget_order: string[]; onboarding_completed: boolean; };
export type DashboardExperience = { label: string; description: string; route: string; availability: "available" | "partial" | "disabled" | "coming_soon"; };
export type DashboardCriticalAlert = { id: string; kind: string; title: string; message: string; created_at?: string };
export type DashboardPayload = { preferences: DashboardPreferences; experiences: Record<DashboardExperienceKey, DashboardExperience>; state: Partial<Record<DashboardExperienceKey, Record<string, number>>>; critical_alerts: DashboardCriticalAlert[]; };

export type ExaLaunchNetwork = "SOLANA" | "BSC" | "BASE" | "ETHEREUM" | "POLYGON" | "TON";
export type ExaLaunchLaunchMode = "EXPRESS" | "PRO" | "FAIR" | "VERIFIED" | "SANDBOX";
export type ExaLaunchCapabilityStatus = "AVAILABLE" | "PLANNED" | "DISABLED" | "UNVERIFIED";

export type ExaLaunchProtocolCapability = {
  provider: "EXAEARN_SANDBOX" | "RAYDIUM_LAUNCHLAB" | "METEORA_DBC";
  version: string;
  network: ExaLaunchNetwork;
  program_id: string | null;
  sdk_version: string | null;
  status: ExaLaunchCapabilityStatus;
  capabilities: {
    launch: boolean;
    buy_quote: boolean;
    sell_quote: boolean;
    bonding_curve: boolean;
    graduation: boolean;
    liquidity_migration: boolean;
    creator_revenue: boolean;
  };
  security_review_status: "NOT_STARTED" | "PENDING" | "APPROVED" | "REJECTED";
};

export type ExaLaunchTokenConfiguration = {
  name: string;
  symbol: string;
  description?: string;
  network: ExaLaunchNetwork;
  launch_mode: ExaLaunchLaunchMode;
  supply: string;
  decimals: number;
  authorities: {
    mint: "REVOKED" | "CONFIGURATION_REQUIRED" | "UNKNOWN";
    freeze: "REVOKED" | "CONFIGURATION_REQUIRED" | "UNKNOWN";
    metadata: "IMMUTABLE" | "MUTABLE" | "CONFIGURATION_REQUIRED" | "UNKNOWN";
  };
};

export type ExaLaunchAllocation = {
  name: string;
  percentage: string;
  quantity: string;
  vesting?: {
    initial_unlock_percentage?: string;
    cliff_days?: number;
    duration_days?: number;
  };
};

export type ExaLaunchSandboxPreview = {
  preview_id: string;
  environment: "LOCAL_SANDBOX";
  deployment_executed: false;
  mint_address: null;
  transaction_signature: null;
  token: Pick<ExaLaunchTokenConfiguration, "name" | "symbol" | "supply" | "decimals">;
  allocations: ExaLaunchAllocation[];
};
