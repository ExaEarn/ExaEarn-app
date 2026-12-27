import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  checkDeployment,
  verifyProductionDeployments,
} from "../check-production-deployments.mjs";

const commit = "b".repeat(40);

test("website Vercel builds emit deployment version metadata", async () => {
  const [rootConfig, websiteConfig] = await Promise.all([
    readFile(new URL("../../vercel.json", import.meta.url), "utf8"),
    readFile(new URL("../../apps/website/vercel.json", import.meta.url), "utf8"),
  ]);

  assert.match(JSON.parse(rootConfig).buildCommand, /write-deployment-version\.mjs website/);
  assert.match(JSON.parse(websiteConfig).buildCommand, /write-deployment-version\.mjs website/);
  assert.equal(JSON.parse(websiteConfig).outputDirectory, "dist");
});

test("production smoke verifies live domains after main pushes", async () => {
  const workflow = await readFile(
    new URL("../../.github/workflows/production-deployment-smoke.yml", import.meta.url),
    "utf8",
  );

  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(workflow, /github\.event_name != 'push'/);
});

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function htmlResponse(body = "<!doctype html><html></html>", status = 200) {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

test("accepts matching app and commit metadata", async () => {
  const responses = [
    htmlResponse(),
    jsonResponse({ app: "website", version: "1.2.3", commit }),
  ];
  const result = await checkDeployment(
    { app: "website", url: "https://exaearn.example" },
    commit,
    async () => responses.shift(),
  );

  assert.equal(result.commit, commit);
});

test("rejects stale commits and SPA HTML fallbacks", async () => {
  const staleResponses = [
    htmlResponse(),
    jsonResponse({ app: "website", version: "1.2.3", commit: "c".repeat(40) }),
  ];
  await assert.rejects(
    checkDeployment(
      { app: "website", url: "https://exaearn.example" },
      commit,
      async () => staleResponses.shift(),
    ),
    /expected/,
  );
  const fallbackResponses = [htmlResponse(), htmlResponse()];
  await assert.rejects(
    checkDeployment(
      { app: "website", url: "https://exaearn.example" },
      commit,
      async () => fallbackResponses.shift(),
    ),
    /did not return JSON/,
  );
});

test("reports all healthy deployment versions", async () => {
  const responses = [
    htmlResponse(),
    jsonResponse({ app: "web", version: "0.0.0", commit }),
  ];
  const results = await verifyProductionDeployments({
    expectedCommit: commit,
    deployments: [{ app: "web", url: "https://app.exaearn.example" }],
    fetchImpl: async () => responses.shift(),
  });

  assert.deepEqual(results, [
    {
      app: "web",
      url: "https://app.exaearn.example",
      version: "0.0.0",
      commit,
    },
  ]);
});
