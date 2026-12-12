import assert from "node:assert/strict";
import test from "node:test";
import { resolveAssetForType, resolveAssetPairForType } from "./swapModel.js";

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

test("type switching avoids duplicate assets and swaps when no alternative exists", () => {
  assert.deepEqual(resolveAssetPairForType(assets, "fiat", "BTC", "NGN"), {
    currentCode: "NGN",
    otherCode: "BTC",
  });
  assert.deepEqual(resolveAssetPairForType(assets, "crypto", "NGN", "BTC"), {
    currentCode: "ETH",
    otherCode: "BTC",
  });
  assert.deepEqual(resolveAssetPairForType([assets[0], assets[2]], "crypto", "NGN", "BTC"), {
    currentCode: "BTC",
    otherCode: "NGN",
  });
  assert.equal(resolveAssetPairForType([assets[0]], "fiat", "", "BTC"), null);
});
