# 02 - Final System Architecture

Codename: **Vidmark**. Date: 2026-12-18. Status: proposed final architecture for independent implementation.
Diagrams live in `diagrams/` as Mermaid sources and are embedded here. Related docs: `03-module-design.md`, `05-api-contracts.md`, `06-ai-integration-design.md`, `07-security-and-privacy-design.md`.

## 1. Architectural principles
1. **Local-first core, cloud-powered intelligence.** Manual notes, screenshots, timestamps, playback controls, focus mode, Markdown vault persistence, shortcuts and settings work offline with no account. Only AI Notes, Live Translate and Hovie require the cloud, and only when the user starts them.
2. **User-owned data.** Notes, screenshots and (by default) Hovie chat history stay on the user's device. The server never reads or stores the vault. Server persistence exists only for accounts, preferences, explicitly saved learning materials, opt-in synced chats, minimal usage counters and privacy records.
3. **Ephemeral AI by default.** Audio, frames and prompts are processed in-flight and not retained for training or improvement unless the user explicitly opts in. No model training on user content, ever, without separate explicit consent (which we do not even offer in MVP).
4. **Java owns the product; Python owns media/AI execution.** Business rules, identity, usage/resource budgets, consent, persistence and public APIs are Java. Python FastAPI is a stateless-by-default media/AI edge introduced only when AI features ship (Stage 4+).
5. **Provider-independent AI.** Every model/speech/TTS/translation/search provider is an adapter behind a port; tasks route by configuration with fallbacks.
6. **100% free product.** No billing, payments, plans, credits, subscriptions or purchase paths in code, data, API or UI. Usage is monitored and bounded only for resource protection and stability, with transparent operational limits and never an upsell.
7. **Least privilege and explicit consent.** Extension permissions are minimal; capture starts only from a user gesture; each cloud AI session shows what is sent and where it goes; no DRM circumvention or platform ad-skipping.
8. **Modular monolith first.** One deployable Java backend with enforced module boundaries; split only when a measured need appears.

## 2. System context (C4 Level 1)

```mermaid
flowchart LR
  user([Learner]) --> ext["Vidmark Browser Extension<br/>Chromium MV3: React + TS"]
  user --> dash["Vidmark Dashboard<br/>React + TS + Vite"]
  ext -->|"File System Access API"| vault[("Local Markdown Vault<br/>user-chosen folder (Obsidian-compatible)")]
  ext -->|"HTTPS REST + SSE"| api["Vidmark Backend<br/>Java 21 / Spring Boot modular monolith"]
  ext -->|"WSS media streams<br/>short-lived edge token"| edge["Vidmark AI Edge<br/>Python FastAPI"]
  dash -->|"HTTPS REST + SSE"| api
  api -->|"internal HTTP + Redis Streams"| edge
  api --> db[("PostgreSQL")]
  api --> redis[("Redis<br/>rate limits, sessions, streams")]
  api -->|"OAuth / SMTP"| ext_auth["Google OAuth / SMTP relay"]
  edge --> providers
  ext -->|"plays video"| video[("Websites / Local video files")]
```

Trust boundaries: the browser and vault are user-controlled; `api` and `edge` are operator-controlled; provider endpoints are third-party when hosted adapters are configured. The edge is reachable only with a scoped short-lived token and only over WSS; its internal control endpoints are not publicly exposed.

## 3. Container architecture (C4 Level 2)

