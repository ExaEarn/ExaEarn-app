const { createClient } = require('redis');
const config = require('../config');

class DepositMonitorStore {
  constructor() {
    this.client = null;
    this.prefix = 'exaearn:blockchain:deposit-monitor';
    this.pendingScanCursor = '0';
  }

  async connect() {
    if (!config.redisUrl) {
      throw new Error('Deposit monitoring requires REDIS_URL for durable state');
    }

    if (!this.client) {
      this.client = createClient({ url: config.redisUrl });
      this.client.on('error', (error) => {
        require('../utils/logger').error('Deposit monitor Redis client error', { error: error.message });
      });
    }
    if (!this.client.isOpen) {
      await this.client.connect();
    }
    await this.client.ping();
  }

  _key(kind, id) {
    return `${this.prefix}:${kind}:${id}`;
  }

  async getCursor(network) {
    const value = await this.client.get(this._key('cursor', network));
    return value ? JSON.parse(value) : null;
  }

  async saveCursor(network, cursor) {
    await this.client.set(this._key('cursor', network), JSON.stringify(cursor));
  }

  async saveBlockHash(network, height, hash) {
    await this.client.set(this._key('block-hash', `${network}:${height}`), hash);
  }

  async getBlockHash(network, height) {
    return this.client.get(this._key('block-hash', `${network}:${height}`));
  }

  async getLastReorg() {
    const value = await this.client.get(this._key('reorg', 'latest'));
    return value ? JSON.parse(value) : null;
  }

  async saveLastReorg(reorg) {
    await this.client.set(this._key('reorg', 'latest'), JSON.stringify(reorg));
  }

  async saveChainEvent(network, blockHeight, eventId, payload) {
    const eventKey = this._key('chain-event', eventId);
    const blockKey = this._key('block-events', `${network}:${blockHeight}`);
    const multi = this.client.multi();
    multi.set(eventKey, JSON.stringify(payload));
    multi.sAdd(blockKey, eventId);
    await multi.exec();
  }

  async getChainEvents(network, fromHeight, toHeight) {
    const events = [];
    for (let height = fromHeight; height <= toHeight; height += 1) {
      const eventIds = await this.client.sMembers(this._key('block-events', `${network}:${height}`));
      for (const eventId of eventIds) {
        const value = await this.client.get(this._key('chain-event', eventId));
        if (value) {
          events.push(JSON.parse(value));
        }
      }
    }

    return events;
  }

  async isAcknowledged(eventId) {
    return Boolean(await this.client.exists(this._key('ack', eventId)));
  }

  async queueEvent(eventId, payload) {
    if (await this.isAcknowledged(eventId)) {
      return false;
    }

    const key = this._key('pending-event', eventId);
    await this.client.set(key, JSON.stringify({
      payload,
      attempts: 0,
      nextAttemptAt: 0,
      lastError: null,
    }), { NX: true });
    await this.client.sAdd(this._key('pending-events', 'all'), eventId);
    return true;
  }

  async getPendingEvents() {
    const scan = await this.client.sScan(
      this._key('pending-events', 'all'),
      this.pendingScanCursor,
      { COUNT: 100 }
    );
    this.pendingScanCursor = String(scan.cursor);
    const ids = scan.members;
    const pending = [];
    for (const id of ids) {
      const value = await this.client.get(this._key('pending-event', id));
      if (value) {
        pending.push({ id, ...JSON.parse(value) });
      } else {
        await this.client.sRem(this._key('pending-events', 'all'), id);
      }
    }
    return pending;
  }

  async updatePendingEvent(eventId, state) {
    await this.client.set(this._key('pending-event', eventId), JSON.stringify(state));
  }

  async acknowledgeEvent(eventId) {
    const multi = this.client.multi();
    multi.set(this._key('ack', eventId), '1');
    multi.del(this._key('pending-event', eventId));
    multi.sRem(this._key('pending-events', 'all'), eventId);
    await multi.exec();
  }

  async close() {
    if (this.client?.isOpen) {
      await this.client.quit();
    }
    this.client = null;
  }
}

module.exports = new DepositMonitorStore();
