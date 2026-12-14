import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
const source = await readFile(new URL("./listingApplicationModel.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const module = { exports: {} };
new Function("exports", "module", "require", compiled)(module.exports, module, require);
const model = module.exports;

test("empty drafts do not report complete", () => {
  const result = model.listingCompletion(model.EMPTY_LISTING_FORM());
  assert.equal(result.percentage, 0);
  assert.ok(result.missing.length > 0);
});

test("backend JSON deserializes and serializes without exposing raw JSON", () => {
  const form = model.deserializeListingApplication({
    asset_information: { name: "Atlas", symbol: "ATLAS" },
    tokenomics: { allocations: [{ id: "one", name: "Community", percentage: "100", vesting: "12 months" }] },
  });
  assert.equal(form.asset_information.name, "Atlas");
  assert.equal(model.serializeListingApplication(form).asset_information.name, "Atlas");
  assert.equal(model.allocationTotal(form), 100);
});

test("completion requires valid allocations and declarations", () => {
  const form = model.EMPTY_LISTING_FORM();
  form.tokenomics.allocations = [{ id: "one", name: "Community", percentage: "50", vesting: "" }];
  const incomplete = model.listingCompletion(form);
  assert.ok(incomplete.percentage < 100);
  assert.ok(incomplete.missing.includes("tokenomics.allocations"));
});

test("saved private document references restore into the matching section", () => {
  const form = model.deserializeListingApplication({
    documents: [{ document_uuid: "audit-1", document_type: "CONTRACT_AUDIT", original_name: "audit.pdf" }],
  });
  assert.deepEqual(form.security.audit_reports, [{ document_uuid: "audit-1", name: "audit.pdf" }]);
});
