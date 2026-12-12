import assert from "node:assert/strict";
import test from "node:test";
import { composeDashboard } from "./dashboardRegistry.js";

test("category-level saved preferences render dashboard experience cards", () => {
  const experiences = composeDashboard({
    mode: "personalized",
    primary_interest: "trade_invest",
    selected_interests: ["trade_invest", "earn_grow"],
  });

  assert.deepEqual(experiences.map((item) => item.key), ["trade_invest", "earn_grow"]);
  assert.equal(experiences[0].primary, true);
});

test("default dashboard preferences do not render personalized experience cards", () => {
  assert.deepEqual(composeDashboard({ mode: "all", selected_interests: [] }), []);
});
