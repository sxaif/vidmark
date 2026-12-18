# 07 - Security and Privacy Design

Codename: **Vidmark**. Date: 2026-12-18. Status: proposed final design for independent implementation. This document refines the architecture in `02-system-architecture.md`, module controls in `03-module-design.md`, persistence in `04-database-design.md` and wire contracts in `05-api-contracts.md`.

## 1. Security objectives and scope

1. **Confidentiality of user content.** Notes, screenshots, transcripts, audio, prompts, translations and chat content are visible only to the user and the components that must process them for an explicitly started feature.
2. **User control over durable copies.** Local vault content stays on the user's device. Server persistence is limited to the explicit records listed in §5.
3. **Account integrity.** Only the account owner can access or delete their data; high-risk actions require fresh proof of possession.
4. **Least privilege in the browser.** The extension requests the narrowest Chromium permissions and injects UI only where the user enables it.
5. **Safe handling of untrusted media and page content.** Captured audio, video frames, notes, URLs, search results and model output are untrusted input at every boundary.
6. **Abuse resistance without commercial gating.** Operational limits and rate limits protect capacity; they never create a paid access state.
7. **No circumvention.** The product never bypasses DRM, platform access controls, paywalls or ad systems.

Out of scope: protecting a compromised user device or malicious browser extension with equivalent privileges; content the user deliberately publishes; third-party provider security beyond contractual/configuration controls.

## 2. Trust boundaries and data flow classes

| Boundary | Data crossing | Protections |
|---|---|---|
| Web page/DOM ↔ content script | Detected video element metadata, user shortcuts, overlay UI | Shadow-root isolated UI; no page script access to extension APIs; untrusted URL/title/DOM text rendered as text, never HTML |
| Content script ↔ extension service worker | Stream events, note blocks, vault commands | `chrome.runtime` messages validated against typed schemas; no access tokens in content-script globals |
| Extension ↔ Java API | Auth, metadata, saved materials, chat, export requests | TLS; Bearer JWT in extension worker; strict origin allowlist; no vault content except user-approved note snippets/materials |
| Extension ↔ AI edge | Ephemeral audio/frame stream and translated audio | WSS; short-lived scoped edge token sent as first text frame, never in URL; session binding |
| Dashboard ↔ Java API | Account, settings, materials, chats, privacy, usage | Same-origin SPA; HttpOnly refresh cookie; in-memory access token; CSRF double-submit |
| Java modules | API DTOs and service interfaces | ArchUnit prevents cross-module internals/repositories; shared kernel has no persistence |
| Java ↔ Python edge (internal) | Session control, Hovie chat context, accounting | HMAC-signed internal requests over private network; `/internal/v1/**` not publicly routed |
| Java/edge ↔ providers | Only the data required for the active feature | Provider configuration is operator-controlled; self-hosted adapters avoid third-party transfer |

### 2.1 Data classification

| Class | Examples | Allowed durable storage |
|---|---|---|
| Local-only content | Full note bodies, full Markdown vault, screenshot assets, vault directory handle | User's local vault (Markdown/assets) and browser IndexedDB for the directory handle; never uploaded wholesale |
| Ephemeral AI content | Captured audio, sampled frames, live transcript, prompts, generated note stream, translated text/audio | Memory and bounded Redis stream during the session only; expires after session end |
| User-saved content | Learning material text, note-index metadata, Hovie attachments, optional synced Hovie messages and saved Hovie materials | PostgreSQL/object storage scoped to owner and retention rules |
| Account and preference data | Email, credential hash, profile, settings, consents | PostgreSQL |
| Security records | Refresh token hashes, sessions, deletion tickets/status metadata, audit metadata | PostgreSQL/Redis as specified; no raw secrets in logs |
| Operational records | Usage counters/limits, session metadata, export job metadata | PostgreSQL; never used for commercial eligibility |

## 3. Identity and session security

