<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Enums\TransactionStatus;
use App\Models\FinancialOperationIdempotency;
use App\Models\User;
use App\Models\Wallet;
use App\Services\TransactionGuardService;
use App\Services\TransferService;
use App\Services\FinancialDecimal;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class SendController extends Controller
{
    public function meta(Request $request): JsonResponse
    {
        $wallets = Wallet::query()->where('user_id', $request->user()->id)->get()->keyBy(fn (Wallet $wallet) => strtoupper((string) $wallet->currency));
        $assets = collect(config('wallet.assets', []))->map(function (array $asset) use ($wallets): array {
            $symbol = strtoupper((string) ($asset['code'] ?? ''));
            $wallet = $wallets->get($symbol);
            return ['symbol' => $symbol, 'name' => $this->assetName($symbol), 'available_balance' => (string) ($wallet?->available_balance ?? '0'), 'decimals' => (int) ($asset['decimals'] ?? 8)];
        })->filter(fn (array $asset) => $asset['symbol'] !== '')->values();

        return response()->json(['success' => true, 'data' => ['assets' => $assets, 'methods' => [
            ['id' => 'internal', 'title' => 'Send to ExaEarn user', 'enabled' => true],
            ['id' => 'external', 'title' => 'Send to external wallet', 'enabled' => false, 'reason' => 'External custody dispatch is not configured for Send.'],
            ['id' => 'cross_chain', 'title' => 'Cross-chain transfer', 'enabled' => false, 'reason' => 'No supported bridge route is configured.'],
        ], 'recipient_types' => [['id' => 'email', 'label' => 'Email'], ['id' => 'exaearn_id', 'label' => 'ExaEarn ID'], ['id' => 'username', 'label' => 'Username']]]]);
    }

    public function lookup(Request $request): JsonResponse
    {
        $data = $request->validate(['identifier_type' => ['required', 'in:email,exaearn_id,username'], 'identifier' => ['required', 'string', 'max:255']]);
        $identifier = trim($data['identifier']);
        $recipient = match ($data['identifier_type']) {
            'email' => User::query()->where('email', strtolower($identifier))->first(),
            'exaearn_id' => User::query()->where('unique_user_id', $identifier)->first(),
            default => User::query()->where('name', $identifier)->first(),
        };
        if (!$recipient) return response()->json(['message' => 'No ExaEarn recipient matched those details.'], 404);
        if ((int) $recipient->id === (int) $request->user()->id) return response()->json(['message' => 'You cannot send to your own account.'], 422);

        return response()->json(['success' => true, 'data' => ['recipient_token' => encrypt(['id' => (int) $recipient->id, 'sender_id' => (int) $request->user()->id, 'issued_at' => now()->timestamp, 'type' => $data['identifier_type'], 'identifier_hash' => hash('sha256', strtolower($identifier))]), 'display_name' => $recipient->name, 'exaearn_id' => $recipient->unique_user_id, 'masked_email' => $this->maskEmail((string) $recipient->email)]]);
    }

    public function preview(Request $request): JsonResponse
    {
        $data = $request->validate(['currency' => ['required', 'string', 'max:16'], 'amount' => ['required', 'numeric', 'gt:0']]);
        $currency = strtoupper($data['currency']);
        if (!$this->assetEnabled($currency)) return response()->json(['message' => 'This asset is not enabled for internal sends.'], 422);
        $wallet = Wallet::query()->where('user_id', $request->user()->id)->where('currency', $currency)->first();
        $balance = (string) ($wallet?->available_balance ?? '0');
        if (FinancialDecimal::compare((string) $data['amount'], $balance, 8) > 0) return response()->json(['message' => 'Insufficient available balance.'], 422);
        return response()->json(['success' => true, 'data' => ['currency' => $currency, 'amount' => (string) $data['amount'], 'fee' => '0', 'total' => (string) $data['amount'], 'available_balance' => $balance]]);
    }

    public function internalTransfer(Request $request, TransferService $transfers): JsonResponse
    {
        $key = (string) $request->header('Idempotency-Key', '');
        if (!preg_match('/^[A-Za-z0-9._:-]{16,160}$/', $key)) return response()->json(['message' => 'A valid Idempotency-Key is required.'], 422);
        $data = $request->validate(['currency' => ['required', 'string', 'max:16'], 'amount' => ['required', 'numeric', 'gt:0'], 'recipient_token' => ['required', 'string', 'max:2000']]);
        try { $recipientData = decrypt($data['recipient_token']); } catch (\Throwable) { return response()->json(['message' => 'Recipient verification expired. Verify the recipient again.'], 422); }
        if ((int) ($recipientData['sender_id'] ?? 0) !== (int) $request->user()->id || (int) ($recipientData['issued_at'] ?? 0) < now()->subMinutes(10)->timestamp) return response()->json(['message' => 'Recipient verification expired. Verify the recipient again.'], 422);
        $recipientId = (int) ($recipientData['id'] ?? 0);
        $recipient = User::query()->find($recipientId);
        if (!$recipient || $recipientId === (int) $request->user()->id) return response()->json(['message' => 'Verified recipient is no longer available.'], 422);
        $currency = strtoupper($data['currency']);
        $amount = (string) $data['amount'];
        if (!$this->assetEnabled($currency)) return response()->json(['message' => 'This asset is not enabled for internal sends.'], 422);
        $scopeKey = hash('sha256', $request->user()->id . ':send.internal:' . $key);
        $digest = hash('sha256', json_encode([$recipientId, $currency, $amount], JSON_THROW_ON_ERROR));

        try {
            $result = DB::transaction(function () use ($scopeKey, $digest, $request, $transfers, $recipientId, $currency, $amount): array {
                $record = FinancialOperationIdempotency::query()->where('idempotency_key', $scopeKey)->lockForUpdate()->first();
                if ($record) {
                    if (($record->request_hash['sha256'] ?? null) !== $digest) abort(409, 'This idempotency key was already used for a different transfer.');
                    if ($record->status === 'completed' && is_array($record->response_snapshot)) return $record->response_snapshot;
                    abort(409, 'This transfer is still being processed. Check its status before retrying.');
                }
                app(TransactionGuardService::class)->guardWithdrawal($request->user(), $amount);
                $reference = 'SEND-' . strtoupper(Str::random(20));
                $record = FinancialOperationIdempotency::query()->create(['idempotency_key' => $scopeKey, 'operation_type' => 'send.internal', 'reference' => $reference, 'status' => 'processing', 'request_hash' => ['sha256' => $digest]]);
                $transaction = $transfers->transfer((int) $request->user()->id, $recipientId, $currency, $amount, $reference, ['source' => 'send_page']);
                $snapshot = ['reference' => $reference, 'transaction_id' => $transaction->transaction_id, 'status' => $transaction->status instanceof TransactionStatus ? $transaction->status->value : (string) $transaction->status, 'currency' => $currency, 'amount' => $amount];
                $record->status = 'completed';
                $record->response_snapshot = $snapshot;
                $record->save();
                return $snapshot;
            });
        } catch (\Symfony\Component\HttpKernel\Exception\HttpException $exception) { throw $exception; }
        catch (RuntimeException $exception) { return response()->json(['message' => $exception->getMessage()], 422); }

        return response()->json(['success' => true, 'data' => $result], 201);
    }

    private function assetName(string $symbol): string { return (string) (collect(config('wallet.assets', []))->firstWhere('code', $symbol)['name'] ?? $symbol); }
    private function assetEnabled(string $symbol): bool { return collect(config('wallet.assets', []))->contains(fn (array $asset): bool => strtoupper((string) ($asset['code'] ?? '')) === $symbol); }
    private function maskEmail(string $email): string { [$name, $domain] = array_pad(explode('@', $email, 2), 2, ''); return $domain === '' ? '***' : substr($name, 0, 1) . '***@' . $domain; }
}
