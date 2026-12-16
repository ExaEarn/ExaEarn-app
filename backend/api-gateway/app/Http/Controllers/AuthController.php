<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\LoginDevice;
use App\Models\User;
use App\Models\ComplianceJurisdiction;
use App\Models\UserLegalConsent;
use App\Services\AuditLogService;
use App\Services\DashboardExperienceRegistry;
use App\Services\FraudDetectionService;
use App\Services\RateLimiterService;
use App\Services\ReferralService;
use App\Services\ProfileIdentityService;
use App\Services\ExperienceRecommendationService;
use App\Services\UserInitializationService;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use RuntimeException;
use App\Http\Middleware\Verify2FA;
use App\Notifications\DeveloperPasswordResetNotification;
use App\Services\SessionSecurityService;
use App\Services\RecentAuthenticationService;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\PersonalAccessToken;
use Webauthn\AttestationStatement\AttestationObjectLoader;
use Webauthn\AttestationStatement\AttestationStatementSupportManager;
use Webauthn\AttestationStatement\NoneAttestationStatementSupport;
use Webauthn\AuthenticatorAssertionResponse;
use Webauthn\AuthenticatorAssertionResponseValidator;
use Webauthn\AuthenticatorAttestationResponse;
use Webauthn\AuthenticatorAttestationResponseValidator;
use Webauthn\AuthenticatorDataLoader;
use Webauthn\CeremonyStep\CeremonyStepManagerFactory;
use Webauthn\CollectedClientData;
use Webauthn\PublicKeyCredentialCreationOptions;
use Webauthn\PublicKeyCredentialDescriptor;
use Webauthn\PublicKeyCredentialParameters;
use Webauthn\PublicKeyCredentialRequestOptions;
use Webauthn\PublicKeyCredentialRpEntity;
use Webauthn\PublicKeyCredentialSource;
use Webauthn\PublicKeyCredentialUserEntity;
use Webauthn\TrustPath\EmptyTrustPath;
use Ramsey\Uuid\Uuid;
use App\Services\ExaPay\Offline\OfflineDeviceAttestationVerifier;
use Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful;

class AuthController extends Controller
{
    private function portalSessionConfigurationError(Request $request)
    {
        $origin = (string) ($request->headers->get('Origin') ?: '');
        if ($origin === '') {
            return null;
        }

        $knownOrigins = array_values(array_filter((array) config('cors.allowed_origins', [])));
        $originHost = strtolower((string) parse_url($origin, PHP_URL_HOST));
        $isKnownPortalOrigin = in_array(rtrim($origin, '/'), array_map(static fn ($value) => rtrim((string) $value, '/'), $knownOrigins), true)
            || in_array($originHost, ['exaearn.com', 'www.exaearn.com', 'app.exaearn.com', 'admin.exaearn.com', 'developers.exaearn.com', 'listing.exaearn.com'], true);

        if ($isKnownPortalOrigin && !EnsureFrontendRequestsAreStateful::fromFrontend($request)) {
            return response()->json([
                'success' => false,
                'code' => 'PORTAL_SESSION_NOT_CONFIGURED',
                'message' => 'Secure browser authentication is unavailable for this portal. Please contact ExaEarn support.',
            ], 503);
        }

        return null;
    }

    private function tokenPayload(Request $request, User $user, string $name): array
    {
        if (EnsureFrontendRequestsAreStateful::fromFrontend($request)) {
            return [];
        }

        return ['token' => $user->createToken($name)->plainTextToken];
    }

    public function __construct(
        private readonly ReferralService $referralService,
        private readonly UserInitializationService $userInitializationService,
        private readonly RateLimiterService $rateLimiter,
        private readonly FraudDetectionService $fraudDetectionService,
        private readonly AuditLogService $auditLogService,
        private readonly ProfileIdentityService $profileIdentityService,
        private readonly ExperienceRecommendationService $experienceRecommendationService,
        private readonly SessionSecurityService $sessionSecurityService,
        private readonly RecentAuthenticationService $recentAuthenticationService,
    ) {
    }

    private function currentPersonalAccessTokenId(User $user): ?int
    {
        $token = $user->currentAccessToken();
        if (! $token instanceof PersonalAccessToken) {
            return null;
        }

        $tokenId = $token->getKey();

        return is_numeric($tokenId) ? (int) $tokenId : null;
    }

