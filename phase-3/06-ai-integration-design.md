# 06 - AI Integration Design

Codename: **Vidmark**. Date: 2026-12-18. Status: proposed final design for independent implementation. Normative interfaces and event names are in `05-api-contracts.md`; module ownership is in `03-module-design.md`; deployment topology is in `02-system-architecture.md`.

## 1. Scope and principles

The AI edge (`vidmark-ai-edge`, Python 3.14, FastAPI 0.168.2) executes AI Notes, Live Translate and Hovie provider calls. Java owns every product decision before and after those calls: identity, feature and consent checks, ownership, operational usage allowances, durable material writes, deletion, audit and public SSE streams.

1. **Provider independence.** Task routing selects an adapter and an ordered fallback chain. No Java module or browser script links a provider SDK.
2. **Ephemeral by default.** Audio, frames, prompts, transcripts, translated text and generated notes stay in bounded memory and short-lived Redis events. No edge code writes content to disk, PostgreSQL or object storage.
3. **Minimum necessary context.** The extension sends only the stream the user explicitly started. Hovie sends the previewed note excerpt, optional transcript, cited video/material references and explicitly attached images.
4. **No training on user content.** MVP offers no model-training opt-in. Hosted adapters must be configured with provider data-retention/training settings that match this policy where the provider exposes such controls; a deployment that cannot satisfy the policy must use a self-hosted model.
5. **No commercial gating.** Free and open-source model adapters are first-class. Hosted providers are optional configuration; operational limits protect capacity and never enable paid access.
6. **No DRM or platform-caption bypass.** Capture uses public Chromium tab capture and ordinary page video frames/audio. A protected frame yields an explicit screenshot error rather than a bypass.

## 2. Runtime placement

```mermaid
flowchart LR
  subgraph Java["vidmark-app (Java 21)"]
    AI["vidmark-ai"]
    HOV["vidmark-hovie"]
    TR["vidmark-translate"]
    INT["vidmark-integrations<br/>AiRuntimePort / EdgeControlClient"]
  end
  AI --> INT
  HOV --> INT
  TR --> INT
  R[("Redis 8<br/>ephemeral session + events + accounting")]
  AI --> R
  TR --> R
  INT -->|"signed internal HTTP/SSE"| EDGE["vidmark-ai-edge (FastAPI)"]
  EDGE --> R
  EDGE --> REG["Adapter registry + routing"]
  REG --> LLM["llm adapter<br/>hosted or self-hosted"]
  REG --> ASR["asr adapter"]
  REG --> MT["mt adapter"]
  REG --> TTS["tts adapter"]
  REG --> VIS["vision adapter"]
  REG --> SEARCH["search adapter"]
```

- Java creates an `ai_sessions` row and an ephemeral Redis hash `ai:session:{id}` with a 15-minute sliding TTL refreshed by edge heartbeat. The hash stores only session state, control settings, the route snapshot and accounting cursors; typed events live in the separate bounded `ai:session:{id}:events` stream, and raw media or generated text is never stored in Redis.
- `EdgeControlClient` signs internal requests with HMAC over method, path, timestamp, nonce and body digest. Internal `/internal/v1/**` routes are reachable only from the Java service network.
- Provider API keys and endpoints exist only in edge environment/secret configuration. Java configuration contains only the edge URL, HMAC key and public capability metadata.
- `AiRuntimePort` exposes capability discovery, translation chat streaming, note-session accounting/control and Hovie chat streaming. Provider selection stays behind it.

## 3. Routing and configuration

### 3.1 Task routes

