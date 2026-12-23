const config = require('../../config');
const monitorModule = require('../depositMonitor');
const logger = require('../../utils/logger');

const { DepositMonitor } = monitorModule;

function createStore() {
  const cursors = new Map();
  const pending = new Map();
  const acknowledged = new Set();
  const blockHashes = new Map();
  const chainEvents = new Map();
  return {
    cursors,
    pending,
    acknowledged,
    blockHashes,
    chainEvents,
    connect: jest.fn().mockResolvedValue(undefined),
    close: jest.fn().mockResolvedValue(undefined),
    getCursor: jest.fn(async (network) => cursors.get(network) || null),
    saveCursor: jest.fn(async (network, cursor) => cursors.set(network, cursor)),
    saveBlockHash: jest.fn(async (network, height, hash) => blockHashes.set(`${network}:${height}`, hash)),
    getBlockHash: jest.fn(async (network, height) => blockHashes.get(`${network}:${height}`) || null),
    saveChainEvent: jest.fn(async (network, height, id, event) => chainEvents.set(`${network}:${height}:${id}`, event)),
    getChainEvents: jest.fn(async (network, from, to) => Array.from(chainEvents.entries())
      .filter(([key]) => {
        const [eventNetwork, eventHeight] = key.split(':');
        return eventNetwork === network && Number(eventHeight) >= from && Number(eventHeight) <= to;
      })
      .map(([, event]) => event)),
    getLastReorg: jest.fn().mockResolvedValue(null),
    saveLastReorg: jest.fn().mockResolvedValue(undefined),
    isAcknowledged: jest.fn(async (id) => acknowledged.has(id)),
    queueEvent: jest.fn(async (id, payload) => {
      if (acknowledged.has(id)) return false;
      if (!pending.has(id)) {
        pending.set(id, { id, payload, attempts: 0, nextAttemptAt: 0 });
      }
      return true;
    }),
    getPendingEvents: jest.fn(async () => Array.from(pending.values())),
    acknowledgeEvent: jest.fn(async (id) => {
      acknowledged.add(id);
      pending.delete(id);
    }),
    updatePendingEvent: jest.fn(async (id, state) => pending.set(id, { id, ...state })),
  };
}

function createDependencies(overrides = {}) {
  const store = createStore();
  const notifier = {
    fetchDepositAddresses: jest.fn().mockResolvedValue([]),
    notifyDeposit: jest.fn().mockResolvedValue({ success: true }),
    notifyDepositReorg: jest.fn().mockResolvedValue({ success: true }),
  };
  const blockchain = {
    getBlockNumber: jest.fn().mockResolvedValue(100),
    getEthersProvider: jest.fn(() => ({
      getBlock: jest.fn(async (height, includeTransactions) => ({
        number: height,
        hash: `hash-${height}`,
        ...(includeTransactions ? { prefetchedTransactions: [] } : {}),
      })),
      getNetwork: jest.fn().mockResolvedValue({ chainId: 8453n }),
      getLogs: jest.fn().mockResolvedValue([]),
    })),
  };
  return {
    store,
    notifier,
    blockchain,
    monitor: new DepositMonitor({
      store,
      webhookNotifier: notifier,
      blockchain,
      nonEvmChainService: {
        getCurrentXrplLedger: jest.fn().mockResolvedValue(50),
        getXrplLedgerHash: jest.fn(async (height) => `xrpl-hash-${height}`),
        fetchXrplIncomingPaymentsPage: jest.fn().mockResolvedValue({ transactions: [], marker: null }),
      },
      ...overrides,
    }),
  };
}

