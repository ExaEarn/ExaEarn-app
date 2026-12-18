import { adminHttp } from "./http";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function getCustodyOverview() {
  const response = await adminHttp.get("/admin/v1/custody/overview");
  return response.data?.data ?? response.data;
}

export async function getCustodyWallets() {
  const response = await adminHttp.get("/admin/v1/custody/wallets");
  return response.data?.data ?? [];
}

export async function getCustodyWithdrawals() {
  const response = await adminHttp.get("/admin/v1/custody/withdrawals");
  return response.data?.data ?? [];
}

export async function getCustodyReconciliation() {
  const response = await adminHttp.get("/admin/v1/custody/reconciliation");
  return response.data?.data ?? null;
}

export async function enrollCustodyWallet(payload) {
  const response = await adminHttp.post("/admin/v1/custody/wallets/enroll", payload);
  return response.data?.data ?? response.data;
}

export async function activateCustodyWallet(walletId, approverIds) {
  const response = await adminHttp.post(`/admin/v1/custody/wallets/${encodeURIComponent(walletId)}/activate`, {
    approver_ids: approverIds,
  });
  return response.data?.data ?? response.data;
}

export async function suspendCustodyWallet(walletId, reason) {
  const response = await adminHttp.post(`/admin/v1/custody/wallets/${encodeURIComponent(walletId)}/suspend`, {
    reason,
  });
  return response.data?.data ?? response.data;
}

const defaultModuleActions = {
  users: ["view profile", "remove profile image", "suspend profile images", "freeze account", "reset 2FA", "review risk", "open wallet"],
  wallets: ["view ledger", "freeze wallet", "queue sweep", "reconcile"],
  transactions: ["view receipt", "mark reviewed", "flag suspicious", "export trail"],
  trading: ["pause pair", "update limits", "adjust fee", "open order book"],
  exaai: ["view readiness", "update entitlements", "pause strategy", "safe resume", "disable new risk", "review alerts"],
  "listing-center": ["review application", "recommend approval", "configure asset", "run listing tests", "schedule launch", "emergency control"],
  institutional: ["review application", "activate institution", "set VIP tier", "restrict account", "create fee profile", "view audit"],
  otc: ["configure market", "register LP", "review RFQ", "submit quote", "run reconciliation", "view audit"],
  "market-makers": ["review application", "activate profile", "assign market", "check capital", "run health snapshot", "mass cancel"],
  margin: ["run reconciliation", "view lending pools", "review liquidations", "review bad debt", "pause margin asset"],
  p2p: ["freeze trade", "release escrow", "open dispute", "message trader"],
  staking: ["pause pool", "update APR", "settle rewards", "view positions"],
  rewards: ["pause rule", "edit rule", "run simulation", "view claims"],
  nft: ["approve collection", "reject collection", "update royalty", "view sales"],
  agritech: ["approve project", "verify report", "release tranche", "view farmers"],
  sports: ["verify athlete", "approve pool", "settle reward", "view ranking"],
  edtech: ["approve course", "review lesson", "issue certificate", "view learners"],
  crowdfunding: ["approve campaign", "reject campaign", "freeze campaign", "view votes", "view tx"],
  lottery: ["close draw", "verify winners", "publish result", "audit fairness"],
  giftcard: ["update rate", "disable card", "approve order", "view inventory"],
  exacard: ["run reconciliation", "review disputes", "check treasury", "view provider health", "audit card controls"],
  exapay: ["review merchant", "approve KYB", "restrict merchant", "run reconciliation", "view payment", "view webhook"],
  campaigns: ["schedule broadcast", "pause campaign", "view analytics", "duplicate"],
  kyc: ["approve KYC", "reject KYC", "request resubmission", "flag risk"],
  treasury: ["approve withdrawal", "queue sweep", "lock wallet", "run solvency check"],
  notifications: ["send test", "schedule", "pause broadcast", "view delivery"],
  logs: ["view event", "export evidence", "mark reviewed", "open actor"],
  security: ["block IP", "block device", "escalate alert", "mark resolved"],
  admins: ["invite admin", "disable admin", "reset access", "view sessions"],
  roles: ["create role", "clone role", "assign permissions", "audit role"],
  permissions: ["grant permission", "revoke permission", "audit permission", "sync policy"],
  settings: ["update setting", "stage change", "rollback", "audit config"],
  "system-monitor": ["restart worker", "clear queue", "open logs", "run health check"],
};

function getModuleKeyFromPath(path) {
  return path.replace("/admin/", "").replace("/admin", "dashboard") || "dashboard";
}

function isHtmlFallbackResponse(value) {
  return typeof value === "string" && /<!doctype html|<html/i.test(value);
}

function normalizeRows(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.data)) return value.data;
  if (Array.isArray(value?.rows)) return value.rows;
  return null;
}

const mockUsers = [
  { id: 101, email: "amina@exaearn.com", username: "amina", balance: "$18,540", status: "active", kyc: "Level 2", created_at: "2026-03-10" },
  { id: 102, email: "tobi@exaearn.com", username: "tobi", balance: "$6,214", status: "frozen", kyc: "Level 1", created_at: "2026-03-14" },
  { id: 103, email: "miriam@exaearn.com", username: "miriam", balance: "$52,901", status: "active", kyc: "Level 3", created_at: "2026-03-18" },
  { id: 104, email: "david@exaearn.com", username: "david", balance: "$1,120", status: "review", kyc: "Pending", created_at: "2026-03-21" },
];

