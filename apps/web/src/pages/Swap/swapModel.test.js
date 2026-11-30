import assert from "node:assert/strict";
import test from "node:test";
import { resolveAssetForType } from "./swapModel.js";

const assets = [
  { code: "BTC", type: "crypto" },
  { code: "ETH", type: "crypto" },
  { code: "NGN", type: "fiat" },
];

test("selecting the already active asset type does not unexpectedly change the asset", () => {
  assert.equal(resolveAssetForType(assets, "crypto", "BTC", "NGN"), assets[0]);
});

test("switching between fiat and crypto selects a different available asset", () => {
  assert.equal(resolveAssetForType(assets, "fiat", "BTC", "NGN"), null);
  assert.equal(resolveAssetForType(assets, "fiat", "BTC", "ETH"), assets[2]);
  assert.equal(resolveAssetForType(assets, "crypto", "NGN", "BTC"), assets[1]);
});
