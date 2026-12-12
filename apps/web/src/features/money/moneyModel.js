const DEFAULT_DISPLAY_CURRENCIES = ["USD", "USDT", "NGN", "EUR", "GBP", "BTC"];

export function getMoneyDisplayCurrencies({
  portfolioCurrency,
  accountCurrencies = [],
  supportedCurrencies = [],
  providerCurrencies = [],
}) {
  const values = [
    ...DEFAULT_DISPLAY_CURRENCIES,
    portfolioCurrency,
    ...accountCurrencies,
    ...supportedCurrencies,
    ...providerCurrencies,
  ];

  return [...new Set(values
    .filter((value) => typeof value === "string")
    .map((value) => value.trim().toUpperCase())
    .filter((value) => /^[A-Z0-9._-]{2,20}$/.test(value)))];
}
