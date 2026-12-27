import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github" / "workflows" / "hetzner-production-deploy.yml"
COMPOSE = ROOT / "infrastructure" / "production" / "backend" / "compose.yaml"
POSTGRES_INIT = ROOT / "infrastructure" / "production" / "backend" / "postgres-init.sql"
POSTGRES_CHECK = ROOT / "infrastructure" / "production" / "backend" / "postgres-check-reward-role.sql"
POSTGRES_GRANTS = ROOT / "infrastructure" / "production" / "backend" / "postgres-reward-grants.sql"
DEPLOY = ROOT / "infrastructure" / "production" / "hetzner" / "deploy.sh"
DISPATCHER = ROOT / "infrastructure" / "production" / "hetzner" / "exaearn-deploy"
SUDOERS = ROOT / "infrastructure" / "production" / "hetzner" / "exaearn-deploy.sudoers"
BACKEND_ENV_EXAMPLE = ROOT / "infrastructure" / "production" / "backend" / "backend.env.example"
NGINX = ROOT / "infrastructure" / "production" / "backend" / "nginx.conf"
REWARD_NGINX = ROOT / "infrastructure" / "production" / "backend" / "reward-nginx.conf"
REWARD_ENV_EXAMPLE = ROOT / "infrastructure" / "production" / "backend" / "reward.env.example"
SECRETS_LOADER = ROOT / "infrastructure" / "production" / "hetzner" / "load-compose-secrets.sh"
WORKFLOWS = ROOT / ".github" / "workflows"