```mermaid
flowchart TB
  subgraph Browser["Chromium browser (user device)"]
    subgraph Ext["Extension (MV3)"]
      CS["Content scripts<br/>video detection, player control,<br/>focus mode, editor UI, screenshot capture"]
      SW["Background service worker<br/>message router, auth/session,<br/>vault handle orchestration, WS lifecycle"]
      OFF["Offscreen document<br/>tab capture, audio fan-out,<br/>frame sampler"]
      VW["Vault writer / reader<br/>File System Access API"]
    end
    subgraph Dash["Dashboard SPA"]
      DUI["React app: materials, chats (opt-in),<br/>usage (operational), privacy, settings"]
    end
  end

  subgraph Server["Operator infrastructure"]
    subgraph Java["vidmark-app (Spring Boot 4.2, Java 21)"]
      REST["REST API /api/v1<br/>+ SSE streams"]
      MOD["11 domain modules + shared kernel"]
      JAI["AI session orchestration<br/>token issuance, SSE relay"]
    end
    PG[("PostgreSQL 18")]
    RD[("Redis 8")]
    subgraph Py["vidmark-ai-edge (FastAPI, Python 3.14)"]
      WSN["WS notes ingest + orchestrator"]
      WST["WS translate ingest/egress"]
      ADP["Provider adapters<br/>LLM, ASR, MT, TTS, Vision, Search"]
    end
  end

  CS <-->|"chrome.runtime messaging"| SW
  SW <--> OFF
  CS --> VW
  VW -->|"read/write .md + assets"| Vault[("Local vault")]
  SW -->|"HTTPS REST/SSE + Bearer"| REST
  DUI -->|"HTTPS REST/SSE + cookie"| REST
  OFF -->|"WSS with edge token"| WSN
  OFF -->|"WSS binary audio"| WST
  REST --> MOD
  MOD --> PG
  MOD -->|"integrations.AiRuntimePort"| JAI
  JAI --> RD
  JAI -->|"internal signed request/SSE"| Py
  Py -->|"publish session events"| RD
  ADP --> Providers["AI providers (hosted or self-hosted)"]
```

### 3.1 Why the Python edge exists
Only for workloads that are intrinsically audio/vision/model-heavy and benefit from the Python ecosystem (streaming ASR, VAD, frame sampling/vision pre-processing, streaming TTS, fanned parallel provider calls). It holds **no product database**, no user accounts, and no long-term content. It is stateless except for Redis-backed ephemeral session state.

### 3.2 Java module composition
`vidmark-app` boots Spring Boot and composes 11 domain modules + shared kernel via Maven dependencies. Each module is a jar with:
- `api` package: public interfaces, DTOs, domain events (the only package other modules may import);
- `internal` package: entities, repositories, services, REST controllers — package-private or module-private by ArchUnit rule;
- `db/migration` Flyway scripts owned by that module.

No cross-module JPA relationships; no cross-module repository use; communication via public service interfaces or Spring application events.

## 4. Extension architecture

```mermaid
flowchart LR
  subgraph Content["Content script (isolated world + shadow DOM UI)"]
    VD["Video Detection module"] --> PC["Player Controller module"]
    VD --> SC["Screenshot Capture module"]
    VD --> TM["Timestamp Manager module"]
    NE["Note Editor module"] <--> MD["Markdown Vault Manager"]
    NE <--> SC
    NE <--> TM
    NE <--> AIN["AI Notes Interface module"]
    NE <--> HV["Hovie Interface module"]
    NE <--> LT["Live Translate Interface module"]
    KS["Keyboard Shortcut Manager"] --> PC
    KS --> NE
    FM["Focus Mode"] --> VD
    SET["Settings module"] --> PC
    SET --> AIN
    SET --> LT
  end
  subgraph Worker["Background service worker"]
    MSG["Message router"] --> AUTH["Auth/session client"]
    MSG --> CAP["Capture coordinator"]
    MSG --> APIC["API Communication Layer"]
    MSG --> STORE["chrome.storage + IndexedDB"]
  end
  subgraph Off["Offscreen document"]
    TC["Tab capture + audio fan-out"] --> ENC["Encoder"]
  end
  CS2["Content scripts"] -->|"runtime.sendMessage"| MSG
  Worker -->|"runtime.sendMessage"| Off
  Worker -->|"HTTPS"| API[("Java API")]
  Content -->|"runtime port (stream events)"| Worker
  MD -->|"File System Access"| Vault[("Vault")]
```

