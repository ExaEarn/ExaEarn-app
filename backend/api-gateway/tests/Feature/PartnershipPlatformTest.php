<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Jobs\SendPartnerEmail;
use App\Models\PartnerCompany;
use App\Models\PartnerShowcase;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

class PartnershipPlatformTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        Storage::fake('partnerships_quarantine');
        config(['partnerships.quarantine_disk'=>'partnerships_quarantine','listing.malware_scanner_connected'=>false]);
    }

    public function test_public_partnership_application_needs_no_account_and_prevents_recent_duplicates(): void
    {
        $payload = [
            'company_name'=>'Northstar Payments Ltd', 'website'=>'https://northstar.example', 'country'=>'Nigeria',
            'category'=>'Payments', 'contact_name'=>'Ada Example', 'contact_email'=>'ada@northstar.example',
            'contact_role'=>'Partnerships Lead', 'objectives'=>'Explore a payments integration for eligible merchants.',
            'commercial_proposal'=>'Commercial model to be discussed after initial review.', 'privacy_consent'=>'1',
        ];

        $response = $this->postJson('/api/v1/public/partnerships/applications', $payload)->assertAccepted();
        $response->assertJsonPath('data.status','application')->assertJsonPath('data.document_status','quarantined');
        $this->assertDatabaseHas('partner_applications',['reference'=>$response->json('data.reference'),'status'=>'application']);
        Queue::assertPushed(SendPartnerEmail::class);

        $this->postJson('/api/v1/public/partnerships/applications', $payload)->assertStatus(409);
    }

    public function test_public_directory_hides_unapproved_relationships(): void
    {
        $company=PartnerCompany::query()->create([
            'company_uuid'=>(string)Str::uuid(),'reference'=>'EXC-'.Str::upper(Str::random(9)),
            'name_encrypted'=>Crypt::encryptString('Confirmed Example Partner'),'name_hash'=>hash('sha256','confirmed-example'),
            'status'=>'active','source'=>'manual',
        ]);
        PartnerShowcase::query()->create(['company_id'=>$company->id,'category'=>'Technology','description'=>'Approved description pending public approval.','branding_permission'=>false,'publication_approved'=>false,'is_visible'=>false]);
        $this->getJson('/api/v1/public/partnerships/showcase')->assertOk()->assertJsonPath('data',[]);

        PartnerShowcase::query()->where('company_id',$company->id)->update(['branding_permission'=>true,'publication_approved'=>true,'is_visible'=>true]);
        $this->getJson('/api/v1/public/partnerships/showcase')->assertOk()->assertJsonPath('data.0.name','Confirmed Example Partner');
    }
}
