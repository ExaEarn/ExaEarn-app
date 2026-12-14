import assert from "node:assert/strict";
import test from "node:test";
import { parseWalletSendQrRequest } from "./exaPayPaymentReviewModel.js";

test("parses the wallet recipient deep link without trusting it as verification", () => {
  assert.deepEqual(
    parseWalletSendQrRequest("exaearn://pay?recipient=550e8400-e29b-41d4-a716-446655440000"),
    {
      identifier: "550e8400-e29b-41d4-a716-446655440000",
      identifierType: "exaearn_id",
      amount: null,
      asset: null,
      reference: null,
      expiresAt: null,
      message: "",
    },
  );
});

test("parses an amount-bearing username QR with optional asset and expiry", () => {
  const parsed = parseWalletSendQrRequest(
    "exaearn://pay?to=%40monica&amount=10.12345678&asset=btc&ref=QR-123&expires=2000000000000",
    1_900_000_000_000,
  );

  assert.equal(parsed.identifier, "monica");
  assert.equal(parsed.identifierType, "username");
  assert.equal(parsed.amount, "10.12345678");
  assert.equal(parsed.asset, "BTC");
  assert.equal(parsed.reference, "QR-123");
  assert.equal(parsed.expiresAt, 2_000_000_000_000);
});

test("rejects malformed, ambiguous, expired, and non-ExaEarn QR requests", () => {
  const invalidRequests = [
    "https://exaearn.com/pay?recipient=EXA-12345",
    "exaearn://pay?recipient=EXA-1&to=monica",
    "exaearn://pay?recipient=EXA-1&recipient=EXA-2",
    "exaearn://pay?recipient=EXA-1&signature=untrusted",
    "exaearn://pay?to=monica&amount=1.123456789",
    "exaearn://pay?to=monica&amount=1&expires=1000",
  ];

  for (const request of invalidRequests) {
    assert.equal(parseWalletSendQrRequest(request, 2_000), null, request);
  }
});
