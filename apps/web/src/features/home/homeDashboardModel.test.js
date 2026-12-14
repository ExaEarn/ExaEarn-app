import assert from "node:assert/strict";
import test from "node:test";
import {
  addHomeMarketPair,
  homeMarketPreferenceKey,
  moveHomeMarketPair,
  normalizeHomeMarkets,
  selectRankedHomeMarkets,
} from "./homeDashboardModel.js";

const markets = normalizeHomeMarkets([
  { pair: "BTC/USDT", last: 100, change24h: 2, volume: 900, timestamp: "2026-11-29T00:00:00Z" },
  { pair: "ETH/USDT", last: 50, change24h: -1, volume: 500, timestamp: "2026-11-29T00:00:00Z" },
  { pair: "SOL/USDT", last: 25, change24h: 4, volume: 300, timestamp: "2026-11-29T00:00:00Z" },
  { pair: "XRP/USDT", last: 10, change24h: -3, volume: 700, listing_date: "2026-11-20T00:00:00Z" },
  { pair: "PEPE/USDT", last: null, change24h: null, listing_date: "2026-11-28T00:00:00Z" },
  { pair: "DOGE/USDT", last: null, change24h: 9, volume: 100, timestamp: "2026-11-29T00:00:00Z" },
]);

test("Hot shows the requested BTC, ETH, SOL order without substituting other markets", () => {
  assert.deepEqual(selectRankedHomeMarkets(markets, "Hot").map((item) => item.base), ["BTC", "ETH", "SOL"]);
  assert.deepEqual(selectRankedHomeMarkets(markets.filter((item) => item.base !== "BTC"), "Hot").map((item) => item.base), ["ETH", "SOL"]);
});

test("Gainers and losers rank real 24-hour movement and exclude incomplete quotes", () => {
  assert.deepEqual(selectRankedHomeMarkets(markets, "Gainers").map((item) => item.base), ["SOL", "BTC"]);
  assert.deepEqual(selectRankedHomeMarkets(markets, "Losers").map((item) => item.base), ["XRP", "ETH"]);
});

test("New includes listing metadata only, not ticker timestamps, and preserves unavailable prices", () => {
  const recent = selectRankedHomeMarkets(markets, "New");
  assert.deepEqual(recent.map((item) => item.base), ["PEPE", "XRP"]);
  assert.equal(recent[0].price, null);
});

test("market rows use known asset logos and honor only secure provider-supplied logo URLs", () => {
  const [bitcoin, custom, fallback] = normalizeHomeMarkets([
    { pair: "BTC/USDT" },
    { pair: "NEW/USDT", logo_url: "https://cdn.example.test/new.png" },
    { pair: "BTC/USDC", logo_url: "http://cdn.example.test/btc.png" },
  ]);
  assert.equal(bitcoin.name, "Bitcoin");
  assert.equal(bitcoin.logoUrl, "https://assets.coincap.io/assets/icons/btc@2x.png");
  assert.equal(custom.logoUrl, "https://cdn.example.test/new.png");
  assert.equal(fallback.logoUrl, "https://assets.coincap.io/assets/icons/btc@2x.png");
});

test("watchlist preferences are isolated per account and reject duplicate additions", () => {
  assert.notEqual(homeMarketPreferenceKey({ id: "acct-a" }), homeMarketPreferenceKey({ id: "acct-b" }));
  assert.equal(homeMarketPreferenceKey({ id: "acct-a" }), "exaearn.dashboard.marketPairs.v1.acct-a");
  assert.equal(homeMarketPreferenceKey({}), null);
  assert.deepEqual(addHomeMarketPair(["BTC/USDT"], "BTC/USDT"), ["BTC/USDT"]);
  assert.deepEqual(addHomeMarketPair(["BTC/USDT"], "ETH/USDT"), ["BTC/USDT", "ETH/USDT"]);
});

test("watchlist reordering respects both ends and moves selected pairs", () => {
  const pairs = ["BTC/USDT", "ETH/USDT", "SOL/USDT"];
  assert.deepEqual(moveHomeMarketPair(pairs, 0, -1), pairs);
  assert.deepEqual(moveHomeMarketPair(pairs, 1, 1), ["BTC/USDT", "SOL/USDT", "ETH/USDT"]);
});