- **Content script** owns the editor UI (mounted in a shadow root overlay), video-element access, screenshot frame grabbing, timestamp insertion and jump-back. It never holds long-lived tokens; it talks to the service worker over `chrome.runtime` ports.
- **Service worker** is the only place that talks to the backend for auth/API; it remains stateless across sleep by rehydrating from `chrome.storage`. Long-lived AI streams (WSS audio and SSE text) are owned by the offscreen document where a receiver must stay alive, which forwards stream events to the content script through the service worker; the service worker sleeping never breaks a session.
- **Offscreen document** is created only while a capture/AI session is active and closed when it ends.
- **Vault access** is performed in extension contexts that hold the `FileSystemDirectoryHandle` (IndexedDB + File System Access). The handle is stored in extension-origin IndexedDB; the content script asks the worker/vault module to read/write.
- **MV3 manifest minimal permissions:** `storage`, `activeTab`, `scripting`, `offscreen`, `tabCapture`, `alarms` (token refresh scheduling). Optional host permissions requested at runtime for the user's chosen video sites only if needed for overlay injection; a broad `<all_urls>` content-script match is avoided in favor of `activeTab` + dynamic registration after user enables a site. CSP: `script-src 'self'; object-src 'none'`; no remote code, no eval.

## 5. Backend architecture (modular monolith)

```mermaid
flowchart TB
  subgraph Ingress["HTTP layer (Spring MVC)"]
    SEC["Spring Security filter chain<br/>JWT resource server, CORS, CSRF, rate limit filter"]
    CTRL["Module REST controllers<br/>/api/v1/**"]
    SSE["SSE endpoints<br/>notes events, hovie messages"]
    ERR["Global error handler<br/>RFC 7807-style envelope"]
  end
  SEC --> CTRL --> APP["Application services in modules"]
  SEC --> SSE --> APP
  subgraph Kernel["vidmark-shared (kernel)"]
    K1["SecurityPrincipal + roles"]
    K2["Error codes + ApiException"]
    K3["Pagination, IDs, Clock"]
    K4["Domain event base types"]
    K5["OpenAPI config, validation helpers"]
  end
  subgraph Mods["Domain modules"]
    INT["integrations"]
    ID["identity"] --> USR["users"] --> PRF["preferences"]
    ID --> VDM["videos"] --> MAT["materials"]
    ID --> USG["usage"]
    ID --> PRV["privacy"]
    ID --> INT
    PRV --> INT
    USG --> ID
    USG --> PRV
    VDM --> PRV
    MAT --> ID
    MAT --> PRV
    AI["ai"] --> ID
    AI --> USG
    AI --> PRV
    AI --> INT
    AI --> VDM
    HOV["hovie"] --> AI
    HOV --> ID
    HOV --> MAT
    HOV --> USG
    HOV --> PRV
    TR["translate"] --> AI
    TR --> USG
    TR --> PRV
    TR --> VDM
  end
  APP --> Mods
  Mods --> PG[("PostgreSQL<br/>per-module tables")]
  AI --> RD[("Redis")]
  AI --> EDGE["vidmark-ai-edge"]
```

Key runtime patterns:
- **Synchronous service interfaces** between modules for queries/exports (e.g. `UsageService.reserve()`, `AccountSuspensionPort.suspendForDeletion()`), never direct repository access.
- **Spring application events** for side effects that must not block the caller: `IdentityRegistered`, `UserDeletionRequested`, `PrivacyPreferencesChanged`, `UsageLimitReached`, `MaterialSaved` (catalogue in `03-module-design.md` §1.3). Handlers run after commit (`@TransactionalEventListener(AFTER_COMMIT)`), failures go to retry/audit. `UserDeletionRequested` is published by privacy and consumed by its own after-commit executor, which invokes registered shared `UserDeletionStep` beans in ascending order.
- **Transactional outbox not needed initially:** no cross-system guaranteed delivery requirement except usage finalization, which is made idempotent via `idempotency_key` on `usage_records` and retried by a scheduled reconciler.
- **Streaming:** For AI Notes and Live Translate, edge events flow Redis Stream -> Java `SseEmitter` or WS relay -> client. For Hovie, Java `HovieChatService` calls `integrations.AiRuntimePort.chatStream` (signed internal HTTP SSE to the edge) and relays tokens to the browser without a Redis stream. The Java layer enforces authentication, session ownership and consent before opening any stream; the client never reads Redis or calls the edge for model text.
- **Concurrency:** Java 21 virtual threads for I/O-bound orchestration (`spring.threads.virtual.enabled=true`); bounded semaphores per module for provider calls. Provider selection, credentials and retries for AI calls belong to the edge; Java applies request timeouts/cancellation through `AiRuntimePort`.

