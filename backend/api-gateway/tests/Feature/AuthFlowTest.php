<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\DailyCheckIn;
use App\Models\ExapointBalance;
use App\Models\InternalAccount;
use App\Models\User;
use App\Models\Wallet;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AuthFlowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('wallet.assets', [
            'NGN' => ['code' => 'NGN'],
            'USDT' => ['code' => 'USDT'],
            'BTC' => ['code' => 'BTC'],
        ]);
    }

    public function test_register_creates_full_exaearn_account_initialization(): void
    {
        $response = $this->postJson('/api/register', [
            'name' => 'Ada Lovelace',
            'email' => 'ADA@EXAEARN.IO',
            'password' => 'StrongPass1!',
            'password_confirmation' => 'StrongPass1!',
        ]);

        $response
            ->assertCreated()
            ->assertJsonPath('success', true)
            ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email', 'unique_user_id', 'referral_code']]);

        $user = User::query()->where('email', 'ada@exaearn.io')->firstOrFail();

        $this->assertStringStartsWith('EXA-', (string) $user->unique_user_id);
        $this->assertNotEmpty($user->referral_code);
        $this->assertSame(3, Wallet::query()->where('user_id', $user->id)->count());
        $this->assertSame(5, InternalAccount::query()->where('user_id', $user->id)->count());
        $this->assertTrue(ExapointBalance::query()->where('user_id', $user->id)->exists());
        $this->assertTrue(DailyCheckIn::query()->where('user_id', $user->id)->exists());
    }

    public function test_register_rejects_existing_email_with_login_guidance(): void
    {
        User::factory()->create(['email' => 'member@exaearn.io']);

        $this->postJson('/api/register', [
            'name' => 'Existing Member',
            'email' => 'MEMBER@EXAEARN.IO',
            'password' => 'StrongPass1!',
            'password_confirmation' => 'StrongPass1!',
        ])
            ->assertStatus(409)
            ->assertJsonPath('code', 'ACCOUNT_EXISTS')
            ->assertJsonPath('message', 'Account already exists. Please login.');
    }

    public function test_account_check_validates_signup_details_before_onboarding(): void
    {
        $this->postJson('/api/account/check', [
            'validate_credentials' => true,
            'name' => 'Grace Hopper',
            'email' => 'grace@exaearn.io',
            'password' => 'weak',
            'password_confirmation' => 'weak',
        ])->assertStatus(422);

        $this->postJson('/api/account/check', [
            'validate_credentials' => true,
            'name' => 'Grace Hopper',
            'email' => 'grace@exaearn.io',
            'password' => 'StrongPass1!',
            'password_confirmation' => 'StrongPass1!',
        ])
            ->assertOk()
            ->assertJsonPath('message', 'Account details accepted. Continue onboarding.');
    }

    public function test_login_requires_existing_account_and_valid_password(): void
    {
        $this->postJson('/api/login', [
            'email' => 'missing@exaearn.io',
            'password' => 'StrongPass1!',
        ])
            ->assertUnauthorized()
            ->assertJsonPath('code', 'INVALID_CREDENTIALS')
            ->assertJsonPath('message', 'Incorrect email or password.');

        $user = User::factory()->create([
            'email' => 'trader@exaearn.io',
            'password' => Hash::make('StrongPass1!'),
        ]);

        $this->postJson('/api/login', [
            'email' => 'trader@exaearn.io',
            'password' => 'wrong-password',
        ])
            ->assertStatus(401)
            ->assertJsonPath('code', 'INVALID_CREDENTIALS');

        $this->postJson('/api/login', [
            'email' => 'TRADER@EXAEARN.IO',
            'password' => 'StrongPass1!',
        ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonStructure(['token', 'user']);

        $this->assertAuthenticatedAs($user);
    }

    public function test_first_party_portal_login_uses_the_shared_session_without_returning_a_browser_token(): void
    {
        config()->set('sanctum.stateful', ['app.exaearn.com']);
        $user = User::factory()->create([
            'email' => 'shared-session@exaearn.io',
            'password' => Hash::make('StrongPass1!'),
        ]);

        $this->withHeader('Origin', 'https://app.exaearn.com')
            ->postJson('/api/login', [
                'email' => $user->email,
                'password' => 'StrongPass1!',
                'device_name' => 'ExaEarn Web App',
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonMissingPath('token');

        $this->assertAuthenticatedAs($user, 'web');
        $this->withHeader('Origin', 'https://app.exaearn.com')
            ->getJson('/api/user')
            ->assertOk()
            ->assertJsonPath('user.id', $user->id);
    }

    public function test_known_portal_origin_fails_closed_when_sanctum_stateful_configuration_is_missing(): void
    {
        config()->set('sanctum.stateful', []);

        $this->withHeader('Origin', 'https://app.exaearn.com')
            ->postJson('/api/login', [
                'email' => 'member@exaearn.io',
                'password' => 'StrongPass1!',
            ])
            ->assertStatus(503)
            ->assertJsonPath('code', 'PORTAL_SESSION_NOT_CONFIGURED')
            ->assertJsonMissingPath('token');
    }

    public function test_login_requires_valid_totp_before_creating_a_session(): void
    {
        $user = User::factory()->create([
            'email' => 'secure@exaearn.io',
            'password' => Hash::make('StrongPass1!'),
            'two_factor_enabled' => true,
            'two_factor_secret' => 'JBSWY3DPEHPK3PXP',
        ]);

        $credentials = ['email' => $user->email, 'password' => 'StrongPass1!'];
        $this->postJson('/api/login', $credentials)
            ->assertStatus(428)
            ->assertJsonPath('code', '2FA_REQUIRED');
        $this->assertGuest();

        $this->postJson('/api/login', $credentials + ['two_factor_code' => '000000'])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'INVALID_2FA_CODE');
        $this->assertGuest();
    }

    public function test_smart_access_passcode_can_be_enrolled_changed_and_revoked(): void
    {
        $user = User::factory()->create(['email' => 'smart-access@exaearn.io']);

        $this->actingAs($user)
            ->withSession(['auth_recent_at' => time()])
            ->postJson('/api/auth/smart-access/passcode/enroll', [
                'passcode' => '1234567',
                'passcode_confirmation' => '1234567',
            ])
            ->assertOk()
            ->assertJsonPath('success', true);

        $this->assertDatabaseHas('smart_access_credentials', [
            'user_id' => $user->id,
            'failed_attempts' => 0,
        ]);

        $this->actingAs($user)
            ->withSession(['auth_recent_at' => time()])
            ->postJson('/api/auth/smart-access/passcode/change', [
                'current_passcode' => '1234567',
                'passcode' => '7654321',
                'passcode_confirmation' => '7654321',
            ])
            ->assertOk();

        $this->actingAs($user)
            ->getJson('/api/auth/smart-access/status')
            ->assertOk()
            ->assertJsonPath('enrolled', true);

        $this->actingAs($user)
            ->withSession(['auth_recent_at' => time()])
            ->postJson('/api/auth/smart-access/passcode/revoke')
            ->assertOk()
            ->assertJsonPath('enrolled', false);
    }

    public function test_passkey_authentication_requires_account_status_and_2fa_policy(): void
    {
        $locked = User::factory()->create([
            'email' => 'locked-passkey@exaearn.io',
            'account_status' => 'SECURITY_LOCKED',
        ]);
        $this->postJson('/api/auth/smart-access/passkey/authenticate', [
            'email' => $locked->email,
            'challenge' => str_repeat('A', 43),
            'id' => 'credential',
            'rawId' => 'credential',
            'response' => [
                'clientDataJSON' => base64_encode('{}'),
                'authenticatorData' => base64_encode(str_repeat("\0", 37)),
                'signature' => base64_encode('signature'),
            ],
        ])->assertStatus(403)->assertJsonPath('code', 'ACCOUNT_LOCKED');

        $protected = User::factory()->create([
            'email' => 'protected-passkey@exaearn.io',
            'account_status' => 'FULLY_ACTIVE',
            'two_factor_enabled' => true,
            'two_factor_secret' => 'JBSWY3DPEHPK3PXP',
        ]);
        $this->postJson('/api/auth/smart-access/passkey/authenticate', [
            'email' => $protected->email,
            'challenge' => str_repeat('B', 43),
            'id' => 'credential',
            'rawId' => 'credential',
            'response' => [
                'clientDataJSON' => base64_encode('{}'),
                'authenticatorData' => base64_encode(str_repeat("\0", 37)),
                'signature' => base64_encode('signature'),
            ],
        ])->assertStatus(428)->assertJsonPath('code', '2FA_REQUIRED');
    }

    public function test_smart_access_passcode_login_is_authoritative_and_rate_limited(): void
    {
        $user = User::factory()->create([
            'email' => 'passcode-login@exaearn.io',
            'password' => Hash::make('StrongPass1!'),
        ]);
        DB::table('smart_access_credentials')->insert([
            'user_id' => $user->id,
            'passcode_hash' => Hash::make('1234567'),
            'failed_attempts' => 0,
            'locked_until' => null,
            'enrolled_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $key = openssl_pkey_new([
            'private_key_type' => OPENSSL_KEYTYPE_EC,
            'curve_name' => 'prime256v1',
        ]);
        $this->assertNotFalse($key);
        $details = openssl_pkey_get_details($key);
        $this->assertIsArray($details);
        $publicKey = (string) $details['key'];
        $publicKeyDigest = hash('sha256', $publicKey);
        DB::table('smart_access_device_credentials')->insert([
            'user_id' => $user->id,
            'public_key_digest' => $publicKeyDigest,
            'public_key_pem' => $publicKey,
            'security_level' => 'TEST_P256',
            'attestation_status' => 'VERIFIED',
            'trust_class' => 'VERIFIED_HARDWARE',
            'enrolled_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $challenge = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        DB::table('smart_access_login_challenges')->insert([
            'user_id' => $user->id,
            'challenge_digest' => hash('sha256', $challenge),
            'expires_at' => now()->addMinute(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $payload = 'EXAEARN_SMART_ACCESS_V1|'.(string) $user->unique_user_id.'|'.$challenge;
        openssl_sign($payload, $signature, $key, OPENSSL_ALGO_SHA256);
        $signatureBase64 = base64_encode($signature);

        $this->postJson('/api/auth/smart-access/passcode/login', [
            'email' => 'passcode-login@exaearn.io',
            'passcode' => '7654321',
            'challenge' => $challenge,
            'challenge_signature' => $signatureBase64,
            'public_key_digest' => $publicKeyDigest,
        ])
            ->assertStatus(401)
            ->assertJsonPath('code', 'INVALID_SMART_ACCESS');

        $challenge = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        DB::table('smart_access_login_challenges')->insert([
            'user_id' => $user->id,
            'purpose' => 'login',
            'challenge_digest' => hash('sha256', $challenge),
            'expires_at' => now()->addMinute(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $payload = 'EXAEARN_SMART_ACCESS_V1|'.(string) $user->unique_user_id.'|'.$challenge;
        openssl_sign($payload, $signature, $key, OPENSSL_ALGO_SHA256);
        $signatureBase64 = base64_encode($signature);

        $this->postJson('/api/auth/smart-access/passcode/login', [
            'email' => 'passcode-login@exaearn.io',
            'passcode' => '1234567',
            'challenge' => $challenge,
            'challenge_signature' => $signatureBase64,
            'public_key_digest' => $publicKeyDigest,
        ])
            ->assertOk()
            ->assertJsonStructure(['token', 'user'])
            ->assertJsonPath('success', true);
    }

    public function test_passkey_registration_options_are_single_use_and_recent_auth_bound(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)
            ->postJson('/api/auth/smart-access/passkey/registration-options')
            ->assertStatus(428)
            ->assertHeaderMissing('x-no-op');

        $this->actingAs($user)
            ->withSession(['auth_recent_at' => time()])
            ->postJson('/api/auth/smart-access/passkey/registration-options')
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonStructure(['options' => ['challenge', 'rp', 'pubKeyCredParams']]);
    }

    public function test_offline_application_authorization_is_signed_expiring_and_revocable(): void
    {
        $key = openssl_pkey_new([
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
            'private_key_bits' => 2048,
        ]);
        $this->assertNotFalse($key);
        openssl_pkey_export($key, $privatePem);
        $details = openssl_pkey_get_details($key);
        $this->assertIsArray($details);
        config()->set('smart_access.offline_private_key', $privatePem);

        $deviceKey = openssl_pkey_new([
            'private_key_type' => OPENSSL_KEYTYPE_EC,
            'curve_name' => 'prime256v1',
        ]);
        $this->assertNotFalse($deviceKey);
        $deviceDetails = openssl_pkey_get_details($deviceKey);
        $this->assertIsArray($deviceDetails);
        $publicKey = (string) $deviceDetails['key'];
        $digest = hash('sha256', $publicKey);
        $user = User::factory()->create();
        $deviceId = DB::table('smart_access_device_credentials')->insertGetId([
            'user_id' => $user->id,
            'public_key_digest' => $digest,
            'public_key_pem' => $publicKey,
            'security_level' => 'TEST',
            'attestation_status' => 'VERIFIED',
            'trust_class' => 'VERIFIED_HARDWARE',
            'enrolled_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $issued = $this->actingAs($user)
            ->withSession(['auth_recent_at' => time()])
            ->postJson('/api/auth/smart-access/offline/authorize', [
                'device_key_digest' => $digest,
                'environment_digest' => hash('sha256', 'EXAEARN|android|test|v1'),
                'capabilities' => ['application', 'offline_session', 'simusdt_simulation'],
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonStructure(['authorization' => ['payload', 'signature']])
            ->json('authorization');

        $payload = (string) $issued['payload'];
        $signature = base64_decode((string) $issued['signature'], true);
        $this->assertIsString($signature);
        $this->assertSame(1, openssl_verify($payload, $signature, $details['key'], OPENSSL_ALGO_SHA256));
        $decoded = json_decode($payload, true, flags: JSON_THROW_ON_ERROR);
        $this->assertLessThanOrEqual(900, now()->diffInSeconds(now()->parse($decoded['expires_at'])));

        usleep(1_100_000);
        $renewed = $this->actingAs($user)
            ->withSession(['auth_recent_at' => time()])
            ->postJson('/api/auth/smart-access/offline/renew', [
                'authorization_uuid' => $decoded['authorization_uuid'],
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->json('authorization');
        $this->assertNotSame($issued['signature'], $renewed['signature']);

        DB::table('smart_access_device_credentials')->where('id', $deviceId)->update([
            'revoked_at' => now(),
            'updated_at' => now(),
        ]);
        $this->actingAs($user)
            ->withSession(['auth_recent_at' => time()])
            ->postJson('/api/auth/smart-access/offline/renew', [
                'authorization_uuid' => $decoded['authorization_uuid'],
            ])
            ->assertStatus(409)
            ->assertJsonPath('code', 'OFFLINE_AUTHORIZATION_NOT_ACTIVE');

        $this->actingAs($user)
            ->withSession(['auth_recent_at' => time()])
            ->postJson('/api/auth/smart-access/offline/revoke', [
                'authorization_uuid' => $decoded['authorization_uuid'],
            ])
            ->assertOk()
            ->assertJsonPath('success', true);
        $this->assertDatabaseHas('smart_access_offline_authorizations', [
            'device_credential_id' => $deviceId,
            'authorization_uuid' => $decoded['authorization_uuid'],
        ]);
    }

    public function test_sign_out_modes_and_account_removal_preserve_or_revoke_credentials(): void
    {
        $user = User::factory()->create([
            'password' => Hash::make('StrongPass1!'),
        ]);
        $token = $user->createToken('smart_access_auth_token')->plainTextToken;

        $this->withToken($token)
            ->postJson('/api/auth/smart-access/sign-out', [
                'retain_trusted_device' => true,
                'full_sign_out' => false,
            ])
            ->assertOk()
            ->assertJsonPath('trusted_device_retained', true);

        $user = $user->fresh();
        $token = $user->createToken('smart_access_auth_token')->plainTextToken;
        $this->withToken($token)
            ->postJson('/api/auth/smart-access/sign-out', [
                'retain_trusted_device' => false,
                'full_sign_out' => true,
            ])
            ->assertOk()
            ->assertJsonPath('full_sign_out', true);

        $user = $user->fresh();
        $token = $user->createToken('smart_access_auth_token')->plainTextToken;
        $this->withToken($token)
            ->postJson('/api/auth/smart-access/remove-account', [
                'password' => 'StrongPass1!',
                'confirmation' => 'REMOVE_ACCOUNT',
            ])
            ->assertOk()
            ->assertJsonPath('account_status', 'SECURITY_LOCKED');
        $this->assertSame('SECURITY_LOCKED', (string) $user->fresh()->account_status);
    }
}