const modulePayloads = {
  "/admin/users": {
    headline: "User command center",
    rows: mockUsers,
    actions: ["view", "remove profile image", "suspend profile images", "freeze", "unfreeze", "adjust balance", "view logs", "view wallets", "view devices", "view rewards", "view staking", "view trades", "view referrals"],
  },
  "/admin/wallets": {
    headline: "Wallet liquidity and address management",
    stats: [
      { label: "Hot Wallets", value: "12" },
      { label: "Frozen Wallets", value: "3" },
      { label: "Pending Sweeps", value: "27" },
    ],
    rows: [
      { asset: "USDT", owner: "amina", balance: "12,400", address: "0x91...a11", status: "active" },
      { asset: "EXA", owner: "miriam", balance: "84,320", address: "0x44...f88", status: "active" },
      { asset: "XRP", owner: "tobi", balance: "7,100", address: "rHf...q1m", status: "frozen" },
    ],
    actions: defaultModuleActions.wallets,
  },
  "/admin/transactions": {
    headline: "Transaction monitoring, fraud review, receipts, and ledger status",
    stats: [
      { label: "Pending Review", value: "31" },
      { label: "Completed Today", value: "8,904" },
      { label: "Flagged", value: "7" },
    ],
    rows: [
      { tx_id: "TX-90821", user: "amina", type: "deposit", asset: "USDT", amount: "$4,200", status: "completed", risk: "low" },
      { tx_id: "TX-90822", user: "tobi", type: "withdrawal", asset: "XRP", amount: "$1,140", status: "review", risk: "medium" },
      { tx_id: "TX-90823", user: "miriam", type: "swap", asset: "EXA/USDT", amount: "$9,880", status: "completed", risk: "low" },
    ],
    actions: defaultModuleActions.transactions,
  },
  "/admin/trading": {
    headline: "Market structure and pair controls",
    rows: [
      { pair: "EXA/USDT", fee: "0.10%", min: "5", max: "100,000", precision: "4", status: "active" },
      { pair: "XRP/USDT", fee: "0.12%", min: "10", max: "250,000", precision: "3", status: "active" },
      { pair: "EXA/XRP", fee: "0.15%", min: "25", max: "50,000", precision: "4", status: "paused" },
    ],
    actions: defaultModuleActions.trading,
  },
  "/admin/exaai": {
    headline: "ExaAI operations, entitlement controls, strategy governance, and risk state",
    stats: [
      { label: "System Operations", value: "Backend required" },
      { label: "Active Sessions", value: "Backend required" },
      { label: "Private Realtime", value: "Sequenced" },
    ],
    rows: [
      { area: "Entitlements", status: "server-side", note: "Plans unlock capability limits without forcing a risk strategy." },
      { area: "Strategies", status: "governed", note: "Strategy versions move through review states before production." },
      { area: "Execution", status: "canonical", note: "Live mode routes through normal Spot/Futures risk, OMS and ledger paths." },
    ],
    actions: defaultModuleActions.exaai,
  },
  "/admin/listing-center": {
    headline: "Token application review, integration testing, launch scheduling, and post-listing controls",
    stats: [
      { label: "Applications", value: "Backend required" },
      { label: "Live Listings", value: "Backend required" },
      { label: "Launch Gate", value: "Maker-checker" },
    ],
    rows: [
      { area: "Applicant Portal", status: "active", note: "External teams submit applications through the dedicated listing portal." },
      { area: "Review Workflow", status: "gated", note: "Compliance, technical, security, liquidity, and final approvals are separated." },
      { area: "Listing Launch", status: "pre-launch only", note: "Approval does not activate deposits, withdrawals, or trading." },
    ],
    actions: defaultModuleActions["listing-center"],
  },
  "/admin/institutional": {
    headline: "Institutional accounts, VIP tiers, subaccounts, API segregation, and treasury controls",
    stats: [
      { label: "Institutions", value: "Backend required" },
      { label: "Applications", value: "Backend required" },
      { label: "Maker-checker", value: "Enabled" },
    ],
    rows: [
      { area: "Applications", status: "review workflow", note: "KYB and risk state transitions are maker-checker controlled." },
      { area: "Subaccounts", status: "canonical ledger", note: "Subaccounts map to account projections; no duplicate wallet balance source." },
      { area: "VIP Fees", status: "server-side", note: "Fee profile snapshots are calculated by backend fee services." },
      { area: "API Segregation", status: "scoped", note: "Developer API keys can be scoped to institution and subaccount." },
    ],
    actions: defaultModuleActions.institutional,
  },
  "/admin/market-makers": {
    headline: "Market maker and liquidity provider operations",
    stats: [
      { label: "Applications", value: "Backend required" },
      { label: "Profiles", value: "Backend required" },
      { label: "Assignments", value: "Backend required" },
    ],
    rows: [
      { area: "Program", status: "maker-checker", note: "Only approved institutional MARKET_MAKER subaccounts can activate." },
      { area: "Capital", status: "canonical ledger", note: "Readiness checks use institutional subaccount ledger projections." },
      { area: "Liquidity", status: "no fake volume", note: "Quote health is separated from real OMS executions and market volume." },
      { area: "Controls", status: "enabled", note: "Safety mode, mass cancel, rebates and surveillance are audited." },
    ],
    actions: defaultModuleActions["market-makers"],
  },
  "/admin/otc": {
    headline: "Institutional OTC, RFQ and block trading operations",
    stats: [
      { label: "Open RFQs", value: "Backend required" },
      { label: "Providers", value: "Backend required" },
      { label: "Settlements", value: "Backend required" },
    ],
    rows: [
      { area: "RFQ Engine", status: "server authoritative", note: "Quotes, expiry, acceptance and settlement are backend controlled." },
      { area: "Liquidity Providers", status: "explicit opt-in", note: "Phase 15C market makers are not OTC LPs until configured." },
      { area: "Settlement", status: "canonical ledger", note: "Internal MM settlement posts balanced ledger entries." },
      { area: "Market Data", status: "isolated", note: "OTC trades do not update public Spot last price or candles by default." },
    ],
    actions: defaultModuleActions.otc,
  },
  "/admin/margin": {
    headline: "Margin risk, lending pool health, liquidations, and reconciliation",
    stats: [
      { label: "Data source", value: "Backend required" },
      { label: "Controls", value: "Monitored" },
      { label: "Unsafe actions", value: "Disabled" },
    ],
    rows: [
      { area: "Accounts", status: "backend required", note: "Use /api/margin/accounts for authenticated operational data." },
      { area: "Lending pools", status: "backend required", note: "No synthetic pool liquidity is displayed." },
      { area: "Liquidations", status: "backend required", note: "Admin cannot choose prices or fabricate liquidations." },
      { area: "Reconciliation", status: "backend required", note: "Findings must come from MarginReconciliationService." },
    ],
    actions: defaultModuleActions.margin,
  },
  "/admin/p2p": {
    headline: "Escrow-backed peer marketplace supervision",
    rows: [
      { trade: "P2P-4401", buyer: "amina", seller: "jay", fiat: "NGN", amount: "$640", escrow: "locked", status: "active" },
      { trade: "P2P-4402", buyer: "tobi", seller: "miriam", fiat: "NGN", amount: "$2,100", escrow: "disputed", status: "review" },
    ],
    actions: defaultModuleActions.p2p,
  },
  "/admin/rewards": {
    headline: "Reward engine rules and campaign incentives",
    rows: [
      { type: "check-in", rule: "daily streak", reward: "3 EXA", status: "active" },
      { type: "referral", rule: "level-1 referrer", reward: "5%", status: "active" },
      { type: "staking", rule: "90 day lock", reward: "14% APR", status: "active" },
      { type: "airdrop", rule: "campaign vault", reward: "15,000 EXA", status: "scheduled" },
    ],
    actions: defaultModuleActions.rewards,
  },
  "/admin/staking": {
    headline: "Pool management and lock logic",
    rows: [
      { pool: "EXA Core", apr: "12%", lock: "30 days", reward_token: "EXA", status: "active" },
      { pool: "EXA Prime", apr: "18%", lock: "90 days", reward_token: "EXA", status: "active" },
      { pool: "USDT Vault", apr: "8%", lock: "15 days", reward_token: "USDT", status: "disabled" },
    ],
    actions: defaultModuleActions.staking,
  },
  "/admin/nft": {
    headline: "Creator approvals and sale performance",
    rows: [
      { collection: "Exa Origins", creator: "studio-9", royalty: "7.5%", sales: "$48,200", status: "approved" },
      { collection: "Scout Elite", creator: "talent-labs", royalty: "5%", sales: "$19,040", status: "review" },
    ],
    actions: defaultModuleActions.nft,
  },
  "/admin/agritech": {
    headline: "Farm capital deployment and harvest tracking",
    rows: [
      { project: "Kano Rice Cluster", goal: "$120k", raised: "$78k", farmers: "34", status: "funding" },
      { project: "Ogun Poultry Chain", goal: "$90k", raised: "$91k", farmers: "18", status: "active" },
    ],
    actions: defaultModuleActions.agritech,
  },
  "/admin/sports": {
    headline: "Sports talent pool, sponsorship, scoring, and settlement controls",
    rows: [
      { athlete: "Kendrick A.", pool: "Elite Trials", scouts: "18", score: "91", status: "approved" },
      { athlete: "Musa K.", pool: "Regional Camp", scouts: "7", score: "82", status: "review" },
    ],
    actions: defaultModuleActions.sports,
  },
  "/admin/edtech": {
    headline: "Course publishing, learn-to-earn rewards, instructors, and certificates",
    rows: [
      { course: "Web3 Finance Basics", instructor: "Ada Labs", learners: "4,820", reward: "2 EXA", status: "active" },
      { course: "Farm Ledger Ops", instructor: "AgriNode", learners: "920", reward: "4 EXA", status: "review" },
    ],
    actions: defaultModuleActions.edtech,
  },
  "/admin/crowdfunding": {
    headline: "Escrow-backed campaigns, governance voting, vendor payouts, and refunds",
    actions: ["approve campaign", "reject campaign", "freeze campaign", "unfreeze campaign", "blacklist user", "view votes", "view tx"],
    stats: [
      { label: "Active Campaigns", value: "48" },
      { label: "Frozen Campaigns", value: "5" },
      { label: "Pending Requests", value: "37" },
    ],
    rows: [
      { campaign: "Solar Cold Room", manager: "0x74...5c9f", investors: "183", raised: "$210k", goal: "$250k", contract: "0x3f...9aa1", status: "approved" },
      { campaign: "Agri Drone Prototype", manager: "0x92...1e77", investors: "74", raised: "$92k", goal: "$120k", contract: "0x6b...02de", status: "review" },
      { campaign: "STEM Pod Network", manager: "0x14...ac92", investors: "211", raised: "$134k", goal: "$150k", contract: "0xa1...3f8c", status: "frozen" },
      { campaign: "Community Water Grid", manager: "0x53...be10", investors: "98", raised: "$61k", goal: "$100k", contract: "0x8c...77a0", status: "active" },
    ],
  },
  "/admin/lottery": {
    headline: "Draw governance and fairness operations",
    rows: [
      { draw: "EXA Mega Draw #41", ticket_price: "$2", prize: "$18k", winners: "14", status: "live" },
      { draw: "Weekend Bonus #17", ticket_price: "$1", prize: "$5k", winners: "8", status: "completed" },
    ],
    actions: defaultModuleActions.lottery,
  },
  "/admin/giftcard": {
    headline: "Card rates, inventory, and order approvals",
    rows: [
      { card: "Amazon USD", rate: "870/1$", orders: "129", status: "enabled" },
      { card: "Apple USD", rate: "850/1$", orders: "88", status: "enabled" },
      { card: "Steam USD", rate: "790/1$", orders: "34", status: "disabled" },
    ],
    actions: defaultModuleActions.giftcard,
  },
  "/admin/exacard": {
    headline: "Card issuance, funding, authorizations, disputes, treasury, and provider operations",
    rows: [],
    actions: defaultModuleActions.exacard,
  },
  "/admin/exapay": {
    headline: "Merchant payments, hosted checkout, payment links, refunds, disputes, settlement, and reconciliation",
    rows: [],
    actions: defaultModuleActions.exapay,
  },
  "/admin/campaigns": {
    headline: "Lifecycle management for ecosystem campaigns, waitlists, and promotions",
    rows: [
      { campaign: "ExaEarn Genesis", audience: "all users", channel: "push + email", opens: "42%", status: "live" },
      { campaign: "Staking Prime", audience: "wallet holders", channel: "in-app", opens: "31%", status: "scheduled" },
    ],
    actions: defaultModuleActions.campaigns,
  },
  "/admin/kyc": {
    headline: "Identity verification, document review, risk scoring, and resubmission requests",
    stats: [
      { label: "Pending Review", value: "86" },
      { label: "High Risk", value: "9" },
      { label: "Approved Today", value: "214" },
    ],
    rows: [
      { applicant: "David Okafor", level: "Level 2", country: "NG", document: "National ID", risk_score: "42", status: "review" },
      { applicant: "Miriam Ade", level: "Level 3", country: "GH", document: "Passport", risk_score: "12", status: "approved" },
      { applicant: "Tobi Bello", level: "Level 1", country: "NG", document: "NIN", risk_score: "76", status: "pending" },
    ],
    actions: defaultModuleActions.kyc,
  },
  "/admin/logs": {
    headline: "Audit stream and operator activity",
    rows: [
      { actor: "admin.sarah", action: "approved withdrawal", type: "treasury", date: "2026-03-28 09:14" },
      { actor: "support.jay", action: "requested resubmit", type: "kyc", date: "2026-03-28 08:42" },
      { actor: "system", action: "rate limit triggered", type: "security", date: "2026-03-28 08:11" },
      { actor: "admin.sarah", action: "froze campaign cmp-114", type: "crowdfunding", date: "2026-03-28 07:55" },
      { actor: "system", action: "vendor payout finalized", type: "crowdfunding.tx", date: "2026-03-28 07:41" },
    ],
    actions: defaultModuleActions.logs,
  },
  "/admin/admins": {
    headline: "Operator accounts and delegated access",
    rows: [
      { name: "Sarah Osakwe", email: "sarah@exaearn.com", role: "super_admin", status: "active" },
      { name: "Jay Bello", email: "jay@exaearn.com", role: "support", status: "active" },
      { name: "Dara Ikenna", email: "dara@exaearn.com", role: "moderator", status: "disabled" },
    ],
    actions: defaultModuleActions.admins,
  },
  "/admin/security": {
    headline: "Threat posture and abuse defense",
    rows: [
      { type: "Blocked IP", value: "45.90.21.11", reason: "login spam", status: "active" },
      { type: "Blocked Device", value: "DEV-98AF", reason: "reward farming", status: "active" },
      { type: "Risk Alert", value: "amina", reason: "same IP cluster", status: "review" },
    ],
    actions: defaultModuleActions.security,
  },
  "/admin/settings": {
    headline: "Dynamic controls for system-wide values",
    rows: [
      { key: "withdraw_fee", value: "0.5", type: "number", group: "fees" },
      { key: "trade_fee", value: "0.1", type: "number", group: "trading" },
      { key: "maintenance_mode", value: "false", type: "boolean", group: "system" },
    ],
    actions: defaultModuleActions.settings,
  },
  "/admin/treasury": {
    headline: "Hot and cold wallet custody controls",
    rows: [
      { wallet: "Hot Wallet", asset: "USDT", balance: "$1.28M", status: "healthy" },
      { wallet: "Cold Wallet", asset: "USDT", balance: "$8.90M", status: "secured" },
      { wallet: "Withdrawal Queue", asset: "Mixed", balance: "19 requests", status: "pending" },
    ],
    actions: defaultModuleActions.treasury,
  },
  "/admin/notifications": {
    headline: "Broadcast, push, and in-app messaging",
    rows: [
      { title: "System Maintenance", channel: "In-app", audience: "all users", status: "scheduled" },
      { title: "KYC Approved", channel: "Email", audience: "triggered", status: "active" },
    ],
    actions: defaultModuleActions.notifications,
  },
  "/admin/roles": {
    headline: "Role templates, permission bundles, and operator access levels",
    rows: [
      { role: "super_admin", admins: "2", permissions: "all", status: "active" },
      { role: "support", admins: "12", permissions: "limited", status: "active" },
      { role: "moderator", admins: "7", permissions: "review", status: "active" },
    ],
    actions: defaultModuleActions.roles,
  },
  "/admin/permissions": {
    headline: "Granular permission registry for all admin modules",
    rows: [
      { permission: "treasury.manage", module: "treasury", assigned_roles: "super_admin", status: "active" },
      { permission: "kyc.review", module: "kyc", assigned_roles: "admin, support", status: "active" },
      { permission: "wallet.adjust", module: "wallets", assigned_roles: "super_admin", status: "review" },
    ],
    actions: defaultModuleActions.permissions,
  },
  "/admin/system": {
    headline: "Infra and queue health snapshot",
    rows: [
      { service: "API Cluster", status: "healthy", latency: "82ms" },
      { service: "Redis Queue", status: "healthy", latency: "11ms" },
      { service: "Blockchain Node", status: "degraded", latency: "211ms" },
    ],
    actions: defaultModuleActions["system-monitor"],
  },
};

