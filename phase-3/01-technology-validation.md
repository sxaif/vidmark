# 01 - Technology Validation

Project codename: **Vidmark** (working title; independent clean-room product).
Date: 2026-12-18. Phase: 3 (Technical Validation & Final System Architecture).
Inputs: Phase 1 observations (`../01`-`../04`), Phase 2 analysis (`../phase-2/01`-`05`), and live checks of public package registries / official metadata on 2026-12-18.

Labels used in Phase 3:
- **[V]** Verified on 2026-12-18 against a public registry or official metadata endpoint (versions only; no target system was contacted).
- **[D]** Design decision made in this phase (documented in `10-architecture-decisions.md`).
- **[U]** Unknown or unverified; must be resolved by a spike before the dependent stage starts.
- **[C]** Confirmed public HoverNotes behaviour carried over from Phase 2 (we reproduce the user-visible behaviour, never the internals).

## 1. Frozen stack and validated version matrix

The stack was frozen before Phase 3. Nothing below changes the stack; it only pins compatible versions. Exact patch levels are re-resolved at each stage kickoff and locked in `package-lock.json`, Maven BOM / `pom.xml`, and `requirements.txt` + hash-locked `uv.lock` / `pip-tools` lock.

| Layer | Choice (frozen) | Validated baseline [V] | Notes |
|---|---|---|---|
| JVM | Java 21 LTS | 21 (current LTS lines offered by Spring Initializr: 27, 25, 21, 17) | Java 21 is supported by Spring Boot 4.2; Java 25/27 are optional later upgrades, not required |
| Backend framework | Spring Boot + Maven | Spring Boot **4.2.0** GA (current stable; 4.1.3, 4.0.10 also GA) | Uses Spring Framework 7 / Jakarta EE 11 baseline; verify starters at kickoff |
| Persistence | Spring Data JPA + Hibernate + PostgreSQL + Flyway | PostgreSQL **18.7** (19.0 also published), Flyway **13.15.0**, PostgreSQL JDBC **42.7.15** | Hibernate version comes from the Boot BOM |
| Backend tests | JUnit 5, Mockito, Testcontainers | Testcontainers **1.21.4** | PostgreSQL container for repository + API integration tests |
| Cache / ephemeral bus | Redis (only when justified) | Redis **8.12.2** | Introduced with the AI streaming stage; not needed for local core or Stage 3 basic API |
| Extension | React + TypeScript + Vite + Chrome MV3 | React **19.3.1**, Vite **8.4.4**, TypeScript **7.0.2**, `@vitejs/plugin-react` **6.3.1** | CRXJS is NOT assumed; use a small custom MV3 build or `@crxjs/vite-plugin` only after spike S4 |
| Dashboard | React + TypeScript + Vite | same as extension | Separate Vite app; shared UI package optional |
| AI edge service | Python + FastAPI (introduced incrementally) | Python **3.14.11**, FastAPI **0.168.2**, Uvicorn **0.58.0**, Pydantic **2.14.4**, `faster-whisper` **1.2.1**, `piper-tts` **1.9.2** | Python service is added in Stage 4/6, not at Stage 1 |
| Local OSS AI candidates | Self-hosted models via provider adapters | Ollama / vLLM / llama.cpp (OpenAI-compatible), faster-whisper, Piper, Argos/LibreTranslate | Optional runtime; not bundled; licensing checked per model before adoption |
| Tooling | OpenAPI 3.1, Docker, Docker Compose, GitHub Actions | versions resolved at kickoff | Contract-first where practical |
| Browser target | Chromium MV3 desktop (Chrome, Edge, Brave, Comet) | Chrome 159 observed in Phase 1 | Brave requires `brave://flags/#file-system-access-api` for vault access [C]; Firefox/Safari out of scope [D] |

Registry checks performed: `start.spring.io/metadata/client`, Maven Central `maven-metadata.xml` (Flyway, Testcontainers, PostgreSQL JDBC), npm registry `/latest` (React, Vite, TypeScript, plugin-react), PyPI JSON API (FastAPI, Uvicorn, Pydantic, faster-whisper, piper-tts), endoflife.date API (Spring Boot, PostgreSQL, Redis, Node.js, Python). See `supporting/version-matrix.md`.

## 2. Feature-by-feature technical feasibility

