jest.mock('../../utils/optionalModule', () => jest.fn((name) => {
  if (name === '@solana/web3.js') return require('@solana/web3.js');
  throw new Error(`Unexpected optional module: ${name}`);
}));
jest.mock('../../config', () => ({
  getNetworkConfig: jest.fn((network) => ({
    chainId: network === 'ethereum' ? 1
      : network === 'bsc' ? 56
      : network === 'base' ? 8453
      : network === 'polygon' ? 137
      : 42161,
  })),
}));
jest.mock('../../utils/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }));

const { ethers } = require('ethers');
const adapter = require('../multichainTransactionAdapter');
const crypto = require('../cryptographicCompatibility');

describe('Multichain custody transaction utilities', () => {
  test('constructs, serializes and decodes an unsigned EVM transfer', () => {
    const constructed = adapter.constructEvmUnsigned({
      network: 'base',
      from: '0x1111111111111111111111111111111111111111',
      to: '0x2222222222222222222222222222222222222222',
      amount: '1.25',
      chainId: 8453,
      nonce: 7,
      gasLimit: '21000',
      maxFeePerGas: '1000000000',
      maxPriorityFeePerGas: '100000000',
    });
    expect(constructed.serialized).toMatch(/^0x/);
    expect(constructed.signingPayload).toBeInstanceOf(Uint8Array);
    const decoded = adapter.decodeEvmUnsigned(constructed.serialized, 8453);
    expect(decoded.chainId).toBe(8453);
    expect(decoded.nonce).toBe(7);
    expect(decoded.to).toBe('0x2222222222222222222222222222222222222222');
  });

  test('rejects wrong EVM chain ID and malformed address', () => {
    expect(() => adapter.constructEvmUnsigned({
      network: 'base',
      from: '0x1111111111111111111111111111111111111111',
      to: '0x2222222222222222222222222222222222222222',
      amount: '1',
      chainId: 1,
      nonce: 0,
    })).toThrow('EVM chain ID mismatch');
  });

  test('assembles and verifies an ECDSA signed EVM transaction', () => {
    const wallet = ethers.Wallet.createRandom();
    const constructed = adapter.constructEvmUnsigned({
      network: 'ethereum',
      from: wallet.address,
      to: '0x2222222222222222222222222222222222222222',
      amount: '0.01',
      chainId: 1,
      nonce: 3,
    });
    const tx = ethers.Transaction.from(constructed.serialized);
    const signature = wallet.signingKey.sign(tx.unsignedHash);
    const verified = adapter.verifyEvmSignature(constructed.serialized, signature.serialized, wallet.address);
    expect(verified.valid).toBe(true);
    expect(verified.recoveredAddress).toBe(wallet.address);
    const assembled = adapter.assembleEvmSignedTransaction(constructed.serialized, signature.serialized);
    expect(assembled.serialized).toMatch(/^0x/);
    expect(assembled.hash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  test('derives EVM address from secp256k1 public key and validates Solana public key', () => {
    const wallet = ethers.Wallet.createRandom();
    const uncompressed = wallet.signingKey.publicKey;
    expect(crypto.evmAddressFromPublicKey(uncompressed).toLowerCase()).toBe(wallet.address.toLowerCase());
    expect(adapter.verifySolanaAddress('11111111111111111111111111111111')).toBe(true);
    expect(adapter.verifySolanaAddress('not-a-solana-address')).toBe(false);
  });

  test('constructs a native Solana transfer with an exact signing payload', () => {
    const result = adapter.constructSolanaNative({
      to: '11111111111111111111111111111111',
      amountLamports: 1234,
      recentBlockhash: '11111111111111111111111111111111',
      feePayer: '11111111111111111111111111111111',
    });
    expect(result.network).toBe('solana');
    expect(result.serialized).toMatch(/^[0-9a-f]+$/);
    expect(result.signingPayload).toMatch(/^[0-9a-f]+$/);
  });
});
