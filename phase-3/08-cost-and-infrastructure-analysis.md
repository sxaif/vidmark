# 08 - Cost and Infrastructure Analysis

Codename: **Vidmark**. Date: 2026-12-18. Status: proposed final analysis for independent implementation. This document analyzes **operator resource consumption** and deployment options. No provider price lists are asserted because they vary by contract, region and time; validate figures with the selected operator before capacity commitments.

## 1. Product constraint and planning stance

- Vidmark has **no commercial layer**: no plans, subscriptions, checkout, credits, usage packs, payment records or paid-feature gates exist in the architecture, database, API or UI.
- "Free" means users never pay Vidmark and no feature is withheld behind a payment capability. It does not mean infrastructure has zero operator resource consumption. Operators choose self-hosted components or optional hosted services and bound resources operationally.
- Cost analysis below is an operator planning exercise. Monetary values are deliberately expressed as variables (`C_*`) and formulas, not invented totals. Any deployment that cannot support a feature under its resource envelope disables that optional route with `503 FEATURE_UNAVAILABLE`; it never converts the feature into a paid tier.
- Operational allowances are capacity controls only. Their exhaustion produces `429 USAGE_OPERATIONAL_LIMIT_REACHED`; UX copy must explain reset timing without purchase, upgrade or plan language.

## 2. Deployment profiles

| Profile | Components | Use |
|---|---|---|
| Local development | Docker Compose PostgreSQL + Redis; Java/Vite on host; optional edge + `ai-local` models | Engineering and spikes |
| Self-hosted single node | Reverse proxy, static dashboard, `vidmark-app`, optional `vidmark-ai-edge`, PostgreSQL, Redis, local disk/MinIO object storage, SMTP relay; optional GPU models | Personal, family or small community |
| Scaled deployment | Stateless Java replicas behind L7 with SSE-safe routing/shared Redis; PostgreSQL managed/HA; Redis; S3-compatible storage; edge replicas; optional external AI adapters | Larger public instance |

Core note-taking, playback controls, local vault and local editor work with the backend unreachable and consume no server capacity while offline.

## 3. Resource drivers by component

### 3.1 Java backend (`vidmark-app`, Java 21 / Spring Boot 4.2)

Drivers: heap per replica, virtual-thread stacks and active SSE connections, database connection pool, Redis connections, CPU for JWT/HMAC/validation, export ZIP streaming, multipart upload buffering.

Planning assumptions (to validate by load test):
- Baseline heap footprint is modest; size container memory with JVM `MaxRAMPercentage` and headroom for metaspace/direct buffers. Start with 512 MiB–1 GiB container memory for a small instance and scale by measured GC/response latency, not guesses.
- Each AI/translate SSE client holds one async response and one Redis stream tail; concurrency is bounded by provider/session semaphores and operational limits. Hobby/small deployments should cap concurrent AI sessions far below HTTP connection capacity.
- PostgreSQL pool sizing: `replicas × pool_max` must stay below database `max_connections` with reserve for migrations/maintenance.
- Export generation streams archives from DB/object storage instead of materializing all content in heap. Only one active export per user; export jobs have their own bounded worker concurrency.

### 3.2 PostgreSQL 18

Drivers: accounts/materials/synced chat text, audit/usage rows, indexes, WAL and backups. Ephemeral AI content is absent by design.

Storage estimate variables:
- `N_u` active users; `R_m` average saved material rows per user; `S_m` average material text bytes (post-compression on disk is not assumed for row data); `R_chat` average synced Hovie messages per user; `S_chat` average message bytes; `R_audit` audit rows retained 365 days; `R_usage` usage rows retained by operator policy.

`Data_bytes ≈ N_u × (R_m×(S_m+overhead_idx) + R_chat×(S_chat+overhead_idx) + R_audit×audit_row + R_usage×usage_row) + system_overhead`.

Typical text rows are small relative to media; the larger drivers are usage-event granularity, audit retention, and indexes. Deduplicate/low-cardinality usage aggregation and bounded retention keep growth predictable. Backups and WAL roughly multiply raw DB size; monitor bloat and vacuum.

### 3.3 Redis 8

Drivers: rate-limit counters, ephemeral AI session hashes, event streams (`MAXLEN ~2000`, TTL 10 min after end), idempotency records, optional one-time codes, one-time download/reauth state.

