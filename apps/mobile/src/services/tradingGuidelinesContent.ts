export type GuidelineCategoryId =
  | "getting-started"
  | "p2p-trading"
  | "express"
  | "block-trade"
  | "payments"
  | "escrow"
  | "merchants"
  | "security"
  | "trading-rules"
  | "fees-limits"
  | "appeals"
  | "prohibited"
  | "restrictions"
  | "faqs";

export type GuidelineCategory = {
  id: GuidelineCategoryId;
  title: string;
  description: string;
  icon: string;
};

export type GuidelineSection = {
  heading: string;
  paragraphs?: string[];
  steps?: string[];
  warning?: string;
};

export type GuidelineArticle = {
  id: string;
  slug: string;
  categoryId: GuidelineCategoryId;
  title: string;
  summary: string;
  updatedAt: string;
  contentVersion: string;
  acknowledgmentRequired?: boolean;
  applicableModes: Array<"p2p" | "express" | "blockTrade">;
  keywords: string[];
  sections: GuidelineSection[];
  relatedIds: string[];
};

export type GuidelineFaq = {
  id: string;
  question: string;
  answer: string;
};

export type GuidelineTutorial = {
  id: string;
  title: string;
  description: string;
  steps: string[];
  action?: "p2p" | "merchant";
  mode?: "p2p" | "express" | "blockTrade";
  actionLabel?: string;
};

export const guidelineCategories: GuidelineCategory[] = [
  { id: "getting-started", title: "Getting Started", description: "Understand the marketplace and the order flow.", icon: "compass-outline" },
  { id: "p2p-trading", title: "P2P Trading", description: "Buyer, seller, order and cancellation guidance.", icon: "people-outline" },
  { id: "express", title: "Express Trading", description: "Matching, quotes and Express order basics.", icon: "flash-outline" },
  { id: "block-trade", title: "Block Trade", description: "Institutional access, RFQs and larger trades.", icon: "business-outline" },
  { id: "payments", title: "Payment Guidelines", description: "Use the payment details shown on your order.", icon: "card-outline" },
  { id: "escrow", title: "Escrow & Asset Protection", description: "Learn what escrow does and when assets are released.", icon: "lock-closed-outline" },
  { id: "merchants", title: "Merchant Guidelines", description: "Understand merchant responsibilities and tools.", icon: "storefront-outline" },
  { id: "security", title: "Security & Fraud Prevention", description: "Recognize impersonation, scams and suspicious requests.", icon: "shield-checkmark-outline" },
  { id: "trading-rules", title: "Trading Rules", description: "Use official workflows and follow order-specific instructions.", icon: "list-outline" },
  { id: "fees-limits", title: "Fees & Limits", description: "Where to find current, account-specific amounts.", icon: "calculator-outline" },
  { id: "appeals", title: "Appeals & Disputes", description: "Preserve evidence and use the order's appeal process.", icon: "chatbox-ellipses-outline" },
  { id: "prohibited", title: "Prohibited Activities", description: "Examples of activity that may require review.", icon: "alert-circle-outline" },
  { id: "restrictions", title: "Account Restrictions", description: "Find account status and the available review route.", icon: "person-remove-outline" },
  { id: "faqs", title: "Frequently Asked Questions", description: "Quick answers to common P2P safety questions.", icon: "help-circle-outline" },
];

