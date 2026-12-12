import assert from "node:assert/strict";
import test from "node:test";
import { REAL_MONEY_ACTIONS_ENABLED } from "./launchpadRoutes.js";
import {
  buildProjectDraftPayload,
  isSandboxDraftAvailable,
  PROJECT_DRAFT_ENDPOINT,
} from "./projectDraft.js";

const sandboxCapabilities = {
  enabled: true,
  sandbox_enabled: true,
  supported_networks: ["SOLANA"],
  launch_modes: ["SANDBOX"],
  deployment_enabled: false,
};

test("project drafts require explicit sandbox, network, and mode capabilities", () => {
  assert.equal(isSandboxDraftAvailable(sandboxCapabilities), true);
  assert.equal(isSandboxDraftAvailable({ ...sandboxCapabilities, sandbox_enabled: false }), false);
  assert.equal(isSandboxDraftAvailable({ ...sandboxCapabilities, supported_networks: [] }), false);
  assert.equal(isSandboxDraftAvailable({ ...sandboxCapabilities, launch_modes: [] }), false);
  assert.equal(isSandboxDraftAvailable({ ...sandboxCapabilities, enabled: false }), false);
});

test("draft payload maps applicant inputs to the authenticated sandbox API only", () => {
  const payload = buildProjectDraftPayload(
    {
      name: "  Example Project ",
      symbol: " exa ",
      description: "  Draft description ",
      category: "  Infrastructure ",
      supply: "1000000",
    },
    [
      { name: "Team", percentage: "20", vestingNotes: "  12 month cliff " },
      { name: "Community", percentage: "80", vestingNotes: "" },
    ],
  );

  assert.equal(PROJECT_DRAFT_ENDPOINT, "/api/exalaunch/projects");
  assert.equal(payload.network, "SOLANA");
  assert.equal(payload.mode, "SANDBOX");
  assert.equal(payload.symbol, "EXA");
  assert.deepEqual(payload.allocations[0].vesting, { notes: "12 month cliff" });
  assert.equal(payload.allocations[1].vesting, null);
  assert.equal("payment" in payload, false);
  assert.equal("wallet" in payload, false);
  assert.equal(REAL_MONEY_ACTIONS_ENABLED, false);
});
