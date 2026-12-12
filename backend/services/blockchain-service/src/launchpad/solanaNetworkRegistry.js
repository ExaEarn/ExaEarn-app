const networks = Object.freeze({
  localnet: Object.freeze({
    id: 'localnet',
    cluster: 'localnet',
    rpcUrl: process.env.SOLANA_LOCALNET_RPC_URL || 'http://127.0.0.1:8899',
    wsUrl: process.env.SOLANA_LOCALNET_WS_URL || 'ws://127.0.0.1:8900',
    chainId: 'localnet',
    commitment: 'confirmed',
  }),
  devnet: Object.freeze({
    id: 'devnet',
    cluster: 'devnet',
    rpcUrl: process.env.SOLANA_DEVNET_RPC_URL || 'https://api.devnet.solana.com',
    wsUrl: process.env.SOLANA_DEVNET_WS_URL || 'wss://api.devnet.solana.com',
    chainId: 'devnet',
    commitment: 'confirmed',
  }),
  testnet: Object.freeze({
    id: 'testnet',
    cluster: 'testnet',
    rpcUrl: process.env.SOLANA_TESTNET_RPC_URL || 'https://api.testnet.solana.com',
    wsUrl: process.env.SOLANA_TESTNET_WS_URL || 'wss://api.testnet.solana.com',
    chainId: 'testnet',
    commitment: 'confirmed',
  }),
  mainnet: Object.freeze({
    id: 'mainnet',
    cluster: 'mainnet-beta',
    rpcUrl: process.env.SOLANA_MAINNET_RPC_URL || '',
    wsUrl: process.env.SOLANA_MAINNET_WS_URL || '',
    chainId: 'mainnet-beta',
    commitment: 'finalized',
  }),
});

function getSolanaNetwork(network) {
  const normalized = String(network || '').trim().toLowerCase();
  const selected = networks[normalized];
  if (!selected) throw new Error(`Unsupported Solana network: ${normalized || 'missing'}`);
  const enablement = {
    localnet: 'SOLANA_LOCALNET_ENABLED',
    devnet: 'SOLANA_DEVNET_ENABLED',
    testnet: 'SOLANA_TESTNET_ENABLED',
    mainnet: 'SOLANA_MAINNET_ENABLED',
  }[normalized];
  if (process.env[enablement] !== 'true') throw new Error(`Solana network is disabled: ${normalized}`);
  if (!selected.rpcUrl) throw new Error(`Solana RPC endpoint is not configured: ${normalized}`);
  return selected;
}

module.exports = {
  networks,
  getSolanaNetwork,
};
