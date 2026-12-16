<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\LegalDocument;
use App\Models\LegalDocumentVersion;
use App\Models\User;
use App\Models\UserLegalConsent;
use Illuminate\Support\Facades\DB;

class LegalDocumentService
{
    public function current(string $slug, string $region = 'GLOBAL'): ?LegalDocumentVersion
    {
        $region = strtoupper($region);
        return LegalDocumentVersion::query()->with('document')
            ->whereHas('document', fn ($q) => $q->where('slug', $slug)->where('is_active', true))
            ->where('status', 'PUBLISHED')->whereNotNull('published_at')
            ->where(fn ($q) => $q->whereNull('effective_at')->orWhere('effective_at', '<=', now()))
            ->whereIn('region_code', array_values(array_unique([$region, 'GLOBAL'])))
            ->orderByRaw('CASE WHEN region_code = ? THEN 0 ELSE 1 END', [$region])
            ->orderByDesc('effective_at')->orderByDesc('published_at')->first();
    }

    public function latestForDisplay(LegalDocument $document, string $region = 'GLOBAL'): ?LegalDocumentVersion
    {
        $current = $this->current($document->slug, $region);
        if ($current) return $current;
        return $document->versions()->whereIn('status', ['REVIEW_DRAFT', 'PENDING_LEGAL_REVIEW', 'LEGALLY_REVIEWED', 'APPROVED_FOR_PUBLICATION', 'SCHEDULED'])
            ->whereIn('region_code', array_values(array_unique([strtoupper($region), 'GLOBAL'])))
            ->orderByRaw('CASE WHEN region_code = ? THEN 0 ELSE 1 END', [strtoupper($region)])
            ->orderByDesc('created_at')->first();
    }

    public function requiredForRegistration(string $region = 'GLOBAL'): array
    {
        return $this->currentRequired($region, 'required_for_registration');
    }

    public function requiredForLogin(User $user, string $region = 'GLOBAL'): array
    {
        return array_values(array_filter(
            $this->currentRequired($region, 'requires_login_acceptance'),
                fn (array $item) => !UserLegalConsent::query()->where('user_id', $user->id)
                ->where('consent_type', 'LEGAL_DOCUMENT:'.$item['slug'])->where('legal_document_version_id', $item['id'])->exists(),
        ));
    }

    public function currentRequired(string $region, string $flag): array
    {
        $documents = LegalDocument::query()->where('is_active', true)->orderBy('category')->orderBy('title')->get();
        $result = [];
        foreach ($documents as $document) {
            $version = $this->current($document->slug, $region);
            if (!$version || !$version->{$flag}) continue;
            $result[] = $this->acceptanceView($version);
        }
        return $result;
    }

    public function acceptanceView(LegalDocumentVersion $version): array
    {
        return [
            'id' => $version->id, 'document_id' => $version->document_id,
            'slug' => $version->document?->slug, 'title' => $version->document?->title,
            'version' => $version->version, 'region_code' => $version->region_code,
            'effective_at' => $version->effective_at?->toIso8601String(),
            'material_change' => (bool) $version->material_change,
        ];
    }

    public function recordAcceptances(User $user, array $versions, string $region, string $source, ?string $ip, ?string $agent): void
    {
        $ipHash = $ip ? hash('sha256', $ip) : null;
        $agentHash = $agent ? hash('sha256', $agent) : null;
        DB::transaction(function () use ($user, $versions, $region, $source, $ipHash, $agentHash): void {
            foreach ($versions as $version) {
                UserLegalConsent::query()->firstOrCreate(
                    ['user_id' => $user->id, 'consent_type' => 'LEGAL_DOCUMENT:'.$version->document?->slug, 'document_version' => $version->version],
                    [
                        'legal_document_version_id' => $version->id, 'region_code' => strtoupper($region),
                        'accepted_at' => now(), 'ip_address_hash' => $ipHash, 'user_agent_hash' => $agentHash,
                        'context' => ['source' => $source, 'document_slug' => $version->document?->slug, 'document_title' => $version->document?->title],
                    ],
                );
            }
        });
    }

    public function publishScheduled(): int
    {
        $due = LegalDocumentVersion::query()->where('status', 'SCHEDULED')->whereNotNull('effective_at')->where('effective_at', '<=', now())->get();
        foreach ($due as $version) {
            DB::transaction(function () use ($version): void {
                LegalDocumentVersion::query()->where('document_id', $version->document_id)->where('region_code', $version->region_code)
                    ->where('status', 'PUBLISHED')->where('id', '<>', $version->id)->update(['status' => 'ARCHIVED', 'updated_at' => now()]);
                $version->update(['status' => 'PUBLISHED', 'published_at' => now()]);
                DB::table('legal_audit_events')->insert([
                    'legal_document_version_id' => $version->id, 'admin_id' => null,
                    'event' => 'legal.publication.effective',
                    'metadata' => json_encode(['scheduled' => true, 'region_code' => $version->region_code], JSON_THROW_ON_ERROR),
                    'created_at' => now(), 'updated_at' => now(),
                ]);
            });
        }
        return $due->count();
    }
}
