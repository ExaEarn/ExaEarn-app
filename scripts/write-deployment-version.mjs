import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const applications = {
  website: {
    packagePath: "apps/website/package.json",
    outputPath: "apps/website/dist",
  },
  web: {
    packagePath: "apps/web/package.json",
    outputPath: "apps/web/dist",
  },
  admin: {
    packagePath: "apps/admin/package.json",
    outputPath: "apps/admin/dist",
  },
  developers: {
    packagePath: "apps/developers/package.json",
    outputPath: "apps/developers/dist",
  },
  listing: {
    packagePath: "apps/listing/package.json",
    outputPath: "apps/listing/dist",
  },
  launchpad: {
    packagePath: "apps/launchpad/package.json",
    outputPath: "apps/launchpad/dist",
  },
};

function getCommitSha(commit) {
  const resolvedCommit =
    commit ??
    process.env.VERCEL_GIT_COMMIT_SHA ??
    process.env.GITHUB_SHA ??
    execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repositoryRoot,
      encoding: "utf8",
    }).trim();

  if (!/^[0-9a-f]{40}$/i.test(resolvedCommit)) {
    throw new Error("A full 40-character Git commit SHA is required.");
  }

  return resolvedCommit.toLowerCase();
}

export async function writeDeploymentVersion(
  application,
  { outputDirectory, commit, builtAt = new Date() } = {},
) {
  const config = applications[application];

  if (!config) {
    throw new Error(`Unknown deployment application: ${application ?? "(missing)"}`);
  }

  const packageJson = JSON.parse(
    await readFile(resolve(repositoryRoot, config.packagePath), "utf8"),
  );
  if (typeof packageJson.version !== "string" || packageJson.version.length === 0) {
    throw new Error(`Missing package version for ${application}.`);
  }
  if (!(builtAt instanceof Date) || Number.isNaN(builtAt.getTime())) {
    throw new Error("A valid build timestamp is required.");
  }

  const metadata = {
    app: application,
    version: packageJson.version,
    commit: getCommitSha(commit),
    builtAt: builtAt.toISOString(),
  };
  const destination = resolve(
    repositoryRoot,
    outputDirectory ?? config.outputPath,
  );

  await mkdir(destination, { recursive: true });
  await writeFile(
    resolve(destination, "version.json"),
    `${JSON.stringify(metadata, null, 2)}\n`,
    "utf8",
  );

  return metadata;
}

const entryPoint = process.argv[1]
  ? resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
  : false;

if (entryPoint) {
  writeDeploymentVersion(process.argv[2])
    .then((metadata) => {
      console.log(
        `Wrote ${metadata.app} deployment metadata for ${metadata.commit}.`,
      );
    })
    .catch((error) => {
      console.error(`Unable to write deployment metadata: ${error.message}`);
      process.exitCode = 1;
    });
}
