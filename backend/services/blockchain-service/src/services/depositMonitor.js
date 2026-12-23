const crypto = require('crypto');
const { ethers } = require('ethers');
const config = require('../config');
const logger = require('../utils/logger');
const blockchain = require('./blockchain');
const webhookNotifier = require('./webhookNotifier');
const nonEvmChainService = require('./nonEvmChainService');
const depositMonitorStore = require('./depositMonitorStore');

const TRANSFER_EVENT_TOPIC = ethers.id('Transfer(address,address,uint256)');

class DepositMonitor {
  constructor(dependencies = {}) {
    this.blockchain = dependencies.blockchain || blockchain;
    this.webhookNotifier = dependencies.webhookNotifier || webhookNotifier;
    this.nonEvmChainService = dependencies.nonEvmChainService || nonEvmChainService;
    this.store = dependencies.store || depositMonitorStore;
    this.watchedAddresses = new Map();
    this.lastScannedBlocks = new Map();
    this.lastXrplLedger = 0;
    this.lastReorg = null;
    this.lastError = null;
    this._polling = false;
    this._pollingNow = false;
    this._pollTimer = null;
  }

  watchAddress(address, userId, currency, network = 'base', metadata = {}) {
    const normalizedNetwork = this._normalizeNetwork(network);
    const key = this._watchKey(normalizedNetwork, address, metadata.destination_tag);
    this.watchedAddresses.set(key, {
      user_id: Number(userId),
      currency: String(currency).toUpperCase(),
      network: normalizedNetwork,
      address: String(address),
      metadata,
    });
  }

  async registerAddress(record) {
    const userId = Number(record?.user_id);
    const address = typeof record?.address === 'string' ? record.address.trim() : '';
    const currency = typeof record?.asset === 'string' ? record.asset.trim().toUpperCase() : '';
    const network = this._normalizeNetwork(record?.network);
    const destinationTag = record?.memo_tag ?? null;

    if (!Number.isSafeInteger(userId) || userId <= 0 || !address || address.length > 200 || !currency) {
      throw new Error('Invalid deposit address assignment');
    }
    if (destinationTag !== null && !['string', 'number'].includes(typeof destinationTag)) {
      throw new Error('Invalid deposit destination tag');
    }
    if (!config.depositMonitorEnabled || !this._polling || this.lastError) {
      throw new Error('Deposit monitor is not operational');
    }
    if (network !== 'xrpl' && !config.evmNetworks.includes(network)) {
      throw new Error(`Deposit monitoring is not implemented for ${network}`);
    }

    const probe = await this._probeNetwork(network);
    if (!probe.ready) {
      throw new Error(probe.reason || `Deposit network ${network} is not ready`);
    }
    await this._ensureNetworkCheckpoint(network);

    this.watchAddress(address, userId, currency, network, { destination_tag: destinationTag });
    return { status: 'watching', user_id: userId, asset: currency, network, address, memo_tag: destinationTag };
  }

  unwatchAddress(address, network = 'base', destinationTag = null) {
    this.watchedAddresses.delete(this._watchKey(this._normalizeNetwork(network), address, destinationTag));
  }

  getWatchedAddresses() {
    return Array.from(this.watchedAddresses.values());
  }

