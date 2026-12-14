import type { Ionicons } from "@expo/vector-icons";

export type BillCategoryId =
  | "airtime"
  | "mobile-data"
  | "electricity"
  | "cable-tv"
  | "internet"
  | "water"
  | "education"
  | "transportation"
  | "government"
  | "insurance"
  | "healthcare"
  | "betting"
  | "waste"
  | "other";

export type BillCategory = {
  id: BillCategoryId;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
  aliases: string[];
  providerExamples: string[];
};

export const billCategories: BillCategory[] = [
  { id: "airtime", title: "Airtime", icon: "phone-portrait-outline", aliases: ["top up", "mobile recharge", "phone"], providerExamples: ["MTN", "Airtel", "Glo", "9mobile"] },
  { id: "mobile-data", title: "Mobile Data", icon: "wifi-outline", aliases: ["data bundle", "internet bundle", "daily", "weekly", "monthly"], providerExamples: ["MTN", "Airtel", "Glo", "9mobile"] },
  { id: "electricity", title: "Electricity", icon: "flash-outline", aliases: ["power", "prepaid meter", "postpaid meter"], providerExamples: [] },
  { id: "cable-tv", title: "Cable TV", icon: "tv-outline", aliases: ["television", "subscription", "smartcard", "IUC"], providerExamples: ["DStv", "GOtv", "StarTimes"] },
  { id: "internet", title: "Internet", icon: "globe-outline", aliases: ["broadband", "wifi", "router"], providerExamples: [] },
  { id: "water", title: "Water Bills", icon: "water-outline", aliases: ["water utility"], providerExamples: [] },
  { id: "education", title: "Education", icon: "school-outline", aliases: ["school fees", "tuition", "exam"], providerExamples: [] },
  { id: "transportation", title: "Transportation", icon: "bus-outline", aliases: ["transit", "travel", "transport"], providerExamples: [] },
  { id: "government", title: "Government Payments", icon: "business-outline", aliases: ["tax", "public service", "government"], providerExamples: [] },
  { id: "insurance", title: "Insurance", icon: "shield-checkmark-outline", aliases: ["premium", "cover"], providerExamples: [] },
  { id: "healthcare", title: "Healthcare", icon: "medkit-outline", aliases: ["health", "medical"], providerExamples: [] },
  { id: "betting", title: "Betting Wallet Funding", icon: "football-outline", aliases: ["betting", "sports"], providerExamples: [] },
  { id: "waste", title: "Waste Management", icon: "leaf-outline", aliases: ["waste", "sanitation"], providerExamples: [] },
  { id: "other", title: "Other Services", icon: "ellipsis-horizontal-circle-outline", aliases: ["other bills", "services"], providerExamples: [] },
];

export function searchBillCategories(query: string): BillCategory[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return billCategories;
  return billCategories.filter((category) => {
    const searchable = [
      category.title,
      ...category.aliases,
      ...category.providerExamples,
    ].join(" ").toLocaleLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
}

export function validateBillPaymentDetails(
  category: BillCategoryId,
  recipient: string,
  amount: string,
  provider: string,
  dataPlanSelected: boolean,
): string | null {
  if (!provider) return "Choose a provider example to review the preview flow.";
  if (category === "mobile-data" && !dataPlanSelected) return "Data plans will appear when a provider catalogue is connected.";

  const normalizedRecipient = recipient.trim();
  if (!normalizedRecipient) return "Enter the recipient or account number.";
  if (normalizedRecipient.length < 4 || normalizedRecipient.length > 40) return "Check the recipient or account number.";
  if (category === "airtime" || category === "mobile-data") {
    const phoneNumber = normalizedRecipient.replace(/[\s()-]/g, "");
    if (!/^(?:\+?234|0)?[789]\d{9}$/.test(phoneNumber)) return "Enter a valid Nigerian mobile number.";
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) return "Enter a valid payment amount.";
  return null;
}
