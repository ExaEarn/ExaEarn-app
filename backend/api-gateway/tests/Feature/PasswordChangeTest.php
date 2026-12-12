<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class PasswordChangeTest extends TestCase
{
    use RefreshDatabase;

    public function test_authenticated_user_can_change_password_and_keep_only_the_current_api_session(): void
    {
        $user = User::factory()->create(['password' => Hash::make('Current#Password1')]);
        $currentToken = $user->createToken('current-device');
        $otherToken = $user->createToken('other-device');
        $currentTokenId = $user->tokens()->where('name', 'current-device')->value('id');
        $otherTokenId = $user->tokens()->where('name', 'other-device')->value('id');

        $this->withToken($currentToken->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password' => 'Current#Password1',
                'password' => 'NewStrong#Password2',
                'password_confirmation' => 'NewStrong#Password2',
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('revoked_sessions', 1);

        $this->assertTrue(Hash::check('NewStrong#Password2', $user->fresh()->password));
        $this->assertDatabaseHas('personal_access_tokens', ['id' => $currentTokenId]);
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $otherTokenId]);
    }

    public function test_password_change_rejects_an_incorrect_current_password_without_updating_the_account(): void
    {
        $user = User::factory()->create(['password' => Hash::make('Current#Password1')]);
        $token = $user->createToken('current-device');

        $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password' => 'Wrong#Password1',
                'password' => 'NewStrong#Password2',
                'password_confirmation' => 'NewStrong#Password2',
            ])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'INVALID_CURRENT_PASSWORD');

        $this->assertTrue(Hash::check('Current#Password1', $user->fresh()->password));
    }

    public function test_password_change_requires_a_valid_second_factor_when_enabled(): void
    {
        $user = User::factory()->create([
            'password' => Hash::make('Current#Password1'),
            'two_factor_enabled' => true,
            'two_factor_secret' => 'not-a-valid-code',
        ]);
        $token = $user->createToken('current-device');

        $this->withToken($token->plainTextToken)
            ->postJson('/api/auth/change-password', [
                'current_password' => 'Current#Password1',
                'password' => 'NewStrong#Password2',
                'password_confirmation' => 'NewStrong#Password2',
            ])
            ->assertUnprocessable()
            ->assertJsonPath('code', 'INVALID_TWO_FACTOR_CODE');

        $this->assertTrue(Hash::check('Current#Password1', $user->fresh()->password));
    }
}
