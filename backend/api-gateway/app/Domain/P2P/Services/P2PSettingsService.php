<?php

declare(strict_types=1);

namespace App\Domain\P2P\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class P2PSettingsService
{
    public function effectivePreferences(int $userId): array
    {
        $row = DB::table('p2p_user_settings')->where('user_id', $userId)->first();
        $preferences = $row ? (json_decode((string) $row->preferences, true) ?: []) : [];

        return $this->mergeDefaults($preferences);
    }

    public function updateGroup(int $userId, string $group, array $payload, ?int $expectedVersion = null): array
    {
        $allowedGroups = ['trading', 'express', 'block_trade', 'notifications', 'privacy', 'merchant'];
        if (!in_array($group, $allowedGroups, true)) {
            throw new RuntimeException('Unsupported P2P preference group.');
        }

        return DB::transaction(function () use ($userId, $group, $payload, $expectedVersion): array {
            $row = DB::table('p2p_user_settings')
                ->where('user_id', $userId)
                ->lockForUpdate()
                ->first();

            if ($expectedVersion !== null && $row && (int) $row->version !== $expectedVersion) {
                throw new RuntimeException('SETTINGS_VERSION_CONFLICT');
            }

            $preferences = $row ? (json_decode((string) $row->preferences, true) ?: []) : [];
            $preferences = $this->mergeDefaults($preferences);
            $clean = $this->validateGroup($group, $payload);
            $preferences[$group] = array_replace_recursive($preferences[$group], $clean);

            $version = $row ? ((int) $row->version + 1) : 1;
            $now = now();

            if ($row) {
                DB::table('p2p_user_settings')->where('user_id', $userId)->update([
                    'preferences' => json_encode($preferences, JSON_UNESCAPED_SLASHES),
                    'version' => $version,
                    'updated_at' => $now,
                ]);
            } else {
                DB::table('p2p_user_settings')->insert([
                    'user_id' => $userId,
                    'preferences' => json_encode($preferences, JSON_UNESCAPED_SLASHES),
                    'version' => $version,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            DB::table('p2p_settings_audit_events')->insert([
                'event_uuid' => (string) Str::uuid(),
                'actor_user_id' => $userId,
                'subject_user_id' => $userId,
                'event_type' => 'P2P_SETTINGS_UPDATED',
                'metadata' => json_encode(['group' => $group, 'version' => $version], JSON_UNESCAPED_SLASHES),
                'occurred_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            return [
                'preferences' => $this->mergeDefaults($preferences),
                'version' => $version,
            ];
        });
    }

    public function restoreDefaults(int $userId): array
    {
        return DB::transaction(function () use ($userId): array {
            $defaults = $this->defaultPreferences();
            $now = now();
            $row = DB::table('p2p_user_settings')->where('user_id', $userId)->lockForUpdate()->first();
            $version = $row ? ((int) $row->version + 1) : 1;

            if ($row) {
                DB::table('p2p_user_settings')->where('user_id', $userId)->update([
                    'preferences' => json_encode($defaults, JSON_UNESCAPED_SLASHES),
                    'version' => $version,
                    'updated_at' => $now,
                ]);
            } else {
                DB::table('p2p_user_settings')->insert([
                    'user_id' => $userId,
                    'preferences' => json_encode($defaults, JSON_UNESCAPED_SLASHES),
                    'version' => $version,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            DB::table('p2p_settings_audit_events')->insert([
                'event_uuid' => (string) Str::uuid(),
                'actor_user_id' => $userId,
                'subject_user_id' => $userId,
                'event_type' => 'P2P_SETTINGS_RESTORED',
                'metadata' => json_encode(['version' => $version], JSON_UNESCAPED_SLASHES),
                'occurred_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            return ['preferences' => $defaults, 'version' => $version];
        });
    }

    private function mergeDefaults(array $preferences): array
    {
        $defaults = $this->defaultPreferences();
        foreach ($defaults as $group => $values) {
            $defaults[$group] = array_replace_recursive($values, (array) ($preferences[$group] ?? []));
        }
        return $defaults;
    }

    private function defaultPreferences(): array
    {
        return [
            'trading' => [
                'default_asset' => 'USDT',
                'default_fiat_currency' => 'NGN',
                'default_mode' => 'P2P',
                'default_direction' => 'BUY',
                'payment_methods' => [],
                'advertisement_sort' => 'recommended',
                'prefer_verified_merchant' => false,
                'marketplace_filters' => [],
                'preferred_counterparties' => [],
                'remember_last_asset' => true,
                'remember_last_fiat_currency' => true,
            ],
            'express' => [
                'matching_policy' => 'BALANCED',
                'payment_methods' => [],
                'prefer_verified_merchant' => false,
                'remember_last_amount' => true,
                'quote_expiration_notifications' => true,
                'indicative_rate_refresh' => 'MANUAL',
            ],
            'block_trade' => [
                'preferred_asset' => 'USDT',
                'preferred_fiat_currency' => 'NGN',
                'preferred_payment_method' => null,
                'preferred_settlement_method' => null,
                'rfq_sort' => 'best_effective_price',
                'settlement_timeframe' => null,
                'rfq_response_notifications' => true,
                'counteroffer_notifications' => true,
                'quote_expiration_notifications' => true,
                'negotiation_notifications' => true,
            ],
            'notifications' => [
                'channels' => ['IN_APP'],
                'mandatory' => [],
                'quiet_hours_enabled' => false,
                'quiet_hours_start' => null,
                'quiet_hours_end' => null,
                'time_zone' => 'Africa/Lagos',
                'language' => 'en',
            ],
            'privacy' => [
                'display_online_status' => true,
                'display_last_active' => false,
                'public_trading_profile' => false,
                'public_trading_statistics' => false,
                'permit_non_order_communications' => true,
                'preferred_merchant_visibility' => true,
                'communication_restrictions' => [],
            ],
            'merchant' => [
                'availability' => 'OFFLINE',
                'accept_p2p_orders' => false,
                'accept_express_orders' => false,
                'accept_block_trade_orders' => false,
                'accept_rfq_requests' => false,
                'maximum_concurrent_orders' => null,
                'operating_hours' => [],
                'time_zone' => 'Africa/Lagos',
                'automation_enabled' => false,
                'auto_reply_enabled' => false,
            ],
        ];
    }

    private function validateGroup(string $group, array $payload): array
    {
        $supportedAssets = array_map('strtoupper', array_filter((array) config('p2p.supported_assets', ['USDT', 'BTC', 'ETH'])));
        $supportedCurrencies = array_map('strtoupper', array_filter((array) config('p2p.supported_fiat_currencies', ['NGN'])));

        if ($group === 'trading') {
            $allowed = ['default_asset', 'default_fiat_currency', 'default_mode', 'default_direction', 'payment_methods', 'advertisement_sort', 'prefer_verified_merchant', 'marketplace_filters', 'preferred_counterparties', 'remember_last_asset', 'remember_last_fiat_currency'];
            $clean = array_intersect_key($payload, array_flip($allowed));
            if (isset($clean['default_asset']) && !in_array(strtoupper((string) $clean['default_asset']), $supportedAssets, true)) {
                throw new RuntimeException('INVALID_PREFERENCE: unsupported asset');
            }
            if (isset($clean['default_fiat_currency']) && !in_array(strtoupper((string) $clean['default_fiat_currency']), $supportedCurrencies, true)) {
                throw new RuntimeException('INVALID_PREFERENCE: unsupported fiat currency');
            }
            if (isset($clean['default_mode']) && !in_array((string) $clean['default_mode'], ['P2P', 'EXPRESS', 'BLOCK_TRADE'], true)) {
                throw new RuntimeException('INVALID_PREFERENCE: unsupported trading mode');
            }
            if (isset($clean['default_direction']) && !in_array((string) $clean['default_direction'], ['BUY', 'SELL'], true)) {
                throw new RuntimeException('INVALID_PREFERENCE: unsupported trading direction');
            }
            return $clean;
        }

        if ($group === 'express') {
            $allowed = ['matching_policy', 'payment_methods', 'prefer_verified_merchant', 'remember_last_amount', 'quote_expiration_notifications', 'indicative_rate_refresh'];
            $clean = array_intersect_key($payload, array_flip($allowed));
            if (isset($clean['matching_policy']) && !in_array((string) $clean['matching_policy'], ['BALANCED', 'BEST_EFFECTIVE_PRICE', 'FASTEST_SETTLEMENT', 'HIGHEST_RELIABILITY'], true)) {
                throw new RuntimeException('INVALID_PREFERENCE: unsupported matching policy');
            }
            return $clean;
        }

        if ($group === 'block_trade') {
            $allowed = ['preferred_asset', 'preferred_fiat_currency', 'preferred_payment_method', 'preferred_settlement_method', 'rfq_sort', 'settlement_timeframe', 'rfq_response_notifications', 'counteroffer_notifications', 'quote_expiration_notifications', 'negotiation_notifications'];
            $clean = array_intersect_key($payload, array_flip($allowed));
            if (isset($clean['preferred_asset']) && !in_array(strtoupper((string) $clean['preferred_asset']), $supportedAssets, true)) {
                throw new RuntimeException('INVALID_PREFERENCE: unsupported asset');
            }
            if (isset($clean['preferred_fiat_currency']) && !in_array(strtoupper((string) $clean['preferred_fiat_currency']), $supportedCurrencies, true)) {
                throw new RuntimeException('INVALID_PREFERENCE: unsupported fiat currency');
            }
            return $clean;
        }

        if ($group === 'notifications') {
            $allowed = ['channels', 'quiet_hours_enabled', 'quiet_hours_start', 'quiet_hours_end', 'time_zone', 'language'];
            $clean = array_intersect_key($payload, array_flip($allowed));
            if (isset($clean['channels'])) {
                $clean['channels'] = array_values(array_intersect((array) $clean['channels'], ['IN_APP', 'PUSH', 'EMAIL', 'SMS']));
            }
            return $clean;
        }

        if ($group === 'privacy') {
            $allowed = ['display_online_status', 'display_last_active', 'public_trading_profile', 'public_trading_statistics', 'permit_non_order_communications', 'preferred_merchant_visibility', 'communication_restrictions'];
            return array_intersect_key($payload, array_flip($allowed));
        }

        $allowed = ['availability', 'accept_p2p_orders', 'accept_express_orders', 'accept_block_trade_orders', 'accept_rfq_requests', 'maximum_concurrent_orders', 'operating_hours', 'time_zone', 'automation_enabled', 'auto_reply_enabled'];
        return array_intersect_key($payload, array_flip($allowed));
    }
}
