import type { GuidelineSection } from "./tradingGuidelinesContent";

export type GuidelinePublicationState = "draft" | "published" | "archived";

export type ApiGuidelineCategory = {
  id: string;
  title: string;
  description: string;
  language: string;
  publicationStatus: GuidelinePublicationState;
  authorized: boolean;
  sortOrder: number;
};

export type ApiGuidelineArticle = {
  id: string;
  slug: string;
  categoryId: string;
  title: string;
  summary: string;
  sections: GuidelineSection[];
  language: string;
  publicationStatus: GuidelinePublicationState;
  authorized: boolean;
  version: string;
  effectiveDate: string | null;
  lastUpdated: string;
  applicableModes: string[];
  merchantCategories: string[];
  jurisdictions: string[];
  relatedArticleIds: string[];
  acknowledgmentRequired?: boolean;
};

export type ApiGuidelineFaq = {
  id: string;
  slug: string;
  title: string;
  payload: { question: string; answer: string };
  language: string;
  publicationStatus: GuidelinePublicationState;
  authorized: boolean;
};

export type ApiGuidelineAnnouncement = {
  id: string;
  slug: string;
  payload: { body: string; relatedArticleId?: string | null; expiresAt?: string | null };
  title: string;
  language: string;
  publicationStatus: GuidelinePublicationState;
  authorized: boolean;
  lastUpdated: string;
};

export type ApiP2PFeeAndLimitSchedule = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  payload: {
    fees?: Array<{ name: string; amount: string; currency: string; basis: string }>;
    limits?: Array<{ name: string; minimum: string | null; maximum: string | null; currency: string }>;
  };
  language: string;
  publicationStatus: GuidelinePublicationState;
  authorized: boolean;
  version: string;
  effectiveDate: string | null;
  lastUpdated: string;
  applicableModes: string[];
  jurisdictions: string[];
};

export type ApiMerchantGuidelineRequirement = {
  id: string;
  slug: string;
  title: string;
  payload: { requirements: Array<{ title: string; description: string }> };
  language: string;
  publicationStatus: GuidelinePublicationState;
  authorized: boolean;
  merchantCategories: string[];
  jurisdictions: string[];
};

export type GuidelineAcknowledgmentRequest = {
  slug: string;
  language: string;
  version: string;
  accepted: true;
};

export type GuidelineAcknowledgmentResponse = {
  acknowledgmentId: string;
  slug: string;
  version: string;
  acceptedAt: string;
  status: "accepted";
};

export type GuidelineArticleFeedbackRequest = {
  slug: string;
  language: string;
  version: string;
  helpful: boolean;
};

export const guidelineApiContract = {
  categories: "GET /api/v1/trading-guidelines/categories?language={language}",
  articles: "GET /api/v1/trading-guidelines/articles?language={language}&category={category}",
  article: "GET /api/v1/trading-guidelines/articles/{slug}?language={language}",
  search: "GET /api/v1/trading-guidelines/search?q={query}&language={language}",
  faqs: "GET /api/v1/trading-guidelines/faqs?language={language}",
  announcements: "GET /api/v1/trading-guidelines/announcements?language={language}",
  feesAndLimits: "GET /api/v1/trading-guidelines/fees-and-limits?mode={mode}&jurisdiction={jurisdiction}",
  merchantRequirements: "GET /api/v1/trading-guidelines/merchant-requirements?category={category}",
  acknowledgment: "POST /api/v1/trading-guidelines/acknowledgments",
  feedback: "POST /api/v1/trading-guidelines/articles/{id}/feedback",
} as const;

type RequestOptions = {
  method?: string;
  body?: string;
  headers?: Record<string, string>;
};

export type GuidelineRequester = <T>(path: string, options?: RequestOptions) => Promise<T>;

export function getGuidelineCategories(request: GuidelineRequester, language: string) {
  return request<{ data: ApiGuidelineCategory[] }>(`/api/v1/trading-guidelines/categories?language=${encodeURIComponent(language)}`);
}

export function getGuidelineArticles(request: GuidelineRequester, language: string) {
  return request<{ data: ApiGuidelineArticle[] }>(`/api/v1/trading-guidelines/articles?language=${encodeURIComponent(language)}`);
}

export function searchGuidelines(request: GuidelineRequester, query: string, language: string, category?: string | null) {
  const params = new URLSearchParams({ q: query, language });
  if (category) params.set("category", category);
  return request<{ data: ApiGuidelineArticle[] }>(`/api/v1/trading-guidelines/search?${params.toString()}`);
}

export function getGuidelineArticle(request: GuidelineRequester, slug: string, language: string) {
  return request<{ data: ApiGuidelineArticle }>(`/api/v1/trading-guidelines/articles/${encodeURIComponent(slug)}?language=${encodeURIComponent(language)}`);
}

export function getGuidelineFaqs(request: GuidelineRequester, language: string) {
  return request<{ data: ApiGuidelineFaq[] }>(`/api/v1/trading-guidelines/faqs?language=${encodeURIComponent(language)}`);
}

export function getGuidelineAnnouncements(request: GuidelineRequester, language: string) {
  return request<{ data: ApiGuidelineAnnouncement[] }>(`/api/v1/trading-guidelines/announcements?language=${encodeURIComponent(language)}`);
}

export function getGuidelineFeeSchedules(request: GuidelineRequester, language: string) {
  return request<{ data: ApiP2PFeeAndLimitSchedule[] }>(`/api/v1/trading-guidelines/fees-and-limits?language=${encodeURIComponent(language)}`);
}

export function getMerchantGuidelineRequirements(request: GuidelineRequester, language: string) {
  return request<{ data: ApiMerchantGuidelineRequirement[] }>(`/api/v1/trading-guidelines/merchant-requirements?language=${encodeURIComponent(language)}`);
}

export function submitGuidelineAcknowledgment(
  request: GuidelineRequester,
  payload: GuidelineAcknowledgmentRequest,
) {
  return request<{ data: GuidelineAcknowledgmentResponse }>("/api/v1/trading-guidelines/acknowledgments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function submitGuidelineFeedback(
  request: GuidelineRequester,
  payload: GuidelineArticleFeedbackRequest,
) {
  return request<{ data: { recorded: boolean; status: "accepted" } }>(
    `/api/v1/trading-guidelines/articles/${encodeURIComponent(payload.slug)}/feedback`,
    {
      method: "POST",
      body: JSON.stringify({ language: payload.language, version: payload.version, helpful: payload.helpful }),
    },
  );
}

export function selectAuthorizedPublishedContent<T extends {
  language: string;
  publicationStatus: GuidelinePublicationState;
  authorized: boolean;
}>(records: readonly T[], language: string): T[] {
  const requestedLanguage = language.trim().toLowerCase();
  if (!requestedLanguage) return [];
  return records.filter((record) =>
    record.publicationStatus === "published"
    && record.authorized
    && record.language.trim().toLowerCase() === requestedLanguage,
  );
}