  async start() {
    if (this._polling) {
      return;
    }

    try {
      if (!config.depositMonitorEnabled) {
        throw new Error('Deposit monitor is disabled; set DEPOSIT_MONITOR_ENABLED=true to enable it');
      }
      if (!config.webhookSecret) {
        throw new Error('Deposit monitor requires NODE_WEBHOOK_SECRET for Laravel callbacks');
      }

      await this.store.connect();
      await this._restoreWatchedAddresses();
      this.lastReorg = await this.store.getLastReorg();
      const unsupportedNetwork = this.getWatchedAddresses().find((entry) => (
        entry.network !== 'xrpl' && !config.evmNetworks.includes(entry.network)
      ));
      if (unsupportedNetwork) {
        throw new Error(`Deposit monitoring is not implemented for ${unsupportedNetwork.network}`);
      }

      const activeEvmNetworks = [...new Set(
        this.getWatchedAddresses()
          .map((entry) => entry.network)
          .filter((network) => config.evmNetworks.includes(network))
      )];
      for (const network of activeEvmNetworks) {
        const currentBlock = await this.blockchain.getBlockNumber(network);
        const provider = this.blockchain.getEthersProvider(network);
        const providerNetwork = await provider.getNetwork();
        const expectedChainId = Number(config.getNetworkConfig(network).chainId);
        if (Number(providerNetwork.chainId) !== expectedChainId) {
          throw new Error(
            `${network} RPC chain ID mismatch: expected ${expectedChainId}, received ${providerNetwork.chainId}`
          );
        }
        const cursor = await this.store.getCursor(network);
        if (cursor) {
          this.lastScannedBlocks.set(network, Number(cursor.height));
          await this._checkReorg(network, cursor);
        } else {
          const height = Math.max(currentBlock - this._requiredConfirmations(network), 0);
          const block = height > 0 ? await provider.getBlock(height) : null;
          const initialCursor = { height, hash: block?.hash || null };
          await this.store.saveCursor(network, initialCursor);
          if (block?.hash) await this.store.saveBlockHash(network, height, block.hash);
          this.lastScannedBlocks.set(network, height);
        }
      }

      const xrplAddresses = this._getWatchedForNetwork('xrpl');
      if (xrplAddresses.length > 0) {
        const currentLedger = await this.nonEvmChainService.getCurrentXrplLedger();
        const cursor = await this.store.getCursor('xrpl');
        if (cursor) {
          this.lastXrplLedger = Number(cursor.height);
          await this._checkReorg('xrpl', cursor);
        } else {
          this.lastXrplLedger = Math.max(currentLedger - this._requiredConfirmations('xrpl'), 0);
          const hash = this.lastXrplLedger > 0
            ? await this.nonEvmChainService.getXrplLedgerHash(this.lastXrplLedger)
            : null;
          await this.store.saveCursor('xrpl', { height: this.lastXrplLedger, hash });
          if (hash) await this.store.saveBlockHash('xrpl', this.lastXrplLedger, hash);
        }
      }

      const pendingAcknowledged = await this._retryPendingEvents();
      this.lastError = pendingAcknowledged
        ? null
        : 'One or more persisted deposits are awaiting Laravel acknowledgement';
      this._polling = true;
      logger.info('Deposit monitor started', {
        watchedAddresses: this.watchedAddresses.size,
        pollInterval: config.blockPollInterval,
      });
      this._schedulePoll();
    } catch (error) {
      this.lastError = error.message;
      this._polling = false;
      await this.store.close().catch(() => {});
      logger.error('Failed to start deposit monitor', { error: error.message });
      throw error;
    }
  }

  async stop() {
    this._polling = false;
    if (this._pollTimer) {
      clearTimeout(this._pollTimer);
      this._pollTimer = null;
    }
    await this.store.close();
    logger.info('Deposit monitor stopped');
  }

  async _restoreWatchedAddresses() {
    const records = await this.webhookNotifier.fetchDepositAddresses();
    for (const record of records) {
      const currency = record?.currency || record?.asset;
      if (!record?.address || !currency || !record?.network || !Number.isInteger(Number(record.user_id))) {
        throw new Error('Laravel returned an invalid deposit-address record');
      }
      this.watchAddress(
        record.address,
        record.user_id,
        currency,
        record.network,
        { ...(record.metadata || {}), destination_tag: record.memo_tag ?? record.metadata?.destination_tag ?? null }
      );
    }
    logger.info('Restored watched deposit addresses', { count: records.length });
  }

  _schedulePoll() {
    if (!this._polling) return;
    this._pollTimer = setTimeout(() => this._poll(), config.blockPollInterval);
  }

  async _poll() {
    if (!this._polling) return;
    if (this._pollingNow) {
      return;
    }

    this._pollingNow = true;
    try {
      const pendingAcknowledged = await this._retryPendingEvents();
      for (const network of config.evmNetworks) {
        await this._pollNetwork(network);
      }
      await this._pollXrpl();
      this.lastError = pendingAcknowledged
        ? null
        : 'One or more persisted deposits are awaiting Laravel acknowledgement';
    } catch (error) {
      this.lastError = error.message;
      logger.error('Deposit monitor poll error', { error: error.message });
    } finally {
      this._pollingNow = false;
      this._schedulePoll();
    }
  }

