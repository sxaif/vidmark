# 05 — API Contracts

Status: **Technical design complete (Phase 3, 2026-12-18)** · Machine-readable contract: `supporting/openapi.yaml` (OpenAPI 3.1).

This document defines the public Vidmark HTTP API for the React dashboard and the Chrome MV3 extension. It is an API design contract, not a deployed service. Internal edge endpoints and Redis keys are described in `02`/`03` and are not part of this API.

## 1. Conventions

| Topic | Rule |
|---|---|
| Base path | `/api/v1` on the API origin. Dashboard and API may share an origin; development uses a Vite proxy. |
| Content types | `application/json; charset=utf-8` except SSE (`text/event-stream`), artifact downloads (safe `${title}.md`, `.json`, or `.zip`), and Hovie attachment upload (`multipart/form-data`). JSON request bodies are rejected over 20 MiB; Hovie attachment uploads are capped at 5 MiB per file with a 4-file-per-conversation-turn rule enforced at message send. |
| IDs | UUIDv7 strings, lowercase canonical form. Path IDs and body references must be valid UUIDs. IDs are opaque; clients never parse timestamps from them. |
| Time | `timestamptz(3)` in UTC, serialized ISO-8601 with `Z` (e.g. `2026-12-18T14:03:22.120Z`). Durations are integer milliseconds unless a field name says seconds. |
| Property names | JSON camelCase. Database snake_case is internal. Unknown request properties are rejected (`VALIDATION_ERROR`). |
| Pagination | Offset pagination. `limit` default 20, minimum 1, maximum 100; `offset` default 0. Responses use `{ "items": [...], "offset": 0, "limit": 20, "total": 123, "hasMore": true }`. Ordering is documented per endpoint and stable with a unique tie-breaker. |
| Validation | Bean Validation + explicit service checks. `VALIDATION_ERROR` (HTTP 400) with field-level details; a validly formed request that violates a business invariant uses the most specific `409` code below. This API uses `400`/`409`, never `422`. |
| Authentication | OAuth 2.0-style bearer access JWT (`Authorization: Bearer <token>`, HS256, 15 min) for API calls. Refresh is an opaque rotating token. Scopes: `notes:ai`, `translate:live`, `hovie:chat`; profile/privacy/usage read-write endpoints and config endpoints require an authenticated session but no special scope. AI Notes and Live Translate starts require the matching scope and consent. |
| Client type | Access JWT carries `client` (`WEB` or `EXTENSION`). Dashboard uses cookie-bound refresh + in-memory access token; extension uses JSON refresh token with rotating refresh. Account deletion and OAuth re-authentication require a `WEB` client; extension deep-links to the dashboard for those flows. |
| CSRF | Cookie-authenticated state changes (`POST/PATCH/PUT/DELETE /auth/*` refresh/logout and any request that relies on the refresh cookie) require the double-submit `X-CSRF-Token` header equal to the readable `vm_csrf` cookie; mismatch → `403 CSRF_FAILED`. All other API calls use the `Authorization` header and are not cookie-authenticated. OAuth start/callback use `state`. |
| Rate limits | Anonymous auth endpoints and expensive AI/upload routes are rate-limited per IP hash and/or user. Rejections are `429 RATE_LIMITED` with `Retry-After`; operational allowance exhaustion is a separate code (§2, §8). |
| Error envelope | Every non-2xx JSON error has the shape `{ "error": { "code": "CODE", "message": "human-readable, no secrets", "details": { }, "requestId": "..." } }`. `details` is optional object; clients branch on `code`, never on `message`. |
| Request correlation | API returns `X-Request-Id` echoed from a client-supplied `X-Request-Id` (validated `[A-Za-z0-9_-]{8,64}`) or generated server-side. |
| SSE errors | If an error occurs after an SSE stream has started, the server emits a terminal `event: error` frame with `data` `{ "v": 1, "error": { "code", "message", "details?", "requestId" } }` and then closes. HTTP status is 200 once streaming begins. |
| Conditional updates | Writes to user preferences, privacy preferences and conversation metadata accept optional `expectedVersion` in the body; stale version → `409 VERSION_CONFLICT`. Client caches may refetch. |
| Timeouts/cancellation | Client aborts are honored; stopping an AI/translate session is an explicit API call because stream disconnect alone is not proof of user intent. AI/translate request initiation is idempotent only through an optional client-generated `Idempotency-Key` (UUID) valid 10 minutes for `POST /ai/notes/sessions` and `POST /translate/sessions`. |

## 2. Error codes

| HTTP | Code | Meaning / client action |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | Malformed JSON, unknown field, invalid value, exceeded context/text limit. `details.fields` maps JSON Pointer-like field names to reasons. |
| 400 | `INVALID_URL` | Video URL cannot be parsed or normalized. |
| 401 | `UNAUTHENTICATED` | Missing/expired/invalid access JWT, or invalid deletion ticket. Refresh once where applicable. |
| 401 | `INVALID_CREDENTIALS` | Login failure; deliberately generic across unknown email, wrong password and OAuth-only account. |
| 401 | `EMAIL_NOT_VERIFIED` | Correct local password but email verification is pending; verify then log in. |
| 401 | `REFRESH_REUSE_DETECTED` | A rotated/revoked refresh token was presented; the family was revoked. Clear local auth and sign in again. |
| 401 | `ACCOUNT_DELETION_IN_PROGRESS` | Identity is `DELETION_PENDING`; login/token refresh refused. Poll the deletion status with the signed deletion ticket. |
| 403 | `CSRF_FAILED` | Missing/mismatched CSRF header on a cookie-authenticated mutation/refresh. |
| 403 | `FORBIDDEN` | Authenticated but not allowed to access the resource where enumeration is not a concern (for example an invalid or foreign export download token). |
| 403 | `CONSENT_REQUIRED` | Required per-feature consent is off; `details.purpose` names the preference to enable. |
| 403 | `SCOPE_REQUIRED` | Access token lacks the route's scope (`details.scope`). |
| 403 | `WEB_CLIENT_REQUIRED` | Operation must be done in the dashboard (account deletion, OAuth re-authentication). |
| 403 | `REAUTH_REQUIRED` | High-risk operation needs a fresh re-authentication (`X-Reauth-Token` missing, invalid, expired or already used). |
| 404 | `NOT_FOUND` | Resource does not exist or is not owned by the caller; body resource references also carry `details.resource`. |
| 405 | `METHOD_NOT_ALLOWED` | Route exists; method unsupported. |
| 409 | `CONFLICT` | Generic state conflict: duplicate active request of the same type, attachment limit reached, material/site-rule caps exceeded. `details` may carry `{max}` or `{resource}`. |
| 409 | `VERSION_CONFLICT` | Optimistic version mismatch. Refetch and retry. |
| 409 | `REAUTH_METHOD_UNAVAILABLE` | Password re-authentication is unavailable for an OAuth-only account; `details.methods:["GOOGLE_OAUTH"]`. |
| 409 | `REQUEST_NOT_CANCELLABLE` | Export is already terminal (`COMPLETED`, `FAILED` or `CANCELLED`). |
| 409 | `EXPORT_NOT_READY` | Export is not `COMPLETED` (still `PENDING`/`PROCESSING` or terminal without artifact). |
| 409 | `EXPORT_EXPIRED` | Export artifact window (24 h after completion) elapsed. |
| 413 | `PAYLOAD_TOO_LARGE` | Request exceeds content-length limit, including a Hovie image file over 5 MiB. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Wrong `Content-Type` or upload MIME type. |
| 429 | `RATE_LIMITED` | Short-window request rate exceeded. Respect `Retry-After`. |
| 429 | `USAGE_OPERATIONAL_LIMIT_REACHED` | An operator-configured operational allowance for the feature/metric/window is exhausted. `details` carries `{feature, metric, window, resetsAt}` (plus `limitQuantity` where a configured limit applies). Never a sales or upgrade signal and never HTTP 402. |
| 500 | `INTERNAL_ERROR` | Unexpected server error; request ID is the only diagnostic returned. |
| 503 | `FEATURE_UNAVAILABLE` | Feature/provider/model/vision is disabled or not currently routable (`details.feature`, optional `details.reasonCode` only). |
| 503 | `DEPENDENCY_UNAVAILABLE` | Database/object storage/Redis temporarily unavailable. Respect `Retry-After`. |

