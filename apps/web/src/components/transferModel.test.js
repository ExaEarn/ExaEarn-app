import test from "node:test";
import assert from "node:assert/strict";
import { isValidTransferAmount } from "./transferModel.js";

test("accepts positive decimal transfer amounts", () => {
  assert.equal(isValidTransferAmount("1"), true);
  assert.equal(isValidTransferAmount("0.0001"), true);
  assert.equal(isValidTransferAmount("0.000000000000000001"), true);
  assert.equal(isValidTransferAmount("999999999999999999999999.123456789"), true);
});

test("rejects zero, negative, and non-decimal transfer amounts", () => {
  assert.equal(isValidTransferAmount("0"), false);
  assert.equal(isValidTransferAmount("-1"), false);
  assert.equal(isValidTransferAmount("1e2"), false);
  assert.equal(isValidTransferAmount(""), false);
});

