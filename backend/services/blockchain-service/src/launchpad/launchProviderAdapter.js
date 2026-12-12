const { getSolanaNetwork } = require('./solanaNetworkRegistry');

const providerRegistry = Object.freeze({
  EXAEARN_SANDBOX: Object.freeze({
    id: 'EXAEARN_SANDBOX',
    network: 'localnet',
    execution: 'SIMULATION',
  }),
});

function getProvider(provider) {
  const normalized = String(provider || '').trim().toUpperCase();
  const selected = providerRegistry[normalized];
  if (!selected) throw new Error(`Unsupported ExaLaunch provider: ${normalized || 'missing'}`);
  if (normalized === 'EXAEARN_SANDBOX' && process.env.EXALAUNCH_SANDBOX_PROVIDER_ENABLED !== 'true') {
    throw new Error(`ExaLaunch provider is disabled: ${normalized}`);
  }
  return selected;
}

function previewLaunch({ provider, network, token, allocations }) {
  const selectedProvider = getProvider(provider);
  const selectedNetwork = getSolanaNetwork(network);
  if (selectedProvider.network !== selectedNetwork.id) {
    throw new Error('Provider and network do not match.');
  }
  if (selectedProvider.execution !== 'SIMULATION') {
    throw new Error('Only simulation launch providers are enabled.');
  }
  if (!token || !token.name || !token.symbol || !token.supply) {
    throw new Error('Token launch preview is incomplete.');
  }
  if (!Array.isArray(allocations) || allocations.length === 0) {
    throw new Error('Token allocations are required.');
  }

  return {
    provider: selectedProvider.id,
    network: selectedNetwork.id,
    environment: 'LOCAL_SANDBOX',
    execution: 'SIMULATION',
    mint_address: null,
    transaction_signature: null,
    deployment_executed: false,
    token,
    allocations,
  };
}

module.exports = {
  providerRegistry,
  getProvider,
  previewLaunch,
};
