<?php

declare(strict_types=1);

use App\Http\Controllers\P2PSettingsController;
use App\Http\Controllers\P2PController;
use Illuminate\Support\Facades\Route;

Route::prefix('api/p2p')
    ->middleware(['auth:sanctum', 'throttle:60,1'])
    ->group(function (): void {
        Route::get('meta', [P2PController::class, 'meta']);
        Route::get('ads', [P2PController::class, 'ads']);
        Route::get('my-ads', [P2PController::class, 'myAds']);
        Route::post('ads', [P2PController::class, 'createAd']);
        Route::patch('ads/{adId}/status', [P2PController::class, 'updateAdStatus']);
        Route::post('ads/{adId}/pause', [P2PController::class, 'pauseAd']);
        Route::post('ads/{adId}/resume', [P2PController::class, 'resumeAd']);
        Route::post('ads/{adId}/trades', [P2PController::class, 'openTrade']);
        Route::post('orders', [P2PController::class, 'openOrder']);
        Route::get('trades', [P2PController::class, 'myTrades']);
        Route::get('trades/{tradeUuid}', [P2PController::class, 'showTrade']);
        Route::post('trades/{tradeUuid}/payment-sent', [P2PController::class, 'markPaymentSent']);
        Route::post('trades/{tradeUuid}/payment-proof', [P2PController::class, 'uploadPaymentProof']);
        Route::get('trades/{tradeUuid}/payment-proof', [P2PController::class, 'paymentProof'])
            ->name('p2p.payment-proof');
        Route::post('trades/{tradeUuid}/release', [P2PController::class, 'release']);
        Route::post('trades/{tradeUuid}/cancel', [P2PController::class, 'cancel']);
        Route::get('trades/{tradeUuid}/messages', [P2PController::class, 'messages']);
        Route::post('trades/{tradeUuid}/messages', [P2PController::class, 'sendMessage']);
        Route::post('trades/{tradeUuid}/disputes', [P2PController::class, 'openDispute']);
        Route::post('trades/{tradeUuid}/ratings', [P2PController::class, 'rateTrade']);

        Route::get('payment-methods', [P2PController::class, 'paymentMethods']);
        Route::post('payment-methods', [P2PController::class, 'createPaymentMethod']);
        Route::match(['put', 'patch'], 'payment-methods/{paymentMethodId}', [P2PController::class, 'updatePaymentMethod']);
        Route::delete('payment-methods/{paymentMethodId}', [P2PController::class, 'deletePaymentMethod']);
    });

Route::prefix('api/v1/p2p')
    ->middleware(['auth:sanctum', 'throttle:60,1'])
    ->group(function (): void {
        Route::get('settings', [P2PSettingsController::class, 'settings']);
        Route::put('settings/trading', [P2PSettingsController::class, 'updateTrading']);
        Route::put('settings/express', [P2PSettingsController::class, 'updateExpress']);
        Route::put('settings/block-trade', [P2PSettingsController::class, 'updateBlockTrade']);
        Route::put('settings/privacy', [P2PSettingsController::class, 'updatePrivacy']);
        Route::put('settings/notifications', [P2PSettingsController::class, 'updateNotifications']);
        Route::put('settings/merchant', [P2PSettingsController::class, 'updateMerchant']);
        Route::post('settings/restore-defaults', [P2PSettingsController::class, 'restoreDefaults']);

        Route::get('blocked-users', [P2PSettingsController::class, 'blockedUsers']);
        Route::post('blocked-users', [P2PSettingsController::class, 'blockUser']);
        Route::delete('blocked-users/{blockId}', [P2PSettingsController::class, 'unblockUser']);

        Route::get('preferred-merchants', [P2PSettingsController::class, 'preferredMerchants']);
        Route::post('preferred-merchants', [P2PSettingsController::class, 'addPreferredMerchant']);
        Route::delete('preferred-merchants/{merchantId}', [P2PSettingsController::class, 'removePreferredMerchant']);

        Route::get('reports', [P2PSettingsController::class, 'reports']);
        Route::get('reports/{reportId}', [P2PSettingsController::class, 'report']);
        Route::post('reports', [P2PSettingsController::class, 'createReport']);

        Route::get('merchant/settings/availability', [P2PSettingsController::class, 'merchantAvailability']);
        Route::patch('merchant/settings/availability', [P2PSettingsController::class, 'updateMerchantAvailability']);
        Route::put('merchant/settings/operating-hours', [P2PSettingsController::class, 'updateMerchantOperatingHours']);
        Route::patch('merchant/settings/order-capacity', [P2PSettingsController::class, 'updateMerchantOrderCapacity']);
        Route::get('merchant/settings/automation', [P2PSettingsController::class, 'merchantAutomation']);
        Route::patch('merchant/settings/automation', [P2PSettingsController::class, 'updateMerchantAutomation']);
        Route::get('merchant/settings/auto-replies', [P2PSettingsController::class, 'merchantAutoReplies']);
        Route::post('merchant/settings/auto-replies', [P2PSettingsController::class, 'createMerchantAutoReply']);
        Route::patch('merchant/settings/auto-replies/{templateId}', [P2PSettingsController::class, 'updateMerchantAutoReply']);
        Route::delete('merchant/settings/auto-replies/{templateId}', [P2PSettingsController::class, 'deleteMerchantAutoReply']);
    });
