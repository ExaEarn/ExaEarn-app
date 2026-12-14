import assert from "node:assert/strict";
import test from "node:test";
import { formatAmount, formatDisplayValue } from "./assetFormatting.js";

test("wallet amount formatting preserves supported asset precision", () => {
  assert.equal(formatAmount("0.00000001", 8), "0.00000001");
  assert.equal(formatAmount("1234567890.123456789012345678", 18), "1,234,567,890.123456789012345678");
  assert.equal(formatAmount(null, 8), "--");
});

test("portfolio values and privacy masking retain established display behavior", () => {
  assert.equal(formatDisplayValue("1.239", "USDT"), "1.23 USDT");
  assert.equal(formatDisplayValue("25.4", "NGN", true), "••••••");
  assert.equal(formatDisplayValue(null, "NGN"), "--");
});