export async function fetchAdminBootstrap() {
  try {
    const [me, users, _LOGS, rewards, staking, nft, agri, trading, settings, personalization] = await Promise.all([
      adminHttp.get("/me"),
      adminHttp.get("/users"),
      adminHttp.get("/logs"),
      adminHttp.get("/rewards"),
      adminHttp.get("/staking"),
      adminHttp.get("/nft"),
      adminHttp.get("/agritech"),
      adminHttp.get("/trading"),
      adminHttp.get("/settings"),
      adminHttp.get("/dashboard-personalization/insights"),
    ]);

    const userRows = users.data?.data ?? users.data ?? [];
    const rewardRows = rewards.data?.data ?? rewards.data ?? [];
    const nftRows = nft.data?.data ?? nft.data ?? [];
    const agriRows = agri.data?.data ?? agri.data ?? [];
    const tradingRows = trading.data?.data ?? trading.data ?? [];
    const personalizationData = personalization.data?.data ?? personalization.data ?? {};
    const topPrimary = Object.entries(personalizationData.primary_experiences ?? {}).sort((left, right) => Number(right[1]) - Number(left[1]))[0]?.[0] ?? "None";

    return {
      admin: me.data?.data ?? me.data ?? { name: "Admin", email: "admin@exaearn.com", role: "admin" },
      stats: [
        { label: "Personalized Dashboards", value: `${personalizationData.completion_rate ?? 0}%`, change: `${personalizationData.personalized_users ?? 0} users` },
        { label: "Top Primary Experience", value: topPrimary.replaceAll("_", " "), change: "preferences" },
        { label: "Users Count", value: `${userRows.length || 0}`, change: "+live" },
        { label: "Active Users", value: `${userRows.filter?.((row) => row.status === "active").length || 0}`, change: "synced" },
        { label: "Total Deposits", value: settings.data?.totals?.deposits ?? "$0", change: "api" },
        { label: "Total Withdrawals", value: settings.data?.totals?.withdrawals ?? "$0", change: "api" },
        { label: "Total Trades", value: `${tradingRows.length || 0}`, change: "api" },
        { label: "Total Rewards", value: `${rewardRows.length || 0}`, change: "api" },
        { label: "Total Staking", value: `${staking.data?.data?.length || staking.data?.length || 0}`, change: "api" },
        { label: "Total NFT Sales", value: `${nftRows.length || 0}`, change: "api" },
        { label: "Total Agri Investment", value: `${agriRows.length || 0}`, change: "api" },
        { label: "Total Lottery Volume", value: settings.data?.totals?.lottery ?? "$0", change: "api" },
        { label: "Total Giftcard Volume", value: settings.data?.totals?.giftcard ?? "$0", change: "api" },
      ],
      charts: {
        userGrowth: userRows.slice(0, 7).map((_, index) => ({ name: `D${index + 1}`, value: (index + 1) * 8 })),
        tradingVolume: tradingRows.slice(0, 7).map((_, index) => ({ name: `D${index + 1}`, value: (index + 1) * 6 })),
        rewards: rewardRows.slice(0, 7).map((_, index) => ({ name: `D${index + 1}`, value: (index + 1) * 4 })),
        revenue: nftRows.slice(0, 7).map((_, index) => ({ name: `D${index + 1}`, value: (index + 1) * 5 })),
      },
      serverStatus: [
        { service: "Laravel API", status: "online" },
        { service: "Queue Workers", status: "online" },
        { service: "Redis", status: "online" },
        { service: "Database", status: "online" },
        { service: "WebSocket", status: "online" },
        { service: "Blockchain Service", status: "online" },
      ],
      permissionsByRole: settings.data?.permissionsByRole ?? {
        super_admin: ["*"],
        admin: ["dashboard.view", "users.view", "wallets.view"],
        moderator: ["dashboard.view", "users.view"],
        support: ["dashboard.view"],
      },
    };
  } catch {
    await wait(220);
  }

  return {
    admin: {
      name: "Admin",
      email: "unavailable",
      role: "unavailable",
    },
    stats: [
      { label: "Admin API", value: "Unavailable", change: "check backend" },
      { label: "Operational Data", value: "Not loaded", change: "no mock data" },
    ],
    charts: {
      userGrowth: [],
      tradingVolume: [],
      rewards: [],
      revenue: [],
    },
    serverStatus: [
      { service: "Laravel API", status: "unavailable" },
      { service: "Queue Workers", status: "unknown" },
      { service: "Redis", status: "unknown" },
      { service: "Database", status: "unknown" },
      { service: "WebSocket", status: "unknown" },
      { service: "Blockchain Service", status: "unknown" },
    ],
    permissionsByRole: {
      super_admin: ["*"],
      admin: [
        "dashboard.view", "users.view", "wallets.view", "transactions.view", "trade.manage", "listing.manage", "institutional.manage", "liquidity.manage", "staking.manage", "reward.manage",
        "nft.manage", "agri.manage", "sports.manage", "edtech.manage", "crowdfunding.manage", "lottery.manage", "games.view", "games.manage", "games.pause", "games.risk", "games.reconcile", "games.responsible_gaming", "games.settings", "giftcard.manage",
        "campaign.manage", "kyc.review", "notifications.send", "logs.view", "security.view", "settings.manage", "system.view",
        "exapay.offline.view", "exapay.offline.manage",
        "exalaunch.view", "exalaunch.operations", "exalaunch.distribution.review", "exalaunch.governance.approve",
      ],
      moderator: [
        "dashboard.view", "users.view", "transactions.view", "trade.manage", "listing.manage", "institutional.manage", "liquidity.manage", "reward.manage", "staking.manage",
        "nft.manage", "agri.manage", "sports.manage", "edtech.manage", "crowdfunding.manage", "lottery.manage", "games.view", "games.reconcile",
        "giftcard.manage", "campaign.manage", "kyc.review", "logs.view", "security.view", "system.view", "exapay.offline.view",
      ],
      support: ["dashboard.view", "users.view", "transactions.view", "kyc.review", "logs.view", "notifications.send"],
    },
  };
}

