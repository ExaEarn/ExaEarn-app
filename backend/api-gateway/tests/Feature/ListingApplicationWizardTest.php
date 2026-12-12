<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ListingApplicationWizardTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['listing.require_approved_kyb_for_listing_submission' => false]);
    }

    public function test_empty_draft_has_real_completion_and_complete_draft_can_submit_on_solana(): void
    {
        $user = User::factory()->create();
        $organization = $this->actingAs($user)->postJson('/api/listing/organizations', [
            'legal_name' => 'Atlas Protocol Ltd',
            'project_name' => 'Atlas Protocol',
            'jurisdiction' => 'Nigeria',
            'website' => 'https://atlas.example',
            'business_email' => 'listing@atlas.example',
        ])->assertCreated()->json('data');

        $empty = $this->actingAs($user)->postJson("/api/listing/organizations/{$organization['id']}/applications", [
            'idempotency_key' => 'wizard-empty',
            'application_type' => 'NEW_TOKEN_LISTING',
        ])->assertCreated();
        $this->assertSame(0, $empty->json('data.progress_percent'));

        $payload = $this->completePayload();
        $complete = $this->actingAs($user)->postJson("/api/listing/organizations/{$organization['id']}/applications", $payload)
            ->assertOk()
            ->assertJsonPath('data.progress_percent', 100);
        $reference = $complete->json('data.reference');

        $this->actingAs($user)->postJson("/api/listing/applications/{$reference}/submit", [
            'authorized_declaration' => true,
        ])->assertAccepted()->assertJsonPath('data.application_status', 'SUBMITTED');

        $this->actingAs($user)->postJson("/api/listing/applications/{$reference}/submit", [
            'authorized_declaration' => true,
        ])->assertStatus(422);
    }

    private function completePayload(): array
    {
        return [
            'idempotency_key' => 'wizard-empty',
            'application_type' => 'NEW_TOKEN_LISTING',
            'project_information' => [
                'legal_name' => 'Atlas Protocol Ltd', 'project_name' => 'Atlas Protocol', 'jurisdiction' => 'Nigeria',
                'registration_number' => 'RC-123456', 'website' => 'https://atlas.example', 'business_email' => 'listing@atlas.example',
                'authorized_representative' => 'Jane Doe', 'contact' => 'Jane Doe <listing@atlas.example>',
                'name' => 'Atlas Protocol', 'description' => 'A transparent protocol.', 'vision' => 'Open market infrastructure.',
                'category' => 'DEFI', 'utility' => 'Settlement and governance.', 'team' => 'Experienced distributed team.',
                'roadmap' => 'Public development roadmap.',
            ],
            'asset_information' => ['name' => 'Atlas Token', 'symbol' => 'ATLAS', 'asset_type' => 'TOKEN', 'description' => 'Protocol token.', 'utility' => 'Governance and settlement.'],
            'blockchain_information' => [
                'network' => 'SOLANA', 'token_standard' => 'SPL',
                'contract_address' => 'So11111111111111111111111111111111111111112',
                'explorer_url' => 'https://solscan.io/token/So11111111111111111111111111111111111111112',
                'decimals' => 9, 'supported_networks' => ['SOLANA'],
            ],
            'tokenomics' => [
                'maximum_supply' => '1000000000', 'total_supply' => '1000000000', 'circulating_supply' => '250000000',
                'allocations' => [['id' => 'community', 'name' => 'Community', 'percentage' => '100', 'vesting' => '12 months']],
                'vesting_schedule' => 'Twelve-month linear vesting.',
            ],
            'technology' => [
                'repository' => 'https://github.com/example/atlas', 'documentation_url' => 'https://docs.atlas.example',
                'audit_provider' => 'Independent auditor', 'audit_status' => 'COMPLETED',
            ],
            'security' => [
                'known_incidents' => 'NO', 'incident_explanation' => 'No incidents.', 'audit_reports' => ['https://audit.example/report.pdf'],
            ],
            'legal_compliance' => [
                'operating_jurisdictions' => ['Nigeria'], 'regulatory_status' => 'PENDING_REVIEW',
                'authorized_representative_declaration' => true,
            ],
            'market_community' => ['website' => 'https://atlas.example', 'community_size' => 1000],
            'liquidity' => [
                'market_maker' => 'Institutional market maker', 'proposed_liquidity' => '100000',
                'expected_depth' => 'At least 50,000 USDT at 1%',
                'requested_pairs' => ['ATLAS/USDT'], 'listing_type' => 'STANDARD',
            ],
            'listing_request' => ['declaration' => true, 'requested_pairs' => ['ATLAS/USDT'], 'listing_type' => 'STANDARD'],
        ];
    }
}