export const guidelineArticles: GuidelineArticle[] = [
  {
    id: "p2p-basics", slug: "p2p-trading-basics", categoryId: "getting-started",
    title: "P2P trading basics", summary: "How a peer-to-peer order connects a buyer, a seller and an escrow workflow.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p"],
    keywords: ["beginner", "how p2p works", "buy crypto", "sell crypto", "usdt", "escrow"],
    sections: [
      { heading: "How an order works", steps: ["Choose an eligible offer and review its price, limits, payment methods and terms.", "Confirm the order only after checking the amount and counterparty details.", "Follow the payment instructions inside that order and keep communication in ExaEarn.", "The seller verifies receipt independently before an authorized release completes the trade."] },
      { heading: "Choose a trading mode", paragraphs: ["P2P lets you review eligible advertisements. Express can present a matched quote when its service is available. Block Trade is intended for eligible larger-volume or institutional workflows. Availability and controls depend on current platform services and your account."] },
      { heading: "Before you begin", paragraphs: ["Complete any verification requested in the app, and add only payment methods you are authorized to use. Check current requirements in the order and your account."] },
    ],
    relatedIds: ["p2p-buyer-checklist", "escrow-explained", "payment-safety"],
  },
  {
    id: "identity-and-payment-methods", slug: "identity-and-payment-methods", categoryId: "getting-started",
    title: "Identity verification and payment methods", summary: "Find the current verification and payment setup actions in your account.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["kyc", "identity", "verification", "add payment method", "bank account", "account ownership"],
    sections: [
      { heading: "Identity verification", paragraphs: ["Verification requirements depend on the product, account and jurisdiction. Open the in-app verification flow to see what is currently required; this guide does not promise eligibility or approval."] },
      { heading: "Payment methods", steps: ["Open P2P Profile and choose Payment methods.", "Add only a payment method you are authorized to use.", "Check account ownership and supported currency before adding it.", "Use payment methods shown as available for the specific order."] },
      { heading: "Protect sensitive information", warning: "Submit identity or financial documents only through the secure in-app flow. Never send passwords, OTP codes or full payment credentials in chat." },
    ],
    relatedIds: ["p2p-basics", "payment-safety", "merchant-responsibilities"],
  },
  {
    id: "p2p-buyer-checklist", slug: "p2p-buyer-checklist", categoryId: "p2p-trading",
    title: "Buyer checklist", summary: "A careful sequence for placing and paying for a P2P order.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p"],
    keywords: ["buyer", "how to buy usdt", "payment", "paid", "false confirmation"],
    sections: [
      { heading: "Before payment", steps: ["Select an eligible advertisement and review the merchant's terms, price, limits and payment deadline.", "Confirm the order details and the permitted payment method.", "Pay the exact amount from an account that meets the order's sender requirements."] },
      { heading: "After payment", steps: ["Mark payment complete only after you have actually sent it.", "Keep the transaction reference and official receipt for your records.", "Wait for the seller to verify the funds and for the order to show the authorized release.", "If a problem occurs, use the order chat and available appeal route."] },
      { heading: "Protect your account", warning: "Never make a false payment confirmation, use an unauthorized third-party account, or move an order off-platform. A screenshot is not a substitute for sending payment." },
    ],
    relatedIds: ["payment-safety", "escrow-explained", "appeal-an-order"],
  },
  {
    id: "p2p-seller-checklist", slug: "p2p-seller-checklist", categoryId: "p2p-trading",
    title: "Seller checklist", summary: "Verify incoming funds independently before releasing cryptocurrency.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p"],
    keywords: ["seller", "release crypto", "verify payment", "fake receipt", "bank transfer"],
    sections: [
      { heading: "Verify in your payment account", steps: ["Review the order and the payment method you agreed to accept.", "Check your own bank or provider account for a completed, correctly valued payment.", "Check sender and reference details against the order instructions.", "Use the order's authorized release action only after you have verified receipt."] },
      { heading: "If something does not match", paragraphs: ["Do not release assets based only on screenshots, SMS messages, emails or a counterparty's assurances. Keep the order open and use order chat or the available appeal route to resolve discrepancies."] },
      { heading: "Why this matters", warning: "A payment can be delayed, reversed or disputed by an external provider. Escrow does not guarantee recovery of external funds." },
    ],
    relatedIds: ["verify-payment", "security-risks", "appeal-an-order"],
  },
  {
    id: "order-expiry-cancellation", slug: "order-expiry-and-cancellation", categoryId: "p2p-trading",
    title: "Order expiry and cancellation", summary: "What to consider before cancelling an unpaid or expired order.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["expired", "cancel", "payment completed but order expired", "reservation", "already paid"],
    sections: [
      { heading: "If you have not paid", paragraphs: ["An unpaid order may be cancelled or expire according to the order status and current service rules. Check the order screen before taking action; unused reservations and escrow state are managed by the platform."] },
      { heading: "If you have already sent payment", warning: "Do not cancel an order after paying just to reopen the trade. Keep your evidence and use order chat or the available appeal route so the payment can be reviewed against the order." },
      { heading: "When to contact support", paragraphs: ["Contact support if the order has expired after you sent payment, the order controls are unavailable, or the status does not match what happened. Do not send a second payment unless an authorized resolution explicitly instructs you to do so."] },
    ],
    relatedIds: ["payment-problems", "appeal-an-order", "escrow-explained"],
  },
  {
    id: "express-matching", slug: "express-matching-and-quotes", categoryId: "express",
    title: "How Express matching works", summary: "Understand matching preferences, liquidity and the quote shown before you accept.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["express"],
    keywords: ["express", "automatic matching", "how express matching works", "merchant", "best price"],
    sections: [
      { heading: "Matching overview", paragraphs: ["When available, Express may consider eligible payment methods, liquidity, merchant reliability, settlement speed and pricing to identify a counterparty. Results depend on live service data and your account eligibility."] },
      { heading: "Review before accepting", steps: ["Check the amount, asset, fiat currency, payment method, counterparty and quote expiry.", "Compare the displayed total and any disclosed fee with your intended trade.", "Accept only if the quote is executable and its terms are clear."] },
      { heading: "No guaranteed outcome", warning: "Matching does not promise the cheapest price, a specific merchant or instant settlement. Do not treat an indicative estimate as an executable quote." },
    ],
    relatedIds: ["express-quote-types", "payment-safety", "escrow-explained"],
  },
  {
    id: "express-quote-types", slug: "express-quotes-and-expiry", categoryId: "express",
    title: "Express quotes, fees and expiry", summary: "Tell indicative information apart from a quote you can accept.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["express"],
    keywords: ["quote", "indicative", "executable", "expiry", "fee", "liquidity"],
    sections: [
      { heading: "Quote types", paragraphs: ["Indicative values are informational and may change. An executable quote is a live offer that the service explicitly lets you accept; it can still expire or become unavailable before acceptance."] },
      { heading: "Before you accept", steps: ["Review the quote's expiry and the complete payable or receivable amount.", "Confirm the payment method is supported for this order.", "Do not assume a displayed estimate reserves liquidity or creates an order."] },
      { heading: "Fees and availability", paragraphs: ["Use the fee and total shown in the live order confirmation. If the service does not provide a current fee or quote, do not infer one from older screens or advertisements."] },
    ],
    relatedIds: ["express-matching", "fees-and-limits", "payment-safety"],
  },
  {
    id: "block-trade-overview", slug: "block-trade-overview", categoryId: "block-trade",
    title: "Block Trade overview", summary: "How larger-volume and institutional workflows can differ from ordinary P2P.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["blockTrade"],
    keywords: ["block trade", "institutional", "large volume", "eligibility", "due diligence"],
    sections: [
      { heading: "Access and eligibility", paragraphs: ["Block Trade access, transaction eligibility, limits, counterparty options and settlement arrangements depend on approved account permissions, required checks and available liquidity. No volume threshold is implied by this guide."] },
      { heading: "Quotes and negotiation", paragraphs: ["An indicative quote is informational. A negotiated quote reflects proposed terms but is not executable until the platform clearly makes it available for acceptance. Review expiry, asset, amount, settlement steps and counterparty before committing."] },
      { heading: "Source of funds", warning: "A transaction may require additional identity, business or source-of-funds information. Submit sensitive documents only through an authorized, secure ExaEarn workflow." },
    ],
    relatedIds: ["block-trade-rfq", "fees-and-limits", "appeal-an-order"],
  },
  {
    id: "block-trade-rfq", slug: "request-a-block-trade-quote", categoryId: "block-trade",
    title: "Requesting a Block Trade quote", summary: "Prepare an RFQ and compare the terms returned by the service.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["blockTrade"],
    keywords: ["rfq", "request for quote", "institutional quote", "quote expiry", "source of funds"],
    sections: [
      { heading: "Prepare", steps: ["Confirm that Block Trade is available for your verified account.", "Use the RFQ form provided by the platform and enter only the requested trade details.", "Provide any requested business or source-of-funds information through the authorized workflow."] },
      { heading: "Compare and confirm", steps: ["Compare eligible quotes on total price, fees, amount, counterparty and settlement terms.", "Check whether each quote is indicative, negotiated or executable.", "Accept only a current executable quote after reviewing all displayed terms."] },
      { heading: "Eligibility", warning: "This guide does not establish institutional eligibility, minimums, maximums, pricing or settlement guarantees. Use current account and quote details." },
    ],
    relatedIds: ["block-trade-overview", "fees-and-limits", "security-risks"],
  },
  {
    id: "payment-safety", slug: "payment-safety-checklist", categoryId: "payments",
    title: "Payment safety checklist", summary: "Make payments only through the method and details attached to your order.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["payment method", "bank transfer", "ExaPay", "exact amount", "third party", "reference"],
    sections: [
      { heading: "Before sending funds", steps: ["Open the active order and verify its current status.", "Use an approved payment method displayed for that order.", "Check the exact amount, reference and permitted sender details.", "Do not follow changed payment details sent outside the order workflow."] },
      { heading: "Payment mismatches", paragraphs: ["If the provider, account name, reference or amount does not match, pause and ask through order chat or the available support route before sending money. Keep transaction records for underpayments, overpayments, delays, duplicates or reversals."] },
      { heading: "Third-party payments", warning: "Use an account in your own name unless the order and current platform instructions explicitly permit another arrangement. Never make an unauthorized payment outside the order workflow." },
    ],
    relatedIds: ["payment-problems", "p2p-buyer-checklist", "security-risks"],
  },
  {
    id: "payment-problems", slug: "payment-problems-and-mismatches", categoryId: "payments",
    title: "Delayed, duplicate or incorrect payments", summary: "How to respond when a payment does not match the order.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["underpayment", "overpayment", "partial", "duplicate", "delayed", "reversed", "wrong amount"],
    sections: [
      { heading: "Pause and preserve records", steps: ["Do not send additional funds to correct a mismatch without an authorized resolution.", "Save the provider reference and account statement for the relevant transaction.", "Keep the order open when possible and explain the mismatch in order chat.", "Use the available appeal option if the order status or counterparty response requires review."] },
      { heading: "Payment reversals", paragraphs: ["External providers can delay, reject or reverse transfers. Contact your provider through its official channel and notify ExaEarn through the order or support flow. Escrow does not guarantee recovery from an external provider."] },
    ],
    relatedIds: ["payment-safety", "appeal-an-order", "order-expiry-cancellation"],
  },
  {
    id: "escrow-explained", slug: "escrow-and-asset-protection", categoryId: "escrow",
    title: "How cryptocurrency escrow works", summary: "What an escrow hold can do, and what it cannot protect against.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["escrow", "locked", "available balance", "release", "refund", "payment not received"],
    sections: [
      { heading: "Typical order flow", steps: ["Order created", "Cryptocurrency locked for the order when the service confirms the hold", "Payment sent using the displayed method", "Seller independently verifies receipt", "Authorized release completes the trade", "Order is marked complete"] },
      { heading: "Balances and release", paragraphs: ["An escrow balance is not the same as freely available balance. The order status and current service controls determine whether assets are locked, released or still under review. Never use a screenshot as proof of payment receipt."] },
      { heading: "Limitations", warning: "Escrow can reduce some counterparty risks, but it does not eliminate external payment fraud, reversals or provider disputes and does not guarantee fund recovery." },
    ],
    relatedIds: ["p2p-buyer-checklist", "p2p-seller-checklist", "appeal-an-order"],
  },
  {
    id: "merchant-responsibilities", slug: "merchant-responsibilities", categoryId: "merchants",
    title: "Merchant responsibilities", summary: "Use merchant tools responsibly and honor the terms of each active order.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["merchant", "merchant application", "advertisement", "operating hours", "collateral", "performance"],
    sections: [
      { heading: "Operating responsibly", steps: ["Keep advertisements accurate and aligned with the controls shown in your account.", "Use payment methods and accounts you are authorized to operate.", "Communicate through order chat and respond to active order obligations.", "Verify incoming funds independently before releasing assets.", "Use Express or Block Trade only when those products are enabled for your account."] },
      { heading: "Eligibility and performance", paragraphs: ["Verification, product eligibility, limits, collateral and any performance consequences are determined by current approved platform settings. Merchant history may inform platform decisions; this educational guide does not set those rules."] },
      { heading: "Sensitive documents", warning: "Do not send identity, banking or business documents through chat or an unverified link. Use only a secure in-app submission route explicitly provided by ExaEarn." },
    ],
    relatedIds: ["block-trade-overview", "security-risks", "fees-and-limits"],
  },
  {
    id: "security-risks", slug: "recognize-p2p-scams", categoryId: "security",
    title: "Recognize common P2P scams", summary: "Warning signs and safe responses to suspicious payment or support requests.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["fake receipt", "phishing", "impersonation", "otp", "password", "private key", "social engineering", "scam"],
    sections: [
      { heading: "Warning signs", paragraphs: ["A counterparty pressures you to release early, asks you to leave ExaEarn, sends a login or verification link, changes payment details in chat, or asks for an OTP, password, passcode or private key. Fake receipts and impersonated support accounts are also common warning signs."] },
      { heading: "Protect your account", steps: ["Never share passwords, OTP codes, passcodes or private keys.", "Verify funds in your own payment account, not from a screenshot or message.", "Keep trading communication in ExaEarn and follow the order's payment instructions.", "Open account security from the app rather than a link in a message.", "Use the order's report option when available, or contact support."] },
      { heading: "If you suspect fraud", warning: "Stop the interaction, do not release assets or send more funds, preserve the order and provider records, and report through the relevant order or support workflow." },
    ],
    relatedIds: ["verify-payment", "payment-safety", "report-and-appeal"],
  },
  {
    id: "verify-payment", slug: "verify-payment-before-release", categoryId: "security",
    title: "Verify payment before releasing crypto", summary: "A receipt or notification is not independent confirmation that funds arrived.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["payment completed", "release crypto", "bank account", "screenshot", "sms", "seller"],
    sections: [
      { heading: "Verification steps", steps: ["Open your bank or payment provider directly using its official app or site.", "Confirm the transaction is actually credited and not merely pending.", "Check amount, sender and reference against the order requirements.", "Release only through the authorized order control after verification."] },
      { heading: "What is not proof", warning: "Screenshots, SMS messages, emails and payment receipts can be incomplete or altered. Do not release cryptocurrency based on those items alone." },
    ],
    relatedIds: ["p2p-seller-checklist", "security-risks", "escrow-explained"],
  },
  {
    id: "appeal-an-order", slug: "appeal-a-p2p-order", categoryId: "appeals",
    title: "How to appeal an order", summary: "Prepare a clear record and use the appeal route available on the order.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["appeal", "dispute", "merchant not released crypto", "merchant has not released crypto", "payment not received", "evidence", "resolution"],
    sections: [
      { heading: "Appeal steps", steps: ["Open the relevant order and review its current details.", "Use order chat for permitted communication.", "Choose the available appeal option and dispute category.", "Submit relevant, unaltered payment or order evidence through the authorized form.", "Follow support instructions and track the order's dispute status."] },
      { heading: "Keep records", paragraphs: ["Describe the issue factually, including amounts, references and timing. Do not post passwords, OTPs, full payment credentials or unrelated personal information."] },
      { heading: "No guaranteed result", warning: "Outcomes and response times depend on the facts, evidence and current service process. This guide does not promise a resolution or timeline." },
    ],
    relatedIds: ["payment-problems", "order-expiry-cancellation", "security-risks"],
  },
  {
    id: "report-and-appeal", slug: "report-suspicious-activity", categoryId: "appeals",
    title: "Report suspicious activity", summary: "Use the order's report controls or the existing ExaEarn support route.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["report user", "block trader", "block a trader", "block user", "suspicious", "support", "fraud"],
    sections: [
      { heading: "In an active order", paragraphs: ["Open the order and use its report or appeal controls when available. Keep communication in the order and preserve the original records. Blocking a user is separate from filing a report or requesting an order review."] },
      { heading: "Outside an order", paragraphs: ["Contact ExaEarn Support from the app and provide relevant details. Do not send sensitive authentication codes or private keys to anyone, including someone claiming to be support."] },
    ],
    relatedIds: ["security-risks", "appeal-an-order", "account-restrictions"],
  },
  {
    id: "trading-conduct", slug: "trading-conduct-and-prohibited-activity", categoryId: "prohibited",
    title: "Trading conduct and prohibited activity", summary: "Examples of conduct that can create risk for other users and the marketplace.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["wash trading", "third party", "fake volume", "manipulation", "circumvent limits", "prohibited"],
    sections: [
      { heading: "Examples of high-risk conduct", paragraphs: ["Examples include financial crime such as money laundering, identity impersonation, unauthorized third-party payments, fake transaction volume, circular or wash trading, market or advertisement manipulation, merchant reputation manipulation, quote or liquidity reservation abuse, harassment, misuse of disputes, unauthorized account sharing, evading compliance checks, and off-platform settlement."] },
      { heading: "Review and restrictions", paragraphs: ["Reports and unusual activity require appropriate review; an allegation alone does not establish misconduct. Any investigation or account action is handled under the applicable platform process."] },
      { heading: "If you are unsure", warning: "Pause the transaction and ask through an authorized support channel before taking an action that could affect funds or another user's account." },
    ],
    relatedIds: ["account-restrictions", "security-risks", "merchant-responsibilities"],
  },
  {
    id: "fees-and-limits", slug: "current-fees-and-trading-limits", categoryId: "fees-limits",
    title: "Find current fees and trading limits", summary: "Check live order and account data instead of relying on an old guide.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["fee", "limits", "minimum", "maximum", "daily", "monthly", "merchant fee", "provider charge"],
    sections: [
      { heading: "Where to confirm amounts", paragraphs: ["Review the amount, fees and limits shown in the current advertisement, quote, order confirmation and account eligibility screens. Provider charges may be separate from platform charges."] },
      { heading: "No static schedule in this guide", warning: "This educational center is not connected to an authoritative fee or limits service. It does not publish fee rates, zero-fee claims, minimums, maximums or account limits. Ask support if the live amount is unclear." },
    ],
    relatedIds: ["express-quote-types", "block-trade-overview", "payment-safety"],
  },
  {
    id: "account-restrictions", slug: "understand-account-restrictions", categoryId: "restrictions",
    title: "Understand account restrictions", summary: "Use account status and support routes to understand what action is available.",
    updatedAt: "2026-12-09", contentVersion: "education-v1", applicableModes: ["p2p", "express", "blockTrade"],
    keywords: ["restricted", "merchant suspended", "appeal account", "warning", "verification"],
    sections: [
      { heading: "Different controls", paragraphs: ["Blocking a counterparty is a personal safety control. Reporting asks for review of behavior. An account or merchant restriction is a separate platform action and should be viewed in the account status or notice where available."] },
      { heading: "What to do", steps: ["Read the account notice and check whether additional verification is requested.", "Use the appeal or support action provided with that notice.", "Provide only requested information through a secure in-app flow.", "Do not create another account or move an active trade off-platform to bypass a restriction."] },
      { heading: "Confidential reviews", warning: "This guide does not reveal internal review methods or guarantee that a restriction will be changed." },
    ],
    relatedIds: ["report-and-appeal", "trading-conduct", "security-risks"],
  },
];

