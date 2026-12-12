<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Domain\P2P\Services\BlockedUsersService;
use App\Domain\P2P\Services\MerchantAvailabilityService;
use App\Domain\P2P\Services\P2PReportingService;
use App\Domain\P2P\Services\P2PSettingsService;
use App\Domain\P2P\Services\PreferredMerchantsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class P2PSettingsController extends Controller
{
    public function __construct(
        private readonly P2PSettingsService $settings,
        private readonly BlockedUsersService $blockedUsers,
        private readonly PreferredMerchantsService $preferredMerchants,
        private readonly MerchantAvailabilityService $merchantAvailability,
        private readonly P2PReportingService $reporting,
    ) {}

    public function settings(Request $request): JsonResponse
    {
        $row = DB::table('p2p_user_settings')->where('user_id', $request->user()->id)->first();

        return response()->json([
            'data' => [
                'preferences' => $this->settings->effectivePreferences((int) $request->user()->id),
                'version' => $row ? (int) $row->version : 1,
            ],
        ]);
    }

    public function updateTrading(Request $request): JsonResponse
    {
        return $this->updateGroup($request, 'trading');
    }

    public function updateExpress(Request $request): JsonResponse
    {
        return $this->updateGroup($request, 'express');
    }

    public function updateBlockTrade(Request $request): JsonResponse
    {
        return $this->updateGroup($request, 'block_trade');
    }

    public function updatePrivacy(Request $request): JsonResponse
    {
        return $this->updateGroup($request, 'privacy');
    }

    public function updateNotifications(Request $request): JsonResponse
    {
        return $this->updateGroup($request, 'notifications');
    }

    public function updateMerchant(Request $request): JsonResponse
    {
        return $this->updateGroup($request, 'merchant');
    }

    public function restoreDefaults(Request $request): JsonResponse
    {
        $result = $this->settings->restoreDefaults((int) $request->user()->id);

        return response()->json(['data' => $result]);
    }

    public function blockedUsers(Request $request): JsonResponse
    {
        $perPage = min(100, max(1, (int) $request->query('per_page', 20)));
        $page = max(1, (int) $request->query('page', 1));
        $rows = $this->blockedUsers->list($request->user(), ['search' => $request->query('search'), 'per_page' => $perPage, 'page' => $page]);

        return response()->json([
            'data' => $rows->items(),
            'meta' => [
                'current_page' => $rows->currentPage(),
                'per_page' => $rows->perPage(),
                'total' => $rows->total(),
                'last_page' => $rows->lastPage(),
            ],
        ]);
    }

    public function blockUser(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'target_user_id' => ['required', 'integer', 'min:1'],
            'reason_category' => ['nullable', 'string', 'max:40', 'in:SUSPICIOUS_ACTIVITY,PAYMENT_ISSUES,HARASSMENT,UNPROFESSIONAL_CONDUCT,COMMUNICATION_ISSUES,UNWANTED_INTERACTION,OTHER'],
            'reason_description' => ['nullable', 'string', 'max:1000'],
        ]);

        try {
            $state = $this->blockedUsers->block($request->user(), (int) $payload['target_user_id'], $payload);

            return response()->json(['data' => $state], 201);
        } catch (RuntimeException $exception) {
            $code = $exception->getMessage();
            $status = in_array($code, ['COUNTERPARTY_NOT_FOUND'], true) ? 404 : 422;

            return response()->json(['error' => ['code' => $code, 'message' => 'The block request could not be completed.']], $status);
        }
    }

    public function unblockUser(Request $request, string $blockId): JsonResponse
    {
        try {
            $state = $this->blockedUsers->unblock($request->user(), $blockId);

            return response()->json(['data' => $state]);
        } catch (RuntimeException $exception) {
            return response()->json(['error' => ['code' => 'BLOCK_NOT_FOUND', 'message' => 'The block relationship was not found.']], 404);
        }
    }

    public function preferredMerchants(Request $request): JsonResponse
    {
        $perPage = min(100, max(1, (int) $request->query('per_page', 20)));
        $rows = $this->preferredMerchants->list($request->user(), [
            'search' => $request->query('search'),
            'per_page' => $perPage,
            'page' => max(1, (int) $request->query('page', 1)),
        ]);

        return response()->json([
            'data' => $rows->items(),
            'meta' => ['current_page' => $rows->currentPage(), 'per_page' => $rows->perPage(), 'total' => $rows->total(), 'last_page' => $rows->lastPage()],
        ]);
    }

    public function addPreferredMerchant(Request $request): JsonResponse
    {
        $payload = $request->validate(['merchant_user_id' => ['required', 'integer', 'min:1']]);
        try {
            $row = $this->preferredMerchants->add($request->user(), (int) $payload['merchant_user_id']);

            return response()->json(['data' => $row], 201);
        } catch (RuntimeException $exception) {
            $code = $exception->getMessage();
            $status = $code === 'MERCHANT_NOT_FOUND' ? 404 : 422;

            return response()->json(['error' => ['code' => $code, 'message' => 'The preferred merchant could not be added.']], $status);
        }
    }

    public function removePreferredMerchant(Request $request, int $merchantId): JsonResponse
    {
        try {
            $row = $this->preferredMerchants->remove($request->user(), $merchantId);

            return response()->json(['data' => $row]);
        } catch (RuntimeException $exception) {
            return response()->json(['error' => ['code' => 'PREFERRED_MERCHANT_NOT_FOUND', 'message' => 'The preferred merchant was not found.']], 404);
        }
    }

    public function reports(Request $request): JsonResponse
    {
        $perPage = min(100, max(1, (int) $request->query('per_page', 20)));
        $rows = $this->reporting->listFor($request->user(), $perPage);

        return response()->json(['data' => $rows->items(), 'meta' => ['current_page' => $rows->currentPage(), 'per_page' => $rows->perPage(), 'total' => $rows->total(), 'last_page' => $rows->lastPage()]]);
    }

    public function report(Request $request, int $reportId): JsonResponse
    {
        $row = $this->reporting->findFor($request->user(), $reportId);
        if (! $row) {
            return response()->json(['error' => ['code' => 'REPORT_NOT_FOUND', 'message' => 'The report was not found.']], 404);
        }

        return response()->json(['data' => $row]);
    }

    public function createReport(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'reported_user_id' => ['required', 'integer', 'min:1'],
            'trade_id' => ['nullable', 'integer', 'min:1'],
            'category' => ['required', 'string', 'in:SUSPECTED_PAYMENT_FRAUD,FAKE_PAYMENT_EVIDENCE,HARASSMENT,UNAUTHORIZED_THIRD_PARTY_PAYMENT,OFF_PLATFORM_SETTLEMENT,SUSPICIOUS_TRADING_ACTIVITY,UNPROFESSIONAL_CONDUCT,OTHER'],
            'description' => ['nullable', 'string', 'max:5000'],
            'evidence_references' => ['nullable', 'array', 'max:20'],
            'action' => ['nullable', 'string', 'in:REPORT_ONLY,BLOCK_ONLY,REPORT_AND_BLOCK'],
        ]);
        if ((int) $request->user()->id === (int) $payload['reported_user_id']) {
            return response()->json(['error' => ['code' => 'SELF_REPORT_NOT_ALLOWED', 'message' => 'You cannot report your own account.']], 422);
        }

        return response()->json(['data' => $this->reporting->create($request->user(), $payload)], 201);
    }

    public function merchantAvailability(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->merchantAvailability->get($request->user())]);
    }

    public function updateMerchantAvailability(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'availability' => ['required', 'string', 'in:ONLINE,OFFLINE,TEMPORARILY_PAUSED,SCHEDULED,VACATION_MODE'],
            'accept_p2p_orders' => ['sometimes', 'boolean'],
            'accept_express_orders' => ['sometimes', 'boolean'],
            'accept_block_trade_orders' => ['sometimes', 'boolean'],
            'accept_rfq_requests' => ['sometimes', 'boolean'],
            'maximum_concurrent_orders' => ['nullable', 'integer', 'min:1', 'max:10000'],
            'time_zone' => ['sometimes', 'string', 'max:64'],
            'paused_until' => ['nullable', 'date'],
        ]);

        return response()->json(['data' => $this->merchantAvailability->update($request->user(), $payload)]);
    }

    public function updateMerchantOperatingHours(Request $request): JsonResponse
    {
        $this->requireApprovedMerchant((int) $request->user()->id);
        $payload = $request->validate([
            'schedule' => ['required', 'array', 'max:7'],
            'schedule.*.weekday' => ['required', 'integer', 'between:0,6'],
            'schedule.*.opens_at' => ['nullable', 'date_format:H:i'],
            'schedule.*.closes_at' => ['nullable', 'date_format:H:i'],
            'schedule.*.overnight' => ['sometimes', 'boolean'],
            'schedule.*.enabled' => ['sometimes', 'boolean'],
        ]);

        $now = now();
        DB::transaction(function () use ($request, $payload, $now): void {
            DB::table('p2p_merchant_operating_hours')
                ->where('merchant_user_id', $request->user()->id)
                ->delete();
            foreach ($payload['schedule'] as $day) {
                DB::table('p2p_merchant_operating_hours')->insert([
                    'merchant_user_id' => $request->user()->id,
                    'weekday' => (int) $day['weekday'],
                    'opens_at' => $day['opens_at'] ?? null,
                    'closes_at' => $day['closes_at'] ?? null,
                    'overnight' => (bool) ($day['overnight'] ?? false),
                    'enabled' => (bool) ($day['enabled'] ?? true),
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        });

        $schedule = DB::table('p2p_merchant_operating_hours')
            ->where('merchant_user_id', $request->user()->id)
            ->orderBy('weekday')
            ->get();

        return response()->json(['data' => ['schedule' => $schedule]]);
    }

    public function updateMerchantOrderCapacity(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'maximum_concurrent_orders' => ['required', 'integer', 'min:1', 'max:10000'],
        ]);
        try {
            $data = $this->merchantAvailability->updateOrderCapacity(
                $request->user(),
                (int) $payload['maximum_concurrent_orders']
            );

            return response()->json(['data' => $data]);
        } catch (RuntimeException $exception) {
            if ($exception->getMessage() !== 'MERCHANT_CAPACITY_EXCEEDED') {
                throw $exception;
            }

            return response()->json([
                'error' => ['code' => 'MERCHANT_CAPACITY_EXCEEDED', 'message' => 'The requested capacity exceeds the approved merchant limit.'],
            ], 422);
        }
    }

    public function merchantAutomation(Request $request): JsonResponse
    {
        $this->requireApprovedMerchant((int) $request->user()->id);
        $row = DB::table('p2p_merchant_automation_settings')
            ->where('merchant_user_id', $request->user()->id)
            ->first();

        return response()->json(['data' => $row ?: [
            'merchant_user_id' => $request->user()->id,
            'express_participation' => false,
            'rfq_participation' => false,
            'automatic_ad_pause' => false,
            'low_liquidity_notifications' => true,
            'dynamic_pricing' => false,
        ]]);
    }

    public function updateMerchantAutomation(Request $request): JsonResponse
    {
        $this->requireApprovedMerchant((int) $request->user()->id);
        $payload = $request->validate([
            'express_participation' => ['sometimes', 'boolean'],
            'rfq_participation' => ['sometimes', 'boolean'],
            'automatic_ad_pause' => ['sometimes', 'boolean'],
            'low_liquidity_notifications' => ['sometimes', 'boolean'],
            'dynamic_pricing' => ['sometimes', 'boolean'],
        ]);
        $now = now();
        DB::table('p2p_merchant_automation_settings')->updateOrInsert(
            ['merchant_user_id' => $request->user()->id],
            array_merge($payload, ['updated_at' => $now, 'created_at' => $now])
        );
        $row = DB::table('p2p_merchant_automation_settings')->where('merchant_user_id', $request->user()->id)->first();

        return response()->json(['data' => $row]);
    }

    public function merchantAutoReplies(Request $request): JsonResponse
    {
        $this->requireApprovedMerchant((int) $request->user()->id);
        $rows = DB::table('p2p_merchant_auto_reply_templates')
            ->where('merchant_user_id', $request->user()->id)
            ->orderByDesc('id')
            ->get();

        return response()->json(['data' => $rows]);
    }

    public function createMerchantAutoReply(Request $request): JsonResponse
    {
        $this->requireApprovedMerchant((int) $request->user()->id);
        $payload = $request->validate([
            'enabled' => ['sometimes', 'boolean'],
            'trigger_type' => ['required', 'string', 'in:NEW_ORDER,AUTHORIZED_CHAT_OPENED,MERCHANT_TEMPORARY_UNAVAILABLE,PAYMENT_REMINDER'],
            'title' => ['required', 'string', 'max:80'],
            'message' => ['required', 'string', 'max:1000'],
        ]);
        $message = $this->sanitizeAutoReply((string) $payload['message']);
        $now = now();
        $id = DB::table('p2p_merchant_auto_reply_templates')->insertGetId([
            'template_uuid' => (string) Str::uuid(),
            'merchant_user_id' => $request->user()->id,
            'enabled' => (bool) ($payload['enabled'] ?? false),
            'trigger_type' => $payload['trigger_type'],
            'title' => $payload['title'],
            'message' => $message,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return response()->json(['data' => DB::table('p2p_merchant_auto_reply_templates')->where('id', $id)->first()], 201);
    }

    public function updateMerchantAutoReply(Request $request, int $templateId): JsonResponse
    {
        $this->requireApprovedMerchant((int) $request->user()->id);
        $payload = $request->validate([
            'enabled' => ['sometimes', 'boolean'],
            'trigger_type' => ['sometimes', 'string', 'in:NEW_ORDER,AUTHORIZED_CHAT_OPENED,MERCHANT_TEMPORARY_UNAVAILABLE,PAYMENT_REMINDER'],
            'title' => ['sometimes', 'string', 'max:80'],
            'message' => ['sometimes', 'string', 'max:1000'],
        ]);
        if (isset($payload['message'])) {
            $payload['message'] = $this->sanitizeAutoReply((string) $payload['message']);
        }
        $updated = DB::table('p2p_merchant_auto_reply_templates')
            ->where('id', $templateId)
            ->where('merchant_user_id', $request->user()->id)
            ->update(array_merge($payload, ['updated_at' => now()]));
        if ($updated === 0) {
            return response()->json(['error' => ['code' => 'AUTO_REPLY_NOT_FOUND', 'message' => 'The auto-reply template was not found.']], 404);
        }

        return response()->json(['data' => DB::table('p2p_merchant_auto_reply_templates')->where('id', $templateId)->first()]);
    }

    public function deleteMerchantAutoReply(Request $request, int $templateId): JsonResponse
    {
        $this->requireApprovedMerchant((int) $request->user()->id);
        $deleted = DB::table('p2p_merchant_auto_reply_templates')
            ->where('id', $templateId)
            ->where('merchant_user_id', $request->user()->id)
            ->delete();
        if ($deleted === 0) {
            return response()->json(['error' => ['code' => 'AUTO_REPLY_NOT_FOUND', 'message' => 'The auto-reply template was not found.']], 404);
        }

        return response()->json(['data' => ['template_id' => $templateId, 'status' => 'REMOVED']]);
    }

    private function requireApprovedMerchant(int $merchantUserId): void
    {
        $approved = DB::table('p2p_merchant_profiles')
            ->where('user_id', $merchantUserId)
            ->whereIn('state', ['approved', 'active'])
            ->whereNull('restricted_at')
            ->exists();
        if (! $approved) {
            throw new RuntimeException('MERCHANT_PERMISSION_REQUIRED');
        }
    }

    private function sanitizeAutoReply(string $message): string
    {
        $blocked = ['release escrow', 'payment confirmed', 'settlement complete', 'off-platform', 'outside the platform', 'wallet address'];
        $message = trim($message);
        foreach ($blocked as $phrase) {
            if (stripos($message, $phrase) !== false) {
                throw new RuntimeException('AUTO_REPLY_PROHIBITED_CONTENT');
            }
        }

        return $message;
    }

    private function updateGroup(Request $request, string $group): JsonResponse
    {
        $payload = $request->validate(['preferences' => ['sometimes', 'array'], 'version' => ['sometimes', 'integer', 'min:1']]);
        $values = $payload['preferences'] ?? $request->except(['preferences', 'version']);
        try {
            $result = $this->settings->updateGroup(
                (int) $request->user()->id,
                $group,
                (array) $values,
                isset($payload['version']) ? (int) $payload['version'] : null
            );

            return response()->json(['data' => ['preferences' => $result['preferences'][$group], 'version' => $result['version']]]);
        } catch (RuntimeException $exception) {
            $code = str_starts_with($exception->getMessage(), 'SETTINGS_VERSION_CONFLICT')
                ? 'SETTINGS_VERSION_CONFLICT'
                : 'INVALID_PREFERENCE';
            $status = $code === 'SETTINGS_VERSION_CONFLICT' ? 409 : 422;

            return response()->json(['error' => ['code' => $code, 'message' => $exception->getMessage()]], $status);
        }
    }
}
