<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use App\Services\KycProviderService;
use App\Models\ExaPayOfflineReconciliationClaim;
use App\Models\ExaPayOfflineRedemption;
use App\Models\User;
use App\Services\ExaPay\Offline\OfflineReconciliationClaimService;
use App\Services\ExaPay\Offline\OfflineRedemptionService;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\DB;
use App\Services\ExaPay\Offline\ExaPayFinancialInvariantMonitor;
use App\Services\ExaPay\Offline\ExaPayReleaseGateService;
use App\Models\CareerApplication;
use App\Models\CareerDocument;
use App\Models\CareerTalentProfile;
use App\Services\CareerDocumentService;
use App\Models\PartnerApplication;
use App\Models\PartnerDocument;
use App\Services\PartnerDocumentService;
use App\Jobs\SendPartnerEmail;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('careers:prune', function (CareerDocumentService $documents) {
    CareerDocument::query()->whereNotNull('delete_after')->where('delete_after', '<=', now())->chunkById(100, function ($rows) use ($documents): void {
        foreach ($rows as $document) $documents->delete($document);
    });
    CareerTalentProfile::query()->where('delete_after', '<=', now())->chunkById(100, function ($profiles) use ($documents): void {
        foreach ($profiles as $profile) {
            foreach ($profile->documents as $document) $documents->delete($document);
            $profile->update(['full_name_encrypted'=>Crypt::encryptString('[deleted]'),'email_encrypted'=>Crypt::encryptString('[deleted]'),'email_hash'=>hash_hmac('sha256','expired-talent:'.$profile->id.':'.Str::random(24),(string)config('app.key')),'department_encrypted'=>null,'linkedin_encrypted'=>null,'portfolio_encrypted'=>null,'communication_consent'=>false,'consent_token_hash'=>hash('sha256',Str::random(64)),'consent_token_encrypted'=>null,'status'=>'expired','delete_after'=>null]);
        }
    });
    CareerApplication::query()->whereNull('deleted_at')->where('created_at','<=',now()->subDays((int)config('careers.application_retention_days',730)))->chunkById(100, function ($applications) use ($documents): void {
        foreach ($applications as $application) {
            foreach ($application->documents as $document) $documents->delete($document);
            $application->notes()->delete(); $application->evaluations()->delete(); $application->interviews()->delete();
            $application->update(['full_name_encrypted'=>Crypt::encryptString('[deleted]'),'name_hash'=>hash_hmac('sha256','expired-name:'.$application->id.':'.Str::random(24),(string)config('app.key')),'email_encrypted'=>Crypt::encryptString('[deleted]'),'email_hash'=>hash_hmac('sha256','expired-email:'.$application->id.':'.Str::random(24),(string)config('app.key')),'withdrawal_token_encrypted'=>null,'phone_encrypted'=>null,'cover_letter_encrypted'=>null,'experience_encrypted'=>null,'linkedin_encrypted'=>null,'github_encrypted'=>null,'portfolio_encrypted'=>null,'screening_answers_encrypted'=>null,'deleted_at'=>now(),'status'=>'archived']);
        }
    });
    $this->info('Expired recruitment documents and candidate personal data were removed.');
})->purpose('Enforce configured recruitment data-retention periods');

