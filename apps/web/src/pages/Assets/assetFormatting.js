import Decimal from "decimal.js";

export function formatAmount(value, maximumFractionDigits = 8) {
  if (value === null || value === undefined || value === "") return "--";

  let amount;
  try {
    amount = new Decimal(value);
  } catch {
    return "--";
  }
  if (!amount.isFinite()) return "--";

  const places = Math.max(0, Math.min(30, Number(maximumFractionDigits) || 0));
  const fixed = amount.toFixed(places, Decimal.ROUND_DOWN);
  const [integer, fraction = ""] = fixed.split(".");
  const groupedInteger = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const trimmedFraction = fraction.replace(/0+$/, "");
  return trimmedFraction ? `${groupedInteger}.${trimmedFraction}` : groupedInteger;
}

export function formatDisplayValue(value, currency, hidden = false) {
  if (hidden) return "••••••";
  if (value === null || value === undefined || value === "") return "--";

  let amount;
  try {
    amount = new Decimal(value);
  } catch {
    return "--";
  }
  if (!amount.isFinite()) return "--";

  if (["BTC", "USDT"].includes(currency)) {
    return `${formatAmount(amount.toString(), currency === "BTC" ? 8 : 2)} ${currency}`;
  }

  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount.toNumber());
  } catch {
    return `${formatAmount(amount.toString(), 2)} ${currency}`;
  }
}
