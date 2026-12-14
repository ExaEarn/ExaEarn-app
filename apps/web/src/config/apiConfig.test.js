import assert from "node:assert/strict";
import test from "node:test";
import { resolveApiBaseUrl } from "./apiConfig.js";

test("preview deployments never fall back to a runtime or production API", () => {
  assert.equal(
    resolveApiBaseUrl({
      deploymentEnvironment: "preview",
      runtimeUrl: "https://api.exaearn.com",
      production: true,
    }),
    "",
  );
});

test("preview deployments use only their explicitly configured build API", () => {
  assert.equal(
    resolveApiBaseUrl({
      deploymentEnvironment: "preview",
      runtimeUrl: "https://api.exaearn.com",
      buildUrl: "https://api-staging.example.test",
      production: true,
    }),
    "https://api-staging.example.test",
  );
});

test("non-preview applications keep the existing production API fallback", () => {
  assert.equal(
    resolveApiBaseUrl({ deploymentEnvironment: "production", production: true }),
    "https://api.exaearn.com",
  );
});
