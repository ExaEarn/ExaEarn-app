const { expect } = require('chai');
const { protocolCapabilities, getProtocol } = require('../src/launchpad/protocolRegistry');

describe('ExaLaunch protocol registry', function () {
  it('advertises unverified providers without executable capabilities', function () {
    const protocols = protocolCapabilities();
    const raydium = protocols.find((item) => item.provider === 'RAYDIUM_LAUNCHLAB');
    const meteora = protocols.find((item) => item.provider === 'METEORA_DBC');

    expect(raydium.status).to.equal('UNVERIFIED');
    expect(meteora.status).to.equal('UNVERIFIED');
    expect(raydium.capabilities.launch).to.equal(false);
    expect(meteora.capabilities.bonding_curve).to.equal(false);
  });

  it('rejects unavailable providers instead of substituting one', function () {
    expect(() => getProtocol('RAYDIUM_LAUNCHLAB')).to.throw('not available');
    expect(() => getProtocol('METEORA_DBC')).to.throw('not available');
  });
});