| # | Feature | Feasibility with frozen stack | Key technical mechanism | Constraints / fallback | Verdict |
|---|---|---|---|---|---|
| F1 | AI Notes (streamed, editable, 24 output languages) | High | Extension captures tab audio + sampled visible frames; WebSocket to Python edge; Java orchestrates session, usage, consent; text blocks stream to editor over SSE; editor applies blocks to open note | No DRM bypass. If frames are black (protected content), only audio is used and the event log marks visual sampling unavailable. Works without platform captions [C]. Model quality varies; notes are explicitly "verify before relying" | Build (Stage 4) |
| F2 | Manual notes / Notion-like editor | High | Custom block editor (React) serialising deterministic Markdown; local state autosave | No heavy editor framework assumed; block schema owned by us. Full Markdown fidelity to Obsidian is a spike (S2) | Build (Stage 2) |
| F3 | Timestamped screenshots + jump-back | High (normal video); Medium (protected) | `video` frame grab via canvas/`captureStream` where origin allows; fallback `chrome.tabCapture` from offscreen document; asset saved through vault handle; timestamp marker | Canvas is tainted for cross-origin video without CORS; fallback is tab capture as publicly described [C], never guaranteed for protected courses. If both fail: show non-blocking error, never a black image silently | Build (Stage 2) |
| F4 | Local Markdown vault (Obsidian-compatible) | High | File System Access API `showDirectoryPicker` + persisted `FileSystemDirectoryHandle` in IndexedDB; explicit permission re-request on return; atomic write = write temp file + move/replace where supported, else write-and-verify | Handle persistence across browser restarts may require a user gesture to re-grant; "auto-reconnect" re-requests permission quietly where the browser allows. Brave flag required [C] | Build (Stage 2) |
| F5 | Playback speed 0.1x-16x, skip, reset, preferred speed, overlay, editable keys, per-site rules | High | Content script mutates `HTMLVideoElement.playbackRate` (`preservesPitch` default true); keydown listener ignores editable targets; per-site rules config | Site-specific DOM/overlay only as progressive enhancement; never bypasses platform player restrictions artificially. No DRM circumvention | Build (Stage 2) |
| F6 | Live Translate (11 output languages, voice replacement, Sync video) | Medium-High (engineering risk) | Tab audio -> WS upstream -> streaming ASR -> MT -> TTS -> WS downlink PCM/Opus frames; client mutes original element volume and plays translated audio via WebAudio; client-side delay buffer implements "Sync video"; stop restores element volume instantly | Streaming (sentence-level, not word-level) latency is the main risk; first audio in 1.5-4 s on hosted providers is realistic [U until spike S5]. Cross-origin/DRM sites: audio capture via tabCapture still works for many, but cannot be guaranteed. Must run alongside AI Notes (both read from one capture fan-out) | Build (Stage 6), after spike S5 |
| F7 | Hovie (in-editor assistant, context-scoped, web search, citations) | High | Java SSE endpoint streams output received from the Python edge through `integrations.AiRuntimePort.chatStream`; context assembled client-side (open note, optional transcript, page details, explicit images); server never reads vault; optional web-search tool invoked inside the edge; append to note is local; save as material is explicit server write | Web search provider cost/availability [U]; answer quality depends on model. Hovie refuses context outside the request by construction. Cloud images require the explicit `hovie_attachments` upload path through `integrations` object storage. | Build (Stage 5) |
| F8 | Account, sync of settings/materials, export/deletion | High | Google OAuth 2.0 + local email/password (Argon2id); JWT access + rotating refresh; privacy module export/deletion jobs | Email delivery for verification/reset needs an SMTP provider or self-hosted relay; dev profile logs token to console only | Build (Stage 3/7) |
| F9 | Dashboard (web app) | High | React/Vite SPA on same origin as API; httpOnly refresh cookie + CSRF header; lists materials, chats (opt-in), usage summary (operational only), privacy controls | No payment, plan, or checkout surface exists by design | Build (Stage 7) |
| F10 | Website free tools (video summarizer, converters, etc.) | Medium | Separate static marketing pages; server-side tools reuse AI edge through Java API with stricter anonymous limits | Out of MVP scope for Stages 1-8 except a single "video to notes" demo is optional; upload retention must be published per tool before launch | Optional (Stage 8+) |

## 3. Critical technical validations and gaps

### 3.1 Extension capture pipeline (highest risk)
- MV3 service workers are ephemeral and cannot hold a `MediaStream` long-term. **Design [D]:** an offscreen document (`chrome.offscreen`) owns `chrome.tabCapture.getMediaStreamId` / `getUserMedia` streams for the active tab; content script coordinates start via service worker. `tabCapture` requires an explicit user invocation (button/keyboard) per session.
- One capture can feed two consumers (AI Notes and Live Translate) by fan-out in the offscreen document: audio chunks are sent to two WebSocket sessions; frames are sampled only for AI Notes.
- Audio encoding: upstream Opus (via `MediaRecorder`, ~24-32 kbps) or PCM16 16 kHz mono (32 kB/s). PCM16 gives simplest ASR streaming; Opus reduces bandwidth. **Decision:** Opus in WebM/Ogg container preferred; Python decodes with ffmpeg/PyAV. Fallback PCM16 if recorder container parsing proves fragile (spike S1).
- Visual sampling: periodic JPEG frames (max 1 fps, downscaled to <= 1280 px wide, quality ~0.7) only while AI Notes is active. Frame bytes are untrusted input at the edge; limit size (<= 300 KiB/frame) and count.