  async _pollXrpl() {
    const watched = this._getWatchedForNetwork('xrpl');
    if (watched.length === 0) return;

    const currentLedger = await this.nonEvmChainService.getCurrentXrplLedger();
    const savedCursor = await this.store.getCursor('xrpl');
    if (savedCursor) await this._checkReorg('xrpl', savedCursor);
    const matureLedger = currentLedger - this._requiredConfirmations('xrpl') + 1;
    const hasPendingMarkers = Object.keys(savedCursor?.markers || {}).length > 0;
    if (matureLedger <= this.lastXrplLedger && !hasPendingMarkers) return;
    const firstLedger = this.lastXrplLedger + 1;
    const maxPages = Math.max(1, Math.min(20, Number(config.depositMonitorXrplMaxPages) || 1));
    const remainingMarkers = {};
    const accounts = [...new Set(watched.map((entry) => String(entry.address)))];

    for (const account of accounts) {
      const savedMarker = savedCursor?.markers?.[account];
      const queryFromLedger = Number(savedMarker?.fromLedger || firstLedger);
      let marker = savedMarker?.marker || null;
      for (let pageNumber = 0; pageNumber < maxPages; pageNumber += 1) {
        const page = await this.nonEvmChainService.fetchXrplIncomingPaymentsPage(
          queryFromLedger,
          marker,
          account,
          matureLedger
        );
        if (!Array.isArray(page?.transactions)) {
          throw new Error(`XRPL returned an invalid transaction page for ${account}`);
        }

        for (const entry of page.transactions) {
          const tx = entry.tx || {};
          if (
            !entry.validated
            || entry.meta?.TransactionResult !== 'tesSUCCESS'
            || tx.TransactionType !== 'Payment'
            || typeof tx.Amount !== 'string'
          ) continue;

          const destinationTag = tx.DestinationTag ?? null;
          const watchEntry = watched.find((candidate) => (
            String(candidate.address).toLowerCase() === String(tx.Destination || '').toLowerCase()
            && this._tagsMatch(candidate.metadata?.destination_tag, destinationTag)
          ));
          if (!watchEntry) continue;

          const deliveredDrops = entry.meta?.delivered_amount;
          if (typeof deliveredDrops !== 'string' || !/^\d+$/.test(deliveredDrops)) {
            throw new Error(`XRPL payment ${tx.hash || 'with unknown hash'} has no verifiable native delivered amount`);
          }

          const ledgerIndex = Number(entry.ledger_index || tx.ledger_index || 0);
          const transactionIndex = Number(entry.meta?.TransactionIndex ?? 0);
          const eventId = `xrpl:${tx.hash}:payment:${ledgerIndex}:${transactionIndex}:${destinationTag ?? 'untagged'}`;
          const amount = this._dropsToXrp(deliveredDrops);
          const payload = {
            user_id: watchEntry.user_id,
            network: 'xrpl',
            asset: 'XRP',
            tx_hash: tx.hash,
            event_identifier: eventId,
            block_height: ledgerIndex || null,
            block_hash: entry.ledger_hash || null,
            sender: tx.Account || null,
            destination: tx.Destination,
            amount,
            confirmations: Math.max(currentLedger - ledgerIndex + 1, 0),
            memo_tag: destinationTag,
            metadata: { asset_type: 'native', destination_tag: destinationTag },
          };
          await this.store.saveChainEvent('xrpl', ledgerIndex, eventId, {
            user_id: watchEntry.user_id,
            network: 'xrpl',
            asset: 'XRP',
            tx_hash: tx.hash,
            event_identifier: eventId,
            block_height: ledgerIndex || null,
            block_hash: entry.ledger_hash || null,
            memo_tag: destinationTag,
          });
          const delivered = await this._queueAndDeliver(eventId, payload);
          if (!delivered) throw new Error(`Laravel has not acknowledged deposit ${eventId}`);
        }

        marker = page.marker ?? null;
        if (!marker) break;
      }

      if (marker) {
        remainingMarkers[account] = { fromLedger: queryFromLedger, marker };
      }
    }

    if (Object.keys(remainingMarkers).length > 0) {
      await this.store.saveCursor('xrpl', {
        height: this.lastXrplLedger,
        hash: null,
        markers: remainingMarkers,
      });
      return;
    }

    const ledgerHash = await this.nonEvmChainService.getXrplLedgerHash(matureLedger);
    if (!ledgerHash) throw new Error(`Unable to verify XRPL ledger ${matureLedger} before advancing its cursor`);
    for (let height = this.lastXrplLedger + 1; height <= matureLedger; height += 1) {
      const hash = height === matureLedger
        ? ledgerHash
        : await this.nonEvmChainService.getXrplLedgerHash(height);
      if (!hash) throw new Error(`Unable to verify XRPL ledger ${height} before advancing its cursor`);
      await this.store.saveBlockHash('xrpl', height, hash);
    }
    await this.store.saveCursor('xrpl', { height: matureLedger, hash: ledgerHash, marker: null });
    this.lastXrplLedger = matureLedger;
  }

