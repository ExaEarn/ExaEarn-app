# ExaEarn two-instance Lightsail production architecture

**Status: architecture and fail-closed deployment assets only.** No AWS
resources were provisioned, no credentials were accessed, and no deployment
or real-money operation was run. This design is not production-ready for
custody or withdrawals: the current application does not create chain-ready
transactions, and no chain-specific KMS signer is installed.

## Proposed instances

| Host | Plan | Primary workloads | Estimated Lightsail price |
|---|---|---|---:|
| `exaearn-production-backend` | 8 GB RAM, 2 vCPU, 160 GB SSD | Laravel API, PostgreSQL, Redis, blockchain monitoring/WebSockets, reward jobs, queue workers, scheduler, public TLS proxy | $44/month |
| `exaearn-production-custody` | 2 GB RAM, 2 vCPU, 60 GB SSD | Private mTLS gateway, custody policy checks, durable replay database, future isolated KMS/HSM signing adapter | $12/month |

The backend Compose memory ceilings total about 5.8 GiB, leaving headroom for
the OS, Docker and bursts. The custody containers cap at 640 MiB together.
These are starting limits, not capacity evidence; measure peak RSS, CPU, disk,
queue lag and RPC load in a non-financial rehearsal before provisioning or
upgrading. Plans and prices must be reconfirmed for the selected region and
account.

## Network and trust boundaries

- Only the backend public edge serves internet traffic: 80/443 for HTTPS
  issuance and API/WebSocket traffic. SSH is restricted to a fixed operations
  CIDR. PostgreSQL, Redis, PHP-FPM, and the Node service have no published host
  ports.
- The custody Compose file publishes only `8443` and binds it to the custody
  instance's **private IPv4 address**, not a wildcard or public address. The
  Lightsail public firewall for custody must have **no inbound rules**. The
  host firewall permits 8443 and administrative SSH only from the backend
  private IPv4. Confirm the Docker forwarding path independently; Docker port
  publishing can bypass ordinary UFW filtering.
- Backend-to-custody TLS is mutual TLS. The gateway requires a client
  certificate issued by a dedicated private CA; the backend verifies the
  custody certificate against a CA file and the private-IP Subject Alternative
  Name. Keep the CA signing key offline. Use separate server/client key pairs,
  owner-only files, short certificate lifetimes and a tested rotation process.
- Requests additionally use HMAC-SHA256 over
  `timestamp + newline + nonce + newline + method + newline + path + newline + SHA256(body)`.
  The gateway checks a 30-second clock window and commits each nonce into its
  private SQLite replay database (`BEGIN IMMEDIATE`, unique nonce, full
  synchronous writes) before policy evaluation. Synchronize clocks and alert
  on authentication failures.
- Custody does not connect to the backend database or Redis. It receives no
  backend database credentials, RPC credentials or blockchain-service
  credentials. The backend receives no KMS permission and must never carry a
  wallet mnemonic or raw private key.
- The custody container network is intentionally internal with no outbound
  route; the current image has no AWS SDK or credentials. A future KMS adapter
  needs an approved, narrowly routed KMS/instance-role path before it can work.
  Do not attach a general internet-egress network or put static AWS keys in the
  container as a workaround.
- Independent policy checks on custody compare chain/asset mappings,
  sender/destination allowlists and decimal amount/fee ceilings, require raw
  transaction bytes and a withdrawal identifier, and require at least two signatures from distinct
  approval public keys. The current code does **not** decode chain-specific raw
  bytes or prove that the declared fields match those bytes. The service
  therefore remains fail-closed with no signing adapter; a chain-specific
  decoder and byte-to-policy verification are mandatory go-live blockers. The
  committed policy template has all networks and signing disabled.
- Current code does **not** contain the production signing adapter, approval
  key enrollment workflow, or raw-transaction builder. The custody service
  deliberately returns a failure even after policy checks; there is no route
  to successful signing in this candidate.

## Repository assets

- `backend/compose.yaml` and the API's `Dockerfile.production` run PHP-FPM,
  PostgreSQL, Redis, the existing blockchain service, Laravel queue workers,
  scheduler, Nginx and Caddy. Node receives no wallet key or mnemonic.
- `custody/compose.yaml` runs the separate PHP-FPM custody policy service and
  an Nginx mTLS gateway. There is no public IP binding, key-generation step or
  KMS client in the container.
- `backend.env.example`, `custody.env.example`, and `custody/policy.json.example`
  are templates only. Copy them to host-local files outside Git, set strict
  permissions, and do not copy real values back into this repository.
- Deployment and firewall scripts require explicit approval variables. They
  were not executed. Deployment scripts retain custody, financial services,
  network withdrawals and the signer provider in their disabled/development
  state; the custody script refuses a policy with signing or any network
  withdrawal enabled.
- The backend image currently has a development Dockerfile using
  `artisan serve`; production Compose uses `Dockerfile.production` with
  PHP-FPM and a separate Nginx front end instead.

## Certificate and host preparation

