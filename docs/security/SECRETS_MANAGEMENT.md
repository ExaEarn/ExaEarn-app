# ExaEarn Production Secrets Management

## Storage

Production secrets use AWS Systems Manager Parameter Store `SecureString` parameters under:

`/exaearn/production/app/<ENVIRONMENT_VARIABLE_NAME>`

No credential value is stored in Git, Vite, Expo, frontend bundles, Docker build arguments or report files.

## Initial provisioning

1. Reauthenticate AWS CLI:

```bash
aws login
aws sts get-caller-identity --region us-east-1
```

2. Copy locally supplied values into an ignored host-local file and set restrictive permissions:

```bash
install -m 600 /dev/null .env.production.local
```

Populate `.env.production.local` with the approved production names and values. Do not copy that file into Git or build artifacts.

3. Run the idempotent provisioning script only after independent AWS change approval:

```bash
EXAEARN_PROVISION_APPROVED=YES \
SOURCE_ENV_FILES=".env.production.local" \
AWS_REGION=us-east-1 \
SSM_KMS_KEY_ID=<CUSTOMER_MANAGED_KMS_KEY_ARN> \
bash infrastructure/production/backend/provision-ssm-secrets.sh
```

Existing parameters are preserved. Placeholder and empty values are rejected.

## Deployment retrieval

The backend and Node deployment host uses the instance role to retrieve `/exaearn/production/app/*`, decrypt it and write a mode-600 host-local environment file:

```bash
sudo bash infrastructure/production/backend/load-secrets.sh
sudo bash infrastructure/production/backend/deploy.sh
```

Subsequent deployments call `load-secrets.sh` automatically when AWS instance credentials are available.

## GitHub Actions

GitHub Actions uses GitHub OIDC and the production environment role. Permanent AWS access keys are prohibited.

Required repository configuration:

- GitHub environment: `production`
- Repository variable: `AWS_PRODUCTION_DEPLOYMENT_ROLE_ARN`
- Repository variable: `AWS_REGION`

The workflow validates existing parameters and never uploads local values.

## Credential rotation

For an explicitly approved rotation:

```bash
EXAEARN_PROVISION_APPROVED=YES \
EXAEARN_ROTATION_APPROVED=YES \
ALLOW_ROTATION=YES \
SOURCE_ENV_FILES=".env.production.local" \
bash infrastructure/production/backend/provision-ssm-secrets.sh
```

After rotation:

1. Revoke or disable the old provider credential.
2. Redeploy the backend and blockchain services.
3. Run secrets validation.
4. Verify provider connectivity.
5. Record the operator and rotation time in the approved change record.

## Recovery

If SSM is unavailable, stop financial services and retrieve secrets through an independently authorized administrator. Do not fall back to `.env.example`, frontend variables or permanent AWS access keys. Restore the latest approved parameter snapshot or re-provision only with the rotation dual-control process.