- **Passwords:** Argon2id baseline m=64 MiB, t=3, p=2, calibrated at startup; unique salt per credential; constant-time verification. Password length 12–128 characters. No password hints or reversible storage.
- **Access JWT:** HS256, issuer `vidmark`, audience `vidmark-api`, 15-minute lifetime, claims `sub`, `sid`, `client`, `scp`, `ver`, `jti`. Revocation checks include identity status and token version (`ver`) so password reset or deletion suspension invalidates outstanding access.
- **Refresh tokens:** opaque ≥256-bit random; only SHA-256 hashes persisted. Every use rotates and returns a new token. Reuse of a rotated/revoked token revokes the whole token family and returns `401 REFRESH_REUSE_DETECTED`.
- **Web refresh transport:** `vm_rt` cookie is `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`. The readable `vm_csrf` cookie is paired with `X-CSRF-Token` on cookie-authenticated state changes. Cookies are never accepted for ordinary API authentication when a Bearer token is required.
- **Extension refresh transport:** JSON response body stored in `chrome.storage.local` limited to trusted extension contexts, never exposed to content scripts or page worlds.
- **Extension login handoff:** authorization-code + PKCE S256 with fixed redirect URI. Handoff code is single-use, 60 seconds, bound to code challenge and client type `EXTENSION`. The code is exchanged server-side; tokens are returned in JSON, not in a fragment/query.
- **Google OAuth:** single-use state (10 minutes) and PKCE; callback validates state before exchanging code. OAuth-only accounts cannot set/use a local password without a future explicit linking flow, and deletion re-authentication for such accounts directs the user to OAuth re-auth (never a password form).
- **Fresh re-authentication:** account deletion requires a `WEB`-client access token and a single-use 5-minute re-authentication proof issued by password or OAuth re-auth. The proof is consumed atomically in the deletion request transaction. The extension cannot initiate deletion; it deep-links to the dashboard.
- **Deletion ticket:** stateless HMAC token bound to `requestId` and `userId`, valid 24 hours, sent only in `X-Deletion-Ticket` for status polling. While `DELETION_PENDING`, login and refresh return `401 ACCOUNT_DELETION_IN_PROGRESS`; active deletion retry reuses the request and issues a fresh ticket.
- **Email verification/reset:** generic responses, single-use codes (24 hours / 30 minutes), codes stored as keyed hashes and never logged. Reset consumes the code, changes password and revokes all refresh families; it does not auto-login.
- **Session storage:** Redis stores rate-limit counters, ephemeral session/event state and optional one-time codes. Redis never stores raw user content beyond bounded stream events and never stores reusable long-term credentials.

## 4. Authorization model

- Every resource lookup scopes by authenticated `user_id` in the query/repository call. Ownership failure for materials, conversations, videos and exports returns `404 NOT_FOUND` to avoid enumeration; only token-presented download endpoints use the documented `403` behavior.
- Scopes: `notes:ai` (AI Notes), `hovie:chat` (Hovie), `translate:live` (Live Translate). Config/profile/privacy/usage endpoints require authentication but no special scope.
- Consent gates are additive: a route requiring a feature also requires its stored privacy preference to be true and, where the contract says so, an explicit request `consent:true`. Consent is checked at stream start and re-checked when enabling sync or new synced turns.
- Roles in MVP: ordinary authenticated user only; no administrative API is exposed. Database/operator access is deployment-level, not a product role.
- CSRF, CORS and origin checks: dashboard is same-origin; extension API calls use Bearer tokens (not cookies). Browser extension origins are accepted only for the pinned extension ID and configured API origin. No wildcard CORS with credentials.
- The edge validates audience `vidmark-ai-edge`, signature, expiry, scope and exact session/user binding. A token from one feature or session cannot authenticate another socket.

## 5. Privacy design

### 5.1 Consent purposes

| Preference | Controls | Default |
|---|---|---|
| `aiNotesConsent` | Starting AI Notes sessions | `false` until user enables |
| `hovieConsent` | Starting Hovie message streams | `false` until user enables |
| `translateConsent` | Starting Live Translate sessions | `false` until user enables |
| `hovieChatSyncConsent` | Enabling conversation sync and new synced turns | `false` |
| `analyticsConsent` | Optional product analytics; core product works without it | `false` |
| `aiInputRetention` | Server-side retention of AI inputs for improvement | Read-only `false`; no retention or training occurs |