Before any deployment, an operator must:

1. Select the region/AZs and verify both private IPv4 connectivity and
   Lightsail-instance access to the intended KMS endpoint/instance IAM role in
   that region. The Lightsail/EC2 network and role arrangement has not been
   validated here. If instance-role credentials cannot be obtained without
   static AWS keys, stop.
2. Create the backend and custody instances and private network rules through
   an independently approved change. Set the custody Lightsail public
   firewall to no inbound ports. Restrict backend SSH to an operations CIDR;
   allow only 80/443 publicly.
3. Keep the private CA key offline. Generate the backend client private key
   on the backend host and custody server private key on the custody host;
   issue certificates with `clientAuth` and `serverAuth` EKUs respectively.
   The custody certificate must include its private IPv4 as an IP SAN. Transfer
   only the signed certificates and CA public certificate to their peer.
4. Create a fresh random HMAC key, transfer it through an approved secret
   channel to both hosts, and store it as a file, not in Compose environment
   values. Apply `chmod 600` to private keys/HMAC material and `chmod 700` to
   the containing secret directories.
5. Copy `policy.json.example` to the custody host's `policy.json` without
   changing its false flags. Provision its SQLite replay volume and test
   backups. Create host-local `backend.env` and `custody.env` from the
   examples; never commit them.
6. Resolve every production image tag to a reviewed immutable digest and run
   the applicable image, dependency, configuration and host security scans.
   Configure external budget alerts before any resources are created.

Do not expose a custody web console, health route, SSH listener, or signer port
on its public interface. Management SSH may traverse the backend private
address as a jump host with strict host-key checking; do not forward an agent.

## KMS/HSM assessment by configured network

AWS KMS documents `ECC_SECG_P256K1` for secp256k1 ECDSA and
`ECC_NIST_EDWARDS25519` for Ed25519 signing. These key specs are candidate
primitives, not supported ExaEarn transaction signers. KMS ECDSA signatures
are not automatically in each chain's required encoding; transaction
serialization, signature normalization/recovery, derivation, exact-byte
validation and hardware-backed vectors remain unimplemented.
CloudHSM is not marked supported for any chain: its current PKCS#11 mechanism,
curve and key-import/derivation compatibility must be verified per chain. The
published two-HSM cost also exceeds the target by more than an order of
magnitude.

| Configured network | Candidate | Additional chain work / decision |
|---|---|---|
| Ethereum | KMS secp256k1 / ECDSA | EIP-155/EIP-1559 and token serialization; recoverable signature and low-S conversion; chain ID and fee validation. Not implemented. |
| Base | KMS secp256k1 / ECDSA | EVM serialization plus Base chain ID and fee semantics; recoverable signature/low-S conversion. Not implemented. |
| BSC | KMS secp256k1 / ECDSA | EVM serialization plus BSC chain ID and fee semantics; recoverable signature/low-S conversion. Not implemented. |
| Polygon | KMS secp256k1 / ECDSA | EVM serialization plus Polygon chain ID and fee semantics; recoverable signature/low-S conversion. Not implemented. |
| Bitcoin | KMS secp256k1 / ECDSA for non-Taproot inputs | Per-input sighash and DER/low-S handling; UTXO selection and script-specific test vectors. KMS does not provide the Schnorr signing required for Taproot. Not implemented. |
| Solana | KMS Ed25519 | Sign exact serialized message using `ED25519_SHA_512` with `MessageType=RAW`; validate transaction message and account derivation. Not implemented. |
| XRPL | KMS secp256k1 / ECDSA (or Ed25519 only after explicit key-type decision) | XRPL binary serialization, signature encoding, sequence/fee/LastLedgerSequence, destination tag and transaction vectors. Not implemented. |
| Tron | KMS secp256k1 / ECDSA | Transaction protobuf/hash, recoverable 65-byte signature adaptation, energy/bandwidth fee policy and vectors. Not implemented. |

AWS KMS does not provide general HD wallet derivation. The existing
blockchain-service derives deposit addresses from a mnemonic; that mnemonic
must not be moved to the backend host. A separately reviewed custody design
must address deposit-address derivation and funds reconciliation as well as
withdrawal signing. No KMS keys have been enrolled, and no chain is enabled.

### Least-privilege AWS identity

`custody/kms-instance-role-policy.json` is a template for the custody instance
role only. Replace every example account/key ARN with approved key ARNs and
restrict `kms:Sign`, `kms:GetPublicKey` and `kms:DescribeKey` to those exact
keys and allowed signing algorithms. The role has no key creation/deletion,
IAM, S3, or backend permissions. The KMS key policies must also authorize the
role. Do not put access-key IDs or secret keys in either host's `.env`.

The exact Lightsail IAM-role attachment, instance metadata delivery, private
KMS reachability, and VPC peering behavior must be confirmed for the selected
region and account before provisioning. The code and policy template do not
prove that this integration works.

## Cost estimate and budget blockers

