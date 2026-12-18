# 03 - Module Design

Codename: **Vidmark**. Date: 2026-12-18. Companion to `02-system-architecture.md`. All names below are canonical for the rest of Phase 3 (API, DB, AI, roadmap).

## 1. Backend module map

Maven multi-module build rooted at `backend/pom.xml`:

```
vidmark-shared            (kernel: no Spring Data, no domain)
vidmark-identity          (authn, accounts, sessions, OAuth state, one-time codes)
vidmark-users             (user profile / display name / locale)
vidmark-preferences       (playback, overlay, shortcuts, per-site rules)
vidmark-videos            (URL normalisation, provider detection, metadata cache)
vidmark-materials         (saved learning materials, note index)
vidmark-ai                (AI sessions, orchestration, event relay, stream tokens)
vidmark-hovie             (conversation state, message streaming, citations, save-as-material)
vidmark-translate         (translation sessions, language pairs, audio stream metadata)
vidmark-usage             (operational usage metering, budgets/limits)
vidmark-privacy           (consent, retention prefs, export/deletion jobs, audit)
vidmark-integrations      (AI edge runtime port/client, OAuth provider adapters, object storage, mail)
vidmark-app               (Spring Boot bootstrap, config, Flyway composition, observability)
```

### 1.1 Dependency rule (acyclic, enforced by ArchUnit test in `vidmark-app` or a `build-tests` module)
```
shared        <- all modules
integrations  -> shared
privacy       -> shared, integrations
identity      -> privacy, integrations, shared
users         -> identity, shared
preferences   -> identity, shared
videos        -> identity, privacy, shared
usage         -> identity, privacy, shared
materials     -> identity, videos, usage, privacy, shared
ai            -> identity, usage, privacy, integrations, videos, shared
hovie         -> ai, materials, usage, privacy, identity, shared
translate     -> ai, usage, privacy, videos, shared
app           -> all
```
- Tests (ArchUnit):
  - No module imports another module's `.internal..` package; only `.api..`.
  - No JPA `@Entity`/`@Repository` outside the owning module package.
  - No `@Entity` association field points to an entity in another module.
  - No `@RestController` under `.internal` except annotated controllers in `api.web` (allowed packages listed per module).
  - `integrations` has no dependency on any domain module; domain modules depend on its port interfaces.
  - `shared` depends only on JDK, Jakarta Validation, Spring context annotations (no web/JPA).
- Inter-module calls: synchronous public interface (`XxxService` in `.api`) for facts that must be consistent now (e.g. `PrivacyService.assertConsent`, `UsageService.reserve`), or Spring application events for after-commit side effects. Never call another module's repository.

### 1.2 Module contract template
Each module `vidmark-<name>` contains:
```
io.vidmark.<name>
  api/            public service interfaces, DTOs (records), enums, events
  internal/
    domain/       entities, value objects, domain services (package-private where possible)
    persistence/  Spring Data repositories
    service/      application services implementing api interfaces
    web/          REST/SSE controllers (only controllers allowed to be public)
    config/       module beans
  db/migration/   V1xxx__*.sql (Flyway locations added by vidmark-app)
```
Standard REST paths: `/api/v1/...`; JSON only except export artifacts; IDs are UUIDv7 strings (time-ordered, generated in app, DB stores `uuid`). Timestamps are `timestamptz` UTC, ISO-8601 in JSON.

### 1.3 Cross-module event catalogue (Spring `ApplicationEvent`, after-commit handlers)
| Event | Publisher | Consumers | Payload (no content) |
|---|---|---|---|
| `IdentityRegistered` | identity | users | `userId`, `registeredAt` |
| `UserDeletionRequested` | privacy | privacy internal after-commit executor; other modules participate via shared `UserDeletionStep` SPI | `userId`, `requestId`, `requestedAt` |
| `PrivacyPreferencesChanged` | privacy | ai, hovie, translate, usage | `userId`, `changedKeys`, `version` |
| `UsageLimitReached` | usage | ai (propagates stop) | `userId`, `scope`, `limitType`, `windowEnd` |
| `MaterialSaved` | materials | hovie (optional cache invalidation) | `materialId`, `userId`, `sourceType` |

All event classes live in the publisher's `.api` package, and every listener already depends on the publisher (checked against section 1.1). Side effects that would invert a dependency are direct calls or shared SPIs instead: `ai` settles usage through `UsageService` after commit; `hovie`/`identity`/etc. record audit via `AuditService`; privacy's deletion orchestrator calls the shared `AccountSuspensionPort` synchronously (implemented by identity) and invokes registered `UserDeletionStep` beans (`shared.api.lifecycle`) in `order` so privacy never imports other modules. No `ConversationDeleted` or `AiSessionCompleted` events exist.

## 2. Shared kernel (`vidmark-shared`)
- `io.vidmark.shared.api.security`: `AuthPrincipal(UUID userId, String sessionId, ClientType clientType, Set<String> scopes)`; `ClientType = WEB | EXTENSION`; scopes `notes:ai`, `translate:live`, `hovie:chat`.
- `io.vidmark.shared.api.error`: `ErrorCode` enum (see `05-api-contracts.md`), `ApiException(ErrorCode, message, details)`, `NotFound` helpers.
- `io.vidmark.shared.api.paging`: `PageRequest`, `PageResponse<T>` (offset/limit, max limit 100, hard cap 500 for internal jobs).
- `io.vidmark.shared.api.time`: `Clock` bean (UTC), injectable `TimeProvider`.
- `io.vidmark.shared.api.text`: slugify, Unicode-aware truncation, markdown-safe helpers (no HTML rendering).
- `io.vidmark.shared.api.ids`: `Ids.newUuidV7()`.
- `io.vidmark.shared.api.lifecycle`: `AccountSuspensionPort.suspendForDeletion(UUID userId)` (implemented by identity, called by privacy in the deletion request transaction) and `UserDeletionStep { String name(); int order(); void deleteAllForUser(UUID userId); }` implemented by each data-owning module.
- No business logic.