Artisan::command('partnerships:prune', function (PartnerDocumentService $documents) {
    PartnerDocument::query()->whereNotNull('delete_after')->where('delete_after','<=',now())->chunkById(100,function($rows)use($documents):void{foreach($rows as $document)$documents->delete($document);});
    PartnerApplication::query()->whereNull('deleted_at')->whereNotNull('retention_until')->where('retention_until','<=',now())->chunkById(100,function($rows)use($documents):void{foreach($rows as $application){foreach($application->documents as $document)$documents->delete($document);$application->update(['company_name_encrypted'=>Crypt::encryptString('[deleted]'),'company_name_hash'=>hash_hmac('sha256','expired-company:'.$application->id.':'.Str::random(24),(string)config('app.key')),'contact_name_encrypted'=>Crypt::encryptString('[deleted]'),'contact_email_encrypted'=>Crypt::encryptString('[deleted]'),'contact_email_hash'=>hash_hmac('sha256','expired-email:'.$application->id.':'.Str::random(24),(string)config('app.key')),'contact_role_encrypted'=>null,'contact_phone_encrypted'=>null,'objectives_encrypted'=>Crypt::encryptString('[deleted]'),'commercial_proposal_encrypted'=>null,'expected_volumes_encrypted'=>null,'integration_requirements_encrypted'=>null,'reference_key_encrypted'=>null,'reference_key_hash'=>hash('sha256',Str::random(64)),'deleted_at'=>now(),'status'=>'expired']);}});
    $this->info('Expired partnership documents and application personal data were removed.');
})->purpose('Enforce configured partnership data-retention periods');

Artisan::command('partnerships:renewal-reminders', function () {
    $contracts=DB::table('partner_contracts')->join('partner_companies','partner_companies.id','=','partner_contracts.company_id')->where('partner_contracts.status','signed')->whereBetween('partner_contracts.renewal_reminder_at',[now(),now()->addDays(7)])->select('partner_contracts.id','partner_contracts.company_id','partner_contracts.reference')->get();
    foreach($contracts as $contract){$application=PartnerApplication::query()->where('company_id',$contract->company_id)->whereNull('deleted_at')->latest()->first();if(!$application)continue;SendPartnerEmail::dispatch($application->id,$contract->company_id,'renewal','partner-renewal-'.$contract->id.'-'.hash('sha256',(string)$contract->reference),['{{contract}}'=>$contract->reference])->afterCommit();}
    $this->info('Partnership renewal notifications queued.');
})->purpose('Queue deduplicated notifications for upcoming partnership renewals');

Artisan::command('kyc:sandbox-check', function (KycProviderService $provider) {
    $this->info('Running KYC provider sandbox check...');

    $payload = [
        'document' => 'sandbox-document',
        'document_type' => 'passport',
        'selfie' => 'sandbox-selfie',
        'country' => 'NG',
    ];

    try {
        $doc = $provider->verifyDocument($payload);
        $face = $provider->verifyFace($payload);
        $dup = $provider->checkDuplicate($payload);
        $country = $provider->checkCountry($payload);
    } catch (\Throwable $e) {
        $this->error('KYC sandbox check failed: ' . $e->getMessage());
        return self::FAILURE;
    }

    $this->line('verifyDocument: ' . json_encode($doc, JSON_UNESCAPED_SLASHES));
    $this->line('verifyFace: ' . json_encode($face, JSON_UNESCAPED_SLASHES));
    $this->line('checkDuplicate: ' . json_encode($dup, JSON_UNESCAPED_SLASHES));
    $this->line('checkCountry: ' . json_encode($country, JSON_UNESCAPED_SLASHES));
    $this->info('KYC sandbox check completed.');

    return self::SUCCESS;
})->purpose('Run sandbox verification against configured KYC provider/fallback');