export async function fetchModuleData(path) {
  const moduleKey = getModuleKeyFromPath(path);
  try {
    if (path === "/admin/security") {
      const response = await adminHttp.get("/admin/v1/security-operations/disclosures?per_page=50");
      const page = response.data?.data ?? {};
      const reports = Array.isArray(page.data) ? page.data : Array.isArray(page) ? page : [];
      return {
        headline: "Private vulnerability reports. Contact details and report contents are visible only to administrators with security operations permission.",
        rows: reports.map((report) => ({
          id: report.id,
          reference: report.reference,
          severity: report.severity,
          status: report.status,
          reported_at: report.created_at,
          contact_name: report.contact_name,
          contact_email: report.contact_email,
          affected_component: report.affected_component,
          description: report.description,
        })),
        actions: reports.length ? ["update report status"] : [],
        stats: [{ label: "Reports returned", value: `${reports.length}` }],
        source: "api",
      };
    }

    if (path === "/admin/security") {
      const response = await adminHttp.get("/admin/v1/security-operations/disclosures?per_page=50");
      const page = response.data?.data ?? {};
      const reports = Array.isArray(page.data) ? page.data : Array.isArray(page) ? page : [];
      return {
        headline: "Private vulnerability reports. Contact details and report contents are visible only to administrators with security operations permission.",
        rows: reports.map((report) => ({
          reference: report.reference,
          severity: report.severity,
          status: report.status,
          reported_at: report.created_at,
          contact_name: report.contact_name,
          contact_email: report.contact_email,
          affected_component: report.affected_component,
          description: report.description,
        })),
        actions: [],
        stats: [{ label: "Reports returned", value: `${reports.length}` }],
        source: "api",
      };
    }

    if (path === "/admin/wallets" || path === "/admin/treasury") {
      const [overview, wallets, withdrawals, reconciliation] = await Promise.all([
        adminHttp.get("/admin/v1/custody/overview"),
        adminHttp.get("/admin/v1/custody/wallets"),
        adminHttp.get("/admin/v1/custody/withdrawals"),
        adminHttp.get("/admin/v1/custody/reconciliation"),
      ]);
      const overviewData = overview.data?.data ?? {};
      const walletRows = wallets.data?.data ?? [];
      const withdrawalRows = withdrawals.data?.data ?? [];
      const reconciliationData = reconciliation.data?.data ?? {};

      return {
        headline: path === "/admin/wallets"
          ? "Custody wallet inventory and lifecycle"
          : "Custody treasury and withdrawal operations",
        rows: path === "/admin/wallets"
          ? walletRows.map((wallet) => ({
              wallet_id: wallet.wallet_id,
              network: wallet.network,
              asset: wallet.asset,
              classification: wallet.classification,
              address: wallet.address,
              status: wallet.status,
              target_balance: wallet.target_balance,
            }))
          : withdrawalRows.map((withdrawal) => ({
              withdrawal_id: withdrawal.withdrawal_id,
              network: withdrawal.network,
              asset: withdrawal.asset,
              amount: withdrawal.amount,
              destination_address: withdrawal.destination_address,
              status: withdrawal.status,
              risk_decision: withdrawal.risk_decision,
              tx_hash: withdrawal.tx_hash,
            })),
        actions: path === "/admin/wallets"
          ? ["enroll wallet", "activate wallet", "suspend wallet", "run reconciliation"]
          : ["approve withdrawal", "recover unknown broadcast", "run reconciliation"],
        stats: [
          { label: "Production Enabled", value: overviewData.readiness?.production_enabled ? "yes" : "no" },
          { label: "Signer", value: overviewData.readiness?.signer_provider ?? "unknown" },
          { label: "Pending Withdrawals", value: `${overviewData.pending_withdrawals ?? 0}` },
          { label: "Pending Deposits", value: `${overviewData.pending_deposits ?? 0}` },
          { label: "Reconciliation", value: reconciliationData.status ?? "unknown" },
        ],
        source: "api",
      };
    }

    if (path === "/admin/exacard") {
      const [overview, cards, transactions, providers, revenue] = await Promise.all([
        adminHttp.get("/v1/exacard/overview"),
        adminHttp.get("/v1/exacard/cards"),
        adminHttp.get("/v1/exacard/transactions"),
        adminHttp.get("/v1/exacard/providers"),
        adminHttp.get("/v1/exacard/revenue"),
      ]);
      const summary = overview.data?.data ?? {};
      const providerData = providers.data?.data ?? {};
      const revenueData = revenue.data?.data ?? {};
      const cardRows = cards.data?.data?.data ?? cards.data?.data ?? [];
      const txRows = transactions.data?.data?.data ?? transactions.data?.data ?? [];

      return {
        headline: modulePayloads[path]?.headline ?? "ExaCard operations",
        rows: [
          ...cardRows.slice(0, 12).map((card) => ({
            card: card.card_uuid,
            user_id: card.user_id,
            product: card.card_product,
            currency: card.currency,
            last_four: card.last_four ? `**** ${card.last_four}` : "tokenized",
            status: card.status,
          })),
          ...txRows.slice(0, 8).map((tx) => ({
            transaction: tx.transaction_uuid,
            merchant: tx.merchant ?? tx.type,
            amount: `${tx.billing_currency} ${tx.billing_amount}`,
            status: tx.status,
            type: tx.type,
          })),
        ],
        actions: defaultModuleActions.exacard,
        stats: [
          { label: "Total Cards", value: `${summary.cards_total ?? 0}` },
          { label: "Active Cards", value: `${summary.cards_active ?? 0}` },
          { label: "Open Disputes", value: `${summary.open_disputes ?? 0}` },
          { label: "Provider", value: providerData.active_provider?.status ?? summary.provider_health?.status ?? "UNKNOWN" },
          { label: "Rebalance Required", value: `${summary.treasury?.rebalance_required_count ?? 0}` },
          { label: "Card Fee Revenue", value: `${revenueData.funding_fee_total ?? "0"}` },
        ],
        source: "api",
      };
    }

    if (path === "/admin/exapay") {
      const [overview, merchants, reports, reconciliation] = await Promise.all([
        adminHttp.get("/exapay/overview"),
        adminHttp.get("/exapay/merchants"),
        adminHttp.get("/exapay/reports"),
        adminHttp.get("/exapay/reconciliation"),
      ]);
      const summary = overview.data?.data ?? {};
      const merchantRows = merchants.data?.data ?? [];
      const reportData = reports.data?.data ?? {};
      const reconciliationData = reconciliation.data?.data ?? {};

      return {
        headline: modulePayloads[path]?.headline ?? "ExaPay operations",
        rows: [
          ...merchantRows.slice(0, 16).map((merchant) => ({
            merchant: merchant.business_name,
            merchant_id: merchant.merchant_id,
            country: merchant.country,
            kyb: merchant.kyb_status,
            risk: merchant.risk_status,
            status: merchant.status,
            environment: merchant.environment,
          })),
          ...(reportData.webhook_events ?? []).slice(0, 8).map((event) => ({
            event: event.event_type,
            merchant_id: event.merchant_id,
            resource: event.resource_id,
            status: event.status,
          })),
        ],
        actions: defaultModuleActions.exapay,
        stats: [
          { label: "Active Merchants", value: `${summary.merchants?.active ?? 0}` },
          { label: "Under Review", value: `${summary.merchants?.under_review ?? 0}` },
          { label: "Captured Payments", value: `${summary.payments?.captured ?? 0}` },
          { label: "Pending Payments", value: `${summary.payments?.pending ?? 0}` },
          { label: "Reconciliation", value: reconciliationData.status ?? "UNKNOWN" },
        ],
        source: "api",
      };
    }

    if (path === "/admin/giftcard") {
      const response = await adminHttp.get("/giftcard/center");
      const payload = response.data?.data ?? {};

      return {
        headline: modulePayloads[path]?.headline ?? "Giftcard operations",
        rows: payload.rows ?? [],
        actions: [
          "approve order",
          "reject order",
          "review provider unknown",
          "run reconciliation",
          "view treasury",
          "review fraud",
        ],
        stats: payload.stats ?? [],
        sections: payload.sections ?? {},
        treasury: payload.treasury,
        reconciliation: payload.reconciliation,
        audit: payload.audit ?? [],
        source: "api",
      };
    }

    if (path === "/admin/listing-center") {
      const [overview, applications] = await Promise.all([
        adminHttp.get("/v1/listing-center/overview"),
        adminHttp.get("/v1/listing-center/applications"),
      ]);
      const rows = applications.data?.data?.data ?? applications.data?.data ?? [];
      const summary = overview.data?.data ?? {};

      return {
        headline: modulePayloads[path]?.headline ?? "Token listing center",
        rows,
        actions: defaultModuleActions["listing-center"],
        stats: [
          { label: "Applications", value: `${summary.applications ?? 0}` },
          { label: "Approved", value: `${summary.approved ?? 0}` },
          { label: "Integration", value: `${summary.integration ?? 0}` },
          { label: "Live", value: `${summary.live ?? 0}` },
        ],
        source: "api",
      };
    }

    if (path === "/admin/exaai") {
      const [overview, plans, readiness, operations, sessions] = await Promise.all([
        adminHttp.get("/exaai/overview"),
        adminHttp.get("/exaai/plans"),
        adminHttp.get("/exaai/readiness"),
        adminHttp.get("/exaai/operations/readiness"),
        adminHttp.get("/exaai/sessions"),
      ]);
      const summary = overview.data?.data ?? {};
      const readinessData = readiness.data?.data ?? {};
      const operationsData = operations.data?.data ?? {};
      const planRows = plans.data?.data ?? [];
      const sessionRows = sessions.data?.data?.data ?? sessions.data?.data ?? [];

      return {
        headline: modulePayloads[path]?.headline ?? "ExaAI operations",
        rows: [
          ...planRows.map((plan) => ({
            plan: plan.name,
            code: plan.code,
            capital_limit: plan.effective_entitlements?.maximum_ai_capital ?? plan.capital_limit,
            strategies: (plan.effective_entitlements?.allowed_strategies ?? plan.strategy_access ?? []).join(", "),
            status: plan.is_active ? "active" : "disabled",
          })),
          ...sessionRows.slice(0, 10).map((session) => ({
            session: session.id,
            user: session.user?.email ?? session.user_id,
            strategy: session.strategy?.name ?? session.strategy_definition_id,
            mode: session.mode,
            status: session.status,
          })),
        ],
        actions: defaultModuleActions.exaai,
        stats: [
          { label: "System Operations", value: operationsData.system_operations ?? readinessData.exaai_system_operations ?? "UNKNOWN" },
          { label: "Health Mode", value: operationsData.mode ?? readinessData.operational_health ?? "UNKNOWN" },
          { label: "Active Sessions", value: `${summary.active_sessions ?? 0}` },
          { label: "Regulatory", value: operationsData.regulatory_external_approval ?? readinessData.regulatory_external_approval ?? "PENDING" },
        ],
        source: "api",
      };
    }

    if (path === "/admin/institutional") {
      const [overview, applications] = await Promise.all([
        adminHttp.get("/v1/institutional/overview"),
        adminHttp.get("/v1/institutional/applications"),
      ]);
      const summary = overview.data?.data ?? overview.data ?? {};
      const rows = applications.data?.data?.data ?? applications.data?.data ?? [];

      return {
        headline: modulePayloads[path]?.headline ?? "Institutional & VIP operations",
        rows,
        actions: defaultModuleActions.institutional,
        stats: [
          { label: "Institutions", value: `${summary.institutions ?? 0}` },
          { label: "Applications", value: `${summary.applications ?? rows.length ?? 0}` },
          { label: "Subaccounts", value: `${summary.subaccounts ?? 0}` },
          { label: "Pending Transfers", value: `${summary.pending_transfers ?? 0}` },
        ],
        source: "api",
      };
    }

    if (path === "/admin/market-makers") {
      const [overview, applications] = await Promise.all([
        adminHttp.get("/v1/market-makers/overview"),
        adminHttp.get("/v1/market-makers/applications"),
      ]);
      const summary = overview.data?.data ?? overview.data ?? {};
      const rows = applications.data?.data?.data ?? applications.data?.data ?? [];

      return {
        headline: modulePayloads[path]?.headline ?? "Market maker operations",
        rows,
        actions: defaultModuleActions["market-makers"],
        stats: [
          { label: "Pending Applications", value: `${summary.applications_pending ?? 0}` },
          { label: "Active Profiles", value: `${summary.active_profiles ?? 0}` },
          { label: "Assignments", value: `${summary.active_assignments ?? 0}` },
          { label: "Open Cases", value: `${(summary.open_incidents ?? 0) + (summary.open_surveillance_cases ?? 0)}` },
        ],
        source: "api",
      };
    }

    if (path === "/admin/otc") {
      const [overview, rfqs] = await Promise.all([
        adminHttp.get("/v1/otc/overview"),
        adminHttp.get("/v1/otc/rfqs"),
      ]);
      const summary = overview.data?.data ?? overview.data ?? {};
      const rows = rfqs.data?.data?.data ?? rfqs.data?.data ?? [];

      return {
        headline: modulePayloads[path]?.headline ?? "OTC / RFQ operations",
        rows,
        actions: defaultModuleActions.otc,
        stats: [
          { label: "Open RFQs", value: `${summary.open_rfqs ?? 0}` },
          { label: "Active LPs", value: `${summary.active_providers ?? 0}` },
          { label: "Settled Trades", value: `${summary.settled_trades ?? 0}` },
          { label: "Risk Events", value: `${summary.open_risk_events ?? 0}` },
        ],
        source: "api",
      };
    }

    const response = await adminHttp.get(path.replace("/admin", ""));
    if (isHtmlFallbackResponse(response.data)) {
      throw new Error("Admin API route served the frontend shell.");
    }

    const rows = normalizeRows(response.data);
    if (!rows) {
      throw new Error("Admin API returned an unsupported module payload.");
    }

    return {
      headline: modulePayloads[path]?.headline ?? "Module view",
      rows,
      actions: response.data?.actions ?? [],
      stats: response.data?.stats,
      source: "api",
    };
  } catch {
    await wait(160);
    return {
      headline: "Operational API unavailable",
      rows: [],
      actions: [],
      stats: [{ label: "Status", value: "Unavailable" }],
      error: "This admin module did not load real backend data. No placeholder records are displayed.",
      source: "unavailable",
    };
  }
}

