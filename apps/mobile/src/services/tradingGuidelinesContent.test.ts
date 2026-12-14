import {
  getRelatedGuidelineArticles,
  guidelineArticles,
  guidelineCategories,
  guidelineFaqs,
  guidelineTutorials,
  searchGuidelineArticles,
} from "./tradingGuidelinesContent";
import { selectAuthorizedPublishedContent } from "./tradingGuidelinesApi";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function runTradingGuidelinesContentTests() {
  assert(guidelineCategories.length === 14, "Every requested guideline topic should have a category.");
  assert(guidelineArticles.some((article) => article.id === "p2p-buyer-checklist"), "P2P buyer guidance must be available.");
  assert(guidelineArticles.some((article) => article.id === "express-matching"), "Express guidance must be available.");
  assert(guidelineArticles.some((article) => article.id === "block-trade-overview"), "Block Trade guidance must be available.");
  assert(searchGuidelineArticles("How to buy USDT").some((article) => article.id === "p2p-buyer-checklist"), "Search should match popular queries to relevant articles.");
  assert(searchGuidelineArticles("merchant has not released crypto").some((article) => article.id === "appeal-an-order"), "Search should find order dispute guidance.");
  assert(searchGuidelineArticles("payment completed but order expired").some((article) => article.id === "order-expiry-cancellation"), "Search should find payment-after-expiry guidance.");
  assert(searchGuidelineArticles("RFQ", "block-trade").some((article) => article.id === "block-trade-rfq"), "Category filters should scope article results.");
  assert(searchGuidelineArticles("no article matches this phrase").length === 0, "Unknown search phrases should return an empty result.");
  const buyerArticle = guidelineArticles.find((article) => article.id === "p2p-buyer-checklist");
  assert(Boolean(buyerArticle && getRelatedGuidelineArticles(buyerArticle).length > 0), "Related articles should resolve to published educational content.");
  assert(guidelineFaqs.length >= 10, "Frequently asked safety questions should be available.");
  assert(guidelineTutorials.length === 9, "All requested interactive tutorial flows should be represented.");
  const contentRecords = [
    { id: "published-en", language: "en", publicationStatus: "published" as const, authorized: true },
    { id: "draft-en", language: "en", publicationStatus: "draft" as const, authorized: true },
    { id: "unauthorized-en", language: "en", publicationStatus: "published" as const, authorized: false },
    { id: "published-fr", language: "fr", publicationStatus: "published" as const, authorized: true },
  ];
  assert(selectAuthorizedPublishedContent(contentRecords, "en").map((record) => record.id).join() === "published-en", "Backend content selection must require published, authorized content in the exact requested language.");
  assert(selectAuthorizedPublishedContent(contentRecords, "").length === 0, "Content selection must not guess a fallback language.");
  return "Trading guidelines content checks passed.";
}
