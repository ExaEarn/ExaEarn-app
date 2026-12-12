import { getAssetMetadata } from "../../data/assetMetadata.js";

const HOT_MARKET_BASES = ["BTC", "ETH", "SOL"];

function hasNumber(value) {
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

export function normalizeHomeMarkets(pairs = []) {
  return pairs.map((item) => {
    const pair = item.pair || [item.base, item.quote].filter(Boolean).join("/");
    const [baseFromPair, quoteFromPair] = pair.split("/");
    const base = String(item.base || baseFromPair || "").toUpperCase();
    const quote = String(item.quote || quoteFromPair || "USDT").toUpperCase();
    const metadata = getAssetMetadata({
      symbol: base,
      logo_url: item.logo_url || item.icon_url || item.image_url,
    });
    return {
      ...item,
      pair,
      base,
      quote,
      name: item.name || item.base_name || metadata.name || base,
      logoUrl: metadata.logoUrl,
      price: hasNumber(item.last) ? Number(item.last) : null,
      change: hasNumber(item.change24h) ? Number(item.change24h) : null,
      listedAt: item.listed_at || item.listing_date || item.listingDate || item.launch_date || item.launchDate || null,
    };
  }).filter((item) => item.pair && item.base && item.quote);
}

export function selectRankedHomeMarkets(markets, filter) {
  const valid = markets.filter((item) => item.price > 0 && item.change !== null);
  if (filter === "Hot") {
    return HOT_MARKET_BASES.map((base) => valid.find((item) => item.base === base && item.quote === "USDT")).filter(Boolean);
  }
  if (filter === "Gainers") return valid.filter((item) => item.change > 0).sort((a, b) => b.change - a.change).slice(0, 3);
  if (filter === "Losers") return valid.filter((item) => item.change < 0).sort((a, b) => a.change - b.change).slice(0, 3);
  return markets
    .map((item) => ({ ...item, listingTimestamp: Date.parse(item.listedAt || "") }))
    .filter((item) => Number.isFinite(item.listingTimestamp))
    .sort((a, b) => b.listingTimestamp - a.listingTimestamp)
    .slice(0, 3);
}

export function homeMarketPreferenceKey(user) {
  const accountId = user?.id ?? user?.user_id ?? user?.uid ?? user?.unique_user_id;
  return accountId == null ? null : `exaearn.dashboard.marketPairs.v1.${encodeURIComponent(String(accountId))}`;
}

export function addHomeMarketPair(pairs, pair) {
  return pairs.includes(pair) ? pairs : [...pairs, pair];
}

export function moveHomeMarketPair(pairs, index, direction) {
  const nextIndex = index + direction;
  if (nextIndex < 0 || nextIndex >= pairs.length) return pairs;
  const next = [...pairs];
  [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
  return next;
}