- Short TTLs bound steady-state memory to active sessions × per-session event cap. A 2000-entry event stream with small text payloads is kilobytes–low megabytes per session at worst; audio/frames are never stored in Redis.
- Set `maxmemory` and an eviction policy suitable for disposable keys; rate-limit correctness tolerates occasional eviction. Persistence/AOF is optional because all Redis data is reconstructible or ephemeral; losing sessions terminates streams with an explicit failure while local notes remain intact.

### 3.4 Object storage

Drivers: Hovie attachments (≤5 MiB each × ≤4 per conversation, TTL ≤24 h), material export artifacts, account export ZIPs (24 h expiry). Notes/screenshots live in the user's vault and consume zero operator storage.

- Steady-state bytes are dominated by exports and short-lived attachments; daily purge jobs enforce expiry.
- Single-node deployments may use a local filesystem volume behind the storage interface. Scaled deployments use S3-compatible storage with lifecycle expiry as a backstop to application deletion.

### 3.5 AI edge and model providers

This is the dominant variable resource when AI features are enabled:

- **Self-hosted models:** operator bears fixed compute capacity (CPU for faster-whisper/Piper/small LLMs; GPU memory for larger LLM/vision models). Utilization depends on concurrent sessions and chosen model sizes. Schedule/limit concurrent sessions according to measured real-time factor; queueing beyond capacity returns operational limits rather than overcommitting.
- **Hosted API adapters:** operator bears usage-based provider charges, if configured. Units vary: audio minutes for ASR/TTS, input/output tokens for LLM/vision, characters/tokens for MT, queries for search. These are external operator variables (`C_llm`, `C_asr`, `C_tts`, `C_vision`, `C_search`) with no fixed public catalog asserted here.
- Per-session formula: `AI_resource = audio_minutes×U_asr + input_tokens×U_llm_in + output_tokens×U_llm_out + tts_characters×U_tts + frames×U_vision + searches×U_search + fixed_compute_time`. Use measured workload profiles from staged tests to choose operational allowances.
- Optional providers make zero-cost operation possible: `ai-local` with operator-provided models uses no hosted AI fees, while hosted adapters are optional. Neither changes product features or gates them.

### 3.6 Network and TLS

Drivers: media streaming to edge (audio ~24–32 kbps Opus or 256 kbps PCM16 mono; sampled JPEG frames only when enabled, ≤1 fps and ≤300 KiB each), SSE text events, HTTP/static assets.

`Egress_bytes ≈ AI active audio-minutes × upstream_bitrate + translated audio-minutes × downstream_bitrate + frames × average_frame_bytes + SSE/API text overhead`.

This is far smaller than video streaming because the product never proxies the source video; the browser plays it directly. Hosted AI adapters also incur outbound traffic from the edge to providers, but sampled audio/frames remain bounded by the protocol caps.

### 3.7 SMTP

Transactional mail volume is driven by registration verification and password-reset requests, both rate-limited. Provider fees or a self-hosted relay are operator choices. Mail content contains a single-use code/link and no note/chat data.

## 4. Cost model variables and scenarios

Let monthly operator resource consumption be:

`C_total = C_hosting_fixed + C_compute(Java+edge+workers) + C_postgres + C_redis + C_storage + C_network + C_smtp + C_ai_variable + C_observability`

- `C_hosting_fixed` and compute/storage tiers depend on chosen host or cloud.
- `C_ai_variable = 0` when all enabled routes are self-hosted on already-counted compute; otherwise it follows §3.5 units.
- No formula includes per-user product charges because none exist.

Sensitivity guidance without invented prices:

1. **No-AI usage** (manual notes, vault, playback) is dominated by fixed hosting and an idle/small PostgreSQL+Redis footprint; marginal server cost per active note-taker approaches zero because notes stay local and only metadata/settings sync.
2. **AI-heavy usage** is dominated by model compute/provider usage and active-session concurrency, not by note storage.
3. **Synced chat** adds small text storage; attachments/exports add bounded temporary object storage.
4. **Audit/usage row retention** can outgrow user content tables at scale; enforce documented retention and aggregate usage reporting where possible.

### 4.1 Operational capacity envelope

Operators set per-feature allowances using measured costs so a public instance cannot be exhausted unexpectedly. Example dimensions already supported by `usage`:

| Feature/metric | Window(s) | Purpose |
|---|---|---|
| `AI_NOTES` audio/media ms | `DAY`, `MONTH` (operator-configured) | Bound expensive ASR/LLM/vision work |
| `HOVIE` tokens/requests | `DAY`, `MONTH` (operator-configured) | Bound chat provider usage and search |
| `LIVE_TRANSLATE` audio/media ms | `DAY`, `MONTH` (operator-configured) | Bound continuous audio pipeline |
| `MATERIALS` `STORAGE_BYTES` | `CURRENT` | Bound per-account durable storage |