Artisan::command('exapay:offline-reconcile-pending {--limit=100} {--retry-limit=3} {--retry-delay=1}', function (
    OfflineReconciliationClaimService $claims,
    OfflineRedemptionService $redemptions,
) {
    if (!\App\Services\ExaPay\Offline\OfflineEnvironmentGuard::allowsSimulation()) {
        $this->error('Offline reconciliation recovery is only available in isolated test/staging environments.');
        return self::FAILURE;
    }

    $limit = min(500, max(1, (int) $this->option('limit')));
    $retryLimit = min(10, max(1, (int) $this->option('retry-limit')));
    $retryDelaySeconds = min(60, max(0, (int) $this->option('retry-delay')));
    $processed = 0;
    $failed = 0;
    if ((bool) config('exapay_offline.enabled')) {
        $pending = ExaPayOfflineReconciliationClaim::query()->where(function ($query): void {
            $query->whereIn('status', ['SUBMITTED', 'PENDING'])
                ->orWhere(function ($incomplete): void {
                    $incomplete->where('status', 'EVIDENCE_INCOMPLETE')
                        ->whereColumn('evidence_revision', '>', 'evaluated_evidence_revision');
                });
        })->orderBy('id')->limit($limit)->get();
        foreach ($pending as $claim) {
            $completed = false;
            for ($attempt = 1; $attempt <= $retryLimit && !$completed; $attempt++) {
                try {
                    $claims->evaluate(User::query()->findOrFail($claim->user_id), (string) $claim->claim_uuid);
                    $processed++;
                    $completed = true;
                } catch (\Throwable $exception) {
                    if ($attempt < $retryLimit && $retryDelaySeconds > 0) {
                        sleep($retryDelaySeconds);
                    }
                    Log::warning('ExaPay offline claim recovery attempt failed.', [
                        'claim_uuid' => $claim->claim_uuid,
                        'attempt' => $attempt,
                        'retry_limit' => $retryLimit,
                        'exception_class' => $exception::class,
                        'exception_code' => $exception instanceof \App\Domain\ExaPay\Offline\OfflinePaymentException
                            ? $exception->errorCode : null,
                    ]);
                }
            }
            if (!$completed) $failed++;
        }
    }

    $pendingRedemptions = ExaPayOfflineRedemption::query()->where('status', 'REDEMPTION_PENDING')->orderBy('id')->limit($limit)->get();
    foreach ($pendingRedemptions as $redemption) {
        $completed = false;
        for ($attempt = 1; $attempt <= $retryLimit && !$completed; $attempt++) {
            try {
                $redemptions->recover((string) $redemption->redemption_uuid);
                $processed++;
                $completed = true;
            } catch (\Throwable $exception) {
                if ($attempt < $retryLimit && $retryDelaySeconds > 0) {
                    sleep($retryDelaySeconds);
                }
                Log::warning('ExaPay offline redemption recovery attempt failed.', [
                    'redemption_uuid' => $redemption->redemption_uuid,
                    'attempt' => $attempt,
                    'retry_limit' => $retryLimit,
                    'exception_class' => $exception::class,
                    'exception_code' => $exception instanceof \App\Domain\ExaPay\Offline\OfflinePaymentException
                        ? $exception->errorCode : null,
                ]);
            }
        }
        if (!$completed) $failed++;
    }

    Log::info('ExaPay offline reconciliation recovery run completed.', [
        'processed' => $processed,
        'failed' => $failed,
        'limit' => $limit,
        'retry_limit' => $retryLimit,
    ]);
    $this->info("Processed {$processed} persisted offline recovery records; {$failed} remained unresolved.");
    return self::SUCCESS;
})->purpose('Resume isolated SIMUSDT offline evidence and inspect pending redemptions without reposting ledger credit');

Artisan::command('exapay:financial-invariant-check', function (ExaPayFinancialInvariantMonitor $monitor) {
    $result = $monitor->check();
    $this->line(json_encode([
        'passed' => $result['passed'],
        'as_of' => $result['as_of'],
        'accounting_conserved' => $result['snapshot']['accounting_conserved'] ?? null,
        'reserve_ledger_balanced' => $result['snapshot']['reserve_ledger_balanced'] ?? null,
        'device_output_estimate_matches_liability' => $result['snapshot']['device_output_estimate_matches_liability'] ?? null,
    ], JSON_UNESCAPED_SLASHES));
    return $result['passed'] ? self::SUCCESS : self::FAILURE;
})->purpose('Check isolated ExaPay SIMUSDT financial invariants and suspend issuance on a critical breach');

Artisan::command('exapay:release-gates', function (ExaPayReleaseGateService $gates) {
    $result = $gates->evaluate();
    $this->line(json_encode($result, JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT));
    return $result['real_money_pilot']['status'] === 'NO_GO'
        ? self::FAILURE
        : self::SUCCESS;
})->purpose('Report simulation and real-money ExaPay release gates without activation');