Revoking a consent blocks new use of that feature. Revoking `hovieChatSyncConsent` blocks enabling sync and new synced turns but does not retroactively delete already-synced messages; the user may delete the conversation or disable sync (which hard-deletes stored messages for that conversation). Revoking `hovieConsent` blocks new Hovie streams; an in-flight stream may finish or be stopped explicitly. All consent changes create metadata-only `CONSENT_CHANGED` audit events.

### 5.2 Durable data inventory and retention

| Store | Data | Retention / deletion |
|---|---|---|
| Local vault | Full notes, assets, frontmatter | User-controlled; never transmitted wholesale |
| Browser extension storage | Settings, directory handle, optional bounded local caches, extension refresh token | Cleared on sign-out/uninstall; token revocable server-side |
| PostgreSQL `learning_materials`, `note_index_entries` | Explicitly saved material text and note index metadata | Until user deletes material/account |
| PostgreSQL `hovie_conversations`, `hovie_messages` | Conversation metadata; message bodies only when sync enabled | Until deleted by user/account, or hard-deleted on sync disable |
| Object storage | Hovie attachments (≤24 h TTL), material export artifacts (expire after 24 h), account export ZIP (24 h expiry) | TTL cleanup and deletion pipeline |
| PostgreSQL `ai_sessions`, `translation_sessions` | Session settings, status, usage accounting metadata; no transcript/audio/frame/prompt | Retained as account metadata until account deletion; no content archive |
| PostgreSQL `usage_records`, `usage_budgets` | Operational counters and configured limits by feature/metric/window | Counters and user-scoped override rows removed with the account; global/feature budget config is operator-managed |
| PostgreSQL audit | Metadata-only security events | 365 days, then purged; all rows deleted with account (the separate metadata-only deletion completion row in `privacy_requests` is retained 180 days after completion) |
| PostgreSQL privacy requests | Export/deletion status and timestamps; no export content | Artifact expires 24 h after completion; export and deletion request rows retained per `04` (terminal rows up to 180 days; deletion completion row is metadata-only with `user_id` cleared) |
| Redis AI/translate state | Ephemeral stream events and counters | Session TTL ≤15 min sliding; events expire 10 min after end and are trimmed to ~2000 entries |

Server logs, metrics, traces and error responses never contain note text, transcripts, prompts, generated output, translated text, images/audio, raw emails, passwords, tokens or provider exception bodies. Logs carry request/session IDs and stable status/error codes only.

### 5.3 Export and deletion

- **Account export:** dashboard-authenticated `POST /privacy/exports` creates a PENDING request; at most one active export per user (`409 CONFLICT`). The worker assembles a ZIP of the user's durable account/materials/synced chats/settings/usage/audit metadata. Export artifact and download tokens are available only when COMPLETED and unexpired. Downloads are single-use, short-lived, token-protected and `Cache-Control: no-store`. The artifact expires 24 h after completion; expired/reused/unknown tokens fail per the contract.
- **Deletion:** WEB session + fresh re-authentication + exact body `{confirmation:"DELETE"}`. Request transaction validates and atomically consumes the re-auth token, calls `AccountSuspensionPort.suspendForDeletion(userId)` synchronously (sets `DELETION_PENDING`/revokes tokens and refresh families), and inserts `privacy_requests.status=PROCESSING`. After commit, ordered `UserDeletionStep` beans run: hovie 10, ai 20, translate 30, materials 40, videos 50, preferences 60, usage 70, users 80, identity 90. Each step deletes its owned rows/objects idempotently. Transient failures are retried while PROCESSING; exhausting retries marks the request `FAILED` for operator follow-up while login/refresh remain blocked. Active deletion retry reuses the request and returns a fresh ticket; a terminal deletion request returns `409 CONFLICT`.
- **Deletion completion:** privacy cancels active exports, deletes export artifacts, rows and download tokens, deletes its own preferences and audit rows, clears sensitive request fields including `user_id` and `result_artifact_key`, then marks the request COMPLETED. Only a metadata-only completion row (request ID, type, terminal status, timestamps and `metadata.stepsCompleted`, with `user_id` null) remains for 180 days for user support/ticket polling.
- **Deletion ticket polling:** `GET /privacy/deletions/{id}` accepts either an owner WEB Bearer token or the signed `X-Deletion-Ticket`. It never reveals content or failure internals, only the typed `PrivacyRequest` status and stable failure code.