Short-horizon burst protection (for example 60 s and one-hour request buckets, plus per-user media concurrency limits) is handled by the HTTP rate limiter returning `429 RATE_LIMITED`, not by usage allowances (which use `DAY`, `MONTH` and `CURRENT` only). Default material storage cap is 200 MiB per account, configurable by operator. Limits are transparent in usage UI with reset timestamps and are enforced before work; no payment or upgrade action exists.

## 5. Scaling and bottlenecks

| Symptom | First lever | Notes |
|---|---|---|
| API latency/GC pressure | Add Java replica; tune heap/pool | SSE needs sticky routing or shared Redis relay (already used) |
| Provider concurrency saturation | Lower per-instance concurrency; add edge replica with shared Redis state; adjust operational allowances | Sessions must not bind to local memory beyond one request lifecycle |
| DB connection exhaustion | Right-size Hikari pool; use pooler cautiously with Flyway/migration connections reserved | No cross-module joins to optimize first |
| PostgreSQL growth | Retention jobs, index review, archive/aggregate usage events | Content tables remain modest per user |
| Redis memory growth | Verify TTL/`MAXLEN`; cap active sessions; enable eviction policy | Never use Redis as durable content store |
| Export backlog | Bound export worker concurrency and user export rate; stream ZIPs | One active export per user already limits concurrency |
| AI egress | Prefer Opus over PCM16; keep frames ≤1 fps and only when requested; enforce descriptor caps | Never proxy source video |

## 6. Resilience and availability trade-offs

- The local-first design keeps the core product usable during backend, Redis, database or AI outages. Outage of the backend disables sync/AI/privacy actions but does not lose local notes; UI surfaces explicit offline/retry status.
- Single-node self-hosting has no HA: backups of PostgreSQL and object storage/vault-independent config are the operator's responsibility. Scaled deployments should use PostgreSQL HA/managed backups and replicated object storage.
- Redis is ephemeral; its loss terminates active AI/translate sessions and clears rate-limit state, which is acceptable with restart-safe limits and session failure messaging. Refresh tokens and durable records are in PostgreSQL, not Redis.
- AI provider fallback routes improve availability at the cost of more configured integrations; circuit breakers fail fast to avoid retry storms. Degraded mode reports `503 FEATURE_UNAVAILABLE` or `error` events with stable codes.

## 7. Security/privacy operational overhead

- Audit metadata and usage rows are intentionally bounded and content-free, minimizing storage while supporting abuse/deletion support.
- Deletion and TTL jobs add little compute but must be monitored for failures; a stalled deletion pipeline leaves the account `DELETION_PENDING` with login blocked and requires alerting.
- Key rotation, dependency patching, TLS termination and log redaction are routine operator tasks. Self-hosted AI models add model artifact storage and update review.
- Encryption in transit is mandatory; disk encryption depends on hosting. Secrets must be supplied through environment/secret files and excluded from backups where feasible (DB backups contain credential hashes/token hashes, not raw passwords/tokens).

## 8. No-commercial-layer verification checklist

- No database table, column, enum or metadata key represents price, plan, subscription, billing, credits, purchases, invoices or payment methods.
- No API endpoint returns a price, plan or purchase URL; usage errors carry only operational details `{feature, metric, window, resetsAt}`.
- No UI control offers upgrade, buy, subscribe or "unlock" by payment. Usage UI explains operational reset timing plainly.
- All features work identically under the self-hosted profile with no hosted AI provider configured (given operator-provided models); hosted adapters are optional substitutes.
- Operational limits and feature-disable flags are operator configuration, never entitlements tied to an account tier.

## 9. Decisions and validation actions

- Keep PostgreSQL as the single durable relational store; do not add a separate analytics or billing store.
- Keep Redis ephemeral; configure memory limits and eviction before public exposure.
- Default to Opus capture and frames-off unless the user enables visual context; this minimizes egress and provider usage.
- Before public launch, run a load test measuring: Java heap/CPU per 100 concurrent SSE clients, PostgreSQL growth per 1,000 usage rows, Redis bytes per active AI session, export worker throughput and (for chosen self-hosted models) real-time factor/GPU memory. Use those measurements—not assumptions in this document—to set operational allowances and instance sizes.
