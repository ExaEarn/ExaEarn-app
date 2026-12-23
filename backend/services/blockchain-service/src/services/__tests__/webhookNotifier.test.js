jest.mock('axios', () => ({ create: jest.fn() }));

describe('deposit webhook contract', () => {
  const originalSecret = process.env.NODE_WEBHOOK_SECRET;
  const originalApiUrl = process.env.LARAVEL_API_URL;
  let axios;
  let client;
  let notifier;

  beforeEach(() => {
    jest.resetModules();
    axios = require('axios');
    process.env.NODE_WEBHOOK_SECRET = 'mock-webhook-secret';
    process.env.LARAVEL_API_URL = 'http://laravel.local/api';
    client = {
      get: jest.fn(),
      post: jest.fn(),
    };
    axios.create.mockReturnValue(client);
    notifier = require('../webhookNotifier');
  });

  afterEach(() => {
    if (originalSecret === undefined) delete process.env.NODE_WEBHOOK_SECRET;
    else process.env.NODE_WEBHOOK_SECRET = originalSecret;
    if (originalApiUrl === undefined) delete process.env.LARAVEL_API_URL;
    else process.env.LARAVEL_API_URL = originalApiUrl;
  });

  test('posts the stable internal deposit payload and only accepts durable acknowledgements', async () => {
    client.post.mockResolvedValue({
      status: 201,
      data: { status: 'accepted' },
    });

    const result = await notifier.notifyDeposit({
      network: 'base',
      asset: 'ETH',
      tx_hash: '0xtransaction',
      event_identifier: 'base:0xtransaction:native-output:0xdeposit',
      block_height: 42,
      block_hash: '0xblock',
      sender: '0xsender',
      destination: '0xdeposit',
      amount: '1.25',
      confirmations: 12,
      memo_tag: 73,
      metadata: { asset_type: 'native' },
    });

    expect(axios.create).toHaveBeenCalledWith(expect.objectContaining({
      baseURL: 'http://laravel.local/api',
      headers: expect.objectContaining({ 'X-Webhook-Secret': 'mock-webhook-secret' }),
    }));
    expect(client.post).toHaveBeenCalledWith('/webhooks/custody/deposits', {
      network: 'base',
      asset: 'ETH',
      tx_hash: '0xtransaction',
      event_identifier: 'base:0xtransaction:native-output:0xdeposit',
      block_height: 42,
      block_hash: '0xblock',
      sender: '0xsender',
      destination: '0xdeposit',
      amount: '1.25',
      confirmations: 12,
      memo_tag: 73,
      metadata: { asset_type: 'native' },
    });
    expect(result.success).toBe(true);
    expect(client.post.mock.calls[0][1]).not.toHaveProperty('user_id');
  });

  test('uses the authenticated custody address-list path and fails on malformed records', async () => {
    client.get.mockResolvedValue({ data: { data: [{ address: '0xdeposit' }] } });

    await expect(notifier.fetchDepositAddresses()).resolves.toEqual([{ address: '0xdeposit' }]);
    expect(client.get).toHaveBeenCalledWith('/webhooks/custody/deposit-addresses', {
      headers: { 'X-Webhook-Secret': 'mock-webhook-secret' },
    });

    client.get.mockResolvedValueOnce({ data: {} });
    await expect(notifier.fetchDepositAddresses()).rejects.toThrow('data array');
  });

  test('does not acknowledge pending confirmation responses', async () => {
    client.post.mockResolvedValue({ status: 202, data: { status: 'pending' } });

    await expect(notifier.notifyDeposit({
      network: 'base',
      asset: 'ETH',
      tx_hash: '0xtransaction',
      event_identifier: 'base:0xtransaction:output:0',
      destination: '0xdeposit',
      amount: '1',
      confirmations: 2,
    })).resolves.toMatchObject({ success: false, pending: true });
  });

  test('acknowledges deposits durably assigned to manual review', async () => {
    client.post.mockResolvedValue({
      status: 200,
      data: { status: 'unsupported_asset_detected' },
    });

    await expect(notifier.notifyDeposit({
      network: 'base',
      asset: 'ETH',
      tx_hash: '0xtransaction',
      event_identifier: 'base:0xtransaction:output:0',
      destination: '0xdeposit',
      amount: '1',
      confirmations: 64,
    })).resolves.toMatchObject({ success: true, duplicate: false });
  });
});
