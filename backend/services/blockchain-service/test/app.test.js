const assert = require('node:assert/strict');

describe('blockchain HTTP application', () => {
  let app;
  let server;
  let baseUrl;
  const originalSecret = process.env.NODE_SERVICE_SECRET;
  const originalExecutionFlag = process.env.BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED;

  before(async () => {
    process.env.NODE_SERVICE_SECRET = 'test-service-secret-that-is-long-enough';
    process.env.BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED = 'false';
    Object.keys(require.cache).forEach((key) => {
      if (key.includes('/blockchain-service/src/')) delete require.cache[key];
    });
    app = require('../src/app');
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    if (originalSecret === undefined) delete process.env.NODE_SERVICE_SECRET;
    else process.env.NODE_SERVICE_SECRET = originalSecret;
    if (originalExecutionFlag === undefined) delete process.env.BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED;
    else process.env.BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED = originalExecutionFlag;
  });

  it('rejects protected routes when the service secret is absent', async () => {
    const response = await fetch(`${baseUrl}/contracts/call`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contract: '0x0', method: 'balanceOf' }),
    });

    assert.equal(response.status, 401);
  });

  it('keeps transaction execution disabled even with valid service authentication', async () => {
    const response = await fetch(`${baseUrl}/contracts/execute`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-service-secret': 'test-service-secret-that-is-long-enough',
      },
      body: JSON.stringify({ contract: '0x0', method: 'transfer' }),
    });

    assert.equal(response.status, 422);
    const payload = await response.json();
    assert.match(payload.error, /disabled/i);
  });
});