class HetznerProductionSecurityConfigTest(unittest.TestCase):
    def test_production_workflow_requires_manual_approval_and_uses_constrained_dispatcher(self):
        workflow = WORKFLOW.read_text(encoding="utf-8")
        dispatcher = DISPATCHER.read_text(encoding="utf-8")
        sudoers = SUDOERS.read_text(encoding="utf-8")

        self.assertIn("workflow_dispatch:", workflow)
        self.assertIn("environment: Production", workflow)
        self.assertIn("github.ref == 'refs/heads/main'", workflow)
        self.assertIn("confirm_deploy:", workflow)
        self.assertIn("approve_migrations:", workflow)
        self.assertIn("approve_reward_db_grants:", workflow)
        self.assertIn("default: preflight", workflow)
        self.assertIn("--preflight", workflow)
        self.assertIn("git merge-base --is-ancestor", workflow)
        self.assertIn("group: exaearn-production-deploy", workflow)
        self.assertIn("labels: exaearn-production", workflow)
        self.assertIn("clean: true", workflow)
        self.assertRegex(workflow, r"uses: actions/checkout@[0-9a-f]{40}")
        self.assertNotIn("uses: actions/checkout@v4", workflow)
        self.assertIn('[[ "$(id -un)" == "exaearn-runner" ]]', workflow)
        self.assertNotIn("secrets.HETZNER_SSH_PRIVATE_KEY", workflow)
        self.assertNotIn("secrets.HETZNER_SSH_KEY_PASSPHRASE", workflow)
        self.assertNotIn("vars.HETZNER_SSH_HOST", workflow)
        self.assertNotIn("vars.HETZNER_SSH_USER", workflow)
        self.assertNotIn("vars.HETZNER_KNOWN_HOSTS", workflow)
        self.assertNotIn("SSH_ASKPASS", workflow)
        self.assertNotIn("SSH_KNOWN_HOSTS", workflow)
        self.assertNotIn("StrictHostKeyChecking", workflow)
        self.assertIn("SSH_KEY_FINGERPRINT: ${{ vars.HETZNER_SSH_KEY_FINGERPRINT }}", workflow)
        self.assertIn(
            'sudo -n /usr/local/sbin/exaearn-deploy --preflight "$SSH_KEY_FINGERPRINT"',
            workflow,
        )
        self.assertIn(
            'sudo -n /usr/local/sbin/exaearn-deploy --deploy "$RELEASE_SHA" YES YES',
            workflow,
        )
        self.assertNotIn("ssh-add", workflow)
        self.assertIn("exaearn-deploy --deploy", workflow)
        for forbidden in ("HETZNER_API_TOKEN", "GITHUB_ACCESS_TOKEN", "ssh-keyscan", "if: ${{ false }}"):
            self.assertNotIn(forbidden, workflow)

        self.assertIn('"$1" != "--deploy"', dispatcher)
        self.assertIn('"$1" = "--preflight"', dispatcher)
        self.assertIn("refs/remotes/origin/main", dispatcher)
        self.assertIn("flock -n 9", dispatcher)
        self.assertIn("visudo -c", dispatcher)
        self.assertIn("sudo -l -U exaearn-deploy", dispatcher)
        self.assertIn("getent passwd exaearn-runner", dispatcher)
        self.assertIn("sudo -l -U exaearn-runner", dispatcher)
        self.assertIn('ssh-keygen -lf "$DEPLOY_HOME/.ssh/authorized_keys"', dispatcher)
        self.assertIn('grep -Fxq "$EXPECTED_SSH_KEY_FINGERPRINT"', dispatcher)
        self.assertIn('^SHA256:[A-Za-z0-9+/]{43}$', dispatcher)
        self.assertIn("EXAEARN_MIGRATIONS_APPROVED", dispatcher)
        self.assertIn("EXAEARN_REWARD_DB_GRANTS_APPROVED", dispatcher)
        self.assertNotIn("--self-test", sudoers)
        self.assertIn("NOPASSWD: /usr/local/sbin/exaearn-deploy", sudoers)
        self.assertIn(
            "exaearn-runner ALL=(root) NOPASSWD: /usr/local/sbin/exaearn-deploy",
            sudoers,
        )

    def test_reward_role_is_separate_and_lacks_public_schema_create(self):
        init_sql = POSTGRES_INIT.read_text(encoding="utf-8")
        check_sql = POSTGRES_CHECK.read_text(encoding="utf-8")
        grants_sql = POSTGRES_GRANTS.read_text(encoding="utf-8")
        compose = COMPOSE.read_text(encoding="utf-8")
        deploy = DEPLOY.read_text(encoding="utf-8")

        self.assertIn(
            "CREATE ROLE %I LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE "
            "NOREPLICATION NOBYPASSRLS PASSWORD %L', :'reward_user'",
            init_sql,
        )
        self.assertIn("CREATE SCHEMA reward_service AUTHORIZATION %I', :'reward_user'", init_sql)
        self.assertIn("nspowner = pg_roles.oid", check_sql)
        self.assertIn("NOT has_schema_privilege(oid, 'public', 'CREATE')", check_sql)
        reward_grants = re.findall(
            r"format\('GRANT (.*?) TO %I', :'reward_user'\)",
            init_sql + grants_sql,
            flags=re.IGNORECASE,
        )
        self.assertTrue(reward_grants)
        self.assertTrue(all("CREATE" not in grant.upper() for grant in reward_grants))
        self.assertIn("GRANT SELECT, REFERENCES ON TABLE public.users", grants_sql)
        self.assertIn("GRANT SELECT ON TABLE public.personal_access_tokens", grants_sql)
        self.assertIn("GRANT UPDATE (last_used_at) ON TABLE public.personal_access_tokens", grants_sql)
        self.assertIn("DB_USERNAME: ${DB_REWARD_USERNAME:?set DB_REWARD_USERNAME}", compose)
        self.assertIn("DB_PASSWORD: ${DB_REWARD_PASSWORD:?set DB_REWARD_PASSWORD}", compose)
        self.assertIn("POSTGRES_HOST_AUTH_METHOD: scram-sha-256", compose)
        self.assertIn('PGPASSWORD="$DB_REWARD_PASSWORD" exec psql', deploy)
        self.assertIn('PGPASSWORD="${DB_REWARD_PASSWORD}-invalid-auth-probe"', deploy)
        self.assertLess(deploy.index("postgres-check-reward-role.sql"), deploy.index("php artisan migrate --force"))
        self.assertLess(
            deploy.index("invalid-auth-probe"),
            deploy.index("php artisan migrate --force"),
        )
        self.assertLess(
            deploy.index('EXAEARN_REWARD_DB_GRANTS_APPROVED:-'),
            deploy.index("compose exec -T postgres psql", deploy.index("php artisan migrate --force")),
        )
        for guard in (
            "NOT has_database_privilege(oid, current_database(), 'CREATE')",
            "WHERE datdba = pg_roles.oid",
            "c.relowner = pg_roles.oid",
            "p.proowner = pg_roles.oid",
            "t.typowner = pg_roles.oid",
            "has_column_privilege",
            "FROM pg_auth_members",
        ):
            self.assertIn(guard, check_sql)

    def test_proxy_chain_preserves_external_scheme_and_client_chain(self):
        nginx = NGINX.read_text(encoding="utf-8")
        reward_nginx = REWARD_NGINX.read_text(encoding="utf-8")

        self.assertIn("proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;", nginx)
        self.assertIn("proxy_set_header X-Forwarded-For $http_x_forwarded_for;", nginx)
        self.assertIn("fastcgi_param HTTP_X_FORWARDED_PROTO $http_x_forwarded_proto;", nginx)
        self.assertIn("fastcgi_param HTTP_X_FORWARDED_PROTO $http_x_forwarded_proto;", reward_nginx)

    def test_deploy_preflight_requires_real_mail_and_explicit_proxy_configuration(self):
        deploy = DEPLOY.read_text(encoding="utf-8")
        env_example = BACKEND_ENV_EXAMPLE.read_text(encoding="utf-8")

        self.assertIn("validate_mail_and_proxy_environment", deploy)
        self.assertIn("log and array are forbidden", deploy)
        self.assertIn("ipaddress.ip_network", deploy)
        self.assertIn("validate_backup_prerequisites", deploy)
        self.assertLess(
            deploy.index("validate_backup_prerequisites"),
            deploy.index("compose config --quiet"),
        )
        for setting in ("MAIL_MAILER=", "MAIL_FROM_ADDRESS=", "MAIL_HOST=", "MAIL_PORT=", "TRUSTED_PROXIES="):
            self.assertIn(setting, env_example)
        for setting in ("HETZNER_BACKUP_REMOTE=", "HETZNER_BACKUP_AGE_RECIPIENT="):
            self.assertIn(setting, env_example)

    def test_reward_service_receives_only_its_dedicated_environment(self):
        compose = COMPOSE.read_text(encoding="utf-8")
        reward_service = compose.split("  reward-api:", 1)[1].split("  reward-web:", 1)[0]
        reward_env = REWARD_ENV_EXAMPLE.read_text(encoding="utf-8")
        secrets_loader = SECRETS_LOADER.read_text(encoding="utf-8")
        reward_keys = {
            line.split("=", 1)[0]
            for line in reward_env.splitlines()
            if line and not line.startswith("#")
        }

        self.assertIn("env_file: ${REWARD_ENV_FILE:?set REWARD_ENV_FILE}", reward_service)
        self.assertIn("DB_DATABASE: ${DB_DATABASE:?set DB_DATABASE}", reward_service)
        self.assertNotIn("BACKEND_ENV_FILE", reward_service)
        self.assertNotIn("BASE_RPC_URL:", reward_service)
        self.assertNotIn("ALCHEMY_API_KEY:", reward_service)
        self.assertEqual({"APP_KEY", "NODE_SERVICE_SECRET"}, reward_keys)
        self.assertIn("validate_reward_environment \"$ENV_FILE\"", DEPLOY.read_text(encoding="utf-8"))
        self.assertIn("key !~ /^(APP_KEY|NODE_SERVICE_SECRET)$/", secrets_loader)
        self.assertIn('stat -c \'%U:%a\' /etc/exaearn', secrets_loader)

    def test_runtime_healthchecks_probe_the_service_not_just_configuration(self):
        compose = COMPOSE.read_text(encoding="utf-8")
        for service_name, next_service in (("api", "web"), ("reward-api", "reward-web")):
            service = compose.split(f"  {service_name}:\n", 1)[1].split(
                f"  {next_service}:\n", 1
            )[0]
            self.assertIn("$$socket = @fsockopen", service)
            self.assertIn("fsockopen('127.0.0.1', 9000", service)
            self.assertNotIn('"php-fpm", "-t"', service)

        scheduler = compose.split("  scheduler:\n", 1)[1].split("  caddy:\n", 1)[0]
        self.assertIn("$$command = file_get_contents", scheduler)
        self.assertIn("file_get_contents('/proc/1/cmdline')", scheduler)
        self.assertIn("schedule:work", scheduler)
        self.assertNotIn('"caddy", "version"', scheduler)

        caddy = compose.split("  caddy:\n", 1)[1].split("\nnetworks:\n", 1)[0]
        self.assertIn("busybox wget", caddy)
        self.assertIn("127.0.0.1:2019/config/", caddy)
        self.assertNotIn('"caddy", "validate"', caddy)

    def test_active_workflows_cannot_deploy_to_aws_production(self):
        workflows = list(WORKFLOWS.glob("*.yml")) + list(WORKFLOWS.glob("*.yaml"))

        self.assertNotIn("aws-production-deploy.yml", {workflow.name for workflow in workflows})
        forbidden = (
            "aws-actions/configure-aws-credentials",
            "aws ssm send-command",
            "ecr get-login-password",
        )
        for workflow in workflows:
            content = workflow.read_text(encoding="utf-8").lower()
            for marker in forbidden:
                self.assertNotIn(marker.lower(), content, f"{marker} found in {workflow.name}")


if __name__ == "__main__":
    unittest.main()
