import assert from "node:assert/strict";
import test from "node:test";
import {
  filterServices,
  isServiceActionable,
  recommendServices,
  SERVICE_AVAILABILITY,
  SERVICE_REGISTRY,
} from "./serviceDirectoryRegistry.js";

test("service search matches names, aliases, and keywords without ignoring category filters", () => {
  assert.deepEqual(filterServices(SERVICE_REGISTRY, "send money").map((service) => service.id), ["exapay", "send-money"]);
  assert.deepEqual(filterServices(SERVICE_REGISTRY, "farm").map((service) => service.id), ["agritech"]);
  assert.deepEqual(filterServices(SERVICE_REGISTRY, "AI", "trade").map((service) => service.id), ["exaai"]);
  assert.deepEqual(filterServices(SERVICE_REGISTRY, "AI", "pay"), []);
});

test("empty search and unknown categories fail to the complete service list", () => {
  assert.deepEqual(filterServices(SERVICE_REGISTRY, "  ", "all"), SERVICE_REGISTRY);
  assert.deepEqual(filterServices(SERVICE_REGISTRY, "", "unknown"), SERVICE_REGISTRY);
});

test("recommendations combine primary and selected intents, exclude restricted products, and stay capped", () => {
  const recommendations = recommendServices("pay_spend", ["learn_build"], SERVICE_REGISTRY, 6);
  assert.deepEqual(recommendations.map((service) => service.id), [
    "exapay",
    "send-money",
    "exacard",
    "p2p",
    "add-funds",
    "withdraw",
  ]);
  assert.ok(recommendations.every(isServiceActionable));
  assert.equal(recommendServices(null, [], SERVICE_REGISTRY, 4).length, 4);
});

test("Copy Trading and ExaCard are actionable only through verification-gated routes", () => {
  const copyTrading = SERVICE_REGISTRY.find((service) => service.id === "copy-trading");
  const exaCard = SERVICE_REGISTRY.find((service) => service.id === "exacard");
  assert.equal(copyTrading.availability, SERVICE_AVAILABILITY.REQUIRES_VERIFICATION);
  assert.equal(copyTrading.route, "copyTrading");
  assert.equal(isServiceActionable(copyTrading), true);
  assert.equal(exaCard.availability, SERVICE_AVAILABILITY.REQUIRES_VERIFICATION);
  assert.equal(isServiceActionable(exaCard), true);
});

test("Bill Payments is searchable and opens its clearly marked non-operational preview", () => {
  const billPayments = SERVICE_REGISTRY.find((service) => service.id === "bill-payments");
  assert.equal(billPayments.availability, SERVICE_AVAILABILITY.PREVIEW);
  assert.equal(billPayments.route, "billPayments");
  assert.equal(isServiceActionable(billPayments), true);
  assert.deepEqual(filterServices(SERVICE_REGISTRY, "MTN").map((service) => service.id), ["bill-payments"]);
});

test("the web directory includes the mobile service catalog and marks unavailable services honestly", () => {
  const serviceIds = new Set(SERVICE_REGISTRY.map((service) => service.id));
  assert.equal(serviceIds.size, SERVICE_REGISTRY.length, "Service IDs must be unique");
  [
    "exapay-offline",
    "merchant",
    "virtual-accounts",
    "bank-transfers",
    "airtime-data",
    "international-transfers",
    "payment-requests",
  ].forEach((id) => assert.ok(serviceIds.has(id), `Missing service ${id}`));

  assert.equal(SERVICE_REGISTRY.find((service) => service.id === "affiliate").availability, SERVICE_AVAILABILITY.COMING_SOON);
  assert.equal(SERVICE_REGISTRY.find((service) => service.id === "exascout").availability, SERVICE_AVAILABILITY.COMING_SOON);
});