### 3.2 Vault format [U -> spike S2]
Public docs confirm `.md` + local images + Obsidian compatibility [C] but not the exact template. Our independent, documented format:
- File: `<vault>/<subfolder>/<slug>-<shortid>.md`; assets in `<vault>/<subfolder>/assets/<note-id>/img-<nnn>.jpg`.
- Frontmatter keys: `vidmark_id`, `video_url`, `video_title`, `video_provider`, `duration_seconds`, `created_at`, `updated_at`, `tags`.
- Timestamps: `[mm:ss](#t=<seconds>)`-style readable label linked to the video via a heading-level marker; exact encoding is finalized in the spike and frozen as a versioned format (`vidmark_format: 1`).
- Round-trip test: HoverNotes-style edits in an external editor (plain text change) must survive reopen; unknown frontmatter keys are preserved.

### 3.3 Screenshot capture on protected video
The publicly documented behaviour (frame capture normally, tab capture fallback for protected video, not guaranteed) [C] is reproducible with Chromium APIs, but black-frame detection is heuristic. **Design [D]:** sample the frame, compute mean luminance and variance; if nearly uniform/black, retry once after 150 ms, then fall back to tab capture; if the fallback frame is also uniform, return `SCREENSHOT_UNAVAILABLE_PROTECTED` and do not write an image. No DRM key access, no EME bypass.

### 3.4 Live Translate latency and sync
Pipeline is streaming but sentence-buffered: VAD + partial ASR -> finalize phrase -> translate -> TTS -> audio chunks with `media_start_ms`/`media_end_ms`. Sync video: client maintains an audio presentation queue; when Sync video is on, it holds/paces the `<video>` element so the visible frame corresponds to the translated audio's media timestamp (small periodic pause/resume nudges, bounded lead 0.5-8 s). When off, audio plays as it arrives and video runs freely. Exact tuning is spike S5.

### 3.5 Hovie streaming and web search
Spring MVC `SseEmitter` (or WebFlux only if adopted later) streams typed `v:1` events from a virtual-thread executor: `message.started`, `message.delta`, `message.citation`, `message.completed`, `error` (§7.4 of `05-api-contracts.md`). The Java Hovie module builds the bounded context; `vidmark-integrations.AiRuntimePort.chatStream` sends it to the Python edge over an internal HMAC-authenticated request, and the edge performs model calls and optional web search. Search results return compact snippets + URLs that are passed to the model as tool output; citations are emitted as structured events and rendered as Markdown links. Prompt-injection from retrieved web content or from the note is mitigated by system-prompt separation, tool-result delimiting, and no tool access other than search.

### 3.6 Provider-independent AI layer
All model/speech/TTS/translation/search/vision vendor SDKs and adapters live in the Python edge; Java reaches them through `vidmark-integrations`, which owns `AiRuntimePort`/`EdgeControlClient` and handles OAuth, object storage and mail itself. The edge holds a single adapter registry and routing selection per task (e.g. `ai-notes.synthesis`, `hovie.chat`, `translate.asr`, `translate.mt`, `translate.tts`) with ordered fallbacks. The product can run fully self-hosted with OSS models or with hosted APIs; no feature is hard-coded to one vendor. Every feature is available without a commercial tier or payment capability; hosted-provider dependencies are optional, and self-hosted OSS models/configurable adapters cover the same functions.

### 3.7 External services: required vs optional
| Service | Required? | Justification | Free/OSS path |
|---|---|---|---|
| PostgreSQL | Yes (accounts/sync) | Durable relational store | Self-hosted OSS |
| Redis | From Stage 4 | rate-limit counters, AI session ephemeral state, event fan-out, one-time codes optional | Self-hosted OSS (Valkey compatible) |
| Object storage (S3-compatible) | Optional | export artifacts; can use local disk volume instead | MinIO / local FS |
| SMTP | Yes for email verification/reset | transactional mail | Self-hosted relay or free-tier SMTP; dev logs link |
| Google OAuth | Optional login method | publicly observed sign-in method in target [C]; local auth also supported | Free |
| LLM / ASR / TTS / MT / Web search | Only when AI features are used | cloud-powered intelligence | fully self-hosted OSS models via adapters |

