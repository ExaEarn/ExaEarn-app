<?php

namespace App\Providers;

use App\Domain\Staking\Contracts\SecureSignerInterface;
use App\Domain\Staking\Services\HttpSecureSigner;
use App\Contracts\NftMediaStorageProviderInterface;
use App\Contracts\MalwareScannerInterface;
use App\Models\ActivityLog;
use App\Models\Admin;
use App\Models\AutoTradingStrategy;
use App\Models\DeviceToken;
use App\Models\Giftcard;
use App\Models\Nft;
use App\Models\Notification;
use App\Models\TradingSignal;
use App\Models\User;
use App\Models\UserAsset;
use App\Models\Wallet;
use App\Policies\AutoTradingStrategyPolicy;
use App\Policies\DeviceTokenPolicy;
use App\Policies\NotificationPolicy;
use App\Policies\TradingSignalPolicy;
use App\Services\PortfolioService;
use App\Services\NftLocalMediaStorageProvider;
use App\Services\NotConnectedMalwareScanner;
use App\Services\RealtimeStreamService;
use App\Services\ReferralService;
use App\Services\RewardEngineService;
use App\Services\Spot\BinanceSpotVenueAdapter;
use App\Services\Spot\ExternalSpotVenue;
use App\Support\StagingSafety;
use App\Services\Custody\DevelopmentSigningProvider;
use App\Services\Custody\RemoteSigningProvider;
use App\Services\Custody\AwsKmsSigningProvider;
use App\Services\Custody\SigningProviderInterface;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(SigningProviderInterface::class, function ($app): SigningProviderInterface {
            return match ((string) config('custody.signing.provider', 'development_local')) {
                'development_local' => $app->make(DevelopmentSigningProvider::class),
                'external_signer' => $app->make(RemoteSigningProvider::class),
                'mpc' => $app->make(\App\Services\Custody\MpcSigningProvider::class),
                'kms' => $app->make(AwsKmsSigningProvider::class),
                default => throw new \RuntimeException('Configured custody signing provider is not implemented.'),
            };
        });
        $this->app->bind(\App\Services\ExaPay\Offline\OfflineIssuerSigningProvider::class, \App\Services\ExaPay\Offline\ConfiguredOpenSslIssuerSigningProvider::class);
        $this->app->bind(\App\Services\ExaPay\Offline\ExaPayKmsSigningInterface::class, \App\Services\ExaPay\Offline\UnsupportedExaPayKmsSigningProvider::class);
        $this->app->bind(\App\Services\ExaPay\Offline\OfflineValueIssuer::class, \App\Services\ExaPay\Offline\MockOfflineValueIssuer::class);
        $this->app->bind(\App\Services\ExaPay\Offline\OfflineDeviceAttestationVerifier::class, \App\Services\ExaPay\Offline\KeyBoundOfflineDeviceAttestationVerifier::class);
        $this->app->bind(\App\Services\ExaPay\Offline\OfflineSecureDeviceAdapter::class, \App\Services\ExaPay\Offline\UnsupportedOfflineSecureDeviceAdapter::class);
        $this->app->bind(SecureSignerInterface::class, HttpSecureSigner::class);
        $this->app->bind(ExternalSpotVenue::class, BinanceSpotVenueAdapter::class);
        $this->app->bind(NftMediaStorageProviderInterface::class, NftLocalMediaStorageProvider::class);
        $this->app->bind(MalwareScannerInterface::class, NotConnectedMalwareScanner::class);
        $this->app->bind(\App\Services\P2PService::class, function ($app) {
            require_once app_path('Services/P2PService.php');
            return new \App\Services\P2PService(
                $app->make(\App\Services\BlockchainService::class),
                $app->make(\App\Services\LedgerService::class),
                $app->make(\App\Services\BalanceProjectionService::class),
                $app->make(\App\Domain\P2P\Services\P2PEscrowService::class),
                $app->make(\App\Domain\P2P\Services\P2PRiskEngine::class),
                $app->make(\App\Domain\P2P\Services\P2PReputationService::class),
                $app->make(\App\Domain\P2P\Services\P2POrderEventService::class),
                $app->make(\App\Domain\P2P\Services\CounterpartyRestrictionService::class),
                $app->make(\App\Services\PaymentMethodRegistryService::class),
            );
        });
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        StagingSafety::validateStartup();
        StagingSafety::assertWorkerAllowed($_SERVER['argv'] ?? []);
        $realMoney = (array) config('exapay_offline.real_money_pilot', []);
        if (($realMoney['activated'] ?? false) === true) {
            $required = [
                'independent_hardware_security_assessment',
                'audited_financial_integration',
                'approved_issuer_safeguarding',
                'regulatory_authorization',
                'consumer_protection_approved',
                'dr_tested',
                'restricted_pilot_approved',
            ];
            foreach ($required as $requirement) {
                if (($realMoney[$requirement] ?? false) !== true) {
                    throw new \RuntimeException('ExaPay real-money pilot activation blocked: the independently authorized release checklist is incomplete.');
                }
            }
            if (!in_array(strtolower((string) env('APP_ENV')), ['production'], true)
                || !in_array(strtolower((string) env('EXAPAY_REAL_MONEY_RELEASE_APPROVAL_ENV')), ['production'], true)) {
                throw new \RuntimeException('ExaPay real-money pilot activation requires an independently approved production release.');
            }
            throw new \RuntimeException('ExaPay real-money offline payments remain implementation-blocked and cannot be activated.');
        }
        $deploymentEnv = strtolower((string) env('VERCEL_ENV', env('APP_DEPLOYMENT_ENV', '')));
        if (in_array($deploymentEnv, ['production', 'prod'], true) && app()->environment('local', 'development', 'testing')) {
            throw new \RuntimeException('Unsafe production deployment configuration: development authentication environment is enabled. Set APP_ENV=production before deploying.');
        }
        // Register policies
        Gate::policy(Notification::class, NotificationPolicy::class);
        Gate::policy(DeviceToken::class, DeviceTokenPolicy::class);
        Gate::policy(TradingSignal::class, TradingSignalPolicy::class);
        Gate::policy(AutoTradingStrategy::class, AutoTradingStrategyPolicy::class);
        Gate::define('viewAllLogs', fn ($user, string $class = ActivityLog::class): bool => $user instanceof Admin || ($user instanceof User && $user->role === 'admin'));
        Gate::define('viewAdminLogs', fn ($user, string $class = ActivityLog::class): bool => $user instanceof Admin || ($user instanceof User && $user->role === 'admin'));
        // Referral codes are safe to ensure from the user model event.
        // Wallet provisioning is handled explicitly by UserInitializationService.
        User::created(function (User $user) {
            try {
                /** @var ReferralService $referralService */
                $referralService = app(ReferralService::class);
                $referralService->ensureReferralCode($user);
            } catch (\Throwable $e) {
                Log::error('Failed to ensure referral code for user', [
                    'user_id' => $user->id,
                    'error' => $e->getMessage(),
                ]);
            }
        });

        try {
            if (Schema::hasTable('reward_activities')) {
                /** @var RewardEngineService $rewardEngine */
                $rewardEngine = app(RewardEngineService::class);
                $rewardEngine->syncActivities();
            }
        } catch (\Throwable $e) {
            Log::warning('Reward activity synchronization skipped during application bootstrap.', [
                'error' => $e->getMessage(),
            ]);
        }

        $invalidatePortfolio = static function ($model): void {
            try {
                $userId = $model->user_id ?? $model->owner_user_id ?? null;
                if (! $userId) {
                    return;
                }

                /** @var PortfolioService $portfolioService */
                $portfolioService = app(PortfolioService::class);
                $portfolioService->invalidateCache((int) $userId);

                try {
                    $portfolio = $portfolioService->getUserPortfolioValue((int) $userId);

                    /** @var RealtimeStreamService $streamService */
                    $streamService = app(RealtimeStreamService::class);
                    $streamService->publishPayload(config('streaming.portfolio_channel', 'portfolio_updates'), [
                        'event' => 'portfolio:update',
                        'user_id' => $userId,
                        'timestamp' => now()->toIso8601String(),
                        'data' => $portfolio,
                    ]);
                } catch (\Throwable $innerException) {
                    Log::warning('Failed to publish portfolio update', [
                        'user_id' => $userId,
                        'error' => $innerException->getMessage(),
                    ]);
                }
            } catch (\Throwable $e) {
                Log::warning('Portfolio cache invalidation failed', [
                    'model' => get_class($model),
                    'error' => $e->getMessage(),
                ]);
            }
        };

        UserAsset::saved($invalidatePortfolio);
        UserAsset::deleted($invalidatePortfolio);
        Wallet::saved($invalidatePortfolio);
        Wallet::deleted($invalidatePortfolio);
        Giftcard::saved($invalidatePortfolio);
        Giftcard::deleted($invalidatePortfolio);
        Nft::saved($invalidatePortfolio);
        Nft::deleted($invalidatePortfolio);
    }
}