  async _pollNetwork(network) {
    const watched = this._getWatchedForNetwork(network);
    if (watched.length === 0) return;

    const currentBlock = await this.blockchain.getBlockNumber(network);
    let lastScanned = this.lastScannedBlocks.get(network) ?? currentBlock;
    const savedCursor = await this.store.getCursor(network);
    if (savedCursor) {
      await this._checkReorg(network, savedCursor);
      lastScanned = this.lastScannedBlocks.get(network);
    }

    const matureTip = currentBlock - this._requiredConfirmations(network);
    if (matureTip <= lastScanned) return;

    const fromBlock = lastScanned + 1;
    const toBlock = Math.min(matureTip, fromBlock + 25);
    await this._scanNativeTransfers(network, fromBlock, toBlock, watched, currentBlock);
    await this._scanTokenTransfers(network, fromBlock, toBlock, watched, currentBlock);

    const provider = this.blockchain.getEthersProvider(network);
    let block = null;
    for (let height = fromBlock; height <= toBlock; height += 1) {
      const verifiedBlock = await provider.getBlock(height);
      if (!verifiedBlock?.hash) {
        throw new Error(`Unable to verify ${network} block ${height} before advancing its cursor`);
      }
      await this.store.saveBlockHash(network, height, verifiedBlock.hash);
      if (height === toBlock) block = verifiedBlock;
    }
    const cursor = { height: toBlock, hash: block.hash };
    await this.store.saveCursor(network, cursor);
    this.lastScannedBlocks.set(network, toBlock);
  }

  async _checkReorg(network, cursor) {
    if (!cursor.hash || Number(cursor.height) <= 0) return;
    const getHash = async (height) => {
      if (network === 'xrpl') return this.nonEvmChainService.getXrplLedgerHash(height);
      return (await this.blockchain.getEthersProvider(network).getBlock(height))?.hash || null;
    };
    if (await getHash(Number(cursor.height)) === cursor.hash) return;

    const oldHash = cursor.hash;
    const floor = Math.max(0, Number(cursor.height) - config.depositMonitorReorgDepth);
    let rewindHeight = -1;
    let replacementHash = null;
    for (let height = Number(cursor.height) - 1; height >= floor; height -= 1) {
      const savedHash = await this.store.getBlockHash(network, height);
      if (savedHash && await getHash(height) === savedHash) {
        rewindHeight = height;
        replacementHash = savedHash;
        break;
      }
    }
    if (rewindHeight < 0) {
      throw new Error(`${network} reorganization exceeds the persisted recovery window`);
    }
    const affectedEvents = await this.store.getChainEvents(
      network,
      rewindHeight + 1,
      Number(cursor.height)
    );
    for (const event of affectedEvents) {
      const notified = await this.webhookNotifier.notifyDepositReorg(event);
      if (notified?.success !== true) {
        throw new Error(`Laravel has not acknowledged reorganization for ${event.event_identifier}`);
      }
    }
    const replacementCursor = { height: rewindHeight, hash: replacementHash };
    await this.store.saveCursor(network, replacementCursor);
    this.lastScannedBlocks.set(network, rewindHeight);
    if (network === 'xrpl') this.lastXrplLedger = rewindHeight;
    this.lastReorg = {
      network,
      previousHeight: Number(cursor.height),
      rewindHeight,
      detectedAt: new Date().toISOString(),
    };
    await this.store.saveLastReorg(this.lastReorg);
    logger.error('Deposit chain reorganization detected; scan cursor rewound', {
      ...this.lastReorg,
      previousBlockHash: oldHash,
      replacementBlockHash: await getHash(Number(cursor.height)),
    });
  }