    private function userPayload(User $user): array
    {
        return array_merge($user->toArray(), [
            'profile_identity' => $this->profileIdentityService->identityFor($user, 'self'),
            'verification' => [
                'kyc_verified' => (bool) $user->kyc_verified_at,
                'kyc_level' => (int) ($user->kyc_level ?? 0),
                'verified_at' => optional($user->kyc_verified_at)->toIso8601String(),
            ],
        ]);
    }
    public function register(Request $request)
    {
        if ($configurationError = $this->portalSessionConfigurationError($request)) {
            return $configurationError;
        }

        $passwordRegex = (string) config('security.auth.strong_password_regex', '/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^\\w\\s]).{10,}$/');

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255'],
            'password' => ['required', 'string', 'min:10', 'regex:' . $passwordRegex, 'confirmed'],
            'referral_code' => ['nullable', 'string', 'max:32'],
            'dashboard_preferences' => ['nullable', 'array'],
            'dashboard_preferences.mode' => ['required_with:dashboard_preferences', 'in:all,personalized'],
            'dashboard_preferences.primary_interest' => ['nullable', 'in:' . implode(',', DashboardExperienceRegistry::KEYS)],
            'dashboard_preferences.selected_interests' => ['array', 'max:6'],
            'dashboard_preferences.selected_interests.*' => ['distinct', 'in:' . implode(',', DashboardExperienceRegistry::KEYS)],
            'dashboard_preferences.experience_level' => ['nullable', 'in:' . implode(',', ExperienceRecommendationService::EXPERIENCES)],
            'dashboard_preferences.primary_goal' => ['nullable', 'in:' . implode(',', ExperienceRecommendationService::GOALS)],
            'dashboard_preferences.interests' => ['nullable', 'array', 'max:3'],
            'dashboard_preferences.interests.*' => ['distinct', 'in:' . implode(',', ExperienceRecommendationService::INTERESTS)],
            'dashboard_preferences.selected_mode' => ['nullable', 'in:' . implode(',', ExperienceRecommendationService::MODES)],
            'dashboard_preferences.onboarding_version' => ['nullable', 'integer', 'min:4'],
            'dashboard_preferences.onboarding_completed' => ['nullable', 'boolean'],
            'registration_context' => ['nullable', 'string', 'in:exchange,developers,listing'],
            'country' => ['required_if:registration_context,listing', 'nullable', 'string', 'size:2'],
            'terms_accepted' => ['exclude_unless:registration_context,listing', 'required', 'accepted'],
            'listing_terms_accepted' => ['exclude_unless:registration_context,listing', 'required', 'accepted'],
            'legal_consent' => ['sometimes', 'accepted'],
            'legal_acceptances' => ['nullable', 'array', 'max:30'],
            'legal_acceptances.*' => ['required', 'integer', 'distinct', 'exists:legal_document_versions,id'],
        ]);

        $legalRegion = strtoupper((string) ($validated['country'] ?? $request->input('country', 'GLOBAL')));
        $requiredLegal = app(\App\Services\LegalDocumentService::class)->requiredForRegistration($legalRegion);
        $requiredLegalIds = collect($requiredLegal)->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $acceptedLegalIds = collect($validated['legal_acceptances'] ?? [])->map(fn ($id) => (int) $id)->sort()->values()->all();
        if ($requiredLegalIds !== [] && (!$request->boolean('legal_consent') || $requiredLegalIds !== $acceptedLegalIds)) {
            return response()->json(['success' => false, 'message' => 'Review and accept the current required legal documents before creating your account.', 'code' => 'LEGAL_ACCEPTANCE_REQUIRED', 'data' => ['required_documents' => $requiredLegal]], 422);
        }

        $email = strtolower(trim((string) $validated['email']));

        if (($validated['registration_context'] ?? null) === 'listing') {
            $country = strtoupper((string) $validated['country']);
            $jurisdiction = ComplianceJurisdiction::query()->where('country_code', $country)->first();
            $available = $jurisdiction
                && in_array($jurisdiction->status, ['ACTIVE', 'ALLOWED', 'SUPPORTED'], true)
                && (!$jurisdiction->effective_from || $jurisdiction->effective_from->lte(now()))
                && (!$jurisdiction->effective_to || $jurisdiction->effective_to->gt(now()));

            if (!$available) {
                return response()->json([
                    'success' => false,
                    'message' => 'ExaEarn services are currently unavailable in this jurisdiction.',
                    'code' => 'JURISDICTION_RESTRICTED',
                    'errors' => ['country' => ['Registration is currently unavailable in this region.']],
                ], 422);
            }

            $validated['country'] = $country;
        }

        if (User::where('email', $email)->exists()) {
            return response()->json([
                'success' => false,
                'message' => 'Account already exists. Please login.',
                'code' => 'ACCOUNT_EXISTS',
            ], 409);
        }

        try {
            $dashboardPreferences = $this->normalizeOnboardingPreferences((array) ($validated['dashboard_preferences'] ?? []));
            $user = DB::transaction(function () use ($validated, $email, $request, $dashboardPreferences, $requiredLegal, $legalRegion): User {
                $user = User::create([
                    'name' => trim((string) $validated['name']),
                    'email' => $email,
                    'password' => Hash::make($validated['password']),
                    'unique_user_id' => $this->generateUniqueUserId(),
                    'preferences' => $dashboardPreferences !== [] ? ['dashboard' => $dashboardPreferences] : null,
                    'residence_country' => $validated['country'] ?? null,
                ]);

                if (($validated['registration_context'] ?? null) === 'listing') {
                    $consentContext = ['registration_context' => 'listing'];
                    $fingerprints = [
                        'ip_address_hash' => hash('sha256', (string) $request->ip()),
                        'user_agent_hash' => hash('sha256', (string) $request->userAgent()),
                    ];
                    UserLegalConsent::query()->create(array_merge($fingerprints, [
                        'user_id' => $user->id,
                        'consent_type' => 'EXAEARN_TERMS_AND_PRIVACY',
                        'document_version' => (string) config('listing.account_terms_version'),
                        'accepted_at' => now(),
                        'context' => $consentContext,
                    ]));
                    UserLegalConsent::query()->create(array_merge($fingerprints, [
                        'user_id' => $user->id,
                        'consent_type' => 'LISTING_PORTAL_TERMS',
                        'document_version' => (string) config('listing.portal_terms_version'),
                        'accepted_at' => now(),
                        'context' => $consentContext,
                    ]));
                }

                if ($requiredLegal !== []) {
                    $versions = \App\Models\LegalDocumentVersion::query()->with('document')->whereIn('id', array_map('intval', $validated['legal_acceptances'] ?? []))->get();
                    app(\App\Services\LegalDocumentService::class)->recordAcceptances($user, $versions->all(), $legalRegion, 'registration', $request->ip(), $request->userAgent());
                }

                $this->referralService->ensureReferralCode($user);

                if (!empty($validated['referral_code'])) {
                    $this->referralService->bindReferral($user, (string) $validated['referral_code'], [
                        'ip_address' => $request->ip(),
                        'user_agent' => (string) $request->userAgent(),
                    ]);
                }

                return $user->fresh();
            });

            $this->userInitializationService->initializeUser($user);
        } catch (RuntimeException $exception) {
            return response()->json([
                'success' => false,
                'message' => $exception->getMessage()
            ], 422);
        }

        $this->logAudit($user->id, 'auth_registered', $request, [
            'referral_code_used' => $validated['referral_code'] ?? null,
        ]);

        \App\Services\AuditService::log($user->id, 'auth', 'register', [
            'referral_code_used' => $validated['referral_code'] ?? null,
        ]);

        Auth::login($user);
        $request->session()->regenerate();
        $request->session()->put('auth_recent_at', time());
        $request->session()->put('auth_portal', ($validated['registration_context'] ?? null) === 'listing' ? 'listing' : 'exchange');
        if (!$user->hasVerifiedEmail()) {
            $user->sendEmailVerificationNotification();
            $this->auditLogService->log($user->id, 'auth_email_verification_sent', $request, [
                'registration_context' => $validated['registration_context'] ?? 'exchange',
            ]);
        }

        return response()->json([
            'success' => true,
            'message' => 'Account created successfully.',
            ...$this->tokenPayload($request, $user, 'auth_token'),
            'user' => $this->userPayload($user->fresh()),
            'next' => match ($validated['registration_context'] ?? null) {
                'developers' => 'developer_email_verification',
                'listing' => 'listing_email_verification',
                default => 'account_onboarding',
            },
        ], 201);
    }

    public function verifyEmail(Request $request, int $id, string $hash)
    {
        $user = $request->user();
        abort_unless($user && (int) $user->id === $id, 403);
        abort_unless(hash_equals(sha1($user->getEmailForVerification()), $hash), 403);

        if (!$user->hasVerifiedEmail()) {
            $user->markEmailAsVerified();
            $this->auditLogService->log($user->id, 'auth_email_verified', $request, ['source' => 'developers']);
        }

        if ($request->session()->get('auth_portal') === 'listing') {
            return redirect(rtrim((string) config('app.listing_portal_url'), '/') . '/?verified=1');
        }

        return redirect(rtrim((string) config('app.developer_portal_url'), '/') . '/developers/onboarding?verified=1');
    }

    public function resendEmailVerification(Request $request)
    {
        $user = $request->user();
        if (!$user->hasVerifiedEmail()) {
            $user->sendEmailVerificationNotification();
            $this->auditLogService->log($user->id, 'auth_email_verification_resent', $request);
        }

        return response()->json([
            'success' => true,
            'message' => 'If verification is pending, a new email has been sent.',
        ]);
    }

    private function normalizeOnboardingPreferences(array $preferences): array
    {
        if (! isset($preferences['experience_level'], $preferences['primary_goal'])) return $preferences;
        $interests = array_values($preferences['interests'] ?? $this->experienceRecommendationService->inferInterests((string) $preferences['primary_goal']));
        $recommendation = $this->experienceRecommendationService->recommend((string) $preferences['experience_level'], (string) $preferences['primary_goal'], $interests);
        $legacy = $this->experienceRecommendationService->legacyIntent((string) $preferences['primary_goal']);
        return array_merge($preferences, [
            'mode' => 'personalized', 'primary_interest' => $legacy, 'selected_interests' => [$legacy],
            'interests' => $interests, 'recommended_mode' => $recommendation['recommended_mode'],
            'selected_mode' => $preferences['selected_mode'] ?? $recommendation['recommended_mode'],
            'recommendation_reason_codes' => $recommendation['reason_codes'], 'onboarding_version' => 4,
            'onboarding_completed' => true, 'completed_at' => now()->toISOString(),
        ]);
    }

    public function checkAccount(Request $request)
    {
        $validatedEmail = $request->validate([
            'email' => ['required', 'email', 'max:255'],
        ]);

        $email = strtolower(trim((string) $validatedEmail['email']));
        $exists = User::where('email', $email)->exists();

        if ($exists) {
            return response()->json([
                'success' => false,
                'exists' => true,
                'message' => 'Account already exists. Please login.',
                'code' => 'ACCOUNT_EXISTS',
            ], 409);
        }

        if ($request->boolean('validate_credentials')) {
            $passwordRegex = (string) config('security.auth.strong_password_regex', '/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^\\w\\s]).{10,}$/');

            $request->merge(['email' => $email]);
            $request->validate([
                'name' => ['required', 'string', 'max:255'],
                'email' => ['required', 'email', 'max:255'],
                'password' => ['required', 'string', 'min:10', 'regex:' . $passwordRegex, 'confirmed'],
                'referral_code' => ['nullable', 'string', 'max:32'],
            ]);

            $referralCode = strtoupper(trim((string) $request->input('referral_code', '')));
            if ($referralCode !== '' && !User::where('referral_code', $referralCode)->exists()) {
                return response()->json([
                    'success' => false,
                    'exists' => false,
                    'message' => 'Referral code is invalid.',
                    'code' => 'INVALID_REFERRAL_CODE',
                ], 422);
            }
        }

        return response()->json([
            'success' => true,
            'exists' => false,
            'message' => 'Account details accepted. Continue onboarding.',
        ]);
    }

    public function login(Request $request)
    {
        if ($configurationError = $this->portalSessionConfigurationError($request)) {
            return $configurationError;
        }

        $validated = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:255'],
            'device_fingerprint' => ['nullable', 'string', 'max:2048'],
            'two_factor_code' => ['nullable', 'string', 'size:6'],
        ]);

        $identifier = strtolower(trim((string) $validated['email']));
        $ip = (string) $request->ip();
        $keyByIp = 'security:login:ip:' . $ip;
        $keyByUser = 'security:login:user:' . hash('sha256', $identifier);
        $maxAttempts = (int) config('security.auth.max_login_attempts', 5);
        $decaySeconds = (int) config('security.auth.login_decay_seconds', 60);

        if ($this->rateLimiter->tooManyAttempts($keyByIp, $maxAttempts, $decaySeconds)
            || $this->rateLimiter->tooManyAttempts($keyByUser, $maxAttempts, $decaySeconds)) {
            return response()->json([
                'success' => false,
                'message' => 'Too many login attempts. Please retry shortly.',
                'retry_in_seconds' => max($this->rateLimiter->availableIn($keyByIp), $this->rateLimiter->availableIn($keyByUser)),
            ], 429);
        }

        $user = User::where('email', $identifier)->first();

        if (!$user) {
            $this->rateLimiter->hit($keyByIp, $decaySeconds);
            $this->rateLimiter->hit($keyByUser, $decaySeconds);
            return response()->json([
                'success' => false,
                'message' => 'Incorrect email or password.',
                'code' => 'INVALID_CREDENTIALS',
            ], 401);
        }

        if (!Hash::check($validated['password'], $user->password)) {
            $this->rateLimiter->hit($keyByIp, $decaySeconds);
            $this->rateLimiter->hit($keyByUser, $decaySeconds);
            $this->logAudit($user->id, 'auth_login_failed', $request, [
                'email' => $identifier,
            ]);

            \App\Services\AuditService::logFailed($user->id, 'auth', 'login_failed', [
                'email' => $identifier,
            ]);

            $this->fraudDetectionService->recordFailedLogin($user, $ip, (string) $request->userAgent());
            event('user.failed_login', [
                'user_id' => $user->id,
                'ip' => $ip,
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Invalid credentials.',
                'code' => 'INVALID_CREDENTIALS',
            ], 401);
        }

        $accountStatus = strtoupper((string) ($user->account_status ?: 'FULLY_ACTIVE'));
        if (!in_array($accountStatus, ['ACTIVE', 'FULLY_ACTIVE'], true)) {
            $this->auditLogService->log($user->id, 'auth_login_blocked_account_status', $request, ['status' => $accountStatus]);
            return response()->json([
                'success' => false,
                'message' => 'This account cannot sign in. Please use account recovery or contact support.',
                'code' => in_array($accountStatus, ['LOCKED', 'SECURITY_LOCKED'], true) ? 'ACCOUNT_LOCKED' : 'ACCOUNT_DISABLED',
            ], 403);
        }

        if ($user->two_factor_enabled) {
            $code = (string) ($validated['two_factor_code'] ?? '');
            if ($code === '') {
                return response()->json([
                    'success' => false,
                    'message' => 'Enter the code from your authenticator app.',
                    'code' => '2FA_REQUIRED',
                ], 428);
            }
            if (!$user->two_factor_secret || !Verify2FA::verifyCode((string) $user->two_factor_secret, $code)) {
                $this->rateLimiter->hit($keyByUser, $decaySeconds);
                $this->auditLogService->log($user->id, 'auth_2fa_failed', $request);
                return response()->json([
                    'success' => false,
                    'message' => 'The authentication code is invalid or expired.',
                    'code' => 'INVALID_2FA_CODE',
                ], 422);
            }
            $this->auditLogService->log($user->id, 'auth_2fa_success', $request);
        }

        if (!Auth::attempt(['email' => $identifier, 'password' => $validated['password']])) {
            $this->rateLimiter->hit($keyByIp, $decaySeconds);
            $this->rateLimiter->hit($keyByUser, $decaySeconds);
            $this->logAudit($user->id, 'auth_login_failed', $request, [
                'email' => $identifier,
            ]);

            \App\Services\AuditService::logFailed($user->id, 'auth', 'login_failed', [
                'email' => $identifier,
            ]);

            $this->fraudDetectionService->recordFailedLogin($user, $ip, (string) $request->userAgent());
            event('user.failed_login', [
                'user_id' => $user->id,
                'ip' => $ip,
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Invalid credentials.',
                'code' => 'INVALID_CREDENTIALS',
            ], 401);
        }

        $this->rateLimiter->clear($keyByIp);
        $this->rateLimiter->clear($keyByUser);

        $risk = $this->fraudDetectionService->analyzeLogin(
            $user,
            $ip,
            (string) $request->userAgent(),
            $validated['device_fingerprint'] ?? null,
        );

        if (($risk['risk_level'] ?? 'LOW') === 'HIGH') {
            Auth::logout();

            $this->auditLogService->log($user->id, 'auth_login_blocked_security', $request, [
                'risk' => $risk,
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Login blocked. Please contact support.',
                'risk' => $risk,
            ], 403);
        }

        $this->recordLoginDevice(
            $user,
            $request,
            (string) ($validated['device_name'] ?? 'web'),
            $validated['device_fingerprint'] ?? null,
        );

        $request->session()->regenerate();
        $this->logAudit($user->id, 'auth_login_success', $request);

        \App\Services\AuditService::log($user->id, 'auth', 'login');

        event('user.login', [
            'user_id' => $user->id,
            'ip' => $ip,
            'risk_level' => $risk['risk_level'] ?? 'LOW',
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Login successful.',
            ...$this->tokenPayload($request, $user, 'auth_token'),
            'user' => $this->userPayload($user->fresh()),
            'legal_acceptance_required' => app(\App\Services\LegalDocumentService::class)->requiredForLogin($user, strtoupper((string) ($user->residence_country ?: 'GLOBAL'))),
            'risk' => $risk,
        ]);
    }

    private function generateUniqueUserId(): string
    {
        do {
            $id = 'EXA-' . strtoupper(Str::random(10));
        } while (User::where('unique_user_id', $id)->exists());

        return $id;
    }

    /*
    public function oldRegister(Request $request)
    {
        $passwordRegex = (string) config('security.auth.strong_password_regex', '/^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)(?=.*[^\\w\\s]).{10,}$/');

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:10', 'regex:' . $passwordRegex, 'confirmed'],
            'referral_code' => ['nullable', 'string', 'max:32'],
        ]);

        $user = User::create([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'password' => Hash::make($validated['password']),
            'unique_user_id' => Str::uuid()->toString(),
        ]);

        $this->referralService->ensureReferralCode($user);

        if (!empty($validated['referral_code'])) {
            try {
                $this->referralService->bindReferral($user, (string) $validated['referral_code'], [
                    'ip_address' => $request->ip(),
                    'user_agent' => (string) $request->userAgent(),
                ]);
            } catch (RuntimeException $exception) {
                $user->delete();

                return response()->json([
                    'success' => false,
                    'message' => $exception->getMessage()
                ], 422);
            }
        }

        // User Initialization Engine
        $this->userInitializationService->initializeUser($user);

        $this->logAudit($user->id, 'auth_registered', $request, [
            'referral_code_used' => $validated['referral_code'] ?? null,
        ]);

        \App\Services\AuditService::log($user->id, 'auth', 'register', [
            'referral_code_used' => $validated['referral_code'] ?? null,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Account created successfully. Please login.',
        ]);
    }

    public function oldLogin(Request $request)
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:255'],
            'device_fingerprint' => ['nullable', 'string', 'max:2048'],
        ]);

        $identifier = strtolower((string) $validated['email']);
        $ip = (string) $request->ip();
        $keyByIp = 'security:login:ip:' . $ip;
        $keyByUser = 'security:login:user:' . hash('sha256', $identifier);
        $maxAttempts = (int) config('security.auth.max_login_attempts', 5);
        $decaySeconds = (int) config('security.auth.login_decay_seconds', 60);

        if ($this->rateLimiter->tooManyAttempts($keyByIp, $maxAttempts, $decaySeconds)
            || $this->rateLimiter->tooManyAttempts($keyByUser, $maxAttempts, $decaySeconds)) {
            return response()->json([
                'success' => false,
                'message' => 'Too many login attempts. Please retry shortly.',
                'retry_in_seconds' => max($this->rateLimiter->availableIn($keyByIp), $this->rateLimiter->availableIn($keyByUser)),
            ], 429);
        }

        $user = User::where('email', $validated['email'])->first();

        if (!$user) {
            $this->rateLimiter->hit($keyByIp, $decaySeconds);
            $this->rateLimiter->hit($keyByUser, $decaySeconds);
            return response()->json([
                'success' => false,
                'message' => 'Account does not exist. Please create an account.',
            ], 401);
        }

        if (!Hash::check($validated['password'], $user->password)) {
            $this->rateLimiter->hit($keyByIp, $decaySeconds);
            $this->rateLimiter->hit($keyByUser, $decaySeconds);
            $this->logAudit($user->id, 'auth_login_failed', $request, [
                'email' => $validated['email'],
            ]);

            \App\Services\AuditService::logFailed($user->id, 'auth', 'login_failed', [
                'email' => $validated['email'],
            ]);

            $this->fraudDetectionService->recordFailedLogin($user, $ip, (string) $request->userAgent());
            event('user.failed_login', [
                'user_id' => $user->id,
                'ip' => $ip,
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Invalid credentials',
            ], 401);
        }

        if (!Auth::attempt(['email' => $validated['email'], 'password' => $validated['password']])) {
            $this->rateLimiter->hit($keyByIp, $decaySeconds);
            $this->rateLimiter->hit($keyByUser, $decaySeconds);
            $this->logAudit($user->id, 'auth_login_failed', $request, [
                'email' => $validated['email'],
            ]);

            \App\Services\AuditService::logFailed($user->id, 'auth', 'login_failed', [
                'email' => $validated['email'],
            ]);

            $this->fraudDetectionService->recordFailedLogin($user, $ip, (string) $request->userAgent());
            event('user.failed_login', [
                'user_id' => $user->id,
                'ip' => $ip,
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Invalid credentials',
            ], 401);
        }

        $this->rateLimiter->clear($keyByIp);
        $this->rateLimiter->clear($keyByUser);

        $risk = $this->fraudDetectionService->analyzeLogin(
            $user,
            $ip,
            (string) $request->userAgent(),
            $validated['device_fingerprint'] ?? null,
        );

        if (($risk['risk_level'] ?? 'LOW') === 'HIGH') {
            Auth::logout();

            $this->auditLogService->log($user->id, 'auth_login_blocked_security', $request, [
                'risk' => $risk,
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Login blocked. Please contact support.',
                'risk' => $risk,
            ], 403);
        }

        $this->recordLoginDevice(
            $user,
            $request,
            (string) ($validated['device_name'] ?? 'web'),
            $validated['device_fingerprint'] ?? null,
        );

        $request->session()->regenerate();
        $this->logAudit($user->id, 'auth_login_success', $request);

        \App\Services\AuditService::log($user->id, 'auth', 'login');

        event('user.login', [
            'user_id' => $user->id,
            'ip' => $ip,
            'risk_level' => $risk['risk_level'] ?? 'LOW',
        ]);

        return response()->json([
            'success' => true,
            'user' => $user,
            'risk' => $risk,
        ]);
    }
    */

    public function smartAccessStatus(Request $request)
    {
        $credential = DB::table('smart_access_credentials')
            ->where('user_id', $request->user()->id)
            ->whereNull('revoked_at')
            ->first();
        $device = DB::table('smart_access_account_sessions')
            ->where('user_id', $request->user()->id)
            ->whereNull('revoked_at')
            ->orderByDesc('updated_at')
            ->first();

        return response()->json([
            'success' => true,
            'enrolled' => $credential !== null,
            'locked' => $credential !== null && $credential->locked_until && strtotime((string) $credential->locked_until) > time(),
            'enrolled_at' => $credential?->enrolled_at,
            'last_changed_at' => $credential?->last_changed_at,
            'preferred_method' => $device?->preferred_method ?: 'password',
        ]);
    }

    public function smartAccessChallenge(Request $request)
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'purpose' => ['sometimes', 'string', 'in:login,enrollment'],
        ]);
        $identifier = strtolower(trim((string) $validated['email']));
        $user = User::where('email', $identifier)->first();
        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Smart Access challenge unavailable.',
                'code' => 'SMART_ACCESS_NOT_AVAILABLE',
            ], 404);
        }

        $purpose = (string) ($validated['purpose'] ?? 'login');
        $passcode = DB::table('smart_access_credentials')
            ->where('user_id', $user->id)
            ->whereNull('revoked_at')
            ->exists();
        if ($purpose === 'login' && !$passcode) {
            return response()->json([
                'success' => false,
                'message' => 'Smart Access is not enrolled.',
                'code' => 'SMART_ACCESS_NOT_ENROLLED',
            ], 404);
        }

        $challenge = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        DB::table('smart_access_login_challenges')->where('user_id', $user->id)
            ->whereNull('consumed_at')
            ->where('purpose', $purpose)
            ->update(['consumed_at' => now()]);
        DB::table('smart_access_login_challenges')->insert([
            'user_id' => $user->id,
            'challenge_digest' => hash('sha256', $challenge),
            'purpose' => (string) ($validated['purpose'] ?? 'login'),
            'expires_at' => now()->addSeconds(60),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return response()->json([
            'success' => true,
            'challenge' => $challenge,
            'expires_in' => 60,
        ]);
    }

    public function smartAccessDeviceEnroll(Request $request, OfflineDeviceAttestationVerifier $verifier)
    {
        $validated = $request->validate([
            'public_key_pem' => ['required', 'string', 'max:4096'],
            'public_key_digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/'],
            'security_level' => ['nullable', 'string', 'max:64'],
            'challenge' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{43,64}$/'],
            'challenge_signature' => ['required', 'string', 'regex:/^[A-Za-z0-9+\/]+={0,2}$/', 'max:2048'],
            'attestation_format' => ['nullable', 'string', 'in:android_keystore,strongbox,ios_app_attest'],
            'attestation' => ['nullable', 'array'],
        ]);
        $publicKey = (string) $validated['public_key_pem'];
        $digest = hash('sha256', $publicKey);
        if (!hash_equals((string) $validated['public_key_digest'], $digest)) {
            return response()->json([
                'success' => false,
                'message' => 'The device public key binding is invalid.',
                'code' => 'INVALID_DEVICE_KEY_BINDING',
            ], 422);
        }
        $keyResource = openssl_pkey_get_public($publicKey);
        if ($keyResource === false) {
            return response()->json([
                'success' => false,
                'message' => 'The device public key is malformed.',
                'code' => 'INVALID_DEVICE_KEY',
            ], 422);
        }
        $keyDetails = openssl_pkey_get_details($keyResource);
        if (!is_array($keyDetails)
            || !isset($keyDetails['ec'])
            || ($keyDetails['ec']['curve_name'] ?? null) !== 'prime256v1') {
            return response()->json([
                'success' => false,
                'message' => 'Only P-256 device keys are supported.',
                'code' => 'UNSUPPORTED_DEVICE_KEY',
            ], 422);
        }

        $challengeRecord = DB::table('smart_access_login_challenges')
            ->where('user_id', $request->user()->id)
            ->where('purpose', 'enrollment')
            ->where('challenge_digest', hash('sha256', (string) $validated['challenge']))
            ->whereNull('consumed_at')
            ->where('expires_at', '>', now())
            ->first();
        $signature = base64_decode((string) $validated['challenge_signature'], true);
        $payload = 'EXAEARN_SMART_ACCESS_ENROLLMENT_V1|'.(string) $request->user()->unique_user_id.'|'.(string) $validated['challenge'];
        if (!$challengeRecord || $signature === false
            || openssl_verify($payload, $signature, $keyResource, OPENSSL_ALGO_SHA256) !== 1) {
            if ($challengeRecord) {
                DB::table('smart_access_login_challenges')->where('id', $challengeRecord->id)->update([
                    'consumed_at' => now(),
                    'updated_at' => now(),
                ]);
            }
            return response()->json([
                'success' => false,
                'message' => 'A valid device-key enrollment challenge is required.',
                'code' => 'SMART_ACCESS_ENROLLMENT_PROOF_REQUIRED',
            ], 422);
        }
        DB::table('smart_access_login_challenges')->where('id', $challengeRecord->id)->update([
            'consumed_at' => now(),
            'updated_at' => now(),
        ]);

        $now = now();
        $attestationFormat = (string) ($validated['attestation_format'] ?? '');
        $attestation = (array) ($validated['attestation'] ?? []);
        $attestationResult = [
            'status' => 'NOT_VERIFIED',
            'trust_class' => 'SOFTWARE_ONLY',
            'reason_code' => 'no_platform_attestation_submitted',
        ];
        if ($attestationFormat !== '' && $attestation !== []) {
            $attestationResult = $verifier->verify(
                'smart-access-'.$request->user()->id,
                $publicKey,
                $digest,
                $attestationFormat,
                (string) $validated['challenge'],
                $attestation,
            );
        }
        DB::table('smart_access_device_credentials')->updateOrInsert(
            ['user_id' => $request->user()->id, 'public_key_digest' => $digest],
            [
                'public_key_pem' => $publicKey,
                'security_level' => (string) ($validated['security_level'] ?? 'UNKNOWN'),
                'attestation_format' => $attestationFormat !== '' ? $attestationFormat : null,
                'attestation_status' => (string) ($attestationResult['status'] ?? 'NOT_VERIFIED'),
                'trust_class' => (string) ($attestationResult['trust_class'] ?? 'SOFTWARE_ONLY'),
                'attestation_digest' => is_string($attestationResult['attestation_digest'] ?? null)
                    ? (string) $attestationResult['attestation_digest'] : null,
                'attestation_verified_at' => ($attestationResult['status'] ?? '') === 'VERIFIED' ? $now : null,
                'app_attest_key_id' => is_string($attestationResult['app_attest_key_id'] ?? null)
                    ? (string) $attestationResult['app_attest_key_id'] : null,
                'app_attest_counter' => is_int($attestationResult['app_attest_counter'] ?? null)
                    ? (int) $attestationResult['app_attest_counter'] : null,
                'app_attest_binding_digest' => is_string($attestationResult['attestation_digest'] ?? null)
                    && $attestationFormat === 'ios_app_attest'
                    ? (string) $attestationResult['attestation_digest'] : null,
                'app_attest_verified_at' => ($attestationFormat === 'ios_app_attest'
                    && ($attestationResult['status'] ?? '') === 'VERIFIED') ? $now : null,
                'enrolled_at' => $now,
                'revoked_at' => null,
                'updated_at' => $now,
            ],
        );
        $this->auditLogService->log($request->user()->id, 'smart_access_device_key_enrolled', $request);
        return response()->json([
            'success' => true,
            'public_key_digest' => $digest,
            'attestation_status' => (string) ($attestationResult['status'] ?? 'NOT_VERIFIED'),
            'trust_class' => (string) ($attestationResult['trust_class'] ?? 'SOFTWARE_ONLY'),
        ]);
    }

    public function smartAccessDeviceRevoke(Request $request)
    {
        $validated = $request->validate([
            'public_key_digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/'],
        ]);
        $deviceDigest = (string) $validated['public_key_digest'];
        $updated = DB::table('smart_access_device_credentials')
            ->where('user_id', $request->user()->id)
            ->where('public_key_digest', $deviceDigest)
            ->update(['revoked_at' => now(), 'updated_at' => now()]);
        if ($updated > 0) {
            $request->user()->tokens()->where('name', 'smart_access_auth_token')->delete();
            DB::table('smart_access_login_challenges')->where('user_id', $request->user()->id)
                ->whereNull('consumed_at')
                ->update(['consumed_at' => now(), 'updated_at' => now()]);
            DB::table('smart_access_offline_authorizations')
                ->where('user_id', $request->user()->id)
                ->where('device_key_digest', $deviceDigest)
                ->whereNull('revoked_at')
                ->update(['revoked_at' => now(), 'updated_at' => now()]);
        }
        $this->auditLogService->log($request->user()->id, 'smart_access_device_key_revoked', $request);
        return response()->json(['success' => true, 'revoked' => $updated > 0]);
    }

    public function smartAccessPasscodeEnroll(Request $request)
    {
        $validated = $request->validate([
            'passcode' => ['required', 'string', 'regex:/^\d{7}$/'],
            'passcode_confirmation' => ['required', 'same:passcode'],
        ]);

        $now = now();
        $existing = DB::table('smart_access_credentials')->where('user_id', $request->user()->id)->exists();
        if ($existing) {
            DB::table('smart_access_credentials')->where('user_id', $request->user()->id)->update([
                'passcode_hash' => Hash::make((string) $validated['passcode']),
                'failed_attempts' => 0,
                'locked_until' => null,
                'enrolled_at' => $now,
                'last_changed_at' => $now,
                'revoked_at' => null,
                'updated_at' => $now,
            ]);
            $request->user()->tokens()->where('name', 'smart_access_auth_token')->delete();
        } else {
            DB::table('smart_access_credentials')->insert([
                'user_id' => $request->user()->id,
                'passcode_hash' => Hash::make((string) $validated['passcode']),
                'failed_attempts' => 0,
                'locked_until' => null,
                'enrolled_at' => $now,
                'last_changed_at' => $now,
                'revoked_at' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }

        $this->auditLogService->log($request->user()->id, 'smart_access_passcode_enrolled', $request);
        return response()->json(['success' => true, 'enrolled' => true]);
    }

    public function smartAccessPasscodeChange(Request $request)
    {
        $validated = $request->validate([
            'current_passcode' => ['required', 'string', 'regex:/^\d{7}$/'],
            'passcode' => ['required', 'string', 'regex:/^\d{7}$/', 'different:current_passcode'],
            'passcode_confirmation' => ['required', 'same:passcode'],
        ]);

        $credential = DB::table('smart_access_credentials')
            ->where('user_id', $request->user()->id)
            ->whereNull('revoked_at')
            ->first();
        if (!$credential || !Hash::check((string) $validated['current_passcode'], (string) $credential->passcode_hash)) {
            return response()->json([
                'success' => false,
                'message' => 'The current passcode is invalid.',
                'code' => 'INVALID_PASSCODE',
            ], 422);
        }

        $now = now();
        DB::table('smart_access_credentials')->where('user_id', $request->user()->id)->update([
            'passcode_hash' => Hash::make((string) $validated['passcode']),
            'failed_attempts' => 0,
            'locked_until' => null,
            'last_changed_at' => $now,
            'updated_at' => $now,
        ]);
        $this->auditLogService->log($request->user()->id, 'smart_access_passcode_changed', $request);
        return response()->json(['success' => true]);
    }

    public function smartAccessPasscodeRevoke(Request $request)
    {
        $now = now();
        DB::table('smart_access_credentials')->where('user_id', $request->user()->id)->update([
            'revoked_at' => $now,
            'locked_until' => null,
            'updated_at' => $now,
        ]);
        $request->user()->tokens()->where('name', 'smart_access_auth_token')->delete();
        DB::table('smart_access_login_challenges')->where('user_id', $request->user()->id)
            ->whereNull('consumed_at')
            ->update(['consumed_at' => $now, 'updated_at' => $now]);
        $this->auditLogService->log($request->user()->id, 'smart_access_passcode_revoked', $request);
        return response()->json(['success' => true, 'enrolled' => false]);
    }

    public function smartAccessPasscodeLogin(Request $request)
    {
        if ($configurationError = $this->portalSessionConfigurationError($request)) {
            return $configurationError;
        }

        $validated = $request->validate([
            'email' => ['required', 'email'],
            'passcode' => ['required', 'string', 'regex:/^\d{7}$/'],
            'challenge' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{43,64}$/'],
            'challenge_signature' => ['required', 'string', 'regex:/^[A-Za-z0-9+\/]+={0,2}$/', 'max:2048'],
            'public_key_digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/'],
            'device_name' => ['nullable', 'string', 'max:255'],
            'device_fingerprint' => ['nullable', 'string', 'max:2048'],
            'two_factor_code' => ['nullable', 'string', 'size:6'],
        ]);

        $identifier = strtolower(trim((string) $validated['email']));
        $ip = (string) $request->ip();
        $keyByIp = 'security:smart-access:ip:' . $ip;
        $keyByUser = 'security:smart-access:user:' . hash('sha256', $identifier);
        $maxAttempts = 5;
        $decaySeconds = 900;

        if ($this->rateLimiter->tooManyAttempts($keyByIp, $maxAttempts, $decaySeconds)
            || $this->rateLimiter->tooManyAttempts($keyByUser, $maxAttempts, $decaySeconds)) {
            return response()->json([
                'success' => false,
                'message' => 'Smart Access is temporarily locked. Use account password or try again later.',
                'code' => 'SMART_ACCESS_LOCKED',
                'retry_in_seconds' => max($this->rateLimiter->availableIn($keyByIp), $this->rateLimiter->availableIn($keyByUser)),
            ], 429);
        }

        $user = User::where('email', $identifier)->first();
        $credential = $user ? DB::table('smart_access_credentials')
            ->where('user_id', $user->id)
            ->whereNull('revoked_at')
            ->first() : null;

        $challengeRecord = $user ? DB::table('smart_access_login_challenges')
            ->where('user_id', $user->id)
            ->where('purpose', 'login')
            ->where('challenge_digest', hash('sha256', (string) $validated['challenge']))
            ->whereNull('consumed_at')
            ->where('expires_at', '>', now())
            ->first() : null;
        $deviceCredential = $user ? DB::table('smart_access_device_credentials')
            ->where('user_id', $user->id)
            ->where('public_key_digest', (string) $validated['public_key_digest'])
            ->where('attestation_status', 'VERIFIED')
            ->where('trust_class', 'VERIFIED_HARDWARE')
            ->whereNull('revoked_at')
            ->first() : null;

        $deviceProofValid = false;
        if ($challengeRecord && $deviceCredential) {
            $payload = 'EXAEARN_SMART_ACCESS_V1|'.(string) $user->unique_user_id.'|'.(string) $validated['challenge'];
            $signature = base64_decode((string) $validated['challenge_signature'], true);
            $publicKey = openssl_pkey_get_public((string) $deviceCredential->public_key_pem);
            if ($signature !== false && $publicKey !== false) {
                $deviceProofValid = openssl_verify($payload, $signature, $publicKey, OPENSSL_ALGO_SHA256) === 1;
            }
        }

        if (!$challengeRecord || !$deviceCredential || !$deviceProofValid) {
            if ($challengeRecord) {
                DB::table('smart_access_login_challenges')->where('id', $challengeRecord->id)->update([
                    'consumed_at' => now(),
                    'updated_at' => now(),
                ]);
            }
            $this->rateLimiter->hit($keyByIp, $decaySeconds);
            $this->rateLimiter->hit($keyByUser, $decaySeconds);
            if ($user) {
                $this->auditLogService->log($user->id, 'smart_access_device_proof_failed', $request);
            }
            return response()->json([
                'success' => false,
                'message' => 'A valid enrolled device proof is required for Smart Access login.',
                'code' => 'SMART_ACCESS_DEVICE_PROOF_REQUIRED',
            ], 401);
        }

        $consumed = DB::transaction(function () use ($challengeRecord): int {
            return DB::table('smart_access_login_challenges')
                ->where('id', $challengeRecord->id)
                ->whereNull('consumed_at')
                ->where('expires_at', '>', now())
                ->update(['consumed_at' => now(), 'updated_at' => now()]);
        });
        if ($consumed !== 1) {
            return response()->json([
                'success' => false,
                'message' => 'The Smart Access challenge is no longer valid.',
                'code' => 'SMART_ACCESS_CHALLENGE_REUSED',
            ], 401);
        }

        if (!$user || !$credential || !Hash::check((string) $validated['passcode'], (string) $credential->passcode_hash)) {
            $this->rateLimiter->hit($keyByIp, $decaySeconds);
            $this->rateLimiter->hit($keyByUser, $decaySeconds);
            if ($user) {
                $failed = min(5, (int) $credential?->failed_attempts + 1);
                DB::table('smart_access_credentials')->where('user_id', $user->id)->update([
                    'failed_attempts' => $failed,
                    'locked_until' => $failed >= 5 ? now()->addSeconds($decaySeconds) : null,
                    'updated_at' => now(),
                ]);
                $this->auditLogService->log($user->id, 'smart_access_passcode_failed', $request);
            }
            return response()->json([
                'success' => false,
                'message' => 'Invalid passcode or Smart Access is not enrolled.',
                'code' => 'INVALID_SMART_ACCESS',
            ], 401);
        }

        if ($credential->locked_until && strtotime((string) $credential->locked_until) > time()) {
            return response()->json([
                'success' => false,
                'message' => 'Smart Access is temporarily locked.',
                'code' => 'SMART_ACCESS_LOCKED',
            ], 429);
        }

        $accountStatus = strtoupper((string) ($user->account_status ?: 'FULLY_ACTIVE'));
        if (!in_array($accountStatus, ['ACTIVE', 'FULLY_ACTIVE'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'This account cannot sign in. Use account recovery or contact support.',
                'code' => in_array($accountStatus, ['LOCKED', 'SECURITY_LOCKED'], true) ? 'ACCOUNT_LOCKED' : 'ACCOUNT_DISABLED',
            ], 403);
        }

        if ($user->two_factor_enabled) {
            $code = (string) ($validated['two_factor_code'] ?? '');
            if ($code === '' || !$user->two_factor_secret || !Verify2FA::verifyCode((string) $user->two_factor_secret, $code)) {
                $this->rateLimiter->hit($keyByIp, $decaySeconds);
                $this->auditLogService->log($user->id, 'smart_access_2fa_failed', $request);
                return response()->json([
                    'success' => false,
                    'message' => 'A valid authenticator code is required.',
                    'code' => $code === '' ? '2FA_REQUIRED' : 'INVALID_2FA_CODE',
                ], $code === '' ? 428 : 422);
            }
        }

        $risk = $this->fraudDetectionService->analyzeLogin(
            $user,
            $ip,
            (string) $request->userAgent(),
            $validated['device_fingerprint'] ?? null,
        );
        if (($risk['risk_level'] ?? 'LOW') === 'HIGH') {
            return response()->json([
                'success' => false,
                'message' => 'Login blocked. Please contact support.',
                'code' => 'LOGIN_BLOCKED_SECURITY',
                'risk' => $risk,
            ], 403);
        }

        $this->rateLimiter->clear($keyByIp);
        $this->rateLimiter->clear($keyByUser);
        DB::table('smart_access_credentials')->where('user_id', $user->id)->update([
            'failed_attempts' => 0,
            'locked_until' => null,
            'updated_at' => now(),
        ]);
        DB::table('smart_access_device_credentials')->where('id', $deviceCredential->id)->update([
            'last_used_at' => now(),
            'updated_at' => now(),
        ]);
        $this->recordLoginDevice(
            $user,
            $request,
            (string) ($validated['device_name'] ?? 'smart-access'),
            $validated['device_fingerprint'] ?? null,
        );
        $request->session()->regenerate();
        $this->auditLogService->log($user->id, 'smart_access_passcode_login_success', $request);

        return response()->json([
            'success' => true,
            'message' => 'Smart Access login successful.',
            ...$this->tokenPayload($request, $user, 'smart_access_auth_token'),
            'user' => $this->userPayload($user->fresh()),
            'risk' => $risk,
        ]);
    }

    public function smartAccessPasskeyRegistrationOptions(Request $request)
    {
        $challenge = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        DB::table('smart_access_passkey_challenges')
            ->where('user_id', $request->user()->id)
            ->where('purpose', 'registration')
            ->whereNull('consumed_at')
            ->update(['consumed_at' => now()]);
        DB::table('smart_access_passkey_challenges')->insert([
            'user_id' => $request->user()->id,
            'challenge_digest' => hash('sha256', $challenge),
            'purpose' => 'registration',
            'expires_at' => now()->addMinutes(5),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $rpId = (string) config('smart_access.rp_id');
        $userHandle = hash('sha256', (string) $request->user()->id);
        $options = PublicKeyCredentialCreationOptions::create(
            PublicKeyCredentialRpEntity::create($rpId, $rpId),
            PublicKeyCredentialUserEntity::create(
                (string) $request->user()->email,
                $userHandle,
                (string) ($request->user()->name ?: $request->user()->email),
            ),
            $challenge,
            [
                PublicKeyCredentialParameters::createPk(-7),
                PublicKeyCredentialParameters::createPk(-257),
            ],
            null,
            PublicKeyCredentialCreationOptions::ATTESTATION_CONVEYANCE_PREFERENCE_NONE,
            [],
            300000,
        );
        return response()->json([
            'success' => true,
            'options' => $options,
            'rpId' => $rpId,
        ]);
    }

    public function smartAccessPasskeyRegister(Request $request)
    {
        $validated = $request->validate([
            'challenge' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{43,64}$/'],
            'id' => ['required', 'string', 'max:2048'],
            'rawId' => ['required', 'string', 'max:2048'],
            'response.clientDataJSON' => ['required', 'string', 'max:16384'],
            'response.attestationObject' => ['required', 'string', 'max:65536'],
            'response.transports' => ['nullable', 'array', 'max:20'],
        ]);
        $challengeRecord = DB::table('smart_access_passkey_challenges')
            ->where('user_id', $request->user()->id)
            ->where('purpose', 'registration')
            ->where('challenge_digest', hash('sha256', (string) $validated['challenge']))
            ->whereNull('consumed_at')
            ->where('expires_at', '>', now())
            ->first();
        if (!$challengeRecord) {
            return response()->json([
                'success' => false,
                'message' => 'The passkey registration challenge is invalid or expired.',
                'code' => 'PASSKEY_CHALLENGE_INVALID',
            ], 401);
        }

        try {
            $clientJson = $this->base64UrlDecode((string) $validated['response']['clientDataJSON']);
            $clientData = json_decode($clientJson, true, flags: JSON_THROW_ON_ERROR);
            if (!is_array($clientData)) throw new RuntimeException('Invalid passkey client data.');
            $collectedClientData = CollectedClientData::create($clientJson, $clientData);

            $attestationLoader = AttestationObjectLoader::create(AttestationStatementSupportManager::create());
            $attestationObject = $attestationLoader->load((string) $validated['response']['attestationObject']);
            $attestationResponse = AuthenticatorAttestationResponse::create(
                $collectedClientData,
                $attestationObject,
                array_values((array) ($validated['response']['transports'] ?? [])),
            );

            $rpId = (string) config('smart_access.rp_id');
            $userHandle = hash('sha256', (string) $request->user()->id);
            $creationOptions = PublicKeyCredentialCreationOptions::create(
                PublicKeyCredentialRpEntity::create($rpId, $rpId),
                PublicKeyCredentialUserEntity::create(
                    (string) $request->user()->email,
                    $userHandle,
                    (string) ($request->user()->name ?: $request->user()->email),
                ),
                (string) $validated['challenge'],
                [
                    PublicKeyCredentialParameters::createPk(-7),
                    PublicKeyCredentialParameters::createPk(-257),
                ],
                null,
                PublicKeyCredentialCreationOptions::ATTESTATION_CONVEYANCE_PREFERENCE_NONE,
                [],
                300000,
            );
            $factory = new CeremonyStepManagerFactory();
            $factory->setAllowedOrigins((array) config('smart_access.allowed_origins'));
            $record = AuthenticatorAttestationResponseValidator::create($factory->creationCeremony())
                ->check($attestationResponse, $creationOptions, $rpId);

            $credentialId = base64_encode($record->publicKeyCredentialId);
            $consumed = DB::transaction(function () use ($challengeRecord): int {
                return DB::table('smart_access_passkey_challenges')
                    ->where('id', $challengeRecord->id)
                    ->whereNull('consumed_at')
                    ->where('expires_at', '>', now())
                    ->update(['consumed_at' => now(), 'updated_at' => now()]);
            });
            if ($consumed !== 1) throw new RuntimeException('PASSKEY_CHALLENGE_REUSED');

            DB::table('smart_access_passkey_credentials')->updateOrInsert(
                [
                    'user_id' => $request->user()->id,
                    'credential_id_hash' => hash('sha256', $record->publicKeyCredentialId),
                ],
                [
                    'credential_id' => $credentialId,
                    'credential_public_key' => base64_encode($record->credentialPublicKey),
                    'aaguid' => method_exists($record->aaguid, 'toString') ? $record->aaguid->toString() : null,
                    'transports' => json_encode($record->transports),
                    'sign_count' => $record->counter,
                    'enrolled_at' => now(),
                    'revoked_at' => null,
                    'updated_at' => now(),
                    'created_at' => now(),
                ],
            );
            $this->auditLogService->log($request->user()->id, 'smart_access_passkey_enrolled', $request);
            return response()->json([
                'success' => true,
                'credential_id' => $credentialId,
            ]);
        } catch (Throwable $exception) {
            return response()->json([
                'success' => false,
                'message' => 'Passkey registration verification failed.',
                'code' => 'PASSKEY_REGISTRATION_REJECTED',
            ], 422);
        }
    }

    public function smartAccessPasskeyAuthenticationOptions(Request $request)
    {
        $validated = $request->validate(['email' => ['required', 'email']]);
        $identifier = strtolower(trim((string) $validated['email']));
        $user = User::where('email', $identifier)->first();
        if (!$user) {
            return response()->json(['success' => false, 'code' => 'PASSKEY_NOT_AVAILABLE'], 404);
        }
        $credentials = DB::table('smart_access_passkey_credentials')
            ->where('user_id', $user->id)
            ->whereNull('revoked_at')
            ->get();
        if ($credentials->isEmpty()) {
            return response()->json(['success' => false, 'code' => 'PASSKEY_NOT_ENROLLED'], 404);
        }
        $challenge = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        DB::table('smart_access_passkey_challenges')
            ->where('user_id', $user->id)
            ->where('purpose', 'authentication')
            ->whereNull('consumed_at')
            ->update(['consumed_at' => now()]);
        DB::table('smart_access_passkey_challenges')->insert([
            'user_id' => $user->id,
            'challenge_digest' => hash('sha256', $challenge),
            'purpose' => 'authentication',
            'expires_at' => now()->addMinutes(5),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $allowCredentials = $credentials->map(fn ($credential) =>
            PublicKeyCredentialDescriptor::create(
                PublicKeyCredentialDescriptor::CREDENTIAL_TYPE_PUBLIC_KEY,
                base64_decode((string) $credential->credential_id, true) ?: '',
                json_decode((string) ($credential->transports ?? '[]'), true) ?: [],
            )
        )->all();
        $rpId = (string) config('smart_access.rp_id');
        $options = PublicKeyCredentialRequestOptions::create(
            $challenge,
            $rpId,
            $allowCredentials,
            PublicKeyCredentialRequestOptions::USER_VERIFICATION_REQUIREMENT_REQUIRED,
            300000,
        );
        return response()->json(['success' => true, 'options' => $options]);
    }

    public function smartAccessPasskeyAuthenticate(Request $request)
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'challenge' => ['required', 'string', 'regex:/^[A-Za-z0-9_-]{43,64}$/'],
            'id' => ['required', 'string', 'max:2048'],
            'rawId' => ['required', 'string', 'max:2048'],
            'response.clientDataJSON' => ['required', 'string', 'max:16384'],
            'response.authenticatorData' => ['required', 'string', 'max:65536'],
            'response.signature' => ['required', 'string', 'max:16384'],
            'response.userHandle' => ['nullable', 'string', 'max:2048'],
            'two_factor_code' => ['nullable', 'string', 'size:6'],
        ]);
        $identifier = strtolower(trim((string) $validated['email']));
        $user = User::where('email', $identifier)->first();
        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Passkey authentication was rejected.',
                'code' => 'PASSKEY_AUTHENTICATION_REJECTED',
            ], 401);
        }
        $accountStatus = strtoupper((string) ($user->account_status ?: 'FULLY_ACTIVE'));
        if (!in_array($accountStatus, ['ACTIVE', 'FULLY_ACTIVE'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'This account cannot sign in.',
                'code' => in_array($accountStatus, ['LOCKED', 'SECURITY_LOCKED'], true) ? 'ACCOUNT_LOCKED' : 'ACCOUNT_DISABLED',
            ], 403);
        }
        if ($user->two_factor_enabled) {
            $code = (string) ($validated['two_factor_code'] ?? '');
            if ($code === '' || !$user->two_factor_secret
                || !Verify2FA::verifyCode((string) $user->two_factor_secret, $code)) {
                $this->rateLimiter->hit('security:smart-access:passkey:ip:' . (string) $request->ip(), 900);
                return response()->json([
                    'success' => false,
                    'message' => 'A valid authenticator code is required.',
                    'code' => $code === '' ? '2FA_REQUIRED' : 'INVALID_2FA_CODE',
                ], $code === '' ? 428 : 422);
            }
        }
        $risk = $this->fraudDetectionService->analyzeLogin(
            $user,
            (string) $request->ip(),
            (string) $request->userAgent(),
            null,
        );
        if (($risk['risk_level'] ?? 'LOW') === 'HIGH') {
            return response()->json([
                'success' => false,
                'message' => 'Login blocked. Please contact support.',
                'code' => 'LOGIN_BLOCKED_SECURITY',
            ], 403);
        }
        $challengeRecord = $user ? DB::table('smart_access_passkey_challenges')
            ->where('user_id', $user->id)
            ->where('purpose', 'authentication')
            ->where('challenge_digest', hash('sha256', (string) $validated['challenge']))
            ->whereNull('consumed_at')
            ->where('expires_at', '>', now())
            ->first() : null;
        $credentialIdRaw = $this->base64UrlDecode((string) $validated['rawId']);
        $credential = $user ? DB::table('smart_access_passkey_credentials')
            ->where('user_id', $user->id)
            ->where('credential_id_hash', hash('sha256', $credentialIdRaw))
            ->whereNull('revoked_at')
            ->first() : null;
        if (!$challengeRecord || !$credential) {
            return response()->json([
                'success' => false,
                'message' => 'The passkey challenge or credential is invalid.',
                'code' => 'PASSKEY_AUTHENTICATION_REJECTED',
            ], 401);
        }

        try {
            $clientJson = $this->base64UrlDecode((string) $validated['response']['clientDataJSON']);
            $clientData = json_decode($clientJson, true, flags: JSON_THROW_ON_ERROR);
            $collectedClientData = CollectedClientData::create($clientJson, $clientData);
            $authenticatorData = AuthenticatorDataLoader::create()->load(
                $this->base64UrlDecode((string) $validated['response']['authenticatorData'])
            );
            $signature = $this->base64UrlDecode((string) $validated['response']['signature']);
            $assertionResponse = AuthenticatorAssertionResponse::create(
                $collectedClientData,
                $authenticatorData,
                $signature,
                isset($validated['response']['userHandle']) ? $this->base64UrlDecode((string) $validated['response']['userHandle']) : null,
            );
            $record = PublicKeyCredentialSource::create(
                $credential->credential_id,
                PublicKeyCredentialDescriptor::CREDENTIAL_TYPE_PUBLIC_KEY,
                json_decode((string) ($credential->transports ?? '[]'), true) ?: [],
                'none',
                EmptyTrustPath::create(),
                Uuid::fromString((string) ($credential->aaguid ?: '00000000-0000-0000-0000-000000000000')),
                base64_decode((string) $credential->credential_public_key, true) ?: '',
                hash('sha256', (string) $user->id),
                (int) $credential->sign_count,
            );
            $rpId = (string) config('smart_access.rp_id');
            $factory = new CeremonyStepManagerFactory();
            $factory->setAllowedOrigins((array) config('smart_access.allowed_origins'));
            $requestOptions = PublicKeyCredentialRequestOptions::create(
                (string) $validated['challenge'],
                $rpId,
                [$record->getPublicKeyCredentialDescriptor()],
                PublicKeyCredentialRequestOptions::USER_VERIFICATION_REQUIREMENT_REQUIRED,
                300000,
            );
            $validatedRecord = AuthenticatorAssertionResponseValidator::create($factory->requestCeremony())
                ->check($record, $assertionResponse, $requestOptions, $rpId, hash('sha256', (string) $user->id));

            $consumed = DB::transaction(function () use ($challengeRecord): int {
                return DB::table('smart_access_passkey_challenges')
                    ->where('id', $challengeRecord->id)
                    ->whereNull('consumed_at')
                    ->where('expires_at', '>', now())
                    ->update(['consumed_at' => now(), 'updated_at' => now()]);
            });
            if ($consumed !== 1) throw new RuntimeException('PASSKEY_CHALLENGE_REUSED');

            DB::table('smart_access_passkey_credentials')
                ->where('id', $credential->id)
                ->update(['sign_count' => $validatedRecord->counter, 'updated_at' => now()]);
            $this->rateLimiter->clear('security:smart-access:passkey:ip:' . (string) $request->ip());
            $request->session()->regenerate();
            $this->auditLogService->log($user->id, 'smart_access_passkey_login_success', $request);
            return response()->json([
                'success' => true,
                'message' => 'Passkey login successful.',
                'token' => $user->createToken('smart_access_passkey_auth_token')->plainTextToken,
                'user' => $this->userPayload($user->fresh()),
            ]);
        } catch (Throwable $exception) {
            $this->rateLimiter->hit('security:smart-access:passkey:ip:' . (string) $request->ip(), 900);
            return response()->json([
                'success' => false,
                'message' => 'Passkey authentication verification failed.',
                'code' => 'PASSKEY_AUTHENTICATION_REJECTED',
            ], 401);
        }
    }

    public function smartAccessPasskeyRevoke(Request $request)
    {
        $validated = $request->validate([
            'credential_id' => ['nullable', 'string', 'max:2048'],
        ]);
        $query = DB::table('smart_access_passkey_credentials')->where('user_id', $request->user()->id);
        if (isset($validated['credential_id'])) $query->where('credential_id', (string) $validated['credential_id']);
        $query->update(['revoked_at' => now(), 'updated_at' => now()]);
        $request->user()->tokens()->where('name', 'smart_access_passkey_auth_token')->delete();
        $this->auditLogService->log($request->user()->id, 'smart_access_passkey_revoked', $request);
        return response()->json(['success' => true]);
    }

    public function smartAccessPreferredMethod(Request $request)
    {
        $validated = $request->validate([
            'preferred_method' => ['required', 'string', 'in:password,passcode,passkey,biometric,device-pin'],
            'device_key_digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/'],
        ]);
        $device = DB::table('smart_access_device_credentials')
            ->where('user_id', $request->user()->id)
            ->where('public_key_digest', (string) $validated['device_key_digest'])
            ->whereNull('revoked_at')
            ->first();
        if (!$device) {
            return response()->json([
                'success' => false,
                'message' => 'The trusted device is not enrolled.',
                'code' => 'TRUSTED_DEVICE_NOT_ENROLLED',
            ], 422);
        }
        DB::table('smart_access_account_sessions')->updateOrInsert(
            ['user_id' => $request->user()->id, 'device_key_digest' => (string) $validated['device_key_digest']],
            [
                'preferred_method' => (string) $validated['preferred_method'],
                'revoked_at' => null,
                'updated_at' => now(),
                'created_at' => now(),
            ],
        );
        $this->auditLogService->log($request->user()->id, 'smart_access_preferred_method_changed', $request);
        return response()->json(['success' => true]);
    }

    public function smartAccessSignOut(Request $request)
    {
        $validated = $request->validate([
            'retain_trusted_device' => ['sometimes', 'boolean'],
            'full_sign_out' => ['sometimes', 'boolean'],
        ]);
        $retainTrustedDevice = (bool) ($validated['retain_trusted_device'] ?? false);
        $fullSignOut = (bool) ($validated['full_sign_out'] ?? false);
        $user = $request->user();
        if (!$user) {
            return response()->json(['success' => false, 'code' => 'AUTHENTICATION_REQUIRED'], 401);
        }

        if ($fullSignOut) {
            $user->tokens()->delete();
            DB::table('smart_access_account_sessions')->where('user_id', $user->id)->update([
                'revoked_at' => now(),
                'updated_at' => now(),
            ]);
            if (!$retainTrustedDevice) {
                DB::table('smart_access_device_credentials')->where('user_id', $user->id)->update([
                    'revoked_at' => now(),
                    'updated_at' => now(),
                ]);
                DB::table('smart_access_offline_authorizations')->where('user_id', $user->id)->update([
                    'revoked_at' => now(),
                    'updated_at' => now(),
                ]);
                DB::table('smart_access_passkey_credentials')->where('user_id', $user->id)->update([
                    'revoked_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        } else {
            $token = $user->currentAccessToken();
            if ($token && method_exists($token, 'delete')) $token->delete();
            DB::table('smart_access_account_sessions')->where('user_id', $user->id)->update([
                'revoked_at' => now(),
                'updated_at' => now(),
            ]);
        }

        DB::table('smart_access_login_challenges')->where('user_id', $user->id)->whereNull('consumed_at')->update([
            'consumed_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('smart_access_passkey_challenges')->where('user_id', $user->id)->whereNull('consumed_at')->update([
            'consumed_at' => now(),
            'updated_at' => now(),
        ]);
        $this->auditLogService->log($user->id, $fullSignOut ? 'auth_full_sign_out' : 'auth_sign_out', $request);
        return response()->json([
            'success' => true,
            'trusted_device_retained' => $retainTrustedDevice,
            'full_sign_out' => $fullSignOut,
        ]);
    }

    public function smartAccessRemoveAccount(Request $request)
    {
        $validated = $request->validate([
            'password' => ['required', 'string'],
            'two_factor_code' => ['nullable', 'string', 'size:6'],
            'confirmation' => ['required', 'string', 'in:REMOVE_ACCOUNT'],
        ]);
        $user = $request->user();
        $valid = Hash::check((string) $validated['password'], (string) $user->password);
        if ($valid && $user->two_factor_enabled) {
            $valid = $user->two_factor_secret
                && Verify2FA::verifyCode((string) $user->two_factor_secret, (string) ($validated['two_factor_code'] ?? ''));
        }
        if (!$valid) {
            return response()->json([
                'success' => false,
                'message' => 'Account removal confirmation failed.',
                'code' => 'ACCOUNT_REMOVAL_REAUTHENTICATION_FAILED',
            ], 422);
        }

        DB::transaction(function () use ($user, $request): void {
            $now = now();
            $user->tokens()->delete();
            $user->account_status = 'SECURITY_LOCKED';
            $user->save();
            DB::table('smart_access_credentials')->where('user_id', $user->id)->update([
                'revoked_at' => $now,
                'locked_until' => null,
                'updated_at' => $now,
            ]);
            DB::table('smart_access_device_credentials')->where('user_id', $user->id)->update([
                'revoked_at' => $now,
                'updated_at' => $now,
            ]);
            DB::table('smart_access_passkey_credentials')->where('user_id', $user->id)->update([
                'revoked_at' => $now,
                'updated_at' => $now,
            ]);
            DB::table('smart_access_offline_authorizations')->where('user_id', $user->id)->update([
                'revoked_at' => $now,
                'updated_at' => $now,
            ]);
            DB::table('smart_access_account_sessions')->where('user_id', $user->id)->update([
                'revoked_at' => $now,
                'updated_at' => $now,
            ]);
            $this->auditLogService->log($user->id, 'auth_account_removal_requested', $request);
        });
        return response()->json([
            'success' => true,
            'account_status' => 'SECURITY_LOCKED',
            'message' => 'The account is locally and remotely restricted; data retention and deletion require support policy processing.',
        ]);
    }

    public function smartAccessOfflineAuthorize(Request $request)
    {
        $validated = $request->validate([
            'device_key_digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/'],
            'environment_digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/'],
            'capabilities' => ['required', 'array', 'max:3'],
            'capabilities.*' => ['string', 'in:application,offline_session,simusdt_simulation'],
            'risk_tier' => ['sometimes', 'string', 'in:low,medium,high'],
            'validity_hours' => ['sometimes', 'integer', 'in:1,24'],
        ]);
        $device = DB::table('smart_access_device_credentials')
            ->where('user_id', $request->user()->id)
            ->where('public_key_digest', (string) $validated['device_key_digest'])
            ->where('attestation_status', 'VERIFIED')
            ->where('trust_class', 'VERIFIED_HARDWARE')
            ->whereNull('revoked_at')
            ->first();
        if (!$device) {
            return response()->json([
                'success' => false,
                'message' => 'The offline authorization device is not enrolled.',
                'code' => 'OFFLINE_DEVICE_NOT_ENROLLED',
            ], 422);
        }
        $privateKeyPem = (string) config('smart_access.offline_private_key');
        if ($privateKeyPem === '') {
            return response()->json([
                'success' => false,
                'message' => 'Offline application authorization is not configured.',
                'code' => 'OFFLINE_AUTHORIZATION_UNAVAILABLE',
            ], 503);
        }
        $privateKey = openssl_pkey_get_private(
            str_replace('\\n', "\n", $privateKeyPem),
            (string) (config('smart_access.offline_private_key_passphrase') ?: ''),
        );
        if ($privateKey === false) {
            return response()->json([
                'success' => false,
                'message' => 'Offline application authorization signing is unavailable.',
                'code' => 'OFFLINE_SIGNER_UNAVAILABLE',
            ], 503);
        }

        $issuedAt = now();
        $riskTier = (string) ($validated['risk_tier'] ?? 'high');
        $requestedValidityHours = (int) ($validated['validity_hours'] ?? 1);
        $allowExtended = (bool) config('smart_access.offline_authorization.allow_extended_low_risk', false);
        $defaultMinutes = max(15, min(1440, (int) config('smart_access.offline_authorization.default_minutes', 15)));
        $extendedMinutes = max($defaultMinutes, min(1440, (int) config('smart_access.offline_authorization.extended_minutes', 1440)));
        $validityMinutes = $defaultMinutes;
        if ($allowExtended && $riskTier === 'low' && $requestedValidityHours === 24) {
            $validityMinutes = $extendedMinutes;
        }
        $expiresAt = $issuedAt->copy()->addMinutes($validityMinutes);
        $trustEpoch = 1 + (int) DB::table('smart_access_device_credentials')
            ->where('user_id', $request->user()->id)
            ->whereNotNull('revoked_at')
            ->count();
        $authorizationUuid = Str::uuid()->toString();
        $capabilities = array_values(array_unique((array) $validated['capabilities']));
        $payload = [
            'authorization_uuid' => $authorizationUuid,
            'account_id' => (string) $request->user()->unique_user_id,
            'device_key_digest' => (string) $validated['device_key_digest'],
            'environment_digest' => (string) $validated['environment_digest'],
            'capabilities' => $capabilities,
            'risk_tier' => $riskTier,
            'validity_minutes' => $validityMinutes,
            'trust_epoch' => $trustEpoch,
            'issued_at' => $issuedAt->toIso8601String(),
            'expires_at' => $expiresAt->toIso8601String(),
        ];
        $canonical = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        if (!is_string($canonical) || !openssl_sign($canonical, $signature, $privateKey, OPENSSL_ALGO_SHA256)) {
            return response()->json([
                'success' => false,
                'message' => 'Offline authorization could not be signed.',
                'code' => 'OFFLINE_AUTHORIZATION_SIGNING_FAILED',
            ], 503);
        }
        DB::table('smart_access_offline_authorizations')->insert([
            'user_id' => $request->user()->id,
            'device_credential_id' => $device->id,
            'authorization_uuid' => $authorizationUuid,
            'device_key_digest' => (string) $validated['device_key_digest'],
            'environment_digest' => (string) $validated['environment_digest'],
            'capabilities' => json_encode($capabilities),
            'trust_epoch' => $trustEpoch,
            'authorization_payload' => $canonical,
            'signature' => base64_encode($signature),
            'issued_at' => $issuedAt,
            'expires_at' => $expiresAt,
            'created_at' => $issuedAt,
            'updated_at' => $issuedAt,
        ]);
        $this->auditLogService->log($request->user()->id, 'smart_access_offline_authorization_issued', $request);
        return response()->json([
            'success' => true,
            'authorization' => [
                'payload' => $canonical,
                'signature' => base64_encode($signature),
            ],
        ]);
    }

    public function smartAccessOfflineRenew(Request $request)
    {
        $validated = $request->validate([
            'authorization_uuid' => ['required', 'uuid'],
        ]);
        $accountStatus = strtoupper((string) ($request->user()->account_status ?: 'FULLY_ACTIVE'));
        if (!in_array($accountStatus, ['ACTIVE', 'FULLY_ACTIVE'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'The account is not eligible for offline authorization renewal.',
                'code' => 'ACCOUNT_DISABLED',
            ], 403);
        }
        $active = DB::table('smart_access_offline_authorizations')
            ->join('smart_access_device_credentials', 'smart_access_device_credentials.id', '=', 'smart_access_offline_authorizations.device_credential_id')
            ->where('authorization_uuid', (string) $validated['authorization_uuid'])
            ->where('smart_access_offline_authorizations.user_id', $request->user()->id)
            ->whereNull('smart_access_offline_authorizations.revoked_at')
            ->where('smart_access_offline_authorizations.expires_at', '>', now())
            ->whereNull('smart_access_device_credentials.revoked_at')
            ->where('smart_access_device_credentials.attestation_status', 'VERIFIED')
            ->where('smart_access_device_credentials.trust_class', 'VERIFIED_HARDWARE')
            ->where('smart_access_device_credentials.user_id', $request->user()->id)
            ->first();
        if (!$active) {
            return response()->json([
                'success' => false,
                'message' => 'The offline authorization is no longer active.',
                'code' => 'OFFLINE_AUTHORIZATION_NOT_ACTIVE',
            ], 409);
        }
        $now = now();
        $payload = json_decode((string) $active->authorization_payload, true, flags: JSON_THROW_ON_ERROR);
        $riskTier = (string) ($payload['risk_tier'] ?? 'high');
        $configuredValidity = (int) ($payload['validity_minutes'] ?? 15);
        $allowExtended = (bool) config('smart_access.offline_authorization.allow_extended_low_risk', false);
        $renewalMinutes = $riskTier === 'low' && $allowExtended && $configuredValidity >= 1440
            ? min(1440, max(15, (int) config('smart_access.offline_authorization.extended_minutes', 1440)))
            : max(15, min(1440, (int) config('smart_access.offline_authorization.default_minutes', 15)));
        $expiresAt = $now->copy()->addMinutes($renewalMinutes);
        $payload['issued_at'] = $now->toIso8601String();
        $payload['expires_at'] = $expiresAt->toIso8601String();
        $canonical = json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $privateKeyPem = (string) config('smart_access.offline_private_key');
        $privateKey = $privateKeyPem === '' ? false : openssl_pkey_get_private(
            str_replace('\\n', "\n", $privateKeyPem),
            (string) (config('smart_access.offline_private_key_passphrase') ?: ''),
        );
        if (!is_string($canonical) || $privateKey === false
            || !openssl_sign($canonical, $signature, $privateKey, OPENSSL_ALGO_SHA256)) {
            return response()->json([
                'success' => false,
                'message' => 'Automatic offline authorization renewal is unavailable.',
                'code' => 'OFFLINE_AUTHORIZATION_RENEWAL_UNAVAILABLE',
            ], 503);
        }
        DB::table('smart_access_offline_authorizations')->where('id', $active->id)->update([
            'authorization_payload' => $canonical,
            'signature' => base64_encode($signature),
            'issued_at' => $now,
            'expires_at' => $expiresAt,
            'renewed_at' => $now,
            'updated_at' => $now,
        ]);
        return response()->json([
            'success' => true,
            'authorization' => ['payload' => $canonical, 'signature' => base64_encode($signature)],
        ]);
    }

    public function smartAccessOfflineRevoke(Request $request)
    {
        $validated = $request->validate([
            'authorization_uuid' => ['nullable', 'uuid'],
            'revoke_all' => ['nullable', 'boolean'],
        ]);
        $query = DB::table('smart_access_offline_authorizations')->where('user_id', $request->user()->id);
        if (($validated['revoke_all'] ?? false) !== true) {
            $query->where('authorization_uuid', (string) ($validated['authorization_uuid'] ?? ''));
        }
        $query->update(['revoked_at' => now(), 'updated_at' => now()]);
        $this->auditLogService->log($request->user()->id, 'smart_access_offline_authorization_revoked', $request);
        return response()->json(['success' => true]);
    }

    public function smartAccessOfflinePublicKey(Request $request)
    {
        $privateKeyPem = (string) config('smart_access.offline_private_key');
        if ($privateKeyPem === '') {
            return response()->json([
                'success' => false,
                'message' => 'Offline authorization verification is not configured.',
                'code' => 'OFFLINE_PUBLIC_KEY_UNAVAILABLE',
            ], 503);
        }
        $privateKey = openssl_pkey_get_private(
            str_replace('\\n', "\n", $privateKeyPem),
            (string) (config('smart_access.offline_private_key_passphrase') ?: ''),
        );
        if ($privateKey === false) {
            return response()->json(['success' => false, 'code' => 'OFFLINE_PUBLIC_KEY_UNAVAILABLE'], 503);
        }
        $details = openssl_pkey_get_details($privateKey);
        $publicKey = is_array($details) ? (string) ($details['key'] ?? '') : '';
        if ($publicKey === '') {
            return response()->json(['success' => false, 'code' => 'OFFLINE_PUBLIC_KEY_UNAVAILABLE'], 503);
        }
        return response()->json(['success' => true, 'public_key_pem' => $publicKey]);
    }

    private function base64UrlDecode(string $value): string
    {
        $normalized = strtr($value, '-_', '+/');
        $padding = strlen($normalized) % 4;
        if ($padding !== 0) $normalized .= str_repeat('=', 4 - $padding);
        $decoded = base64_decode($normalized, true);
        if ($decoded === false) throw new RuntimeException('Invalid base64url value.');
        return $decoded;
    }

    public function me(Request $request)
    {
        return response()->json([
            'user' => $this->userPayload($request->user()),
        ]);
    }

    public function logout(Request $request)
    {
        $userId = $request->user()?->id;

        $token = $request->user()?->currentAccessToken();
        if ($token && method_exists($token, 'delete')) {
            $token->delete();
        }

        $guard = Auth::guard();
        if (method_exists($guard, 'logout')) {
            $guard->logout();
        }
        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        $this->logAudit($userId, 'auth_logout', $request);

        \App\Services\AuditService::log($userId, 'auth', 'logout');

        return response()->json([
            'success' => true,
        ]);
    }

    public function forgotPassword(Request $request)
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'portal_context' => ['nullable', 'string', 'in:exchange,developers,listing'],
        ]);

        $email = strtolower(trim((string) $validated['email']));
        $user = User::where('email', $email)->first();

        // Log password reset request (whether user exists or not, for security)
        $this->logAudit($user?->id, 'security_password_reset_requested', $request, [
            'email_hash' => hash('sha256', $email),
        ]);

        \App\Services\AuditService::log($user?->id, 'security', 'password_reset_requested', [
            'email_hash' => hash('sha256', $email),
        ]);

        if ($user) {
            $token = Password::broker()->createToken($user);
            $user->notify(new DeveloperPasswordResetNotification($token, (string) ($validated['portal_context'] ?? 'exchange')));
        }

        return response()->json([
            'status' => 'ok',
            'message' => 'If an account exists for that email, reset instructions have been sent.',
        ]);
    }

    public function resetPassword(Request $request)
    {
        $passwordRegex = (string) config('security.auth.strong_password_regex');
        $validated = $request->validate([
            'token' => ['required', 'string'],
            'email' => ['required', 'email'],
            'password' => ['required', 'string', 'min:10', 'regex:'.$passwordRegex, 'confirmed'],
        ]);

        $status = Password::reset(
            $validated,
            function (User $user, string $password) use ($request) {
                $user->password = $password;
                $user->setRememberToken(Str::random(60));
                $user->save();
                $user->tokens()->delete();
                if (Schema::hasTable('sessions')) {
                    DB::table('sessions')->where('user_id', $user->id)->delete();
                }
                if (Schema::hasTable('smart_access_credentials')) {
                    DB::table('smart_access_credentials')->where('user_id', $user->id)->update([
                        'revoked_at' => now(),
                        'locked_until' => null,
                        'updated_at' => now(),
                    ]);
                }

                // Log successful password change
                $this->logAudit($user->id, 'security_password_changed', $request, [
                    'email_hash' => hash('sha256', strtolower((string) $user->email)),
                ]);

                \App\Services\AuditService::log($user->id, 'security', 'password_changed', [
                    'email_hash' => hash('sha256', strtolower((string) $user->email)),
                ]);
            }
        );

        if ($status !== Password::PASSWORD_RESET) {
            // Log failed password reset
            $user = User::where('email', $validated['email'])->first();
            $this->logAudit($user?->id, 'security_password_reset_failed', $request, ['reason' => 'invalid_or_expired_token']);
            return response()->json(['message' => 'This reset link is invalid or has expired.', 'code' => 'INVALID_RESET_TOKEN'], 422);
        }

        return response()->json(['status' => 'ok']);
    }

    public function reauthenticate(Request $request)
    {
        /** @var User $user */
        $user = $request->user();
        $validated = $request->validate([
            'password' => ['required', 'string'],
            'two_factor_code' => ['nullable', 'string', 'size:6'],
        ]);

        $valid = Hash::check((string) $validated['password'], (string) $user->password);
        if ($valid && $user->two_factor_enabled) {
            $valid = $user->two_factor_secret
                && Verify2FA::verifyCode((string) $user->two_factor_secret, (string) ($validated['two_factor_code'] ?? ''));
        }
        if (!$valid) {
            $this->rateLimiter->hit('security:reauth:user:'.$user->id, 60);
            $this->auditLogService->log($user->id, 'developer.auth.reauthentication.failed', $request);
            return response()->json(['success' => false, 'message' => 'Security confirmation failed.', 'code' => 'REAUTHENTICATION_FAILED'], 422);
        }

        $recentAuthWindow = (int) config('security.auth.recent_auth_seconds');
        if (! $this->recentAuthenticationService->mark($request, $user, $recentAuthWindow)) {
            return response()->json([
                'success' => false,
                'message' => 'This authentication session cannot be marked for sensitive actions.',
                'code' => 'RECENT_AUTH_SESSION_UNAVAILABLE',
            ], 409);
        }
        $this->auditLogService->log($user->id, 'developer.auth.reauthentication.success', $request);
        return response()->json(['success' => true, 'recent_auth_expires_in' => $recentAuthWindow]);
    }

    public function changePassword(Request $request)
    {
        /** @var User $user */
        $user = $request->user();
        $passwordRegex = (string) config('security.auth.strong_password_regex');
        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:10', 'regex:'.$passwordRegex, 'confirmed', 'different:current_password'],
            'two_factor_code' => ['nullable', 'string', 'size:6', 'regex:/^\d{6}$/'],
        ]);

        if (! Hash::check((string) $validated['current_password'], (string) $user->password)) {
            $this->auditLogService->log($user->id, 'auth.password_change.failed', $request, ['reason' => 'invalid_current_password']);
            return response()->json([
                'success' => false,
                'code' => 'INVALID_CURRENT_PASSWORD',
                'message' => 'Current password is incorrect.',
            ], 422);
        }

        $twoFactorCode = (string) ($validated['two_factor_code'] ?? '');
        if ($user->two_factor_enabled && (
            $twoFactorCode === ''
            || ! $user->two_factor_secret
            || ! Verify2FA::verifyCode((string) $user->two_factor_secret, $twoFactorCode)
        )) {
            $this->auditLogService->log($user->id, 'auth.password_change.failed', $request, ['reason' => 'invalid_two_factor_code']);
            return response()->json([
                'success' => false,
                'code' => 'INVALID_TWO_FACTOR_CODE',
                'message' => 'A valid authenticator code is required.',
            ], 422);
        }

        $revokedSessions = DB::transaction(function () use ($request, $user, $validated): int {
            $currentTokenId = $this->currentPersonalAccessTokenId($user);
            $user->password = (string) $validated['password'];
            $user->setRememberToken(Str::random(60));
            $user->save();

            $revokedCount = $currentTokenId === null
                ? $user->tokens()->delete()
                : $this->sessionSecurityService->revokeOtherSessions($user, $currentTokenId);

            if (Schema::hasTable('sessions')) {
                $sessions = DB::table('sessions')->where('user_id', $user->id);
                if ($request->hasSession()) {
                    $sessions->where('id', '!=', $request->session()->getId());
                }
                $sessions->delete();
            }

            $metadata = ['revoked_sessions' => $revokedCount];
            $this->auditLogService->log($user->id, 'auth.password_change.succeeded', $request, $metadata);
            $this->logAudit($user->id, 'security_password_changed', $request, $metadata);
            \App\Services\AuditService::log($user->id, 'security', 'password_changed', $metadata);

            return $revokedCount;
        });

        return response()->json([
            'success' => true,
            'message' => 'Password changed successfully. Other active sessions were signed out.',
            'revoked_sessions' => $revokedSessions,
        ]);
    }

    public function sessions(Request $request)
    {
        /** @var User $user */
        $user = $request->user();
        $currentTokenId = $this->currentPersonalAccessTokenId($user);
        return response()->json(['success' => true, 'data' => [
            'sessions' => $this->sessionSecurityService->activeSessions($user, $currentTokenId),
            'devices' => $user->loginDevices()->latest('last_login_at')->limit(20)->get()->map(fn (LoginDevice $device) => [
                'id' => $device->id,
                'device_name' => $device->device_name,
                'browser' => $device->user_agent,
                'approximate_region' => null,
                'last_active' => $device->last_login_at?->toIso8601String(),
            ]),
        ]]);
    }

    public function revokeSession(Request $request, int $tokenId)
    {
        abort_unless($this->sessionSecurityService->revokeSession($request->user(), $tokenId), 404);
        $this->auditLogService->log($request->user()->id, 'developer.auth.session_revoked', $request, ['token_id' => $tokenId]);
        return response()->json(['success' => true]);
    }

    public function logoutOtherSessions(Request $request)
    {
        /** @var User $user */
        $user = $request->user();
        $currentTokenId = $this->currentPersonalAccessTokenId($user);
        if ($currentTokenId === null) {
            return response()->json([
                'success' => false,
                'message' => 'The current API session cannot be identified safely.',
                'code' => 'CURRENT_SESSION_UNAVAILABLE',
            ], 409);
        }

        $revokedCount = $this->sessionSecurityService->revokeOtherSessions($user, $currentTokenId);
        $this->auditLogService->log($user->id, 'developer.auth.other_sessions_revoked', $request, ['revoked_count' => $revokedCount]);
        return response()->json(['success' => true, 'revoked_count' => $revokedCount]);
    }

    public function logoutAll(Request $request)
    {
        /** @var User $user */
        $user = $request->user();
        $user->tokens()->delete();
        if (Schema::hasTable('sessions')) {
            DB::table('sessions')->where('user_id', $user->id)->delete();
        }
        $this->auditLogService->log($user->id, 'developer.auth.logout_all', $request);
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        return response()->json(['success' => true]);
    }

    public function verifyTwoFactor()
    {
        return response()->json([
            'success' => false,
            'message' => 'Two-factor verification requires dedicated OTP/TOTP provider integration.',
        ], 501);
    }

    /**
     * Change user email address
     * POST /api/profile/email/change
     */
    public function changeEmail(Request $request)
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'email' => ['required', 'email', 'unique:users,email'],
            'password' => ['required', 'string'],
        ]);

        // Verify password
        if (!Hash::check($validated['password'], $user->password)) {
            $this->logAudit($user->id, 'security_email_change_failed', $request, [
                'reason' => 'invalid_password',
                'old_email' => $user->email,
                'new_email' => $validated['email'],
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Invalid password',
            ], 401);
        }

        $oldEmail = $user->email;
        $user->email = $validated['email'];
        $user->save();

        // Log email change
        $this->logAudit($user->id, 'security_email_changed', $request, [
            'old_email' => $oldEmail,
            'new_email' => $validated['email'],
        ]);

        \App\Services\AuditService::log($user->id, 'security', 'email_changed', [
            'old_email' => $oldEmail,
            'new_email' => $validated['email'],
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Email updated successfully',
            'user' => $user,
        ]);
    }

    /**
     * Enable two-factor authentication
     * POST /api/profile/2fa/enable
     */
    public function enable2FA(Request $request)
    {
        /** @var User $user */
        $user = $request->user();

        // Log 2FA enable attempt
        $this->logAudit($user->id, 'security_2fa_enable_attempted', $request);

        // Placeholder - real 2FA setup would use a TOTP provider
        $user->two_factor_enabled = true;
        $user->save();

        $this->logAudit($user->id, 'security_2fa_enabled', $request);

        \App\Services\AuditService::log($user->id, 'security', '2fa_enabled');

        return response()->json([
            'success' => true,
            'message' => '2FA enabled successfully',
        ]);
    }

    /**
     * Disable two-factor authentication
     * POST /api/profile/2fa/disable
     */
    public function disable2FA(Request $request)
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'password' => ['required', 'string'],
        ]);

        // Verify password
        if (!Hash::check($validated['password'], $user->password)) {
            $this->logAudit($user->id, 'security_2fa_disable_failed', $request, [
                'reason' => 'invalid_password',
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Invalid password',
            ], 401);
        }

        $user->two_factor_enabled = false;
        $user->save();

        $this->logAudit($user->id, 'security_2fa_disabled', $request);

        \App\Services\AuditService::log($user->id, 'security', '2fa_disabled');

        return response()->json([
            'success' => true,
            'message' => '2FA disabled successfully',
        ]);
    }

    private function recordLoginDevice(User $user, Request $request, string $deviceName, ?string $deviceFingerprint = null): void
    {
        LoginDevice::updateOrCreate(
            [
                'user_id' => $user->id,
                'ip_address' => $request->ip(),
                'user_agent' => (string) $request->userAgent(),
            ],
            [
                'device_name' => $deviceName,
                'fingerprint_hash' => $this->fingerprintHash($deviceFingerprint),
                'last_login_at' => now(),
            ]
        );
    }

    private function logAudit(?int $userId, string $action, Request $request, array $metadata = []): void
    {
        AuditLog::create([
            'user_id' => $userId,
            'action' => $action,
            'ip_address' => $request->ip(),
            'device' => (string) $request->userAgent(),
            'metadata' => array_merge($metadata, [
                'user_agent' => (string) $request->userAgent(),
            ]),
        ]);
    }

    private function fingerprintHash(?string $value): ?string
    {
        if (!$value) {
            return null;
        }

        return hash('sha256', trim($value));
    }
}
