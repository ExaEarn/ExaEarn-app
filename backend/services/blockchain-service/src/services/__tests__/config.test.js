describe('blockchain service configuration', () => {
  const envNames = ['HELIUS_API_KEY', 'SOL_WSS_URL', 'BLOCKCHAIN_EVENT_LISTENER_ENABLED'];
  let originalEnv;

  beforeEach(() => {
    originalEnv = Object.fromEntries(envNames.map((name) => [name, process.env[name]]));
    jest.resetModules();
  });

  afterEach(() => {
    for (const name of envNames) {
      if (originalEnv[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = originalEnv[name];
      }
    }
    jest.resetModules();
  });

  test('resolves a Helius key reference from the environment', () => {
    process.env.HELIUS_API_KEY = 'test-key+value';
    process.env.SOL_WSS_URL = 'wss://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}';

    const config = require('../../config');

    expect(config.solana.wssUrl).toBe('wss://mainnet.helius-rpc.com/?api-key=test-key%2Bvalue');
  });

  test('disables the Helius endpoint when its referenced key is missing', () => {
    delete process.env.HELIUS_API_KEY;
    process.env.SOL_WSS_URL = 'wss://mainnet.helius-rpc.com/?api-key=${HELIUS_API_KEY}';

    const config = require('../../config');

    expect(config.solana.wssUrl).toBe('');
  });

  test('keeps blockchain event monitoring disabled unless explicitly enabled', () => {
    delete process.env.BLOCKCHAIN_EVENT_LISTENER_ENABLED;
    expect(require('../../config').eventListenerEnabled).toBe(false);

    jest.resetModules();
    process.env.BLOCKCHAIN_EVENT_LISTENER_ENABLED = 'true';
    expect(require('../../config').eventListenerEnabled).toBe(true);
  });
});