## 6. AI edge architecture (Python FastAPI)

```mermaid
flowchart LR
  subgraph Edge["vidmark-ai-edge"]
    AUTHZ["Edge token verifier<br/>aud=vidmark-ai-edge, scope, session_id, exp"]
    SESS["SessionRuntime<br/>Redis: status, languages, routing, budget lease"]
    NA["Notes Pipeline<br/>VAD -> streaming ASR -> frame sampler -><br/>vision/LLM synthesis -> block events"]
    TL["Translate Pipeline<br/>VAD -> streaming ASR -> MT -> streaming TTS -><br/>audio chunks + timing"]
    REG["Adapter Registry<br/>llm / asr / mt / tts / vision / search"]
    PUB["Event publisher<br/>Redis Streams ai:session:{id}:events"]
  end
  EXT["Extension offscreen<br/>WS upstream audio/frames"] -->|"WSS"| AUTHZ
  AUTHZ --> SESS --> NA
  AUTHZ --> SESS --> TL
  NA --> REG
  TL --> REG
  NA --> PUB
  TL --> PUB
  TL -->|"WS downstream audio"| EXT
  CTRL["Java internal control<br/>POST /internal/v1/sessions/{id}/stop"] -->|"X-Internal-Auth (HMAC)"| SESS
```

- The edge is a separately deployed container; only `/edge/v1/**` WebSocket routes and `/healthz`, `/readyz` are exposed via ingress; `/internal/v1/**` is network-restricted to the backend.
- Session creation is always Java-side. Java validates consent, ownership, feature state and operational allowance, writes the initial Redis hash `ai:session:{id}` (status `PENDING_EDGE`, user_id, feature, languages, routing profile, retention_mode, deadline, budget lease) with a 15-minute TTL refreshed by the edge heartbeat, and returns `edge.wsUrl`, `edge.token` and `eventsUrl`.
- The browser opens the edge WebSocket and sends `{v:1,type:"auth",token}` as the first text frame within 5 s; the token never appears in the URL or query. The edge validates signature, audience, expiry, scope and session binding, atomically transitions status to `ACTIVE`, and starts the pipeline. Frames/audio are never written to disk; only bounded in-memory buffers exist.
- Result text is not stored server-side in `EPHEMERAL` mode. Events carry content to Java SSE consumers and are trimmed from the Redis Stream (`MAXLEN ~2000`) and expire 10 minutes after session end.
- Usage: the edge publishes periodic internal accounting updates (`media_ms_processed`, audio bytes) to Java's `UsageService`, which records idempotent increments and settles the final amount on session end (`completed|failed|stopped`). AI Notes exposes no client `usage.tick`; Live Translate exposes `usage.tick` only as operational accounting metadata (§7.3 of `05-api-contracts.md`). Limits are enforced by Java and the edge before and during a session: exhausted operational allowance ends the session with `429`-semantic `USAGE_OPERATIONAL_LIMIT_REACHED` through the terminal status/error contract, never a payment or purchase flow.

## 7. Key end-to-end flows

### 7.1 Authentication (OAuth + local, web + extension)

```mermaid
sequenceDiagram
  actor U as User
  participant D as Dashboard SPA
  participant API as Java API
  participant G as Google OAuth
  participant X as Extension
  U->>D: Sign in with Google
  D->>API: GET /api/v1/auth/oauth/google/start?client=web
  API-->>D: 302 to Google (state, PKCE)
  D->>G: consent
  G-->>API: GET /callback?code&state
  API->>API: exchange code server-side; validate single-use state
  API-->>D: 302 to dashboard + Set-Cookie vm_rt (HttpOnly, Secure, SameSite=Lax, Path=/api/v1/auth)
  D->>API: POST /api/v1/auth/token (refresh cookie + vm_csrf + X-CSRF-Token) -> 15-minute access JWT
  U->>X: "Sign in" in extension
  X->>API: POST /api/v1/auth/extension/start {codeChallenge, redirectUri}
  API-->>X: {authorizationUrl, expiresAt}
  X opens authorizationUrl in a tab (Google OAuth or local email form)
  API-->>X: fixed extension callback page with one-time handoff code (60 s TTL)
  X->>API: POST /api/v1/auth/extension/exchange {code, codeVerifier, redirectUri}
  API-->>X: 200 AuthSession {user, accessToken, refreshToken, ...} (JSON response only)
```