## 4. Rejected or deferred technologies (and why)
- **Next.js for the dashboard/extension UI:** frozen stack says React + Vite; SSR provides no benefit for an authenticated SPA and adds hosting coupling. (The target's public app being Next.js is an observation only.)
- **Kafka / RabbitMQ:** not justified at this scale; in-process Spring events + outbox-free simple jobs, Redis only for ephemeral streaming coordination.
- **Microservices per domain:** modular monolith chosen (ADR-001).
- **Word-level streaming TTS:** latency/complexity not needed; phrase-level passes the "real-time enough" bar; revisit later.
- **Electron/native desktop app:** out of scope; Chromium extension is the delivery vehicle.
- **Firefox/Safari:** File System Access API and MV3 capture APIs differ; explicitly unsupported at launch (matches public compatibility [C]).
- **Client-side WebGPU local translation:** not assumed; local inference is optional via self-hosted edge, not inside the extension (extension bundle size/performance).
- **DRM/EME circumvention and platform ad-skipping automation:** excluded for legal/ToS reasons [D]. The speed controller also respects site allow/deny rules. (The target publicly markets YouTube ad mute/skip [C]; we deliberately do not reproduce ad-skipping.)

## 5. Risk register (technical)
| ID | Risk | Likelihood | Impact | Mitigation / gate |
|---|---|---|---|---|
| R1 | MV3 offscreen capture of tab audio + video frame sampling unreliable on some sites | Medium | High | Spike S1 on YouTube, a course site with HTML5 video, and a local file; feature-detect; clear user-facing errors; never silently send no audio |
| R2 | File System Access handle does not persist/re-grant cleanly after restart | Medium | High | Spike S2; always keep "Reconnect vault" flow; write-verify and surface failures |
| R3 | Markdown round-trip loses AI/manual blocks | Medium | Medium | Deterministic serializer + golden-file tests; unknown syntax preserved verbatim |
| R4 | Screenshot taint/protection | High | Medium | Canvas -> tabCapture fallback -> explicit error; documented limitation |
| R5 | Live Translate latency/first-audio too slow; sync feels wrong | Medium | High | Spike S5 with measurable budgets (first audio <= 4 s p50 on hosted provider; phrase lag <= 6 s); Sync video can be turned off |
| R6 | AI provider outage / price/rate change | Medium | Medium | Adapter fallback chain, circuit breaker, timeouts; self-hosted option; operational limits configurable |
| R7 | Prompt injection (note/web content) causing unsafe tool use | Medium | Medium | No tools beyond search; delimit untrusted content; output filtering; no vault access by construction |
| R8 | Provider ToS/legal (sending captured audio/frames of platform video to AI) | Medium | High | Explicit per-session consent text; local-only mode default; document user responsibility; no redistribution of video content; self-hosted option |
| R9 | Browser storage quota for chat cache/images | Low | Low | Prefer IndexedDB for blobs; prune by size; request `unlimitedStorage` only if spike proves necessary |
| R10 | Java 21 vs Spring Boot 4.2/Spring Framework 7 API differences from Boot 3 habits | Medium | Low | Use Boot 4.2 docs; pin BOM; compile early in Stage 3 |

## 6. Pre-build validation spikes (must pass before dependent stages)
| Spike | Stage gate | What is built (throwaway, own code) | Pass criteria |
|---|---|---|---|
| S1 Capture fan-out | before Stage 2 completes / Stage 4 start | MV3 extension + offscreen doc: tabCapture audio -> two WebSocket sinks; sampled frames | 10-minute capture without gaps; audio decodable by Python; works on YouTube + one course site + local file |
| S2 Vault round-trip | Stage 2 | Directory picker, handle persistence, markdown writer, asset writer, reopen after browser restart | Files open in Obsidian; external edits preserved; reconnect flow passes |
| S3 Speed/keys | Stage 2 | `playbackRate` 0.1-16, custom keys, site rules | No typing interference; 16x reaches cap; pitch preserved |
| S4 Editor + streamed block application | Stage 4 start | Block editor + SSE block events (fake stream) | User edits during streaming are not clobbered; undo works |
| S5 Translation latency | Stage 6 start | 30-second audio sample through ASR->MT->TTS streaming with a hosted and a local config | First audio p50 <= 4 s hosted / <= 8 s local; sync drift <= 300 ms over 2 min |
| S6 Screenshot fallback | Stage 2 | Frame grab + black-frame detection + tabCapture fallback | Normal video clean; protected sample returns explicit error or usable tab frame, never silent black |

## 7. Exit criteria for this document
- Every frozen-stack layer has a validated version baseline or an explicit "resolve at kickoff".
- Every target feature has a feasibility verdict, mechanism, and fallback.
- No feature requires a subscription, purchase, or payment method; every hosted-provider touchpoint has a self-hosted OSS or configurable-cost alternative, and usage safeguards are operational only.
- Unknowns that block code are listed as spikes with pass criteria (S1-S6).
