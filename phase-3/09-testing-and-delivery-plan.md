# 09 - Testing and Delivery Plan

Codename: **Vidmark**. Date: 2026-12-18. Status: proposed final plan for independent implementation. This plan turns the architecture, module, schema, API, AI and security documents into executable gates. It does not prescribe implementation internals beyond the frozen stack.

## 1. Quality objectives

1. Local-first behavior is real: manual notes, playback controls, screenshots, vault and editor work without a backend.
2. Contracts are stable: every documented API, event, error and schema is verified against `05-api-contracts.md`.
3. User content is not leaked: no transcripts, prompts, note bodies, images/audio or raw identifiers in logs, metrics, errors or non-owned storage.
4. Capture and streaming are honest under failure: no silent black frames, no silent dead air, no claimed saved state when a write failed.
5. Deletion/export/consent behavior is provable and resumable.
6. No commercial surface exists: automated checks reject plan/payment/upgrade concepts in code, schema and UI.
7. Every critical spike S1–S6 has an explicit pass record before its dependent stage.

## 2. Test strategy by layer

| Layer | Scope | Tools/approach | Gate |
|---|---|---|---|
| Unit | Pure domain rules, validators, serializers, state machines, redaction | JUnit 5 + AssertJ + Mockito (Java); Vitest (TS); pytest (Python) | Every module ≥80% line, critical domain ≥90%; no skipped critical tests |
| Architecture | Module DAG, forbidden imports, no cross-module JPA/repositories | ArchUnit in a build-tests module | Fails build on violation |
| Persistence | Flyway migration, constraints, indexes, JSON checks, retention queries | Testcontainers PostgreSQL 18.7; real migrations only | Migrations apply from empty; schema drift test; no H2 substitutes for contract tests |
| API contract | Request/response/error/SSE shapes against OpenAPI and fixtures | Spring MVC/WebTestClient + OpenAPI validation; Schemathesis or equivalent fuzzing against `supporting/openapi.yaml` | No undocumented 2xx/4xx; schema round-trip passes |
| Integration | Auth, materials, usage, privacy, Hovie persistence, exports across real DB/Redis/object-storage test doubles | Testcontainers PostgreSQL + Redis 8; local S3-compatible or filesystem adapter | Critical paths pass; cleanup verified |
| AI edge contract | Internal routes, signed control calls, WS auth/caps, task routing, fallbacks | pytest + FastAPI TestClient + fake providers; recorded fixtures | Golden transcripts/events; no network in default suite |
| Provider adapters | Adapter conformance, timeout/retry/circuit-breaker behavior | Shared adapter contract suite with fake HTTP servers | Each adapter passes identical suite |
| Extension unit/component | Editor blocks, Markdown serializer, key handling, capture state machine, vault client | Vitest + Testing Library + fake Chrome APIs | Deterministic; no real permissions in unit suite |
| Extension E2E | Real Chromium MV3, offscreen capture, vault picker, SSE rendering, stop restoration | Playwright with persistent Chromium context; fixture pages/videos | S1/S2/S3/S4/S6 pass; no console errors |
| Dashboard E2E | Auth cookie/CSRF, materials, privacy, usage, chat sync settings | Playwright same-origin build | Critical journeys pass on Chromium |
| Performance | SSE fan-out, DB growth, Redis memory, export throughput, capture stability | k6/Gatling-style load scripts (own code), browser soak tests | Budgets in §7 |
| Security | Auth rotation/reuse, CSRF, IDOR, upload, SSRF, prompt injection, headers | Automated suites + dependency/secret scanning | No open high/critical; documented exceptions only |
| Privacy | Data inventory assertions, redaction, TTL, deletion resumability | Log/metric capture tests, DB/object assertions, clock control | §8 gates |
| Accessibility | Keyboard paths, focus, labels, contrast, reduced motion | axe-core + manual keyboard pass | No serious/critical axe issues on primary flows |
| Compatibility | Chrome/Edge/Brave/Comet desktop, local file and web video | Playwright channels + manual smoke | Supported matrix passes; Firefox/Safari explicitly unsupported |

## 3. Stage gates