export const guidelineFaqs: GuidelineFaq[] = [
  { id: "safe", question: "Is P2P trading safe?", answer: "Use the official order flow, check every instruction and verify payment independently. Escrow can reduce some risks but cannot eliminate external payment fraud or guarantee recovery." },
  { id: "escrow", question: "How does cryptocurrency escrow work?", answer: "When an order confirms an escrow hold, crypto is restricted for that order until the platform's authorized release or resolution process changes its status." },
  { id: "not-released", question: "What if the seller has not released crypto?", answer: "Keep the order active, use order chat and the available appeal action, and preserve your payment records. Do not pay again or move the conversation off-platform." },
  { id: "wrong-amount", question: "What if I paid the wrong amount?", answer: "Pause and preserve the provider reference. Explain the mismatch in order chat and use the appeal or support route. Do not send additional funds without an authorized resolution." },
  { id: "third-party", question: "Can I pay from another person's account?", answer: "Only if the order and current platform instructions explicitly permit it. Otherwise use a payment account that meets the order's sender requirements." },
  { id: "cancel-after-pay", question: "Can I cancel after sending payment?", answer: "Do not cancel after paying to reopen the trade. Keep the order and use its chat or appeal process so the payment can be reviewed." },
  { id: "express", question: "How does Express select merchants?", answer: "When enabled, matching may consider eligibility, payment compatibility, available liquidity, pricing and merchant reliability. It does not guarantee the cheapest price or instant settlement." },
  { id: "block-trade", question: "What is Block Trade?", answer: "It is a larger-volume or institutional workflow where eligibility, quotes, due diligence and settlement arrangements depend on account permissions and live service configuration." },
  { id: "institutional", question: "How do I request an institutional quote?", answer: "Use the Block Trade or institutional actions available to your verified account. The current service must explicitly provide an RFQ flow; this guide does not create one." },
  { id: "merchant", question: "How do I apply to become a merchant?", answer: "Open P2P Profile → Merchant application and review the current in-app requirements. Approval and product access are determined by the platform." },
  { id: "report", question: "How do I report suspicious activity?", answer: "Use the report or appeal action on the order when available, or contact Support from the app. Never share passwords, OTPs or private keys." },
  { id: "block", question: "How do I block another user?", answer: "Use the Block user action on an eligible order or manage your blocked list from P2P Profile → P2P Settings → Blocked Users. Blocking is separate from filing a report or requesting an appeal." },
  { id: "restriction", question: "What if my merchant account is restricted?", answer: "Read the notice in your account and use its appeal or support route. Do not try to evade restrictions with another account." },
];

