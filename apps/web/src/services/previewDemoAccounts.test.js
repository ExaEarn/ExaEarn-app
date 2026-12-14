import assert from 'node:assert/strict';
import test from 'node:test';
import { readDemoUsers, writeDemoUsers } from './previewDemoAccounts.js';

test('preview demo credentials stay in memory and never write browser storage', () => {
  const originalStorage = globalThis.localStorage;
  let storageWrites = 0;
  globalThis.localStorage = {
    setItem() {
      storageWrites += 1;
    },
  };

  try {
    writeDemoUsers([{
      id: 'demo-1',
      email: 'preview@example.test',
      password: 'never-store-this',
      passwordSalt: 'salt',
      passwordHash: 'derived-verifier',
    }]);

    assert.deepEqual(readDemoUsers(), [{
      id: 'demo-1',
      email: 'preview@example.test',
      passwordSalt: 'salt',
      passwordHash: 'derived-verifier',
    }]);
    assert.equal(storageWrites, 0);
  } finally {
    writeDemoUsers([]);
    if (originalStorage === undefined) {
      delete globalThis.localStorage;
    } else {
      globalThis.localStorage = originalStorage;
    }
  }
});
