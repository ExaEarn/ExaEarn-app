import assert from "node:assert/strict";
import test from "node:test";
import { REAL_MONEY_ACTIONS_ENABLED, resolveLaunchpadPage } from "./launchpadRoutes.js";

test("the dedicated root and existing public routes keep the shared public ExaLaunch UI", () => {
  assert.equal(resolveLaunchpadPage("/"), "public");
  assert.equal(resolveLaunchpadPage("/launchpad"), "public");
  assert.equal(resolveLaunchpadPage("/launchpad/token/solana/example"), "public");
});

test("existing authenticated ExaLaunch routes keep the sandbox UI", () => {
  assert.equal(resolveLaunchpadPage("/launchpad/create"), "private");
  assert.equal(resolveLaunchpadPage("/launchpad/create/express"), "private");
  assert.equal(resolveLaunchpadPage("/launchpad/studio"), "private");
  assert.equal(resolveLaunchpadPage("/launchpad/launches"), "launches");
});

test("standalone product pages route separately and real-money actions remain unavailable", () => {
  assert.equal(resolveLaunchpadPage("/launchpad/launchpool"), "launchpool");
  assert.equal(resolveLaunchpadPage("/launchpad/launches"), "launches");
  assert.equal(resolveLaunchpadPage("/launchpad/calendar"), "calendar");
  assert.equal(resolveLaunchpadPage("/launchpad/participations"), "participations");
  assert.equal(resolveLaunchpadPage("/launchpad/claims"), "claims");
  assert.equal(REAL_MONEY_ACTIONS_ENABLED, false);
});
