# AWS Secrets Provisioning

**Archived AWS procedure; not for Hetzner.** The referenced scripts have been
moved under `infrastructure/archive/aws/secrets/scripts/`. Do not execute this
document from the current checkout. Any future AWS use requires restoring the
assets to reviewed paths and obtaining separate approval.

AWS authentication is currently unavailable; the CLI reports that the local session has expired. No secret was uploaded or AWS resource created.

## Preparation

1. Replace every credential in `.env.example` with a placeholder.
2. Copy only approved production values to `.env.production.local`, ignored by Git.
3. Use a separate AWS KMS key or an independently approved AWS-managed SSM key.
4. Attach least-privilege instance, GitHub OIDC and optional workstation permissions.

## Initial upload

Run the idempotent script once after AWS authentication:

```bash
EXAEARN_PROVISION_APPROVED=YES \
SOURCE_ENV_FILES=".env.production.local" \
AWS_REGION=us-east-1 \
SSM_KMS_KEY_ID=<KMS_KEY_ARN_OR_ID> \
bash infrastructure/production/backend/provision-ssm-secrets.sh
```

The script:

- Rejects placeholder/empty values.
- Never overwrites existing parameters unless separate rotation approval is supplied.
- Uploads only backend-safe environment variables.
- Rejects private wallet keys and permanent AWS access keys.
- Uses `SecureString`.
- Never prints credential values.

## Subsequent AWS deployment

The production instance role retrieves existing parameters and `load-secrets.sh` writes mode-600 `/srv/exaearn/backend.env`. Compose and authorized services retrieve the persistent environment automatically.

No real-money operations are activated.