Rules:
- `402` is never used.
- Responses never include provider credentials, raw provider exception bodies, stack traces, note/transcript content in errors, or account-existence distinctions on login/reset/register.
- `details` for `USAGE_OPERATIONAL_LIMIT_REACHED` contains no money, price, package, upgrade, or purchase field. For material storage overflow it is exactly `{feature:"MATERIALS", metric:"STORAGE_BYTES", window:"CURRENT", resetsAt:null}`.
- `details.resource` for ownership failures is one of `video`, `material`, `attachment`, `sourceSession`, `conversation`, `message`; it names the offending body or path reference without echoing its value.

## 3. Authentication and account lifecycle

### 3.1 Tokens

| Token | Form | Lifetime | Storage / transport |
|---|---|---|---|
| Access JWT | Signed HS256 JWT, claims `sub` (user_id), `sid` (session/family id), `client`, `scp`, `ver`, `iss=vidmark`, `aud=vidmark-api`, `iat`, `exp`, `jti` | 15 min | Authorization header; memory only in dashboard/extension API client. |
| Refresh token — web | Opaque ≥256-bit random, stored server-side as SHA-256 `token_hash` only | 30 days sliding by rotation; absolute session max configurable | `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth` cookie `vm_rt`; never readable by JS. |
| Refresh token — extension | Same opaque token class | 30 days, rotated each use | JSON body; extension service worker stores under `chrome.storage.local` with `setAccessLevel('TRUSTED_CONTEXTS')`; never in content-script globals. |
| CSRF cookie | Random 128-bit, non-HttpOnly | Session | `vm_csrf` readable by dashboard JS, sent as header on cookie-auth mutations. |
| Edge session token | HS256 short-lived JWT, `aud=vidmark-ai-edge`, claims session/user/scope/features | ≤5 min | Returned from session start; used as first WebSocket authentication frame on the edge. Not accepted by `/api/v1`. |
| Material export download token | Opaque random one-time token | 10 min | Query parameter on `GET /materials/exports/{exportId}/download?token=`; single use. |
| Account export download token | Opaque random one-time token | ≤60 s | Query parameter on the dedicated privacy download route; single use. |
| Deletion ticket | Stateless HMAC-signed compact token bound to `requestId` + `userId` | 24 h | `X-Deletion-Ticket` header for status polling without login. |

One-time code TTLs: email verification 24 h, password reset 30 min, extension handoff 60 s, OAuth state 10 min, reauth token 5 min. All are single-use.

Rotation: presenting a rotated/revoked refresh token revokes the family (`REFRESH_REUSE_DETECTED`). Web rotation returns `Set-Cookie` for refresh; extension rotation returns a new `refreshToken`. The access token is never refreshed silently with a mismatched client type.

### 3.2 Auth endpoints

| Method & path | Auth | Request | Success | Notes |
|---|---|---|---|---|
| `POST /auth/register` | Public, rate-limited | `{email, password, client?}`; password ≥12 chars and ≤128, email ≤254 | `202 {status:"ACCEPTED"}` | Always the same response. New local identity + credential created unverified; existing email receives an account notice without leaking existence. No enumeration. |
| `POST /auth/email/verification/request` | Public, rate-limited | `{email}` | `202 {status:"ACCEPTED"}` | Sends a single-use code (24 h TTL) only if an unverified local account exists; generic response. |
| `POST /auth/email/verification/confirm` | Public, rate-limited | `{email, code}` | `200 AuthSession` | Marks email verified, consumes code, issues tokens (web cookie or extension JSON by `client`, default `WEB`). |
| `POST /auth/login` | Public, rate-limited | `{email, password, client?}`; `client` defaults `WEB` | `200 AuthSession` | Generic 401 on unknown email, wrong password, or OAuth-only account. If correct local password but unverified → `EMAIL_NOT_VERIFIED`. Extension sends `client:"EXTENSION"` and receives `refreshToken` in JSON; web receives refresh cookie. |
| `POST /auth/token` | Refresh cookie (web) or extension refresh token body | `{}` (web) or `{refreshToken}` (extension) | `200 AuthSession` | Rotates refresh token. Web requires CSRF header and returns a new `Set-Cookie`; extension returns a new `refreshToken`. |
| `POST /auth/logout` | Bearer and/or refresh credential | `{refreshToken?}` | `204` | Revokes the presented refresh family and clears cookies. Client discards tokens regardless. |
| `POST /auth/reauth` | Bearer (WEB only) | `{password}` | `200 {reauthToken, expiresAt}` | Fresh re-auth for deletion: verifies the account password; token is single-use, 5 min, bound to user/session and carries `purpose=DELETION`, stored only in dashboard memory. For OAuth-only accounts → `409 REAUTH_METHOD_UNAVAILABLE` with `details.methods:["GOOGLE_OAUTH"]`. |
| `GET /auth/oauth/google/start` | Public browser navigation; `purpose=reauth` requires logged-in web session | Query `client=web`, optional `purpose=reauth` | `302` to Google | Creates single-use `state` (10 min, bound to PKCE hash, client and purpose). Never logs authorization codes. |
| `GET /auth/oauth/google/callback` | Public; Google redirect | `code`, `state` or `error` | `302` | Validates state. Web login sets refresh cookie and redirects to dashboard. `purpose=reauth` sets a short-lived one-time reauth completion and renders a no-store HTML page that `postMessage`s `{type:"vidmark-reauth", reauthToken}` to the exact dashboard origin then closes; the token is never put in a URL. Extension login issues a one-time handoff code and redirects to the fixed extension callback page. |
| `POST /auth/extension/start` | Public, rate-limited | `{codeChallenge, redirectUri}` (PKCE S256, redirect must be the fixed extension redirect URI) | `200 {authorizationUrl, expiresAt}` | Returns Google authorization URL with client `extension`; extension opens it in a browser tab. |
| `POST /auth/extension/exchange` | Public, rate-limited | `{code, codeVerifier, redirectUri}` | `200 AuthSession` (JSON refresh token) | Exchanges one-time extension handoff code; PKCE verifier must match `codeChallenge`; single-use, 60 s TTL. |
| `POST /auth/password-reset/request` | Public, rate-limited | `{email}` | `202 {status:"ACCEPTED"}` | Generic; sends single-use reset code (30 min TTL) only for local accounts. OAuth-only accounts receive a "you sign in with Google" notice without a token. |
| `POST /auth/password-reset/confirm` | Public, rate-limited | `{email, code, newPassword}` | `204` | Consumes code, updates password, revokes all refresh tokens for the identity. Does not auto-login. |

`AuthSession` (JSON):
```json
{
  "accessToken": "eyJ...",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "refreshToken": "only-for-EXTENSION-client",
  "user": { "id": "0193...", "emailVerified": true }
}
```
The user profile is fetched via `GET /users/me`. `email` is not included in `AuthSession.user` to minimize exposure. For `WEB`, `refreshToken` is omitted and delivered only as the `vm_rt` cookie.

### 3.3 Session/security notes
- Registration always returns 202; users cannot log in until verified, so the rate-limited verification request is the only path for unverified accounts.
- OAuth login for an unverified local identity with the same verified Google email marks `email_verified=true` and links the OAuth identity; no password is removed.
- Extension auth handoff uses PKCE S256 and a fixed redirect URI; the extension never embeds a client secret.
- Email verification send is limited to 5 per identity/purpose/hour; all auth endpoints are rate-limited and generic.
- Password reset and email verification invalidate only their own code; password reset revokes all refresh tokens. Email change is not part of MVP.

## 4. Users, preferences, videos

### 4.1 Users (`vidmark-users`)

| Method & path | Request | Response |
|---|---|---|
| `GET /users/me` | — | `200 UserProfile` |
| `PATCH /users/me` | `UserProfilePatch`: at least one of `displayName` (1–80 chars, trimmed), `avatarUrl` (https URL ≤2048 or null; client-supplied, never fetched by server), `timezone` (IANA zone name ≤64) | `200 UserProfile` |

