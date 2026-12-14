import assert from "node:assert/strict";
import test from "node:test";
import {
  BILL_PAYMENT_CATEGORIES,
  BILL_PAYMENT_FEATURE_FLAGS,
  filterBillPaymentCategories,
  validateBillPaymentDetails,
} from "./billPaymentsModel.js";

test("bill search includes service aliases and provider examples", () => {
  assert.deepEqual(filterBillPaymentCategories("MTN").map((item) => item.id), ["airtime", "mobile-data"]);
  assert.deepEqual(filterBillPaymentCategories("water bill").map((item) => item.id), ["water"]);
  assert.deepEqual(filterBillPaymentCategories("DStv").map((item) => item.id), ["cable-tv"]);
  assert.equal(filterBillPaymentCategories("").length, BILL_PAYMENT_CATEGORIES.length);
});

test("preview payment details validate provider, Nigerian phone and positive amount", () => {
  const validAirtime = {
    category: "airtime",
    provider: "MTN",
    recipient: "08012345678",
    amount: "500",
  };
  assert.equal(validateBillPaymentDetails(validAirtime), "");
  assert.match(validateBillPaymentDetails({ ...validAirtime, provider: "" }), /Choose a provider/);
  assert.match(validateBillPaymentDetails({ ...validAirtime, recipient: "1234" }), /Nigerian mobile/);
  assert.match(validateBillPaymentDetails({ ...validAirtime, amount: "0" }), /valid payment amount/);
});

test("bill payment feature flags remain disabled without provider integrations", () => {
  assert.ok(Object.values(BILL_PAYMENT_FEATURE_FLAGS).every((enabled) => enabled === false));
});