  async _scanNativeTransfers(network, fromBlock, toBlock, watchedEntries, currentBlock) {
    const provider = this.blockchain.getEthersProvider(network);
    const watchedByAddress = new Map(
      watchedEntries.map((entry) => [String(entry.address).toLowerCase(), entry])
    );

    for (let blockNumber = fromBlock; blockNumber <= toBlock; blockNumber += 1) {
      const block = await provider.getBlock(blockNumber, true);
      const transactions = block?.prefetchedTransactions || block?.transactions || [];
      if (!block || !Array.isArray(transactions)) {
        throw new Error(`Unable to read ${network} block ${blockNumber}`);
      }

      for (const transaction of transactions) {
        const tx = typeof transaction === 'string'
          ? await provider.getTransaction(transaction)
          : transaction;
        if (!tx || !tx.to) continue;
        const recipient = String(tx.to).toLowerCase();
        const watchEntry = watchedByAddress.get(recipient);
        if (!watchEntry || String(watchEntry.currency).toUpperCase() !== this._nativeCurrencyForNetwork(network)) continue;
        if ((tx.value ?? 0n) <= 0n) continue;

        const eventId = `${network}:${tx.hash}:native-output:${recipient}`;
        const payload = {
          user_id: watchEntry.user_id,
          network,
          asset: this._nativeCurrencyForNetwork(network),
          tx_hash: tx.hash,
          event_identifier: eventId,
          block_height: blockNumber,
          block_hash: block.hash,
          sender: tx.from || null,
          destination: tx.to,
          amount: ethers.formatEther(tx.value),
          confirmations: Math.max(currentBlock - blockNumber + 1, 0),
          metadata: { asset_type: 'native' },
        };
        await this.store.saveChainEvent(network, blockNumber, eventId, {
          user_id: watchEntry.user_id,
          network,
          asset: payload.asset,
          tx_hash: tx.hash,
          event_identifier: eventId,
          block_height: blockNumber,
          block_hash: block.hash,
        });
        const delivered = await this._queueAndDeliver(eventId, payload);
        if (!delivered) throw new Error(`Laravel has not acknowledged deposit ${eventId}`);
      }
    }
  }

  async _scanTokenTransfers(network, fromBlock, toBlock, watchedEntries, currentBlock) {
    const tokenEntries = config.getTokensForNetwork(network)
      .filter(([, tokenConfig]) => Boolean(tokenConfig.address));
    if (tokenEntries.length === 0) return;

    const provider = this.blockchain.getEthersProvider(network);
    const watchedByAddress = new Map(
      watchedEntries.map((entry) => [String(entry.address).toLowerCase(), entry])
    );
    const logs = await provider.getLogs({
      fromBlock,
      toBlock,
      address: tokenEntries.map(([, tokenConfig]) => tokenConfig.address),
      topics: [TRANSFER_EVENT_TOPIC],
    });
    const iface = new ethers.Interface([
      'event Transfer(address indexed from, address indexed to, uint256 value)',
    ]);

    for (const log of logs) {
      const parsed = iface.parseLog({ topics: log.topics, data: log.data });
      if (!parsed) continue;
      const watchEntry = watchedByAddress.get(String(parsed.args.to).toLowerCase());
      const tokenEntry = tokenEntries.find(([, tokenConfig]) => (
        String(tokenConfig.address).toLowerCase() === String(log.address).toLowerCase()
      ));
      if (!watchEntry || !tokenEntry || String(watchEntry.currency).toUpperCase() !== tokenEntry[0].toUpperCase()) continue;

      const [asset, tokenConfig] = tokenEntry;
      const eventId = `${network}:${log.transactionHash}:token-log:${log.index}`;
      const payload = {
        user_id: watchEntry.user_id,
        network,
        asset,
        tx_hash: log.transactionHash,
        event_identifier: eventId,
        block_height: log.blockNumber,
        block_hash: log.blockHash || null,
        sender: parsed.args.from,
        destination: parsed.args.to,
        amount: ethers.formatUnits(parsed.args.value, tokenConfig.decimals),
        confirmations: Math.max(currentBlock - log.blockNumber + 1, 0),
        metadata: { asset_type: 'token', token_contract: log.address },
      };
      await this.store.saveChainEvent(network, log.blockNumber, eventId, {
        user_id: watchEntry.user_id,
        network,
        asset,
        tx_hash: log.transactionHash,
        event_identifier: eventId,
        block_height: log.blockNumber,
        block_hash: log.blockHash || null,
      });
      const delivered = await this._queueAndDeliver(eventId, payload);
      if (!delivered) throw new Error(`Laravel has not acknowledged deposit ${eventId}`);
    }
  }

