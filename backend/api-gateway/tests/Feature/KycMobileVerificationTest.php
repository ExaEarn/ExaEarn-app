<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\KycVerification;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class KycMobileVerificationTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_can_upload_both_sides_and_read_only_their_kyc_status(): void
    {
        Storage::fake('local');
        Queue::fake();

        $user = User::factory()->create();
        $otherUser = User::factory()->create();

        $response = $this->actingAs($user)->post('/api/kyc/upload', [
            'document' => UploadedFile::fake()->create('front.png', 10, 'image/png'),
            'document_back' => UploadedFile::fake()->create('back.png', 10, 'image/png'),
            'selfie' => UploadedFile::fake()->create('selfie.png', 10, 'image/png'),
            'document_type' => 'National ID',
            'level' => 1,
            'full_name' => 'Test Identity',
            'date_of_birth' => '1990-01-02',
            'nationality' => 'Nigeria',
            'residential_address' => '123 Example Street',
        ]);

        $response
            ->assertAccepted()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.document_type', 'National ID');

        $verification = KycVerification::query()->where('user_id', $user->id)->firstOrFail();
        $this->assertSame([
            'full_name' => 'Test Identity',
            'date_of_birth' => '1990-01-02',
            'nationality' => 'Nigeria',
            'residential_address' => '123 Example Street',
        ], $verification->personal_info);
        $this->assertNotSame('Test Identity', $verification->getRawOriginal('personal_info'));
        Storage::disk('local')->assertExists($verification->document);
        Storage::disk('local')->assertExists($verification->document_back);
        Storage::disk('local')->assertExists($verification->selfie);

        $this->actingAs($user)->getJson('/api/kyc/status')
            ->assertOk()
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.level', 1);

        $this->actingAs($otherUser)->getJson('/api/kyc/status')
            ->assertOk()
            ->assertJsonPath('data', null);
    }

    public function test_passport_upload_does_not_require_a_back_image(): void
    {
        Storage::fake('local');
        Queue::fake();

        $this->actingAs(User::factory()->create())->post('/api/kyc/upload', [
            'document' => UploadedFile::fake()->create('passport.png', 10, 'image/png'),
            'selfie' => UploadedFile::fake()->create('selfie.png', 10, 'image/png'),
            'document_type' => 'Passport',
            'level' => 1,
            'full_name' => 'Test Identity',
            'date_of_birth' => '1990-01-02',
            'nationality' => 'Nigeria',
            'residential_address' => '123 Example Street',
        ])->assertAccepted();
    }

    public function test_existing_upload_clients_can_omit_optional_back_image_and_personal_details(): void
    {
        Storage::fake('local');
        Queue::fake();

        $this->actingAs(User::factory()->create())->post('/api/kyc/upload', [
            'document' => UploadedFile::fake()->create('national-id.png', 10, 'image/png'),
            'selfie' => UploadedFile::fake()->create('selfie.png', 10, 'image/png'),
            'document_type' => 'National ID',
            'level' => 1,
        ])->assertAccepted();
    }
}
