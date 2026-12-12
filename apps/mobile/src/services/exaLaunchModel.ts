import Decimal from "decimal.js";

export type LaunchMode = "express" | "pro" | "fair" | "verified" | "sandbox";

export type Allocation = {
  name: string;
  percentage: string;
};

export type ExaLaunchDraft = {
  network: string;
  mode: LaunchMode;
  name: string;
  symbol: string;
  description: string;
  supply: string;
};

export function validateLaunchDraft(draft: ExaLaunchDraft) {
  const errors: Partial<Record<keyof ExaLaunchDraft, string>> = {};
  if (draft.name.trim().length < 2) errors.name = "Enter a token name.";
  if (!/^[A-Z][A-Z0-9]{1,11}$/.test(draft.symbol)) errors.symbol = "Use 2–12 uppercase letters or numbers.";
  if (!/^\d+(?:\.\d{1,18})?$/.test(draft.supply) || Number(draft.supply) <= 0) errors.supply = "Enter a positive token supply.";
  if (!draft.network) errors.network = "Select a network.";
  return errors;
}

export function allocationsReconcile(allocations: Allocation[]) {
  if (!allocations.length) return false;
  const total = allocations.reduce((sum, item) => {
    const normalized = item.percentage.trim();
    if (!/^\d+(?:\.\d{1,18})?$/.test(normalized)) return sum;
    return sum.plus(new Decimal(normalized));
  }, new Decimal(0));
  return total.eq(100);
}
