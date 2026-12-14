const {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} = require('@solana/spl-token');
const {
  PublicKey,
  Transaction,
} = require('@solana/web3.js');

const MAX_SUPPLY = 2n ** 64n - 1n;

function parseSupply(value) {
  const normalized = String(value || '').trim();
  if (!/^\d+$/.test(normalized)) throw new Error('Token supply must be an integer base-unit value.');
  const supply = BigInt(normalized);
  if (supply <= 0n || supply > MAX_SUPPLY) throw new Error('Token supply is outside the SPL supported range.');
  return supply;
}

function parsePublicKey(value, label) {
  try {
    return new PublicKey(value);
  } catch {
    throw new Error(`${label} must be a valid Solana public key.`);
  }
}

function validateAuthority(authority, label) {
  if (authority === null || authority === undefined || authority === '') return null;
  if (authority === 'REVOKED') return null;
  return parsePublicKey(authority, label);
}

function buildTokenFactoryPreview({
  payer,
  mint,
  destination,
  supply,
  decimals,
  mintAuthority,
  freezeAuthority,
  metadataUri,
  mintRentLamports,
  recentBlockhash,
}) {
  const payerKey = parsePublicKey(payer, 'Payer');
  const mintKey = parsePublicKey(mint, 'Mint');
  const destinationKey = parsePublicKey(destination, 'Destination');
  const mintAuthorityKey = validateAuthority(mintAuthority, 'Mint authority');
  const freezeAuthorityKey = validateAuthority(freezeAuthority, 'Freeze authority');
  const recentBlockhashKey = parsePublicKey(recentBlockhash, 'Recent blockhash');
  const decimalCount = Number(decimals);
  if (!Number.isInteger(decimalCount) || decimalCount < 0 || decimalCount > 9) {
    throw new Error('SPL token decimals must be between 0 and 9.');
  }
  if (!mintAuthorityKey) {
    throw new Error('A mint authority is required for the preview.');
  }
  const supplyUnits = parseSupply(supply);
  if (metadataUri && (typeof metadataUri !== 'string' || metadataUri.length > 200)) {
    throw new Error('Metadata URI must be a string of at most 200 characters.');
  }
  if (!/^\d+$/.test(String(mintRentLamports || '')) || BigInt(mintRentLamports) <= 0n) {
    throw new Error('Mint rent lamports are required for the unsigned preview.');
  }

  const associatedToken = getAssociatedTokenAddressSync(mintKey, destinationKey);
  const transaction = new Transaction();
  transaction.feePayer = payerKey;
  transaction.recentBlockhash = recentBlockhashKey.toBase58();
  transaction.add(
    createInitializeMint2Instruction(
      mintKey,
      decimalCount,
      mintAuthorityKey,
      freezeAuthorityKey,
      TOKEN_PROGRAM_ID,
    ),
    createAssociatedTokenAccountInstruction(
      payerKey,
      associatedToken,
      destinationKey,
      mintKey,
      TOKEN_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID,
    ),
    createMintToInstruction(
      mintKey,
      associatedToken,
      mintAuthorityKey,
      supplyUnits,
      [],
      TOKEN_PROGRAM_ID,
    ),
  );

  return {
    environment: 'UNSIGNED_PREVIEW',
    network: 'SOLANA',
    token_standard: 'SPL',
    mint_address: mintKey.toBase58(),
    associated_token_address: associatedToken.toBase58(),
    instructions: transaction.instructions.length,
    unsigned_transaction: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64'),
    metadata_uri: metadataUri || null,
    submitted: false,
    signed: false,
    transaction_signature: null,
  };
}

module.exports = {
  buildTokenFactoryPreview,
  parseSupply,
};
