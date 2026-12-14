const { ethers } = require('ethers');
const config = require('../config');
const optionalModule = require('../utils/optionalModule');

const chainSupport = Object.freeze({
  ethereum: { family: 'evm', status: 'construction-verification-ready' },
  bsc: { family: 'evm', status: 'construction-verification-ready' },
  base: { family: 'evm', status: 'construction-verification-ready' },
  polygon: { family: 'evm', status: 'construction-verification-ready' },
  arbitrum: { family: 'evm', status: 'construction-verification-ready' },
  bitcoin: { family: 'utxo', status: 'external-signer-required' },
  solana: { family: 'solana', status: 'external-signer-required' },
  tron: { family: 'tron', status: 'external-signer-required' },
  xrpl: { family: 'xrpl', status: 'external-signer-required' },
  ton: { family: 'ton', status: 'external-signer-required' },
});

function normalizeNetwork(network) {
  return String(network || '').toLowerCase() === 'bnb' ? 'bsc' : String(network || '').toLowerCase();
}

function requireText(value, name) {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${name} is required`);
  return value.trim();
}

function constructEvmUnsigned({ network, from, to, amount, asset = 'native', tokenContract, nonce, gasLimit, maxFeePerGas, maxPriorityFeePerGas, chainId }) {
  const normalized = normalizeNetwork(network);
  const supported = chainSupport[normalized];
  if (!supported || supported.family !== 'evm') throw new Error(`Unsupported EVM network: ${network}`);
  if (!ethers.isAddress(from) || !ethers.isAddress(to)) throw new Error('Invalid EVM source or destination address');

  const configuredChainId = Number(config.getNetworkConfig(normalized).chainId);
  if (Number(chainId) !== configuredChainId) throw new Error('EVM chain ID mismatch');
  if (!Number.isSafeInteger(Number(nonce)) || Number(nonce) < 0) throw new Error('Invalid EVM nonce');

  const unsigned = {
    type: 2,
    chainId: configuredChainId,
    nonce: Number(nonce),
    gasLimit: gasLimit ? BigInt(gasLimit) : undefined,
    maxFeePerGas: maxFeePerGas ? BigInt(maxFeePerGas) : undefined,
    maxPriorityFeePerGas: maxPriorityFeePerGas ? BigInt(maxPriorityFeePerGas) : undefined,
  };

  if (asset === 'native') {
    unsigned.to = to;
    unsigned.value = ethers.parseEther(requireText(amount, 'amount'));
  } else {
    if (!ethers.isAddress(requireText(tokenContract, 'tokenContract'))) throw new Error('Invalid ERC-20/BEP-20 contract');
    unsigned.to = tokenContract;
    unsigned.value = 0n;
    const erc20 = new ethers.Interface(['function transfer(address to, uint256 amount)']);
    unsigned.data = erc20.encodeFunctionData('transfer', [to, BigInt(amount)]);
  }

  const tx = ethers.Transaction.from({ ...unsigned, gasLimit: unsigned.gasLimit, maxFeePerGas: unsigned.maxFeePerGas, maxPriorityFeePerGas: unsigned.maxPriorityFeePerGas });
  return {
    network: normalized,
    chainId: configuredChainId,
    from,
    unsigned,
    serialized: ethers.hexlify(tx.unsignedSerialized),
    signingPayload: ethers.getBytes(tx.unsignedHash),
  };
}

function decodeEvmUnsigned(serialized, expectedChainId) {
  const tx = ethers.Transaction.from(requireText(serialized, 'serialized'));
  if (tx.signature && tx.signature.hash) throw new Error('Serialized input must be unsigned');
  if (expectedChainId && Number(tx.chainId) !== Number(expectedChainId)) throw new Error('Decoded EVM chain ID mismatch');
  return {
    chainId: Number(tx.chainId),
    from: tx.from || null,
    to: tx.to,
    value: tx.value.toString(),
    nonce: tx.nonce,
    data: tx.data,
    gasLimit: tx.gasLimit?.toString(),
    maxFeePerGas: tx.maxFeePerGas?.toString(),
    maxPriorityFeePerGas: tx.maxPriorityFeePerGas?.toString(),
    unsignedHash: tx.unsignedHash,
    signingPayload: ethers.hexlify(tx.unsignedHash),
  };
}

function verifyEvmSignature(serialized, signatureHex, expectedAddress) {
  const tx = ethers.Transaction.from(requireText(serialized, 'serialized'));
  if (!ethers.isHexString(requireText(signatureHex, 'signature'))) throw new Error('Invalid signature encoding');
  const sig = ethers.Signature.from(signatureHex);
  const recovered = ethers.recoverAddress(tx.unsignedHash, sig);
  if (!ethers.isAddress(expectedAddress) || recovered.toLowerCase() !== expectedAddress.toLowerCase()) {
    throw new Error('Recovered signer does not match expected custody address');
  }
  return {
    valid: true,
    recoveredAddress: recovered,
    signatureHash: ethers.keccak256(signatureHex),
  };
}

function assembleEvmSignedTransaction(serialized, signatureHex) {
  const tx = ethers.Transaction.from(requireText(serialized, 'serialized'));
  if (!ethers.isHexString(requireText(signatureHex, 'signature'))) throw new Error('Invalid signature encoding');
  const sig = ethers.Signature.from(signatureHex);
  const signed = tx.clone();
  signed.signature = sig;
  return { serialized: signed.serialized, hash: signed.hash };
}

function constructSolanaNative({ to, amountLamports, recentBlockhash, feePayer }) {
  const solana = optionalModule('@solana/web3.js', 'pnpm add @solana/web3.js');
  const recent = requireText(recentBlockhash, 'recentBlockhash');
  const payer = new solana.PublicKey(requireText(feePayer, 'feePayer'));
  const destination = new solana.PublicKey(requireText(to, 'to'));
  const transaction = new solana.Transaction({
    feePayer: payer,
    recentBlockhash: recent,
  }).add(solana.SystemProgram.transfer({
    fromPubkey: payer,
    toPubkey: destination,
    lamports: BigInt(amountLamports),
  }));
  return {
    network: 'solana',
    serialized: transaction.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('hex'),
    signingPayload: transaction.serializeMessage().toString('hex'),
  };
}

function verifySolanaAddress(address) {
  const solana = optionalModule('@solana/web3.js', 'pnpm add @solana/web3.js');
  try {
    return new solana.PublicKey(address).toBase58() === address;
  } catch {
    return false;
  }
}

function capabilities() {
  return Object.fromEntries(Object.entries(chainSupport).map(([network, value]) => [network, { ...value }]));
}

module.exports = {
  chainSupport,
  capabilities,
  normalizeNetwork,
  constructEvmUnsigned,
  decodeEvmUnsigned,
  verifyEvmSignature,
  assembleEvmSignedTransaction,
  constructSolanaNative,
  verifySolanaAddress,
};