## 3. Domain modules

### 3.1 `vidmark-identity`
- **Responsibility:** account identity, credentials, authentication, tokens, OAuth state, verification/password-reset one-time codes, extension OAuth handoff. Does not hold profile fields (users module) or preferences.
- **Entities/tables:** `auth_identities`, `auth_local_credentials`, `auth_oauth_links`, `auth_refresh_tokens`, `auth_one_time_codes`, `auth_oauth_states` (see `04-database-design.md`).
- **Services (api):**
  - `RegistrationService.register(email, password)` -> creates identity + local credential (Argon2id) + emits `IdentityRegistered`.
  - `AuthenticationService.loginWithPassword(email, password, clientType)` -> token pair or generic 401.
  - `OAuthLoginService.start(provider, clientType, redirectUri, codeChallenge?)` / `completeCallback(provider, code, state)` (web: sets refresh cookie via controller; extension: issues handoff code).
  - `TokenService.rotateRefresh(rawToken, clientType)` / `revokeFamily(rawToken)`; `JwtIssuer.issueAccess(identity, sessionId, scopes)`.
  - `PasswordResetService.request(email)` / `confirm(code, newPassword)`; `EmailVerificationService.request/confirm`.
  - `ExtensionHandoffService.exchange(code, codeVerifier)`.
- **Deletion:** implements `AccountSuspensionPort.suspendForDeletion` (sets `status='DELETION_PENDING'`, revokes refresh tokens) and `UserDeletionStep(order 90)` hard-deleting identities, credentials, OAuth links, tokens, codes, and states for the user's identities. Login checks `status='ACTIVE'` and otherwise returns `ACCOUNT_DELETION_IN_PROGRESS`/generic auth failure as applicable (deletion status uses the signed ticket, not login).
- **Security notes:** emails stored lower-cased + trimmed; unique `lower(email)` on identities; Google account links unique by `(provider, provider_subject)` and `(identity_id, provider)`. Password hash parameters are recorded alongside the hash for upgrade-on-login. All tokens/codes are random >= 256 bits and stored only as SHA-256 hashes. OAuth state is single-use with 10 min TTL; extension PKCE S256 is required. Generic responses prevent account enumeration.
- **Access token claims:** `sub` (user id), `sid` (session id), `client` (`WEB|EXTENSION`), `scp` (granted scopes), `ver:1`, `iss=vidmark`, `aud=vidmark-api`, `iat`, `exp` (+15 min), `jti`. Signed HS256 with configurable key material (dev: generated per boot with warning; prod: required secret). Edge tokens have a separate audience issued by `ai` (§3.6).