  async _queueAndDeliver(eventId, payload) {
    const key = crypto.createHash('sha256').update(eventId).digest('hex');
    const queued = await this.store.queueEvent(key, payload);
    if (!queued) return true;

    const pending = (await this.store.getPendingEvents()).find((event) => event.id === key);
    if (!pending) return this.store.isAcknowledged(key);
    const delivered = await this._deliverPendingEvent(pending);
    if (!delivered) return false;
    return this.store.isAcknowledged(key);
  }

  async _retryPendingEvents() {
    const events = await this.store.getPendingEvents();
    let allAcknowledged = events.length < 100;
    for (const event of events) {
      if (event.nextAttemptAt > Date.now()) {
        allAcknowledged = false;
        continue;
      }
      if (!await this._deliverPendingEvent(event)) {
        allAcknowledged = false;
      }
    }
    return allAcknowledged;
  }

  async _deliverPendingEvent(event) {
    if (event.nextAttemptAt > Date.now()) return false;
    const result = await this.webhookNotifier.notifyDeposit(event.payload);
    if (result?.success === true) {
      await this.store.acknowledgeEvent(event.id);
      return true;
    }

    const attempts = Number(event.attempts || 0) + 1;
    const exponent = Math.min(attempts, Math.max(1, config.depositMonitorRetryMaxExponent));
    const delay = Math.min(
      config.depositMonitorRetryBaseMs * (2 ** exponent),
      config.depositMonitorRetryMaxMs
    );
    await this.store.updatePendingEvent(event.id, {
      payload: event.payload,
      attempts,
      nextAttemptAt: Date.now() + delay,
      lastError: result?.error || (result?.pending ? 'Laravel deposit remains pending' : 'Laravel did not acknowledge deposit'),
    });
    logger.warn('Deposit delivery will be retried', {
      eventIdentifier: event.payload.event_identifier,
      attempts,
      retryInMs: delay,
    });
    return false;
  }

  _getWatchedForNetwork(network) {
    return Array.from(this.watchedAddresses.values())
      .filter((entry) => entry.network === String(network).toLowerCase());
  }

  _watchKey(network, address, destinationTag = null) {
    return [
      String(network).toLowerCase(),
      String(address).toLowerCase(),
      destinationTag === null || destinationTag === undefined ? '' : String(destinationTag),
    ].join(':');
  }

  _normalizeNetwork(network) {
    const normalized = String(network || 'base').toLowerCase();
    return normalized === 'xrp' ? 'xrpl' : normalized;
  }

  _tagsMatch(left, right) {
    if (left === null || left === undefined || right === null || right === undefined) {
      return (left === null || left === undefined) && (right === null || right === undefined);
    }
    return String(left) === String(right);
  }

  _dropsToXrp(drops) {
    if (typeof drops !== 'string' || !/^\d+$/.test(drops)) {
      throw new Error('XRPL delivered amount must be an integer number of drops');
    }
    const value = BigInt(drops);
    if (value <= 0n) {
      throw new Error('XRPL delivered amount must be greater than zero');
    }

    const whole = value / 1_000_000n;
    const fractional = String(value % 1_000_000n).padStart(6, '0');
    return `${whole}.${fractional}`;
  }

  _nativeCurrencyForNetwork(network) {
    switch (String(network).toLowerCase()) {
      case 'ethereum':
      case 'base':
      case 'arbitrum':
        return 'ETH';
      case 'bsc':
        return 'BNB';
      case 'polygon':
        return 'MATIC';
      default:
        throw new Error(`Unknown native currency for network: ${network}`);
    }
  }

  _requiredConfirmations(network) {
    const networkConfig = config.getNetworkConfig(network);
    return Math.max(
      Number(networkConfig?.minConfirmations) || 1,
      Number(networkConfig?.finalityConfirmations) || 1
    );
  }

