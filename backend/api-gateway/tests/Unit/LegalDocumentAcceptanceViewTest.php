<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Models\LegalDocument;
use App\Models\LegalDocumentVersion;
use App\Services\LegalDocumentService;
use Tests\TestCase;

final class LegalDocumentAcceptanceViewTest extends TestCase
{
    public function test_acceptance_view_preserves_document_version_region_and_effective_date(): void
    {
        $document = (new LegalDocument())->forceFill(['slug' => 'terms', 'title' => 'Terms of Service']);
        $version = (new LegalDocumentVersion())->forceFill([
            'id' => 42,
            'document_id' => 7,
            'version' => 'v2',
            'region_code' => 'NG',
            'effective_at' => '2026-12-01 00:00:00',
            'material_change' => true,
        ]);
        $version->setRelation('document', $document);

        $result = (new LegalDocumentService())->acceptanceView($version);

        self::assertSame(42, $result['id']);
        self::assertSame('terms', $result['slug']);
        self::assertSame('v2', $result['version']);
        self::assertSame('NG', $result['region_code']);
        self::assertTrue($result['material_change']);
        self::assertNotNull($result['effective_at']);
    }
}