| Stage | Required evidence before proceeding |
|---|---|
| 0 Foundations | Repo builds; Java 21/Boot 4.2 compile; Vite apps build; ArchUnit skeleton; CI runs unit + lint; OpenAPI lint |
| 1 Local core | Playback 0.1x–16x, keys/site rules, overlay, focus mode; unit + E2E on fixture video; no typing interference |
| 2 Editor + vault | S2/S3/S6 records; Markdown golden files; Obsidian opens output; reconnect flow; screenshot fallback honest |
| 3 Accounts + sync | Auth/email/OAuth, preferences, videos, materials, usage storage; Testcontainers integration; CSRF/rotation tests; export/deletion foundations |
| 4 AI Notes | S1/S4 records; SSE notes flow with fake and one real route; consent/usage enforcement; stop idempotency; provider failure events |
| 5 Hovie | Sync opt-in, citations, attachments, ephemeral replies, save-material; SSE turn behavior; prompt-injection suite |
| 6 Live Translate | S5 record; phrase pipeline, voice/speed, sync-video pacing, stop restores audio; latency budgets |
| 7 Dashboard + privacy complete | Export/download/cancel, deletion pipeline, audit, usage UI; E2E critical journeys; no-commercial audit |
| 8 Release candidate | Full regression, load/soak, security/privacy review, accessibility, docs/runbooks, migration rehearsal |

## 4. Critical spike acceptance (carried from `01`)

- **S1 Capture fan-out:** 10-minute capture without gaps; audio decodable by the edge; works on YouTube, a course site with HTML5 video and a local file; two consumers (notes + translate) receive independent streams; stopping one does not kill the other.
- **S2 Vault round-trip:** files open in Obsidian; external edits preserved; reconnect after browser restart passes; atomic/replace or write-and-verify proven; failures surfaced.
- **S3 Speed/keys:** 0.1x–16x reaches cap; pitch preserved by default; no typing interference; per-site rules and reserved shortcuts respected.
- **S4 Editor + streamed blocks:** simulated SSE blocks never clobber concurrent user edits; undo works; final Markdown deterministic.
- **S5 Translation latency:** first audio p50 ≤4 s hosted / ≤8 s local; phrase lag ≤6 s; sync-video drift ≤300 ms over 2 minutes; stop restores original volume immediately.
- **S6 Screenshot fallback:** normal video clean; protected sample returns explicit error or usable tab frame; never silent black.

Spike code is throwaway; only the validated mechanism and measurements carry forward.

## 5. Contract and fixture discipline

- `supporting/openapi.yaml` is the reviewable artifact; runtime controllers must not expose undocumented success or error shapes.
- Golden fixtures live with their owning module and cover: auth envelopes, error envelope, pagination, SSE event sequences, edge WS control frames, Markdown round-trip, export ZIP manifest, provider adapter outputs.
- SSE tests assert exact `event:` names, `v:1`, terminal semantics, heartbeat cadence and `Last-Event-ID` replay bounds. Stop must end with final status + normal close and never emit `session.completed` for a non-COMPLETED session.
- Edge WS tests assert first-frame auth, typed descriptors before binary, close codes `1000/4400/4401/4403/4404/4408/4413/4429/4500/4503` and caps (audio 64 KiB, video 300 KiB, control 16 KiB).
- Idempotency tests cover same key+body replay, same key+different body `409`, and no second reservation/edge token.

## 6. Security and abuse test matrix

| Area | Tests |
|---|---|
| Authentication | Argon2id verification; JWT expiry/audience/issuer/version; refresh rotation; reuse revokes family; extension JSON vs web cookie transport; OAuth state/PKCE; handoff 60 s single-use |
| Re-auth/deletion | Password and OAuth paths; `409 REAUTH_METHOD_UNAVAILABLE` details; single-use 5 min; concurrent deletion requests; ticket polling without login; suspension blocks login/refresh; resumable retry; terminal `409` |
| Authorization | Every owner-scoped route with foreign IDs → `404`; scopes required for AI/Hovie/translate; consent required at start/enable; extension cannot delete account |
| CSRF/CORS | Web state changes without `X-CSRF-Token` fail; extension Bearer unaffected; no credentialed wildcard CORS |
| Input | Unknown JSON fields rejected; URL schemes; oversized bodies; upload magic-byte mismatch; filename traversal; JSONB shape checks |
| SSRF | No server fetch of user URLs/avatar/citations; object keys opaque; redirects not followed for user URLs |
| Rate/limits | 429 envelopes with operational details only; per-IP/per-user buckets; no `402` anywhere |
| Prompt injection | Corpus of page/note/search injections cannot trigger file, shell, credential, vault or arbitrary HTTP tools; output sanitization |
| Supply chain | Locked dependencies; secret scan; container scan; no remote extension code; CSP no-eval |