  async networkReadiness(network) {
    const normalized = this._normalizeNetwork(network);
    if (!config.depositMonitorEnabled || !this._polling) {
      return { ready: false, network: normalized, reason: 'deposit_monitor_not_running' };
    }
    if (this.lastError) {
      return { ready: false, network: normalized, reason: 'deposit_monitor_error' };
    }
    if (this._getWatchedForNetwork(normalized).length === 0) {
      return { ready: false, network: normalized, reason: 'no_watched_addresses' };
    }

    try {
      const cursor = await this.store.getCursor(normalized);
      if (!cursor) {
        return { ready: false, network: normalized, reason: 'scan_checkpoint_missing' };
      }
      return this._probeNetwork(normalized);
    } catch (error) {
      logger.warn('Deposit monitor network readiness check failed', {
        network: normalized,
        error: error.message,
      });
      return { ready: false, network: normalized, reason: 'network_provider_unavailable' };
    }
  }

  async _probeNetwork(network) {
    if (config.evmNetworks.includes(network)) {
      const provider = this.blockchain.getEthersProvider(network);
      const [height, providerNetwork] = await Promise.all([
        this.blockchain.getBlockNumber(network),
        provider.getNetwork(),
      ]);
      if (Number(providerNetwork.chainId) !== Number(config.getNetworkConfig(network).chainId)) {
        return { ready: false, network, reason: 'rpc_chain_id_mismatch' };
      }
      return { ready: Number(height) > 0, network, height: Number(height) };
    }
    if (network === 'xrpl') {
      const height = await this.nonEvmChainService.getCurrentXrplLedger();
      const hash = Number(height) > 0
        ? await this.nonEvmChainService.getXrplLedgerHash(Number(height))
        : null;
      return { ready: Number(height) > 0 && Boolean(hash), network, height: Number(height) };
    }
    return { ready: false, network, reason: 'network_monitor_not_implemented' };
  }

  async _ensureNetworkCheckpoint(network) {
    const cursor = await this.store.getCursor(network);
    if (cursor) {
      if (network === 'xrpl') {
        this.lastXrplLedger = Number(cursor.height);
      } else {
        this.lastScannedBlocks.set(network, Number(cursor.height));
      }
      return;
    }

    if (network === 'xrpl') {
      const currentLedger = await this.nonEvmChainService.getCurrentXrplLedger();
      const height = Math.max(Number(currentLedger) - this._requiredConfirmations(network), 0);
      const hash = height > 0 ? await this.nonEvmChainService.getXrplLedgerHash(height) : null;
      if (height > 0 && !hash) {
        throw new Error(`Unable to verify XRPL ledger ${height} before registering a deposit address`);
      }
      await this.store.saveCursor(network, { height, hash });
      if (hash) await this.store.saveBlockHash(network, height, hash);
      this.lastXrplLedger = height;
      return;
    }

    const currentBlock = await this.blockchain.getBlockNumber(network);
    const height = Math.max(Number(currentBlock) - this._requiredConfirmations(network), 0);
    const block = height > 0 ? await this.blockchain.getEthersProvider(network).getBlock(height) : null;
    if (height > 0 && !block?.hash) {
      throw new Error(`Unable to verify ${network} block ${height} before registering a deposit address`);
    }
    const initialCursor = { height, hash: block?.hash || null };
    await this.store.saveCursor(network, initialCursor);
    if (block?.hash) await this.store.saveBlockHash(network, height, block.hash);
    this.lastScannedBlocks.set(network, height);
  }

  getStatus() {
    return {
      enabled: config.depositMonitorEnabled,
      running: this._polling,
      ready: config.depositMonitorEnabled && this._polling && !this.lastError && this.watchedAddresses.size > 0,
      lastError: this.lastError,
      lastScannedBlocks: Object.fromEntries(this.lastScannedBlocks),
      watchedAddresses: this.watchedAddresses.size,
      lastXrplLedger: this.lastXrplLedger,
      lastReorg: this.lastReorg,
      pollInterval: config.blockPollInterval,
    };
  }
}

const monitor = new DepositMonitor();
monitor.DepositMonitor = DepositMonitor;
module.exports = monitor;