### 3.2 `vidmark-users`
- **Responsibility:** user profile data (display name, optional avatar URL, time zone). UI locale and notes language belong to preferences. No credentials.
- **Table:** `user_profiles` (PK `user_id` = identity's `user_id`, same value: here only a logical reference, no DB FK to identity table).
- **Services:** `UserProfileService.get(userId)`, `update(userId, patch)`; created on `IdentityRegistered` event (idempotent upsert).
- **Endpoints:** `GET /api/v1/users/me`, `PATCH /api/v1/users/me`.
- **Deletion:** implements `UserDeletionStep(order 80)` deleting the profile.

### 3.3 `vidmark-preferences`
- **Responsibility:** product preferences synced across devices: playback defaults (`defaultSpeed` 0.1-16, rememberSpeed, preservesPitch), overlay on/off + opacity/position (predefined positions), timestamps formats, shortcut keybindings (reserved keys blocked), per-site rules (autoplay, speed override, overlay/hotkeys enable, Hovie enabled, domain pattern), UI theme and UI locale, notes language. AI consent defaults are owned by privacy module (not here).
- **Tables:** `user_preferences` (1 row/user: JSONB for playback/overlay/shortcuts schema validated app-side + version), `user_site_rules` (unique `(user_id, domain_pattern)`), `user_keybindings` (unique `(user_id, action)` and `(user_id, key_combo)`).
- **Services:** `PreferencesService.get/put/patch`, `SiteRuleService.list/upsert/delete`, `KeybindingService.list/put/delete`, `EffectiveSiteConfig.resolve(userId, domain)`.
- **Endpoints:** `GET/PUT /api/v1/users/me/preferences`, `GET/PUT /api/v1/users/me/keybindings`, `GET /api/v1/users/me/site-rules`, `PUT /api/v1/users/me/site-rules` (body `{pattern, rules, enabled}`), `DELETE /api/v1/users/me/site-rules?pattern=<url-encoded>` (patterns contain dots/`*`, so query avoids path-segment normalization issues). Final request/response schemas: `05-api-contracts.md`.
- **Deletion:** implements `UserDeletionStep(order 60)` deleting all preference, rule, and keybinding rows.
- **Offline:** extension caches the effective preferences in `chrome.storage.local`; sync is optimistic with `version` (409 on stale update).

### 3.4 `vidmark-videos`
- **Responsibility:** normalise a video reference, compute `url_hash` (SHA-256 of canonical URL), detect provider (`YOUTUBE`, `VIMEO`, `UDEMY`, `SKILLSHARE`, `COURSERA`, `OTHER`), store minimal metadata per user on explicit use (title, duration, thumbnail URL, canonical URL), so materials/sessions can reference it without storing the URL redundantly. Never proxies video and never stores video content.
- **Canonicalisation:** lowercase scheme/host, strip tracking params (`utm_*`, `si`, `feature`, `fbclid`, `gclid`), sort remaining query, remove fragment except YouTube `t`/`v` preserved as `start`; YouTube `youtu.be/ID` -> `youtube.com/watch?v=ID`. `url_hash` is computed on this canonical form.
- **Tables:** `video_metadata` (id, user_id, url_hash BYTEA(32), canonical_url, provider, provider_video_id, title, duration_seconds, thumbnail_url, created_at, last_seen_at; unique `(user_id, url_hash)`).
- **Services:** `VideoResolver.resolve(userId, rawUrl)` -> upsert row + return DTO; `get(userId, id)`.
- **Endpoints:** `POST /api/v1/videos/resolve` `{url}` -> 200 `Video`; `GET /api/v1/videos/{id}`.
- **Deletion:** implements `UserDeletionStep(order 50)` removing rows; video rows referenced by other modules are deleted independently by their owners.

### 3.5 `vidmark-materials`
- **Responsibility:** user's saved learning materials ("Save as learning material" from Hovie, explicit import/manual save from AI Notes or the local editor). `sourceType` is `MANUAL`, `IMPORT`, or server-assigned `HOVIE`; `POST /materials` accepts `MANUAL|IMPORT` (default `MANUAL`), and Hovie save endpoints always create `HOVIE`. This is the only module that stores note-like content, and **only on explicit save action**. Includes a searchable **note index** (metadata + headings + tags) for the Extension's global search; original canonical notes remain in the local vault.
- **Tables:**
  - `learning_materials` as defined in `04 §4.5` (no `deleted_at`).
  - `note_index_entries` metadata only (title, headings, tags, optional video URL); never note body content; pushed only for notes the user marks indexable.
- **Services:** `MaterialService.create/update/delete/list/get/export`; `NoteIndexService.upsertFromClient/delete/list/searchByTagAndTitle`; `MaterialExportService` synchronously generates a single Markdown artifact (`text/markdown; charset=utf-8`, filename derived from the safe title plus `.md`), stores it until expiry (`integrations.objectStorage` or inline for small exports), and returns `MaterialExportDescriptor {exportId, downloadUrl, token, expiresAt}` with a single-use 10-minute token. Expired, reused, or unknown token/export returns `404 NOT_FOUND`.
  - **Endpoints:** `POST /api/v1/materials`, `GET/PATCH/DELETE /api/v1/materials/{id}`, `GET /api/v1/materials` (filters: `sourceType`, `videoId`, `tag`, `q` over title, `limit`/`offset`), `POST /api/v1/materials/{id}/export` -> export descriptor, `GET /api/v1/materials/exports/{exportId}/download?token=...`; `GET /api/v1/note-index` (search `q`, `tag`), `PUT /api/v1/note-index/{vaultNoteUid}`, `DELETE /api/v1/note-index/{vaultNoteUid}`.
- **Pagination:** offset/limit, default 20, max 100.
- **Deletion:** immediate hard delete, no soft-delete window (content privacy outweighs undo; editor holds local undo). Single delete writes metadata-only audit `MATERIAL_DELETED`. Implements `UserDeletionStep(order 40)` hard-deleting all rows and note-index rows.
- **Limits:** Markdown max 1 MiB per material, tags <= 20, 20 MiB request cap. Account storage cap is enforced as an operational limit through `UsageService` and may return 429 `USAGE_OPERATIONAL_LIMIT_REACHED`; no upsell path exists.

### 3.6 `vidmark-ai`
- **Responsibility:** the only orchestrator for AI Notes and translation sessions, plus Hovie-turn session accounting: capture consent (privacy), reserve operational budget (usage), select routing profile, provision Redis session state/stream for edge sessions, issue scoped short-lived edge token, relay events from Redis to client SSE, finalize usage, handle stop/timeouts. Also hosts public AI config (available features, retention defaults, supported output languages) — no secrets.
- **Tables:** `ai_sessions` as in `04 §4.6` with `feature IN ('AI_NOTES','HOVIE','LIVE_TRANSLATE')`, `retention_mode='EPHEMERAL'` only. A Hovie reply creates a short-lived `ai_sessions` row (`HOVIE`, no Redis stream) for consent/usage/audit accounting; the stream itself goes through `integrations.AiRuntimePort`. `translation_sessions.id = ai_sessions.id` by shared UUID (logical 1:1, no cross-module FK).
- **Redis keys:** `ai:session:{id}` hash (TTL 15 min, heartbeat extended), `ai:session:{id}:events` stream (MAXLEN ~2000, EXPIRE 600 s after end), `ai:session:{id}:presence` heartbeat.
- **Services:** `AiSessionService.start(AiFeature, StartCommand)`, `stop(userId, sessionId, reason)`, `get/list`; `AiEventRelay.subscribe(sessionId, principal)` (SSE); `EdgeTokenIssuer.issue(sessionId, userId, scopes, ttl=5 min, aud=vidmark-ai-edge)` using the shared HS256 key ring (derived from `VIDMARK_EDGE_TOKEN_SECRET`, rotation supported via `kid`).
- **Endpoints:** `05-api-contracts.md` (`/ai/notes/sessions...`, `/ai/config`). Hovie and translate own their public endpoints and call `ai` internally.
- **Scheduling:** `SessionReaper` every 30 s marks `PENDING|ACTIVE` sessions `EXPIRED` when the Redis key vanished or `ends_at` passed; finalizes usage; publishes a synthetic `error` event if listeners remain.
- **Deletion:** implements `UserDeletionStep(order 20)` deleting session rows (no content stored) and Redis keys. Hovie (order 10) runs first so no Hovie session can reference an AI session row.
- **Explicitly absent:** any content column for transcript, audio, frames, generated blocks. Those live only client-side until explicit save.

### 3.7 `vidmark-hovie`
- **Responsibility:** Hovie in-editor assistant conversations. Handles ephemeral (default) and opt-in synced conversations, message streaming, citations, attachment descriptors, save-as-material convenience action.
- **Tables:**
  - `hovie_conversations` as in `04 §4.7` (id, user_id, title, sync_enabled default false, video_id, material_id, version, last_message_at, created_at, updated_at).
  - `hovie_messages` (id, conversation_id, role, content_markdown, citations JSONB, created_at; **persisted only when sync is on**).
  - `hovie_attachments` (id, conversation_id, user_id, content_type, size_bytes, width, height, sha256, storage_key, expires_at, created_at, used_at, deleted_at) — metadata for temporary object-store uploads, TTL <= 24 h, only when the cloud vision path is enabled. `width`/`height` are the validated pixel dimensions returned in `HovieAttachment` and are never image bytes; `sha256` and `storage_key` stay server-side. `used_at` is set atomically when a turn consumes the attachment; at most 4 attachments per conversation may be simultaneously unexpired, unused and undeleted.
- **Services:** `ConversationService.create/list/get/rename/delete/setSync`; `HovieChatService.streamReply(userId, conversationId, message, context, attachments)` -> SSE via `integrations.AiRuntimePort.chatStream`; `CitationService` normalizes provider-reported citations (never fabricated); `HovieSaveService.saveAsMaterial(userId, messageId)` -> calls materials service for stored messages, and saves directly from the provided assistant content for ephemeral replies.
- **Sync semantics:** `sync_enabled=false` by default; while off no message content is persisted server-side — only the in-memory stream and the extension's bounded local cache (LRU, max 20 MiB) hold it. Enabling sync requires `hovie_chat_sync_consent=true` and increments `version`. Disabling sync **hard-deletes all stored messages for that conversation in the same transaction**, sets `last_message_at = NULL`, keeps the conversation, material link and attachments, increments `version`, and writes metadata-only audit `HOVIE_SYNC_DISABLED_HISTORY_PURGED` (conversation id + deleted count). There is no read-only retained-history mode. Ephemeral replies can be saved locally by the extension or explicitly saved as a server material by sending their content in the save request.
- **Endpoints:** `POST /api/v1/hovie/conversations`, `GET /api/v1/hovie/conversations`, `GET/PATCH/DELETE /api/v1/hovie/conversations/{id}`, `POST /api/v1/hovie/conversations/{id}/messages` (SSE response), `POST /api/v1/hovie/conversations/{id}/attachments` (multipart single `file`, <=5 MiB, magic-byte MIME `image/jpeg|image/png|image/webp`, max 4 available attachments per conversation -> `409 CONFLICT`), `POST /api/v1/hovie/messages/{messageId}/save-material`, `POST /api/v1/hovie/ephemeral-replies/save-material`, `GET /api/v1/hovie/config`.
- **Context limits:** max 32,000 chars `noteMarkdown`, 8,000 chars `transcript`, 4 images per turn; exceeding a request context limit returns `400 VALIDATION_ERROR` (`details.fields`); an image file over 5 MiB returns `413 PAYLOAD_TOO_LARGE`; a fifth available attachment returns `409 CONFLICT` (`details.max:4`); disabled vision returns `503 FEATURE_UNAVAILABLE {feature:"HOVIE_VISION"}`. Recent synced turns forwarded with a turn are bounded (default 20 turns / 32,000 chars, oldest dropped). Context selection/truncation is shown in the client "Context preview".
- **Deletion:** implements `UserDeletionStep(order 10)`: conversation delete hard-deletes messages and attachment rows and deletes objects; user deletion removes all; attachments expire by TTL and `AttachmentCleanupJob` removes objects before rows.

### 3.8 `vidmark-translate`
- **Responsibility:** Live Translate session lifecycle and configuration. Actual media flows directly browser<->edge; the Java module records consent, language pair validity, operational budget, session metadata (no transcript), and exposes session history listing with duration only (no text/audio stored).
- **Supported languages (confirmed target list [C], 11):** `en`, `es`, `pt`, `fr`, `de`, `ru`, `ar`, `hi`, `zh`, `ja`, `ko`; source `auto` allowed; output must be one of the 11. RTL UI support for `ar` required in dashboard/extension plugin CSS.
- **Table:** `translation_sessions` (id = `ai_sessions.id`, user_id, source_lang, target_lang, voice_profile `DEFAULT|NEUTRAL|MALE|FEMALE` NOT NULL default `DEFAULT`, voice_speed numeric 0.5-2.0 NOT NULL default 1.0, status, media_ms_processed, created_at, ended_at); index `(user_id, created_at)`.
- **Services:** `TranslationSessionService.start`, `stop`, `list`, `get`; validates language pair and delegates creation to `AiSessionService.start(LIVE_TRANSLATE, ...)` (feature-specific settings passed via extension config).
- **Endpoints:** `POST /api/v1/translate/sessions {videoId?, sourceLang:'auto'|code, targetLang, voiceProfile?, voiceSpeed?, consent:true}`, `GET /api/v1/translate/sessions/{id}/events` (SSE), `POST /api/v1/translate/sessions/{id}/stop`, `GET /api/v1/translate/sessions`, `GET /api/v1/translate/sessions/{id}`, `GET /api/v1/translate/config` (languages, voices, limits).
- **Deletion:** implements `UserDeletionStep(order 30)` deleting translation session rows and Redis keys.

### 3.9 `vidmark-usage`
- **Responsibility:** operational resource monitoring and fair-use limits. **Never** pricing, credits, paid tiers, quotas sold, or entitlement. Provides counters and limit decisions, per-user and globally, for stability and abuse protection. Rules enforced only when `vidmark.usage.limits.enabled=true` (operational policy, documented to users transparently in settings/usage summary as "operational limits to keep the service sustainable"), with clear error codes and reset windows.
- **Tables:**
  - `usage_records` (id, user_id, feature `AI_NOTES|HOVIE|LIVE_TRANSLATE|MATERIALS`, metric `MEDIA_MS|REQUESTS|AUDIO_BYTES|INPUT_TOKENS|OUTPUT_TOKENS|IMAGES|STORAGE_BYTES`, quantity bigint, period_start timestamptz, period_type `DAY|MONTH`, idempotency_key text unique nullable, created_at; index `(user_id, feature, period_start)`). Raw operational counts only; no dollar value stored (cost is operator analysis, not product data). Token counts may be recorded for capacity monitoring when provider reports them; they are not exposed as credits. `STORAGE_BYTES` is the point-in-time material-storage gauge recorded on material save/delete.
  - `usage_budgets` (id, scope `USER|GLOBAL|FEATURE`, subject_id required only for USER and null otherwise, feature required only for FEATURE and null otherwise (`AI_NOTES|HOVIE|LIVE_TRANSLATE|MATERIALS`), window `DAY|MONTH|CURRENT`, max_quantity bigint, enabled bool, created_at, updated_at; unique `(scope, subject_id, feature, window)`; `CURRENT` is valid only for `FEATURE` scope with feature `MATERIALS`). Per-user overrides use `USER` scope with `subject_id` = user UUID and `feature` null; global caps use `GLOBAL`; per-feature caps use `FEATURE` with `feature` set; `MATERIALS` `CURRENT` caps may be seeded as `FEATURE` rows or come from config defaults. Global defaults live in config. Admin-managed only via database/config, no billing admin UI.
- **Services:** `UsageService.reserve(userId, feature, estimatedQuantity)` -> `UsageReservation` or throws `UsageLimitExceededException`; `recordIdempotent(userId, feature, metric, qty, period, idempotencyKey)`; `recordBatch`; `UsageQueryService.summary(userId, from, to)`; `UsageEnforcement` (Filter/interceptor for HTTP rate by feature). Redis used for low-latency rolling counters with periodic flush/reconciliation to PostgreSQL (source of truth = Postgres). The account material-storage cap is enforced by `UsageService` (sum of `learning_materials.size_bytes` per user against the configured operational cap, default 200 MiB) before insert/update; exceeding returns `429 USAGE_OPERATIONAL_LIMIT_REACHED` with `{feature:"MATERIALS", metric:"STORAGE_BYTES", window:"CURRENT", resetsAt:null}`.
- **Reset windows:** `DAY` = UTC calendar day; `MONTH` = UTC calendar month; `CURRENT` = non-resetting point-in-time material storage gauge (only `MATERIALS`/`STORAGE_BYTES`). Window end in error details is `resetsAt` (ISO-8601, null for `CURRENT`). Limit values are operator-configurable environment settings; defaults documented in `08-cost-and-infrastructure-analysis.md`.
- **Endpoints:** `GET /api/v1/usage/summary?from=&to=` (returns per-feature operational totals within window only; e.g. media minutes processed, requests; no monetary field), `GET /api/v1/usage/records?feature=&from=&to=&limit=&offset=`. Users can see exactly what is measured and remaining operational allowance when limits enabled.
- **Deletion:** implements `UserDeletionStep(order 70)` deleting user rows; aggregate counters are not retained per-user.
- **Explicit non-goals (tests enforce absence):** no prices, plans, credits, rollover, purchase, upgrade, invoice, subscription columns or endpoints; no 402 status; revenue-related words banned outside exclusion statements in docs/UI copy.

### 3.10 `vidmark-privacy`
- **Responsibility:** source of truth for consent and retention preferences, data export requests, deletion orchestration, audit trail of security-relevant events (metadata only). Owns `PrivacyService.assertConsent(userId, purpose)` used by ai/hovie/translate before any cloud processing.
- **Tables:**
  - `privacy_preferences` (user_id PK, `ai_notes_consent`, `hovie_consent`, `translate_consent`, `hovie_chat_sync_consent`, `analytics_consent` booleans default false, `ai_input_retention` boolean default false constrained false in MVP, version, updated_at).
  - `privacy_requests` (id, user_id, type `EXPORT|DELETION`, status, timestamps, result_artifact_key, expires_at, failure_code, metadata JSONB; one active request per user/type).
  - `audit_events` (id, user_id nullable, actor_type, action, resource_type, resource_id, ip_hash, user_agent_family, details JSONB, created_at; indexes `(user_id, created_at)`, `(action, created_at)`).
- **Audit content rules:** never store note content, transcripts, messages, audio, tokens, raw IP, or emails in `details`. IP is stored only as keyed HMAC-SHA256 (16 bytes) and user-agent as a coarse family bucket. Audit rows are retained 365 days; user deletion deletes all rows for that user. No anonymous analytics identifiers are linked to the audit table.
- **Services:** `PrivacyPreferenceService.get/update`, `ConsentService.assertConsent`, `ExportService.request/cancel/status/download`, `DeletionService.request/status` (orchestrates module deletions with retries), `AuditService.record`.
- **Endpoints:** `GET/PATCH /api/v1/privacy/preferences`; `POST /api/v1/privacy/exports`, `GET /api/v1/privacy/exports`, `GET /api/v1/privacy/exports/{id}`, `POST /api/v1/privacy/exports/{id}/download-token` (mints a one-time token valid <= 60 s), `GET /api/v1/privacy/exports/{id}/download?token=...`, `POST /api/v1/privacy/exports/{id}/cancel`; `POST /api/v1/privacy/deletions` (confirmation body + fresh re-authentication per `07`), `GET /api/v1/privacy/deletions/{id}`; `GET /api/v1/privacy/audit-events?limit&offset`. Deletion is immediate and irreversible once confirmed; the local vault is unaffected, and the extension separately offers "delete all Vidmark local data" (IndexedDB/chrome.storage/chat cache; never vault files unless the user deletes them through the vault UI).
- **Export artifact contents:** ZIP with `manifest.json` (format version, generatedAt, sections with counts), `account/profile.json` (user id, displayName, avatarUrl, timezone, created/updated; email and emailVerified from identity), `preferences.json`, `keybindings.json`, `site-rules.json`, `materials/*.md` plus `materials/index.json`, `note-index.json`, `hovie/conversations.json` and `hovie/messages.json` (only synced messages that exist; none if sync is off), `sessions/ai-sessions.json` and `sessions/translation-sessions.json` (metadata only), `usage/records.json` and `usage-summary.json`, `privacy/preferences.json`, and `audit-events.json`. No credentials, tokens, token hashes, OAuth subjects, password hashes, raw IPs, or deleted content are included. Artifact expires 24 h after completion or immediately on cancellation.
- **Deletion pipeline:** `POST /api/v1/privacy/deletions` requires a WEB bearer, exact body `{confirmation:"DELETE"}`, and a fresh single-use `X-Reauth-Token`; the server validates the token, consumes it atomically only when accepting a request, synchronously calls `AccountSuspensionPort.suspendForDeletion(userId)` (sets `DELETION_PENDING`, revokes all refresh tokens), inserts `privacy_requests` PROCESSING, and returns `202 DeletionAccepted {request, deletionTicket, ticketExpiresAt}` (stateless 24-hour HMAC ticket). After commit, the `UserDeletionRequested` listener calls the shared `UserDeletionStep` beans in ascending order: hovie (10), ai (20), translate (30), materials (40; also removes note-index rows), videos (50), preferences (60), usage (70), users (80), identity (90); privacy then deletes its own preferences, cancels active exports, deletes export artifacts/rows/download tokens, deletes its audit rows and sensitive request fields, and finally marks `privacy_requests` COMPLETED (metadata-only completion row retained 180 days). Each step is idempotent and retried with backoff while status stays PROCESSING; a terminal failure becomes FAILED and requires operator follow-up. Request cancellation is not offered. Target median < 1 min; alert if > 24 h. Retry while an active PROCESSING deletion exists reuses the same request and returns a fresh ticket without a second suspension; a terminal deletion returns `409 CONFLICT`.
- **Auth-state deletion:** while the identity is `DELETION_PENDING`, login and refresh are refused with `ACCOUNT_DELETION_IN_PROGRESS`; a signed deletion status ticket returned at request time lets the client poll `GET /privacy/deletions/{id}` with `X-Deletion-Ticket` without re-login (also after identity deletion for the ticket's 24-hour window).
- **Consent semantics:** session-level consent is required before any cloud processing. Consent defaults are off and changing them never retroactively authorizes stored inputs (there are none). Turning a consent off blocks new sessions; in-flight sessions may finish or are stopped per user action. Stopping a session wipes ephemeral state.

### 3.11 `vidmark-integrations`
- **Responsibility:** infrastructure adapters and outbound ports. No product tables (except optional `integration_health_snapshots`? keep none; health is in-memory/logs). No REST controllers except none (internal health check only via actuator).
- **Ports (in `api`):**
  - `AiRuntimePort`: the single Java entry to the Python edge for LLM chat streaming (Hovie) and `EdgeControlClient` (start/stop/session status/health over internal HTTP with HMAC); `EdgeTokenKeyProvider` (shared key ring). Model, speech, vision, TTS, MT and search SDKs/adapters live only in the Python edge, so provider credentials and routing are configured in one place.
  - `MailSenderPort` (verification/reset emails; dev logs).
  - `ObjectStoragePort` (put/get/delete with TTL; local-disk adapter + S3-compatible adapter), used for export artifacts and temporary Hovie image attachments.
  - `OAuthProviderPort` (Google authorize URL, token exchange, userinfo; OIDC discovery compatible).
- **Config/properties:** `vidmark.ai.routing-profile`, `vidmark.ai.notes-edge-ws-url`, `vidmark.ai.translate-edge-ws-url`, `vidmark.ai.edge-internal-url`, `vidmark.ai.enabled-features` live in Java config; all model/speech/vision provider credentials and adapter routing live only in the Python edge environment. Startup validates required settings for enabled features and health reports capability names, never secrets.
- **Never** imports domain modules; application services call integration ports.

### 3.12 `vidmark-app`
- Spring Boot application class, `@SpringBootApplication(scanBasePackages = "io.vidmark")`, `@EnableConfigurationProperties`, config classes; composes module Flyway locations with a single Flyway history table and non-overlapping version ranges (`04 §2`).
- Global concerns: security filter chain, CORS, CSRF (cookie path), rate-limit filter for anonymous auth endpoints, request-id MDC filter, `@RestControllerAdvice` error mapping, OpenAPI contract validation (contract file `supporting/openapi.yaml` is normative for design; runtime API docs may be generated behind dev-only config), actuator health/metrics restricted, virtual threads.
- Profiles: `local` (dev secrets auto-generated with warning; mail logs), `test` (Testcontainers Postgres 18 + Redis), `docker`, `prod`.
- No domain controllers of its own; only `/api/v1/meta/version` and `/actuator/health` (minimal public info).

## 4. Extension modules (TypeScript, `extension/src/modules/<name>`)

| Module | Responsibilities | Key interfaces / state | Notes |
|---|---|---|---|
| Video Detection | Discover `<video>` elements incl. same-origin/shadow roots and dynamic SPA navigation; observe `pagehide`/`navigate`; pick primary video; report to Player Controller | `VideoSource {id, element, provider, hasAudio, drmHint}`; MutationObserver throttled | Never scans unrelated DOM content; only video tags + metadata |
| Player Controller | apply speed 0.1-16 (clamp), preservesPitch, play/pause, skip ±5/10s, speed reset (1x), remember last speed, expose events | methods `setSpeed`, `skip`, `resetSpeed`, `getState`; listens to `ratechange` | Never bypasses DRM or injects into ads; per-site rules decide enablement |
| Screenshot Capture | Capture current video frame; black-frame test; tabCapture fallback via offscreen; store asset bytes in vault via worker/messages; tie to timestamp; crop/quality defaults | `capture(video, opts) -> {bytes, mime, width,height, capturedAtMediaMs, method}` | Failures surface as non-blocking toast; no silent black image |
| Timestamp Manager | Format/parse `mm:ss` / `h:mm:ss`; insert/link timestamp block at current media time; click-to-seek jump-back; Sync with editor caret | `format(ms)`, `parse(text)`, `jumpTo(ms)` | Timezone-free; seconds resolution |
| Note Editor | Block-based editor (paragraph, heading, list, code, quote, callout, timestamp link, image, AI note block, divider); undo/redo; markdown serializer/parser per vault format v1; autosave debounce 1.5 s; track unsaved/pending blocks; streamed-block insertion preserving user edits | `EditorDoc`, `Block`, `applyRemoteBlock(block, policy)`, `serialize()`, `hydrate(markdown)` | Editor core dependency chosen at Stage 2 spike (e.g. custom contentEditable blocks or Tiptap/ProseMirror if license/OSS fit — not frozen yet; record in ADR-012) |
| Markdown Vault Manager | Directory handle lifecycle (pick, persisted in IndexedDB, permission re-request), templates, slug naming, frontmatter, asset paths, atomic write/rename, conflict-safe read, reconnect UI | `openVault()`, `restoreVault()`, `saveNote(doc) -> {path}`, `saveAsset(noteId, bytes) -> {vaultPath}` | Uses File System Access API; Chromium + Brave flag; handles are per-origin (extension origin) |
| Keyboard Shortcut Manager | Register content-script shortcuts (capture phase, ignore editable targets), conflict detection with reserved browser keys, customizable bindings from sync/settings, on/off per site | `bindings` map, `onAction(action, handler)` | Uses `keydown`; no `commands` API for page-level speed because it cannot target content reliably; optional toolbar popup action |
| AI Notes Interface | Start/stop control + consent disclosure (what is captured, provider/retention); capture control bar (status, language selector 24 languages, visual sampling toggle); render streamed AI blocks into editor; optional auto-screenshot recommendations | uses `AiClient` + offscreen capture | Shares capture with Live Translate; displays `EPHEMERAL` badge |
| Hovie Interface | Floating side panel/overlay chat; context builder with mandatory "what Hovie sees" preview; suggestions; streaming messages; citations list; append-to-note; save-as-material | `HovieClient` SSE; context builder reads note/transcript/session state | Context preview always shown (collapsible chip) before the first turn and whenever the attached context changes |
| Live Translate Interface | Start/stop; source/target language pickers (11 target languages); voice select; Sync video toggle + delay; volume/mute handling; translated audio playback; optional live text captions (off by default — audio-only unless the user enables captions; captions are transient DOM only, never sent to Java or stored) | uses TranslateClient WS + WebAudio player | On stop restore element.muted/volume in `finally`; test crash-safe |
| Settings | Extension options/popup: account status (sign in/out), vault connection, playback defaults, overlay, shortcuts, site rules, consent & privacy, AI config info; sync status & recent errors | message API to worker; offline cache | Never displays prices/plans/payments |
| API Communication Layer | Typed fetch wrapper with base URL config, access-token refresh (single-flight), error envelope parsing, retry policy (idempotent GET only; sessions no auto-retry), SSE reader using fetch `ReadableStream` (not EventSource so Authorization headers work), WS URL builder, timeouts/abort | `ApiClient`, `SseClient`, `WsClient`, `TokenProvider` | Access token in memory only; refresh in `chrome.storage.local` scoped to extension |

**Extension context split:** modules above run as: content-script bundle (UI modules + editor + player + detection + screenshot frame grab), service-worker bundle (message router, API layer, auth, vault handle registry, token refresh), offscreen bundle (capture, encoder, WS media transport). Shared types package `@vidmark/extension-core` (TS) contains zod/dto schemas + message contracts. Build: Vite multi-entry; manifest generated from a TS config; CSP strict; no remote scripts; all assets bundled.

**Message protocol:** typed discriminated unions with `requestId`, `type`, `payload`, `ok/error`. Content-script <-> worker; worker <-> offscreen. Long-lived streaming to UI uses `chrome.runtime.connect` ports plus worker-forwarded SSE chunks; direct content-script network calls are forbidden.

**Storage:** `chrome.storage.local` for tokens (refresh), settings cache, site rules cache, small session metadata (not note bodies); IndexedDB `vidmark-ext` for vault handles, local chat cache (bounded, LRU max 20 MiB), local note drafts/queue, pending captures; `chrome.storage.sync` NOT used (privacy: no Google sync of product data).

## 5. Dashboard SPA modules (React + TypeScript + Vite, `dashboard/src/features/*`)
- `auth`: sign-in/register/forgot/reset, Google button, session bootstrap (refresh cookie), logout.
- `materials`: list/search saved materials, Markdown viewer (sanitized), delete, export.
- `hovie`: synced conversations list/threads only; toggle sync per conversation; delete; note that unsynced chats never reach server.
- `translate`: session history metadata + language/voice settings info; start is extension-only.
- `usage`: operational usage summary (media minutes, requests, window resets) and, when enabled, remaining operational allowance; explanatory copy — no prices or plans.
- `privacy`: consent switches, export job flow (request/progress/download), deletion flow (typed confirmation + fresh auth), audit log view.
- `settings`: profile, preferences, site rules, keybindings editor, connected extension guide.
- `shared`: API client (fetch with `credentials:'include'` + CSRF header), SSE reader, UI kit (plain CSS/tokens, accessible components; no heavy UI framework unless chosen at Stage 7).

## 6. Python AI edge modules (`ai-edge/app/`)
```
app/
  main.py            FastAPI app, routers, lifespan (redis pools, provider registry)
  config.py          pydantic-settings env config (no DB URL, no user data store)
  security.py        edge JWT verification (aud, exp, session, scope), internal HMAC auth
  session/           SessionRuntime: Redis state load/transition, heartbeat, stop watch
  transport/         WS routes /edge/v1/notes/{id}/stream, /edge/v1/translate/{id}/stream; framing (JSON control + binary media)
  pipelines/notes.py     VAD, ASR streaming, frame queue, LLM orchestration -> block events
  pipelines/translate.py VAD, ASR streaming, MT chunking, TTS streaming -> audio frames
  events.py          publisher to Redis Streams; event envelope builder
  adapters/          base protocols + implementations (llm_openai_compatible, asr_faster_whisper, asr_remote, mt_libretranslate, mt_llm, tts_piper, tts_remote, vision, search, health)
  usage.py           tick accounting helpers (sends events; no DB writes)
  observability.py   structured logs, metrics, redact
```
- Edge accesses PostgreSQL **never**. It reads/writes only Redis session keys/streams and provider APIs.
- Adapter per capability chosen by routing profile from session state; health-checked with circuit breaker; startup validates required local model files only when a local adapter is active.

## 7. Frontend/backend boundary summary
| Concern | Owner |
|---|---|
| Note content, screenshots, vault I/O | Browser only |
| Transcript, audio, captured frames during AI use | Browser <-> edge in memory; never persisted server-side |
| Consent & budget gates | Java `privacy` + `usage` before token issuance |
| Provider/model prompt construction | AI Notes/Translate prompts are built in Python edge from session-scoped inputs; Hovie prompt context is assembled by Java `hovie` and forwarded through `integrations.AiRuntimePort.chatStream` to the edge, which owns all provider adapters and prompt templates. Java holds no provider SDKs or keys. |
| Accounts, sync of preferences/materials | Java + PostgreSQL |
## 8. ADR-worthy decisions surfaced in this document
- ADR-001 modular monolith with enforced boundaries; ADR-002 Python edge scope + Redis relay; ADR-003 single inference-adapter home in the Python edge; ADR-004 ephemeral AI retention; ADR-005 no cross-module FKs; ADR-007 free product / operational-only metering; ADR-008 edge token + WS; ADR-009 vault format; ADR-012 editor core selection deferred to Stage 2 spike (full ADR set in `10-architecture-decisions.md`).