| Task key | Used by | Required capability | Typical fallback order |
|---|---|---|---|
| `ai-notes.asr` | AI Notes | Streaming speech-to-text with timestamps | local Whisper-compatible → hosted ASR → secondary hosted ASR |
| `ai-notes.vision` | AI Notes when frames enabled | Image description/OCR | local vision model → hosted vision model |
| `ai-notes.synthesis` | AI Notes | Text streaming | local LLM → hosted LLM A → hosted LLM B |
| `translate.asr` | Live Translate | Low-latency streaming speech-to-text | local ASR → hosted ASR |
| `translate.mt` | Live Translate | Context-aware text translation | local MT/LMM → hosted MT |
| `translate.tts` | Live Translate | Streaming/segmented speech synthesis with selectable voice profiles | local Piper → hosted TTS |
| `hovie.chat` | Hovie | Text streaming plus tool-call support when search enabled | local tool-capable LLM → hosted tool-capable LLM |
| `hovie.search` | Hovie optional web search | Query → title/URL/snippet results | self-hosted search → configured search API |

Each route references named adapter profiles (`provider`, model identifier, endpoint, timeout, concurrency, capability flags). The registry validates on startup that every enabled task has at least one usable profile. An unavailable optional capability (for example search) disables only that control and is reported through `AiConfig`/`HovieConfig`; it does not remove the base product.

### 3.2 Self-hosted profile

The `ai-local` deployment profile provides equivalent adapters for fully local operation: faster-whisper (ASR), an OpenAI-compatible local LLM server (synthesis/chat/MT), Piper (TTS), a local vision model endpoint and a self-hosted search endpoint. Models are operator-supplied; no model binary is bundled. The extension and Java API are unchanged when routing switches between local and hosted profiles.

### 3.3 Configuration validation

- Profiles are declarative environment configuration validated by one Pydantic settings model; unknown task keys or missing required capability fields fail startup.
- Startup reports only route names, capability booleans and non-secret endpoint class. It never logs keys.
- Config reload is an explicit operator action; in-flight sessions retain the route snapshot recorded when Java created them.
- Circuit breakers and bounded retries live per adapter profile. Authentication/configuration errors open the circuit and surface an operational error, not a silent downgrade to another provider with different retention terms unless that fallback was configured.

## 4. Session state and control protocol

### 4.1 Redis keys and lifetimes

| Key | Purpose | TTL / bound |
|---|---|---|
| `ai:session:{id}` | Status, feature, user binding, owner session, language/voice settings, route snapshot, deadline, accounting cursor | 15 min sliding; removed after terminal settlement + 10 min |
| `ai:session:{id}:events` | Redis Stream of typed events for Java SSE relay | `MAXLEN ~ 2000`; expires 10 min after end |
| `ai:session:{id}:usage` | Edge accounting counters (`media_ms_processed`, audio bytes, frames accepted/rejected) | Flushed idempotently to Java; expires with events |
| `ai:edge-token:{jti}` | Single-use edge token consumption record | Token expiry (≤5 min) |

The edge validates the first WebSocket text frame `{v:1,type:"auth",token}` within 5 seconds of upgrade. Token checks cover signature, issuer, audience `vidmark-ai-edge`, expiry, feature scope, session ID and user/session binding. A second auth frame or any binary/control data before auth completes is a protocol error (`4400`); failed token checks close `4401`/`4403` (auth failure/session ownership), and authentication not completing within 5 seconds closes `4408`. Authentication atomically marks the session ACTIVE; a stopped, expired or wrong-feature session is refused.

### 4.2 Stop, timeout and reconnect

- `POST /internal/v1/sessions/{id}/stop` is authenticated with the internal HMAC scheme. Stop is idempotent and triggers cancellation of provider streams and final accounting.
- Server deadlines: AI Notes maximum 4 hours; Live Translate maximum 4 hours; Hovie turn maximum 120 seconds; idle capture timeout 30 seconds. Java's public stop and the edge deadline converge on the same terminal status.
- A browser disconnect does not retain media. Sessions end on explicit stop, terminal provider failure, allowance exhaustion or deadline. Short transport reconnects may resume event delivery using `Last-Event-ID` from the bounded Redis Stream; media already sent is not replayed.
- AI Notes and Live Translate event streams are reconnectable within the event TTL while the session remains active. Hovie `POST .../messages` is a single request stream and is never auto-retried; the user may submit a new turn.

