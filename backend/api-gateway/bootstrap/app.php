<?php

use App\Http\Middleware\AdminActionAuditMiddleware;
use App\Http\Middleware\AdminSecurityLayer;
use App\Http\Middleware\AllowPrivateNetworkCors;
use App\Http\Middleware\CheckPermission;
use App\Http\Middleware\DevAuthBypass;
use App\Http\Middleware\DeveloperApiAuth;
use App\Http\Middleware\DeveloperApiRequestContext;
use App\Http\Middleware\EnsureUserRole;
use App\Http\Middleware\FinancialServicesEnabled;
use App\Http\Middleware\LogUserActivity;
use App\Http\Middleware\RateLimitMiddleware;
use App\Http\Middleware\RequireRecentAuthentication;
use App\Http\Middleware\SecurityMiddleware;
use App\Http\Middleware\StagingSafetyMiddleware;
use App\Http\Middleware\Verify2FA;
use App\Http\Middleware\VerifyNodeWebhook;
use App\Jobs\ActivateStakingPositions;
use App\Jobs\AIOptimizationLoopJob;
use App\Jobs\CreateDelegationBatch;
use App\Jobs\DetectSlashingEvents;
use App\Jobs\DistributeNativeStakingRewards;
use App\Jobs\EvaluateExaAiSessionsJob;
use App\Jobs\EvaluateExaTokenBonusEligibility;
use App\Jobs\VerifyExaLaunchDistributionJob;
use App\Jobs\FetchNativeStakingRewards;
use App\Jobs\MarketMakerLoopJob;
use App\Jobs\MonitorDelegationConfirmation;
use App\Jobs\MonitorLiquidity;
use App\Jobs\MonitorRpcHealth;
use App\Jobs\MonitorStakeActivation;
use App\Jobs\ProcessPendingStakeRequests;
use App\Jobs\ReconcileStakingWallets;
use App\Jobs\RefreshPortfolioOracle;
use App\Jobs\ReleaseUnstakedPrincipal;
use App\Console\Commands\TickFlightGameRounds;
use App\Console\Commands\DispatchDeveloperWebhooks;
use App\Console\Commands\DispatchListingLaunches;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        then: static function (): void {
            require __DIR__.'/../routes/p2p_settings.php';
        },
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend(FinancialServicesEnabled::class);
        $middleware->prepend(StagingSafetyMiddleware::class);
        $middleware->statefulApi();
        $trustedProxies = array_values(array_filter(array_map('trim', explode(',', (string) env('TRUSTED_PROXIES', '')))));
        if ($trustedProxies !== []) {
            $middleware->trustProxies(
                at: $trustedProxies,
                headers: Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_HOST | Request::HEADER_X_FORWARDED_PORT | Request::HEADER_X_FORWARDED_PROTO
            );
        }
        $middleware->prepend(AllowPrivateNetworkCors::class);

        $middleware->redirectGuestsTo(function (Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return null;
            }

            return '/login';
        });

        $middleware->alias([
            'dev.auth' => DevAuthBypass::class,
            'developer.api' => DeveloperApiAuth::class,
            'developer.context' => DeveloperApiRequestContext::class,
            'role' => EnsureUserRole::class,
            'security.layer' => SecurityMiddleware::class,
            'admin.security' => AdminSecurityLayer::class,
            'admin.audit' => AdminActionAuditMiddleware::class,
            'permission' => CheckPermission::class,
            'check.permission' => CheckPermission::class,
            '2fa' => Verify2FA::class,
            'rate.limit' => RateLimitMiddleware::class,
            'recent.auth' => RequireRecentAuthentication::class,
            'log.activity' => LogUserActivity::class,
            'node.webhook' => VerifyNodeWebhook::class,
        ]);
    })
    ->withSchedule(function (Schedule $schedule): void {
        $schedule->command(DispatchDeveloperWebhooks::class, ['--limit' => 100])
            ->everyMinute()
            ->withoutOverlapping()
            ->onOneServer();

        $schedule->command(DispatchListingLaunches::class, ['--limit' => 100])
            ->everyMinute()
            ->withoutOverlapping()
            ->onOneServer();

        // Solvency checks every minute
        $schedule->command('solvency:check')
            ->everyMinute()
            ->withoutOverlapping();

        // Liquidity monitoring every 5 minutes
        $schedule->job(MonitorLiquidity::class)
            ->everyFiveMinutes()
            ->withoutOverlapping();

        // Portfolio oracle refresh every minute
        $schedule->job(RefreshPortfolioOracle::class)
            ->everyMinute()
            ->withoutOverlapping();

        // AI intelligence optimization feedback loop
        $schedule->job(AIOptimizationLoopJob::class)
            ->everyMinute()
            ->withoutOverlapping();

        $schedule->job(MarketMakerLoopJob::class)
            ->everyMinute()
            ->withoutOverlapping();

        $schedule->command('staking:remove-legacy-xrp')
            ->dailyAt('02:30')
            ->withoutOverlapping();

        $schedule->job(MonitorRpcHealth::class)
            ->everyFiveMinutes()
            ->withoutOverlapping();

        $schedule->job(ProcessPendingStakeRequests::class)
            ->everyMinute()
            ->withoutOverlapping();

        $schedule->job(CreateDelegationBatch::class)
            ->everyMinute()
            ->withoutOverlapping();

        $schedule->job(MonitorDelegationConfirmation::class)
            ->everyMinute()
            ->withoutOverlapping();

        $schedule->job(MonitorStakeActivation::class)
            ->everyMinute()
            ->withoutOverlapping();

        $schedule->job(ActivateStakingPositions::class)
            ->everyMinute()
            ->withoutOverlapping();

        $schedule->job(FetchNativeStakingRewards::class)
            ->hourly()
            ->withoutOverlapping();

        $schedule->job(DistributeNativeStakingRewards::class)
            ->everyFiveMinutes()
            ->withoutOverlapping();

        $schedule->job(ReleaseUnstakedPrincipal::class)
            ->everyMinute()
            ->withoutOverlapping();

        $schedule->job(ReconcileStakingWallets::class)
            ->hourly()
            ->withoutOverlapping();

        $schedule->job(DetectSlashingEvents::class)
            ->everyThirtyMinutes()
            ->withoutOverlapping();

        $schedule->job(EvaluateExaTokenBonusEligibility::class)
            ->everyTenMinutes()
            ->withoutOverlapping();

        $schedule->call(function (): void {
            if (!(bool) config('exalaunch.distribution.auto_sync_enabled', false)) {
                return;
            }
            \App\Models\ExaLaunchDistributionRecord::query()
                ->whereHas('provider', fn ($query) => $query->whereIn('integration_status', ['CONFIGURED', 'CONNECTION_VERIFIED']))
                ->where(fn ($query) => $query->whereNull('last_checked_at')->orWhere('last_checked_at', '<=', now()->subMinutes(15)))
                ->limit(100)
                ->pluck('id')
                ->each(fn (int $recordId) => VerifyExaLaunchDistributionJob::dispatch($recordId));
        })->name('exalaunch-distribution-verification')->everyFiveMinutes()->withoutOverlapping()->onOneServer();

        $schedule->command(TickFlightGameRounds::class)
            ->everySecond()
            ->withoutOverlapping();

        if ((bool) config('exapay_offline.enabled')
            && \App\Services\ExaPay\Offline\OfflineEnvironmentGuard::allowsSimulation()) {
            $schedule->command('exapay:offline-reconcile-pending --limit=100')
                ->everyMinute()
                ->withoutOverlapping()
                ->onOneServer();
            $schedule->command('exapay:financial-invariant-check')
                ->everyMinute()
                ->withoutOverlapping()
                ->onOneServer();
            $schedule->job(\App\Jobs\ProcessExaPayOperationalOutbox::class)
                ->everyMinute()
                ->withoutOverlapping()
                ->onOneServer();
        }

        if ((bool) config('p2p_express.enabled')) {
            $schedule->command('p2p-express:expire-quotes --limit=500')
                ->everyMinute()
                ->withoutOverlapping()
                ->onOneServer();
        }

        if ((bool) config('block_trade.enabled')) {
            $schedule->command('block-trade:expire-quotes --limit=500')
                ->everyMinute()
                ->withoutOverlapping()
                ->onOneServer();
        }

        $schedule->command('careers:prune')
            ->dailyAt('03:30')
            ->withoutOverlapping()
            ->onOneServer();
        $schedule->command('partnerships:prune')->dailyAt('03:45')->withoutOverlapping()->onOneServer();
        $schedule->command('partnerships:renewal-reminders')->dailyAt('09:00')->withoutOverlapping()->onOneServer();
        $schedule->call(fn () => app(\App\Services\LegalDocumentService::class)->publishScheduled())->name('legal-documents:publish-due')->everyMinute()->withoutOverlapping()->onOneServer();
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->render(function (AuthenticationException $exception, Request $request) {
            if ($request->is('api/*') || $request->expectsJson()) {
                return response()->json([
                    'success' => false,
                    'status' => 'error',
                    'message' => 'Authentication required.',
                ], Response::HTTP_UNAUTHORIZED);
            }

            return null;
        });
    })->create();



