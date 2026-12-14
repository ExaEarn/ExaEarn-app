<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Jobs\Kyc\NotifyJob;
use App\Jobs\Kyc\VerifyKycJob;
use App\Models\KycVerification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class KycController extends Controller
{
    public function upload(Request $request): JsonResponse
    {
        $user = $request->user();

        $maxAttempts = (int) config('kyc.rules.max_attempts_per_day', 5);
        $todayAttempts = KycVerification::query()
            ->where('user_id', $user->id)
            ->whereDate('created_at', today())
            ->count();

        if ($todayAttempts >= $maxAttempts) {
            return response()->json(['message' => 'Daily KYC attempt limit reached.'], 429);
        }

        $personalInfoFields = ['full_name', 'date_of_birth', 'nationality', 'residential_address'];
        $hasPersonalInfo = $request->hasAny($personalInfoFields);
        $personalInfoRules = $hasPersonalInfo
            ? [
                'full_name' => ['required', 'string', 'max:160'],
                'date_of_birth' => ['required', 'date_format:Y-m-d'],
                'nationality' => ['required', 'string', 'max:80'],
                'residential_address' => ['required', 'string', 'max:500'],
            ]
            : [
                'full_name' => ['sometimes', 'string', 'max:160'],
                'date_of_birth' => ['sometimes', 'date_format:Y-m-d'],
                'nationality' => ['sometimes', 'string', 'max:80'],
                'residential_address' => ['sometimes', 'string', 'max:500'],
            ];

        $payload = $request->validate(array_merge([
            'document' => ['required', 'file', 'max:'.(int) config('kyc.rules.upload_max_kb', 5120), 'mimetypes:'.implode(',', config('kyc.rules.allowed_doc_mimes', []))],
            'document_back' => [
                'sometimes',
                'file',
                'max:'.(int) config('kyc.rules.upload_max_kb', 5120),
                'mimetypes:'.implode(',', config('kyc.rules.allowed_doc_mimes', [])),
            ],
            'selfie' => ['required', 'file', 'max:'.(int) config('kyc.rules.upload_max_kb', 5120), 'mimetypes:'.implode(',', config('kyc.rules.allowed_selfie_mimes', []))],
            'document_type' => ['required', 'string', 'max:100'],
            'level' => ['required', 'integer', 'min:1', 'max:3'],
        ], $personalInfoRules));

        $documentPath = $request->file('document')->store('kyc/documents', 'local');
        $documentBackPath = $request->file('document_back')?->store('kyc/documents', 'local');
        $selfiePath = $request->file('selfie')->store('kyc/selfies', 'local');
        $personalInfo = $hasPersonalInfo ? [
            'full_name' => $payload['full_name'],
            'date_of_birth' => $payload['date_of_birth'],
            'nationality' => $payload['nationality'],
            'residential_address' => $payload['residential_address'],
        ] : null;

        $kyc = KycVerification::query()->create([
            'user_id' => $user->id,
            'status' => 'pending',
            'level' => (int) $payload['level'],
            'document' => $documentPath,
            'document_back' => $documentBackPath,
            'selfie' => $selfiePath,
            'document_type' => $payload['document_type'],
            'personal_info' => $personalInfo,
        ]);

        VerifyKycJob::dispatch($kyc->id);
        NotifyJob::dispatch($user->id, 'kyc.uploaded', 'KYC Uploaded', 'Your KYC documents were uploaded and are being verified.');

        return response()->json([
            'message' => 'KYC uploaded successfully and queued for verification.',
            'data' => [
                'id' => $kyc->id,
                'status' => $kyc->status,
                'level' => $kyc->level,
                'document_type' => $kyc->document_type,
                'submitted_at' => $kyc->created_at?->toIso8601String(),
            ],
        ], 202);
    }

    public function status(Request $request): JsonResponse
    {
        $kyc = KycVerification::query()
            ->where('user_id', $request->user()->id)
            ->latest('created_at')
            ->first();

        return response()->json([
            'data' => $kyc ? [
                'status' => $kyc->status,
                'level' => $kyc->level,
                'document_type' => $kyc->document_type,
                'submitted_at' => $kyc->created_at?->toIso8601String(),
                'updated_at' => $kyc->updated_at?->toIso8601String(),
            ] : null,
        ]);
    }
}