`UserProfile`: `{id, displayName, avatarUrl, timezone, createdAt, updatedAt}`. `id` equals JWT `sub`. Email is not exposed here; the privacy export includes the identity email in `account/profile.json`.

### 4.2 Preferences (`vidmark-preferences`)
UI locale lives in `ui.locale`; notes output language suggestion lives in `ui.notesLanguage` (BCP-47). Profile timezone is separate.

| Method & path | Request | Response |
|---|---|---|
| `GET /users/me/preferences` | — | `200 Preferences` |
| `PUT /users/me/preferences` | Full `PreferencesWrite` (all sections; missing optional fields receive defaults) + optional `expectedVersion` | `200 Preferences` (version incremented) |
| `GET /users/me/keybindings` | — | `200 {items: Keybinding[], count}` (max 24) |
| `PUT /users/me/keybindings` | `{items: KeybindingWrite[]}` (replace whole set; unique `action` and unique canonical `keys`, reserved browser shortcuts rejected) | `200 {items: Keybinding[], count}` |
| `GET /users/me/site-rules` | — | `200 {items: SiteRule[], count}` (max 20) |
| `PUT /users/me/site-rules` | `{pattern, rules, enabled?}` | `200 SiteRule` (upsert by exact pattern; max 20 → `409 CONFLICT` with `details.max:20`) |
| `DELETE /users/me/site-rules?pattern=<url-encoded>` | Query pattern required | `204` (idempotent: absent → 204) |

`Preferences`:
```json
{
  "userId": "0193...",
  "playback": {
    "defaultSpeed": 1.0, "rememberSpeed": true, "preservesPitch": true,
    "skipSeconds": 10, "overlayEnabled": true
  },
  "overlay": { "opacity": 0.85, "position": "bottom-right", "showSpeedControls": true },
  "ui": { "theme": "system", "locale": "en", "notesLanguage": "en", "timestampsFormat": "mm:ss" },
  "version": 3,
  "createdAt": "2026-12-18T14:00:00.000Z",
  "updatedAt": "2026-12-18T14:02:11.000Z"
}
```
Validation: `defaultSpeed` 0.1–16.0; `skipSeconds` 1–60; `opacity` 0.2–1.0; `position` ∈ `top-left|top-right|bottom-left|bottom-right`; `theme` ∈ `system|light|dark`; `locale`/`notesLanguage` valid BCP-47; `timestampsFormat` ∈ `mm:ss|h:mm:ss`; extra keys rejected. `rememberSpeed=false` means the dashboard/extension does not apply a remembered non-1x default across videos; an explicit per-video or user speed action may still set current playback speed. `expectedVersion` mismatch → `409 VERSION_CONFLICT`.

`KeybindingWrite`: `{action, keys, enabled?}` where `action` ∈ `speed-down|speed-up|speed-reset|skip-back|skip-forward|toggle-overlay|save-note|toggle-hovie|toggle-ai-notes|toggle-live-translate` and `keys` is a canonical combo such as `Alt+ArrowUp` or `Ctrl+Shift+S` (2–64 chars). Server validates against reserved combinations and rejects duplicates (`VALIDATION_ERROR`). Response adds `id`.

`SiteRule`: `{id, pattern, rules, enabled, createdAt, updatedAt}`. `pattern` is exact hostname or `*.` + hostname (lowercase, no scheme/path/port; ≤253 chars). `rules` may contain `{allowPlaybackControl, defaultSpeed?, allowHovie, allowAiNotes, allowLiveTranslate, showOverlay}`; only keys present are overridden. `GET /users/me/site-rules?pattern=...` is not needed; the client resolves locally from the list.

Storage caps: 20 site rules and 24 keybindings per user; exceeding → `409 CONFLICT` with `details.max`.

### 4.3 Videos (`vidmark-videos`)

| Method & path | Request | Response |
|---|---|---|
| `POST /videos/resolve` | `{url}` (≤2048 chars) | `200 Video` (creates or updates `last_seen_at`; idempotent by normalized URL hash) |
| `GET /videos/{id}` | — | `200 Video` |

`Video`: `{id, canonicalUrl, provider, providerVideoId, title, durationSeconds, thumbnailUrl, firstSeenAt, lastSeenAt}`. `title`, `durationSeconds` and `thumbnailUrl` may be null (no external metadata fetch is required for resolve; resolve only normalizes and stores minimal metadata, see `06`/`07`). The server never proxies media bytes or stores cookies/auth headers; sensitive query params are stripped before hashing/storage and never echoed back. `provider` ∈ `YOUTUBE|VIMEO|UDEMY|SKILLSHARE|COURSERA|OTHER`. Invalid URL → `400 INVALID_URL`.

## 5. Materials and note index (`vidmark-materials`)

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `POST /materials` | Bearer | `MaterialCreate` | `201 Material` |
| `GET /materials` | Bearer | Query `sourceType?`, `videoId?`, `tag?`, `q?` (title ILIKE, escaped `%`/`_`), `limit`, `offset` | `200 Page<MaterialSummary>` ordered `createdAt DESC, id DESC` |
| `GET /materials/{id}` | Bearer, owner | — | `200 Material` |
| `PATCH /materials/{id}` | Bearer, owner | `MaterialPatch` | `200 Material` |
| `DELETE /materials/{id}` | Bearer, owner | — | `204` (immediate hard delete; no undo server-side) |
| `POST /materials/{id}/export` | Bearer, owner | `{}` | `201 MaterialExportDescriptor` |
| `GET /materials/exports/{exportId}/download?token=...` | One-time token | — | `200` artifact bytes with `Content-Disposition: attachment` |

`MaterialCreate`:
```json
{
  "title": "Cell membrane overview",
  "contentMarkdown": "# ...",
  "contentFormat": "MARKDOWN",
  "sourceType": "IMPORT",
  "sourceSessionId": "0193...",
  "videoId": "0193...",
  "videoUrl": "https://...",
  "tags": ["biology", "exam"],
  "language": "en"
}
```
Required: `title` (1–500 chars after trim), `contentMarkdown` (1 byte–1 MiB UTF-8). Optional: `contentFormat` default `MARKDOWN` ∈ `MARKDOWN|PLAIN` (`PLAIN` is stored and returned verbatim, never rendered as Markdown); `sourceType` default `MANUAL`, accepted values `MANUAL|IMPORT` (`HOVIE` is server-assigned only by the Hovie save endpoints; sending `HOVIE` here → `400 VALIDATION_ERROR`); `sourceSessionId` (UUID; if provided must be an `ai_sessions` id owned by the user, otherwise `404 NOT_FOUND` with `details.resource:"sourceSession"`); `videoId` (must be owned if provided, otherwise `404` with `details.resource:"video"`); `videoUrl` (valid `http(s)` URL ≤2048, stored as supplied, never fetched); `tags` (≤20 strings, each 1–40 chars after lowercase trim, deduplicated; over cap → `400 VALIDATION_ERROR`); `language` (BCP-47 ≤16). Server computes `sizeBytes` as the UTF-8 byte length and enforces 1–1,048,576 bytes. Account storage cap is enforced through `UsageService` as an operational allowance; overflow returns `429 USAGE_OPERATIONAL_LIMIT_REACHED` with `{feature:"MATERIALS", metric:"STORAGE_BYTES", window:"CURRENT", resetsAt:null}` and stores nothing. Request body cap is 20 MiB.

`Material`: `{id, title, contentMarkdown, contentFormat, sourceType, sourceSessionId, videoId, videoUrl, tags, language, sizeBytes, createdAt, updatedAt}`. `sourceType` ∈ `MANUAL|IMPORT|HOVIE`. `MaterialSummary`: `{id, title, sourceType, videoId, tags, sizeBytes, createdAt, updatedAt}` (never includes content). `MaterialPatch`: at least one mutable field among `title`, `contentMarkdown`, `contentFormat`, `tags`, `language`, `videoUrl`; `sourceType` and `sourceSessionId` are immutable. A `contentMarkdown` replacement recomputes `sizeBytes` and re-enforces the account storage cap; `language` and `videoUrl` may be cleared with `null`; `tags` may be replaced with `[]`. Empty patch or unknown fields → `400 VALIDATION_ERROR`.

