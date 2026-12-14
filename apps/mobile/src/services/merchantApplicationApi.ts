type MerchantRequest = <T>(
  path: string,
  options?: RequestInit & { headers?: Record<string, string> },
) => Promise<T>;

export type MerchantCategoryId = "p2p" | "express" | "block_trade" | "institutional";

export type MerchantApplicationStatus = {
  state: string;
  kybStatus?: string;
  complianceStatus?: string;
  isEnabled?: boolean;
  classification?: string;
  applicationUuid?: string;
};

export type BlockTradeMerchantProfile = {
  eligible: boolean;
  classification?: string | null;
  status?: string;
  is_enabled?: boolean;
  kyb_status?: string;
  risk_status?: string;
};

export function unwrapData(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== "object") return {};
  const envelope = payload as Record<string, unknown>;
  const data = envelope.data;
  return data && typeof data === "object" && !Array.isArray(data)
    ? data as Record<string, unknown>
    : envelope;
}

export function unwrapList(payload: unknown): Record<string, unknown>[] {
  if (!payload || typeof payload !== "object") return [];
  const envelope = payload as Record<string, unknown>;
  const data = envelope.data;
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (data && typeof data === "object" && Array.isArray((data as Record<string, unknown>).data)) {
    return (data as { data: Record<string, unknown>[] }).data;
  }
  return Array.isArray(payload) ? payload as Record<string, unknown>[] : [];
}

export async function fetchMerchantCategories(request: MerchantRequest): Promise<Record<string, unknown>> {
  const payload = await request<unknown>("/api/v1/merchants/categories", { method: "GET" });
  return unwrapData(payload);
}

export async function fetchMerchantGovernanceProfile(request: MerchantRequest): Promise<Record<string, unknown>> {
  const payload = await request<unknown>("/api/v1/merchants/profile", { method: "GET" });
  return unwrapData(payload);
}

export async function fetchMerchantApplications(request: MerchantRequest): Promise<MerchantApplicationStatus[]> {
  const payload = await request<unknown>("/api/v1/merchants/applications", { method: "GET" });
  return unwrapList(payload).map((item) => ({
    state: typeof item.state === "string" ? item.state : "UNKNOWN",
    kybStatus: typeof item.kyb_status === "string" ? item.kyb_status : undefined,
    complianceStatus: typeof item.compliance_status === "string" ? item.compliance_status : undefined,
    applicationUuid: typeof item.application_uuid === "string" ? item.application_uuid : undefined,
  }));
}

export async function fetchMerchantEligibility(
  request: MerchantRequest,
  category: string,
): Promise<Record<string, unknown>> {
  const payload = await request<unknown>(`/api/v1/merchants/eligibility?category=${encodeURIComponent(category)}`, { method: "GET" });
  return unwrapData(payload);
}

export async function submitGovernedMerchantApplication(
  request: MerchantRequest,
  payload: Record<string, unknown>,
  idempotencyKey: string,
): Promise<MerchantApplicationStatus> {
  const response = await request<unknown>("/api/v1/merchants/applications", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(payload),
  });
  const data = unwrapData(response);
  return {
    state: typeof data.state === "string" ? data.state : "DRAFT",
    applicationUuid: typeof data.application_uuid === "string" ? data.application_uuid : undefined,
  };
}

export async function submitGovernedMerchantDraft(
  request: MerchantRequest,
  applicationUuid: string,
  idempotencyKey: string,
): Promise<MerchantApplicationStatus> {
  const response = await request<unknown>(`/api/v1/merchants/applications/${encodeURIComponent(applicationUuid)}/submit`, {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
  });
  const data = unwrapData(response);
  return {
    state: typeof data.state === "string" ? data.state : "UNKNOWN",
    applicationUuid: typeof data.application_uuid === "string" ? data.application_uuid : applicationUuid,
  };
}

export async function fetchBlockTradeMerchantProfile(request: MerchantRequest): Promise<BlockTradeMerchantProfile> {
  const payload = await request<unknown>("/api/v1/p2p/block-trade/merchant/profile", { method: "GET" });
  const data = unwrapData(payload);
  return {
    eligible: data.eligible === true,
    classification: typeof data.classification === "string" ? data.classification : null,
    status: typeof data.status === "string" ? data.status : undefined,
    is_enabled: typeof data.is_enabled === "boolean" ? data.is_enabled : undefined,
    kyb_status: typeof data.kyb_status === "string" ? data.kyb_status : undefined,
    risk_status: typeof data.risk_status === "string" ? data.risk_status : undefined,
  };
}

export async function fetchInstitutionalApplications(request: MerchantRequest): Promise<MerchantApplicationStatus[]> {
  const payload = await request<unknown>("/api/institutional/applications", { method: "GET" });
  return unwrapList(payload).map((item) => ({
    state: typeof item.state === "string" ? item.state : "UNKNOWN",
    kybStatus: typeof item.kyb_status === "string" ? item.kyb_status : undefined,
    complianceStatus: typeof item.compliance_status === "string" ? item.compliance_status : undefined,
    applicationUuid: typeof item.application_uuid === "string" ? item.application_uuid : undefined,
  }));
}

export async function submitInstitutionalApplication(
  request: MerchantRequest,
  payload: Record<string, unknown>,
): Promise<MerchantApplicationStatus> {
  const response = await request<unknown>("/api/institutional/apply", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const data = unwrapData(response);
  return {
    state: typeof data.state === "string" ? data.state : "APPLICATION_PENDING",
    kybStatus: typeof data.kyb_status === "string" ? data.kyb_status : "PENDING",
    complianceStatus: typeof data.compliance_status === "string" ? data.compliance_status : "PENDING",
    applicationUuid: typeof data.application_uuid === "string" ? data.application_uuid : undefined,
  };
}