Local auth uses Argon2id (m=64 MiB, t=3, p=2 baseline; calibrated at startup) for registration/login and the same session/token issuance. Refresh tokens are opaque 256-bit random values stored as SHA-256 hashes, rotated on every use with reuse detection revoking the token family.

### 7.2 AI Notes session

```mermaid
sequenceDiagram
  participant E as Extension (offscreen + editor)
  participant J as Java API
  participant R as Redis
  participant P as Python Edge
  participant M as AI Providers
  E->>J: POST /api/v1/ai/notes/sessions {videoId|url, noteUid, languages, capture:{audio:true,frames?}, consent:true}
  J->>J: auth, consent check, operational allowance check
  J->>R: create EPHEMERAL session state + stream (TTL)
  J-->>E: 201 {id, status:"PENDING", edge:{wsUrl, token, expiresAt}, eventsUrl}
  E->>J: GET /api/v1/ai/notes/sessions/{id}/events (SSE with Bearer)
  E->>P: WebSocket upgrade, then first text frame {v:1,type:"auth",token}
  P->>R: verify state + token, mark ACTIVE
  loop while playing
    E->>P: binary audio (Opus/PCM16) + optional JPEG frame with JSON descriptor
    P->>M: streaming ASR / vision / LLM
    P->>R: publish session.status / notes.block / notes.timestamp / notes.warning
    J->>R: read stream
    J-->>E: SSE typed v:1 events
    E->>E: editor applies blocks; vault stays local
  end
  E->>J: POST /api/v1/ai/notes/sessions/{id}/stop {}
  J->>P: signed internal stop
  P->>R: status STOPPED, final accounting, stream END
  J-->>E: final session.status or session.completed; UsageService settles
```

AI Notes SSE event names are exactly `session.status`, `notes.block`, `notes.timestamp`, `notes.warning`, `session.completed`, and terminal `error` (§7.2 of `05-api-contracts.md`). No transcript, prompt, audio, frames or generated text is returned by session history endpoints.

### 7.3 Hovie Q&A
1. Conversations are created with `POST /api/v1/hovie/conversations` (`title?`, `videoId?`, `materialId?`, `syncEnabled?` default `false`). Before each turn the client builds a visible context preview: open-note Markdown ≤32,000 chars, optional transcript ≤8,000 chars, video/material references and current playback time. Images are optional attachments uploaded to `POST /api/v1/hovie/conversations/{id}/attachments` (JPEG/PNG/WebP magic-byte verified, ≤5 MiB each, ≤4 available per conversation, TTL ≤24 h, object storage only).
2. `POST /api/v1/hovie/conversations/{id}/messages` is handled by `hovie`, which checks `hovie_consent` (and `hovie_chat_sync_consent` when sync is enabled), validates/consumes attachments, then calls `integrations.AiRuntimePort.chatStream` over the signed internal HTTP SSE connection to the Python edge. Java relays typed `v:1` SSE events: `message.started`, `message.delta`, `message.citation`, `message.completed`, `error` (§7.4 of `05-api-contracts.md`). Each accepted turn gets a fresh `turnId`; Hovie POST is not reconnectable or auto-retried.
3. History semantics are explicit. With chat sync off, no `hovie_messages` rows are written and the stream is ephemeral (`ephemeral:true`); the UI may keep a bounded local cache only. With sync on, the user message is persisted before streaming and an assistant message is persisted only when the final event has finish reason `STOP` or `LENGTH` with non-empty text. Disabling sync hard-deletes stored messages in the same transaction while retaining the conversation, material link and attachments. Hovie has no Redis Stream; only its short-lived `ai_sessions` accounting row (feature `HOVIE`) is created in Java.
4. "Append to note" is entirely local (extension inserts Markdown into the open note and saves to vault). "Save as learning material" requires an explicit user action: persisted assistant messages use `POST /api/v1/hovie/messages/{messageId}/save-material`; ephemeral replies use `POST /api/v1/hovie/ephemeral-replies/save-material`; both force `sourceType:"HOVIE"` and `sourceSessionId:null`. The generic `POST /api/v1/materials` accepts only `MANUAL|IMPORT`, never `HOVIE`.

