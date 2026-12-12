type MobileRequestOptions = RequestInit & {
  headers?: Record<string, string>;
};

type MobileRequest = <T>(path: string, options?: MobileRequestOptions) => Promise<T>;

export type ExaCardProduct = {
  product_code: string;
  type?: string;
  currency?: string;
  enabled?: boolean;
};

export type ExaCard = {
  card_uuid: string;
  product?: string;
  type?: string;
  currency?: string;
  network?: string;
  last_four?: string;
  nickname?: string | null;
  expiry_month?: number | string | null;
  expiry_year?: number | string | null;
  status?: string;
  controls?: Record<string, boolean>;
  limits?: Record<string, string | number>;
  balance?: {
    total?: string | number | null;
    available?: string | number | null;
    reserved?: string | number | null;
  };
};

export type ExaCardQuote = {
  quote_uuid: string;
  source_asset: string;
  card_currency: string;
  card_amount: string;
  card_fee: string;
  provider_fee: string;
  total_debit: string;
  expires_at?: string | null;
};

export type ExaCardActivity = {
  transaction_uuid?: string;
  authorization_uuid?: string;
  type?: string;
  merchant?: string;
  status?: string;
  billing_amount?: string;
  billing_currency?: string;
  amount?: string;
  currency?: string;
  created_at?: string;
};

export type ExaCardRealtimeReplay = {
  latest_sequence?: number;
  gap_detected?: boolean;
  reconcile_required?: boolean;
  events?: Array<{
    event_id: string;
    sequence: number;
    event_type: string;
    payload?: {
      card?: ExaCard;
      [key: string]: unknown;
    };
  }>;
};

function unwrap<T>(payload: Record<string, unknown>): T {
  return (payload.data ?? payload) as T;
}

function idempotencyKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export async function fetchExaCardProducts(request: MobileRequest) {
  return unwrap<{ products: ExaCardProduct[]; provider?: Record<string, unknown> }>(
    await request<Record<string, unknown>>("/api/cards/products", { method: "GET" }),
  );
}

export async function fetchExaCards(request: MobileRequest) {
  return unwrap<ExaCard[]>(await request<Record<string, unknown>>("/api/cards", { method: "GET" }));
}

export async function issueExaCard(request: MobileRequest, productCode: string) {
  return unwrap<ExaCard>(
    await request<Record<string, unknown>>("/api/cards", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey("mobile-issue-card") },
      body: JSON.stringify({ product_code: productCode }),
    }),
  );
}

export async function quoteExaCardFunding(request: MobileRequest, cardUuid: string, sourceAsset: string, amount: string) {
  return unwrap<ExaCardQuote>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/funding-quotes`, {
      method: "POST",
      body: JSON.stringify({ source_asset: sourceAsset, amount }),
    }),
  );
}

export async function fundExaCard(request: MobileRequest, quoteUuid: string) {
  return unwrap<Record<string, unknown>>(
    await request<Record<string, unknown>>("/api/cards/funding-requests", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey("mobile-fund-card") },
      body: JSON.stringify({ quote_uuid: quoteUuid }),
    }),
  );
}

export async function unloadExaCard(request: MobileRequest, cardUuid: string, amount: string) {
  return unwrap<Record<string, unknown>>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/unload`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey("mobile-unload-card") },
      body: JSON.stringify({ amount }),
    }),
  );
}

export async function fetchExaCardAuthorizations(request: MobileRequest, cardUuid: string) {
  return unwrap<ExaCardActivity[]>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/authorizations`, { method: "GET" }),
  );
}

export async function freezeExaCard(request: MobileRequest, cardUuid: string, reason: string) {
  return unwrap<ExaCard>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/freeze`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  );
}

export async function unfreezeExaCard(request: MobileRequest, cardUuid: string, reason: string) {
  return unwrap<ExaCard>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/unfreeze`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  );
}

export async function reportExaCardLostOrStolen(request: MobileRequest, cardUuid: string, reason: string) {
  return unwrap<ExaCard>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/report-lost-stolen`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  );
}

export async function getExaCardDetailsToken(request: MobileRequest, cardUuid: string) {
  return unwrap<Record<string, unknown>>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/details-token`, { method: "POST" }),
  );
}

export async function updateExaCardControls(request: MobileRequest, cardUuid: string, controls: Record<string, boolean>) {
  return unwrap<ExaCard>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/controls`, {
      method: "PUT",
      body: JSON.stringify(controls),
    }),
  );
}

export async function updateExaCardLimits(request: MobileRequest, cardUuid: string, limits: Record<string, string | number>) {
  return unwrap<ExaCard>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/limits`, {
      method: "PUT",
      body: JSON.stringify(limits),
    }),
  );
}

export async function fetchExaCardTransactions(request: MobileRequest, cardUuid: string) {
  return unwrap<ExaCardActivity[]>(
    await request<Record<string, unknown>>(`/api/cards/${cardUuid}/transactions`, { method: "GET" }),
  );
}

export async function fetchExaCardRealtimeReplay(request: MobileRequest, afterSequence = 0) {
  return unwrap<ExaCardRealtimeReplay>(
    await request<Record<string, unknown>>(`/api/cards/realtime/replay?after_sequence=${encodeURIComponent(String(afterSequence))}`, { method: "GET" }),
  );
}
