# P2P Trading Guidelines Backend

The mobile Trading Guidelines screen reads official content from the API gateway and retains bundled copy only as clearly labeled educational fallback. The fallback is not a binding agreement, approved policy, fee schedule, eligibility decision, or translation. It must not authorize a trade or satisfy a required policy acknowledgment.

## Public endpoints

All content endpoints return only published, independently authorized records whose effective date has arrived and whose language exactly matches the requested language.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v1/trading-guidelines/categories?language={language}` | Categories represented in currently published articles |
| `GET /api/v1/trading-guidelines/articles?language={language}&category={category}` | Current article index and optional category filter |
| `GET /api/v1/trading-guidelines/articles/{slug}?language={language}` | Current article details, version and related article IDs |
| `GET /api/v1/trading-guidelines/search?q={query}&language={language}&category={category}` | Server-backed article search |
| `GET /api/v1/trading-guidelines/faqs?language={language}` | Current FAQs |
| `GET /api/v1/trading-guidelines/announcements?language={language}` | Current announcements; expired announcements are excluded |
| `GET /api/v1/trading-guidelines/fees-and-limits?language={language}&mode={mode}&jurisdiction={jurisdiction}` | Approved fee and limit schedule |
| `GET /api/v1/trading-guidelines/merchant-requirements?language={language}&category={category}&jurisdiction={jurisdiction}` | Approved merchant requirements |
| `POST /api/v1/trading-guidelines/acknowledgments` | Authenticated acknowledgment of the exact current article version |
| `POST /api/v1/trading-guidelines/articles/{slug}/feedback` | Authenticated helpful/not-helpful feedback for the exact current article version |

The mobile client shows approved remote announcements, FAQs, articles, schedules and merchant requirements when available. It submits acknowledgment and feedback through the authenticated API and does not preselect the acknowledgment control. An acknowledgment is recorded against the user and guideline version; repeated submissions are idempotent. Stale versions are rejected.

## Authoring and authorization

Guidelines are stored in `trading_guideline_records`. Content must be authored and then independently authorized before it is visible publicly:

1. A writer with `trading_guidelines.manage` creates or edits a draft through `/api/admin/v1/trading-guidelines/records`.
2. A different reviewer with `trading_guidelines.authorize` publishes it through `/api/admin/v1/trading-guidelines/records/{id}/authorize`, supplying the review reference.
3. Published records are immutable. Publish a new version for changes; archive outdated records through `/api/admin/v1/trading-guidelines/records/{id}/archive`.

The admin API also provides permission-protected listing and record detail endpoints. Writer and reviewer permissions are registered by migration, but are intentionally not assigned to roles. Operators must provision them to appropriate staff, maintaining separation of duties.

## Still required before production

- Compliance/legal owners must review and approve policy wording, fees, limits, merchant requirements, eligibility, jurisdictions and translations using authoritative sources.
- Operators must grant writer and reviewer permissions to different users and populate approved content. This migration intentionally seeds no financial or policy claims.
- Verify API/database migration and role provisioning in each deployment environment before enabling the content workflow.
- The client fallback remains educational and displays an explicit warning when official content is missing or the API is unavailable. It never substitutes fallback text as an approved current policy.
