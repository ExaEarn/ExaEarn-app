const { expect } = require('chai');
const { getSolanaNetwork } = require('../src/launchpad/solanaNetworkRegistry');
const { previewLaunch } = require('../src/launchpad/launchProviderAdapter');

describe('ExaLaunch provider adapter', function () {
  it('rejects disabled network configurations', function () {
    expect(() => getSolanaNetwork('devnet')).to.throw('Solana network is disabled');
  });

  it('returns a simulation-only preview without chain identifiers', function () {
    process.env.EXALAUNCH_SANDBOX_PROVIDER_ENABLED = 'true';
    process.env.SOLANA_LOCALNET_ENABLED = 'true';
    const result = previewLaunch({
      provider: 'EXAEARN_SANDBOX',
      network: 'localnet',
      token: { name: 'Sandbox', symbol: 'SANDBOX', supply: '1000' },
      allocations: [{ name: 'Community', percentage: '100' }],
    });

    expect(result.deployment_executed).to.equal(false);
    expect(result.mint_address).to.equal(null);
    expect(result.transaction_signature).to.equal(null);
  });
});
