<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\MarketMakerBot;
use App\Models\MarketMakerBotLoadRun;
use Illuminate\Support\Str;

class MarketMakerBotLoadTestService
{
    public function __construct(private readonly MarketMakerQuoteEngine $quotes)
    {
    }

    public function run(int $botCount = 10, int $cyclesPerBot = 1): MarketMakerBotLoadRun
    {
        $startedAt = hrtime(true);
        $bots = MarketMakerBot::query()->limit($botCount)->get();
        $decisions = 0;
        $errors = 0;
        $errorSamples = [];
        $decisionLatencies = [];

        foreach ($bots as $bot) {
            for ($cycle = 0; $cycle < $cyclesPerBot; $cycle++) {
                $cycleStartedAt = hrtime(true);
                try {
                    $this->quotes->plan($bot);
                    $decisions++;
                    $decisionLatencies[] = max(0, (int) round((hrtime(true) - $cycleStartedAt) / 1_000_000));
                } catch (\Throwable $error) {
                    $errors++;
                    if (count($errorSamples) < 5) {
                        $errorSamples[] = [
                            'bot_uuid' => $bot->bot_uuid,
                            'type' => $error::class,
                            'message' => $error->getMessage(),
                        ];
                    }
                }
            }
        }

        $elapsedMs = max(1, (int) round((hrtime(true) - $startedAt) / 1_000_000));
        sort($decisionLatencies, SORT_NUMERIC);
        $decisionCount = count($decisionLatencies);
        $p50Index = max(0, (int) ceil($decisionCount * 0.50) - 1);
        $p95Index = max(0, (int) ceil($decisionCount * 0.95) - 1);

        return MarketMakerBotLoadRun::query()->create([
            'run_uuid' => (string) Str::uuid(),
            'scenario' => 'quote_storm_probe',
            'bot_count' => $bots->count(),
            'cycles_per_bot' => $cyclesPerBot,
            'status' => $errors === 0 ? 'PASS' : 'FAIL',
            'metrics' => [
                'decisions' => $decisions,
                'errors' => $errors,
                'elapsed_ms' => $elapsedMs,
                'p50_decision_latency_ms' => $decisionLatencies === [] ? 0 : $decisionLatencies[$p50Index],
                'p95_decision_latency_ms' => $decisionLatencies === [] ? 0 : $decisionLatencies[$p95Index],
                'retail_fairness_probe' => 'non_blocking_calculation_only',
            ],
            'metadata' => [
                'capacity_claim' => 'local_software_probe_not_exchange_scale',
                'error_samples' => $errorSamples,
            ],
            'started_at' => now(),
            'finished_at' => now(),
        ]);
    }
}
