import assert from "node:assert/strict";
import test from "node:test";
import { getAssetMetadata } from "./assetMetadata.js";

test("asset metadata normalizes known assets and preserves their configured precision", () => {
  assert.deepEqual(getAssetMetadata({ currency: "btc", type: "crypto" }), {
    code: "BTC",
    name: "Bitcoin",
    decimals: 8,
    logoUrl: "https://assets.coincap.io/assets/icons/btc@2x.png",
    color: "#f7931a",
  });
});

test("asset metadata uses API labels and only accepts HTTPS asset images", () => {
  const asset = getAssetMetadata({
    asset: "newtoken",
    name: "New Token",
    decimals: 4,
    logo_url: "http://images.example.test/token.png",
  });

  assert.equal(asset.code, "NEWTOKEN");
  assert.equal(asset.name, "New Token");
  assert.equal(asset.decimals, 4);
  assert.equal(asset.logoUrl, "");
});

test("known assets fall back to their verified logo when API metadata is not HTTPS", () => {
  const asset = getAssetMetadata({ symbol: "btc", logo_url: "http://images.example.test/btc.png" });
  assert.equal(asset.logoUrl, "https://assets.coincap.io/assets/icons/btc@2x.png");
});

test("null precision does not turn into zero decimal places", () => {
  assert.equal(getAssetMetadata({ symbol: "ETH", decimals: null }).decimals, 18);
});