## 5. AI Notes pipeline

1. Java validates `notes:ai`, stored `ai_notes_consent=true`, request `consent:true`, `videoId` or normalized `url` (exactly one), supported languages (24 outputs plus `auto` source), operational allowance and optional idempotency key. It creates `ai_sessions` and a PENDING Redis state.
2. The extension offscreen document opens the edge socket, authenticates, then sends ordered binary audio chunks with JSON descriptors and, only when `capture.frames=true`, sampled JPEG frames (≤1 fps, ≤1280 px wide, ≤300 KiB each).
3. The edge decodes Opus or PCM16 into bounded frames, applies VAD/voice activity gating and streams audio to `ai-notes.asr` with rolling context. ASR output is phrase-buffered, never word-level.
4. In parallel, accepted frames are deduplicated by perceptual difference threshold and summarized through `ai-notes.vision` into short scene/OCR observations. Uniform/black frames are dropped and reported as `notes.warning` with code `SCREENSHOT_UNAVAILABLE_PROTECTED`; frames are never written to storage.
5. A synthesis controller merges timestamped speech segments and visual observations into note blocks (heading, summary, bullet list, key term, timestamp marker, warning). It invokes `ai-notes.synthesis` as a stream with delimiters that map to `notes.block` and `notes.timestamp` events. Output is parsed incrementally with strict block schemas; malformed partial output is held in a bounded buffer and discarded if it cannot be repaired.
6. Events are appended to Redis and relayed by Java as `session.status`, `notes.block`, `notes.timestamp`, `notes.warning`, `session.completed` or terminal `error`. The extension inserts blocks into the open note editor without overwriting concurrent user edits; all edits remain local until the user saves to the vault.
7. On stop/complete, the edge finishes accounting and emits the terminal status. Java settles `usage_records` idempotently and retains only the `ai_sessions` metadata row allowed by `04-database-design.md`.

### 5.1 Visual guidance

- Only visible, non-DRM video frames requested by the user are sampled. Page chrome, notifications and other tabs are excluded by cropping to the detected video element or the tab-capture video track.
- If the video element cannot be drawn to a canvas because of cross-origin taint, the offscreen tab-capture track is the fallback. If both yield a uniform frame, report unavailability.
- Frame processing runs after audio capture setup so video diagnostics never block audio; if vision rejects a frame, note synthesis continues with audio-only evidence and emits a warning.

### 5.2 Output safety

Generated notes are advisory study material. Each session UI displays that output may contain mistakes and should be verified against the source. The edge never executes actions suggested by audio/video text, never calls external tools from note content, and treats page/transcript text as untrusted input delimited from system instructions.

## 6. Live Translate pipeline

1. Java validates `translate:live`, stored `translate_consent=true`, request `consent:true`, source language (`auto` or supported), target language (11 supported; unequal unless source is `auto`), voice profile (`DEFAULT|NEUTRAL|MALE|FEMALE`), speed 0.5–2.0, operational allowance and idempotency key. It inserts `ai_sessions` and `translation_sessions` with `voice_profile` and `voice_speed`.
2. The client authenticates the edge socket, then sends a JSON audio descriptor before each binary chunk. Only audio is accepted on this socket; frames are rejected as protocol errors.
3. The edge performs VAD → `translate.asr` partial/final phrase → `translate.mt` contextual translation using the previous two finalized phrases → `translate.tts` in the selected voice/speed. Synthesis is segmented by phrase.
4. Each downstream audio chunk is preceded by a typed descriptor with `seq`, `mediaStartMs`, `mediaEndMs`, `codec`, `sampleRate`, `channels`, `byteLength`; binary PCM/Opus bytes follow. The client mutes only the media element's output volume, plays translated audio over WebAudio and, when Sync video is enabled, paces the media element within the configured bounded lead.
5. The edge emits `translation.status`, periodic `usage.tick` accounting metadata, `session.completed` and terminal `error`. The client restores original volume synchronously on stop, error or socket close before any network teardown completes.
6. Translation text and audio are never persisted. The `translation_sessions` row stores settings and settlement metadata only.

