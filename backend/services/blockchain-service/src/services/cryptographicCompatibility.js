const { ethers } = require('ethers');
const optionalModule = require('../utils/optionalModule');

function normalizeEcdsaSignature(signature) {
  const sig = ethers.Signature.from(signature);
  return {
    r: sig.r,
    s: sig.s,
    v: sig.v,
    yParity: sig.yParity,
    normalized: ethers.Signature.from({ r: sig.r, s: sig.s, yParity: sig.yParity }).serialized,
  };
}

function normalizeRecoveryId(recoveryId) {
  if (recoveryId === 0 || recoveryId === 27) return 0;
  if (recoveryId === 1 || recoveryId === 28) return 1;
  throw new Error('Invalid ECDSA recovery identifier');
}

function recoverEcdsaAddress(payloadHash, signature) {
  if (!ethers.isHexString(payloadHash, 32)) throw new Error('ECDSA payload hash must be exactly 32 bytes');
  return ethers.recoverAddress(payloadHash, normalizeEcdsaSignature(signature).normalized);
}

function verifyEcdsaAddress(payloadHash, signature, expectedAddress) {
  const recovered = recoverEcdsaAddress(payloadHash, signature);
  if (!ethers.isAddress(expectedAddress)) throw new Error('Invalid expected custody address');
  if (recovered.toLowerCase() !== expectedAddress.toLowerCase()) throw new Error('ECDSA signer/address mismatch');
  return { valid: true, recoveredAddress: recovered };
}

function evmAddressFromPublicKey(publicKeyHex) {
  if (!ethers.isHexString(publicKeyHex)) throw new Error('Invalid secp256k1 public key');
  let key = publicKeyHex;
  if (ethers.dataLength(key) === 64) key = `0x04${key.slice(2)}`;
  const publicKey = ethers.SigningKey.computePublicKey(key, false);
  return ethers.computeAddress(publicKey);
}

function solanaAddressFromPublicKey(publicKeyHex) {
  const solana = optionalModule('@solana/web3.js', 'pnpm add @solana/web3.js');
  const bytes = ethers.getBytes(requireHex32(publicKeyHex));
  if (bytes.length !== 32) throw new Error('Solana Ed25519 public key must be 32 bytes');
  return new solana.PublicKey(bytes).toBase58();
}

function requireHex32(value) {
  if (!ethers.isHexString(value, 32)) throw new Error('Expected exactly 32 bytes of hexadecimal data');
  return value;
}

function verifyEd25519Payload(payloadHex, signatureHex, publicKeyHex) {
  const nacl = optionalModule('tweetnacl', 'pnpm add tweetnacl');
  if (!ethers.isHexString(payloadHex)) throw new Error('Invalid Ed25519 payload');
  if (!ethers.isHexString(signatureHex, 64)) throw new Error('Ed25519 signature must be 64 bytes');
  const payload = ethers.getBytes(payloadHex);
  const signature = ethers.getBytes(signatureHex);
  const publicKey = ethers.getBytes(requireHex32(publicKeyHex));
  if (signature.length !== 64) throw new Error('Ed25519 signature must be 64 bytes');
  return nacl.sign.detached.verify(payload, signature, publicKey);
}

module.exports = {
  normalizeEcdsaSignature,
  normalizeRecoveryId,
  recoverEcdsaAddress,
  verifyEcdsaAddress,
  evmAddressFromPublicKey,
  solanaAddressFromPublicKey,
  verifyEd25519Payload,
};
