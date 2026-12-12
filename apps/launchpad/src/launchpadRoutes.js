const privateLaunchModules = new Set([
  "create",
  "factory",
  "express",
  "pro",
  "fair",
  "sandbox",
  "studio",
  "shield",
  "scanner",
  "lock",
  "distribution",
  "listing",
  "developers",
]);

export const REAL_MONEY_ACTIONS_ENABLED = false;

export function resolveLaunchpadPage(pathname) {
  const segments = String(pathname || "")
    .split("/")
    .filter(Boolean)
    .map((segment) => segment.toLowerCase());
  const module = segments[0] === "launchpad" ? segments[1] : undefined;

  if (module === "launches" || module === "launchpool" || module === "calendar" || module === "participations" || module === "claims" || module === "projects" || module === "apply") {
    return module;
  }

  if (privateLaunchModules.has(module)) {
    return "private";
  }

  return "public";
}
