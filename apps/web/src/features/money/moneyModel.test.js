import test from "node:test";
import assert from "node:assert/strict";
import { getMoneyDisplayCurrencies } from "./moneyModel.js";

test("includes default, held, supported, and provider currencies once", () => {
  assert.deepEqual(
    getMoneyDisplayCurrencies({
      portfolioCurrency: "usdt",
      accountCurrencies: ["BTC", "NGN"],
      supportedCurrencies: ["ETH", "EUR"],
      providerCurrencies: ["EUR", "GBP"],
    }),
    ["USD", "USDT", "NGN", "EUR", "GBP", "BTC", "ETH"],
  );
});
