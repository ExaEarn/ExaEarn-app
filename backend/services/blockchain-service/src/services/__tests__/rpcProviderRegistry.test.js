describe('Blockchain RPC provider registry', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.resetModules();
  });

  test('registers primary and backup endpoints for EVM and non-EVM networks', () => {
    process.env.ETH_RPC_URL = 'https://eth-primary.example.test';
    process.env.ETH_RPC_BACKUP = 'https://eth-backup.example.test';
    process.env.ETH_WSS_URL = 'wss://eth-primary.example.test';
    process.env.ETH_WSS_BACKUP = 'wss://eth-backup.example.test';
    jest.resetModules();
    const registry = require('../rpcProviderRegistry');
    const entry = registry.registry().ethereum;
    expect(entry.endpoints.primary).toBe('https://eth-primary.example.test');
    expect(entry.endpoints.backup).toBe('https://eth-backup.example.test');
    expect(entry.endpoints.primaryWss).toBe('wss://eth-primary.example.test');
    expect(entry.endpoints.backupWss).toBe('wss://eth-backup.example.test');
  });

  test('rejects wrong-chain RPC chain IDs', () => {
    jest.resetModules();
    const registry = require('../rpcProviderRegistry');
    expect(() => registry.validateNetworkIdentity('ethereum', 56)).toThrow('wrong-chain');
    expect(registry.validateNetworkIdentity('ethereum', 1)).toBe(true);
  });
});