`MaterialExportDescriptor`: `{exportId, downloadUrl, token, expiresAt}`. `downloadUrl` is `/api/v1/materials/exports/{exportId}/download?token={token}`; the single-use token is valid for 10 minutes and expires at `expiresAt`. The artifact is Markdown (`text/markdown; charset=utf-8`, filename derived from the safe title plus `.md`) generated synchronously and stored until expiry. Expired, reused or unknown token/export → `404 NOT_FOUND`. Export is not an account export and is not listed.

`NoteIndexUpsert`: `{title (1–500), headings: [{level:1..6, text:1..200}] (≤200), tags (≤20, same tag rules), videoUrl? (≤2048)}`. No note body content is accepted here. `GET /note-index` accepts `q?` (title ILIKE), `tag?`, `limit`, `offset` and returns `200 Page<NoteIndexEntry>` ordered `updatedAt DESC, id DESC`. `PUT /note-index/{vaultNoteUid}` upserts by `(user_id, vaultNoteUid)` where `vaultNoteUid` is 1–128 URL-safe chars; it is idempotent and returns `200 NoteIndexEntry`. `DELETE /note-index/{vaultNoteUid}` is idempotent and returns `204` (absent still 204); it never touches vault files. Note-index rows store metadata only and have no count cap beyond request validation.

`NoteIndexEntry`: `{id, vaultNoteUid, materialId, title, headings, tags, videoUrl, createdAt, updatedAt}`. `materialId` is nullable and server-managed; the API never accepts `materialId` in an upsert. Deleting a material hard-deletes it, clears `note_index_entries.material_id` for any linked rows, and writes metadata-only audit `MATERIAL_DELETED` with `{resourceType:"LEARNING_MATERIAL", resourceId}` (never content). Account deletion removes all materials and note-index rows.

## 6. AI Notes, Live Translate, Hovie

### 6.1 AI Notes (`/ai/...`)

| Method & path | Auth/scope | Request | Response |
|---|---|---|---|
| `POST /ai/notes/sessions` | Bearer + `notes:ai` + stored `ai_notes_consent=true` + body `consent:true` | `AiNotesStart` | `201 AiNotesSession` |
| `GET /ai/notes/sessions/{id}/events` | Bearer, owner | — | `200 text/event-stream` (`notes.*` events; §7.2) |
| `POST /ai/notes/sessions/{id}/stop` | Bearer, owner | `{}` | `200 AiSessionSummary` (idempotent; unknown/foreign → 404) |
| `GET /ai/notes/sessions` | Bearer | Query `limit`, `offset` | `200 Page<AiSessionSummary>` (metadata only, ordered `createdAt DESC, id DESC`) |
| `GET /ai/notes/sessions/{id}` | Bearer, owner | — | `200 AiSessionSummary` |
| `GET /ai/config` | Any valid Bearer | — | `200 AiConfig` |

`AiNotesStart`:
```json
{
  "videoId": "0193...",
  "noteUid": "vault-note-0193",
  "sourceLanguage": "auto",
  "outputLanguage": "en",
  "capture": { "audio": true, "frames": true },
  "consent": true
}
```
- Exactly one of `videoId` or `url` is required (≤2048, valid `http(s)`); both or neither → `400 VALIDATION_ERROR` with `details.fields`. `videoId` must be owned, otherwise `404 NOT_FOUND` with `details.resource:"video"`; `url` is normalized/stored via the videos service. Invalid URL → `400 INVALID_URL`.
- `noteUid` 1–128 URL-safe chars; identifies the local vault note for client-side insert; it is not a server storage key and is not validated against a vault (none exists server-side).
- `capture.audio` must be exactly `true`; `capture.frames` is optional boolean default `false` (frames are captured only when true; client policy ≤1 fps, ≤1280 px wide, ≤300 KiB/frame).
- `sourceLanguage` is `"auto"` or one of the 24 confirmed languages (`ar, zh, cs, nl, en, fi, fr, de, el, hi, hu, id, it, ja, ko, ms, pl, pt, ro, ru, sk, es, sv, tr`); `outputLanguage` is one of those 24 (never `"auto"`). Unsupported → `400 VALIDATION_ERROR`.
- `consent:true` is required and stored `privacy_preferences.ai_notes_consent=true` must hold; missing either → `403 CONSENT_REQUIRED` with `details.purpose:"aiNotesConsent"`. Consent is session-scoped; revoking it later blocks new sessions, while an existing session follows stop/expiry rules.
- `Idempotency-Key` header optional: repeating within 10 min with the same key and body replays the original response without a second reservation or edge token; same key with a different body → `409 CONFLICT`.
- Feature disabled → `503 FEATURE_UNAVAILABLE` with `details.feature:"AI_NOTES"`. Operational allowance exhaustion → `429 USAGE_OPERATIONAL_LIMIT_REACHED` with `{feature:"AI_NOTES", metric, window, resetsAt}`. Rate → `429 RATE_LIMITED`.

`AiNotesSession`:
```json
{
  "id": "0193...",
  "feature": "AI_NOTES",
  "status": "PENDING",
  "retentionMode": "EPHEMERAL",
  "sourceLanguage": "auto",
  "outputLanguage": "en",
  "edge": { "wsUrl": "wss://<edge>/edge/v1/notes/0193.../stream", "token": "eyJ...", "expiresAt": "2026-12-18T14:06:00.000Z" },
  "eventsUrl": "/api/v1/ai/notes/sessions/0193.../events",
  "createdAt": "2026-12-18T14:00:00.000Z",
  "endedAt": null
}
```
`AiSessionSummary` omits the edge token (never reissued; a new session is needed if the token expired before connection): `{id, feature:"AI_NOTES", status, retentionMode, sourceLanguage, outputLanguage, videoId, createdAt, startedAt, endedAt, mediaMsProcessed, errorCode?}`. `status` ∈ `PENDING|ACTIVE|STOPPING|COMPLETED|STOPPED|EXPIRED|FAILED`. No transcripts, audio, frames, prompts, or generated text are returned by any AI Notes endpoint.

`AiConfig`: `{features:{notes:{enabled, outputLanguages:[...], sourceLanguages:["auto", ...]}, translate:{enabled}, hovie:{enabled, visionEnabled}}, retention:{mode:"EPHEMERAL", policyVersion:"1"}, limits:{shownInUsage:true}}`. `notes.outputLanguages` lists the 24 confirmed languages; `notes.sourceLanguages` lists `"auto"` plus the 24. Only supported/configured values are listed; provider names, models and credentials are never exposed. A disabled route reports `features.<name>.enabled=false` and its start endpoint returns `503 FEATURE_UNAVAILABLE`.

### 6.2 Live Translate (`/translate/...`)

| Method & path | Auth/scope | Request | Response |
|---|---|---|---|
| `POST /translate/sessions` | Bearer + `translate:live` + stored `translate_consent=true` + body `consent:true` | `TranslateStart` | `201 TranslateSession` |
| `GET /translate/sessions/{id}/events` | Bearer, owner | — | `200 text/event-stream` (`translation.*` events; §7.3) |
| `POST /translate/sessions/{id}/stop` | Bearer, owner | `{}` | `200 TranslateSessionSummary` (idempotent) |
| `GET /translate/sessions` | Bearer | Query `limit`, `offset` | `200 Page<TranslateSessionSummary>` ordered `createdAt DESC, id DESC` |
| `GET /translate/sessions/{id}` | Bearer, owner | — | `200 TranslateSessionSummary` |
| `GET /translate/config` | Any valid Bearer | — | `200 TranslateConfig` |