### 6.1 Latency and quality budgets

- Hosted profile target: first translated audio p50 ≤4 s in the S5 validation spike; local profile target p50 ≤8 s.
- Sync drift target ≤300 ms over two minutes. If synthesis falls behind by more than the maximum buffer, the client skips stale audio chunks rather than accumulating unbounded delay and reports a warning state.
- Sentence-level phrasing is intentional in MVP. Word-level streaming TTS is rejected as unnecessary complexity and latency tail risk.

## 7. Hovie chat pipeline

1. The client constructs and displays the outgoing context preview before calling `POST /hovie/conversations/{id}/messages`. Java validates ownership, `hovie:chat`, `hovie_consent` and — when sync is enabled — `hovie_chat_sync_consent`. It rejects attachment references that are not owned, expired or above conversation limits.
2. Context assembly is bounded: open-note Markdown ≤32,000 chars, optional transcript ≤8,000 chars, supplied conversation history (synced history only when sync is enabled, otherwise the request's bounded recent turns), video/material metadata and up to four available image attachments.
3. Java calls `integrations.AiRuntimePort.chatStream`, which sends the turn to the edge over an internal HMAC-authenticated HTTP SSE connection. The edge calls the `hovie.chat` route. When the user enables web search and the route supports it, the model may issue a single tool call to `hovie.search`; returned results are truncated to bounded snippets/URLs and injected as delimited tool output. No other tools exist.
4. Edge events are relayed to the browser using Java `v:1` events `message.started`, `message.delta`, `message.citation`, `message.completed`, `error`. Each call gets a unique `turnId`; the first event includes it, and terminal events correlate by it.
5. Persistence: with sync off, neither user nor assistant message body is stored server-side. With sync on, the user message is persisted before the provider stream starts and the assistant message only when the final finish reason is `STOP` or `LENGTH` with non-empty text. Attachments remain object-storage blobs with a ≤24-hour TTL until consumed; consumed or expired blobs are deleted by the privacy lifecycle job.
6. Citations are structured events containing title, URL and snippet index; the UI renders them as links. Cited URLs are validated as http(s) and never fetched by Java. Opening a citation is an ordinary user browser navigation.
7. The extension may append a completed answer to the local open note or, by explicit user action, save it as a `HOVIE` material through the dedicated endpoints. Stored answers are not training data.

### 7.1 Prompt-injection controls

- System instructions and untrusted content have fixed delimiters; note text, transcript, attachment OCR and fetched search snippets are always treated as data.
- The search tool accepts only a search query string. It cannot read local files, open URLs beyond the configured search backend, call shell/browser APIs, write storage or access credentials.
- Output is plain Markdown text. Java does not execute it; the extension sanitizes HTML and blocks script/event-handler content when rendering.
- No provider tool or function-calling feature beyond the single search tool is advertised to the model.

## 8. Provider adapter contracts

Every adapter implements a small internal Python protocol rather than leaking vendor types into pipelines:

| Port | Inputs | Outputs / constraints |
|---|---|---|
| `AsrAdapter` | Async audio stream, language hint, timestamps | Partial/final text segments with media-time offsets; cancellation-safe |
| `LlmAdapter` | System/user/tool messages, max output tokens, deadline, optional JSON schema | Token deltas, final finish reason, optional single tool call |
| `VisionAdapter` | Image bytes, prompt, max output tokens | Short text description/OCR; image bytes dropped after call |
| `TranslationAdapter` | Source/target language, bounded context, text | Translated phrase; preserves names/numbers where possible |
| `TtsAdapter` | Text, voice profile, speed, sample format | PCM/Opus chunks with duration metadata; phrase-bounded |
| `SearchAdapter` | Query string, result count | Title, URL, bounded snippet list |

Adapters must enforce per-call byte/token/timeout limits, propagate cancellation, map provider failures to stable internal classes (`TIMEOUT`, `RATE_LIMITED`, `UNAVAILABLE`, `INVALID_REQUEST`, `CONTENT_REJECTED`) and never log request bodies. Retry only idempotent calls within the remaining session deadline; never retry a streaming call after partial output has been emitted unless the route declares restart-safe segment boundaries (TTS segments, search).

## 9. Failure handling and user-visible outcomes

| Failure | Edge/Java behavior | Public result |
|---|---|---|
| No edge route available at start | Java refuses before creating provider work | `503 FEATURE_UNAVAILABLE` or explicit `ai/config` disabled state |
| Edge token expired/replayed | Socket closes; Java marks session failed | `error` on SSE when stream already open, or start rejection for creation-time failures |
| Provider timeout before output | Try next configured adapter if deadline allows | If all fail, `error` `AI_PROVIDER_UNAVAILABLE` (or stable timeout code) and final status `FAILED` |
| Provider failure mid-stream | Cancel other stages; emit warning/error according to event contract | AI Notes/Translate close with terminal `error`; partial local note content remains user-owned; Hovie marks turn failed and does not persist incomplete assistant text |
| Operational allowance exhausted | Java/edge stops new work and emits documented terminal outcome | `429 USAGE_OPERATIONAL_LIMIT_REACHED` semantics; session ends; no purchase path |
| Protected/blank video frame | Drop frame, warn once | `notes.warning` `SCREENSHOT_UNAVAILABLE_PROTECTED`; audio continues |
| Search route unavailable | Hovie runs without search if configured, otherwise reports capability off in `HovieConfig` | User sees web search unavailable; chat still works when base LLM route is available |
| Redis unavailable | Java cannot create session state/events | `503 SERVICE_UNAVAILABLE`; local notes unaffected |

## 10. Privacy, observability and abuse controls

- Logs contain only request/session IDs, feature, status, adapter route name, duration, byte counts and stable error class. They never contain audio, images, prompts, transcripts, generated text, search queries or provider credentials.
- Metrics cover active sessions, time-to-first-event, stage latency, provider errors, dropped frames, socket close codes and accounting lag. Metrics labels exclude user and content identifiers.
- Per-user and per-IP operational limits apply at the Java boundary before session creation. Edge concurrency semaphores bound provider calls; excess work fails with the documented operational rate/allowance outcome.
- Admin access to Redis session keys is an operator incident capability, not a product feature; keys expire automatically and contain no identity profile data beyond a user UUID binding.
- Data-subject deletion: because `ai_sessions` and `translation_sessions` contain metadata only, the `ai` and `translate` deletion steps delete those rows and any per-user Redis session/event keys discovered by index; active sessions are stopped first.
- Retention: ended streams expire after 10 minutes; no content archive exists. This design satisfies the product promise that AI inputs are ephemeral by default.

## 11. Test strategy for the AI layer

- Adapter contract tests run each pipeline against deterministic fake adapters, covering partial tokens, malformed blocks, tool-call bounds, cancellation, timeouts and provider errors.
- Golden event tests validate every AI Notes/Translate/Hovie SSE payload against the schemas and names in `05-api-contracts.md`, including `v:1`, `turnId` and terminal errors.
- Privacy tests assert that no audio/frame/prompt/transcript is written to filesystem, PostgreSQL, logs or durable Redis keys after session expiry.
- Switching routing profiles for the same task must not require Java or extension changes; a self-hosted smoke suite exercises the local profile when model endpoints are provided.
- Prompt-injection fixtures place hostile instructions in transcripts, page text, notes, image OCR and search snippets; they must not cause tool calls other than bounded search or leak system prompts.
