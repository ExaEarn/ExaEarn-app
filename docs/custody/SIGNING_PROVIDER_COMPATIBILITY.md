# Custody Signing Compatibility

## Status and boundary

Custody signing is disabled. The Laravel application contains no wallet signing keys and the Node.js service no longer reads wallet private keys or seed phrases from environment variables. `RemoteSigningProvider` is a transport adapter only; it requires mutually authenticated HTTPS, a signed request body, replay-resistant nonces, a healthy signer, and an explicitly verified network capability. The isolated custody-signer service still reports signing disabled and has no installed chain transaction decoder/signing adapter. No HSM has been provisioned and no keys have been generated, imported, or moved.

The capability entries in `config/custody.php` describe required EVM properties but are marked `verified: false`. A network remains unsupported until independent chain-specific tests are completed and both the local capability policy and signer attestation agree. AWS KMS remains an optional future adapter; its key map is not evidence that a network or algorithm is supported.

## Network compatibility matrix

| Network(s) | Transaction/signing algorithm and curve | Digest/hash | Derivation path | Required signature/transaction encoding | AWS KMS status | Current production status |
|---|---|---|---|---|---|---|
| Ethereum, Base, BSC, Polygon, Arbitrum | ECDSA over secp256k1 | Keccak-256 transaction signing digest; chain-specific typed transaction rules | Required template: `m/44'/60'/{account}'/{change}/{index}`; no production derivation has been validated | Chain-id-bound legacy/EIP-155 or typed EIP-2718 transaction, correctly serialized and signed `r/s/v`; low-S and recovery-id rules must be verified | ECDSA secp256k1 key use alone is insufficient. Digest handling, public-key/address derivation, low-S normalization, recovery ID, and signed transaction serialization have not been verified end to end | Unsupported; capability is explicitly unverified |
| Bitcoin | ECDSA over secp256k1; exact sighash depends on script type | SHA-256d for legacy and BIP-143/BIP-341-specific sighashes for SegWit/Taproot | Current development derivation is generic BIP-44 (`m/44'/0'/...`) while the address helper selects P2WPKH; this mismatch requires correction and test vectors | Script-specific witness/scriptSig serialization, DER signature and sighash byte | No chain adapter; KMS output is not a Bitcoin transaction | Unsupported |
| Solana | Ed25519 | Ed25519 message signing (SHA-512 internal to Ed25519); transaction message encoding is Solana-specific | Existing development code uses a SLIP-0010-style Ed25519 path; no production path has been reviewed | 64-byte Ed25519 signature attached to a serialized Solana message/transaction | AWS KMS ECDSA algorithms are not Ed25519; no compatible adapter is implemented | Unsupported |
| XRPL | XRPL account signing supports secp256k1 and Ed25519; selected key type must be explicit | XRPL-specific transaction signing preimage and hash rules | No production HD path or key reference is registered | XRPL canonical signature encoding and serialized transaction rules | No XRPL transaction adapter; generic ECDSA KMS configuration does not establish support | Unsupported |
| Tron | ECDSA over secp256k1 | Keccak-256 plus Tron transaction protobuf/signing rules | Intended BIP-44 coin type 195; no production path has been reviewed | Tron transaction signature representation and protobuf transaction serialization | No Tron transaction adapter; generic ECDSA capability is insufficient | Unsupported |
| TON | Ed25519 | TON wallet-contract-specific message/hash rules | Intended BIP-44 coin type 607; no production path has been reviewed | Wallet-contract version-specific cell/message encoding and Ed25519 signature | AWS KMS ECDSA is not Ed25519; no compatible adapter is implemented | Unsupported |

This table is a compatibility inventory, not an assertion that the development address derivation code is production-compatible. In particular, AWS KMS must not be assumed to support Solana or TON Ed25519 signing. No withdrawal may be enabled based on this document alone.

## Hetzner-compatible signer design

The production direction is a separately isolated signing service backed by an HSM. Laravel sends only a withdrawal intent, policy context, and non-secret wallet reference over mTLS. The signer independently validates the exact transaction, chain/network, source and destination allowlists, asset, amount and fee ceilings, approvals, nonce/UTXO state, request freshness, and replay protection. It emits an audit record and returns only a signed serialized transaction and public metadata. Private keys remain non-exportable inside the HSM boundary; Laravel, ordinary environment variables, databases, logs, and the Node monitor never receive key material.

The existing isolated signer provides request authentication, a durable nonce/replay store, an independently supplied policy file, and fail-closed responses. Its health endpoint currently reports `signing_enabled: false`; requests fail when the transaction decoder or chain adapter is absent. Those controls must remain in force until an HSM-backed adapter, audited policy, independent approval workflow, per-network compatibility evidence, disaster recovery, and testnet validation are completed.

## Approval gate

Human approval is required before HSM procurement/provisioning, key generation/import/migration, signer policy activation, production credential provisioning, enabling any network capability, live testnet/production signing, or enabling withdrawals. None of those operations is authorized by the repository remediation.
