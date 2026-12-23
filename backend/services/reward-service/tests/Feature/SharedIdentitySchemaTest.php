<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class SharedIdentitySchemaTest extends TestCase
{
    public function test_shared_identity_migrations_never_modify_gateway_owned_tables(): void
    {
        config(['auth.shared_identity' => true]);
        $connection = DB::connection();
        $connection->enableQueryLog();

        $migrationPaths = [
            database_path('migrations/0001_01_01_000000_create_users_table.php'),
            database_path('migrations/2026_03_13_000001_add_auth_fields_to_users_table.php'),
            database_path('migrations/2026_03_13_000003_create_personal_access_tokens_table.php'),
        ];

        foreach ($migrationPaths as $path) {
            $migration = require $path;
            $migration->up();
            $migration->down();
        }

        $this->assertSame([], $connection->getQueryLog());
    }

    public function test_duplicate_auth_routes_are_disabled_when_identity_is_shared(): void
    {
        config(['auth.shared_identity' => true]);

        $this->postJson('/api/auth/register')->assertNotFound();
    }
}
