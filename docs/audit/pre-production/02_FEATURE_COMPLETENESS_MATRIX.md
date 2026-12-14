# Feature Completeness Matrix

| Area | Evidence | Classification |
|---|---|---|
| Spot/futures/options/convert/swap | Extensive routes, services and UI | Partially implemented / execution gated |
| P2P and block trade | P2P, escrow, express and block-trade services/routes | Implemented but unverified |
| Wallet, send, withdraw, deposit | Ledger, wallet and transaction services | Implemented but unverified |
| ExaPay/Offline | Signed-journal and offline simulation implementation | Intentionally restricted simulation |
| ExaCard | Card service, fake provider and admin routes | Blocked by provider |
| Gift cards | Fake provider and inventory/fee services | Blocked by provider |
| Bill payments | Catalog and reconciliation with sandbox/fail-closed behavior | Blocked by provider |
| Fiat | Sandbox provider and Nomba template configuration | Implemented but credentials missing |
| KYC/AML | Sumsub/Infinihash integrations and compliance routes | Blocked by provider onboarding |
| Email/SMS/push | Brevo/Twilio/Firebase configuration and jobs | Implemented but unverified |
| Launchpad/ExaLaunch | Public/admin UI, service and distribution routes | Implemented but unverified |
| Staking/rewards/referrals | Ledger and distribution services | Partially implemented / disabled |
| NFT/crowdfunding/AgriTech | UI, backend services and migrations | Implemented but unverified |
| Admin/developer/listing | Dedicated applications and route groups | Implemented but unverified |
| Mobile | Expo app and native modules | Implemented but unverified / no store release |
| Public website | Vite app and public feature pages | Implemented but unverified |

No feature is classified Complete and Verified because production-like database, provider, AWS, Vercel, and live mobile-store evidence is unavailable.
