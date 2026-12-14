<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\ExaLaunchAllocation;
use App\Models\ExaLaunchAuditEvent;
use App\Models\ExaLaunchLaunch;
use App\Models\ExaLaunchProject;
use App\Models\ExaLaunchToken;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class ExaLaunchService
{
    public function __construct(private readonly BlockchainService $blockchain)
    {
    }

    public function capabilities(): array
    {
        $protocols = $this->blockchain->isConfigured()
            ? ($this->blockchain->exaLaunchProtocols()['data'] ?? [])
            : [];
        return [
            'enabled' => (bool) config('exalaunch.enabled', true),
            'sandbox_enabled' => (bool) config('exalaunch.sandbox_enabled', true),
            'deployment_enabled' => (bool) config('exalaunch.deployment_enabled', false),
            'public_discovery_enabled' => (bool) config('exalaunch.public_discovery_enabled', false),
            'supported_networks' => array_values((array) config('exalaunch.supported_networks', [])),
            'launch_modes' => array_values((array) config('exalaunch.launch_modes', [])),
            'providers' => config('exalaunch.providers', []),
            'protocols' => $protocols,
        ];
    }

    public function projects(User $user): array
    {
        return ExaLaunchProject::query()
            ->where('owner_user_id', $user->id)
            ->with(['token.allocations', 'launches'])
            ->latest()
            ->get()
            ->all();
    }

    public function createProject(User $user, array $payload): ExaLaunchProject
    {
        $network = strtoupper((string) $payload['network']);
        $mode = strtoupper((string) $payload['mode']);
        if (!in_array($network, (array) config('exalaunch.supported_networks', []), true)) {
            throw new RuntimeException('The selected launch network is not supported.');
        }
        if (!in_array($mode, (array) config('exalaunch.launch_modes', []), true)) {
            throw new RuntimeException('The selected launch mode is not supported.');
        }
        if ($mode !== 'SANDBOX' && !(bool) config('exalaunch.deployment_enabled', false)) {
            throw new RuntimeException('Production launch configuration is not enabled.');
        }

        $supply = FinancialDecimal::normalize((string) $payload['supply']);
        $allocations = $this->normalizeAllocations($payload['allocations'] ?? [], $supply);

        return DB::transaction(function () use ($user, $payload, $network, $mode, $supply, $allocations): ExaLaunchProject {
            $slugBase = Str::slug((string) $payload['name']);
            $slug = $slugBase.'-'.strtolower(Str::random(6));
            $project = ExaLaunchProject::query()->create([
                'public_id' => (string) Str::uuid(),
                'owner_user_id' => $user->id,
                'name' => $payload['name'],
                'slug' => $slug,
                'status' => 'DRAFT',
                'network' => $network,
                'launch_mode' => $mode,
                'project_metadata' => [
                    'description' => $payload['description'] ?? null,
                    'category' => $payload['category'] ?? null,
                    'links' => $payload['links'] ?? [],
                ],
                'risk_flags' => ['DEPLOYMENT_DISABLED'],
            ]);

            $token = ExaLaunchToken::query()->create([
                'public_id' => (string) Str::uuid(),
                'project_id' => $project->id,
                'name' => $payload['name'],
                'symbol' => strtoupper((string) $payload['symbol']),
                'standard' => $network === 'SOLANA' ? 'SPL' : 'ERC-20',
                'total_supply' => $supply,
                'decimals' => (int) ($payload['decimals'] ?? 9),
                'status' => 'CONFIGURATION_DRAFT',
                'authorities' => $payload['authorities'] ?? [
                    'mint' => 'CONFIGURATION_REQUIRED',
                    'freeze' => 'CONFIGURATION_REQUIRED',
                    'metadata' => 'CONFIGURATION_REQUIRED',
                ],
                'metadata' => [
                    'description' => $payload['description'] ?? null,
                    'category' => $payload['category'] ?? null,
                    'links' => $payload['links'] ?? [],
                ],
            ]);

            foreach ($allocations as $allocation) {
                ExaLaunchAllocation::query()->create([
                    'token_id' => $token->id,
                    'name' => $allocation['name'],
                    'percentage' => $allocation['percentage'],
                    'quantity' => $allocation['quantity'],
                    'vesting' => $allocation['vesting'] ?? null,
                ]);
            }

            $this->audit($project, $user, 'exalaunch.project.created', [
                'network' => $network,
                'mode' => $mode,
                'deployment_enabled' => (bool) config('exalaunch.deployment_enabled', false),
            ]);

            return $project->load(['token.allocations', 'launches']);
        });
    }

    public function sandboxPreview(User $user, array $payload): array
    {
        if (!(bool) config('exalaunch.sandbox_enabled', true)) {
            throw new RuntimeException('ExaLaunch sandbox is disabled.');
        }
        $network = strtoupper((string) $payload['network']);
        $mode = strtoupper((string) $payload['mode']);
        if ($network !== 'SOLANA' || $mode !== 'SANDBOX') {
            throw new RuntimeException('Sandbox previews currently support Solana sandbox configuration only.');
        }
        $supply = FinancialDecimal::normalize((string) $payload['supply']);
        $allocations = $this->normalizeAllocations($payload['allocations'] ?? [], $supply);

        $preview = $this->blockchain->isConfigured()
            ? $this->blockchain->previewExaLaunch([
                'provider' => 'EXAEARN_SANDBOX',
                'network' => 'localnet',
                'token' => [
                    'name' => $payload['name'],
                    'symbol' => strtoupper((string) $payload['symbol']),
                    'supply' => $supply,
                ],
                'allocations' => $allocations,
            ])
            : [
                'environment' => 'LOCAL_SANDBOX',
                'mint_address' => null,
                'transaction_signature' => null,
            ];

        return [
            'preview_id' => (string) Str::uuid(),
            'owner_user_id' => $user->id,
            'network' => $network,
            'mode' => $mode,
            'token' => [
                'name' => $payload['name'],
                'symbol' => strtoupper((string) $payload['symbol']),
                'total_supply' => $supply,
                'decimals' => (int) ($payload['decimals'] ?? 9),
            ],
            'allocations' => $allocations,
            'environment' => $preview['environment'] ?? 'LOCAL_SANDBOX',
            'mint_address' => $preview['mint_address'] ?? null,
            'transaction_signature' => $preview['transaction_signature'] ?? null,
            'deployment_executed' => false,
        ];
    }

    public function tokenFactoryPreview(User $user, array $payload): array
    {
        if (!(bool) config('exalaunch.sandbox_enabled', true)) {
            throw new RuntimeException('ExaLaunch sandbox is disabled.');
        }
        $supply = FinancialDecimal::normalize((string) $payload['supply']);
        $allocations = $this->normalizeAllocations($payload['allocations'] ?? [], $supply);
        $preview = $this->blockchain->previewExaLaunchToken([
            'payer' => $payload['payer'],
            'mint' => $payload['mint'],
            'destination' => $payload['destination'],
            'supply' => $supply,
            'decimals' => (int) ($payload['decimals'] ?? 9),
            'mintAuthority' => $payload['mint_authority'],
            'freezeAuthority' => $payload['freeze_authority'] ?? null,
            'metadataUri' => $payload['metadata_uri'] ?? null,
            'mintRentLamports' => $payload['mint_rent_lamports'],
            'recentBlockhash' => $payload['recent_blockhash'],
        ]);

        return [
            'owner_user_id' => $user->id,
            'environment' => 'UNSIGNED_PREVIEW',
            'deployment_executed' => false,
            'submitted' => false,
            'signed' => false,
            'mint_address' => $preview['mint_address'] ?? null,
            'transaction_signature' => null,
            'unsigned_transaction' => $preview['unsigned_transaction'] ?? null,
            'instructions' => $preview['instructions'] ?? null,
            'allocations' => $allocations,
        ];
    }

    public function requestLaunch(User $user, ExaLaunchProject $project, array $payload): ExaLaunchLaunch
    {
        if ((int) $project->owner_user_id !== (int) $user->id) {
            abort(404);
        }
        if (!(bool) config('exalaunch.deployment_enabled', false)) {
            throw new RuntimeException('ExaLaunch deployment is not enabled.');
        }
        if (!$payload['idempotency_key']) {
            throw new RuntimeException('Idempotency-Key is required.');
        }

        return DB::transaction(function () use ($project, $payload, $user): ExaLaunchLaunch {
            $existing = ExaLaunchLaunch::query()->where('idempotency_key', $payload['idempotency_key'])->first();
            if ($existing) {
                return $existing;
            }
            $token = $project->token()->firstOrFail();
            $launch = ExaLaunchLaunch::query()->create([
                'public_id' => (string) Str::uuid(),
                'project_id' => $project->id,
                'token_id' => $token->id,
                'provider' => (string) $payload['provider'],
                'status' => 'BLOCKED',
                'configuration' => $payload['configuration'] ?? [],
                'provider_response' => ['reason' => 'deployment_not_enabled'],
                'idempotency_key' => $payload['idempotency_key'],
            ]);
            $this->audit($project, $user, 'exalaunch.launch.blocked', [
                'provider' => $payload['provider'],
                'reason' => 'deployment_not_enabled',
            ]);
            return $launch;
        });
    }

    private function normalizeAllocations(array $allocations, string $supply): array
    {
        if (!$allocations) {
            throw new RuntimeException('At least one token allocation is required.');
        }
        $total = '0';
        $normalized = [];
        foreach ($allocations as $allocation) {
            $name = trim((string) ($allocation['name'] ?? ''));
            $percentage = FinancialDecimal::normalize((string) ($allocation['percentage'] ?? '0'), 4);
            if ($name === '' || FinancialDecimal::compare($percentage, '0', 4) <= 0) {
                throw new RuntimeException('Each allocation requires a name and positive percentage.');
            }
            $total = FinancialDecimal::add($total, $percentage, 4);
            $quantity = FinancialDecimal::mul($supply, FinancialDecimal::div($percentage, '100', 4), 18);
            $normalized[] = [
                'name' => $name,
                'percentage' => $percentage,
                'quantity' => $quantity,
                'vesting' => $allocation['vesting'] ?? null,
            ];
        }
        if (FinancialDecimal::compare($total, '100', 4) !== 0) {
            throw new RuntimeException('Token allocations must reconcile to 100%.');
        }
        return $normalized;
    }

    private function audit(ExaLaunchProject $project, User $actor, string $action, array $metadata): void
    {
        ExaLaunchAuditEvent::query()->create([
            'project_id' => $project->id,
            'actor_user_id' => $actor->id,
            'action' => $action,
            'metadata' => $metadata,
        ]);
    }
}
