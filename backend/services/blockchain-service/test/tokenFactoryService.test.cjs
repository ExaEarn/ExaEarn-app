const test = require('node:test');
const assert = require('node:assert/strict');
const { Keypair } = require('@solana/web3.js');
const { buildTokenFactoryPreview } = require('../src/launchpad/tokenFactoryService');

test('builds an unsigned SPL mint preview without submitting', () => {
  const payer = Keypair.generate();
  const mint = Keypair.generate();
  const destination = Keypair.generate();
  const recentBlockhash = Keypair.generate();
  const result = buildTokenFactoryPreview({
    payer: payer.publicKey.toBase58(),
    mint: mint.publicKey.toBase58(),
    destination: destination.publicKey.toBase58(),
    supply: '1000000000',
    decimals: 9,
    mintAuthority: payer.publicKey.toBase58(),
    freezeAuthority: null,
    metadataUri: null,
    mintRentLamports: '1461600',
    recentBlockhash: recentBlockhash.publicKey.toBase58(),
  });

  assert.equal(result.token_standard, 'SPL');
  assert.equal(result.instructions, 3);
  assert.equal(result.submitted, false);
  assert.equal(result.signed, false);
  assert.equal(result.transaction_signature, null);
  assert.equal(typeof result.unsigned_transaction, 'string');
  assert.notEqual(result.unsigned_transaction, '');
});

test('rejects invalid authorities and supply', () => {
  assert.throws(() => buildTokenFactoryPreview({
    payer: 'not-a-public-key',
    mint: Keypair.generate().publicKey.toBase58(),
    destination: Keypair.generate().publicKey.toBase58(),
    supply: '1000',
    decimals: 9,
    mintAuthority: Keypair.generate().publicKey.toBase58(),
    mintRentLamports: '1461600',
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
  }), /Payer/);

  assert.throws(() => buildTokenFactoryPreview({
    payer: Keypair.generate().publicKey.toBase58(),
    mint: Keypair.generate().publicKey.toBase58(),
    destination: Keypair.generate().publicKey.toBase58(),
    supply: '-1',
    decimals: 9,
    mintAuthority: Keypair.generate().publicKey.toBase58(),
    mintRentLamports: '1461600',
    recentBlockhash: Keypair.generate().publicKey.toBase58(),
  }), /supply/);
});