`TranslateStart`:
```json
{
  "videoId": "optional-uuid-owned-by-user",
  "sourceLang": "auto",
  "targetLang": "es",
  "voiceProfile": "NEUTRAL",
  "voiceSpeed": 1.0,
  "consent": true
}
```
`sourceLang` is `"auto"` or one of the 11 confirmed languages (`en, es, pt, fr, de, ru, ar, hi, zh, ja, ko`); `targetLang` is required and one of those 11; `sourceLang == targetLang` when not `auto` → `400 VALIDATION_ERROR`. `voiceProfile` ∈ `DEFAULT|NEUTRAL|MALE|FEMALE`, default `DEFAULT`; `voiceSpeed` 0.5–2.0, default 1.0. `videoId` is optional and must be owned, otherwise `404 NOT_FOUND` with `details.resource:"video"`. `consent:true` and stored `translate_consent=true` are required, else `403 CONSENT_REQUIRED` with `details.purpose:"translateConsent"`. Operational limit/rate/feature errors use the AI Notes shapes with `feature:"LIVE_TRANSLATE"`. `Idempotency-Key` is optional with the same 10-minute replay/conflict rule as AI Notes.

`TranslateSession`:
```json
{
  "id": "0193...",
  "feature": "LIVE_TRANSLATE",
  "status": "PENDING",
  "retentionMode": "EPHEMERAL",
  "sourceLang": "auto",
  "targetLang": "es",
  "voiceProfile": "NEUTRAL",
  "voiceSpeed": 1.0,
  "edge": { "wsUrl": "wss://<edge>/edge/v1/translate/0193.../stream", "token": "eyJ...", "expiresAt": "2026-12-18T14:05:00.000Z" },
  "eventsUrl": "/api/v1/translate/sessions/0193.../events",
  "createdAt": "2026-12-18T14:00:00.000Z",
  "endedAt": null
}
```
`TranslateSessionSummary` omits `edge` and returns `{id, feature:"LIVE_TRANSLATE", status, sourceLang, targetLang, voiceProfile, voiceSpeed, videoId, createdAt, startedAt, endedAt, mediaMsProcessed, errorCode?}`. No transcript, translated text or audio is stored or returned by history endpoints.

`TranslateConfig`: `{targetLanguages:[{code,label,rtl}], sourceLanguages:["auto", ...], voices:[{profile,label}], voiceSpeedRange:{min:0.5,max:2.0}, limits:{maxConcurrentSessionsPerUser:1}}`. Only the 11 confirmed languages are listed for source (plus `auto`) and target; the server validates against its configured list. Config never contains provider names or keys.

### 6.3 Hovie (`/hovie/...`)

| Method & path | Auth/scope | Request | Response |
|---|---|---|---|
| `GET /hovie/config` | Any valid Bearer | — | `200 HovieConfig` |
| `POST /hovie/conversations` | Bearer + `hovie:chat` | `{title? (1–200), videoId?, materialId?, syncEnabled? (default false)}` | `201 HovieConversation` |
| `GET /hovie/conversations` | Bearer + `hovie:chat` | Query `limit`, `offset` | `200 Page<HovieConversationSummary>` ordered `updatedAt DESC, id DESC` |
| `GET /hovie/conversations/{id}` | Bearer, owner | Query `messageLimit` (default 50, max 100), `messageOffset` (default 0) | `200 HovieConversationDetail` (embedded paginated `messages` only when `syncEnabled=true`) |
| `PATCH /hovie/conversations/{id}` | Bearer, owner | `{title?, syncEnabled?, expectedVersion?}` | `200 HovieConversation` |
| `DELETE /hovie/conversations/{id}` | Bearer, owner | — | `204` (hard-deletes messages, attachment rows and objects) |
| `POST /hovie/conversations/{id}/attachments` | Bearer + `hovie:chat` | `multipart/form-data`: single `file` part | `201 HovieAttachment` |
| `POST /hovie/conversations/{id}/messages` | Bearer + `hovie:chat` + stored `hovie_consent=true` + body `consent:true` | `HovieMessageRequest` | `200 text/event-stream` (`message.*` events; §7.4) |
| `POST /hovie/messages/{messageId}/save-material` | Bearer, owner | `{title? (1–500), tags? (≤20)}` optional body | `201 Material` (`sourceType:"HOVIE"`) |
| `POST /hovie/ephemeral-replies/save-material` | Bearer, owner | `EphemeralSaveRequest` | `201 Material` (`sourceType:"HOVIE"`) |

`HovieConfig`: `{enabled, visionEnabled, syncAvailable:true, maxContextMarkdownChars:32000, maxContextTranscriptChars:8000, maxImagesPerTurn:4, maxImageBytes:5242880, allowedImageTypes:["image/jpeg","image/png","image/webp"], defaultRetention:"EPHEMERAL"}`. No provider, model or credential details. When `visionEnabled=false`, attachment uploads return `503 FEATURE_UNAVAILABLE` with `details.feature:"HOVIE_VISION"` and message requests must have `attachmentIds` empty (otherwise the same 503); text chat still works.

`HovieConversation`: `{id, title, videoId, materialId, syncEnabled, version, createdAt, updatedAt}`. `title` defaults to `"New conversation"`; renaming accepts 1–200 chars. `syncEnabled` starts `false`. Enabling sync (`false → true`) requires stored `hovie_chat_sync_consent=true`, else `403 CONSENT_REQUIRED` with `details.purpose:"hovieChatSyncConsent"`, and increments `version`. Disabling sync (`true → false`) hard-deletes all stored messages for that conversation in the same transaction, sets `last_message_at=NULL`, keeps the conversation, material link and attachments, increments `version`, and writes metadata-only audit `HOVIE_SYNC_DISABLED_HISTORY_PURGED` with conversation id and deleted count. There is no read-only retained-history mode. Setting syncEnabled to its current value is a no-op. Any accepted change increments `version` and `updatedAt`; `expectedVersion` mismatch → `409 VERSION_CONFLICT`. `videoId` and `materialId` must be owned by the user if present, else `404 NOT_FOUND` with `details.resource:"video"`/`"material"`.

`HovieConversationSummary`: `{id, title, videoId, materialId, syncEnabled, version, lastMessageAt, createdAt, updatedAt}`. `HovieConversationDetail` adds `messages` only when `syncEnabled=true`: a `Page<HovieMessage>` ordered `createdAt ASC, id ASC` using `messageLimit`/`messageOffset`. Summaries and responses never include messages while sync is off.

`HovieMessageRequest`:
```json
{
  "message": "Explain the role of ATP synthase in this section.",
  "attachmentIds": ["0193..."],
  "context": {
    "videoId": "0193...",
    "materialId": "optional",
    "noteMarkdown": "# optionally the current note",
    "transcript": "[00:12] optional visible transcript",
    "currentTimeMs": 123400
  },
  "consent": true
}
```
- `message` is required unless `attachmentIds` is non-empty; when present it is 1–8,000 chars trimmed. `attachmentIds` has at most 4 entries; each must belong to the conversation, be unexpired, unused and not deleted; each attachment is consumed atomically (`used_at`) when the turn is accepted, so it can be referenced by at most one turn. Unknown/foreign attachment → `404 NOT_FOUND` with `details.resource:"attachment"`; known expired/used/deleted attachment → `409 CONFLICT` with `details.reason` ∈ `ATTACHMENT_EXPIRED|ATTACHMENT_USED|ATTACHMENT_DELETED`. More than 4 attachments or a fifth simultaneously available attachment in a conversation → `409 CONFLICT` with `details.max:4`. With `visionEnabled=false`, any `attachmentIds` → `503 FEATURE_UNAVAILABLE` with `details.feature:"HOVIE_VISION"`.
- `context` is optional. `noteMarkdown` max 32,000 chars and `transcript` max 8,000 chars; exceeding either → `400 VALIDATION_ERROR` with `details.fields`. `context.videoId`/`materialId`, if present, must be owned by the caller, else `404 NOT_FOUND` with `details.resource:"video"`/`"material"`. Context is used only for this turn, forwarded to the edge over the signed internal call, and never persisted server-side. The client must show a context preview so the user knows what is sent; the server enforces length limits only.
- `consent:true` and stored `hovie_consent=true` are required, else `403 CONSENT_REQUIRED` with `details.purpose:"hovieConsent"`. If the conversation has `syncEnabled=true`, stored `hovie_chat_sync_consent=true` is additionally required; if that consent was revoked after enabling, stream start fails with `403 CONSENT_REQUIRED` (`details.purpose:"hovieChatSyncConsent"`) and writes no new messages; the client offers to disable sync/delete history.
- No `Idempotency-Key`: clients must not auto-retry the Hovie message POST because a retry could duplicate a message. Each accepted call gets a fresh server-generated `turnId` in `message.started`. Pre-stream failures use the normal JSON error envelope.

