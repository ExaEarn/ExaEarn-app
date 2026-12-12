const protocols = Object.freeze([
  Object.freeze({
    provider: 'EXAEARN_SANDBOX',
    version: '0.1.0',
    network: 'SOLANA',
    program_id: null,
    sdk_version: null,
    status: 'AVAILABLE',
    capabilities: Object.freeze({
      launch: false,
      buy_quote: false,
      sell_quote: false,
      bonding_curve: false,
      graduation: false,
      liquidity_migration: false,
      creator_revenue: false,
    }),
    security_review_status: 'NOT_STARTED',
  }),
  Object.freeze({
    provider: 'RAYDIUM_LAUNCHLAB',
    version: 'UNVERIFIED',
    network: 'SOLANA',
    program_id: null,
    sdk_version: null,
    status: 'UNVERIFIED',
    capabilities: Object.freeze({
      launch: false,
      buy_quote: false,
      sell_quote: false,
      bonding_curve: false,
      graduation: false,
      liquidity_migration: false,
      creator_revenue: false,
    }),
    security_review_status: 'NOT_STARTED',
  }),
  Object.freeze({
    provider: 'METEORA_DBC',
    version: 'UNVERIFIED',
    network: 'SOLANA',
    program_id: null,
    sdk_version: null,
    status: 'UNVERIFIED',
    capabilities: Object.freeze({
      launch: false,
      buy_quote: false,
      sell_quote: false,
      bonding_curve: false,
      graduation: false,
      liquidity_migration: false,
      creator_revenue: false,
    }),
    security_review_status: 'NOT_STARTED',
  }),
]);

function protocolCapabilities() {
  return protocols.map((protocol) => ({ ...protocol, capabilities: { ...protocol.capabilities } }));
}

function getProtocol(provider) {
  const normalized = String(provider || '').trim().toUpperCase();
  const protocol = protocols.find((item) => item.provider === normalized);
  if (!protocol) throw new Error(`Unknown ExaLaunch protocol: ${normalized || 'missing'}`);
  if (protocol.status !== 'AVAILABLE') {
    throw new Error(`ExaLaunch protocol is not available: ${protocol.provider}`);
  }
  return protocol;
}

module.exports = {
  protocolCapabilities,
  getProtocol,
};
