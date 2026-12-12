import assert from "node:assert/strict";
import test from "node:test";
import { isCurrentSendPreview } from "./sendModel.js";

test("only a preview for the current asset and amount is accepted", () => {
  const preview = { currency: "BTC", amount: "1.25" };

  assert.equal(isCurrentSendPreview(preview, "BTC", "1.25"), true);
  assert.equal(isCurrentSendPreview(preview, "ETH", "1.25"), false);
  assert.equal(isCurrentSendPreview(preview, "BTC", "1.5"), false);
  assert.equal(isCurrentSendPreview(null, "BTC", "1.25"), false);
});