export const guidelineTutorials: GuidelineTutorial[] = [
  { id: "buy", title: "How to buy cryptocurrency", description: "Review an offer and follow the order's payment instructions.", steps: ["Open the P2P marketplace and choose Buy.", "Review merchant details, price, limits and terms.", "Confirm the order and use only its displayed payment instructions.", "Mark paid only after sending funds; wait for authorized release."], action: "p2p", actionLabel: "Open marketplace" },
  { id: "sell", title: "How to sell cryptocurrency", description: "Create an order and verify incoming funds before release.", steps: ["Open P2P and choose Sell.", "Review the offer and order details.", "Wait for the buyer's payment and verify it directly with your provider.", "Release only through the order after confirming receipt."], action: "p2p", actionLabel: "Open marketplace" },
  { id: "express", title: "How to use Express", description: "Check whether a live quote is available for your account.", steps: ["Open Express from P2P.", "Enter the amount and compatible payment method.", "Review whether the result is indicative or executable.", "Accept only a current executable quote after checking expiry and total."], action: "p2p", mode: "express", actionLabel: "Open Express" },
  { id: "block", title: "How to request a Block Trade quote", description: "Use the institutional workflow only when enabled for your account.", steps: ["Review account eligibility and any verification requests.", "Open the Block Trade or RFQ action provided by the app.", "Compare quote status, amount, expiry, fees and settlement terms.", "Accept only an executable quote you have reviewed."], action: "p2p", mode: "blockTrade", actionLabel: "Open Block Trade" },
  { id: "verify", title: "How to verify a payment", description: "Check your provider account before releasing cryptocurrency.", steps: ["Open the official payment-provider app or site yourself.", "Confirm funds are credited, not pending.", "Compare amount, sender and reference to the order.", "Use the authorized release action only after verification."] },
  { id: "ad", title: "How to create an advertisement", description: "Review the current form and platform requirements before publishing.", steps: ["Open P2P Profile and choose Merchant Center or Post Ad.", "Check the live asset, fiat, amount and payment options.", "Review all terms and confirm you can meet active orders.", "Publish only if the app confirms eligibility and the values are correct."], action: "p2p", actionLabel: "Open P2P" },
  { id: "merchant", title: "How to apply to become a merchant", description: "Use the existing application flow; requirements are account-specific.", steps: ["Open P2P Profile → Merchant application.", "Select the appropriate merchant category.", "Review current eligibility and verification requirements.", "Submit only through the secure in-app form."], action: "merchant", actionLabel: "Open merchant application" },
  { id: "report", title: "How to block or report a user", description: "Blocking and reporting are separate actions.", steps: ["Open the relevant order or P2P Profile controls.", "Use the order's report action to request a review.", "Manage your personal blocked-user list in P2P Settings.", "Contact Support if the relevant action is unavailable."], action: "p2p", actionLabel: "Open P2P Profile" },
  { id: "appeal", title: "How to submit an appeal", description: "Use the appeal controls on the relevant order.", steps: ["Open the order and review its current status.", "Communicate through order chat where possible.", "Choose an available appeal category.", "Submit relevant evidence and track the status in the order."], action: "p2p", actionLabel: "Open orders" },
];

