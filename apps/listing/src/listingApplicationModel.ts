export type ListingSection = "project_information" | "asset_information" | "blockchain_information" | "tokenomics" | "technology" | "security" | "legal_compliance" | "market_community" | "liquidity" | "listing_request";
export type ListingFormData = Record<ListingSection, Record<string, unknown>>;
export type AllocationRow = { id: string; name: string; percentage: string; vesting: string };

export const EMPTY_LISTING_FORM = (): ListingFormData => ({
  project_information: {},
  asset_information: {},
  blockchain_information: {},
  tokenomics: {},
  technology: {},
  security: {},
  legal_compliance: {},
  market_community: {},
  liquidity: {},
  listing_request: {},
});

export function deserializeListingApplication(application: Partial<Record<ListingSection, unknown>> & { documents?: Array<{ document_uuid?: string; document_type?: string; original_name?: string }> } = {}): ListingFormData {
  const form = EMPTY_LISTING_FORM();
  (Object.keys(form) as ListingSection[]).forEach((section) => {
    const value = application[section];
    form[section] = value && typeof value === "object" && !Array.isArray(value)
      ? { ...(value as Record<string, unknown>) }
      : {};
  });
  if (!Array.isArray(form.tokenomics.allocations)) form.tokenomics.allocations = [];
  const auditReports = Array.isArray(form.security.audit_reports) ? form.security.audit_reports : [];
  const whitepapers = Array.isArray(form.technology.whitepapers) ? form.technology.whitepapers : [];
  const logos = Array.isArray(form.asset_information.logo) ? form.asset_information.logo : [];
  const documents = Array.isArray(form.legal_compliance.documents) ? form.legal_compliance.documents : [];
  const legalOpinions = Array.isArray(form.legal_compliance.legal_opinions) ? form.legal_compliance.legal_opinions : [];
  form.security.audit_reports = auditReports;
  form.technology.whitepapers = whitepapers;
  form.asset_information.logo = logos;
  form.legal_compliance.documents = documents;
  form.legal_compliance.legal_opinions = legalOpinions;
  if (!Array.isArray(form.security.incident_reports)) form.security.incident_reports = [];
  if (!Array.isArray(form.listing_request.requested_pairs)) form.listing_request.requested_pairs = [];
  (application.documents ?? []).forEach((document) => {
    const reference = { document_uuid: document.document_uuid, name: document.original_name };
    if (document.document_type === "CONTRACT_AUDIT") auditReports.push(reference);
    if (document.document_type === "WHITEPAPER") whitepapers.push(reference);
    if (document.document_type === "TOKEN_LOGO") logos.push(reference);
    if (document.document_type === "INCORPORATION") documents.push(reference);
    if (document.document_type === "LEGAL_OPINION") legalOpinions.push(reference);
  });
  return form;
}

export function serializeListingApplication(form: ListingFormData) {
  return {
    project_information: normalizeObject(form.project_information),
    asset_information: normalizeObject(form.asset_information),
    blockchain_information: normalizeObject(form.blockchain_information),
    tokenomics: normalizeObject(form.tokenomics),
    technology: normalizeObject(form.technology),
    security: normalizeObject(form.security),
    legal_compliance: normalizeObject(form.legal_compliance),
    market_community: normalizeObject(form.market_community),
    liquidity: normalizeObject(form.liquidity),
    listing_request: normalizeObject(form.listing_request),
  };
}

function normalizeObject(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && item !== "").map(([key, item]) => [
    key,
    Array.isArray(item)
      ? item.map((entry) => entry && typeof entry === "object" ? normalizeObject(entry as Record<string, unknown>) : entry)
      : item && typeof item === "object" && !Array.isArray(item)
        ? normalizeObject(item as Record<string, unknown>)
        : item,
  ]));
}

export function allocationTotal(form: ListingFormData): number {
  const allocations = Array.isArray(form.tokenomics.allocations) ? form.tokenomics.allocations : [];
  return allocations.reduce((sum, allocation) => {
    const value = Number((allocation as Record<string, unknown>).percentage);
    return Number.isFinite(value) ? sum + value : sum;
  }, 0);
}