export async function runModuleAction(path, action, row, note = "") {
  try {
    if (path === "/admin/security" && action === "update report status") {
      const status = String(note).trim().toUpperCase();
      if (!["RECEIVED", "TRIAGED", "UNDER_REVIEW", "RESOLVED", "CLOSED"].includes(status)) {
        return { status: "failed", message: "Enter one valid status: RECEIVED, TRIAGED, UNDER_REVIEW, RESOLVED, or CLOSED." };
      }
      const response = await adminHttp.patch(`/admin/v1/security-operations/disclosures/${encodeURIComponent(row.id)}/status`, { status });
      return response.data?.data ?? response.data;
    }

    if (path === "/admin/wallets" && action === "suspend wallet") {
      return await suspendCustodyWallet(row.wallet_id, note || "Suspended by authorized custodian.");
    }
    if (path === "/admin/wallets" && action === "activate wallet") {
      const approverIds = String(note)
        .split(",")
        .map((value) => Number(value.trim()))
        .filter((value) => Number.isInteger(value) && value > 0);
      if (approverIds.length < 2) {
        return { status: "failed", message: "Provide at least two distinct approver IDs in the action note." };
      }
      return await activateCustodyWallet(row.wallet_id, approverIds);
    }
    if (path === "/admin/wallets" && action === "enroll wallet") {
      return { status: "failed", message: "Wallet enrollment is handled by the dedicated custody enrollment form." };
    }
    if (path === "/admin/treasury" && action === "approve withdrawal") {
      const response = await adminHttp.post(`/admin/v1/custody/withdrawals/${encodeURIComponent(row.withdrawal_id)}/approve`);
      return response.data ?? response;
    }

    if (path === "/admin/users" && action === "remove profile image") {
      const response = await adminHttp.post(`/users/${row.id}/profile-image/remove`, {
        reason: note || "Removed by administrator.",
      });
      return response.data ?? { status: "completed", message: "Profile image removed." };
    }

    if (path === "/admin/users" && action === "suspend profile images") {
      const response = await adminHttp.post(`/users/${row.id}/profile-image/suspend`, {
        days: 30,
        reason: note || "Profile image privileges suspended by administrator.",
      });
      return response.data ?? { status: "completed", message: "Profile image privileges suspended." };
    }

    const response = await adminHttp.post(`${path.replace("/admin", "")}/actions`, {
      action,
      record: row,
      note,
    });

    if (isHtmlFallbackResponse(response.data)) {
      throw new Error("Admin action route served the frontend shell.");
    }

    return response.data ?? { status: "queued", message: `${action} queued successfully.` };
  } catch {
    await wait(280);
    return {
      status: "failed",
      message: `${action} was not performed because no authoritative admin API accepted the request.`,
    };
  }
}