## 7. Performance and reliability budgets

Validate on staging hardware and record results; adjust operational allowances, not product access.

| Metric | Target / gate |
|---|---|
| Local editor interaction | Input-to-paint p95 <50 ms on reference laptop for 5k-block note |
| API read latency | p95 <300 ms for owner-scoped reads at planned concurrency (excluding exports/SSE) |
| AI Notes first block | p95 ≤5 s hosted, ≤10 s local after audio starts |
| SSE heartbeat | ≤15 s; no proxy buffering; reconnect within bounds |
| Translate first audio | p50 ≤4 s hosted / ≤8 s local (S5); phrase lag ≤6 s |
| Capture soak | 60 min continuous, no unbounded memory growth; stop restores audio |
| Export | 1,000-material export completes within worker budget; ZIP streamed; artifact expires |
| Redis | Active-session memory bounded; TTL/`MAXLEN` verified; eviction does not corrupt durable state |
| DB | Migration <5 min on reference dataset; no sequential scans on owner-scoped hot queries |
| Deletion | Standard fixture account completes <5 min; retries resume; no orphan objects/rows |

## 8. Privacy verification gates

- Automated scan of log/metric/error fixtures for note text, transcript, prompt, generated text, translated text, raw email, password, tokens and image/audio bytes: zero findings.
- Redis inspection after session end: no content keys beyond bounded ephemeral events; all expire.
- DB inspection: no transcript/audio/frame/prompt columns or JSON keys; `ai_input_retention` false by constraint.
- Export: artifact contains only owned durable data; token single-use; expiry enforced; `Cache-Control: no-store`.
- Deletion: all module rows/objects removed; audit removed; export artifacts/rows/tokens removed; completion row has `user_id` null and only allowed metadata; login/refresh blocked throughout `DELETION_PENDING`.
- Consent: default-off; start blocked without stored + request consent; sync enable requires `hovie_chat_sync_consent`; sync disable hard-deletes messages in one transaction and audits the purge.

## 9. CI/CD and environments

- **Pipeline:** lint/format → unit → ArchUnit → migration/Testcontainers integration → OpenAPI/contract → extension/dashboard build + E2E (nightly or gated) → security/dependency scans → artifact publish. Cache Maven/npm/uv; pin tool versions.
- **Environments:** local (Compose), CI ephemeral, staging (production-like, fake providers by default), production. Staging may use one hosted provider route for smoke but never real user content.
- **Migrations:** forward-only Flyway; migration rehearsal on a restored staging snapshot; no destructive edits to applied migrations; backup before production migrate; app refuses to start on failed migration.
- **Configuration:** secrets via environment/secret files; startup validation fails closed for missing required secrets; feature flags disable optional AI routes without code changes.
- **Rollout:** deploy stateless replicas with readiness (DB/Redis reachable), SSE draining, and backward-compatible API/schema changes. Expand/contract for columns; no breaking event/schema change without versioning.
- **Rollback:** previous app image plus forward-compatible schema; if a migration is not backward compatible, roll forward with a fix rather than reverting data. Redis loss is tolerated; active AI sessions fail explicitly.
- **Observability:** structured logs with request/session IDs, RED/USE metrics, SSE/WS connection gauges, provider error/latency, queue depth, deletion/export job status, Redis memory, DB pool. Alerts: deletion stuck, export failures, provider circuit open, error-rate/latency SLO burn.

## 10. Release checklist

- All stage gates and S1–S6 records attached.
- OpenAPI validates and matches controllers; no undocumented routes/events.
- Security review closed: no open high/critical; threat-model mitigations verified.
- Privacy review closed: data inventory, retention jobs, export/deletion rehearsal, log redaction.
- Accessibility and compatibility matrix recorded; known limitations published (DRM/protected frames, Brave flag, unsupported browsers).
- Runbooks: provider outage/fallback, Redis loss, DB restore, stuck deletion, key rotation, object-storage purge.
- No-commercial audit: no plan/payment/upgrade strings or schema; usage copy explains operational resets only.
- Rollback image and migration plan rehearsed; on-call contacts and dashboards live.
