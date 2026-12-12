import Decimal from "decimal.js";

export const LAUNCHPAD_NETWORKS = [
  { code: "SOL", name: "Solana", status: "PLANNED" },
  { code: "BSC", name: "BNB Smart Chain", status: "PLANNED" },
  { code: "BASE", name: "Base", status: "PLANNED" },
  { code: "ETH", name: "Ethereum", status: "PLANNED" },
  { code: "POLYGON", name: "Polygon", status: "PLANNED" },
  { code: "TON", name: "TON", status: "PLANNED" },
];

export const LAUNCH_MODES = [
  { id: "express", name: "Express Launch", status: "SANDBOX_ONLY" },
  { id: "pro", name: "Pro Launch", status: "PLANNED" },
  { id: "fair", name: "Fair Launch", status: "PLANNED" },
  { id: "verified", name: "Verified Launch", status: "PLANNED" },
  { id: "sandbox", name: "Launch Sandbox", status: "SANDBOX_ONLY" },
];

export function validateTokenDraft(draft = {}) {
  const errors = {};
  const name = String(draft.name || "").trim();
  const symbol = String(draft.symbol || "").trim();
  const supply = String(draft.supply || "").trim();
  if (name.length < 2 || name.length > 80) errors.name = "Enter a token name between 2 and 80 characters.";
  if (!/^[A-Z][A-Z0-9]{1,11}$/.test(symbol)) errors.symbol = "Use 2–12 uppercase letters or numbers.";
  if (!/^\d+(?:\.\d{1,18})?$/.test(supply) || new Decimal(supply || 0).lte(0)) errors.supply = "Enter a valid positive total supply.";
  if (!draft.network) errors.network = "Select a launch network.";
  if (!draft.mode) errors.mode = "Select a launch mode.";
  return errors;
}

export function allocationsAreValid(allocations = [], supply = "0") {
  if (!Array.isArray(allocations) || !allocations.length) return false;
  if (!/^\d+(?:\.\d{1,18})?$/.test(String(supply)) || new Decimal(String(supply)).lte(0)) return false;
  const total = allocations.reduce(
    (sum, allocation) => sum.plus(new Decimal(String(allocation.percentage || 0))),
    new Decimal(0),
  );
  return total.eq(100);
}
