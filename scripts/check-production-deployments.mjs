const productionDeployments = [
  { app: "website", url: "https://exaearn.com" },
  { app: "website", url: "https://www.exaearn.com" },
  { app: "web", url: "https://app.exaearn.com" },
];

const commitPattern = /^[0-9a-f]{40}$/i;
const requestTimeoutMs = 10_000;

export async function checkDeployment(
  deployment,
  expectedCommit,
  fetchImpl = globalThis.fetch,
) {
  if (!commitPattern.test(expectedCommit ?? "")) {
    throw new Error("Expected deployment commit must be a full Git SHA.");
  }

  const homepage = await fetchImpl(new URL("/", deployment.url), {
    headers: { accept: "text/html" },
    cache: "no-store",
    signal: AbortSignal.timeout(requestTimeoutMs),
  });
  if (!homepage.ok) {
    throw new Error(`${deployment.url} returned HTTP ${homepage.status}.`);
  }
  if (!homepage.headers.get("content-type")?.includes("text/html")) {
    throw new Error(`${deployment.url} did not return an HTML application page.`);
  }

  const response = await fetchImpl(new URL("/version.json", deployment.url), {
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(requestTimeoutMs),
  });

  if (!response.ok) {
    throw new Error(`${deployment.url} returned HTTP ${response.status}.`);
  }
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error(`${deployment.url}/version.json did not return JSON.`);
  }

  const metadata = await response.json();
  if (metadata.app !== deployment.app) {
    throw new Error(
      `${deployment.url} reports app "${metadata.app}", expected "${deployment.app}".`,
    );
  }
  if (metadata.commit !== expectedCommit.toLowerCase()) {
    throw new Error(
      `${deployment.url} serves ${metadata.commit ?? "no commit SHA"}, expected ${expectedCommit}.`,
    );
  }

  return metadata;
}

export async function verifyProductionDeployments({
  expectedCommit,
  deployments = productionDeployments,
  timeoutMs = 0,
  fetchImpl = globalThis.fetch,
  sleep = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
} = {}) {
  if (!commitPattern.test(expectedCommit ?? "")) {
    throw new Error("EXPECTED_DEPLOYMENT_SHA must be a full Git commit SHA.");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 0) {
    throw new Error("PRODUCTION_SMOKE_TIMEOUT_MS must be a non-negative integer.");
  }

  const deadline = Date.now() + timeoutMs;
  let failures = [];

  do {
    const results = await Promise.all(
      deployments.map(async (deployment) => {
        try {
          const metadata = await checkDeployment(
            deployment,
            expectedCommit,
            fetchImpl,
          );
          return { deployment, metadata };
        } catch (error) {
          return { deployment, error };
        }
      }),
    );

    failures = results.filter((result) => result.error);
    if (failures.length === 0) {
      return results.map(({ deployment, metadata }) => ({
        app: deployment.app,
        url: deployment.url,
        version: metadata.version,
        commit: metadata.commit,
      }));
    }

    if (Date.now() >= deadline) {
      break;
    }
    await sleep(Math.min(30_000, deadline - Date.now()));
  } while (Date.now() <= deadline);

  throw new Error(
    failures
      .map(({ deployment, error }) => `${deployment.url}: ${error.message}`)
      .join("\n"),
  );
}

if (process.argv[1] && process.argv[1].endsWith("check-production-deployments.mjs")) {
  const expectedCommit = process.env.EXPECTED_DEPLOYMENT_SHA;
  const timeoutMs = Number(process.env.PRODUCTION_SMOKE_TIMEOUT_MS ?? "0");

  verifyProductionDeployments({ expectedCommit, timeoutMs })
    .then((results) => {
      for (const result of results) {
        console.log(
          `${result.app}: ${result.url} serves ${result.version} at ${result.commit}`,
        );
      }
    })
    .catch((error) => {
      console.error(`Production deployment verification failed:\n${error.message}`);
      process.exitCode = 1;
    });
}
