# ExaEarn Phase 5 Native Security Configuration

## Android

1. Use a development build for `expo-modules-core`; Expo Go cannot guarantee Android Keystore behavior.
2. Require Android 10 or newer for biometric-bound `UserAuthenticationParameters`.
3. Configure a Google Play attestation trust root and revoked certificate serials.
4. Set `SMART_ACCESS_OFFLINE_PRIVATE_KEY` only in server secret storage.
5. Set `EXAPAY_ANDROID_ATTESTATION_ROOT_PEM` or `_TEXT`, revoked serials and minimum security level.
6. Reject software-only device credentials for offline application authorization.

## Apple

1. Use a development or App Attest-supported build; configure Team ID and bundle ID.
2. Set `EXAPAY_APPLE_TEAM_ID`, `EXAPAY_APPLE_BUNDLE_ID`, App Attest root configuration and revoked leaf serials.
3. Require Secure Enclave P-256 keys and `.biometryCurrentSet` access control.
4. Verify DeviceCheck/App Attest server evidence, application identity and nonce before trust promotion.

## Offline authorization

The default restricted offline application authorization is 15 minutes. A 24-hour token is possible only when:

- `SMART_ACCESS_OFFLINE_ALLOW_24H_LOW_RISK=true`
- the server risk tier is `low`
- the authorization explicitly requests 24 hours
- hardware trust is verified
- capabilities exclude all payment/transfer authority

Payment authorization remains online and independent.