Planning baseline from the AWS Lightsail pricing page: **$44 + $12 = $56/month**
for the requested Linux plans, before usage outside included transfer, backup
growth, monitoring/logging and optional services.

| Security item | Planning estimate | Budget impact |
|---|---:|---|
| Eight customer-managed KMS keys, one per configured network | $8/month | Proposed minimum if KMS is selected; one key per network is not enough for a per-address HD wallet design. |
| Asymmetric KMS signing requests | $0.15 per 10,000 requests | Variable; asymmetric requests are excluded from the KMS free request tier. |
| One KMS interface endpoint, if Lightsail private routing supports it | About $7.30/month per endpoint/AZ at $0.01/hour, plus data processing | Optional; validate Lightsail-to-VPC reachability and regional price. Two AZs would roughly double the hourly component. |
| Encrypted Lightsail snapshots | Variable by retained snapshot data/region | Mandatory recovery control; obtain a region-specific estimate after measured data usage. |
| CloudTrail/CloudWatch logs, alarms and transfer | Variable | Required operational/security visibility; configure budget alerts and retention. |
| CloudHSM cluster (AWS published example rate) | $1.60 per HSM-hour; two HSMs are about $2,336 per 730-hour month | Not compatible with the $80/month target. |

With eight KMS keys, the known baseline is **about $64/month**. Adding one
single-AZ KMS endpoint gives a planning subtotal near **$71.30/month**, before
signing, data processing, snapshots and logs. A two-AZ endpoint would put the
known subtotal near **$78.60/month**, leaving almost no room for those variable
costs. Therefore the $80 target is not a guaranteed cap. The potential
additional security spend to budget before provisioning is at least $8/month
for eight KMS keys, plus actual KMS requests and any private endpoint,
snapshots, logging and transfer. CloudHSM requires a different budget.

## Operations, monitoring and recovery

- Host monitoring: Lightsail CPU, network, disk, status checks; CloudWatch
  alarms for instance checks, CPU, disk and memory; Docker health/restart
  counts; public `/up`; internal custody health over mTLS. Alert on queue lag,
  DB capacity, Redis memory, replay database errors, signer reachability,
  clock drift and any unexpected 2xx from a future signing endpoint.
- Backups: daily encrypted instance snapshots for both hosts and encrypted,
  separately retained PostgreSQL logical backups. Keep custody replay state
  and policy backups separate from application data. Establish RPO/RTO from
  business requirements and conduct restore rehearsals before go-live.
- Recovery: freeze withdrawals and leave `CUSTODY_PRODUCTION_ENABLED=false`;
  isolate the affected host; preserve logs and snapshots; restore to a clean
  host; rotate mTLS certificates and the HMAC key; reconcile all broadcast
  attempts and ledger state against independent chain data; verify nonce,
  policy and key integrity; require two-person approval before reconnecting.
  If replay storage might have rolled back, rotate the HMAC key and reconcile
  every in-flight request before accepting any new signing request.
- Database migrations are not run automatically by Compose or `deploy.sh`.
  Review migrations, test against a disposable PostgreSQL copy, take and
  verify a backup, then run a separately approved maintenance step. Rollback
  plans must be migration-specific; do not assume every migration is reversible.
- Image tags and Linux packages are mutable. Pin and scan immutable image
  digests before deployment. Validate `nginx -t`, `php-fpm -t`, Docker
  healthchecks, host firewall paths, and an external port scan from a
  non-allowlisted network.

## Go-live blockers

1. Implement and independently test exact chain transaction builders and KMS
   adapters; verify against public keys and published/test vectors for every
   supported asset/network, including fee/nonce/destination/memo checks.
2. Enroll keys under a formally reviewed ceremony; prove private keys cannot be
   exported or accessed on the backend; decide how deposit key derivation and
   treasury recovery work.
3. Implement an offline/two-person custody approval workflow, reconcile all
   signing requests, and test replay, key rotation, backups, restore and
   disaster recovery.
4. Verify Lightsail private networking, role-based AWS credentials, KMS access,
   snapshot/CloudWatch costs, Docker forwarding/firewall behavior and
   certificate rotation in the chosen account and region.
5. Complete independent financial/security reviews, PostgreSQL migration and
   integration rehearsal, production secrets management, budget alerting and
   explicit release approval.

Until every blocker is closed, leave the signed policy disabled. Do not
provision, deploy, publish, or activate money movement based on these templates.

## Authoritative references

- [Lightsail pricing](https://aws.amazon.com/lightsail/pricing/)
- [AWS KMS pricing](https://aws.amazon.com/kms/pricing/)
- [AWS CloudHSM pricing](https://aws.amazon.com/cloudhsm/pricing/)
- [AWS PrivateLink pricing](https://aws.amazon.com/privatelink/pricing/)
- [AWS KMS key-spec reference](https://docs.aws.amazon.com/kms/latest/developerguide/symm-asymm-choose-key-spec.html)
- [AWS KMS Sign API](https://docs.aws.amazon.com/kms/latest/APIReference/API_Sign.html)