`HovieAttachment` (returned by upload): `{id, conversationId, contentType, sizeBytes, width, height, expiresAt, createdAt}`; `sha256` and `storageKey` are server-side only and never returned. Upload rules: owner conversation; exactly one `file` part; MIME must be `image/jpeg|image/png|image/webp` verified by magic bytes (client-declared type ignored; unsupported → `415 UNSUPPORTED_MEDIA_TYPE`); file size 1 byte–5,242,880 bytes, over → `413 PAYLOAD_TOO_LARGE`; at most 4 unexpired, unused, undeleted attachments per conversation, over → `409 CONFLICT` with `details.max:4`; uploads are rate-limited (`429 RATE_LIMITED`). Storage is the object store via `integrations.objectStorage`, TTL ≤24 h, no image bytes in PostgreSQL (metadata row only). Unused attachments expire and are removed by hourly `AttachmentCleanupJob` (object first, then mark deleted / purge row later).

`HovieMessage` (persisted only when sync is on; returned in conversation GET): `{id, conversationId, role:"USER"|"ASSISTANT", contentMarkdown, citations:[Citation], createdAt}`. A user message is persisted before streaming when sync is on. An assistant message is persisted only when the stream ends normally with `finishReason` `STOP` or `LENGTH` and a non-empty final text; on error, cancel or disconnect no partial assistant message is persisted (the UI may show partial text in memory only). `Citation`: `{index (1-based), title?, url, snippet?, sourceType:"WEB"|"MATERIAL"|"NOTE_CONTEXT"}`; only provider-reported citations or context references are emitted, never fabricated.

`EphemeralSaveRequest`: `{contentMarkdown (1 byte–1 MiB), title?, tags? (≤20), language?}`. This is the explicit save used when sync is off: it stores one `learning_materials` row and is not a transcript. For a persisted assistant message with sync on, `POST /hovie/messages/{messageId}/save-material` reads the stored message and accepts optional `{title?, tags?}`; a user-role message or non-assistant target → `400 VALIDATION_ERROR`, unknown/foreign message → `404 NOT_FOUND` with `details.resource:"message"`. Both route paths create `sourceType:"HOVIE"` and `sourceSessionId:null`; default title is the first non-empty line trimmed to 80 code points, falling back to `"Hovie reply"`. `Material` has no citation field; citations are not copied into saved materials.

### 6.4 Save-as-material and AI outputs
- AI Notes: the extension/dashboard calls `POST /materials` with `sourceType:"IMPORT"` (or `"MANUAL"` for a manually authored save) when the user explicitly saves; no server-side AI content exists to save otherwise.
- Live Translate: no save endpoint; translated audio/text is ephemeral playback only.
- Hovie: §6.3. All saved materials count toward the operational storage allowance.

## 7. Streaming protocols

### 7.1 SSE — common
- Endpoints: `GET /ai/notes/sessions/{id}/events`, `GET /translate/sessions/{id}/events`, `POST /hovie/conversations/{id}/messages`.
- Content type `text/event-stream; charset=utf-8`, `Cache-Control: no-cache`, `X-Accel-Buffering: no`. Clients use `fetch()` + `ReadableStream` (not `EventSource`) so `Authorization` headers are sent. No access token in query strings.
- Frame format: `id: <monotonic event id>\nevent: <name>\ndata: <one-line JSON>\n\n`. Every `data` payload includes `v:1`. Heartbeat comments `: ping\n\n` at most every 15 s while open.
- Server closes after a final named event. Reconnect with `Last-Event-ID` is supported only for AI Notes and Live Translate events, and only within the retained event window (10 min after end, Redis stream max ~2000); replay is idempotent by event ID. Hovie message POST is not reconnectable or auto-retried by clients. Clients may instead re-fetch `GET` session status for AI/translate.
- HTTP errors before streaming starts use the standard JSON error envelope. Errors after streaming starts use a terminal `event: error` with `{v:1, error:{code, message, details?, requestId}}`.
- Event payloads never include credentials or raw provider errors.

### 7.2 AI Notes events (`GET /ai/notes/sessions/{id}/events`)
| Event | Data (`v:1`) | Notes |
|---|---|---|
| `session.status` | `{v:1, sessionId, status, mediaMsProcessed?}` | Initial and transitions; covers `STOPPED`, `EXPIRED`, `FAILED` terminal states driven by stop/timeout. |
| `notes.block` | `{v:1, sessionId, blockId, kind:"HEADING"|"PARAGRAPH"|"LIST"|"CALLOUT"|"TIMESTAMP_LINK", markdown, timestampMs?}` | Streamed/appended generated block. The client inserts via editor policy; no server copy is retained. |
| `notes.timestamp` | `{v:1, sessionId, blockId, timestampMs, label}` | Optional suggested playhead link. |
| `notes.warning` | `{v:1, sessionId, code, message}` | Non-fatal warning (e.g. `FRAMES_STOPPED`). |
| `session.completed` | `{v:1, sessionId, status:"COMPLETED", endedAt, mediaMsProcessed}` | Terminal for normal completion only. |
| `error` | `{v:1, error:{code, message, details?, requestId}}` | Terminal failure; `code` follows §2 or edge-mapped `FEATURE_UNAVAILABLE`. |

A user-requested stop produces a final `session.status` (e.g. `STOPPED`) and normal close; failures or expiry produce a terminal `error`. Audio/frames flow browser→edge directly and are never returned or stored by Java. No `notes.text` event exists in v1; additions bump `v`.

### 7.3 Live Translate events (`GET /translate/sessions/{id}/events`)
| Event | Data (`v:1`) | Notes |
|---|---|---|
| `translation.status` | `{v:1, sessionId, status}` | Status changes; covers `STOPPED`, `EXPIRED`, `FAILED` terminal states. |
| `usage.tick` | `{v:1, sessionId, mediaMsProcessed}` | Periodic operational accounting; no text or audio. |
| `session.completed` | `{v:1, sessionId, status:"COMPLETED", endedAt, mediaMsProcessed}` | Terminal for normal completion only. |
| `error` | `{v:1, error:{code, message, details?, requestId}}` | Terminal failure. |

Translated media travels browser↔edge on the edge WebSocket, not on this SSE. The Java SSE carries only lifecycle and usage. Optional text captions are a client-side feature derived from the edge WS stream when enabled and are never sent to Java or stored. A user-requested stop produces a final `translation.status` and normal close; failures or expiry produce a terminal `error`.

### 7.4 Hovie chat SSE (`POST /hovie/conversations/{id}/messages`)
| Event | Data (`v:1`) | Notes |
|---|---|---|
| `message.started` | `{v:1, conversationId, turnId, userMessageId, ephemeral}` | `userMessageId` is the persisted user-message id when sync is on, otherwise `null`; `ephemeral` is `true` when sync is off. |
| `message.delta` | `{v:1, conversationId, turnId, index, delta}` | Ordered text delta; `index` is a zero-based sequence. |
| `message.citation` | `{v:1, conversationId, turnId, citations:[Citation]}` | Citations may be replaced/updated; the client renders only server-reported citations. |
| `message.completed` | `{v:1, conversationId, turnId, userMessageId, assistantMessageId, ephemeral, contentMarkdown, finishReason}` | Terminal. `assistantMessageId` is the persisted assistant id only when sync is on, `finishReason` ∈ `STOP|LENGTH` and final text is non-empty; otherwise `null`. `finishReason` ∈ `STOP|LENGTH|CONTENT_FILTER`. |
| `error` | `{v:1, error:{code, message, details?, requestId}}` | Terminal. No partial assistant message is persisted in any mode. |

When `syncEnabled=false`, the stream never writes `hovie_messages` rows; the UI holds the conversation in its bounded local cache (≤20 MiB LRU) for the current device only. When `syncEnabled=true`, the user message is stored before the stream starts and the assistant message is stored atomically only at `message.completed` under the persistence rule above. The server ignores client-sent history; context for a turn comes from `context` plus recently stored synced turns bounded by the server cap (default 20 turns / 32,000 chars, oldest dropped first), surfaces in config, and never causes extra SSE events.