### 7.4 Live Translate
`POST /api/v1/translate/sessions` -> Java checks consent, operational allowance, supported source/target language pair and voice settings, creates `ai_sessions` (feature `LIVE_TRANSLATE`) + `translation_sessions`, and returns `{id, feature:"LIVE_TRANSLATE", status:"PENDING", retentionMode:"EPHEMERAL", sourceLang, targetLang, voiceProfile, voiceSpeed, edge:{wsUrl, token, expiresAt}, eventsUrl}`. Client opens the edge WebSocket and sends `{v:1,type:"auth",token}` as its first text frame; upstream binary captured tab audio is preceded by a JSON descriptor `{type:"audio", seq, mediaStartMs, mediaEndMs, mime, byteLength}`. Downstream translated audio is a descriptor `{type:"audio.chunk", seq, mediaStartMs, mediaEndMs, codec, sampleRate, channels, byteLength}` followed by binary payload. Client mutes the original `<video>` element volume (never modifies the audio track), plays translated PCM/Opus through WebAudio, and optionally applies Sync video pacing. `eventsUrl` SSE streams `translation.status`, `usage.tick`, `session.completed`, and `error` (§7.3 of `05-api-contracts.md`); no translated text or audio is persisted or returned by history endpoints. Stop restores original volume synchronously before the network stop completes.

### 7.5 Vault workflow (offline)
Content script -> service worker -> vault module: ensure directory handle (`showDirectoryPicker`, `readwrite`), re-request permission (`queryPermission`/`requestPermission`) on reconnect, serialize note blocks to Markdown + frontmatter, write asset images to `assets/<note-id>/`, write file temp + replace, verify by reading back. All local; no network involved and no server copy of note content.

## 8. Deployment topology
- **Local development:** `docker compose` with `postgres`, `redis`, optionally `ai-edge`, and `ollama`/`whisper`/`piper` under an `ai-local` profile. Java and frontends run on host dev servers. OAuth redirect URIs point at localhost.
- **Self-hosted single node:** one VM/box, Docker Compose: reverse proxy (Caddy/Traefik, TLS) -> static dashboard + `vidmark-app` + `vidmark-ai-edge`; `postgres`, `redis`; optional GPU container for local models. Suitable for a small community/family deployment; cost is hosting only.
- **Scaled deployment (optional):** stateless `vidmark-app` replicas behind a load balancer (SSE requires sticky sessions or shared Redis pub/sub which we already use); edge replicas need session affinity only through Redis state, not local memory; PostgreSQL managed instance; Redis managed; object storage for export artifacts.
- Ports: API 8080, edge 8090 (internal 8091 not published), dashboard static 443 via proxy. Health endpoints separate from `/api/v1`.

## 9. Cross-cutting concerns
- **Observability:** structured JSON logs with request/session correlation ids; Micrometer metrics + Prometheus endpoint (internal); OpenTelemetry tracing optional. Never log note content, prompts, transcripts, emails in clear, tokens, or raw audio/frames.
- **Configuration:** Spring profiles `local`, `test`, `docker`, `prod`; secrets only via environment/secret files, never committed; edge routing config duplicated as environment variables with a shared schema validation at startup.
- **Failure behavior:** local core works with the backend unreachable; AI buttons show clear offline/unavailable state; vault writes never depend on network.
- **Versioning:** API `/api/v1`; Markdown format `vidmark_format: 1`; SSE/WS event schemas versioned (`v: 1`).

## 10. Architecture conformance checklist
- Local core performs zero network calls (verified by test with network blocked).
- No module reads another module's tables.
- No billing/payment/plan/credit table, endpoint or UI component exists.
- AI requests carry only the minimum context documented here; vault is never uploaded wholesale.
- Edge never writes durable storage; Java never handles raw audio frames.
- All provider calls pass through adapters; swapping providers is configuration-only.
