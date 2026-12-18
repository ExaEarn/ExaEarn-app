import Decimal from "decimal.js";

export function isValidTransferAmount(value) {
  const amount = String(value);
  if (!/^\d+(?:\.\d+)?$/.test(amount)) return false;
  try {
    return new Decimal(amount).isFinite() && new Decimal(amount).gt(0);
  } catch {
    return false;
  }
}