### 7.5 Edge WebSocket protocol (browser ↔ Python edge; not Java API)
- The edge URL and short-lived edge token come from the session start response (`edge.wsUrl`, `edge.token`, `edge.expiresAt`). The browser cannot set arbitrary WebSocket headers, so the first text frame after open is `{v:1, type:"auth", token}`; the server closes if authentication does not complete within 5 s. The token never appears in the URL, query or logs. The edge validates signature, `aud`, `exp`, session/scope and checks the Redis session exists and is bound to the user.
- AI Notes: upstream binary audio frames; optional image frames are preceded by a JSON descriptor `{type:"frame", seq, mediaTimeMs, mime, byteLength}` then binary bytes; control JSON is `{type:"stop"|"ping"}`. Downstream control frames include `{type:"ack"}` and `{type:"error", code, message}`; the edge emits lifecycle events to Redis, and Java relays SSE.
- Live Translate: upstream binary audio frames are preceded by a JSON descriptor `{type:"audio", seq, mediaStartMs, mediaEndMs, mime, byteLength}`; downstream translated audio is a JSON descriptor `{type:"audio.chunk", seq, mediaStartMs, mediaEndMs, codec, sampleRate, channels, byteLength}` followed by binary payload. Optional caption deltas `{type:"caption.delta", ...}` are client-optional and never persisted or forwarded to Java except usage/lifecycle. Bounded queues drop oldest audio on overflow with `{type:"warning", code:"BACKPRESSURE"}`.
- Frame caps: upstream audio ≤64 KiB, video frame ≤300 KiB, control JSON ≤16 KiB. Mismatch or oversized frame → close `4400`. Close codes: `1000` normal, `4400` protocol/frame error, `4401` auth failed/expired, `4403` forbidden/session ownership, `4404` session not found, `4408` auth timeout, `4413` message/frame too large, `4429` rate/backpressure limit, `4500` edge internal error, `4503` dependency/feature unavailable. Where applicable, an `error` control frame precedes close. The server never closes with secrets in the reason.
- Full pipeline and provider interactions are in `06-ai-integration-design.md`.

## 8. Usage (`vidmark-usage`)

| Method & path | Request | Response |
|---|---|---|
| `GET /usage/summary` | Query `from?`, `to?` (ISO timestamps; default current UTC month start→now; range ≤366 days; else `VALIDATION_ERROR`) | `200 UsageSummary` |
| `GET /usage/records` | Query `feature?` ∈ `AI_NOTES|HOVIE|LIVE_TRANSLATE|MATERIALS`, `from?`, `to?`, `limit`, `offset` | `200 Page<UsageRecord>` ordered `createdAt DESC, id DESC` |

`UsageSummary`:
```json
{
  "from": "2026-12-01T00:00:00.000Z",
  "to": "2026-12-18T14:10:00.000Z",
  "generatedAt": "2026-12-18T14:10:00.100Z",
  "limitsEnabled": true,
  "features": {
    "AI_NOTES": { "requests": 4, "mediaMs": 1800000, "images": 12, "inputTokens": 4200, "outputTokens": 1800, "audioBytes": 57600000 },
    "LIVE_TRANSLATE": { "requests": 1, "mediaMs": 600000, "audioBytes": 19200000 },
    "HOVIE": { "requests": 12, "inputTokens": 8000, "outputTokens": 2600, "images": 2 },
    "MATERIALS": { "storageBytes": 12582912 }
  },
  "allowances": [
    { "feature": "AI_NOTES", "metric": "MEDIA_MS", "window": "DAY", "limitQuantity": 3600000, "usedQuantity": 1200000, "remainingQuantity": 2400000, "resetsAt": "2026-12-19T00:00:00.000Z" },
    { "feature": "MATERIALS", "metric": "STORAGE_BYTES", "window": "CURRENT", "limitQuantity": 209715200, "usedQuantity": 12582912, "remainingQuantity": 197132288, "resetsAt": null }
  ]
}
```
- Only metrics relevant to the feature may be present; zero-value metrics may be omitted. `MATERIALS` reports the current storage gauge (`storageBytes`, from `STORAGE_BYTES` records/sum) and its `CURRENT` allowance. `allowances` is present only when `limitsEnabled=true` and limits are configured for the user/global/feature. Values are operational counts/allowance quantities, never money. No field names related to plans, credits or purchases exist.
- `UsageRecord`: `{id, feature, metric, quantity, periodStart, periodType:"DAY"|"MONTH", createdAt}`. No user id (caller is the user) and no per-event content. Metrics: `MEDIA_MS`, `REQUESTS`, `AUDIO_BYTES`, `INPUT_TOKENS`, `OUTPUT_TOKENS`, `IMAGES`, `STORAGE_BYTES`.
- `USAGE_OPERATIONAL_LIMIT_REACHED` details for windowed limits: `{feature, metric, window, limitQuantity, resetsAt}`; for material storage overflow it is `{feature:"MATERIALS", metric:"STORAGE_BYTES", window:"CURRENT", resetsAt:null}` (the configured cap is described in `04`/`08`). No money fields.

## 9. Privacy, export, deletion, audit (`vidmark-privacy`)

| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /privacy/preferences` | Bearer | — | `200 PrivacyPreferences` |
| `PATCH /privacy/preferences` | Bearer | Mutable boolean fields + optional `expectedVersion` | `200 PrivacyPreferences` |
| `POST /privacy/exports` | Bearer | `{}` | `202 PrivacyRequest` (EXPORT, PENDING; active export already exists → `409 CONFLICT`) |
| `GET /privacy/exports` | Bearer | `limit`, `offset` | `200 Page<PrivacyRequest>` ordered `requestedAt DESC, id DESC` |
| `GET /privacy/exports/{id}` | Bearer, owner | — | `200 PrivacyRequest` |
| `POST /privacy/exports/{id}/download-token` | Bearer, owner | `{}` | `200 {token, downloadUrl, expiresAt}` only when COMPLETED and unexpired; else `409 EXPORT_NOT_READY` / `409 EXPORT_EXPIRED` |
| `GET /privacy/exports/{id}/download?token=...` | One-time token | — | `200` ZIP stream |
| `POST /privacy/exports/{id}/cancel` | Bearer, owner | `{}` | `200 PrivacyRequest` (CANCELLED) if PENDING/PROCESSING; else `409 REQUEST_NOT_CANCELLABLE` |
| `POST /privacy/deletions` | Bearer (WEB) + `X-Reauth-Token` | `{confirmation:"DELETE"}` | `202 DeletionAccepted` |
| `GET /privacy/deletions/{id}` | Bearer owner OR `X-Deletion-Ticket` | — | `200 PrivacyRequest` |
| `GET /privacy/audit-events` | Bearer | `limit`, `offset` | `200 Page<AuditEvent>` ordered `createdAt DESC, id DESC` |

`PrivacyPreferences`: `{userId, aiNotesConsent, hovieConsent, translateConsent, hovieChatSyncConsent, analyticsConsent, aiInputRetention:false, version, updatedAt}`. `PATCH /privacy/preferences` accepts only the five mutable booleans (`aiNotesConsent`, `hovieConsent`, `translateConsent`, `hovieChatSyncConsent`, `analyticsConsent`) plus optional `expectedVersion`; at least one mutable field is required. `aiInputRetention` is read-only `false`: sending `true` → `400 VALIDATION_ERROR`; sending `false` is a no-op accepted only alongside another valid change. Unknown fields rejected; `expectedVersion` mismatch → `409 VERSION_CONFLICT`. Consent changes are audited as `CONSENT_CHANGED` metadata only. Consent purposes are camelCase: `aiNotesConsent`, `hovieConsent`, `translateConsent`, `hovieChatSyncConsent`. Revoking `hovieChatSyncConsent` does not retroactively delete existing synced messages; it blocks enabling sync and blocks new synced turns until re-enabled. Revoking `hovieConsent` blocks new Hovie streams; existing streams may finish or be stopped explicitly.

`PrivacyRequest`: `{id, type:"EXPORT"|"DELETION", status:"PENDING"|"PROCESSING"|"COMPLETED"|"FAILED"|"CANCELLED"|"EXPIRED", requestedAt, startedAt, completedAt, expiresAt, downloadAvailable, failureCode?}`. `EXPIRED` is a computed effective status for `COMPLETED` exports whose `expiresAt` has passed; the database status remains `COMPLETED` while the elapsed `expires_at` drives the computed value. `failureCode` is a stable code (e.g. `DEPENDENCY_UNAVAILABLE`, `EXPORT_GENERATION_FAILED`), never a raw exception. No content or storage keys are returned.

Export endpoints:
- One active export per user; a second `POST /privacy/exports` while `PENDING`/`PROCESSING` exists returns `409 CONFLICT`.
- `POST /privacy/exports/{id}/download-token` returns `200 {token, downloadUrl, expiresAt}` only when `COMPLETED` and unexpired, with `downloadUrl` `/api/v1/privacy/exports/{id}/download?token={token}`; token is one-time and valid ≤60 s. Not completed → `409 EXPORT_NOT_READY`; completed but past `expiresAt` → `409 EXPORT_EXPIRED`. `GET /privacy/exports/{id}` reports the computed `EXPIRED` status and `downloadAvailable=false` once expired.
- `GET /privacy/exports/{id}/download?token=...` requires no bearer; it returns `200 application/zip` with `Content-Disposition: attachment; filename="vidmark-export-<id>.zip"` and `Cache-Control: no-store`. Invalid, foreign, reused or expired token → `403 FORBIDDEN` with no detail about token state. Artifact expires 24 h after completion and is deleted by cleanup.
- `POST /privacy/exports/{id}/cancel` cancels only `PENDING`/`PROCESSING`; returns `200 PrivacyRequest` in `CANCELLED`, stops the job, deletes any partial artifact, and invalidates download tokens. Terminal exports return `409 REQUEST_NOT_CANCELLABLE`.

`DeletionAccepted`: `{request: PrivacyRequest, deletionTicket, ticketExpiresAt}`. `POST /privacy/deletions` requires a WEB bearer and a valid fresh `X-Reauth-Token`, with body exactly `{"confirmation":"DELETE"}` (`additionalProperties:false`); missing/wrong confirmation → `400 VALIDATION_ERROR`. Extension → `403 WEB_CLIENT_REQUIRED`. Missing/invalid/expired/used reauth token → `403 REAUTH_REQUIRED`. The server validates the reauth token, consumes it atomically only when accepting a request, synchronously calls `AccountSuspensionPort.suspendForDeletion(userId)` (sets `auth_identities.status='DELETION_PENDING'`, revokes all refresh tokens), inserts a `privacy_requests` row `type=DELETION, status=PROCESSING`, and returns 202 with a 24-hour stateless HMAC deletion ticket bound to request and user. Retry while an active `PROCESSING` deletion exists: with fresh reauth, return 202 with the same request and a fresh ticket, without creating a second suspension. If a terminal deletion exists → `409 CONFLICT`. After commit, deletion steps run in order: hovie (10), ai (20), translate (30), materials (40; also note-index rows), videos (50), preferences (60), usage (70), users (80), identity (90), then privacy deletes its own preferences, cancels active exports, deletes export artifacts/rows/download tokens, deletes its audit rows and sensitive request fields, and marks the deletion request `COMPLETED` (metadata-only completion row retained 180 days). Transient step failures retry with backoff while `PROCESSING`; a terminal failure is `FAILED` and requires operator follow-up. Login and refresh remain blocked while `DELETION_PENDING`.

`GET /privacy/deletions/{id}` accepts either the owner bearer or `X-Deletion-Ticket` (no other auth required; the ticket is bound to id and user) and returns `200 PrivacyRequest`. It remains usable while the account is suspended, and after identity deletion for the ticket's 24-hour window. An invalid ticket without a valid bearer → `401 UNAUTHENTICATED`.

`AuditEvent`: `{id, actorType:"USER"|"SYSTEM"|"ADMIN", action, resourceType?, resourceId?, userAgentFamily?, details:{}, createdAt}`. `ip_hash` and `user_id` are never returned. `GET /privacy/audit-events` returns only the caller's rows within the last 365 days, ordered `createdAt DESC, id DESC`. `details` is metadata only per `04`/`07` and never contains content, emails, tokens, raw IPs or user-agent strings. Audit actions include `LOGIN_SUCCEEDED`, `LOGIN_FAILED`, `EMAIL_VERIFIED`, `PASSWORD_RESET`, `CONSENT_CHANGED`, `MATERIAL_DELETED`, `EXPORT_REQUESTED`, `EXPORT_DOWNLOADED`, `EXPORT_CANCELLED`, `DELETION_REQUESTED`, `DELETION_COMPLETED`, `HOVIE_SYNC_ENABLED`, `HOVIE_SYNC_DISABLED_HISTORY_PURGED`, and `ACCOUNT_SUSPENDED_FOR_DELETION`. Audit query is read-only and its failure never blocks the primary action.

Export contents (ZIP, generated server-side from the authenticated user's rows): `manifest.json` (format version, generatedAt, sections with counts), `account/profile.json` (user id, displayName, avatarUrl, timezone, created/updated; email and emailVerified from identity), `preferences.json`, `keybindings.json`, `site-rules.json`, `materials/*.md` + `materials/index.json`, `note-index.json`, `hovie/conversations.json` and `hovie/messages.json` (only synced messages that exist; none if sync is off), `sessions/ai-sessions.json` and `translation-sessions.json` (metadata only), `usage/records.json` and `usage-summary.json`, `privacy/preferences.json`, `audit-events.json`. No credentials, tokens, token hashes, OAuth subjects, password hashes, raw IPs, or deleted content are included. The export artifact is removed 24 h after completion or immediately when cancelled; account deletion removes export artifacts, export rows and download tokens.

## 10. HTTP status and method contract matrix

- Authentication: `401` unauthenticated/expired/invalid; `403` authenticated but missing scope/consent/web-client/reauth; `404` for resources not owned (except auth/registration flows, which stay generic and rate-limited).
- Create: `201` with created resource (material, conversation, upload, material export descriptor, AI/translate session start); privacy export/deletion returns `202` because work is asynchronous.
- Delete: `204` no body. Material delete and conversation delete return `404` for missing/foreign ids; site-rule delete, note-index delete and logout are idempotent (`204` even if absent).
- Stop/cancel: `200` with updated/current status. AI/translate session stop is idempotent and returns the current summary for owned sessions; export cancel on a terminal request returns `409 REQUEST_NOT_CANCELLABLE`.
- Lists: `200 Page<T>`; `offset >= 0`, `1 <= limit <= 100`; invalid → `400 VALIDATION_ERROR`.
- SSE start: `200 text/event-stream` or standard JSON error before first frame.

## 11. OpenAPI artifact coverage and known gaps

`supporting/openapi.yaml` (OpenAPI 3.1) mirrors every path and operation in this document. Request/response schemas are defined under `components.schemas` with `additionalProperties: false` for request bodies. Cross-field or server-state-dependent constraints (exactly one of `videoId`/`url`, attachment-use-once, one active export, version checks, sync-delete semantics) are expressed in descriptions and enforced at runtime/tests; OpenAPI provides shape and format validation only. SSE and WebSocket payloads are documented here and in `06` rather than as OpenAPI response schemas because OpenAPI cannot fully model dual SSE/WS framing; this is a deliberate contract boundary.

Generated runtime docs (if any) are development aids only and never override this file and `supporting/openapi.yaml`.

## 12. Referenced decisions
- `03-module-design.md` for module ownership of every route.
- `04-database-design.md` for data constraints behind validation and conflict codes.
- `06-ai-integration-design.md` for edge protocol and provider error mapping.
- `07-security-and-privacy-design.md` for auth, CSRF, reauth, retention and abuse controls.
- `08-cost-and-infrastructure-analysis.md` for operational allowance defaults and sizing assumptions.
