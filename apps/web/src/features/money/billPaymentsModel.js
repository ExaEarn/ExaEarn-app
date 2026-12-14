export const BILL_PAYMENT_CATEGORIES = [
  { id: "airtime", title: "Airtime", icon: "phone", aliases: ["top up", "mobile recharge", "phone"], providerExamples: ["MTN", "Airtel", "Glo", "9mobile"] },
  { id: "mobile-data", title: "Mobile Data", icon: "wifi", aliases: ["data bundle", "internet bundle", "daily", "weekly", "monthly"], providerExamples: ["MTN", "Airtel", "Glo", "9mobile"] },
  { id: "electricity", title: "Electricity", icon: "zap", aliases: ["power", "prepaid meter", "postpaid meter"], providerExamples: [] },
  { id: "cable-tv", title: "Cable TV", icon: "tv", aliases: ["television", "subscription", "smartcard", "IUC"], providerExamples: ["DStv", "GOtv", "StarTimes"] },
  { id: "internet", title: "Internet", icon: "globe", aliases: ["broadband", "wifi", "router"], providerExamples: [] },
  { id: "water", title: "Water Bills", icon: "droplet", aliases: ["water utility"], providerExamples: [] },
  { id: "education", title: "Education", icon: "school", aliases: ["school fees", "tuition", "exam"], providerExamples: [] },
  { id: "transportation", title: "Transportation", icon: "bus", aliases: ["transit", "travel", "transport"], providerExamples: [] },
  { id: "government", title: "Government Payments", icon: "landmark", aliases: ["tax", "public service", "government"], providerExamples: [] },
  { id: "insurance", title: "Insurance", icon: "shield", aliases: ["premium", "cover"], providerExamples: [] },
  { id: "healthcare", title: "Healthcare", icon: "heart-pulse", aliases: ["health", "medical"], providerExamples: [] },
  { id: "betting", title: "Betting Wallet Funding", icon: "trophy", aliases: ["betting", "sports"], providerExamples: [] },
  { id: "waste", title: "Waste Management", icon: "leaf", aliases: ["waste", "sanitation"], providerExamples: [] },
  { id: "other", title: "Other Services", icon: "ellipsis", aliases: ["other bills", "services"], providerExamples: [] },
];

export const BILL_PAYMENT_FEATURE_FLAGS = {
  scheduledPayments: false,
  automaticRenewals: false,
  reminders: false,
  cashback: false,
  internationalPayments: false,
  countryCurrencySelection: false,
};

export function filterBillPaymentCategories(query, categories = BILL_PAYMENT_CATEGORIES) {
  const terms = String(query || "").trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return categories;

  return categories.filter((category) => {
    const searchable = [
      category.title,
      ...category.aliases,
      ...category.providerExamples,
    ].join(" ").toLocaleLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
}

export function validateBillPaymentDetails({ category, provider, recipient, amount, dataPlanSelected }) {
  if (!provider) return "Choose a provider example to review the preview flow.";
  if (category === "mobile-data" && !dataPlanSelected) {
    return "Data plans will appear when a provider catalogue is connected.";
  }
  const normalizedRecipient = String(recipient || "").trim();
  if (!normalizedRecipient || normalizedRecipient.length < 4 || normalizedRecipient.length > 40) {
    return "Enter a valid recipient or account reference.";
  }
  if (category === "airtime" || category === "mobile-data") {
    const phoneNumber = normalizedRecipient.replace(/[\s()-]/g, "");
    if (!/^(?:\+?234|0)?[789]\d{9}$/.test(phoneNumber)) {
      return "Enter a valid Nigerian mobile number.";
    }
  }
  if (category !== "mobile-data" && (!Number.isFinite(Number(amount)) || Number(amount) <= 0)) {
    return "Enter a valid payment amount.";
  }
  return "";
}
