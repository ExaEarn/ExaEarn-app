<?php

declare(strict_types=1);

namespace App\Services\ExaPay\Offline;

use App\Models\ExaPayOfflineSecurityControl;
use App\Services\SreObservabilityService;
use Illuminate\Support\Facades\Log;

final class ExaPayFinancialInvariantMonitor
{
    public function __construct(
        private readonly OfflineExposureService $exposure,
        private readonly SreObservabilityService $observability,
    ) {
    }

    public function check(): array
    {
        $snapshot = $this->exposure->snapshot();
        $passed = (bool) $snapshot['accounting_conserved']
            && (bool) $snapshot['reserve_ledger_balanced']
            && (bool) $snapshot['device_output_estimate_matches_liability'];

        if (!$passed) {
            $this->observability->triggerAlert(
                'exapay.financial_invariant_breach',
                'CRITICAL',
                [
                    'as_of' => $snapshot['as_of'],
                    'accounting_conserved' => $snapshot['accounting_conserved'],
                    'reserve_ledger_balanced' => $snapshot['reserve_ledger_balanced'],
                    'device_output_estimate_matches_liability' => $snapshot['device_output_estimate_matches_liability'],
                ],
                'canonical-ledger',
                'exapay-offline',
            );
            Log::critical('ExaPay financial invariant breach detected.', [
                'correlation_id' => (string) (request()?->header('X-Correlation-ID') ?? 'SCHEDULED_MONITOR'),
                'simulation_only' => true,
                'accounting_conserved' => $snapshot['accounting_conserved'],
                'reserve_ledger_balanced' => $snapshot['reserve_ledger_balanced'],
                'device_output_estimate_matches_liability' => $snapshot['device_output_estimate_matches_liability'],
            ]);

            $control = ExaPayOfflineSecurityControl::query()->whereKey(1)->lockForUpdate()->first();
            if ($control && !$control->issuance_suspended) {
                $control->issuance_suspended = true;
                $control->trust_epoch = (int) $control->trust_epoch + 1;
                $control->suspension_reason = 'financial_invariant_breach';
                $control->save();
            }
        }

        return [
            'passed' => $passed,
            'as_of' => $snapshot['as_of'],
            'snapshot' => $snapshot,
        ];
    }
}
