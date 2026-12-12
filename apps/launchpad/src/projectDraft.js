export const PROJECT_DRAFT_ENDPOINT = "/api/exalaunch/projects";

export function isSandboxDraftAvailable(capabilities) {
  return capabilities?.enabled === true
    && capabilities?.sandbox_enabled === true
    && Array.isArray(capabilities?.supported_networks)
    && capabilities.supported_networks.includes("SOLANA")
    && Array.isArray(capabilities?.launch_modes)
    && capabilities.launch_modes.includes("SANDBOX");
}

export function buildProjectDraftPayload(draft, allocations) {
  return {
    name: draft.name.trim(),
    symbol: draft.symbol.trim().toUpperCase(),
    description: draft.description.trim(),
    category: draft.category.trim(),
    network: "SOLANA",
    mode: "SANDBOX",
    supply: draft.supply,
    decimals: 9,
    allocations: allocations.map(({ name, percentage, vestingNotes }) => ({
      name,
      percentage,
      vesting: vestingNotes.trim() ? { notes: vestingNotes.trim() } : null,
    })),
  };
}
