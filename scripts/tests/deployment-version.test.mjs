import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { writeDeploymentVersion } from "../write-deployment-version.mjs";

test("writes app, package version, commit SHA, and build timestamp", async () => {
  const outputDirectory = await mkdtemp(join(tmpdir(), "exaearn-version-"));
  const commit = "a".repeat(40);
  const builtAt = new Date("2026-12-12T12:00:00.000Z");

  try {
    const metadata = await writeDeploymentVersion("website", {
      outputDirectory,
      commit,
      builtAt,
    });
    const written = JSON.parse(
      await readFile(join(outputDirectory, "version.json"), "utf8"),
    );

    assert.deepEqual(written, metadata);
    assert.equal(written.app, "website");
    assert.equal(written.commit, commit);
    assert.equal(written.builtAt, builtAt.toISOString());
    assert.equal(typeof written.version, "string");
  } finally {
    await rm(outputDirectory, { recursive: true, force: true });
  }
});

test("rejects unknown applications and abbreviated commit IDs", async () => {
  await assert.rejects(
    writeDeploymentVersion("unknown", { commit: "a".repeat(40) }),
    /Unknown deployment application/,
  );
  await assert.rejects(
    writeDeploymentVersion("website", { commit: "a2a1470" }),
    /full 40-character Git commit SHA/,
  );
});