export const popularGuidelineSearches = [
  "How to buy USDT",
  "Merchant has not released crypto",
  "Payment completed but order expired",
  "How Express matching works",
  "How to request a Block Trade quote",
  "Fake payment receipt",
];

export function searchGuidelineArticles(
  query: string,
  categoryId?: GuidelineCategoryId | null,
): GuidelineArticle[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  return guidelineArticles.filter((article) => {
    if (categoryId && article.categoryId !== categoryId) return false;
    if (!normalizedQuery) return true;
    const category = guidelineCategories.find((item) => item.id === article.categoryId);
    const searchableText = [
      article.title,
      article.summary,
      category?.title ?? "",
      ...article.keywords,
      ...article.sections.flatMap((section) => [
        section.heading,
        ...(section.paragraphs ?? []),
        ...(section.steps ?? []),
        section.warning ?? "",
      ]),
    ].join(" ").toLocaleLowerCase();
    return normalizedQuery.split(/\s+/).every((term) => searchableText.includes(term));
  });
}

export function getRelatedGuidelineArticles(article: GuidelineArticle, limit = 3): GuidelineArticle[] {
  return article.relatedIds
    .map((id) => guidelineArticles.find((candidate) => candidate.id === id))
    .filter((candidate): candidate is GuidelineArticle => Boolean(candidate))
    .slice(0, Math.max(0, limit));
}
