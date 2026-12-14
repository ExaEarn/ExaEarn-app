const config = require('../config');

function normalizeNetwork(network) {
  return String(network || '').toLowerCase();
}

function envPrimaryAndBackup(network) {
  const prefixMap = {
    ethereum: 'ETH',
    bsc: 'BNB',
    solana: 'SOL',
    xrpl: 'XRP',
    bitcoin: 'BTC',
  };
  const prefix = prefixMap[network] || network.toUpperCase();
  let evmConfig = null;
  try {
    evmConfig = config.getNetworkConfig(network);
  } catch {
    evmConfig = null;
  }
  return {
    primary: process.env[`${prefix}_RPC_URL`] || evmConfig?.rpcUrl || '',
    backup: network === 'xrpl'
      ? (process.env.XRP_RPC_BACKUP_URL || '')
      : (process.env[`${prefix}_RPC_BACKUP`] || ''),
    primaryWss: process.env[`${prefix}_WSS_URL`] || process.env[`${prefix}_RPC_WSS`] || process.env[`${prefix}_WSS`] || '',
    backupWss: network === 'xrpl'
      ? (process.env.XRP_RPC_BACKUP_WSS_URL || '')
      : (process.env[`${prefix}_WSS_BACKUP`] || ''),
  };
}

function registry() {
  const networks = ['ethereum', 'bsc', 'base', 'polygon', 'arbitrum', 'bitcoin', 'solana', 'tron', 'xrpl', 'ton'];
  return Object.fromEntries(networks.map((network) => [
    normalizeNetwork(network),
    {
      network,
      endpoints: envPrimaryAndBackup(network),
      family: config.chainFamilies[network] || null,
      chainId: network === 'ethereum' ? 1
        : network === 'bsc' ? 56
        : network === 'base' ? 8453
        : network === 'polygon' ? 137
        : network === 'arbitrum' ? 42161
        : null,
    },
  ]));
}

function validateNetworkIdentity(network, providerChainId) {
  const entry = registry()[normalizeNetwork(network)];
  if (!entry) throw new Error(`Unsupported RPC network: ${network}`);
  if (entry.chainId === null) return true;
  if (Number(providerChainId) !== entry.chainId) throw new Error(`RPC wrong-chain protection rejected ${network}`);
  return true;
}

module.exports = { registry, validateNetworkIdentity, envPrimaryAndBackup };
