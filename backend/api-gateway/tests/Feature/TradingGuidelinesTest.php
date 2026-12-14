<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\Permission;
use App\Models\Role;
use App\Models\TradingGuidelineRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TradingGuidelinesTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_guideline_apis_expose_only_current_authorized_content(): void
    {
        $author = $this->admin();
        $reviewer = $this->admin();
        $this->article($author, $reviewer, [
            'slug' => 'approved-guide',
            'title' => 'Older approved guide',
            'version' => 'v0',
            'effective_at' => now()->subDay(),
        ]);
        $this->article($author, $reviewer, ['slug' => 'approved-guide', 'title' => 'Approved guide']);
        $this->article($author, null, ['slug' => 'draft-guide', 'publication_status' => 'DRAFT']);
        $this->article($author, $reviewer, ['slug' => 'future-guide', 'effective_at' => now()->addDay()]);
        $this->article($author, $reviewer, ['slug' => 'french-guide', 'language' => 'fr']);
        $this->record($author, $reviewer, [
            'resource_type' => 'announcement',
            'slug' => 'expired-announcement',
            'version' => 'v1',
            'title' => 'Expired',
            'payload' => ['body' => 'No longer current.', 'expiresAt' => now()->subMinute()->toISOString()],
        ]);

        $this->getJson('/api/v1/trading-guidelines/articles?language=en')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.slug', 'approved-guide');
        $this->getJson('/api/v1/trading-guidelines/search?q=approved&language=en')
            ->assertOk()
            ->assertJsonPath('data.0.slug', 'approved-guide');
        $this->getJson('/api/v1/trading-guidelines/articles/approved-guide?language=fr')->assertNotFound();
        $this->getJson('/api/v1/trading-guidelines/announcements?language=en')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_acknowledgment_is_authenticated_current_versioned_and_idempotent(): void
    {
        $author = $this->admin();
        $reviewer = $this->admin();
        $article = $this->article($author, $reviewer, [
            'slug' => 'required-guideline',
            'version' => 'v2',
            'acknowledgment_required' => true,
        ]);
        $user = User::factory()->create();
        $payload = ['slug' => $article->slug, 'language' => 'en', 'version' => 'v2', 'accepted' => true];

        $this->postJson('/api/v1/trading-guidelines/acknowledgments', $payload)->assertUnauthorized();
        $first = $this->actingAs($user)->postJson('/api/v1/trading-guidelines/acknowledgments', $payload)
            ->assertOk()
            ->assertJsonPath('data.status', 'accepted')
            ->json('data');
        $second = $this->actingAs($user)->postJson('/api/v1/trading-guidelines/acknowledgments', $payload)
            ->assertOk()
            ->json('data');

        $this->assertSame($first['acknowledgmentId'], $second['acknowledgmentId']);
        $this->assertSame($first['acceptedAt'], $second['acceptedAt']);
        $this->assertDatabaseCount('trading_guideline_acknowledgments', 1);
        $this->article($author, $reviewer, [
            'slug' => 'required-guideline',
            'version' => 'v3',
            'acknowledgment_required' => true,
        ]);
        $this->actingAs($user)->postJson('/api/v1/trading-guidelines/acknowledgments', [
            ...$payload,
            'version' => 'v2',
        ])->assertNotFound();
    }

    public function test_guideline_feedback_is_authenticated_and_upserted(): void
    {
        $author = $this->admin();
        $reviewer = $this->admin();
        $article = $this->article($author, $reviewer, ['slug' => 'feedback-guide', 'version' => 'v1']);
        $user = User::factory()->create();
        $url = "/api/v1/trading-guidelines/articles/{$article->slug}/feedback";

        $this->postJson($url, ['language' => 'en', 'version' => 'v1', 'helpful' => true])->assertUnauthorized();
        $this->actingAs($user)->postJson($url, ['language' => 'en', 'version' => 'v1', 'helpful' => true])->assertOk();
        $this->actingAs($user)->postJson($url, ['language' => 'en', 'version' => 'v1', 'helpful' => false])->assertOk();
        $this->assertDatabaseCount('trading_guideline_feedback', 1);
        $this->assertDatabaseHas('trading_guideline_feedback', [
            'user_id' => $user->id,
            'guideline_record_id' => $article->id,
            'helpful' => false,
        ]);
    }

    public function test_fee_schedules_and_merchant_requirements_respect_applicability(): void
    {
        $author = $this->admin();
        $reviewer = $this->admin();
        $this->record($author, $reviewer, [
            'resource_type' => 'fee_schedule',
            'slug' => 'p2p-fees',
            'language' => 'en',
            'title' => 'P2P fee schedule',
            'version' => 'v1',
            'applicable_modes' => ['p2p'],
            'jurisdictions' => ['CA'],
            'payload' => [
                'fees' => [['name' => 'Maker fee', 'amount' => '0.1%', 'currency' => 'USDT', 'basis' => 'trade value']],
                'limits' => [['name' => 'Order amount', 'minimum' => '10', 'maximum' => '1000', 'currency' => 'USDT']],
            ],
        ]);
        $this->record($author, $reviewer, [
            'resource_type' => 'merchant_requirements',
            'slug' => 'verified-merchant',
            'language' => 'en',
            'title' => 'Verified merchant requirements',
            'version' => 'v1',
            'merchant_categories' => ['verified'],
            'jurisdictions' => ['CA'],
            'payload' => ['requirements' => [['title' => 'Account review', 'description' => 'Complete the applicable account review.']]],
        ]);

        $this->getJson('/api/v1/trading-guidelines/fees-and-limits?language=en&mode=express&jurisdiction=CA')
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/trading-guidelines/fees-and-limits?language=en&mode=p2p&jurisdiction=CA')
            ->assertOk()
            ->assertJsonPath('data.0.slug', 'p2p-fees')
            ->assertJsonFragment(['amount' => '0.1%']);
        $this->getJson('/api/v1/trading-guidelines/merchant-requirements?language=en&category=verified&jurisdiction=CA')
            ->assertOk()
            ->assertJsonPath('data.0.slug', 'verified-merchant')
            ->assertJsonFragment(['title' => 'Account review']);
        $this->getJson('/api/v1/trading-guidelines/merchant-requirements?language=en&category=unverified&jurisdiction=CA')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_author_cannot_publish_own_draft_and_reviewer_can(): void
    {
        $writer = $this->admin(['trading_guidelines.manage', 'trading_guidelines.authorize']);
        $reviewer = $this->admin(['trading_guidelines.authorize']);
        $payload = [
            'resourceType' => 'article',
            'slug' => 'reviewed-guide',
            'categoryId' => 'p2p-trading',
            'language' => 'en',
            'title' => 'Reviewed guide',
            'summary' => 'Approved summary',
            'payload' => ['sections' => [['heading' => 'Before trading', 'paragraphs' => ['Review the order.']]]],
            'version' => 'v1',
        ];

        $record = $this->actingAs($writer)->postJson('/api/admin/v1/trading-guidelines/records', $payload)
            ->assertCreated()
            ->json('data');
        $this->actingAs($writer)->postJson("/api/admin/v1/trading-guidelines/records/{$record['id']}/authorize", [
            'approved' => true,
            'reviewReference' => 'review-123',
        ])->assertForbidden();
        $this->actingAs($reviewer)->postJson("/api/admin/v1/trading-guidelines/records/{$record['id']}/authorize", [
            'approved' => true,
            'reviewReference' => 'review-123',
        ])->assertOk()->assertJsonPath('data.publicationStatus', 'published');
        $this->getJson('/api/v1/trading-guidelines/articles?language=en')
            ->assertOk()
            ->assertJsonFragment(['slug' => 'reviewed-guide']);
    }

    private function article(Admin $author, ?Admin $reviewer, array $overrides = []): TradingGuidelineRecord
    {
        return $this->record($author, $reviewer, array_merge([
            'resource_type' => 'article',
            'slug' => 'guide-'.str()->random(8),
            'category_id' => 'p2p-trading',
            'language' => 'en',
            'title' => 'Guideline article',
            'summary' => 'Approved summary.',
            'payload' => ['sections' => [['heading' => 'Guidance', 'paragraphs' => ['Use the live order.']]]],
            'version' => 'v1',
            'publication_status' => 'PUBLISHED',
            'effective_at' => now()->subMinute(),
            'applicable_modes' => ['p2p'],
            'merchant_categories' => null,
            'jurisdictions' => null,
            'acknowledgment_required' => false,
        ], $overrides));
    }

    private function record(Admin $author, ?Admin $reviewer, array $attributes): TradingGuidelineRecord
    {
        return TradingGuidelineRecord::query()->create(array_merge([
            'publication_status' => 'PUBLISHED',
            'effective_at' => now()->subMinute(),
            'created_by_admin_id' => $author->id,
            'authorized_by_admin_id' => $reviewer?->id,
            'authorized_at' => $reviewer ? now()->subMinute() : null,
        ], $attributes));
    }

    private function admin(array $permissions = []): Admin
    {
        $role = Role::create(['name' => 'guideline-admin-'.str()->random(8)]);
        foreach ($permissions as $permission) {
            $model = Permission::query()->firstOrCreate(['name' => $permission]);
            $role->permissions()->attach($model->id);
        }

        return Admin::create([
            'name' => 'Guideline Admin',
            'email' => 'guideline-admin-'.str()->random(8).'@exaearn.test',
            'password' => 'password',
            'status' => 'active',
            'role_id' => $role->id,
            'two_factor_enabled' => true,
        ]);
    }
}