## 6. Extension and client security

- **Manifest permissions:** `storage`, `activeTab`, `scripting`, `offscreen`, `tabCapture`, `alarms`. Optional host permissions are requested only for sites the user enables; no default broad `<all_urls>` injection. CSP `script-src 'self'; object-src 'none'`; no remote code, no `eval`, no inline scripts.
- **Isolation:** editor and controls are mounted in a shadow root; page-world scripts cannot reach extension objects. All DOM insertion uses text/content sanitization (no unsanitized `innerHTML` from page, model or note content). Links in rendered Markdown are validated to safe schemes (`http`, `https`, `mailto` where appropriate) and opened without opener access.
- **Capture consent:** audio/frame capture starts only from a user gesture in the active tab and only after displaying what is sent (audio, optional video frames) and where (configured local or hosted edge). Stopping restores original media element volume synchronously before network teardown.
- **Vault access:** File System Access API with user-selected directory and explicit `readwrite` permission. Handles live in extension-origin IndexedDB. Reconnect requests permission again; writes use temp file + replace where supported or write-and-verify. No server endpoint can browse or rewrite the vault. Local vault write failures are explicit and never silently claim success.
- **Token handling:** access tokens stay in memory/service worker; refresh token only in trusted extension storage. Content scripts never receive refresh tokens. Logging/telemetry from the extension must redact tokens, URLs with sensitive query parameters and note content.
- **Clipboard/download:** exporting/copying text is user-triggered. Downloads use the browser download flow; no automatic executable launches.

## 7. Server and data security

- **Input validation:** Bean Validation plus explicit domain checks; unknown JSON fields rejected. URL fields parsed and normalized; `javascript:`, `data:` and local-file URLs rejected except the explicitly supported local-video UI path where the file never reaches the server. Upload MIME is verified by magic bytes, size bounded (Hovie image ≤5 MiB, count ≤4/conversation) and filenames ignored for storage paths.
- **Injection controls:** parameterized JPA/JDBC only; no dynamic SQL identifiers from clients; output encoding by React and Markdown renderer; SSRF prevented by not fetching arbitrary user-provided URLs server-side (avatar URLs are client-supplied display values and never fetched; citation URLs are validated http(s) and not fetched by Java).
- **Object storage:** private buckets/volumes; random object keys unrelated to user paths; access only through short-lived opaque download tokens or authenticated proxies. Attachments and exports are deleted by TTL and deletion steps; listing requires ownership scope.
- **Secrets:** database/Redis/edge HMAC/provider/SMTP/object-storage credentials from environment or mounted secret files; never committed or returned by configuration endpoints. Rotation: refresh signing keys via `kid`/`ver` strategy; edge HMAC supports overlapping current/previous keys during rollout; provider keys rotated at the edge independently.
- **Transport:** TLS 1.2+ externally; HSTS on public origins; internal network isolation for `/internal/v1/**`; Redis and PostgreSQL on private networks with authentication.
- **Logging and errors:** structured JSON with request/session correlation IDs; stable public error envelope; provider and stack details never returned. Sensitive-value redaction tests run on log/error fixtures.
- **Rate and resource limits:** per-IP hash and per-user buckets (60 s / hour HTTP rate-limit windows) on anonymous auth, AI starts, uploads and expensive reads; bounded body sizes; virtual-thread concurrency semaphores; operational usage allowances per feature/metric/window (`DAY` / `MONTH`, and `CURRENT` for `STORAGE_BYTES`) configured by operators. HTTP rate exhaustion returns `429 RATE_LIMITED`; usage-allowance exhaustion returns `429 USAGE_OPERATIONAL_LIMIT_REACHED` with `{feature, metric, window, resetsAt}` and never implies a commercial upgrade.