export function listingCompletion(form: ListingFormData): { percentage: number; missing: string[]; sections: Record<ListingSection, number> } {
  const required: Record<ListingSection, Array<{ key: string; label: string; validate?: (value: unknown) => boolean }>> = {
    project_information: [
      { key: "legal_name", label: "Legal company name", validate: text },
      { key: "project_name", label: "Project name", validate: text },
      { key: "jurisdiction", label: "Country of incorporation", validate: text },
      { key: "registration_number", label: "Registration number", validate: text },
      { key: "website", label: "Official website", validate: url },
      { key: "business_email", label: "Business email", validate: (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "")) },
      { key: "authorized_representative", label: "Authorized representative", validate: text },
      { key: "contact", label: "Contact information", validate: text },
      { key: "name", label: "Project name", validate: text },
      { key: "description", label: "Project description", validate: text },
      { key: "vision", label: "Vision and mission", validate: text },
      { key: "category", label: "Project category", validate: text },
      { key: "utility", label: "Product utility", validate: text },
      { key: "team", label: "Team information", validate: text },
      { key: "roadmap", label: "Development roadmap", validate: text },
    ],
    asset_information: [
      { key: "name", label: "Token name", validate: text },
      { key: "symbol", label: "Token symbol", validate: (value) => /^[A-Z0-9]{2,12}$/.test(String(value || "")) },
      { key: "asset_type", label: "Asset type", validate: text },
      { key: "description", label: "Token description", validate: text },
      { key: "utility", label: "Token utility", validate: text },
    ],
    blockchain_information: [
      { key: "network", label: "Blockchain network", validate: text },
      { key: "token_standard", label: "Token standard", validate: text },
      { key: "contract_address", label: "Contract or mint address", validate: text },
      { key: "explorer_url", label: "Blockchain explorer URL", validate: url },
      { key: "decimals", label: "Token decimals", validate: integer },
      { key: "supported_networks", label: "Supported networks", validate: array },
    ],
    tokenomics: [
      { key: "maximum_supply", label: "Maximum supply", validate: positiveNumber },
      { key: "total_supply", label: "Total supply", validate: positiveNumber },
      { key: "circulating_supply", label: "Circulating supply", validate: positiveNumber },
      { key: "allocations", label: "Token allocations", validate: (value) => Array.isArray(value) && value.length > 0 && Math.abs(allocationTotal(form) - 100) < 0.0001 },
      { key: "vesting_schedule", label: "Vesting schedule", validate: text },
    ],
    technology: [
      { key: "repository", label: "GitHub repository", validate: url },
      { key: "documentation_url", label: "Technical documentation", validate: url },
      { key: "audit_provider", label: "Audit provider", validate: text },
      { key: "audit_status", label: "Smart contract audit status", validate: text },
    ],
    security: [
      { key: "known_incidents", label: "Known security incidents", validate: text },
      { key: "incident_explanation", label: "Security incident explanation", validate: (value) => form.security.known_incidents === "NO" || text(value) },
      { key: "audit_reports", label: "Audit report", validate: array },
    ],
    legal_compliance: [
      { key: "operating_jurisdictions", label: "Operating jurisdictions", validate: array },
      { key: "regulatory_status", label: "Regulatory status", validate: text },
      { key: "authorized_representative_declaration", label: "Authorized representative declaration", validate: (value) => value === true },
    ],
    market_community: [
      { key: "website", label: "Official website", validate: url },
      { key: "community_size", label: "Community size", validate: positiveNumber },
    ],
    liquidity: [
      { key: "market_maker", label: "Market maker information", validate: text },
      { key: "proposed_liquidity", label: "Proposed liquidity", validate: positiveNumber },
      { key: "expected_depth", label: "Expected market depth", validate: text },
    ],
    listing_request: [
      { key: "requested_pairs", label: "Requested trading pairs", validate: (value) => Array.isArray(value) && value.length > 0 },
      { key: "listing_type", label: "Listing type", validate: text },
      { key: "declaration", label: "Submission declaration", validate: (value) => value === true },
    ],
  };

  const sections = {} as Record<ListingSection, number>;
  const missing: string[] = [];
  let complete = 0;
  let total = 0;
  (Object.keys(required) as ListingSection[]).forEach((section) => {
    const fields = required[section];
    const valid = fields.filter((field) => (field.validate ?? text)(form[section][field.key])).length;
    sections[section] = Math.round(valid / fields.length * 100);
    fields.forEach((field) => {
      total += 1;
      if ((field.validate ?? text)(form[section][field.key])) complete += 1;
      else missing.push(`${section}.${field.key}`);
    });
  });
  return { percentage: total ? Math.round(complete / total * 100) : 0, missing, sections };
}

function text(value: unknown) { return typeof value === "string" ? value.trim().length > 0 : value !== null && value !== undefined; }
function url(value: unknown) { try { const parsed = new URL(String(value || "")); return ["http:", "https:"].includes(parsed.protocol); } catch { return false; } }
function integer(value: unknown) { const number = Number(value); return Number.isInteger(number) && number >= 0; }
function positiveNumber(value: unknown) { const number = Number(value); return Number.isFinite(number) && number > 0; }
function array(value: unknown) { return Array.isArray(value) && value.length > 0; }