describe('deposit monitor', () => {
  let original;

  beforeEach(() => {
    original = {
      enabled: config.depositMonitorEnabled,
      secret: config.webhookSecret,
      serviceSecret: config.serviceSecret,
      networks: config.evmNetworks,
      networkConfig: config.getNetworkConfig,
      retryMaxExponent: config.depositMonitorRetryMaxExponent,
      retryBase: config.depositMonitorRetryBaseMs,
      retryMax: config.depositMonitorRetryMaxMs,
      xrplMaxPages: config.depositMonitorXrplMaxPages,
      getTokensForNetwork: config.getTokensForNetwork,
    };
    config.depositMonitorEnabled = true;
    config.webhookSecret = 'mock-secret';
    config.serviceSecret = 'service-secret';
    config.evmNetworks = ['base'];
    config.getNetworkConfig = () => ({ minConfirmations: 1, chainId: 8453 });
  });

  afterEach(async () => {
    config.depositMonitorEnabled = original.enabled;
    config.webhookSecret = original.secret;
    config.serviceSecret = original.serviceSecret;
    config.evmNetworks = original.networks;
    config.getNetworkConfig = original.networkConfig;
    config.depositMonitorRetryMaxExponent = original.retryMaxExponent;
    config.depositMonitorRetryBaseMs = original.retryBase;
    config.depositMonitorRetryMaxMs = original.retryMax;
    config.depositMonitorXrplMaxPages = original.xrplMaxPages;
    config.getTokensForNetwork = original.getTokensForNetwork;
  });

  test('does not start unless explicitly enabled', async () => {
    config.depositMonitorEnabled = false;
    const { monitor, store } = createDependencies();

    await expect(monitor.start()).rejects.toThrow('DEPOSIT_MONITOR_ENABLED=true');
    expect(store.connect).not.toHaveBeenCalled();
    expect(monitor.getStatus().ready).toBe(false);
  });

  test('readiness returns 503 when explicitly enabled but not running', async () => {
    const http = require('node:http');
    const priorError = monitorModule.lastError;
    const priorRunning = monitorModule._polling;
    config.depositMonitorEnabled = true;
    monitorModule.lastError = 'Redis unavailable';
    monitorModule._polling = false;
    const server = http.createServer(require('../../app'));

    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const request = (headers = {}) => new Promise((resolve, reject) => {
        http.get({
          host: '127.0.0.1',
          port: server.address().port,
          path: '/ready',
          agent: false,
          headers,
        }, (result) => {
          let body = '';
          result.setEncoding('utf8');
          result.on('data', (chunk) => { body += chunk; });
          result.on('end', () => resolve({ status: result.statusCode, body: JSON.parse(body) }));
        }).on('error', reject);
      });

      const unauthenticated = await request();
      expect(unauthenticated.status).toBe(401);
      const response = await request({ 'X-Service-Secret': config.serviceSecret });
      expect(response.status).toBe(503);
      expect(response.body.status).toBe('not_ready');
    } finally {
      await new Promise((resolve) => server.close(resolve));
      monitorModule.lastError = priorError;
      monitorModule._polling = priorRunning;
    }
  });

  test('address enrollment requires a running, healthy monitor and creates a durable scan checkpoint', async () => {
    const { monitor, store } = createDependencies();
    await monitor.start();

    expect(monitor.getStatus().ready).toBe(false);
    await expect(monitor.networkReadiness('base')).resolves.toMatchObject({
      ready: false,
      reason: 'no_watched_addresses',
    });

    await expect(monitor.registerAddress({
      user_id: 17,
      asset: 'ETH',
      network: 'base',
      address: '0xdeposit',
      memo_tag: null,
    })).resolves.toMatchObject({
      status: 'watching',
      user_id: 17,
      address: '0xdeposit',
    });
    expect(store.saveCursor).toHaveBeenCalledWith('base', { height: 99, hash: 'hash-99' });
    await expect(monitor.networkReadiness('base')).resolves.toMatchObject({ ready: true });

    monitor.lastError = 'RPC polling failed';
    await expect(monitor.networkReadiness('base')).resolves.toMatchObject({
      ready: false,
      reason: 'deposit_monitor_error',
    });
    expect(monitor.getStatus().ready).toBe(false);
    await monitor.stop();
  });

  test('address watcher registration endpoint rejects unauthenticated requests', async () => {
    const http = require('node:http');
    const server = http.createServer(require('../../app'));

    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const request = (headers = {}, enrollmentNonce = 'a'.repeat(64)) => new Promise((resolve, reject) => {
        const body = JSON.stringify({
          user_id: 1,
          asset: 'ETH',
          network: 'base',
          address: '0xdeposit',
          memo_tag: null,
          enrollment_nonce: enrollmentNonce,
        });
        const req = http.request({
          host: '127.0.0.1',
          port: server.address().port,
          path: '/addresses/watch',
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...headers },
        }, (result) => {
          result.resume();
          result.on('end', () => resolve(result.statusCode));
        });
        req.on('error', reject);
        req.end(body);
      });

      await expect(request()).resolves.toBe(401);
      await expect(request({ 'X-Service-Secret': config.serviceSecret })).resolves.toBe(503);
      await expect(request({ 'X-Service-Secret': config.serviceSecret }, 'not-a-nonce')).resolves.toBe(422);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('authenticated address enrollment acknowledges the request nonce only after registration', async () => {
    const http = require('node:http');
    const server = http.createServer(require('../../app'));
    const registration = jest.spyOn(monitorModule, 'registerAddress').mockResolvedValue({
      status: 'watching',
      user_id: 1,
      asset: 'ETH',
      network: 'base',
      address: '0xdeposit',
      memo_tag: null,
    });

    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const enrollmentNonce = 'a'.repeat(64);
      const body = JSON.stringify({
        user_id: 1,
        asset: 'ETH',
        network: 'base',
        address: '0xdeposit',
        memo_tag: null,
        enrollment_nonce: enrollmentNonce,
      });
      const response = await new Promise((resolve, reject) => {
        const req = http.request({
          host: '127.0.0.1',
          port: server.address().port,
          path: '/addresses/watch',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
            'X-Service-Secret': config.serviceSecret,
          },
        }, (result) => {
          let responseBody = '';
          result.setEncoding('utf8');
          result.on('data', (chunk) => { responseBody += chunk; });
          result.on('end', () => resolve({ status: result.statusCode, body: JSON.parse(responseBody) }));
        });
        req.on('error', reject);
        req.end(body);
      });

      expect(response.status).toBe(200);
      expect(response.body.enrollment_nonce).toBe(enrollmentNonce);
      expect(registration).toHaveBeenCalledWith({
        user_id: 1,
        asset: 'ETH',
        network: 'base',
        address: '0xdeposit',
        memo_tag: null,
      });
    } finally {
      registration.mockRestore();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('fails startup closed when Redis or Laravel address restoration fails', async () => {
    const { monitor, store, notifier } = createDependencies();
    store.connect.mockRejectedValueOnce(new Error('redis unavailable'));
    await expect(monitor.start()).rejects.toThrow('redis unavailable');
    expect(monitor.getStatus().ready).toBe(false);

    store.connect.mockResolvedValue(undefined);
    notifier.fetchDepositAddresses.mockRejectedValueOnce(new Error('Laravel unavailable'));
    await expect(monitor.start()).rejects.toThrow('Laravel unavailable');
    expect(monitor.getStatus().running).toBe(false);
  });

  test('persists an initial scan cursor only after Redis and provider health checks', async () => {
    const { monitor, store, blockchain } = createDependencies();
    monitor.watchAddress('0xdeposit', null, 'ETH', 'base');
    await monitor.start();

    expect(blockchain.getBlockNumber).toHaveBeenCalledWith('base');
    expect(store.saveCursor).toHaveBeenCalledWith('base', { height: 99, hash: 'hash-99' });
    expect(monitor.getStatus().running).toBe(true);
    await monitor.stop();
  });

  test('normalizes XRP aliases and starts from the latest potentially validated ledger', async () => {
    const { monitor, store } = createDependencies();
    monitor.watchAddress('rDeposit', null, 'XRP', 'xrp');
    await monitor.start();

    expect(monitor.getWatchedAddresses()[0].network).toBe('xrpl');
    expect(store.saveCursor).toHaveBeenCalledWith('xrpl', { height: 49, hash: 'xrpl-hash-49' });
    await monitor.stop();
  });

  test('fails startup when an RPC endpoint reports the wrong network', async () => {
    const { monitor, store, blockchain } = createDependencies();
    monitor.watchAddress('0xdeposit', null, 'ETH', 'base');
    blockchain.getEthersProvider.mockReturnValue({
      getBlock: jest.fn(),
      getNetwork: jest.fn().mockResolvedValue({ chainId: 1n }),
    });

    await expect(monitor.start()).rejects.toThrow('chain ID mismatch');
    expect(store.saveCursor).not.toHaveBeenCalled();
    expect(monitor.getStatus().ready).toBe(false);
  });

  test('keeps scan cursor behind an event until Laravel acknowledges it', async () => {
    const { monitor, store, notifier, blockchain } = createDependencies();
    store.cursors.set('base', { height: 1, hash: 'hash-1' });
    blockchain.getBlockNumber.mockResolvedValue(4);
    blockchain.getEthersProvider.mockReturnValue({
      getBlock: jest.fn(async (height, includeTransactions) => ({
        number: height,
        hash: `hash-${height}`,
        ...(includeTransactions ? {
          prefetchedTransactions: [{
            hash: '0xtransaction',
            to: '0xdeposit',
            from: '0xsender',
            value: 1000000000000000000n,
          }],
        } : {}),
      })),
      getLogs: jest.fn().mockResolvedValue([]),
    });
    notifier.notifyDeposit.mockResolvedValue({ success: false, error: 'temporary failure' });
    monitor.watchAddress('0xdeposit', 999, 'ETH', 'base');
    monitor.lastScannedBlocks.set('base', 1);

    await expect(monitor._pollNetwork('base')).rejects.toThrow('has not acknowledged');
    expect(store.saveCursor).not.toHaveBeenCalled();
    expect(notifier.notifyDeposit.mock.calls[0][0].user_id).toBe(999);
    expect(store.pending.size).toBe(1);
    expect(store.updatePendingEvent).toHaveBeenCalled();
  });

  test('uses stable native-output identity and advances cursor after durable acknowledgement', async () => {
    const { monitor, store, notifier, blockchain } = createDependencies();
    store.cursors.set('base', { height: 1, hash: 'hash-1' });
    blockchain.getBlockNumber.mockResolvedValue(4);
    blockchain.getEthersProvider.mockReturnValue({
      getBlock: jest.fn(async (height, includeTransactions) => ({
        number: height,
        hash: `hash-${height}`,
        ...(includeTransactions ? {
          prefetchedTransactions: [{
            hash: '0xtransaction',
            to: '0xdeposit',
            from: '0xsender',
            value: 1000000000000000000n,
          }],
        } : {}),
      })),
      getLogs: jest.fn().mockResolvedValue([]),
    });
    monitor.watchAddress('0xdeposit', 999, 'ETH', 'base');
    monitor.lastScannedBlocks.set('base', 1);

    await monitor._pollNetwork('base');

    expect(notifier.notifyDeposit).toHaveBeenCalledTimes(1);
    expect(notifier.notifyDeposit.mock.calls[0][0]).toMatchObject({
      network: 'base',
      asset: 'ETH',
      tx_hash: '0xtransaction',
      event_identifier: 'base:0xtransaction:native-output:0xdeposit',
      block_height: 2,
      block_hash: 'hash-2',
      sender: '0xsender',
      destination: '0xdeposit',
      amount: '1.0',
    });
    expect(store.acknowledged.size).toBe(1);
    expect(store.cursors.get('base')).toEqual({ height: 3, hash: 'hash-3' });
  });

  test('identifies each token transfer by its transaction log index', async () => {
    const { monitor, notifier, blockchain } = createDependencies();
    const from = '0x1111111111111111111111111111111111111111';
    const to = '0x2222222222222222222222222222222222222222';
    const iface = new (require('ethers').ethers.Interface)([
      'event Transfer(address indexed from, address indexed to, uint256 value)',
    ]);
    const encoded = iface.encodeEventLog(iface.getEvent('Transfer'), [from, to, 1250000n]);
    config.getTokensForNetwork = () => [['USDC', { address: '0xToken', decimals: 6 }]];
    blockchain.getEthersProvider.mockReturnValue({
      getLogs: jest.fn().mockResolvedValue([{
        ...encoded,
        address: '0xtoken',
        transactionHash: '0xtoken-transaction',
        index: 4,
        blockNumber: 20,
        blockHash: '0xtoken-block',
      }]),
    });
    monitor.watchAddress(to, 999, 'USDC', 'base');

    await monitor._scanTokenTransfers('base', 20, 20, monitor.getWatchedAddresses(), 22);

    expect(notifier.notifyDeposit).toHaveBeenCalledWith(expect.objectContaining({
      network: 'base',
      asset: 'USDC',
      tx_hash: '0xtoken-transaction',
      event_identifier: 'base:0xtoken-transaction:token-log:4',
      block_height: 20,
      block_hash: '0xtoken-block',
      sender: from,
      destination: to,
      amount: '1.25',
      confirmations: 3,
      metadata: { asset_type: 'token', token_contract: '0xtoken' },
    }));
  });

  test('does not scan or acknowledge events until the configured finality threshold', async () => {
    const { monitor, store, notifier, blockchain } = createDependencies();
    blockchain.getBlockNumber.mockResolvedValue(10);
    config.getNetworkConfig = () => ({
      minConfirmations: 1,
      finalityConfirmations: 3,
      chainId: 8453,
    });
    monitor.watchAddress('0xdeposit', 999, 'ETH', 'base');
    monitor.lastScannedBlocks.set('base', 8);

    await monitor._pollNetwork('base');

    expect(notifier.notifyDeposit).not.toHaveBeenCalled();
    expect(store.saveCursor).not.toHaveBeenCalled();
    expect(blockchain.getBlockNumber).toHaveBeenCalledWith('base');
  });

  test('rewinds and records a durable operational notification on reorganization', async () => {
    const { monitor, store, blockchain } = createDependencies();
    const provider = {
      getBlock: jest.fn(async (height) => ({ number: height, hash: `replacement-${height}` })),
    };
    blockchain.getEthersProvider.mockReturnValue(provider);
    store.blockHashes.set('base:8', 'replacement-8');
    store.chainEvents.set('base:15:base:tx:native-output:0xdeposit', {
      network: 'base',
      tx_hash: '0xtransaction',
      event_identifier: 'base:tx:native-output:0xdeposit',
      block_height: 15,
      block_hash: 'orphaned-hash',
    });
    const errorLog = jest.spyOn(logger, 'error').mockImplementation(() => {});

    await monitor._checkReorg('base', { height: 20, hash: 'old-hash' });

    expect(store.saveCursor).toHaveBeenCalledWith('base', { height: 8, hash: 'replacement-8' });
    expect(monitor.webhookNotifier.notifyDepositReorg).toHaveBeenCalledWith(expect.objectContaining({
      tx_hash: '0xtransaction',
      block_height: 15,
    }));
    expect(store.saveLastReorg).toHaveBeenCalledWith(expect.objectContaining({
      network: 'base',
      previousHeight: 20,
      rewindHeight: 8,
    }));
    expect(errorLog).toHaveBeenCalledWith(
      'Deposit chain reorganization detected; scan cursor rewound',
      expect.objectContaining({ previousBlockHash: 'old-hash' })
    );
    errorLog.mockRestore();
  });

  test('scans each watched XRPL account and persists page markers before advancing its ledger cursor', async () => {
    config.depositMonitorXrplMaxPages = 1;
    const { monitor, store, notifier } = createDependencies();
    const fetchPage = jest.fn()
      .mockResolvedValueOnce({
        transactions: [{
          validated: true,
          ledger_index: 105,
          ledger_hash: 'ledger-hash',
          meta: {
            TransactionIndex: 2,
            TransactionResult: 'tesSUCCESS',
            delivered_amount: '1250000',
          },
          tx: {
            TransactionType: 'Payment',
            Destination: 'rDeposit',
            DestinationTag: 73,
            Account: 'rSender',
            Amount: '5000000',
            hash: 'XRPLHASH',
          },
        }],
        marker: { ledger: 105, seq: 1 },
      })
      .mockResolvedValueOnce({ transactions: [], marker: null });
    monitor.nonEvmChainService.fetchXrplIncomingPaymentsPage = fetchPage;
    monitor.nonEvmChainService.getCurrentXrplLedger.mockResolvedValue(200);
    monitor.lastXrplLedger = 100;
    store.cursors.set('xrpl', { height: 100, hash: null });
    monitor.watchAddress('rDeposit', null, 'XRP', 'xrpl', { destination_tag: 73 });

    await monitor._pollXrpl();

    expect(fetchPage).toHaveBeenNthCalledWith(1, 101, null, 'rDeposit', 200);
    expect(store.cursors.get('xrpl')).toEqual({
      height: 100,
      hash: null,
      markers: { rDeposit: { fromLedger: 101, marker: { ledger: 105, seq: 1 } } },
    });
    expect(notifier.notifyDeposit).toHaveBeenCalledWith(expect.objectContaining({
      event_identifier: 'xrpl:XRPLHASH:payment:105:2:73',
      network: 'xrpl',
      asset: 'XRP',
      memo_tag: 73,
      amount: '1.250000',
    }));

    await monitor._pollXrpl();

    expect(fetchPage).toHaveBeenNthCalledWith(2, 101, { ledger: 105, seq: 1 }, 'rDeposit', 200);
    expect(store.cursors.get('xrpl')).toEqual({ height: 200, hash: 'xrpl-hash-200', marker: null });
  });

  test('does not credit failed XRPL payments', async () => {
    const { monitor, notifier, store } = createDependencies();
    monitor.nonEvmChainService.fetchXrplIncomingPaymentsPage.mockResolvedValue({
      transactions: [{
        validated: true,
        ledger_index: 105,
        ledger_hash: 'ledger-hash',
        meta: { TransactionResult: 'tecPATH_DRY', delivered_amount: '5000000' },
        tx: {
          TransactionType: 'Payment',
          Destination: 'rDeposit',
          Account: 'rSender',
          Amount: '5000000',
          hash: 'XRPLFAILED',
        },
      }],
      marker: null,
    });
    monitor.nonEvmChainService.getCurrentXrplLedger.mockResolvedValue(200);
    monitor.lastXrplLedger = 100;
    store.cursors.set('xrpl', { height: 100, hash: null });
    monitor.watchAddress('rDeposit', 12, 'XRP', 'xrpl');

    await monitor._pollXrpl();

    expect(notifier.notifyDeposit).not.toHaveBeenCalled();
  });

  test('fails closed when a successful XRPL payment has no verifiable delivered amount', async () => {
    const { monitor, notifier, store } = createDependencies();
    monitor.nonEvmChainService.fetchXrplIncomingPaymentsPage.mockResolvedValue({
      transactions: [{
        validated: true,
        ledger_index: 105,
        meta: { TransactionResult: 'tesSUCCESS', delivered_amount: 'unavailable' },
        tx: {
          TransactionType: 'Payment',
          Destination: 'rDeposit',
          Account: 'rSender',
          Amount: '5000000',
          hash: 'XRPLPARTIAL',
        },
      }],
      marker: null,
    });
    monitor.nonEvmChainService.getCurrentXrplLedger.mockResolvedValue(200);
    monitor.lastXrplLedger = 100;
    store.cursors.set('xrpl', { height: 100, hash: null });
    monitor.watchAddress('rDeposit', 12, 'XRP', 'xrpl');

    await expect(monitor._pollXrpl()).rejects.toThrow('no verifiable native delivered amount');
    expect(notifier.notifyDeposit).not.toHaveBeenCalled();
    expect(store.saveCursor).not.toHaveBeenCalled();
  });

  test('XRPL callback retries and process-restart replays retain one durable event identity', async () => {
    config.depositMonitorRetryBaseMs = 0;
    const { monitor, store, notifier, blockchain } = createDependencies();
    const payment = {
      validated: true,
      ledger_index: 105,
      ledger_hash: 'ledger-hash',
      meta: {
        TransactionIndex: 2,
        TransactionResult: 'tesSUCCESS',
        delivered_amount: '1250000',
      },
      tx: {
        TransactionType: 'Payment',
        Destination: 'rDeposit',
        DestinationTag: 73,
        Account: 'rSender',
        Amount: '5000000',
        hash: 'XRPLREPLAY',
      },
    };
    monitor.nonEvmChainService.fetchXrplIncomingPaymentsPage.mockResolvedValue({
      transactions: [payment],
      marker: null,
    });
    monitor.nonEvmChainService.getCurrentXrplLedger.mockResolvedValue(200);
    monitor.lastXrplLedger = 100;
    store.cursors.set('xrpl', { height: 100, hash: null });
    monitor.watchAddress('rDeposit', 12, 'XRP', 'xrpl', { destination_tag: 73 });
    notifier.notifyDeposit
      .mockResolvedValueOnce({ success: false, error: 'temporary callback failure' })
      .mockResolvedValue({ success: true });

    await expect(monitor._pollXrpl()).rejects.toThrow('has not acknowledged');
    expect(store.pending.size).toBe(1);
    await expect(monitor._retryPendingEvents()).resolves.toBe(true);
    expect(notifier.notifyDeposit).toHaveBeenCalledTimes(2);
    expect(notifier.notifyDeposit.mock.calls[0][0].event_identifier)
      .toBe(notifier.notifyDeposit.mock.calls[1][0].event_identifier);

    const restartedMonitor = new DepositMonitor({
      store,
      webhookNotifier: notifier,
      blockchain,
      nonEvmChainService: monitor.nonEvmChainService,
    });
    restartedMonitor.lastXrplLedger = 100;
    restartedMonitor.watchAddress('rDeposit', 12, 'XRP', 'xrpl', { destination_tag: 73 });
    await restartedMonitor._pollXrpl();

    expect(notifier.notifyDeposit).toHaveBeenCalledTimes(2);
    expect(store.acknowledged.size).toBe(1);
    expect(store.chainEvents.size).toBe(1);
  });

  test('concurrent XRPL scans emit the same idempotency identity for the same payment', async () => {
    const { monitor, store, notifier } = createDependencies();
    monitor.nonEvmChainService.fetchXrplIncomingPaymentsPage.mockResolvedValue({
      transactions: [{
        validated: true,
        ledger_index: 105,
        ledger_hash: 'ledger-hash',
        meta: {
          TransactionIndex: 1,
          TransactionResult: 'tesSUCCESS',
          delivered_amount: '2000000',
        },
        tx: {
          TransactionType: 'Payment',
          Destination: 'rDeposit',
          Account: 'rSender',
          Amount: '2000000',
          hash: 'XRPLCONCURRENT',
        },
      }],
      marker: null,
    });
    monitor.nonEvmChainService.getCurrentXrplLedger.mockResolvedValue(200);
    monitor.lastXrplLedger = 100;
    store.cursors.set('xrpl', { height: 100, hash: null });
    monitor.watchAddress('rDeposit', 12, 'XRP', 'xrpl');

    await Promise.all([monitor._pollXrpl(), monitor._pollXrpl()]);

    const eventIdentifiers = notifier.notifyDeposit.mock.calls
      .map(([payload]) => payload.event_identifier);
    expect(eventIdentifiers.length).toBeGreaterThanOrEqual(1);
    expect(new Set(eventIdentifiers)).toEqual(new Set(['xrpl:XRPLCONCURRENT:payment:105:1:untagged']));
  });

  test('caps retry backoff while retaining the event durably', async () => {
    config.depositMonitorRetryBaseMs = 100;
    config.depositMonitorRetryMaxMs = 150;
    config.depositMonitorRetryMaxExponent = 1;
    const { monitor, store, notifier } = createDependencies();
    notifier.notifyDeposit.mockResolvedValue({ success: false, error: 'unavailable' });
    const delivered = await monitor._queueAndDeliver('base:tx:output:0xdeposit', {
      network: 'base',
      asset: 'ETH',
      tx_hash: 'tx',
      event_identifier: 'base:tx:output:0xdeposit',
      destination: '0xdeposit',
      amount: '1',
      confirmations: 12,
    });
    expect(delivered).toBe(false);
    expect(store.pending.size).toBe(1);
    expect(Array.from(store.pending.values())[0].nextAttemptAt).toBeGreaterThan(Date.now());
  });
});

test('legacy address generation and withdrawal broadcast routes fail closed', async () => {
  const http = require('node:http');
  const priorServiceSecret = config.serviceSecret;
  config.serviceSecret = 'service-secret';
  const server = http.createServer(require('../../app'));

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const request = (path, headers = {}) => new Promise((resolve, reject) => {
      const req = http.request({
        host: '127.0.0.1',
        port: server.address().port,
        path,
        method: 'POST',
        headers,
      }, (result) => {
        let body = '';
        result.setEncoding('utf8');
        result.on('data', (chunk) => { body += chunk; });
        result.on('end', () => resolve({ status: result.statusCode, body: JSON.parse(body) }));
      });
      req.on('error', reject);
      req.end('{}');
    });

    const headers = { 'X-Service-Secret': config.serviceSecret };
    await expect(request('/addresses/generate')).resolves.toMatchObject({ status: 401 });
    await expect(request('/addresses/generate', headers)).resolves.toMatchObject({
      status: 503,
      body: { status: 'custody_signer_required' },
    });
    await expect(request('/withdrawals/broadcast', headers)).resolves.toMatchObject({
      status: 503,
      body: { status: 'signing_unavailable' },
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    config.serviceSecret = priorServiceSecret;
  }
});
