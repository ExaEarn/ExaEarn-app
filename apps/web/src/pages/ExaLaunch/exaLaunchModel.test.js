import test from "node:test";
import assert from "node:assert/strict";
import { allocationsAreValid, validateTokenDraft } from "./exaLaunchModel.js";

test("token draft validates required launch fields", () => {
  const errors = validateTokenDraft({});
  assert.ok(errors.name);
  assert.ok(errors.symbol);
  assert.ok(errors.supply);
  assert.ok(errors.network);
  assert.ok(errors.mode);
});

test("token allocation percentages must reconcile to 100", () => {
  assert.equal(allocationsAreValid([
    { percentage: "60" },
    { percentage: "40" },
  ], "1000000"), true);
  assert.equal(allocationsAreValid([
    { percentage: "60" },
    { percentage: "30" },
  ], "1000000"), false);
});
