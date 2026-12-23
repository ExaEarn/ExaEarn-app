/**
 * Webhook Notifier
 *
 * Sends webhook notifications to the Laravel backend when blockchain
 * events are detected (deposits confirmed, withdrawals broadcast, etc.).
 *
 * Workflow: Blockchain â†’ Node.js event listener â†’ Webhook to Laravel â†’ Laravel updates wallet balance
 */

const axios = require('axios');
const config = require('../config');
const logger = require('../utils/logger');

class WebhookNotifier {
  constructor() {
    this._client = axios.create({
      baseURL: config.laravelApiUrl,
      timeout: 15000,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-Webhook-Secret': config.webhookSecret,
      },
    });
  }

  /**
   * Notify Laravel that a deposit has been confirmed on-chain.
   *
   * @param {Object} params
   * @param {number} params.user_id
   * @param {string} params.currency
   * @param {string} params.amount
   * @param {string} params.tx_hash
   * @param {string} params.network
   * @param {number} params.confirmations
   * @param {number|null} params.block_number
   * @param {string|null} params.reference
   * @param {Object|null} params.metadata
   */
  async notifyDeposit(params) {
    try {
      const response = await this._client.post('/webhooks/custody/deposits', {
        network: params.network,
        asset: params.asset.toUpperCase(),
        tx_hash: params.tx_hash,
        event_identifier: params.event_identifier,
        block_height: params.block_height ?? null,
        block_hash: params.block_hash ?? null,
        sender: params.sender ?? null,
        destination: params.destination,
        amount: params.amount.toString(),
        confirmations: params.confirmations,
        memo_tag: params.memo_tag ?? null,
        metadata: params.metadata || {},
      });

      const duplicate = response.status === 200 && response.data?.status === 'duplicate';
      const acknowledged = response.status === 200 && [
        'duplicate',
        'dust',
        'unsupported_asset_detected',
        'reorged',
        'not_found',
      ].includes(response.data?.status);
      if (response.status !== 201 && !acknowledged) {
        return { success: false, pending: response.status === 202, data: response.data };
      }

      logger.info('Deposit webhook sent successfully', {
        tx_hash: params.tx_hash,
        amount: params.amount,
        asset: params.asset,
        laravelStatus: response.data?.status,
      });

      return { success: true, duplicate, data: response.data };
    } catch (error) {
      const status = error.response?.status;
      const body = error.response?.data;

      if (status === 202) {
        logger.info('Deposit pending more confirmations', {
          tx_hash: params.tx_hash,
          confirmations: body?.confirmations,
          required: body?.required,
        });
        return { success: false, pending: true, data: body };
      }

      logger.error('Deposit webhook failed', {
        tx_hash: params.tx_hash,
        status,
        error: error.message,
        response: body,
      });

      return { success: false, error: error.message };
    }
  }

  async notifyDepositReorg(params) {
    try {
      const response = await this._client.post('/webhooks/custody/deposits/reorg', {
        network: params.network,
        tx_hash: params.tx_hash,
        event_identifier: params.event_identifier,
        block_height: params.block_height,
        block_hash: params.block_hash,
      });
      return { success: response.status >= 200 && response.status < 300, data: response.data };
    } catch (error) {
      logger.error('Deposit reorganization webhook failed', {
        tx_hash: params.tx_hash,
        network: params.network,
        status: error.response?.status,
        error: error.message,
      });
      return { success: false, error: error.message };
    }
  }

  /**
   * Notify Laravel that a withdrawal has been broadcast and confirmed/failed.
   *
   * @param {Object} params
   * @param {string} params.transaction_id - Laravel transaction UUID
   * @param {string|null} params.tx_hash - On-chain transaction hash
   * @param {string} params.status - 'completed' or 'failed'
   * @param {string|null} params.failure_reason
   * @param {Object|null} params.metadata
   */
  async notifyWithdrawalConfirmation(params) {
    try {
      const response = await this._client.post('/webhooks/withdrawals/confirm', {
        transaction_id: params.transaction_id,
        tx_hash: params.tx_hash || null,
        status: params.status,
        failure_reason: params.failure_reason || null,
        metadata: params.metadata || {},
      });

      logger.info('Withdrawal confirmation webhook sent', {
        transaction_id: params.transaction_id,
        status: params.status,
        tx_hash: params.tx_hash,
      });

      return { success: true, data: response.data };
    } catch (error) {
      logger.error('Withdrawal confirmation webhook failed', {
        transaction_id: params.transaction_id,
        status: error.response?.status,
        error: error.message,
      });

      return { success: false, error: error.message };
    }
  }

  async notifyNftEvent(params) {
    try {
      const response = await this._client.post('/webhooks/nft/events', {
        event: params.event,
        token_id: params.token_id,
        tx_hash: params.tx_hash,
        contract_address: params.contract_address || null,
        buyer_wallet: params.buyer_wallet || null,
        seller_wallet: params.seller_wallet || null,
        owner_wallet: params.owner_wallet || null,
        tier: params.tier || null,
        level: params.level || null,
        sale_price_exa: params.sale_price_exa || null,
        payload: params.payload || {},
      });

      logger.info('NFT event webhook sent', { event: params.event, token_id: params.token_id, tx_hash: params.tx_hash });
      return { success: true, data: response.data };
    } catch (error) {
      logger.error('NFT event webhook failed', { event: params.event, token_id: params.token_id, error: error.message, status: error.response?.status });
      return { success: false, error: error.message };
    }
  }

  async fetchDepositAddresses() {
    const response = await this._client.get('/webhooks/custody/deposit-addresses', {
      headers: { 'X-Webhook-Secret': config.webhookSecret },
    });
    if (!Array.isArray(response.data?.data)) {
      throw new Error('Laravel deposit-address response did not contain a data array');
    }
    return response.data.data;
  }

  /**
   * Health check for the Laravel API.
   */
  async checkLaravelHealth() {
    try {
      const response = await this._client.get('/health');
      return response.data;
    } catch (error) {
      logger.warn('Laravel health check failed', { error: error.message });
      return { status: 'unreachable', error: error.message };
    }
  }
}

module.exports = new WebhookNotifier();