## 8. AI-specific security

- The Java boundary authenticates/authorizes and enforces consent before any edge token is issued. The extension cannot directly call providers or the internal edge control API.
- Media bytes and prompts are scoped to one session; provider adapters receive bounded context and timeouts. A session cannot be resumed by a different user/session/token.
- Prompt injection defenses: untrusted note/transcript/page/search content is delimited data; Hovie has only one bounded search tool; no tool can access local files, credentials, shell, browser scripting or the vault. Search results and model output are escaped when rendered.
- Generated output is advisory and visibly labeled as possibly inaccurate. The extension never applies AI output to the vault without a user-triggered save; streaming edits preserve concurrent user edits and undo.
- Protected video: frame sampling never attempts EME/DRM key access or protected-media decoding. A tainted or black frame is reported, not silently substituted with fabrications.
- Provider terms: operators are responsible for chosen providers' terms. Self-hosted adapters provide a path that requires no third-party AI provider.

## 9. Threat model summary (STRIDE)

| Threat | Example | Mitigation | Residual risk |
|---|---|---|---|
| Spoofing | Stolen access JWT or forged edge token | Short JWT TTL, session binding, signature/audience checks, refresh rotation + reuse detection, re-auth for deletion | Stolen live browser session on compromised device |
| Tampering | Malicious page alters extension UI or injects note content | Isolated shadow DOM, sanitized rendering, no page access to extension APIs, strict request schemas | Browser zero-days |
| Repudiation | User disputes a consent change/deletion | Metadata-only audit with timestamps and request IDs (no content; user_id and keyed IP hash only, removed with account deletion except the anonymized completion row) | Audit is operational, not legal-grade identity proof |
| Information disclosure | Transcript in logs, cross-user material read, export artifact exposure | No content logging, ownership scoping, private storage, single-use short-TTL tokens, no-store, Redis TTL | Provider-side handling under operator configuration |
| Denial of service | Capture flood, expensive AI calls, upload spam | Field/size limits, rate limits, circuit breakers, bounded queues, operational allowances, per-session deadlines | Large-scale botnets; mitigated by infrastructure/proxy limits |
| Elevation of privilege | Calling admin/internal edge routes or another module's repository | No admin product API, ArchUnit module boundaries, internal network restriction, HMAC, least-privilege DB user | Operator misconfiguration |
| Supply chain | Compromised JS/Python/Maven dependency or model artifact | Lockfiles, pinned versions, dependency scanning, no remote extension code, model artifacts operator-supplied | Upstream compromise before review |
| Prompt injection | Web page/text tells Hovie to exfiltrate secrets | No secret-bearing tools; delimited untrusted content; single search tool; output sanitization | Convincing misleading answer |

## 10. Verification and incident readiness

- Security tests: auth token rotation/reuse, CSRF, scope/consent enforcement, IDOR/ownership, path traversal, upload magic-byte checks, SSRF guards, rate-limit headers, deletion pipeline resumability and artifact expiry.
- Privacy tests: assert absence of content fields in logs/metrics/errors; Redis key expiry; export artifact/token single-use; sync-disable hard-delete; deletion ticket behavior during `DELETION_PENDING` and after terminal state.
- Extension tests: CSP/no-eval checks, permission audit, message-schema fuzzing, Markdown sanitizer XSS corpus, vault write/verify/reconnect flow, capture-stop volume restoration.
- Incident readiness: operator can revoke all refresh families by incrementing identity token version, rotate signing/HMAC keys with overlap, disable AI routes in configuration, and purge object storage/Redis transient keys. Provider outage is handled by fallback routes or `503 FEATURE_UNAVAILABLE` while local notes remain usable.
